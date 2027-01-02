# Takes a scanned model (object.swift) to one the game can use: upright, its base at the origin, scaled to a size, as many triangles as wanted.
#   Blender -b --factory-startup -P scripts/photos/clean.py -- <in.usdz> <out.glb> <preview.png|-> [longest side in metres] [triangles] [keep above, 0..1]
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'blender'))
from lib import *
import bmesh
A = args()
SIZE, TRIS, ABOVE = float(A[3]) if len(A) > 3 else 3.0, int(A[4]) if len(A) > 4 else 30000, float(A[5]) if len(A) > 5 else 0.0
empty()
bpy.ops.wm.usd_import(filepath=A[0])
parts = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
if len(parts) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new(); bm.from_mesh(ob.data)
# loose scraps go: only the largest piece stays
seen, best = set(), []
for v in bm.verts:
    if v in seen: continue
    seen.add(v); part, todo = [], [v]
    while todo:
        q = todo.pop(); part.append(q)
        for e in q.link_edges:
            o = e.other_vert(q)
            if o not in seen: seen.add(o); todo.append(o)
    if len(part) > len(best): best = part
keep = set(best)
lo, hi = min(v.co.z for v in keep), max(v.co.z for v in keep)
cut = lo + (hi - lo) * ABOVE  # the ground it stood on
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep or v.co.z < cut], context='VERTS')
bm.to_mesh(ob.data); bm.free()
n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
if n > TRIS:
    m = ob.modifiers.new('fewer', 'DECIMATE'); m.ratio = TRIS / n
    bpy.ops.object.modifier_apply(modifier=m.name)
co = [v.co for v in ob.data.vertices]
lo, hi = [min(c[k] for c in co) for k in range(3)], [max(c[k] for c in co) for k in range(3)]
s = SIZE / max(hi[k] - lo[k] for k in range(3))
ob.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
for o in list(bpy.data.objects):
    if o != ob: bpy.data.objects.remove(o)
export(A[1], [ob])
if A[2] != '-': preview(A[2], (0, 0, SIZE * 0.3), SIZE * 2, size=(900, 800))
