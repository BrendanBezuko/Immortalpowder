# The snow sled and the helicopter: plain first versions, made of rounded boxes, tubes and lofted shells. Original shapes, no brands.
#   Blender -b --factory-startup -P scripts/blender/machines.py -- <sled|heli> <out.glb> [preview.png]
# Front is +y here (-z in the game). Parts that move are objects of their own with their hinge at their origin:
# sled: ski_l, ski_r, bars, track. heli: rotor, tail_rotor.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
import bmesh
A = args(); empty()
M = {
    'paint': pbr('paint', (0.62, 0.05, 0.03), 0.28, 0.1), 'white': pbr('white', (0.8, 0.82, 0.84), 0.3),
    'black': pbr('black', (0.018, 0.018, 0.02), 0.55), 'rubber': pbr('rubber', (0.012, 0.012, 0.013), 0.9),
    'metal': pbr('metal', (0.45, 0.46, 0.48), 0.35, 0.95), 'seat': pbr('seat', (0.03, 0.03, 0.035), 0.8),
    'glass': pbr('glass', (0.03, 0.05, 0.07), 0.06, 0.2), 'lamp': pbr('lamp', (0.95, 0.95, 0.85), 0.1), 'red': pbr('red', (0.7, 0.01, 0.01), 0.3),
}
groups = {}
def put(ob, mat, group):
    ob.data.materials.clear(); ob.data.materials.append(M[mat])
    for p in ob.data.polygons: p.use_smooth = True
    groups.setdefault(group, []).append(ob); return ob
def box(c, s, mat, group='body', bevel=0.03, rot=(0, 0, 0), taper=None):
    """taper: (x, z) scale of its front end."""
    me = bpy.data.meshes.new('b'); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        if taper and v.co.y > 0: v.co.x *= taper[0]; v.co.z *= taper[1]
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * 0.45), segments=3, affect='EDGES', profile=0.5)
    bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(ob)
    from mathutils import Euler
    me.transform(Matrix.Translation(c) @ Euler(rot).to_matrix().to_4x4()); return put(ob, mat, group)
def pipe(pts, r, mat, group='body', n=12):
    pts = [Vector(p) for p in pts]; V, F = [], []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); x = d.orthogonal().normalized(); y = d.cross(x)
        q = r[i] if isinstance(r, (list, tuple)) else r
        V += [p + (x * math.cos(2 * math.pi * k / n) + y * math.sin(2 * math.pi * k / n)) * q for k in range(n)]
    for i in range(len(pts) - 1):
        for k in range(n): F.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    F += [tuple(range(n))[::-1], tuple(range((len(pts) - 1) * n, len(pts) * n))]
    return put(mesh('p', V, F), mat, group)
def loft(rings, mat, group='body', n=36, power=2.5, pick=None):
    """A shell through rounded sections: (y, half width, half height, middle height). pick(y, angle) -> material for a face."""
    V, F, K = [], [], []
    for y, w, h, z in rings:
        for k in range(n):
            a = 2 * math.pi * k / n; c, s = math.cos(a), math.sin(a)
            V.append((w * math.copysign(abs(c) ** (2 / power), c), y, z + h * math.copysign(abs(s) ** (2 / power), s)))
    for i in range(len(rings) - 1):
        for k in range(n): F.append((i * n + (k + 1) % n, i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n)); K.append((rings[i][0] + rings[i + 1][0], k + 0.5))
    F += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))[::-1]]; K += [(-99, 0), (99, 0)]
    ob = put(mesh('l', V, F), mat, group)
    if pick:
        names = [mat]
        for p, (y, k) in zip(ob.data.polygons, K):
            m = pick(y / 2, k * 360 / n)
            if m not in names: names.append(m); ob.data.materials.append(M[m])
            p.material_index = names.index(m)
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(ob.data); bm.free()
    return ob
def smooth(keys, k=6):
    out = []
    for i in range(len(keys) - 1):
        for j in range(k):
            t = j / k; t = t * t * (3 - 2 * t); out.append(tuple(a + (b - a) * (j / k if q == 0 else t) for q, (a, b) in enumerate(zip(keys[i], keys[i + 1]))))
    return out + [keys[-1]]

