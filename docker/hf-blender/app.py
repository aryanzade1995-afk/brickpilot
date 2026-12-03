import base64
import gzip
import json
import os
import shutil
import subprocess
import tempfile
import threading
import urllib.request
from pathlib import Path, PurePosixPath

import gradio as gr
import spaces

APP_DIR = Path(__file__).resolve().parent
BLENDER_DIR = Path("/tmp/blender")
BLENDER_BIN = BLENDER_DIR / "blender"
BLENDER_URL = "https://download.blender.org/release/Blender4.3/blender-4.3.2-linux-x64.tar.xz"

install_lock = threading.Lock()
render_lock = threading.Lock()


def _basename(raw: str) -> str:
    return PurePosixPath(str(raw).replace("\\", "/")).name


def ensure_blender() -> Path:
    if BLENDER_BIN.is_file():
        return BLENDER_BIN
    with install_lock:
        if BLENDER_BIN.is_file():
            return BLENDER_BIN
        tar_path = Path("/tmp/blender.tar.xz")
        extract_dir = Path("/tmp/blender-extract")
        shutil.rmtree(extract_dir, ignore_errors=True)
        extract_dir.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(BLENDER_URL, tar_path)
        subprocess.run(["tar", "-xJf", str(tar_path), "-C", str(extract_dir)], check=True)
        tar_path.unlink(missing_ok=True)
        extracted = next(extract_dir.glob("blender-*"))
        shutil.rmtree(BLENDER_DIR, ignore_errors=True)
        shutil.move(str(extracted), str(BLENDER_DIR))
        shutil.rmtree(extract_dir, ignore_errors=True)
    return BLENDER_BIN


def rewrite_args(args: list[str], input_path: Path, out_dir: Path, files_dir: Path) -> tuple[list[str], Path | None]:
    rewritten: list[str] = []
    explicit_out_file: Path | None = None
    skip_next = False
    for i, token in enumerate(args):
        if skip_next:
            skip_next = False
            continue
        if token in ("--input", "--scene", "--replay") and i + 1 < len(args):
            rewritten.extend([token, str(input_path)])
            skip_next = True
        elif token == "--source" and i + 1 < len(args):
            source_name = _basename(args[i + 1])
            rewritten.extend(["--source", str(files_dir / source_name)])
            skip_next = True
        elif token in ("--out-dir", "--output") and i + 1 < len(args):
            rewritten.extend([token, str(out_dir)])
            skip_next = True
        elif token == "--out" and i + 1 < len(args):
            raw_out = args[i + 1]
            out_name = _basename(raw_out)
            if Path(out_name).suffix.lower() in (".webp", ".png", ".jpg", ".jpeg", ".glb"):
                explicit_out_file = out_dir / out_name
                rewritten.extend(["--out", str(explicit_out_file)])
            else:
                rewritten.extend(["--out", str(out_dir)])
            skip_next = True
        else:
            rewritten.append(token)
    return rewritten, explicit_out_file


