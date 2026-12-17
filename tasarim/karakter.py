"""Ana sayfadaki 3B karakteri ve oyun kolunu üretir (Blender 4.2, pip install bpy).
Kullanım: python tasarim/karakter.py çıktı_klasörü [karakter|kol] [kare_sayısı] [genişlik] [örnek]"""
import bpy, math, sys, os
from mathutils import Vector
out, what = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "karakter"
frames = int(sys.argv[3]) if len(sys.argv) > 3 else 1
width = int(sys.argv[4]) if len(sys.argv) > 4 else 600
samples = int(sys.argv[5]) if len(sys.argv) > 5 else 24
only = [int(x) for x in sys.argv[6].split(",")] if len(sys.argv) > 6 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
S, D = bpy.context.scene, bpy.data

def lin(h): return tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1,)
def mat(name, color, rough=.5, coat=0., sss=0., emit=0., metal=0.):
    m = D.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"].inputs
    b["Base Color"].default_value = lin(color); b["Roughness"].default_value = rough; b["Coat Weight"].default_value = coat; b["Metallic"].default_value = metal
    b["Subsurface Weight"].default_value = sss; b["Subsurface Radius"].default_value = (.3, .12, .07); b["Subsurface Scale"].default_value = .25
    b["Emission Color"].default_value = lin(color); b["Emission Strength"].default_value = emit
    return m
LIME, CREAM, DARK = mat("lime", "#B4E61A", .38, .25), mat("cream", "#EEF0E6", .75), mat("dark", "#1A1E2B", .35, .3)
SKIN, HAIR, GLASS = mat("skin", "#E2A37C", .5, 0, .35), mat("hair", "#33264F", .38, .25), mat("glass", "#05060B", .34, .25)
LED, WHITE, TONGUE, MOUTH, GREY = mat("led", "#C8FA2C", .5, emit=1.15), mat("white", "#F8FAFC", .35, .4), mat("tongue", "#E0636B", .4), mat("mouth", "#4A1620", .6), mat("grey", "#C9CFDB", .4, .3)

LED.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0, 0, 0, 1); LED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1
def put(o, m=None, parent=None):
    if m: o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o
def ball(loc, r, m=None, parent=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=loc, rotation=rot); o = bpy.context.object; o.scale = r if isinstance(r, tuple) else (r, r, r)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); return put(o, m, parent)
def capsule(a, b, r1, r2=None, m=None, parent=None):
    a, b, r2 = Vector(a), Vector(b), r2 or r1; n = max(14, int((b - a).length / max(.01, min(r1, r2)) * 4)); objs = [ball(a.lerp(b, i / (n - 1)), r1 + (r2 - r1) * i / (n - 1)) for i in range(n)]
    return join(objs, m, parent)
def join(objs, m=None, parent=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return put(o, m, parent)
def box(loc, half, bevel, m=None, parent=None, rot=(0, 0, 0), seg=8):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot); o = bpy.context.object; o.scale = half; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    k = o.modifiers.new("b", "BEVEL"); k.width = bevel; k.segments = seg; apply(o); return put(o, m, parent)
def ring(loc, R, r, m=None, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=R, minor_radius=r, major_segments=72, minor_segments=20); o = bpy.context.object; o.scale = scale; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); return put(o, m, parent)
def apply(o):
    bpy.context.view_layer.objects.active = o
    for k in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=k.name)
def blend(objs, voxel=.035, smooth=14, m=None, parent=None):
    """Parçaları tek, yumuşak bir yüzeyde birleştirir."""
    o = join(objs); k = o.modifiers.new("r", "REMESH"); k.mode = "VOXEL"; k.voxel_size = voxel; k = o.modifiers.new("s", "SMOOTH"); k.factor = .5; k.iterations = smooth; apply(o); return put(o, m, parent)
def cut(o, tool, op="DIFFERENCE"):
    k = o.modifiers.new("c", "BOOLEAN"); k.operation = op; k.object = tool; k.solver = "EXACT"; apply(o); D.objects.remove(tool)
    for p in o.data.polygons: p.use_smooth = True
