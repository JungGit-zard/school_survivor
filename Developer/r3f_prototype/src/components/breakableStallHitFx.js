// 부서지는 노점·리어카가 "좀비처럼" 맞는 연출(2026-12-06 Terry: "리어카가 어떤 상황에서 어떻게 피해를 입는지 인지가 안 된다"
// → "리어카 전체가 좀비처럼 타격받는 것처럼 연출해", threemini). 스3·스6 리어카(ClassicCartStall.jsx), 스7 노점(VillageBungeoppangStall.jsx),
// 스8 노점 4개(MarketBreakableStalls.jsx)가 같은 모듈을 쓴다. 그림만 — 규칙·HP·쿨다운·누가 깎나는 lib/bungeoppangStall.js 그대로.
//
// 깎인 검사 하나(breakableStallRuntime.js가 entry.hitSeq를 올린다)마다 노점 전체가 한 번 맞는다:
//   - 번쩍임: 몸·차양·간판 색 ×2.6, 90ms(좀비 피격 hitFlashTimer 90 · MiniZombieLayer FLASH_GAIN 2.6과 같은 계단). 번쩍이는 동안만
//     몸 메시에 "번쩍임 짝" 재질을 끼운다 — 공용 재질마다 짝 하나(노점 넷이 같이 쓴다, 2026-12-20 opt #32: 노점마다 복제하던 몸 재질 제거).
//     짝은 공용 재질의 clone이라 셰이더 패치·캐시 키가 같아 새 프로그램이 없다. 다른 소품(같은 공용 재질)은 번쩍이지 않는다.
//     외곽선 껍질·주인·효과는 번쩍이지 않는다.
//   - 밀림: 보이는 그룹만 미는 방향으로 0.10u 갔다가 약 140ms에 정확히 0으로 돌아오고, 미는 쪽 반대로 0.04rad 기운다.
//     콜라이더·카운터·상점·주인 자리는 그대로다.
//   - 터짐: 접촉점에 좀비 피격 불꽃(enemyHitVfx COMMON_ENEMY_HIT_SPARK: #fff0a6, 180ms, 0.16 + 0.22t)과 같은 작은 불꽃. 풀(미리 만든 메시)만 쓴다.
//   - 한 검사에 n몸이면 세기 ×(1 + 0.3(n−1)), 최대 1.6(밀림·터짐 크기만 — 번쩍임 밝기는 그대로).
//   - 화면 흔들림·피해 숫자·로사리 주변 표시 없음. 덮개·셔터·부서짐부터는 전부 멈춘다.
// HP 막대: 차양 위, 좀비 HP 막대(MiniHealthBar.jsx)와 같은 4겹 그림(lib/miniHealthBarStyle.js). 다 찬 동안·덮개·셔터·부서짐에는 숨긴다.
// 매 프레임 할당 없음. 메시·재질·지오메트리는 만들 때 한 번, disposeStallHitFx가 치운다(번쩍이던 몸 재질은 돌려놓는다).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { COMMON_ENEMY_HIT_SPARK } from '../lib/enemyHitVfx.js'
import { MINI_HEALTH_BAR_STYLE as BAR } from '../lib/miniHealthBarStyle.js'
import { isVendorCalmAtStall, vendorStallMood, VENDOR_FLINCH_SEC } from './breakableStallVendorPose.js'
import { reseatClonedMaterialColors } from './expansion/schoolyardProps.js'

export const STALL_HIT_FX = Object.freeze({
  flashSec: 0.09, flashGain: 2.6,
  recoilUnits: 0.10, recoilSec: 0.14, recoilPeak: 0.25, tiltRad: 0.04,
  strengthPerExtraBody: 0.3, strengthCap: 1.6,
  sparkSec: COMMON_ENEMY_HIT_SPARK.life / 1000, sparkColor: COMMON_ENEMY_HIT_SPARK.color,
  sparkBaseScale: COMMON_ENEMY_HIT_SPARK.baseScale, sparkGrowScale: COMMON_ENEMY_HIT_SPARK.growScale,
  sparkY: 0.62, sparkOut: 0.1, sparkPool: 4,
  // 노점 HP 막대(world u). 좀비 막대와 같은 그림, 노점 크기에 맞춘 크기. 차양 꼭대기에서 이만큼 위.
  gaugeWidth: 1.1, gaugeHeight: 0.14, gaugeBorderPad: 0.02, gaugeLift: 0.32,
  signSwingRad: 0.08,
})

