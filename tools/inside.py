"""The five rooms inside the machine. python tools/inside.py preview|bake|export [0 1 2 3 4]"""
import sys
sys.path.insert(0, str(__import__('pathlib').Path(__file__).parent))
from kit import *

MATS['travertine'] = ('travertine', (1.12, 1.1, 1.06), .4, 0, 3.6)  # bigger stone inside
LENGTH, X, YF, YB, H = 11.0, 4.5, -6.0, 4.5, 5.0
PX, PZ, PR = -2.5, 1.95, 1.3   # the round port in each wall
CX, CY = .95, 1.1              # centre of the mechanism


def wall_y(name, y, material, thick=.5):
    """A wall with the round port cut out, and a turned metal ring in it."""
    w = box(name, (0, y, H / 2), (2 * X + 1, thick, H), material, 0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=PR, depth=2, location=(PX, y, PZ), rotation=(math.pi / 2, 0, 0))
    cut(w, bpy.context.object); finish(w)
    t = thick / 2
    ring = lathe(name + 'ring', [(PR - .06, -t - .03), (PR + .10, -t - .03), (PR + .115, -t - .015), (PR + .115, t + .015), (PR + .10, t + .03), (PR - .06, t + .03), (PR - .075, t + .015), (PR - .09, t * .4), (PR - .11, t * .36), (PR - .11, -t * .36), (PR - .09, -t * .4), (PR - .075, -t - .015), (PR - .06, -t - .03)], 'anodised', (PX, y, PZ), 'y', 128)
    return [w, ring]


def shell(floor, walls, ceiling, slot_y=(2.6, 3.5), openings=()):
    """Floor, two port walls, side walls and a ceiling with a skylight. openings: (y0, y1, z0, z1) in the right wall."""
    L = YB - YF
    p = [box('floor', (0, (YF + YB) / 2, -.1), (2 * X + 1, L + .5, .2), floor, 0), box('left', (-X - .25, (YF + YB) / 2, H / 2), (.5, L, H), walls, 0)]
    a, b = slot_y
    for y0, y1 in ((YF - .25, a), (b, YB + .25)):
        p.append(box('ceil', (0, (y0 + y1) / 2, H + .2), (2 * X + 1, y1 - y0, .4), ceiling, 0))
    p.append(box('lid', (0, (a + b) / 2, H + 1.3), (2 * X + 1, b - a + .6, .1), ceiling, 0))
    for y in (a - .05, b + .05):
        p.append(box('well', (0, y, H + .82), (2 * X + 1, .1, .86), 'ceramic', 0))
    if openings:
        ys = sorted({YF, YB, *[o[0] for o in openings], *[o[1] for o in openings]})
        for y0, y1 in zip(ys, ys[1:]):
            o = next((o for o in openings if o[0] <= y0 and o[1] >= y1), None)
            for z0, z1 in ((0, o[2]), (o[3], H)) if o else ((0, H),):
                if z1 - z0 > .001:
                    p.append(box('right', (X + .25, (y0 + y1) / 2, (z0 + z1) / 2), (.5, y1 - y0, z1 - z0), walls, 0))
    else:
        p.append(box('right', (X + .25, (YF + YB) / 2, H / 2), (.5, L, H), walls, 0))
    p += wall_y('back', YB + .25, walls) + wall_y('front', YF - .25, walls)
    return p


def drum(r, h, material, top=None):
    e = .035
    return lathe('drum', [(0, 0), (r - .08, 0), (r - .08, .05), (r, .05), (r, h - e), (r - e * .3, h - e * .3), (r - e, h), (0, h)], material, (CX, CY, 0))


def slabs(material, xs, z_rows, y, depth=.07, skip=None, gap=.012):
    """Big stone plates in front of a wall, with thin joints."""
    out = []
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(z_rows, z_rows[1:]):
            out.append(box('plate', ((x0 + x1) / 2, y, (z0 + z1) / 2), (x1 - x0 - gap, depth, z1 - z0 - gap), material, .006, 2))
    return out


