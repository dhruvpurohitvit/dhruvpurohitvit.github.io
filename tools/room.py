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
    lathe('cup', [(0, 0), (.026, 0), (.033, .004), (.04, .03), (.043, .07), (.0435, .084), (.041, .0845), (.0395, .07), (.036, .03), (.026, .012), (0, .01)], 'graphite', (-.80, -.02, TOP)),
    lathe('saucer', [(0, 0), (.045, 0), (.075, .008), (.077, .0105), (.074, .011), (.045, .005), (0, .004)], 'graphite', (-.80, -.02, TOP)),
    box('book1', (-.78, .42, TOP + .016), (.3, .22, .032), 'graphite', .002, rot=.10), box('book2', (-.785, .425, TOP + .045), (.27, .2, .026), 'ceramic', .002, rot=.02), box('book3', (-.775, .42, TOP + .068), (.25, .185, .02), 'wood', .002, rot=.16),
]


def flat(name, x, y, rot, w, h, lift):
    """A photo or card on the desk. Its top shows the whole picture; the page paints it."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * .0012))
    o = obj(name, bm, name, 0, smooth=False)
    uv = o.data.uv_layers['UVMap']
    for p in o.data.polygons:
        for li in p.loop_indices:
            c = o.data.vertices[o.data.loops[li].vertex_index].co
            uv.data[li].uv = (c.x / w + .5, c.y / h + .5) if p.normal.z > .5 else (.01, .01)
    o.location, o.rotation_euler = (x, y, TOP + .0009 + lift * .0014), (0, 0, rot)
    return o


for i, (x, y, r) in enumerate(((.03, -.165, .16), (.195, -.17, -.09), (.36, -.155, .05), (.535, -.17, -.13), (.70, -.16, .10))):
    things.append(flat(f'print{i}', x, y, r, .14, .168, i % 2))
for i, (x, y, r) in enumerate(((-.21, -.165, .05), (-.44, -.16, -.06), (-.21, .0, -.04), (-.44, .01, .05))):
    things.append(flat(f'card{i}', x, y, r, .21, .14, i % 2))
pen = lathe('pen', [(0, -.07), (.0012, -.069), (.004, -.058), (.0042, .066), (.0036, .07), (0, .0702)], 'accent', steps=24)
pen.rotation_euler, pen.location = (math.pi / 2, 0, 1.9), (-.02, .03, TOP + .0045)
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

# ---- the instant camera, 38 cm wide. Its face looks at the viewer, towards -y ----
MX, FACE, BACK = .34, .06, .32
LZ = TOP + .180  # centre of the lens
W = .37


def slab(name, pts, w, material, x=0, bevel=.012, segments=5):
    """A side view of (y, z) points, z above the desk, pushed out to width w."""
    o = prism(name, [(y, z + TOP) for y, z in pts], w, material, bevel, segments)
    o.location.x = MX + x
    return o


def hole(o, size, at):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    c = bpy.context.object; c.scale = size
    bpy.context.view_layer.update()
    cut(o, c)


def ring(name, profile, material, x=0, z=0, y=FACE, steps=128):
    return lathe(name, profile, material, (MX + x, y, LZ + z), 'y', steps)


def knurl(name, r, depth, y, material, n=72, tooth=.0022, x=0, z=0):
    pts = []
    for i in range(n * 4):
        a, k = 2 * math.pi * i / (n * 4), r + (tooth if i % 4 in (1, 2) else 0)
        pts.append((k * math.cos(a), k * math.sin(a)))
    o = prism(name, pts, depth, material, .0006, 1, 'y')
    o.location = (MX + x, y, LZ + z)
    return o


def inner(o, r, y0, y1):
    """Hollows a barrel part, so that one can look into it."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=r, depth=abs(y1 - y0), location=(o.location.x, (y0 + y1) / 2, o.location.z), rotation=(math.pi / 2, 0, 0))
    bpy.context.view_layer.update()
    cut(o, bpy.context.object); finish(o)
    return o


chin = slab('chin', ((.006, .022), (.33, .022), (.33, .092), (.006, .079)), W + .012, 'black', bevel=.010)
hole(chin, (.156, .06, .0065), (MX, .006, TOP + .050)); finish(chin)
lip = [box('lip', (MX, .0045, TOP + .050 + s * .0062), (.176, .006, .004), 'alu', .0014) for s in (-1, 1)]
body = slab('body', ((FACE + .006, .080), (BACK, .080), (BACK, .272), (FACE + .006, .272)), W, 'leather', bevel=.016)
plate = slab('plate', ((FACE, .088), (FACE + .02, .088), (FACE + .02, .272), (FACE, .272)), W - .022, 'cream', bevel=.004)
band = slab('band', ((FACE - .001, .270), (BACK + .002, .270), (BACK + .002, .279), (FACE - .001, .279)), W + .004, 'alu', bevel=.002, segments=2)
hood = slab('hood', ((FACE + .004, .277), (BACK - .012, .277), (BACK - .045, .345), (FACE + .036, .352), (FACE + .010, .340)), W - .004, 'cream', bevel=.014)
# flash and viewfinder in the hood
FZ = TOP + .313
hole(hood, (.142, .05, .046), (MX - .085, FACE + .012, FZ)); hole(hood, (.070, .06, .040), (MX + .102, FACE + .012, FZ)); finish(hood)
flash = [box('flash', (MX - .085, FACE + .030, FZ), (.136, .006, .042), 'paper', .001)]
frame = []
for x, w, h in ((-.085, .150, .054), (.102, .078, .048)):
    for s in (-1, 1):
        frame.append(box('frame', (MX + x, FACE + .008, FZ + s * h / 2), (w + .006, .010, .005), 'alu', .0014))
        frame.append(box('frame', (MX + x + s * w / 2, FACE + .008, FZ), (.005, .010, h), 'alu', .0014))
