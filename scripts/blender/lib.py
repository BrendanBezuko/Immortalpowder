# Shared by the model scripts. Run them with Blender, which needs no window:
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/blender/spruce.py -- <out.glb> [preview.png] [seed]
# Everything is modelled by these scripts: no downloaded meshes or textures. Metres, and the base of a thing is at the origin.
import bpy, sys, math, random, os
from mathutils import Vector, Matrix, noise

def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

def empty():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mesh(name, verts, faces, uvs=None, mats=None, face_mats=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uvs:
        layer = me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    for m in mats or []:
        me.materials.append(m)
    if face_mats:
        for p, k in zip(me.polygons, face_mats):
            p.material_index = k
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def pbr(name, color=(0.5, 0.5, 0.5), rough=0.8, metal=0.0, **maps):
    """A plain glTF material. maps: color_map, normal_map, rough_map: images. cut: the alpha of color_map cuts it out."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    def img(image, data):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image
        if data:
            image.colorspace_settings.name = 'Non-Color'
        return t
    if maps.get('color_map'):
        t = img(maps['color_map'], False)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if maps.get('cut'):
            r = nt.nodes.new('ShaderNodeMath')
            r.operation = 'GREATER_THAN'
            r.inputs[1].default_value = 0.45
            nt.links.new(t.outputs['Alpha'], r.inputs[0])
            nt.links.new(r.outputs[0], b.inputs['Alpha'])
            m.use_backface_culling = False
    if maps.get('normal_map'):
        t = img(maps['normal_map'], True)
        n = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], n.inputs['Color'])
        nt.links.new(n.outputs[0], b.inputs['Normal'])
    if maps.get('rough_map'):
        t = img(maps['rough_map'], True)
        s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], s.inputs[0])
        nt.links.new(s.outputs['Green'], b.inputs['Roughness'])
    return m

def image(name, w, h, rgba, folder, fmt='JPEG'):
    """rgba: a flat numpy array of w*h*4, from the bottom row up. Written out, so that the export packs it small."""
    im = bpy.data.images.new(name, w, h, alpha=fmt == 'PNG')
    im.pixels.foreach_set(rgba.astype('float32').ravel())
    im.file_format = fmt
    im.filepath_raw = os.path.join(folder, name + ('.png' if fmt == 'PNG' else '.jpg'))
    im.save()
    return im

def export(path, objects=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects or bpy.data.objects:
        if o.type in ('MESH', 'EMPTY'):
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_image_format='AUTO', export_tangents=False, export_animations=False)
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    print(f'EXPORTED {path}: {tris} triangles, {os.path.getsize(path) / 1e6:.1f} MB')

def preview(path, center, distance, azimuth=35, height=0.25, size=(900, 900), samples=48):
    sc = bpy.context.scene
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.data.angle = 0.02
    sun.rotation_euler = (math.radians(52), 0, math.radians(70))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.58, 0.85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
    sc.world = w
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 50
    cam.data.clip_end = 1000
    a = math.radians(azimuth)
    c = Vector(center)
    cam.location = c + Vector((math.cos(a), math.sin(a), height)) * distance
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'  # a few seconds; Cycles takes minutes here
    sc.eevee.taa_render_samples = samples
    sc.view_settings.view_transform = 'AgX'
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