def side_slabs(material, x, ys, zs, depth=.07, gap=.012):
    return [box('plate', (x, (a + b) / 2, (c + d) / 2), (depth, b - a - gap, d - c - gap), material, .006, 2) for a, b in zip(ys, ys[1:]) for c, d in zip(zs, zs[1:])]


def sovereign():
    p = shell('travertine', 'travertine', 'concrete', openings=[(-3.2, -1.6, .0, 4.6), (-.9, .5, 0, 4.6)])
    p += slabs('travertine', [-.9, 1.0, 2.75, 4.48], [0, 1.6, 3.3, 5], YB - .035) + side_slabs('travertine', -X + .035, [-6, -3.9, -1.8, .3, 2.4, 4.4], [0, 1.6, 3.3, 5])
    p += [drum(1.95, .22, 'travertine'), box('base', (CX, CY, .34), (2.7, 2.7, .24), 'graphite', .02, 3)]
    return p, dict(sun=((1, -.62, .62), (1, .94, .84), 16, .8), sky=((.86, .93, 1), 42), side=((.86, .93, 1), 12), peak=8)


def bear():
    p = shell('concrete', 'graphite', 'graphite', slot_y=(-1.6, -.4))
    p += [box('stage', (CX, CY + .1, .09), (5.6, 3.6, .18), 'graphite', .012, 3), box('frame', (1.35, YB - .05, 2.35), (5.5, .1, 3.9), 'anodised', .012, 2)]
    for z in (4.72,):
        p.append(box('rig', (CX, CY - .2, z), (6.6, .06, .06), 'anodised', .006, 2))
    for x in (-1.6, 3.5):
        p.append(box('hang', (x, CY - .2, 4.86), (.03, .03, .28), 'anodised', 0))
    return p, dict(sky=((1, .96, .9), 9), screen=((1, 1, 1), 2.6), peak=4)


def pii():
    p = shell('graphite', 'anodised', 'concrete', slot_y=(-.9, .1))
    for i in range(34):
        for sx in (-1, 1):
            p.append(box('rib', (sx * (X - .06), YF + .3 + i * .31, 2.5), (.12, .13, 5), 'anodised', .012, 2))
    for i in range(18):
        p.append(box('rib', (-.95 + i * .31, YB - .06, 2.5), (.13, .12, 5), 'anodised', .012, 2))
    p += [box('plinth', (CX, CY + .25, .12), (4.6, 1.5, .24), 'graphite', .02, 3)]
    # the plate that carries the five lines
    f = [box('post', (CX + sx * 2.02, CY + .25, 2.02), (.22, .5, 3.6), 'anodised', .018, 3) for sx in (-1, 1)]
    f += [box('rail', (CX, CY + .25, .24 + i * .66 + .06), (3.84, .46, .10), 'anodised', .010, 2) for i in range(6)] + [box('top', (CX, CY + .25, 3.78), (4.26, .52, .16), 'anodised', .02, 3)]
    f.append(box('plate', (CX, CY + .40, 1.95), (3.84, .06, 3.4), 'paper', 0))
    return p + f, dict(sky=((.97, .98, 1), 34), fill=60, peak=6)


def stock():
    slots = [(-3.6 + i * 1.15, -3.0 + i * 1.15, 0, 4.4) for i in range(6)]
    p = shell('concrete', 'ceramic', 'ceramic', openings=slots)
    p += [box('step1', (CX + .1, CY + .5, .09), (5.6, 3.4, .18), 'ceramic', .012, 3), box('step2', (CX + .1, CY + .5, .24), (4.9, 1.6, .14), 'travertine', .012, 3)]
    for i, (x0, w, h) in enumerate(((.0, 1.0, 3.6), (1.45, 1.0, 3.6), (2.9, 1.0, 3.6))):  # tall shallow niches
        p.append(box('niche', (x0 + .2, YB - .04, h / 2), (w, .08, h), 'plaster', .01, 2))
    return p, dict(sun=((1, -.34, .42), (1, .60, .28), 15, .9), sky=((1, .84, .70), 6), side=((1, .74, .52), 3), peak=7)