/** 한 검사에 깎은 몸 수 n → 세기(밀림 거리·터짐 크기에 곱한다). */
export function stallHitStrength(n) {
  const k = 1 + STALL_HIT_FX.strengthPerExtraBody * (Math.max(1, n | 0) - 1)
  return Math.min(STALL_HIT_FX.strengthCap, k)
}

// 밀림 모양(0..1 → 0..1..0): 앞 25%에 빠르게 밀리고 나머지에서 부드럽게 돌아온다. 끝(u ≥ 1)은 정확히 0.
export function stallRecoilEnvelope(u) {
  if (!(u > 0) || u >= 1) return 0
  const p = STALL_HIT_FX.recoilPeak
  if (u < p) return Math.sin((u / p) * Math.PI * 0.5)
  return 0.5 + 0.5 * Math.cos(((u - p) / (1 - p)) * Math.PI)
}

export function createStallHitPulse() {
  return { startSec: -Infinity, strength: 1, dirX: 0, dirZ: 1 }
}
export function triggerStallHitPulse(p, nowSec, n, dirX, dirZ) {
  p.startSec = nowSec; p.strength = stallHitStrength(n); p.dirX = dirX; p.dirZ = dirZ
  return p
}
export function cancelStallHitPulse(p) { p.startSec = -Infinity; return p }

/** out = { flash(색 배수 1 또는 2.6), recoil(u, 미는 방향), tilt(rad), swing(0..1.6 — 밀림 모양 × 세기), flinch(0..1), active }. */
export function sampleStallHitPulse(p, nowSec, out) {
  const F = STALL_HIT_FX
  out.flash = 1; out.recoil = 0; out.tilt = 0; out.swing = 0; out.flinch = 0; out.active = false
  const age = nowSec - p.startSec
  if (!(age >= 0)) return out
  if (age < F.flashSec) out.flash = F.flashGain
  if (age < F.recoilSec) {
    const k = stallRecoilEnvelope(age / F.recoilSec) * p.strength
    out.recoil = F.recoilUnits * k; out.tilt = F.tiltRad * k; out.swing = k
  }
  if (age < VENDOR_FLINCH_SEC) out.flinch = Math.sin((age / VENDOR_FLINCH_SEC) * Math.PI)
  out.active = age < Math.max(F.flashSec, F.recoilSec, VENDOR_FLINCH_SEC)
  return out
}

/** HP 막대 보이기: 깎인 뒤(HP < 최대)부터, 덮개·셔터·부서짐에는 숨김. */
export function stallGaugeVisible(stall) {
  return !!stall && !stall.broken && !stall.shuttered && stall.hp < stall.maxHp
}

// ── 메시(만들 때 한 번) ──
function buildSparkGeometry() {
  // 좀비 피격 불꽃(VFXLayer HitSpark): 팔면체(반지름 1) + 바깥 0.9에 납작한 조각 4개 — 한 지오메트리로 합쳐 드로콜 1.
  const parts = [new THREE.OctahedronGeometry(1, 0)]
  for (let k = 0; k < 4; k += 1) {
    const a = (k * Math.PI) / 2
    const g = new THREE.BoxGeometry(0.24, 0.08, 0.52).toNonIndexed()
    g.rotateY(a); g.translate(Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9)
    parts.push(g)
  }
  for (const g of parts) if (g.attributes.uv) g.deleteAttribute('uv')
  const merged = mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  return merged
}

const barMat = (style) => new THREE.MeshBasicMaterial({ color: style.color, transparent: true, opacity: style.opacity, depthWrite: false, depthTest: false })