finder = [box('finder', (MX + .102, FACE + .034, FZ), (.066, .004, .036), 'dark', .001)]
finderlens = [lathe('glass_finder', [(.0165, .0), (.015, .003), (.009, .0055), (0, .0065)], 'dark', (MX + .102, FACE + .030, FZ), 'y', 64), lathe('finderring', [(.0195, -.002), (.0195, .004), (.0165, .0045), (.0165, -.002)], 'alu', (MX + .102, FACE + .030, FZ), 'y', 64)]
# lens: a fixed mount, and a barrel that turns and moves out
mount = [ring('mount', [(.100, -.002), (.100, .004), (.098, .006), (.090, .006), (.089, .012), (.086, .013), (.084, .013), (.084, -.002)], 'alu', steps=160)]
b0 = inner(knurl('barrel', .0790, .020, FACE - .026, 'black', 90), .066, FACE - .012, FACE - .040)
b1 = ring('barrel', [(.0800, .008), (.0800, .015), (.0790, .016)], 'alu')
b2 = ring('barrel', [(.0785, .034), (.0770, .040), (.0770, .052), (.0755, .054), (.0715, .054), (.0705, .052), (.0700, .043), (.0560, .040), (.0550, .031), (.0440, .028), (.0430, .012), (.0400, .010)], 'black', steps=160)
b3 = ring('barrel', [(.0778, .0385), (.0788, .0390), (.0788, .0420), (.0778, .0425)], 'alu', steps=160)
b4 = ring('barrel', [(.0565, .0398), (.0565, .0412), (.0540, .0412), (.0535, .0398)], 'button', steps=160)
tab = prism('barrel', rounded(.020, .012, .004, 6), .014, 'black', .002, 3, 'y'); tab.location = (MX + .0835, FACE - .026, LZ + .004)
glass = ring('glass', [(.0435, .012), (.041, .0185), (.034, .0245), (.023, .0285), (.011, .0305), (0, .031)], 'dark')
barrel = [b0, b1, b2, b3, b4, tab, glass]
# shutter button, dial, light and screws on the front
shutter = [ring('shutter', [(0, .016), (.0125, .016), (.0152, .0150), (.0165, .0125), (.0168, 0)], 'button', .140, -.050, steps=64)]
dial = [knurl('dial', .0150, .012, FACE - .007, 'alu', 40, .0011, -.140, -.050), ring('dial', [(0, .0142), (.0125, .0142), (.0135, .0130)], 'black', -.140, -.050, steps=64), box('dial', (MX - .140, FACE - .0142, LZ - .050 + .0075), (.0018, .0016, .008), 'cream', .0003)]
front = [ring('shutterring', [(.0225, -.002), (.0225, .003), (.0210, .0045), (.0180, .0040), (.0180, -.002)], 'alu', .140, -.050, steps=64), ring('dialring', [(.0215, -.002), (.0215, .0012), (.0205, .0018), (0, .0018)], 'black', -.140, -.050, steps=64)]
led = ring('led', [(.0036, -.001), (.0036, .0012), (.0024, .0022), (0, .0026)], 'accent', .140, .062, steps=32)
front.append(ring('ledring', [(.0066, -.002), (.0066, .0014), (.0056, .002), (.0038, .001), (.0038, -.002)], 'alu', .140, .062, steps=32))
for x, z in ((-.166, .082), (.166, .082), (-.166, -.082), (.166, -.082)):
    front.append(ring('screw', [(0, .0010), (.0032, .0012), (.0040, .0006), (.0040, -.001)], 'alu', x, z, steps=32))
# the back: film door, latch and eyepiece
back = [slab('door', ((BACK - .004, .096), (BACK + .008, .096), (BACK + .008, .258), (BACK - .004, .258)), W - .06, 'black', bevel=.004), box('latch', (MX, BACK + .011, TOP + .245), (.05, .008, .012), 'alu', .002),
        box('eye', (MX - .102, BACK - .020, TOP + .312), (.052, .03, .036), 'black', .004), box('eyeglass', (MX - .102, BACK - .003, TOP + .312), (.034, .002, .020), 'dark', .0005)]
