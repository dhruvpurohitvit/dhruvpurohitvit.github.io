"""The room and the machine. python tools/room.py preview|bake [day gold night]"""
import sys
sys.path.insert(0, str(__import__('pathlib').Path(__file__).parent))
from kit import *
import random

s = reset()
random.seed(4)
TOP = .76  # height of the desk

# ---- room: x to the right, y away from the viewer, z up ----
X0, X1, Y0, Y1, H = -3.2, 1.95, -3.4, 1.55, 3.3
room = [
    box('floor', ((X0 + X1) / 2, (Y0 + Y1) / 2, -.05), (X1 - X0, Y1 - Y0, .1), 'concrete', 0),
    box('back', ((X0 + X1) / 2, Y1 + .1, H / 2), (X1 - X0 + .4, .2, H), 'plaster', 0),
    box('left', (X0 - .1, (Y0 + Y1) / 2, H / 2), (.2, Y1 - Y0, H), 'plaster', 0),
    box('front', ((X0 + X1) / 2, Y0 - .1, H / 2), (X1 - X0 + .4, .2, H), 'plaster', 0),
    box('ceiling', ((X0 + X1) / 2, (Y0 + Y1) / 2, H + .1), (X1 - X0 + .4, Y1 - Y0 + .4, .2), 'plaster', 0),
]
# right wall with one tall window
WY0, WY1, WZ0, WZ1 = -1.25, 1.38, .42, 2.95
T = .34
for n, y0, y1, z0, z1 in (('ra', Y0, WY0, 0, H), ('rb', WY1, Y1, 0, H), ('rc', WY0, WY1, 0, WZ0), ('rd', WY0, WY1, WZ1, H)):
    room.append(box(n, (X1 + T / 2, (y0 + y1) / 2, (z0 + z1) / 2), (T, y1 - y0, z1 - z0), 'plaster', 0))
room.append(box('sill', (X1 + T / 2 - .05, (WY0 + WY1) / 2, WZ0 + .02), (T + .1, WY1 - WY0 + .06, .045), 'travertine', .004))
FX = X1 + T - .09
for i in range(4):
    room.append(box('mull', (FX, WY0 + (WY1 - WY0) * i / 3, (WZ0 + WZ1) / 2), (.07, .045, WZ1 - WZ0), 'graphite', .004))
for z in (WZ0 + .05, 2.2, WZ1 - .02):
    room.append(box('rail', (FX, (WY0 + WY1) / 2, z), (.07, WY1 - WY0, .045), 'graphite', .004))

# ---- desk ----
desk = [
    box('slab', (.1, .28, TOP - .045), (3.3, 1.12, .09), 'travertine', .007, 4),
    box('leg1', (-1.0, .34, (TOP - .09) / 2), (.34, .8, TOP - .09), 'travertine', .007), box('leg2', (1.25, .34, (TOP - .09) / 2), (.34, .8, TOP - .09), 'travertine', .007),
]
# ---- things on it ----
things = [
    lathe('vase', [(0, 0), (.05, 0), (.062, .006), (.082, .05), (.09, .11), (.08, .17), (.052, .215), (.034, .24), (.031, .262), (.036, .272), (.031, .271), (.026, .258), (.028, .235), (.04, .2)], 'ceramic', (1.05, .56, TOP)),
    lathe('cup', [(0, 0), (.026, 0), (.033, .004), (.04, .03), (.043, .07), (.0435, .084), (.041, .0845), (.0395, .07), (.036, .03), (.026, .012), (0, .01)], 'graphite', (-.42, -.02, TOP)),
    lathe('saucer', [(0, 0), (.045, 0), (.075, .008), (.077, .0105), (.074, .011), (.045, .005), (0, .004)], 'graphite', (-.42, -.02, TOP)),
    box('book1', (-.78, .42, TOP + .016), (.3, .22, .032), 'graphite', .002, rot=.10), box('book2', (-.785, .425, TOP + .045), (.27, .2, .026), 'ceramic', .002, rot=.02), box('book3', (-.775, .42, TOP + .068), (.25, .185, .02), 'wood', .002, rot=.16),
]
for i in range(3):
    things.append(box('sheet', (-.02 + i * .012, -.10 + i * .006, TOP + .0008 + i * .0012), (.21, .15, .0009), 'paper', 0, rot=.32 - i * .07))
pen = lathe('pen', [(0, -.07), (.0012, -.069), (.004, -.058), (.0042, .066), (.0036, .07), (0, .0702)], 'accent', steps=24)
pen.rotation_euler, pen.location = (math.pi / 2, 0, 1.9), (.05, -.13, TOP + .0085)
things.append(pen)