function buildGauge(planeGeo, mats, trailMat) {
  const F = STALL_HIT_FX
  const g = new THREE.Group(); g.name = 'stall-hp-gauge'; g.visible = false
  const layer = (mat, w, h, z, order, name) => {
    const m = new THREE.Mesh(planeGeo, mat); m.scale.set(w, h, 1); m.position.z = z; m.renderOrder = BAR.renderOrder + order
    m.frustumCulled = false; m.name = name; g.add(m); return m
  }
  layer(mats.border, F.gaugeWidth + F.gaugeBorderPad, F.gaugeHeight + F.gaugeBorderPad, -0.003, 0, 'stall-hp-border')
  layer(mats.bg, F.gaugeWidth, F.gaugeHeight, -0.002, 1, 'stall-hp-bg')
  const trail = layer(trailMat, F.gaugeWidth, F.gaugeHeight, -0.001, 2, 'stall-hp-trail')
  const fill = layer(mats.fill, F.gaugeWidth, F.gaugeHeight, 0, 3, 'stall-hp-fill')
  return { group: g, trail, fill }
}

/**
 * 노점 count개 몫의 연출 묶음. root(THREE.Group)를 장면에 붙이고, attachStallHitSlot으로 노점마다 보이는 그룹·몸 메시를 건다.
 */
export function createStallHitFx(count, { sparkPool = STALL_HIT_FX.sparkPool } = {}) {
  const root = new THREE.Group(); root.name = 'stall-hit-fx'
  const sparkGeo = buildSparkGeometry()
  const planeGeo = new THREE.PlaneGeometry(1, 1)
  const barMats = { border: barMat(BAR.border), bg: barMat(BAR.bg), fill: barMat(BAR.fill) }
  const sparks = []
  for (let i = 0; i < sparkPool; i += 1) {
    const mat = new THREE.MeshBasicMaterial({ color: STALL_HIT_FX.sparkColor, transparent: true, opacity: 1, depthWrite: false })
    const mesh = new THREE.Mesh(sparkGeo, mat)
    mesh.name = 'stall-hit-spark'; mesh.visible = false; mesh.renderOrder = 5; mesh.frustumCulled = false
    root.add(mesh)
    sparks.push({ mesh, mat, startSec: -1, scale: 1, slot: -1 })
  }
  const slots = []
  for (let i = 0; i < count; i += 1) {
    const trailMat = barMat(BAR.trail)
    const gauge = buildGauge(planeGeo, barMats, trailMat)
    root.add(gauge.group)
    slots.push({
      attached: false, visual: null, yaw: 0, rect: null, cx: 0, cz: 0, flashMats: [], flashBase: [], flashOn: false,
      restoreMesh: null, restoreMat: null,
      pulse: createStallHitPulse(), sample: { flash: 1, recoil: 0, tilt: 0, swing: 0, flinch: 0, active: false },
      seenSeq: 0, react: { flinch: 0, mood: 0, rel: 0 },
      gauge, trailMat, trailRatio: 1, lastRatio: 1, barFlash: 0, gaugeT: -1,
    })
  }
  return { root, slots, sparks, nextSpark: 0, sparkGeo, planeGeo, barMats, q: new THREE.Quaternion(), q2: new THREE.Quaternion(), axis: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }
}

/**
 * 노점 i를 건다. visual = 밀리고 기우는 그룹(콜라이더·주인과 따로인 노점 모델), yaw = 그 그룹의 y 회전,
 * solidMesh = 공용 소품 재질을 쓰는 몸 메시(번쩍이는 동안만 공용 짝 재질로 바꿔 끼운다 — 공용 재질은 다른 소품과 같이 쓰므로 번쩍이면 안 된다),
 * ownMaterials = 이미 이 노점만 쓰는 재질(손글씨 판 등 — 복제 없이 같이 번쩍인다), rect = 콜라이더 사각형, gaugeY = 막대 높이.
 */
