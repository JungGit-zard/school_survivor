# 로비 카드 그림 렌더(Blender 5.2, 화면 없이). dumpScene.jsx가 꺼낸 우리 모델·소품을 그대로 읽어 따뜻한 빛·민트 테두리빛·둥근 모서리로 그린다.
#   blender -b -P renderCards.py -- <dump 폴더> <출력 폴더> boss/B04 place/stage4 rosari/default [--res 900] [--samples 64]
# boss → <id>_full.png(투명) + <id>.json / place → place_<id>.png
import bpy, sys, os, json, gzip, base64, math, tempfile
from mathutils import Matrix, Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
opt = {}
while '--res' in argv or '--samples' in argv:
    for k in ('--res', '--samples'):
        if k in argv:
            i = argv.index(k); opt[k] = int(argv[i + 1]); del argv[i:i + 2]
SRC, OUT, JOBS = argv[0], argv[1], argv[2:]
os.makedirs(OUT, exist_ok=True)
YUP = Matrix.Rotation(math.pi / 2, 4, 'X')  # three(Y 위) → Blender(Z 위)
MINT, WARM = (0.36, 1.0, 0.78), (1.0, 0.86, 0.66)

def mini(b, **kw):
    return dict(head=[f'miniBoss{b}_headRig'], armL=[f'miniBoss{b}_armLRig'], armR=[f'miniBoss{b}_armRRig'], legL=[f'miniBoss{b}_legLRig'], legR=[f'miniBoss{b}_legRRig'], **kw)
# 자세: 관절 이름 → 그 관절 자리에서 더 돌리는 각(rad). flip = 마지막에 좌우를 뒤집는다(글자가 있는 오른쪽을 보게).
# yaw = 몸 방향, lean = 허리부터 앞으로/옆으로 기울임.
RIGS = {
    'B01': dict(head=['u5'], armL=['u16'], armR=['u20'], legL=['u29'], legR=['u33'], show=['u24'], prop=('u24', 0.85, 0), flip=True, yaw=-0.42, lean=(0.16, 0, 0.06),
                pose=dict(head=(0.10, 0.10, 0.12), armL=(-0.50, 0.10, -0.10), armRW=(-1.7, 0, -0.9), legL=(-0.55, 0, 0), legR=(0.42, 0, 0))),
    'B02': dict(head=['b02HeadRig'], armL=['b02ArmLRig'], armR=['b02ArmRRig'], legL=['b02LegLRig'], legR=['b02LegRRig'], show=['b02AttendanceBookRig'], prop=('b02AttendanceBookRig', 0.85, 0), flip=True, yaw=-0.42, lean=(0.14, 0, 0.05),
                pose=dict(head=(0.08, 0.12, 0.10), armL=(-0.45, 0.10, -0.10), armRW=(-1.2, -0.6, -1.3), legL=(-0.45, 0, 0), legR=(0.35, 0, 0))),
    'B03': dict(head=['b01PeTeacherHeadRig'], armL=['b01PeTeacherArmLRig'], armR=['b01PeTeacherArmRRig'], legL=['b01PeTeacherLegLRig'], legR=['b01PeTeacherLegRRig'], yaw=0.42, lean=(0.16, 0, -0.06),
                pose=dict(head=(0.08, -0.10, -0.10), armR=(-0.4, 0, 0.1), armLW=(-1.0, 0, 1.0), legR=(-0.5, 0, 0.06), legL=(0.4, 0, -0.06))),
    'B04': dict(head=['chefHeadRig', 'chefHat'], armL=['chefArmL'], armR=['chefArmR'], legL=['chefLegL'], legR=['chefLegR'], show=['chefPanRig'], prop=('chefPanRig', 0.8, -0.72), flip=True, yaw=-0.42, lean=(0.16, 0, 0.05),
                pose=dict(head=(0.06, 0.10, 0.10), armL=(-0.62, 0.10, -0.10), armRW=(-1.5, 0, -0.7), legL=(-0.42, 0, 0), legR=(0.34, 0, 0))),
    'B10': mini('B10', yaw=0.40, lean=(0.06, 0, -0.04), pose=dict(head=(0.05, -0.08, -0.08), armRW=(-0.5, 0, 0), armLW=(-0.7, 0, 0.2))),
    'B05': mini('B05', yaw=0.40, lean=(0.06, 0, -0.04), pose=dict(head=(0.05, -0.08, -0.08), armLW=(-0.9, 0, -0.1))),
    'B11': mini('B11', yaw=0.40, lean=(0.06, 0, -0.04), pose=dict(head=(0.05, -0.08, -0.08), armLW=(-0.9, 0, 0))),
    'B12': mini('B12', yaw=0.40, lean=(0.06, 0, -0.04), pose=dict(head=(0.05, -0.08, -0.08))),
}