def twig(p, d, length, r, depth):
    """Dry branches made of thin tapered tubes."""
    out, pts = [], [Vector(p)]
    for _ in range(9):
        d = (d + Vector((random.uniform(-.13, .13), random.uniform(-.13, .13), random.uniform(-.03, .09)))).normalized()
        pts.append(pts[-1] + d * length / 9)
        if depth and len(pts) > 3 and random.random() < .62:
            side = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(.1, .8))).normalized()
            out += twig(pts[-1], (d * .8 + side * .7).normalized(), length * .42, r * .55, depth - 1)
    bm = bmesh.new()
    rings = []
    for i, q in enumerate(pts):
        a = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        u = a.orthogonal().normalized(); w = a.cross(u)
        k = r * (1 - .75 * i / len(pts))
        rings.append([bm.verts.new(q + (u * math.cos(t) + w * math.sin(t)) * k) for t in (0, 1.257, 2.513, 3.77, 5.027)])
    for a, b in zip(rings, rings[1:]):
        for j in range(5):
            bm.faces.new((a[j], a[(j + 1) % 5], b[(j + 1) % 5], b[j]))
    out.append(obj('twig', bm, 'wood'))
    if depth < 2:  # small buds
        for q in pts[3::2]:
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=random.uniform(.0035, .006))
            b = obj('bud', bm, 'paper'); b.location = q + Vector((random.uniform(-.004, .004), 0, .003)); out.append(b)
    return out


for a in ((-.25, .06, 1), (.2, .1, 1), (-.03, -.12, 1.1)):
    things += twig((1.05, .56, TOP + .16), Vector(a).normalized(), .62, .0032, 2)

# ---- the machine, 62 cm wide ----
MX, MY = .34, .22
W, D, HH, R = .62, .32, .255, .058
FEET = .022
CZ = TOP + FEET + HH / 2
widths = [.085, .046, .30, .085, .062]
SEG = ['travertine', 'alu', 'alu', 'smoke', 'alu']  # the materials of the rooms inside
GAP = .0075
x = -(sum(widths) + GAP * 4) / 2
segs = []
PX, PZ, PR = 0.0, .004, .092  # the round port
for i, w in enumerate(widths):
    cx = x + w / 2
    x += w + GAP
    o = prism(f'seg{i}', rounded(D, HH, R, 18), w, SEG[i], 0)
    if i == 2:
        bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=PR, depth=.2, location=(PX - 0, -D / 2, PZ), rotation=(math.pi / 2, 0, 0))
        cut(o, bpy.context.object)
        for k in range(16):  # vents on top
            bpy.ops.mesh.primitive_cube_add(size=1, location=(-.105 + k * .014, .03, HH / 2))
            c = bpy.context.object
            c.scale = (.0055, .15, .05)
            cut(o, c)
    if i == 3:  # a glass shell, 6 mm thick, open to both sides
        c = prism('hollow', rounded(D - .012, HH - .012, R - .006, 18), w + .02, 'dark', 0)
        cut(o, c)
    m = o.modifiers.new('b', 'BEVEL'); m.width, m.segments, m.limit_method, m.angle_limit = .0026, 3, 'ANGLE', math.radians(40)
    finish(o)
    o.location = (MX + cx, MY, CZ)
    segs.append(o)
sx = [o.location.x for o in segs]
core = [prism('core', rounded(D - .036, HH - .036, R - .018, 12), sx[3] - sx[0] - widths[3] / 2 + .005, 'dark', .002)]
core[0].location = ((sx[0] + sx[3] - widths[3] / 2) / 2, MY, CZ)
core.append(prism('endcore', rounded(D - .036, HH - .036, R - .018, 12), .03, 'dark', .002)); core[1].location = (sx[4], MY, CZ)
fins = [prism('fin', rounded(D - .075, HH - .075, .036, 12), .0035, 'copper', .0008, 2) for _ in range(7)]
for k, f in enumerate(fins):
    f.location = (sx[3] + (k - 3) * .0125, MY, CZ)
rod = prism('rod', rounded(.012, .012, .0055, 8), widths[3] + .02, 'accent', 0); rod.location = (sx[3], MY - D / 2 + .026, CZ)
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=PR + .004, depth=.2, location=(MX, MY - D / 2, CZ + PZ), rotation=(math.pi / 2, 0, 0))
cut(core[0], bpy.context.object); finish(core[0])
face = MY - D / 2
port = lathe('port', [(PR + .0065, -.003), (PR + .0065, .002), (PR + .005, .0036), (PR - .004, .0036), (PR - .0065, .001), (PR - .0065, -.012), (PR - .016, -.0125), (PR - .017, -.0225), (PR - .027, -.0235), (PR - .028, -.036), (PR - .0385, -.037), (PR - .0395, -.064), (.05, -.066)], 'alu', (MX, face, CZ + PZ), 'y', 160)
tunnel = lathe('tunnel', [(.0525, -.06), (.0525, -.1), (0, -.1)], 'dark', (MX, face, CZ + PZ), 'y')
glass = lathe('glass', [(.0525, -.05), (.05, -.043), (.042, -.036), (.03, -.031), (.015, -.0285), (0, -.028)], 'dark', (MX, face, CZ + PZ), 'y')
led = lathe('led', [(.0032, -.001), (.0032, .0006), (.0022, .0014), (0, .0016)], 'accent', (MX + .128, face, CZ - .088), 'y', 32)
ledring = lathe('ledring', [(.0062, -.002), (.0062, .0008), (.0052, .0012), (.0036, .0006), (.0036, -.002)], 'alu', (MX + .128, face, CZ - .088), 'y', 32)
dial = lathe('dial', [(0, .016), (.0135, .016), (.0152, .0152), (.016, .0135), (.0164, .003), (.0172, .001), (.0172, -.004)], 'ceramic', (sx[1], face + .0005, CZ + .06), 'y', 96)
feet = [lathe('foot', [(0, 0), (.024, 0), (.026, .002), (.026, FEET + .012)], 'dark', (MX + a * .24, MY + b * .1, TOP), steps=48) for a in (-1, 1) for b in (-1, 1)]
machine = segs + core + [port, tunnel, glass, led, ledring, dial, rod] + fins + feet