export function attachStallHitSlot(fx, i, { visual, yaw = 0, solidMesh = null, ownMaterials = [], rect, gaugeY, center = null }) {
  const slot = fx.slots[i]
  if (!slot) return null
  detachStallHitSlot(fx, i)
  slot.visual = visual; slot.yaw = yaw; slot.rect = rect
  // 노점 모델 가운데(막대 자리·주인이 돌아볼 곳). 스7 사각형은 주인 자리까지 덮으므로 모델 원점을 따로 받는다.
  slot.cx = center ? center.x : rect.x; slot.cz = center ? center.z : rect.z
  slot.flashMats.length = 0; slot.flashBase.length = 0
  if (solidMesh?.material && !Array.isArray(solidMesh.material)) {
    // 몸 메시는 공용 재질을 그대로 쓴다. 번쩍임 짝은 지금(판 시작 = 붙일 때) 만들어 두어 게임 중에 재질을 만들지 않는다.
    slot.restoreMesh = solidMesh
    getStallFlashTwin(solidMesh.material)
  }
  for (const m of ownMaterials) if (m?.color && !slot.flashMats.includes(m)) slot.flashMats.push(m)
  for (const m of slot.flashMats) slot.flashBase.push(m.color.clone())
  slot.flashOn = false
  slot.gauge.group.position.set(slot.cx, gaugeY, slot.cz)
  slot.attached = true
  return slot
}

/** 막대 높이: 몸 메시(쉬는 자세 = 멀쩡한 모양)의 꼭대기 + gaugeLift. 붙일 때 한 번만 부른다. */
export function stallGaugeYFor(solidMesh, fallback = 2.2) {
  const g = solidMesh?.geometry
  if (!g?.attributes?.position) return fallback
  if (!g.boundingBox) g.computeBoundingBox()
  const top = g.boundingBox?.max.y
  return Number.isFinite(top) ? top + STALL_HIT_FX.gaugeLift : fallback
}

/** 번쩍이던 몸 재질을 돌려놓는다(스8 보드가 남아 있을 때 — 언마운트·판 리셋). 짝 재질은 공용 재질이 dispose될 때 같이 치운다. */
export function detachStallHitSlot(fx, i) {
  const slot = fx.slots[i]
  if (!slot?.attached) return
  setSlotFlash(slot, false)
  slot.restoreMesh = null; slot.restoreMat = null
  slot.flashMats.length = 0; slot.flashBase.length = 0
  slot.visual = null; slot.attached = false
  cancelStallHitPulse(slot.pulse)
  slot.gauge.group.visible = false
}

// 공용 재질 → 번쩍임 짝(색만 ×2.6로 바꿔 끼우는 그 재질의 clone). 노점 몇 개든 공용 재질 하나당 짝 하나.
// clone은 셰이더 패치(onBeforeCompile·캐시 키)를 함께 옮긴다(schoolyardProps keepShaderOnClone) — 같은 프로그램을 쓴다.
// clone()이 userData를 JSON으로 복사해 Studio의 studioBaseColor(THREE.Color)가 숫자가 되면 튜닝 색이 NaN(검정)이 된다 — 색은 다시 앉힌다.
// three r164는 공용 재질의 uniform을 메시마다 다시 올리지 않으므로(같은 재질이 이어 그려지면 갱신 생략), 메시 하나만 밝히려면 재질을 바꿔 끼워야 한다.
const _flashTwins = new WeakMap()
export function getStallFlashTwin(source) {
  if (!source) return null
  let twin = _flashTwins.get(source)
  if (twin && !twin.userData.stallFlashDisposed) return twin
  twin = reseatClonedMaterialColors(source, source.clone())
  delete twin.userData.studioMaterialOwner; delete twin.userData.studioMaterialDisposed
  twin.userData.stallFlashTwinOf = source.uuid
  twin.addEventListener('dispose', () => { twin.userData.stallFlashDisposed = true })
  source.addEventListener('dispose', () => { if (_flashTwins.get(source) === twin) { _flashTwins.delete(source); twin.dispose() } })
  _flashTwins.set(source, twin)
  return twin
}