if A[0] == 'sled':  # 3.1 m long, the seat at 0.78 m
    loft(smooth([(-0.15, 0.2, 0.17, 0.68), (0.2, 0.33, 0.25, 0.64), (0.62, 0.36, 0.25, 0.58), (1.0, 0.29, 0.17, 0.52), (1.28, 0.13, 0.07, 0.47)]) + [(1.31, 0.1, 0.05, 0.467), (1.325, 0.04, 0.02, 0.465)], 'paint',
         pick=lambda y, a: 'black' if a > 195 and a < 345 else 'white' if (20 < a < 34 or 146 < a < 160) else 'paint')
    loft(smooth([(-1.3, 0.14, 0.07, 0.72), (-0.9, 0.16, 0.1, 0.74), (-0.4, 0.15, 0.11, 0.76), (0.1, 0.11, 0.09, 0.82)]), 'seat')
    loft(smooth([(-1.55, 0.2, 0.035, 0.58), (-0.6, 0.21, 0.06, 0.57), (0.2, 0.22, 0.08, 0.53)]), 'black', power=5)
    for s in (-1, 1):
        box((s * 0.3, -0.35, 0.33), (0.16, 1.3, 0.035), 'black', bevel=0.012)
        box((s * 0.2, -0.65, 0.45), (0.03, 1.7, 0.22), 'metal', bevel=0.01)
        pipe([(s * 0.16, 0.75, 0.42), (s * 0.47, 0.88, 0.2)], 0.018, 'metal'); pipe([(s * 0.16, 1.0, 0.42), (s * 0.47, 0.9, 0.2)], 0.018, 'metal')
        pipe([(s * 0.22, 0.78, 0.66), (s * 0.45, 0.88, 0.22)], 0.032, 'black'); pipe([(s * 0.25, 0.79, 0.6), (s * 0.4, 0.855, 0.32)], 0.045, 'red')
        g = 'ski_' + ('r' if s > 0 else 'l')
        box((s * 0.49, 0.87, 0.16), (0.05, 0.1, 0.2), 'metal', g, 0.015)
        pipe([(s * 0.49, 1.62, 0.24), (s * 0.49, 1.48, 0.27), (s * 0.49, 1.3, 0.12)], 0.016, 'paint', g)
        V, F = [], []
        for i in range(25):
            t = i / 24; y = 0.38 + 1.27 * t; z = 0.03 + 0.24 * max(0, (t - 0.68) / 0.32) ** 2; w = 0.085 * (1 - 0.6 * max(0, (t - 0.8) / 0.2) ** 2)
            V += [(s * 0.49 - w, y, z), (s * 0.49 - w * 0.35, y, z - 0.022), (s * 0.49 + w * 0.35, y, z - 0.022), (s * 0.49 + w, y, z), (s * 0.49 + w, y, z + 0.018), (s * 0.49 - w, y, z + 0.018)]
            if i: F += [(6 * i + k, 6 * i + (k + 1) % 6, 6 * i - 6 + (k + 1) % 6, 6 * i - 6 + k) for k in range(6)]
        put(mesh('ski', V, F), 'paint', g)
        box((s * 0.15, 1.12, 0.6), (0.14, 0.05, 0.05), 'lamp', bevel=0.02, rot=(0.5, 0, -s * 0.35))
    path = []  # the track, a loop round its wheels, and its paddles
    for i in range(72):
        t = i / 72 * 4.0 + 0.0; L, r = 1.62, 0.16
        u = i / 72 * (2 * L + 2 * math.pi * r)
        if u < L: q = (0.1 - u, 0.05, 0, -1)
        elif u < L + math.pi * r: a = (u - L) / r; q = (0.1 - L - math.sin(a) * r, 0.05 + r - math.cos(a) * r, -math.sin(a), -math.cos(a))
        elif u < 2 * L + math.pi * r: q = (0.1 - L + u - L - math.pi * r, 0.05 + 2 * r, 0, 1)
        else: a = (u - 2 * L - math.pi * r) / r; q = (0.1 + math.sin(a) * r, 0.05 + r + math.cos(a) * r, math.sin(a), math.cos(a))
        path.append(q)
    V, F = [], []
    for y, z, ny, nz in path:
        V += [(-0.19, y, z), (0.19, y, z), (0.19, y - ny * 0.02, z - nz * 0.02), (-0.19, y - ny * 0.02, z - nz * 0.02)]
    N = len(path)
    for i in range(N):
        j = (i + 1) % N; F += [(4 * i + k, 4 * i + (k + 1) % 4, 4 * j + (k + 1) % 4, 4 * j + k) for k in range(4)]
    put(mesh('belt', V, F), 'rubber', 'track')
    for i in range(0, N, 2):
        y, z, ny, nz = path[i]
        box((0, y + ny * 0.022, z + nz * 0.022), (0.37, 0.014, 0.05), 'rubber', 'track', 0.004, (math.atan2(-ny, nz), 0, 0))
    for y in (-1.5, -1.0, -0.5, 0.08):
        for s in (-0.11, 0.11): pipe([(s - 0.02, y, 0.21), (s + 0.02, y, 0.21)], 0.1, 'black', n=20)
    pipe([(0, 0.32, 0.8), (0, 0.14, 1.04)], 0.025, 'black', 'bars')
    pipe([(-0.4, 0.02, 1.07), (-0.2, 0.12, 1.08), (0, 0.14, 1.05), (0.2, 0.12, 1.08), (0.4, 0.02, 1.07)], 0.014, 'black', 'bars')
    for s in (-1, 1): pipe([(s * 0.27, 0.085, 1.077), (s * 0.41, 0.015, 1.07)], 0.02, 'rubber', 'bars'); pipe([(s * 0.25, 0.13, 1.08), (s * 0.38, 0.09, 1.06)], 0.007, 'metal', 'bars')
    box((0, 0.2, 1.04), (0.16, 0.03, 0.09), 'glass', 'bars', 0.012, (-0.5, 0, 0))
    V = [((i / 8 - 0.5) * (0.5 - 0.16 * j / 4), 0.52 - 0.2 * j / 4 - 0.16 * (2 * i / 8 - 1) ** 2, 0.8 + 0.3 * j / 4) for j in range(5) for i in range(9)]
    screen = put(mesh('screen', V, [(9 * j + i, 9 * j + i + 1, 9 * j + i + 10, 9 * j + i + 9) for j in range(4) for i in range(8)]), 'glass', 'body')
    M['glass'].use_backface_culling = False
    pipe([(-0.17, -1.5, 0.6), (-0.17, -1.72, 0.62), (0.17, -1.72, 0.62), (0.17, -1.5, 0.6)], 0.014, 'black')
    box((0, -1.57, 0.61), (0.22, 0.03, 0.05), 'red', bevel=0.01); box((0, -1.62, 0.42), (0.38, 0.02, 0.3), 'rubber', bevel=0.008, rot=(-0.25, 0, 0))
    hinge = {'ski_l': (-0.49, 0.87, 0.2), 'ski_r': (0.49, 0.87, 0.2), 'bars': (0, 0.32, 0.8), 'track': (0, -0.7, 0.21)}
    look = (0, 0, 0.5), 4.6, 32
