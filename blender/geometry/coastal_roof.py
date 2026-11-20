"""Continuous hip-roof surface over canonical roof regions, with real voids.
All coordinates are input millimetres. No room-sized cap placement is inferred.
"""
import math
from collections import Counter, defaultdict
from pathlib import Path


def roof_planes(roof):
    bounds=roof['bounds'];x0,y0=bounds['x'],bounds['y'];x1,y1=x0+bounds['w'],y0+bounds['h']
    thickness=roof['thicknessMm'];rise=roof['heightMm']-thickness
    if min(bounds['w'],bounds['h'],thickness,rise)<=0: raise ValueError('Invalid continuous roof dimensions')
    slope=min(math.tan(math.radians(roof['pitchDeg'])),rise/(min(bounds['w'],bounds['h'])/2))
    return [(slope,0,-slope*x0),(-slope,0,slope*x1),(0,slope,-slope*y0),(0,-slope,slope*y1)]


def roof_mesh(roof):
    regions=roof['regions']
    if not regions: raise ValueError('Continuous roof has no source regions')
    planes=roof_planes(roof)
    thickness=roof['thicknessMm']
    xs=sorted({v for r in regions for v in (r['x'],r['x']+r['w'])})
    ys=sorted({v for r in regions for v in (r['y'],r['y']+r['h'])})
    vertices=[];faces=[];index={}
    def vertex(x,y,z):
        key=tuple(round(v,6) for v in (x,y,z))
        if key not in index: index[key]=len(vertices);vertices.append(key)
        return index[key]
    def clip(poly,a,b,c):
        out=[]
        for p,q in zip(poly,poly[1:]+poly[:1]):
            fp=a*p[0]+b*p[1]+c;fq=a*q[0]+b*q[1]+c
            if fp<=1e-7:out.append(p)
            if (fp < -1e-7 and fq > 1e-7) or (fp > 1e-7 and fq < -1e-7):
                ratio=fp/(fp-fq);out.append((p[0]+ratio*(q[0]-p[0]),p[1]+ratio*(q[1]-p[1])))
        return out
    for xa,xb in zip(xs,xs[1:]):
        for ya,yb in zip(ys,ys[1:]):
            cx,cy=(xa+xb)/2,(ya+yb)/2
            if not any(r['x']<cx<r['x']+r['w'] and r['y']<cy<r['y']+r['h'] for r in regions):continue
            for plane in planes:
                poly=[(xa,ya),(xb,ya),(xb,yb),(xa,yb)]
                for other in planes:
                    if other==plane:continue
                    poly=clip(poly,*(a-b for a,b in zip(plane,other)))
                    if len(poly)<3:break
                if len(poly)<3:continue
                area=abs(sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(poly,poly[1:]+poly[:1])))/2
                if area<.001:continue
                face=[]
                for x,y in poly:
                    z=roof['elevationMm']+thickness+plane[0]*x+plane[1]*y+plane[2]
                    i=vertex(x,y,z)
                    if not face or face[-1]!=i:face.append(i)
                if face[0]==face[-1]:face.pop()
                if len(face)>=3:faces.append(face)
    # Matching lower skin and perimeter fascia, including shaft/courtyard edges.
    top_count=len(vertices);top_faces=list(faces)
    vertices.extend((x,y,z-thickness) for x,y,z in vertices[:top_count])
    faces.extend([i+top_count for i in reversed(face)] for face in top_faces)
    edges=Counter(tuple(sorted((a,b))) for f in top_faces for a,b in zip(f,f[1:]+f[:1]))
    for f in top_faces:
        for a,b in zip(f,f[1:]+f[:1]):
            if edges[tuple(sorted((a,b)))]==1:faces.append([a,a+top_count,b+top_count,b])
    return vertices,faces



def _closure_mesh(roof):
    # At a stepped wall or behind an eave the sloping underside may sit above
    # the ceiling slab. Close that joint with the wall finish, never a gap.
    planes = roof_planes(roof)
    datum = roof['elevationMm']
    vertices, faces = [], []
    for edge in roof.get('wallEdges', []):
        a, b = edge['a'], edge['b']
        start = [px*a['x'] + py*a['y'] + shift for px, py, shift in planes]
        end = [px*b['x'] + py*b['y'] + shift for px, py, shift in planes]
        cuts = {0., 1.}
        for i in range(len(planes)):
            for j in range(i):
                first, last = start[i]-start[j], end[i]-end[j]
                if first * last < 0:
                    cuts.add(first / (first-last))
        cuts = sorted(cuts)
        for lo, hi in zip(cuts, cuts[1:]):
            def point(t):
                return (a['x']+(b['x']-a['x'])*t, a['y']+(b['y']-a['y'])*t,
                        datum+max(0., min(z+(w-z)*t for z,w in zip(start,end))))
            left, right = point(lo),point(hi)
            if max(left[2],right[2]) <= datum+.01:
                continue
            i = len(vertices)
            vertices.extend([(left[0],left[1],datum),(right[0],right[1],datum),right,left])
            faces.append([i,i+1,i+2,i+3])
    return vertices, faces