# ---- light, three times of day ----
STATES = {
    'day': dict(sun=((1, -.40, .74), (1, .92, .80), 9.0, .9), sky=((.80, .89, 1), 5.0), world=.0),
    'gold': dict(sun=((1, -.30, .27), (1, .58, .27), 9.5, 1.1), sky=((.80, .76, .86), 2.3), world=.0),
    'night': dict(sun=((1, -.35, .8), (.42, .58, 1), .22, 1.2), sky=((.16, .26, .52), .42), lamp=1),
}
sky = box('sky', (X1 + T + .12, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2), (.001, WY1 - WY0 + .1, WZ1 - WZ0 + .1), 'dark', 0)
sky.visible_shadow = False
sun = light('SUN', 'sun', (4, 0, 3), (0, 0, 0), (1, 1, 1), 1)
lamp = light('AREA', 'lamp', (-.95, .9, 2.0), (.2, .3, .7), (1, .62, .32), 0, shape='DISK', size=.35)
glow = light('AREA', 'glow', (MX + .1, .95, 1.02), (MX + .3, 1.55, 1.25), (1, .60, .28), 0, shape='RECTANGLE', size=.7, size_y=.1)
# an olive tree outside: only its shadow is seen
leaves = []
for _ in range(9):
    c = Vector((X1 + T + random.uniform(.5, 1.3), random.uniform(-.6, 1.5), random.uniform(2.1, 3.4)))
    for _ in range(26):
        bm = bmesh.new()
        L, Wd = random.uniform(.05, .10), random.uniform(.012, .02)
        bm.faces.new([bm.verts.new(p) for p in ((-L, 0, 0), (0, -Wd, 0), (L, 0, 0), (0, Wd, 0))])
        o = obj('leaf', bm, 'leaf', smooth=False)
        o.location = c + Vector((random.gauss(0, .17), random.gauss(0, .2), random.gauss(0, .16)))
        o.rotation_euler = [random.uniform(0, 6.28) for _ in range(3)]
        leaves.append(o)
tree = join('tree', leaves)


def state(name):
    p = STATES[name]
    d, c, e, ang = p['sun']
    sun.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.color, sun.data.energy, sun.data.angle = c, e, math.radians(ang)
    sky.data.materials[0] = emitter('sky_' + name, *p['sky'])
    lamp.data.energy = 9 if p.get('lamp') else 0
    glow.data.energy = 5 if p.get('lamp') else 0


mode = sys.argv[1]
which = sys.argv[2:] or list(STATES)
if mode == 'preview':
    glass.data.materials[0] = g = bpy.data.materials.new('g')
    b = next(n for n in nodes(g).nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (.01, .01, .012, 1); b.inputs['Roughness'].default_value = .04
    rod.data.materials[0] = led.data.materials[0] = emitter('led', (1, .42, .03), 6)
    camera((-.5, -1.62, 1.2), (.33, .3, .95), 40)
    for n in which:
        state(n)
        s.view_settings.exposure = {'day': -.55, 'gold': .1, 'night': 1.4}[n]
        shot(OUT / f'room_{n}.png', 800, 500, 32)
else:
    PEAK = {'day': 8, 'gold': 5, 'night': .8}
    bpy.context.view_layer.update()
    drop_outside(room, (X0, Y0, 0), (X1, Y1, H))
    room, desk = join('room', room), join('desk', desk + things)
    solid = [o for o in machine if o not in (segs[3], rod, led)]
    light_uv([room]); light_uv([desk]); light_uv(solid)
    if 'day' in which:
        export(OUT / 'room_raw.glb', [room, desk])
        export(OUT / 'machine_raw.glb', machine)
        s.cycles.samples, s.world.light_settings.distance = 64, .07
        room.hide_render = desk.hide_render = tree.hide_render = sky.hide_render = True
        floor = box('under', (MX, MY, TOP - .01), (3, 3, .02), 'dark', 0)
        bake(solid, 'machine_ao', 1024, 'AO')
        room.hide_render = desk.hide_render = tree.hide_render = sky.hide_render = False
        bpy.data.objects.remove(floor)
    s.cycles.samples = 72
    for n in which:
        state(n)
        bake([room], f'room_{n}', 1024, peak=PEAK[n])
        bake([desk], f'desk_{n}', 2048, peak=PEAK[n])
