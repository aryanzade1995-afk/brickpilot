FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    xz-utils \
    libegl1 \
    libgl1 \
    libgl1-mesa-dri \
    libglu1-mesa \
    libx11-6 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrender1 \
    libxxf86vm1 \
    libxkbcommon0 \
    libsm6 \
    libice6 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir gradio==5.*

WORKDIR /app
COPY app.py /app/app.py
COPY blender /app/blender

ENV PYTHONUNBUFFERED=1
EXPOSE 7860

CMD ["python", "app.py"]