def empty(loc, parent=None):
    o = D.objects.new("e", None); S.collection.objects.link(o); o.location = loc; o.parent = parent; return o
def attach(o, e):
    """Nesneyi dünyadaki yerini koruyarak bir eksene bağlar."""
    bpy.context.view_layer.update(); w = o.matrix_world.copy(); o.parent = e; o.matrix_parent_inverse = e.matrix_world.inverted(); o.matrix_world = w
def hand(c, up, side, m, spread=.3, curl=0):
    """Dört parmaklı yumuşak el; up: parmak yönü, side: başparmak tarafı."""
    c, up, side = Vector(c), Vector(up).normalized(), Vector(side).normalized(); parts = [capsule(c - up * .08, c + up * .12, .2, .23)]
    for i, l in enumerate((.36, .42, .34)):
        s = (1 - i) * .17; d = (up + side * (1 - i) * spread).normalized(); parts.append(capsule(c + side * s + up * .2, c + side * s + up * .2 + d * l, .1, .088))
    parts.append(capsule(c + side * .14, c + side * .42 + up * .2, .105, .09)); return blend(parts, .022, 7, m)

def gamepad(m, scale=1., detail=True):
    g = empty((0, 0, 0))
    body = blend([ball((0, 0, .1), (1.5, .34, .72)), ball((-1.15, 0, .1), (.85, .42, .8)), ball((1.15, 0, .1), (.85, .42, .8)), capsule((-1.45, -.02, 0), (-1.85, -.1, -1.15), .5, .34), capsule((1.45, -.02, 0), (1.85, -.1, -1.15), .5, .34)], .045, 22, m); attach(body, g)
    add = lambda o: attach(o, g)
    for x, z in ((-1.2, .32), (.55, -.28)): add(ring((x, -.4, z), .3, .05, DARK, rot=(math.pi / 2, 0, 0))); add(ball((x, -.48, z), (.25, .16, .25), DARK)); add(ring((x, -.62, z), .17, .035, GREY, rot=(math.pi / 2, 0, 0)))
    for h in ((.3, .1, .105), (.105, .1, .3)): add(box((-.55, -.42, -.28), h, .04, DARK))
    for i, (x, z) in enumerate(((1.2, .62), (1.2, .04), (.91, .33), (1.49, .33))): add(ball((x, -.4, z), (.145, .1, .145), [WHITE, LED, WHITE, WHITE][i] if detail else WHITE))
    for x in (-.28, .28): add(ball((x, -.35, .42), (.09, .06, .05), DARK))
    add(ball((0, -.35, .66), (.14, .07, .14), LED))
    for x in (-1.2, 1.2): add(box((x, .05, .86), (.42, .2, .1), .08, DARK, rot=(0, x * .12, 0)))
    g.scale = (scale,) * 3; return g

root = empty((0, 0, 0)); head = empty((0, 0, 1.55), root); wave = empty((1.1, 0, .35), root); moods = []
if what == "kol":
    g = gamepad(LIME); g.rotation_euler = (math.radians(-18), math.radians(-28), math.radians(24))