function setSlotFlash(slot, on) {
  if (slot.flashOn === on) return
  slot.flashOn = on
  const mesh = slot.restoreMesh
  if (mesh) {
    if (on) {
      const source = mesh.material
      const twin = getStallFlashTwin(source)
      if (twin && twin !== source) {
        twin.color.copy(source.color).multiplyScalar(STALL_HIT_FX.flashGain)
        if (twin.emissive && source.emissive) twin.emissive.copy(source.emissive)
        slot.restoreMat = source
        mesh.material = twin
        mesh.userData.studioNonTunable = true // Studio 튜닝이 공용 짝을 건드리지 않게(ZombieMesh ZBlock 플래시와 같은 규약)
      }
    } else if (slot.restoreMat) {
      if (mesh.material === _flashTwins.get(slot.restoreMat)) mesh.material = slot.restoreMat
      delete mesh.userData.studioNonTunable
      slot.restoreMat = null
    }
  }
  for (let k = 0; k < slot.flashMats.length; k += 1) {
    const c = slot.flashMats[k].color.copy(slot.flashBase[k])
    if (on) c.multiplyScalar(STALL_HIT_FX.flashGain)
  }
}

function spawnSpark(fx, i, x, z, strength, nowSec) {
  const s = fx.sparks[fx.nextSpark]
  fx.nextSpark = (fx.nextSpark + 1) % fx.sparks.length
  s.startSec = nowSec; s.scale = strength; s.slot = i
  s.mesh.position.set(x, STALL_HIT_FX.sparkY, z)
  s.mesh.rotation.set(0, 0, 0)
  s.mesh.visible = true
}

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * 노점 i 한 프레임(그림 전에). entry = 런타임 노점 항목(hitSeq·stall·vendor), nowSec = 판 시계(정지 중 멈춤), camera = 막대 방향,
 * rules = 스테이지 노점 규칙(마모 단계). 새 맞음이면 밀림·번쩍임·터짐을 걸고, 덮개·셔터·부서짐이면 멈춘다.
 * 주인 반응(slot.react: flinch·mood·rel)도 여기서 채운다 — poseVendorRig에 넘긴다.
 */
export function stepStallHitSlot(fx, i, entry, nowSec, camera, rules) {
  const slot = fx.slots[i]
  const stall = entry.stall
  const stopped = stall.broken || stall.shuttered
  const seq = entry.hitSeq | 0
  if (stopped) {
    cancelStallHitPulse(slot.pulse)
    for (const s of fx.sparks) if (s.slot === i && s.mesh.visible) { s.mesh.visible = false; s.startSec = -1 }
  } else if (seq !== slot.seenSeq && slot.attached) {
    const p = triggerStallHitPulse(slot.pulse, nowSec, entry.hitN || 1, entry.hitDirX, entry.hitDirZ)
    // 접촉점에서 미는 쪽으로 조금 바깥(노점 몸에 묻히지 않게).
    spawnSpark(fx, i, entry.hitX - p.dirX * STALL_HIT_FX.sparkOut, entry.hitZ - p.dirZ * STALL_HIT_FX.sparkOut, p.strength, nowSec)
  }
  slot.seenSeq = seq
  const sm = sampleStallHitPulse(slot.pulse, nowSec, slot.sample)
  setSlotFlash(slot, sm.flash > 1)
  // 주인 반응(가게 자리에서 평소 자세일 때만 — 분노·돌아옴·앉음·덮개·부서짐 아님)
  const v = entry.vendor
  const r = slot.react
  const calm = isVendorCalmAtStall(v?.phase, stall)
  r.mood = calm ? vendorStallMood(v.phase, stall, rules) : 0
  r.flinch = calm ? sm.flinch : 0
  r.rel = v && slot.attached ? wrapAngle(Math.atan2(slot.cx - v.x, slot.cz - v.z) - v.yaw) : 0
  stepGauge(slot, stall, nowSec, camera)
  return slot
}