# 자세 시험: LOBBY_VARIANTS=<json> {"이름": {"of": "B04", "pose": {...}}} → boss/이름 (full 한 장만)
VAR = json.load(open(os.environ['LOBBY_VARIANTS'])) if os.environ.get('LOBBY_VARIANTS') else {}
for n, v in VAR.items(): b = RIGS[v['of']]; RIGS[n] = {**b, **v, 'pose': {**b['pose'], **v.get('pose', {})}}

def lin(hexstr):
    c = [int(hexstr[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def m4(a): return Matrix([[a[c * 4 + r] for c in range(4)] for r in range(4)])

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'CUDA'; prefs.get_devices()
        for d in prefs.devices: d.use = d.type == 'CUDA'
        sc.cycles.device = 'GPU' if any(d.type == 'CUDA' for d in prefs.devices) else 'CPU'
    except Exception as e: print('cpu', e)
    sc.cycles.samples = opt.get('--samples', 64); sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 4; sc.cycles.use_fast_gi = False
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    return sc

def world(sc, color, strength):
    n = sc.world.node_tree.nodes['Background']; n.inputs[0].default_value = (*color, 1); n.inputs[1].default_value = strength

def make_material(i, m, bevel, shade, gain, inst=None):
    mat = bpy.data.materials.new(f'm{i}'); mat.use_nodes = True
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.62; b.inputs['Specular IOR Level'].default_value = 0.28
    over = m.get('over') or 1; cap = 9 if m.get('map') or m.get('vc') else 0.66  # 하얀 천도 그늘이 보이게 한 단계 낮춘다
    base = N.new('ShaderNodeRGB'); base.outputs[0].default_value = (*[min(cap, c * gain * over) for c in lin(inst or m['color'])], 1)
    col, alpha = base.outputs[0], None
    def mul(a, c):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1
        L.new(a, x.inputs[6]); L.new(c, x.inputs[7]); return x.outputs[2]
    if m.get('map'):
        f = os.path.join(tempfile.gettempdir(), f'lobbytex_{os.getpid()}_{i}.png'); open(f, 'wb').write(base64.b64decode(m['map'].split(',')[1]))
        img = bpy.data.images.load(f); img.pack(); t = N.new('ShaderNodeTexImage'); t.image = img
        t.extension = 'REPEAT' if m.get('wrap') else 'EXTEND'
        if m.get('nearest'): t.interpolation = 'Closest'
        uv = N.new('ShaderNodeUVMap'); mp = N.new('ShaderNodeMapping'); rp, of = m.get('repeat') or [1, 1], m.get('offset') or [0, 0]
        flip = m.get('flipY', True)
        mp.inputs['Scale'].default_value = (rp[0], rp[1] if flip else -rp[1], 1); mp.inputs['Location'].default_value = (of[0], of[1] if flip else 1 - of[1], 0)
        L.new(uv.outputs[0], mp.inputs[0]); L.new(mp.outputs[0], t.inputs[0]); col = mul(col, t.outputs[0]) if m['type'] != 'ShaderMaterial' else t.outputs[0]
        if m.get('alphaMap'): alpha = t.outputs[1]
    if m.get('vc'):
        v = N.new('ShaderNodeVertexColor'); v.layer_name = 'c'; col = mul(col, v.outputs[0])
    if shade:  # 발 쪽으로 갈수록 살짝 차갑게 가라앉는다
        g = N.new('ShaderNodeNewGeometry'); s = N.new('ShaderNodeSeparateXYZ'); r = N.new('ShaderNodeMapRange'); cr = N.new('ShaderNodeMix'); cr.data_type = 'RGBA'
        r.inputs[1].default_value, r.inputs[2].default_value = shade; cr.inputs[6].default_value = (0.60, 0.62, 0.82, 1); cr.inputs[7].default_value = (1, 1, 1, 1)
        L.new(g.outputs['Position'], s.inputs[0]); L.new(s.outputs[2], r.inputs[0]); L.new(r.outputs[0], cr.inputs[0]); col = mul(col, cr.outputs[2])
    L.new(col, b.inputs['Base Color'])
    if m['type'] == 'ShaderMaterial': L.new(col, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 0.35
    elif 'flag' in m['name']: L.new(col, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0; L.new(N.new('ShaderNodeRGB').outputs[0], b.inputs['Base Color'])  # 얇은 겹면이라 그늘이 검게 진다
    elif (m.get('emissiveIntensity') or 0) > 0.35 and m.get('emissive') != '000000':
        b.inputs['Emission Color'].default_value = (*lin(m['emissive']), 1); b.inputs['Emission Strength'].default_value = min(1.2, m['emissiveIntensity'])
    if alpha or m['opacity'] < 1:
        if alpha and m['opacity'] < 1:
            a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = m['opacity']; L.new(alpha, a.inputs[0]); alpha = a.outputs[0]
        if alpha: L.new(alpha, b.inputs['Alpha'])
        else: b.inputs['Alpha'].default_value = m['opacity']
    if bevel:
        bv = N.new('ShaderNodeBevel'); bv.samples = 8; bv.inputs[0].default_value = bevel; L.new(bv.outputs[0], b.inputs['Normal'])
    return mat

def build(d, transform=lambda m: Matrix.Identity(4), keep=lambda m: True, bevel=0.0, shade=None, gain=1.0):
    mats, meshes, objs = {}, {}, []
    for k, m in enumerate(d['meshes']):
        if not keep(m): continue
        if (m['g'], m['t'][0], m.get('c')) not in meshes:
            g = d['geometries'][m['g']]; p = g['p']; idx = g['i'] or list(range(len(p) // 3))
            me = bpy.data.meshes.new(f'g{m["g"]}')
            me.from_pydata([p[i:i + 3] for i in range(0, len(p), 3)], [], [idx[i:i + 3] for i in range(0, len(idx) - 2, 3)])
            if g['uv']:
                lay = me.uv_layers.new(name='uv')
                for lp in me.loops: lay.data[lp.index].uv = g['uv'][lp.vertex_index * 2:lp.vertex_index * 2 + 2]
            if g['c']:
                at = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
                for i in range(len(p) // 3): at.data[i].color = (*g['c'][i * 3:i * 3 + 3], 1)
            key = (m['t'][0], m.get('c'))
            if key not in mats: mats[key] = make_material(len(mats), d['materials'][m['t'][0]], bevel, shade, gain, m.get('c'))
            me.materials.append(mats[key]); meshes[(m['g'], m['t'][0], m.get('c'))] = me
        o = bpy.data.objects.new(f'o{k}', meshes[(m['g'], m['t'][0], m.get('c'))]); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = YUP @ transform(m) @ m4(m['m']); o['path'] = m['n']; objs.append(o)
    return objs

def area(name, loc, target, size, energy, color):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.color = color; l.shape = 'DISK'; l.size = size
    o = bpy.data.objects.new(name, l); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o

def camera(sc, loc, target, lens):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o); sc.camera = o; return o

def bounds(objs):
    ps = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    return [min(p[i] for p in ps) for i in range(3)], [max(p[i] for p in ps) for i in range(3)]

def stage_lights(flip, k=1.0):
    s = -1 if flip else 1  # 뒤집을 그림은 빛도 반대로 놓아 결과에서는 늘 왼쪽 위에서 온다
    area('key', (-2.6 * s, -3.4, 4.2), (0, 0, 1.0), 1.6, 205 * k, WARM)
    area('fill', (2.6 * s, -4.2, 1.6), (0, 0, 0.9), 3.0, 45 * k, (0.80, 0.88, 1.0))
    area('rim', (3.2 * s, 1.1, 2.5), (0, 0, 1.0), 1.2, 620 * k, MINT)
    area('rim2', (-2.6 * s, 2.6, 2.4), (0, 0, 1.2), 1.2, 200 * k, (1.0, 0.72, 0.46))

def boss(sc, d, bid):
    R = RIGS[bid]; node = {k: m4(v) for k, v in d['nodes'].items()}
    part = lambda m: next((k for k in ('head', 'armL', 'armR', 'legL', 'legR') if any(n in m['n'].split('<') for n in R[k])), 'body')
    hip = node[R['legL'][0]].translation.y
    up = Matrix.Translation((0, hip, 0)) @ Euler(R['lean'], 'XYZ').to_matrix().to_4x4() @ Matrix.Translation((0, -hip, 0))
    yaw = Matrix.Rotation(R['yaw'], 4, 'Y')
    def tf(m):
        k = part(m); t = Matrix.Identity(4)
        if k in R['pose']:
            g = node[R[k][0]]; t = g @ Euler(R['pose'][k], 'XYZ').to_matrix().to_4x4() @ g.inverted()
        if k + 'W' in R['pose']:  # 몸 기준 축으로 돌린다(팔을 옆으로 벌려 들 때)
            p = Matrix.Translation(node[R[k][0]].translation); t = p @ Euler(R['pose'][k + 'W'], 'XYZ').to_matrix().to_4x4() @ p.inverted() @ t
        return yaw @ (t if k.startswith('leg') else up @ t)
    shown = set(R.get('show', []))
    keep = lambda m: all(h in shown for h in (m.get('h') or []))
    if R.get('prop'):  # 큰 소품은 손잡이 쪽을 기준으로 줄인다
        pn, ps, py = R['prop']; base = tf; pg = node[pn] @ Matrix.Translation((0, py, 0))
        tf = lambda m: base(m) @ pg @ Matrix.Scale(ps, 4) @ pg.inverted() if pn in m['n'].split('<') else base(m)
    objs = build(d, tf, keep, bevel=0.022, shade=(0.0, 0.75), gain=1.12)
    bpy.context.view_layer.update()
    lo, hi = bounds(objs); s = 1.9 / (hi[2] - lo[2]) if not shown else 1.0
    body = [o for o in objs if not any(x in o['path'] for x in shown)]
    blo, bhi = bounds(body); s = 1.9 / (bhi[2] - blo[2])
    S = Matrix.Scale(s, 4) @ Matrix.Translation((-(blo[0] + bhi[0]) / 2, -(blo[1] + bhi[1]) / 2, -blo[2]))
    for o in objs: o.matrix_world = S @ o.matrix_world
    ground = bpy.data.meshes.new('f'); ground.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('f', ground); g.visible_camera = False; sc.collection.objects.link(g)
    world(sc, (0.80, 0.90, 1.0), 0.42); stage_lights(R.get('flip'))
    camera(sc, (0, -4.5, 1.2), (0, 0, 1.12), 56)
    sc.render.film_transparent = True; res = opt.get('--res', 900); sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.filepath = f'{OUT}/{bid}_full.png'; bpy.ops.render.render(write_still=True)
    json.dump({'flip': bool(R.get('flip'))}, open(f'{OUT}/{bid}.json', 'w'))

SUN = {'stage5': ((1.0, 0.80, 0.66), 3.0), 'stage6': ((1.0, 0.93, 0.78), 3.4), 'stage7': ((1.0, 0.74, 0.50), 4.6), 'stage8': ((1.0, 0.80, 0.80), 4.0)}
SKY = {'stage6': ('63c2f5', 'd9f3ff'), 'stage7': ('ff9d6e', 'ffe6b0'), 'stage8': ('5566c9', 'f7b2c4')}
def place(sc, d, pid):
    out = pid in SKY; build(d, bevel=0.03, gain=1.1 if out else 1.0)
    c = YUP @ m4(d['camera']['m']); cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); o.matrix_world = c; sc.collection.objects.link(o); sc.camera = o
    cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(d['camera']['fov'] * (1.0 if out else 1.04))
    cam.dof.use_dof = not out; cam.dof.focus_distance = 8.6; cam.dof.aperture_fstop = 0.22; cam.clip_end = 600
    world(sc, (0.86, 0.93, 1.0), 0.95 if out else 0.66)
    col, e = SUN.get(pid, ((1.0, 0.90, 0.74), 3.0))
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.color = col; l.angle = 0.10; so = bpy.data.objects.new('sun', l)
    so.rotation_euler = Vector((0.55, 0.75, -0.9) if not out else (0.5, 0.6, -0.8)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(so)
    sc.render.film_transparent = out; r = opt.get('--res', 900); sc.render.resolution_x, sc.render.resolution_y = int(r * 1.3), r
    sc.render.filepath = f'{OUT}/place_{pid}.png'; bpy.ops.render.render(write_still=True)

def rosari(sc, d):
    objs = build(d, keep=lambda m: not m.get('h') and not any(x in m['n'] for x in ('lantern', 'shadow')), bevel=0.004, gain=1.1)
    bpy.context.view_layer.update(); lo, hi = bounds(objs); s = 1.9 / (hi[2] - lo[2])
    S = Matrix.Scale(s, 4) @ Matrix.Rotation(0.35, 4, 'Z') @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    for o in objs: o.matrix_world = S @ o.matrix_world
    world(sc, (0.85, 0.92, 1.0), 0.7); stage_lights(False, 0.8); camera(sc, (0, -6, 1.5), (0, 0, 1.38), 190)
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 400
    sc.render.filepath = f'{OUT}/rosari.png'; bpy.ops.render.render(write_still=True)

for job in JOBS:
    kind, jid = job.split('/'); sc = reset(); d = json.load(gzip.open(f"{SRC}/{kind}_{VAR.get(jid, {}).get('of', jid)}.json.gz"))
    boss(sc, d, jid) if kind == 'boss' else place(sc, d, jid) if kind == 'place' else rosari(sc, d)
    print('JOB', job, 'ok')