def render_blender(payload_json: str) -> str:
    try:
        body = json.loads(payload_json)
        input_json = body.get("inputJson")
        input_files = body.get("inputFiles") or {}
        input_files_gz = body.get("inputFilesGz") or {}
        args = body.get("args") or []
        script_rel = str(body.get("script") or "blender/generator.py")

        script_path = (APP_DIR / script_rel).resolve()
        if not str(script_path).startswith(str((APP_DIR / "blender").resolve())) or not script_path.is_file():
            return json.dumps({"ok": False, "error": "Invalid blender script path"})

        if not isinstance(input_json, dict):
            return json.dumps({"ok": False, "error": "inputJson object is required"})

        blender_exe = ensure_blender()

        with render_lock:
            with tempfile.TemporaryDirectory(prefix="bp_render_") as tmp:
                tmp_path = Path(tmp)
                files_dir = tmp_path / "files"
                files_dir.mkdir(parents=True, exist_ok=True)
                normalized_files: set[str] = set()
                for fname, b64 in input_files.items():
                    safe = _basename(fname)
                    if safe:
                        (files_dir / safe).write_bytes(base64.b64decode(str(b64)))
                        normalized_files.add(safe)
                for fname, b64 in input_files_gz.items():
                    safe = _basename(fname)
                    if safe:
                        (files_dir / safe).write_bytes(gzip.decompress(base64.b64decode(str(b64))))
                        normalized_files.add(safe)

                # Remap relative helper paths inside replay/appearance JSON if uploaded in inputFiles
                for key in ("baseBlend", "baseManifest", "payloadPath", "structurePath", "sourcePath"):
                    if key in input_json:
                        helper_name = _basename(input_json[key])
                        if helper_name in normalized_files:
                            input_json[key] = str(files_dir / helper_name)

                # Remap local public/ texture paths inside any input JSON (walkthrough appearance, interior finishes, etc.)
                def _remap_public(obj):
                    if isinstance(obj, dict):
                        for k, v in obj.items():
                            if isinstance(v, str) and (k == "image" or "public" in v.replace("\\", "/")):
                                norm = v.replace("\\", "/")
                                idx = norm.rfind("/public/")
                                rel = norm[idx + 1:] if idx >= 0 else (norm.lstrip("/") if norm.startswith("/public/") else f"public/{norm.lstrip('/')}")
                                if rel:
                                    cand = APP_DIR / rel
                                    if cand.is_file():
                                        obj[k] = str(cand)
                            else:
                                _remap_public(v)
                    elif isinstance(obj, list):
                        for item in obj:
                            _remap_public(item)

                _remap_public(input_json)

                input_path = tmp_path / "input.json"
                out_dir = tmp_path / "out"
                out_dir.mkdir(parents=True, exist_ok=True)
                input_path.write_text(json.dumps(input_json), encoding="utf-8")

                cli_args, _ = rewrite_args([str(a) for a in args], input_path, out_dir, files_dir)
                cmd = [
                    str(blender_exe),
                    "-b",
                    "--factory-startup",
                    "--threads",
                    "2",
                    "--python-exit-code",
                    "1",
                    "--python",
                    str(script_path),
                    "--",
                    *cli_args,
                ]
                env = {
                    **os.environ,
                    "LIBGL_ALWAYS_SOFTWARE": "1",
                    "VILLA_CYCLES_DEVICE": "CPU",
                    "VILLA_HEADLESS_ENGINE": "CYCLES",
                    "BLENDER_HEADLESS_ENGINE": "CYCLES",
                    "VILLA_DISABLE_EEVEE_RAYTRACING": "1",
                }
                proc = subprocess.run(
                    cmd,
                    cwd=str(APP_DIR),
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=600,
                )
                log_text = (proc.stdout or "") + "\n" + (proc.stderr or "")
                if proc.returncode != 0:
                    return json.dumps(
                        {
                            "ok": False,
                            "error": f"Blender failed ({proc.returncode})",
                            "log": log_text[-8000:],
                        }
                    )

                files_b64: dict[str, str] = {}
                files_gz_b64: dict[str, str] = {}
                for item in out_dir.iterdir():
                    if item.is_file():
                        raw_bytes = item.read_bytes()
                        if len(raw_bytes) > 65536:
                            gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
                            if len(gz_bytes) < len(raw_bytes) * 0.9:
                                files_gz_b64[item.name] = base64.b64encode(gz_bytes).decode("ascii")
                                continue
                        files_b64[item.name] = base64.b64encode(raw_bytes).decode("ascii")

                return json.dumps({"ok": True, "files": files_b64, "filesGz": files_gz_b64, "stdout": log_text[-4000:]})
    except Exception as exc:
        return json.dumps({"ok": False, "error": f"Worker exception: {exc}"})


@spaces.GPU
def check_status():
    return f"Blender ready: {BLENDER_BIN.is_file()}"


with gr.Blocks(title="BrickPilot Blender Worker") as demo:
    gr.Markdown("# BrickPilot Blender 4.3.2 Worker\nThis Space renders 3D villa, solar, interior, and CAD scenes for BrickPilot.")
    status_box = gr.Textbox(label="Worker Status", value=lambda: f"Blender ready: {BLENDER_BIN.is_file()}")
    gr.Button("Refresh Status").click(check_status, outputs=status_box)

    api_in = gr.Textbox(visible=False)
    api_out = gr.Textbox(visible=False)
    api_btn = gr.Button("Render API", visible=False)
    api_btn.click(render_blender, inputs=api_in, outputs=api_out, api_name="render_blender")


if __name__ == "__main__":
    threading.Thread(target=ensure_blender, daemon=True).start()
    demo.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", "7860")),
    )