function stepGauge(slot, stall, nowSec, camera) {
  const gauge = slot.gauge
  const show = slot.attached && stallGaugeVisible(stall)
  gauge.group.visible = show
  if (!show) return
  const F = STALL_HIT_FX
  const ratio = Math.max(0, Math.min(1, stall.hp / stall.maxHp))
  const dt = slot.gaugeT < 0 ? 0 : Math.max(0, Math.min(0.1, nowSec - slot.gaugeT))
  slot.gaugeT = nowSec
  if (ratio < slot.lastRatio) { slot.trailRatio = Math.max(slot.trailRatio, slot.lastRatio); slot.barFlash = 1 } else if (ratio > slot.lastRatio) slot.trailRatio = ratio
  slot.lastRatio = ratio
  slot.trailRatio = THREE.MathUtils.damp(slot.trailRatio, ratio, BAR.trailDamp, dt)
  slot.barFlash = Math.max(0, slot.barFlash - dt * BAR.flashDecayPerSec)
  if (camera) gauge.group.quaternion.copy(camera.quaternion)
  gauge.fill.scale.x = Math.max(0.001, ratio) * F.gaugeWidth
  gauge.fill.position.x = -(F.gaugeWidth * (1 - ratio)) / 2
  const tr = Math.max(ratio, slot.trailRatio)
  const blink = Math.sin(nowSec * BAR.blinkHz) > 0 ? 1 : 0
  gauge.trail.scale.x = Math.max(0.001, tr) * F.gaugeWidth
  gauge.trail.position.x = -(F.gaugeWidth * (1 - tr)) / 2
  slot.trailMat.opacity = tr - ratio > 0.006 ? 0.18 + slot.barFlash * (blink ? 0.82 : 0.05) : 0
}

/** 불꽃 풀 한 프레임(노점 전부 몫, 한 번). 좀비 불꽃과 같은 크기·투명도 곡선. */
export function stepStallHitSparks(fx, nowSec) {
  const F = STALL_HIT_FX
  for (const s of fx.sparks) {
    if (!s.mesh.visible) continue
    const age = nowSec - s.startSec
    if (!(age >= 0) || age >= F.sparkSec) { s.mesh.visible = false; s.startSec = -1; continue }
    const t = age / F.sparkSec
    s.mesh.scale.setScalar((F.sparkBaseScale + t * F.sparkGrowScale) * s.scale)
    s.mesh.rotation.y = age * 19.2 // 좀비 불꽃 0.32rad/프레임(60fps)
    s.mat.opacity = Math.max(0, 1 - t * t) * (0.75 + Math.sin(t * Math.PI) * 0.25)
  }
}

/**
 * 보이는 그룹을 제자리(baseX, baseZ) + 밀림으로 놓고 미는 쪽 반대로 기울인다. 맞지 않을 때는 정확히 제자리·yaw만.
 * 부서진 자세·덮개 자세에서도 부른다(남은 기울기를 0으로 되돌린다).
 */
export function poseStallRecoil(fx, i, baseX, baseZ) {
  const slot = fx.slots[i]
  const obj = slot?.visual
  if (!obj) return
  const sm = slot.sample; const p = slot.pulse
  obj.position.x = baseX + p.dirX * sm.recoil
  obj.position.z = baseZ + p.dirZ * sm.recoil
  if (sm.tilt > 0) {
    // 위쪽이 미는 방향으로 넘어간다: 축 = (dirZ, 0, −dirX).
    fx.axis.set(p.dirZ, 0, -p.dirX)
    fx.q.setFromAxisAngle(fx.axis, sm.tilt)
    fx.q2.setFromAxisAngle(fx.up, slot.yaw)
    obj.quaternion.multiplyQuaternions(fx.q, fx.q2)
  } else obj.rotation.set(0, slot.yaw, 0)
}

/** 간판 흔들림(rad) — 맞은 순간 같이 흔들린다(옛 0.18초 흔들림 자리). */
export function stallHitSignSwing(fx, i, t) {
  const sw = fx.slots[i]?.sample.swing ?? 0
  return sw > 0 ? Math.sin(t * 55) * STALL_HIT_FX.signSwingRad * sw : 0
}

export function disposeStallHitFx(fx) {
  if (!fx) return
  for (let i = 0; i < fx.slots.length; i += 1) { detachStallHitSlot(fx, i); fx.slots[i].trailMat.dispose() }
  for (const s of fx.sparks) s.mat.dispose()
  fx.sparkGeo.dispose(); fx.planeGeo.dispose()
  for (const m of Object.values(fx.barMats)) m.dispose()
  fx.root.removeFromParent()
}