else:  # 11 m from nose to tail, rotor 10.6 m across, for a pilot and five riders
    def cab(y, a):
        side = 8 < a < 62 or 118 < a < 172
        if y > 2.62 and 5 < a < 175: return 'glass'
        if side and (1.45 < y < 2.5 or -0.1 < y < 1.3): return 'glass'
        return 'white' if a > 180 else 'paint'
    loft(smooth([(-2.0, 0.3, 0.32, 2.15), (-1.2, 0.72, 0.68, 1.88), (-0.2, 0.92, 0.86, 1.72), (1.4, 0.94, 0.9, 1.68), (2.5, 0.84, 0.8, 1.6), (3.2, 0.56, 0.52, 1.42), (3.62, 0.2, 0.18, 1.28)], 10) + [(3.69, 0.13, 0.12, 1.27), (3.72, 0.04, 0.04, 1.265)], 'paint', n=72, power=2.7, pick=cab)
    loft(smooth([(-7.0, 0.1, 0.12, 2.5), (-4.5, 0.17, 0.2, 2.35), (-1.9, 0.31, 0.33, 2.15)]), 'paint', pick=lambda y, a: 'white' if -5.2 < y < -4.9 else 'paint')
    loft(smooth([(-1.7, 0.16, 0.14, 2.62), (-0.9, 0.42, 0.28, 2.66), (0.3, 0.45, 0.3, 2.68), (1.1, 0.2, 0.12, 2.6)]), 'paint')
    for s in (-1, 1):
        pipe([(s * 0.26, -1.0, 2.72), (s * 0.34, -1.6, 2.8)], 0.1, 'metal')
        pipe([(s * 1.12, -1.5, 0.07), (s * 1.12, 2.4, 0.07), (s * 1.12, 2.75, 0.14), (s * 1.12, 2.95, 0.3)], 0.05, 'metal')
        for y in (-0.6, 1.6): pipe([(s * 0.5, y, 0.98), (s * 0.95, y, 0.55), (s * 1.12, y, 0.08)], 0.045, 'metal')
        box((s * 1.08, 0.5, 0.48), (0.26, 2.2, 0.035), 'black', bevel=0.012)
        box((s * 0.55, -5.9, 2.48), (1.0, 0.42, 0.04), 'paint', bevel=0.015, taper=(1, 0.8)); box((s * 1.05, -5.95, 2.5), (0.04, 0.55, 0.5), 'white', bevel=0.015)
        box((s * 0.945, 0.6, 1.5), (0.02, 1.0, 0.03), 'black', bevel=0.006)
    box((0, -7.05, 3.05), (0.07, 0.62, 1.3), 'paint', bevel=0.03, rot=(0.38, 0, 0)); box((0, -6.95, 2.1), (0.06, 0.4, 0.55), 'paint', bevel=0.025, rot=(-0.35, 0, 0))
    box((0, 2.95, 0.93), (0.2, 0.1, 0.06), 'lamp', bevel=0.02); box((0, -7.3, 3.66), (0.05, 0.05, 0.05), 'red', bevel=0.02)
    pipe([(0, 0, 2.85), (0, 0, 3.3)], 0.07, 'metal')
    pipe([(0, 0, 3.22), (0, 0, 3.4)], [0.2, 0.12], 'metal', 'rotor')
    for k in range(4):
        a = k * math.pi / 2; V, F = [], []
        for i in range(13):
            r = 0.25 + 5.05 * i / 12; c = 0.15 if i > 1 else 0.07; tw = 0.16 * (1 - i / 12); z = 3.32 - 0.11 * (i / 12) ** 2
            for dx, dz in ((c, 0), (0.3 * c, 0.02), (-c, 0), (0.3 * c, -0.012)):
                V.append(Matrix.Rotation(a, 3, 'Z') @ Vector((r, dx, z + dz + dx * tw)))
            if i: F += [(4 * i + q, 4 * i + (q + 1) % 4, 4 * i - 4 + (q + 1) % 4, 4 * i - 4 + q) for q in range(4)]
        F.append((48, 49, 50, 51)); put(mesh('blade', V, F), 'black', 'rotor')
    pipe([(0.07, -7.12, 3.0), (0.24, -7.12, 3.0)], 0.05, 'metal', 'tail_rotor')
    for k in range(3):
        a = k * 2.094; d = Vector((0, math.cos(a), math.sin(a)))
        b = box((0, 0, 0), (0.025, 0.14, 0.9), 'black', 'tail_rotor', 0.01); b.data.transform(Matrix.Translation(Vector((0.2, -7.12, 3.0)) + d * 0.47) @ Matrix.Rotation(a - math.pi / 2, 4, 'X'))
    hinge = {'rotor': (0, 0, 3.3), 'tail_rotor': (0.2, -7.12, 3.0)}
    look = (0, -1.4, 1.7), 15, 40
for name, obs in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name
    bm = bmesh.new(); bm.from_mesh(o.data)
    if name != 'body' or A[0] == 'heli': bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for e in bm.edges: e.smooth = len(e.link_faces) < 2 or e.calc_face_angle(0) < 0.7
    bm.to_mesh(o.data); bm.free()
    h = Vector(hinge.get(name, (0, 0, 0))); o.data.transform(Matrix.Translation(-h)); o.location = h
export(A[1])
if len(A) > 2: preview(A[2], look[0], look[1], azimuth=look[2], height=0.32, size=(1000, 750))