def _roof_object(scene, roof, name, vertices, faces):
    import bpy
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v*.001 for v in p) for p in vertices], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collections['MASSING'].objects.link(obj)
    obj['source_id'] = roof['sourceFloorId']
    obj['source_plan_id'] = scene.plan_id
    obj['roof_revision'] = roof['revision']
    return obj


def _apply_tiles(mesh, materials):
    import bpy
    material = bpy.data.materials.new('Coastal fired clay roof courses')
    material.use_nodes = True
    material['asset_pbr'] = True
    nodes = material.node_tree.nodes
    shader = nodes['Principled BSDF']
    shader.inputs['Roughness'].default_value = .81
    atlas = nodes.new('ShaderNodeTexImage')
    texture = Path(__file__).resolve().parents[2] / 'public/exterior-assets/coastal-clay-courses.jpg'
    atlas.image = bpy.data.images.load(str(texture), check_existing=True)
    if not atlas.image.packed_file:
        atlas.image.pack()
    material.node_tree.links.new(atlas.outputs['Color'], shader.inputs['Base Color'])
    for finish in (material, materials['wood']):
        mesh.materials.append(finish)
    uv = mesh.uv_layers.new(name='Roof tile courses')
    joints = defaultdict(list)
    for face in mesh.polygons:
        if face.normal.z <= .1:
            face.material_index = 1
            continue
        normal = face.normal
        cross_x = abs(normal.y) >= abs(normal.x)
        slope_scale = 1 / max(normal.z, .001)
        downhill = 1 if (normal.y if cross_x else normal.x) > 0 else -1
        for loc in face.loop_indices:
            v = mesh.vertices[mesh.loops[loc].vertex_index].co
            across, run = (v.x,v.y) if cross_x else (v.y,v.x)
            uv.data[loc].uv = (across / 1.0, downhill * run * slope_scale / 1.28)
        for key in face.edge_keys:
            joints[key].append(normal.copy())
    return [edge for edge, normals in joints.items() if len(normals)==2 and normals[0].dot(normals[1]) < .9999]


def _ridge_mesh(mesh, ridges):
    # One batched mesh for the rounded clay hip and ridge caps.
    from mathutils import Vector
    vertices, faces = [], []
    for a,b in ridges:
        start,end = [mesh.vertices[i].co*1000 for i in (a,b)]
        axis = end - start
        if axis.length < 4:
            continue
        across = axis.cross(Vector((0,0,1))).normalized()
        up = across.cross(axis.normalized()).normalized()
        first = len(vertices)
        for center in (start,end):
            for j in range(7):
                angle = math.pi*j/6
                vertices.append(tuple(center + across*(58*math.cos(angle)) + up*(53*math.sin(angle))))
        faces.extend((first+j,first+j+7,first+j+8,first+j+1) for j in range(6))
        faces.append(tuple(first+j for j in range(7)))
        faces.append(tuple(first+7+j for j in reversed(range(7))))
        faces.append((first,first+6,first+13,first+7))
    return vertices,faces


def create_coastal_roof(scene,roof):
    import bmesh
    vertices,faces=roof_mesh(roof)
    obj = _roof_object(scene,roof,'Coastal_Continuous_Hip_Roof',vertices,faces)
    mesh = obj.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if 'wallEdges' not in roof:
        mesh.materials.append(scene.materials.get('roof',scene.materials['stone']))
        return obj
    obj['material_role'] = 'roof'
    ridges = _apply_tiles(mesh, scene.materials)
    trim_v, trim_f = _ridge_mesh(mesh, ridges)
    if trim_f:
        cap = _roof_object(scene,roof,'Coastal_Clay_Hip_and_Ridge_Caps',trim_v,trim_f)
        cap.data.materials.append(scene.materials.get('roof',scene.materials['stone']))
    wall_v,wall_f = _closure_mesh(roof)
    if wall_f:
        closure = _roof_object(scene,roof,'Coastal_Eave_Wall_Closure',wall_v,wall_f)
        closure.data.materials.append(scene.materials['wall'])
    return obj