def nyc():
    p = shell('graphite', 'concrete', 'concrete', slot_y=(3.3, 3.9))
    p += slabs('concrete', [-.9, 1.8, 4.48], [0, 2.5, 5], YB - .03, .06, gap=.02) + side_slabs('concrete', -X + .03, [-6, -3.4, -.8, 1.8, 4.4], [0, 2.5, 5], .06, gap=.02)
    z = 1.42
    p += [box('bed', (CX, CY, z - .11), (6.6, .9, .10), 'anodised', .012, 3), box('bedl', (CX, CY - .42, z - .03), (6.6, .05, .10), 'anodised', .008, 2), box('bedr', (CX, CY + .42, z - .03), (6.6, .05, .10), 'anodised', .008, 2)]
    p += [box('leg', (CX + sx * 2.6, CY, .66), (.16, .6, 1.32), 'graphite', .012, 3) for sx in (-1, 1)]
    # the gate
    p += [box('gate', (CX, CY + sy * .72, 1.55), (.75, .36, 3.1), 'anodised', .03, 4) for sy in (1,)] + [box('gatetop', (CX, CY + .12, 2.83), (.75, 1.56, .56), 'anodised', .03, 4)]
    p += [box('bin', (CX, CY - .05, .11), (1.5, 1.3, .22), 'graphite', .02, 3)]
    return p, dict(sky=((.42, .58, 1), 9), strip=((1, .55, .2), 60), peak=2.2)


ROOMS = [sovereign, bear, pii, stock, nyc]
mode, which = sys.argv[1], [int(a) for a in sys.argv[2:]] or range(5)


def make(i, keep=False):
    s = reset()
    parts, L = ROOMS[i]()
    a, b = {0: (2.6, 3.5), 1: (-1.6, -.4), 2: (-.9, .1), 3: (2.6, 3.5), 4: (3.3, 3.9)}[i]
    sky = box('sky', (0, (a + b) / 2, H + 1.2), (2 * X, b - a, .02), 'dark', 0); sky.data.materials[0] = emitter('sky', *L['sky'])
    if 'sun' in L:
        d, c, e, ang = L['sun']
        light('SUN', 'sun', (0, 0, 9), Vector((0, 0, 9)) - Vector(d), c, e, angle=math.radians(ang))
        side = box('side', (X + .9, -.5, 2.5), (.02, 12, 5.2), 'dark', 0); side.data.materials[0] = emitter('side', *L['side']); side.visible_shadow = False
        lid = bpy.data.objects.get('lid')
    if 'fill' in L:
        light('AREA', 'fill', (-2.5, -5, 4.4), (CX, CY, 1.6), (1, .97, .92), L['fill'], shape='RECTANGLE', size=2.5, size_y=1)
    if 'screen' in L:
        o = box('screen', (1.35, YB - .11, 2.35), (5.3, .02, 3.7), 'dark', 0); o.data.materials[0] = emitter('screen', *L['screen'])
    if 'strip' in L:
        o = box('strip', (CX, CY - .05, 2.54), (.05, .9, .012), 'dark', 0); o.data.materials[0] = emitter('strip', *L['strip'])
        o = box('strip', (0, YB - .10, .05), (8.6, .02, .03), 'dark', 0); o.data.materials[0] = emitter('floorstrip', *(L['strip'][0], 9))
    return s, parts, L


for i in which:
    s, parts, L = make(i)
    name = ROOMS[i].__name__
    if mode == 'preview':
        camera((-.35, -4.6, 2.35), (.35, CY, 1.75), 32)
        s.view_settings.exposure = -math.log2(L['peak'] / 7)
        shot(OUT / f'in_{name}.png', 560, 350, 24)
        continue
    bpy.context.view_layer.update()
    drop_outside(parts, (-X, YF, 0), (X, YB, H + .9))
    o = join(name, parts)
    light_uv([o], .003)
    export(OUT / f'in_{name}.glb', [o])
    if mode == 'bake':
        s.cycles.samples = 64
        bake([o], f'in_{name}', 2048, peak=L['peak'])