else:
    # ── Baş ──
    skull = blend([ball((0, 0, 2.35), (.98, .92, .98)), ball((0, -.1, 1.95), (.74, .72, .62))], .03, 14, SKIN)
    cutter = ball((0, -.86, 1.78), (.46, .52, .36), MOUTH, rot=(.12, 0, 0)); lid = box((0, -.86, 2.12), (.7, .8, .3), .02); cut(cutter, lid); skull.data.materials.append(MOUTH); cut(skull, cutter); attach(skull, head)
    attach(box((0, -.69, 1.785), (.34, .08, .06), .04, WHITE), head); attach(ball((0, -.62, 1.52), (.25, .17, .1), TONGUE), head)
    for x in (-1, 1): attach(ball((x * .97, .02, 2.2), (.14, .2, .25), SKIN), head)
    attach(ball((0, -.93, 2.0), (.12, .11, .1), SKIN), head)
    # ── Saç: iki topuz, perçem ──
    cap = ball((0, .09, 2.46), (1.1, 1.04, 1.06)); face = box((0, -1.05, 1.72), (.83, .86, .98), .3); cut(cap, face); low = box((0, 0, .95), (2, 2, .62), .01); cut(cap, low)
    hair = [cap] + [capsule((x, -.72 + abs(x) * .3, 3.12 - abs(x) * .25), (x * 1.25 + .12, -.93 + abs(x) * .35, 2.72 - abs(x) * .1), .2, .1) for x in (-.62, -.34, -.04, .28, .58)] + [capsule((x * .98, -.3, 2.5), (x * .93, -.4, 1.75), .2, .09) for x in (-1, 1)]
    attach(blend(hair, .035, 8, HAIR), head)
    for x in (-1, 1):
        attach(blend([ball((x * .82, .12, 3.42), .42), ball((x * .95, -.05, 3.55), .28), ball((x * .68, .2, 3.6), .28)], .035, 6, HAIR), head); attach(ring((x * .66, .1, 3.16), .27, .075, LIME, rot=(0, x * .55, 0)), head)
    # ── Gözlük: ekranında piksel gözler ──
    shell = box((0, -.9, 2.42), (.86, .36, .42), .26, WHITE, seg=14); attach(shell, head); attach(box((0, -1.16, 2.42), (.75, .16, .32), .15, GLASS, seg=12), head)
    attach(ring((0, .04, 2.46), 1.1, .085, DARK, scale=(1, .98, 2.2)), head)
    for x in (-1, 1): attach(ball((x * 1.1, 0, 2.4), (.16, .34, .34), DARK), head); attach(ball((x * 1.22, 0, 2.4), (.09, .22, .22), LIME), head)
    EYES = {"acik": [".##.", "####", "####", ".##."], "mutlu": [".###.", "#...#"], "kalp": ["##.##", "#####", ".###.", "..#.."]}
    for name, rows in EYES.items():
        group = []
        for sx in (-.34, .34):
            for j, row in enumerate(rows):
                for i, c in enumerate(row):
                    if c == "#": group.append(box((sx + (i - (len(row) - 1) / 2) * .088, -1.325, 2.42 - (j - (len(rows) - 1) / 2) * .088), (.039, .012, .039), .006, LED, seg=2))
        o = join(group, LED); attach(o, head); moods.append((name, o))
    # ── Gövde: kapüşonlu ──
    attach(capsule((0, .05, 1.0), (0, 0, 1.5), .34, .32, SKIN), root)
    torso = blend([ball((0, .05, .25), (.98, .62, .78)), ball((0, .05, -1.1), (.98, .64, 1.5)), capsule((-.75, .05, .5), (.75, .05, .5), .42)], .04, 16, CREAM); attach(torso, root)
    attach(blend([ring((0, .12, .98), .58, .23, rot=(.22, 0, 0)), ball((0, .62, .82), (.62, .36, .5))], .035, 10, LIME), root)
    for x in (-1, 1): attach(capsule((x * .2, -.6, .78), (x * .24, -.66, .28), .04, .04, LIME), root); attach(ball((x * .24, -.67, .22), .065, DARK), root)
    # ── Sol kol: oyun kolunu yandan kavrar. El, oyun kolunun kendi ekseninde modellenir; böylece ikisi hiç ayrılmaz. ──
    pad = gamepad(DARK, .42, True); pad.location = (-.5, -1.5, -.36); pad.rotation_euler = (-.3, .1, .12); pad.parent = root; bpy.context.view_layer.update()
    at = lambda p: pad.matrix_world @ Vector(p)
    def path(points, radii):
        out = []
        for (p, q), (u, v) in zip(zip(points, points[1:]), zip(radii, radii[1:])): out.append(capsule(at(p), at(q), u, v))
        return out
    grip = [ball(at((-2.12, .2, -.42)), (.19, .2, .25)), ball(at((-2.0, .42, -.62)), (.2, .16, .22))]
    grip += path([(-2.2, .05, -.12), (-2.02, -.5, .12), (-1.62, -.78, .3), (-1.24, -.84, .34)], [.105, .1, .092, .082])
    grip += path([(-2.12, .3, .05), (-1.95, .32, .62), (-1.42, .16, 1.06)], [.09, .086, .078])
    for z in (-.35, -.68, -1.0): grip += path([(-2.1, .45, z), (-1.75, .62, z), (-1.3, .5, z)], [.09, .088, .08])
    attach(blend(grip, .02, 7, SKIN), root)
    wrist = at((-2.3, .85, -.75)); elbow = Vector((-1.5, -.2, -.5))
    attach(blend([capsule((-.95, .05, .42), elbow, .36, .31), capsule(elbow, wrist, .31, .25)], .035, 10, CREAM), root)
    cuff = ring(wrist, .205, .085, LIME); cuff.rotation_euler = (at((-2.12, .2, -.5)) - wrist).to_track_quat("Z", "Y").to_euler(); attach(cuff, root)
    attach(capsule(wrist, at((-2.12, .25, -.5)), .16, .17, SKIN), root)
    # ── Sağ kol: selam verir ──
    attach(blend([capsule((.95, .05, .42), (1.62, -.05, -.05), .36, .3), capsule((1.62, -.05, -.05), (1.95, -.35, .95), .3, .25)], .035, 10, CREAM), wave)
    attach(ring((1.98, -.38, 1.02), .21, .09, LIME, rot=(.3, .3, 0)), wave); attach(hand((2.05, -.45, 1.3), (.16, -.18, 1), (-1, 0, .1), SKIN, .42), wave)

