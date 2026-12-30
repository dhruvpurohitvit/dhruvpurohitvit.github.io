"""Shared Blender helpers. Blender runs as a Python module: pip install bpy==5.3.1"""
import bpy, bmesh, math
from mathutils import Vector
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEX, ASSETS, OUT = ROOT / 'engine/assets/tex', ROOT / 'engine/assets', ROOT / 'tools/out'
OUT.mkdir(exist_ok=True)

# name: base texture, tint, roughness, metalness, size of one texture tile in metres
MATS = {
    'travertine': ('travertine', (1, 1, 1), .4, 0, 1.4), 'plaster': ('plaster', (.80, .775, .735), .85, 0, 2.2),
    'concrete': ('plaster', (.42, .415, .41), .6, 0, 2.6), 'graphite': ('plaster', (.075, .076, .08), .55, 0, 1.2),
    'ceramic': ('plaster', (.86, .845, .815), .5, 0, .9), 'alu': (None, (.78, .78, .775), .32, 1, .3),
    'anodised': (None, (.40, .405, .41), .42, .6, .6), 'copper': (None, (.85, .50, .32), .28, 1, .3), 'smoke': (None, (.05, .05, .055), .06, 0, 1), 'dark': (None, (.02, .02, .022), .4, 0, .3), 'paper': ('paper', (.93, .915, .88), .9, 0, .25),
    'leather': (None, (.30, .125, .05), .5, 0, .06), 'cream': (None, (.80, .745, .64), .42, 0, .5), 'black': (None, (.022, .022, .024), .45, 0, .5), 'button': (None, (.85, .20, .02), .35, 0, .3),
    **{f'print{i}': (None, (.6, .58, .54), .4, 0, 1) for i in range(5)}, **{f'card{i}': (None, (.86, .83, .76), .8, 0, 1) for i in range(4)},
    'wood': ('plaster', (.26, .16, .095), .55, 0, .6), 'leaf': (None, (.12, .15, .07), .7, 0, 1), 'accent': (None, (.89, .36, .004), .4, 0, .3),
}


def reset(samples=64):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples, s.cycles.use_denoising, s.cycles.max_bounces, s.cycles.diffuse_bounces = samples, True, 8, 5
    s.cycles.sample_clamp_indirect = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.bake.margin = 8
    s.world = bpy.data.worlds.new('w')
    s.view_settings.view_transform = 'ACES 1.3' if 'ACES 1.3' in [i.name for i in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items] else 'AgX'
    return s


def nodes(owner):
    if hasattr(owner, 'use_nodes') and not owner.node_tree:
        owner.use_nodes = True
    return owner.node_tree


def mat(name, bake=False):
    key = name + ('_bake' if bake else '')
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    tex, tint, rough, metal, tile = MATS[name]
    m = bpy.data.materials.new(key)
    t = nodes(m)
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*tint, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = 0 if bake else metal
    if name == 'smoke' and not bake:
        b.inputs['Transmission Weight'].default_value, b.inputs['IOR'].default_value = 1, 1.45
        b.inputs['Base Color'].default_value = (.32, .31, .30, 1)
    if tex:
        uv, mp, im, mx = (t.nodes.new(k) for k in ('ShaderNodeUVMap', 'ShaderNodeMapping', 'ShaderNodeTexImage', 'ShaderNodeVectorMath'))
        uv.uv_map = 'UVMap'
        mp.inputs['Scale'].default_value = (1 / tile,) * 3
        im.image = bpy.data.images.load(str(TEX / f'{tex}.webp'), check_existing=True)
        mx.operation = 'MULTIPLY'
        mx.inputs[1].default_value = tint
        t.links.new(uv.outputs[0], mp.inputs[0]); t.links.new(mp.outputs[0], im.inputs[0])
        t.links.new(im.outputs[0], mx.inputs[0]); t.links.new(mx.outputs[0], b.inputs['Base Color'])
    return m


def emitter(name, color, strength):
    m = bpy.data.materials.new(name)
    t = nodes(m)
    t.nodes.clear()
    e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    e.inputs[0].default_value, e.inputs[1].default_value = (*color, 1), strength
    t.links.new(e.outputs[0], o.inputs[0])
    return m


def obj(name, bm, material, bevel=0, segments=3, smooth=True, angle=35):
    """Turns a bmesh into an object, with bevelled edges and UVs measured in metres."""
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat(material) if isinstance(material, str) else material)
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, segments, 'ANGLE', math.radians(angle)
    finish(o, smooth, angle)
    return o


def finish(o, smooth=True, angle=35):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
        w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier='w')
    box_uv(o)


def box_uv(o):
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        a = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = ((v.y, v.z), (v.x, v.z), (v.x, v.y))[a]