for i in range(9):
    back.append(box('rib', (MX, BACK + .0088, TOP + .118 + i * .012), (W - .10, .003, .004), 'black', .001))
# side lugs and a leather strap that lies on the desk
sides = [prism('lug', rounded(.022, .022, .009, 8), .008, 'alu', .0015, 2) for _ in (0, 1)]
for o, s in zip(sides, (-1, 1)):
    o.location = (MX + s * (W / 2 + .003), .20, TOP + .240)


def ribbon(points, width, thick, material):
    from mathutils.geometry import interpolate_bezier
    P = [Vector(p) for p in points]
    line = []
    for i in range(len(P) - 1):
        a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        line += interpolate_bezier(b, b + (c - a) / 6, c - (d - b) / 6, c, 14)[:-1]
    line.append(P[-1])
    bm, rows = bmesh.new(), []
    for i, p in enumerate(line):
        t = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        # the flat side faces outwards where it hangs, and upwards where it lies
        down = min(1, max(0, (p.z - TOP - .004) / .10))
        n = (Vector((1, 0, .15)) * down + Vector((0, 0, 1)) * (1 - down)).normalized()
        side = t.cross(n).normalized(); n = side.cross(t).normalized()
        rows.append([bm.verts.new(p + side * a * width / 2 + n * b * thick / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for a, b in zip(rows, rows[1:]):
        for j in range(4):
            bm.faces.new((a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]))
    for r in (rows[0], rows[-1]):
        bm.faces.new(r)
    return obj('strap', bm, material, .0006, 2)


R = MX + W / 2
strap = [ribbon(((R + .008, .20, TOP + .246), (R + .022, .198, TOP + .20), (R + .034, .19, TOP + .10), (R + .060, .165, TOP + .018), (R + .13, .10, TOP + .0035), (R + .25, .06, TOP + .0030), (R + .36, .14, TOP + .0030), (R + .35, .28, TOP + .0030), (R + .20, .36, TOP + .0030), (R + .07, .34, TOP + .012), (R + .030, .27, TOP + .10), (R + .018, .215, TOP + .20), (R + .008, .20, TOP + .238)), .016, .0024, 'leather')]
feet = [lathe('foot', [(0, 0), (.014, 0), (.016, .002), (.016, .026)], 'black', (MX + a * .15, .17 + b * .12, TOP), steps=48) for a in (-1, 1) for b in (-1, 1)]
still = [chin, body, plate, band, hood, *lip, *frame, *finder, *finderlens, *mount, *front, *back, *sides, *strap, *feet]
# few objects means few draw calls: one per material, and one for each part that moves
groups = {}
for o in still:
    groups.setdefault(o.data.materials[0].name.split('.')[0], []).append(o)
barrel.remove(glass)
machine = [join('still_' + k, v) for k, v in groups.items()] + [join('barrel', barrel), join('shutter', shutter), join('dial', dial), join('glass', [glass]), join('flash', flash), join('led', [led])]
led = machine[-1]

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


s = bpy.context.scene
mode = sys.argv[1]
which = sys.argv[2:] or list(STATES)
if mode == 'preview':
    led.data.materials[0] = emitter('led', (1, .42, .03), 6)
    camera((-.5, -1.62, 1.2), (.33, .3, .95), 40)
    for n in which:
        state(n)
        s.view_settings.exposure = {'day': -.55, 'gold': .1, 'night': 1.4}[n]
        for tag, at, to, lens in (('', (-.5, -1.62, 1.2), (.33, .3, .95), 40), ('_near', (-.12, -.75, 1.12), (.34, .1, .93), 40), ('_back', (.95, 1.25, 1.2), (.34, .2, .92), 40), ('_top', (-.1, -.75, 1.75), (.1, -.06, .76), 40)):
            if tag and n != which[0]:
                continue
            camera(at, to, lens)
            shot(OUT / f'room_{n}{tag}.png', 960, 600, 40)
else:
    PEAK = {'day': 8, 'gold': 5, 'night': .8}
    bpy.context.view_layer.update()
    drop_outside(room, (X0, Y0, 0), (X1, Y1, H))
    room, desk = join('room', room), join('desk', desk + things)
    solid = [o for o in machine if o is not led]
    light_uv([room]); light_uv([desk]); light_uv(solid)
    if 'day' in which:
        export(OUT / 'room_raw.glb', [room, desk])
        export(OUT / 'machine_raw.glb', machine)
        s.cycles.samples, s.world.light_settings.distance = 64, .07
        room.hide_render = desk.hide_render = tree.hide_render = sky.hide_render = True
        floor = box('under', (MX, .19, TOP - .01), (3, 3, .02), 'dark', 0)
        bake(solid, 'machine_ao', 1024, 'AO')
        room.hide_render = desk.hide_render = tree.hide_render = sky.hide_render = False
        bpy.data.objects.remove(floor)
    s.cycles.samples = 72
    for n in which:
        state(n)
        bake([room], f'room_{n}', 1024, peak=PEAK[n])
        bake([desk], f'desk_{n}', 2048, peak=PEAK[n])