# ── Işık ve kamera ──
def area(loc, size, power, color, target=(0, 0, 1.2)):
    l = D.lights.new("a", "AREA"); l.size = size; l.energy = power; l.color = lin(color)[:3]; o = D.objects.new("a", l); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
area((-4.5, -6, 6), 4, 620, "#FFF4E6"); area((6, -4, 2.5), 4, 260, "#DCE6FF"); area((4.5, 4.5, 4.5), 3, 900, "#C8FA2C"); area((-5, 4, 3), 3, 600, "#8C7BFF"); area((0, -5, -3), 5, 90, "#C8FA2C")
w = D.worlds.new("w"); S.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.35, .4, .5, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .35
cam = D.objects.new("c", D.cameras.new("c")); S.collection.objects.link(cam); S.camera = cam; cam.data.lens = 75
aim = Vector((0, 0, -.15)) if what == "kol" else Vector((.2, 0, 1.45)); cam.location = aim + (Vector((0, -11.5, .3)) if what == "kol" else Vector((0, -12.2, .5))); cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
S.render.engine = "CYCLES"; S.cycles.samples = samples; S.cycles.use_denoising = True; S.cycles.denoiser = "OPENIMAGEDENOISE"; S.cycles.max_bounces = 5; S.render.film_transparent = True; S.render.use_persistent_data = True
S.render.resolution_x = width; S.render.resolution_y = int(width * (.8 if what == "kol" else 1.12)); S.render.image_settings.color_mode = "RGBA"; S.view_settings.view_transform = "Standard"
os.makedirs(out, exist_ok=True)
# Yarım salınım çizilir, video geri sararak tamamlanır. İki uçta da hız sıfırdır; bu yüzden dönüş noktası görünmez.
for f in only or range(frames):
    t = f / max(1, frames - 1) if frames > 1 else .5
    if what != "kol":
        sway, nod = -math.cos(math.pi * t), math.cos(math.tau * t)
        root.rotation_euler = (0, 0, math.radians(-3 + 17 * sway)); head.rotation_euler = (math.radians(2 + 2.5 * nod), math.radians(3 * sway), math.radians(1 + 9 * sway))
        wave.rotation_euler = (0, math.radians(-3 - 9 * math.cos(math.tau * 2 * t)), 0)
        mood = "acik" if t < .28 else "mutlu" if t < .72 else "kalp"
        for name, o in moods: o.hide_render = name != mood
    S.render.filepath = os.path.join(out, f"{what}-{f:02d}.png"); bpy.ops.render.render(write_still=True)