def box(name, center, size, material, bevel=.004, segments=3, rot=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    o = obj(name, bm, material, bevel, segments)
    o.location, o.rotation_euler = center, (0, 0, rot)
    return o


def lathe(name, profile, material, center=(0, 0, 0), axis='z', steps=96):
    """Spins a list of (radius, height) points round an axis."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((a, b)) for a, b in zip(vs, vs[1:])]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=steps)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    o = obj(name, bm, material)
    if axis == 'y':  # faces the viewer, towards -y
        o.data.transform(__import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'X'))
        box_uv(o)
    o.location = center
    return o


def prism(name, outline, depth, material, bevel=.004, segments=3, axis='x'):
    """Pushes a closed outline of (a, b) points along an axis, centred on it."""
    bm = bmesh.new()
    put = {'x': lambda a, b, d: (d, a, b), 'y': lambda a, b, d: (a, d, b), 'z': lambda a, b, d: (a, b, d)}[axis]
    f = bm.faces.new([bm.verts.new(put(a, b, -depth / 2)) for a, b in outline])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    d = Vector(put(0, 0, depth))
    bmesh.ops.translate(bm, vec=d, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    return obj(name, bm, material, bevel, segments)


def rounded(w, h, r, n=14):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def cut(o, cutter):
    m = o.modifiers.new('c', 'BOOLEAN')
    m.object, m.operation, m.solver = cutter, 'DIFFERENCE', 'EXACT'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='c')
    bpy.data.objects.remove(cutter)
    while len(o.data.materials) > 1:  # the cutter leaves an empty slot behind
        o.data.materials.pop()
    for f in o.data.polygons:
        f.material_index = 0


def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    objs[0].name = objs[0].data.name = name
    return objs[0]


def drop_outside(objs, low, high, eps=.02):
    """Removes faces on the far side of walls. Nobody sees them, and they waste light map space."""
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data)
        M = o.matrix_world
        gone = []
        for f in bm.faces:
            c, n = M @ f.calc_center_median(), (M.to_3x3() @ f.normal).normalized()
            if any((n[a] > .7 and c[a] > high[a] + eps) or (n[a] < -.7 and c[a] < low[a] - eps) for a in range(3)):
                gone.append(f)
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        bm.to_mesh(o.data); bm.free()


def light_uv(objs, margin=.004):
    """One shared light map layout for all given objects."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        o.data.uv_layers.active = o.data.uv_layers.new(name='Light')
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def quiet(a):
    """Removes bake noise but keeps the edges of sunlight. Black gaps between the islands stay out of it."""
    import cv2
    import numpy as np
    a = np.ascontiguousarray(a)
    on = (a.max(axis=2) > 0).astype(np.float32)[..., None]
    a = np.where(on > 0, cv2.medianBlur(a, 5), a)
    soft = a.astype(np.float32)
    for reach, step in ((11, 34), (13, 20), (13, 12)):
        soft = cv2.bilateralFilter(soft, reach, step, reach / 2.2)
    return np.where(on > 0, np.maximum(soft, 1), 0).round().astype(np.uint8)


def bake(objs, name, size, kind='DIFFUSE', peak=4.0):
    """Bakes light without surface colour. Saved as webp: value = (light / peak) in sRGB."""
    import numpy as np
    from PIL import Image
    img = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    slots = [s for o in objs for s in o.material_slots]
    own = [s.material for s in slots]
    for s in slots:
        base = s.material.name.split('.')[0]
        if kind == 'DIFFUSE' and base in MATS:
            s.material = mat(base, bake=True)
        n = nodes(s.material).nodes.new('ShaderNodeTexImage')
        n.image = img
        s.material.node_tree.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(pass_filter={'DIRECT', 'INDIRECT'}) if kind == 'DIFFUSE' else {}
    bpy.ops.object.bake(type=kind, margin=8, use_clear=False, **kw)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, -1)[::-1, :, :3]
    np.save(OUT / f'{name}.npy', a)
    a = np.clip(a / (peak if kind == 'DIFFUSE' else 1), 0, 1)
    if kind == 'DIFFUSE':
        a = np.where(a <= .0031308, a * 12.92, 1.055 * np.power(np.maximum(a, 1e-9), 1 / 2.4) - .055)
    a = (a * 255 + .5).astype(np.uint8)
    if kind == 'DIFFUSE':  # Blender does not denoise bakes
        a = quiet(a)
    Image.fromarray(a).save(ASSETS / f'{name}.webp', quality=88, method=6)
    for s, m in zip(slots, own):
        for n in [n for n in s.material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image == img]:
            s.material.node_tree.nodes.remove(n)
        s.material = m
    bpy.data.images.remove(img)


def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), use_selection=True, export_image_format='NONE', export_apply=True, export_yup=True)


def camera(loc, look, lens=50):
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(c)
    c.location = loc
    c.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    c.data.lens = lens
    bpy.context.scene.camera = c
    return c


def light(kind, name, loc, look, color, power, **kw):
    d = bpy.data.lights.new(name, kind)
    d.color, d.energy = color, power
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def shot(path, w, h, samples):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.cycles.samples = w, h, samples
    s.render.filepath = str(path)
    s.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
