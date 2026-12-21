import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import { outlineMat, toonMat, inflateScale } from '../../lib/toon.js'
import { getWeaponGeo, lazyWeaponAssets } from '../../lib/weaponModelCache.js'
import StudioTunedGroup from '../StudioTunedGroup.jsx'
import { usePlayingFrame } from '../../lib/usePlayingFrame.js'
import { createEffectSlotPool, createSlotMaterials, runEntryVisualFrame, usePlayingRawFrame, useRenderFrameCounter } from '../../lib/effectSlotPool.js'
import { normalizePlanarFacing } from '../../lib/boxCutter.js'
// ↓ 무기 로직(파일 하단 LineDrawWeapon)에서만 쓴다. 모델·이펙트는 위 import만 사용한다.
import { emitSfx } from '../../lib/sfxEvents.js'
import { playerArmActionState, playerFacing, playerPos } from '../../lib/refs.js'
import { BOX_CUTTER_ACTION_MS, computeBoxCutterActionPhases, startPlayerArmAction } from '../../lib/playerArmAction.js'
import {
  applyLineDrawStrike,
  createLineDrawRuntime,
  pruneExpiredCutLines,
  rotateLineDrawFacing90,
  spawnCutLine,
  updateCutLineCrossings,
} from '../../lib/lineDraw.js'
import { useGameStore } from '../../store/useGameStore.js'

// 선긋기 — 30cm 자 + 커터칼을 테이프로 붙여 만든 학생 자작 무기.
//
// 자는 "직선을 긋는 도구", 커터칼은 "자르는 도구". 둘을 붙였으니 자를 대고 그은
// 완벽한 직선 절단이 나온다. 손잡이(뒤쪽) 끝에는 화난 소녀 얼굴 장식이 달려 있다.
//
// 이 파일은 "무기가 어떻게 생겼는가"와 "그은 절단선이 어떻게 보이는가"만 정의한다.
// 발사 타이밍·판정·적 절단 처리는 로직 담당이 이 모델과 이펙트를 조립해 만든다.

// 자 본체 치수(모델 로컬). 그룹 scale 0.5가 곱해진다.
const RULER_LENGTH = 1.5
const RULER_WIDTH = 0.17
const RULER_THICK = 0.045
// 손잡이(뒤쪽) 끝 — 화난 소녀 얼굴 장식이 붙는 지점.
const GRIP_END_Z = -RULER_LENGTH / 2

// 자 위의 눈금 z 위치. 30cm 자의 5cm 간격 큰 눈금을 흉내낸다.
const RULER_TICKS = [-0.52, -0.26, 0, 0.26, 0.52]

/**
 * 선긋기 모델 — 30cm 자 + 테이프로 붙인 커터칼 날 + 화난 소녀 얼굴 장식.
 *
 * @param {object} props
 * @param {number} [props.scale=0.5] 모델 전체 배율. Studio 튜닝과 별개인 로컬 기본 크기다.
 *
 * 주의: 본체 파트 머티리얼에서 depth 관련 플래그를 끄지 않는다. 파트마다 머티리얼
 * 인스턴스가 달라서 depth를 끄면 JSX 선언 순서가 가림을 결정해 모델이 깨진다.
 * 소품 위로 띄워야 하면 renderOrder만 쓴다.
 */
// 긋는 동작마다 모델이 마운트된다. 재질·지오메트리는 모듈 싱글턴으로 모든 동작이 공유한다
// (Pencil.jsx getPencilModelAssets와 같은 이유, lib/weaponModelCache.js).
const getLineDrawModelAssets = lazyWeaponAssets(() => ({
  // 자 — 반투명이 아니라 불투명 카툰 톤의 하늘색/민트. 커터칼 노랑(0xffc928)과
  // 바이키티 은회색(0xb6c0cc)/남색(0x1d2a44)과 확실히 구분된다.
  rulerMat: toonMat(0x63d9d2, 0.12),
  rulerEdgeMat: toonMat(0xbdf3ef, 0.16),
  tickMat: toonMat(0x123f4a, 0.04),
  bladeMat: toonMat(0xdce6ee, 0.06),
  edgeMat: toonMat(0xffffff, 0.12),
  tapeMat: toonMat(0xf2e0ab, 0.08),
  skinMat: toonMat(0xffd9bf, 0.1),
  hairMat: toonMat(0x3b2a48, 0.05),
  browMat: toonMat(0x241a2e, 0.02),
  eyeMat: toonMat(0x1a1420, 0.02),
  mouthMat: toonMat(0x7d2440, 0.04),
  angerMat: toonMat(0xff3355, 0.5),
  blushMat: toonMat(0xff9db4, 0.12),
  outMat: outlineMat(0.96),
}))

export function LineDrawModel({ scale = 0.5 }) {
  const {
    rulerMat, rulerEdgeMat, tickMat, bladeMat, edgeMat, tapeMat, skinMat,
    hairMat, browMat, eyeMat, mouthMat, angerMat, blushMat, outMat,
  } = getLineDrawModelAssets()

  return (
    <StudioTunedGroup itemId="weapon-line-draw">
      <group scale={[scale, scale, scale]} rotation={[0.1, 0, -0.06]}>
        {/* ── 30cm 자 본체 ── */}
        <mesh material={outMat} scale={inflateScale([1.08, 1.14, 1.02])} geometry={getWeaponGeo('box', RULER_WIDTH, RULER_THICK, RULER_LENGTH)} />
        <mesh material={rulerMat} geometry={getWeaponGeo('box', RULER_WIDTH, RULER_THICK, RULER_LENGTH)} />

        {/* 자 윗면 밝은 띠 — 투명 자 특유의 빛나는 모서리 느낌 */}
        <mesh material={rulerEdgeMat} position={[-0.062, 0.024, 0]} geometry={getWeaponGeo('box', 0.035, 0.008, RULER_LENGTH * 0.96)} />

        {/* 눈금 — 5cm 간격 큰 눈금 5개 */}
        {RULER_TICKS.map((z) => (
          <mesh key={z} material={tickMat} position={[0.03, 0.026, z]} geometry={getWeaponGeo('box', 0.1, 0.006, 0.016)} />
        ))}

        {/* ── 옆에 테이프로 붙인 커터칼 날 ── */}
        <mesh
          material={outMat}
          position={[0.145, 0.006, 0.16]}
          scale={inflateScale([1.16, 1.2, 1.02])} geometry={getWeaponGeo('box', 0.095, 0.03, 0.92)} />
        <mesh material={bladeMat} position={[0.145, 0.006, 0.16]} geometry={getWeaponGeo('box', 0.095, 0.03, 0.92)} />
        {/* 날 등쪽 절단선 하이라이트 */}
        <mesh material={edgeMat} position={[0.185, 0.02, 0.16]} geometry={getWeaponGeo('box', 0.022, 0.012, 0.88)} />
        {/* 날 끝 — 앞으로 살짝 튀어나온 뾰족한 선단 */}
        <mesh material={edgeMat} position={[0.145, 0.006, 0.65]} geometry={getWeaponGeo('box', 0.09, 0.026, 0.12)} />

        {/* 테이프 두 바퀴 — 자와 날을 함께 감아 붙였다 */}
        <mesh material={outMat} position={[0.06, 0.005, -0.1]} scale={inflateScale([1.06, 1.16, 1.14])} geometry={getWeaponGeo('box', 0.31, 0.075, 0.13)} />
        <mesh material={tapeMat} position={[0.06, 0.005, -0.1]} geometry={getWeaponGeo('box', 0.31, 0.075, 0.13)} />
        <mesh material={outMat} position={[0.06, 0.005, 0.44]} scale={inflateScale([1.06, 1.16, 1.14])} geometry={getWeaponGeo('box', 0.31, 0.075, 0.13)} />
        <mesh material={tapeMat} position={[0.06, 0.005, 0.44]} geometry={getWeaponGeo('box', 0.31, 0.075, 0.13)} />

        {/* ── 손잡이 끝 장식: 오리지널 카툰 화난 소녀 얼굴 ──
            얼굴 앞면은 -z 방향(플레이어 쪽에서 보이는 면)을 본다. */}
        <group position={[0, 0.05, GRIP_END_Z - 0.2]}>
          {/* 머리 */}
          <mesh material={outMat} scale={inflateScale([1.07, 1.07, 1.07])} geometry={getWeaponGeo('sphere', 0.21, 14, 12)} />
          <mesh material={skinMat} geometry={getWeaponGeo('sphere', 0.21, 14, 12)} />

          {/* 앞머리 — 이마를 덮는 두툼한 뱅 */}
          <mesh material={outMat} position={[0, 0.115, -0.045]} scale={inflateScale([1.06, 1.08, 1.06])} geometry={getWeaponGeo('box', 0.4, 0.16, 0.36)} />
          <mesh material={hairMat} position={[0, 0.115, -0.045]} geometry={getWeaponGeo('box', 0.4, 0.16, 0.36)} />
          {/* 뒤통수 머리 */}
          <mesh material={hairMat} position={[0, 0.02, 0.09]} geometry={getWeaponGeo('box', 0.38, 0.32, 0.26)} />
          {/* 양갈래로 뻗친 머리 — 화가 나서 위로 솟았다 */}
          <mesh material={outMat} position={[-0.21, 0.05, 0.06]} rotation={[0, 0, 0.5]} scale={inflateScale([1.08, 1.08, 1.08])} geometry={getWeaponGeo('cone', 0.075, 0.26, 4)} />
          <mesh material={hairMat} position={[-0.21, 0.05, 0.06]} rotation={[0, 0, 0.5]} geometry={getWeaponGeo('cone', 0.075, 0.26, 4)} />
          <mesh material={outMat} position={[0.21, 0.05, 0.06]} rotation={[0, 0, -0.5]} scale={inflateScale([1.08, 1.08, 1.08])} geometry={getWeaponGeo('cone', 0.075, 0.26, 4)} />
          <mesh material={hairMat} position={[0.21, 0.05, 0.06]} rotation={[0, 0, -0.5]} geometry={getWeaponGeo('cone', 0.075, 0.26, 4)} />

          {/* 치켜올라간 눈썹 — 안쪽이 내려온 八자 반대 모양 */}
          <mesh material={browMat} position={[-0.085, 0.075, -0.196]} rotation={[0, 0, -0.55]} geometry={getWeaponGeo('box', 0.115, 0.028, 0.03)} />
          <mesh material={browMat} position={[0.085, 0.075, -0.196]} rotation={[0, 0, 0.55]} geometry={getWeaponGeo('box', 0.115, 0.028, 0.03)} />

          {/* 찌푸린 눈 — 위가 눌린 납작한 눈 */}
          <mesh material={eyeMat} position={[-0.075, 0.015, -0.198]} rotation={[0, 0, -0.22]} geometry={getWeaponGeo('box', 0.06, 0.045, 0.035)} />
          <mesh material={eyeMat} position={[0.075, 0.015, -0.198]} rotation={[0, 0, 0.22]} geometry={getWeaponGeo('box', 0.06, 0.045, 0.035)} />

          {/* 앙다문 입 — 한일자로 꾹 다문 뒤 한쪽만 살짝 내려간다 */}
          <mesh material={mouthMat} position={[0, -0.085, -0.196]} rotation={[0, 0, 0.1]} geometry={getWeaponGeo('box', 0.115, 0.026, 0.03)} />

          {/* 볼 홍조 */}
          <mesh material={blushMat} position={[-0.135, -0.045, -0.166]} geometry={getWeaponGeo('box', 0.055, 0.032, 0.03)} />
          <mesh material={blushMat} position={[0.135, -0.045, -0.166]} geometry={getWeaponGeo('box', 0.055, 0.032, 0.03)} />

          {/* 화난 표시(십자 핏대) — 오른쪽 관자놀이 */}
          <mesh material={angerMat} position={[0.135, 0.135, -0.14]} rotation={[0, 0, 0.25]} geometry={getWeaponGeo('box', 0.085, 0.02, 0.022)} />
          <mesh material={angerMat} position={[0.135, 0.135, -0.14]} rotation={[0, 0, 0.25]} geometry={getWeaponGeo('box', 0.02, 0.085, 0.022)} />
        </group>
      </group>
    </StudioTunedGroup>
  )
}

// ─── 절단선 이펙트 ──────────────────────────────────────────────────────────
//
// 그은 자리에 붉은 직선이 2초 남는다. 그 선을 가로지르는 적이 생기면 로직 담당이
// `flashAt(x, z)`를 불러 그 지점만 번쩍이게 한다.
//
// 이펙트 머티리얼은 MeshBasicMaterial + AdditiveBlending + depthWrite:false를 쓴다.
// 이건 BoxCutterStrikeEffect와 동일한 정본 패턴이며 본체 모델의 depth 규칙과 무관하다.

export const LINE_DRAW_TRAIL_LENGTH = 6.0
export const LINE_DRAW_TRAIL_WIDTH = 0.16
export const LINE_DRAW_TRAIL_MS = 2000
// 바닥에서 살짝 띄워 z-fighting을 피한다.
export const LINE_DRAW_TRAIL_Y = 0.03
// 교차 번쩍임 동시 표시 개수와 지속 시간.
export const LINE_DRAW_FLASH_POOL = 8
export const LINE_DRAW_FLASH_MS = 220

/**
 * 절단선 판의 지오메트리를 만든다. 원점에서 로컬 +z 방향으로 length만큼 뻗는다.
 * 길이는 prop으로 바뀌며, 0 이하 값은 안전하게 최소값으로 잘린다.
 */
export function buildLineDrawTrailGeometry(
  length = LINE_DRAW_TRAIL_LENGTH,
  width = LINE_DRAW_TRAIL_WIDTH,
) {
  const len = Math.max(0.01, Number(length) || 0)
  const wid = Math.max(0.01, Number(width) || 0)
  const geo = new THREE.PlaneGeometry(wid, len)
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, 0, len / 2)
  return geo
}

// 교차 번쩍임 판은 모든 절단선 슬롯이 같은 1x1 판을 쓴다. 모듈당 하나만 만든다.
let lineDrawFlashGeometry = null
function getLineDrawFlashGeometry() {
  if (!lineDrawFlashGeometry) {
    lineDrawFlashGeometry = new THREE.PlaneGeometry(1, 1)
    lineDrawFlashGeometry.rotateX(-Math.PI / 2)
  }
  return lineDrawFlashGeometry
}

// 그은 선 판 지오메트리는 길이·폭마다 하나만 만들어 모든 슬롯이 나눠 쓴다(길이 = 무기 range, 한 판에 몇 가지뿐).
// 예전에는 절단선마다 buildLineDrawTrailGeometry를 새로 만들고 버렸다.
const lineDrawTrailGeometries = new Map()
function getLineDrawTrailGeometry(length = LINE_DRAW_TRAIL_LENGTH, width = LINE_DRAW_TRAIL_WIDTH) {
  const key = `${length},${width}`
  let geometry = lineDrawTrailGeometries.get(key)
  if (!geometry) {
    geometry = buildLineDrawTrailGeometry(length, width)
    lineDrawTrailGeometries.set(key, geometry)
  }
  return geometry
}

// ── 절단선 풀(2026-12-21, graphics-methodology 3.2·3.3·3.8) ───────────────────────────────────────
// 예전: 선을 그을 때마다 LineDrawTrailEffect를 React로 마운트했다(재질 9개·지오메트리 1개 새로 생성·dispose + 메시 9개 +
// 프레임 콜백). 긋는 동작마다 LineDrawModel(StudioTunedGroup + 메시 ~35개)도 새로 마운트했다.
// 지금: 무기를 장착할 때 절단선 슬롯을 고정 개수만, 무기 모델을 하나만 마운트해 숨겨 두고, 선과 동작은 평범한 항목이
// 슬롯을 빌려 ref로 그린다. 피해(직격·통과)는 예전처럼 lib/lineDraw.js 런타임이 낸다 — 슬롯과 무관하다.
// 동시에 남는 절단선 = ceil(지속 / 쿨다운): 지속 최대 4000 ms(lineDrawDuration cap), 쿨다운 최소 4200 × 0.8(손놀림 10레벨)
// = 3360 ms → 최대 2개. 여유 2 → 4.
export const LINE_DRAW_TRAIL_SLOTS = 4

// 이펙트 재질은 MeshBasicMaterial + AdditiveBlending + depthWrite:false(BoxCutterStrikeEffect와 같은 정본 패턴).
// 슬롯마다 궤적 1개 + 번쩍임 LINE_DRAW_FLASH_POOL개(투명도가 선·번쩍임마다 따로 움직인다). 값은 예전 useMemo 재질 그대로.
const lineDrawTrailMaterials = createSlotMaterials(LINE_DRAW_TRAIL_SLOTS, [
  () => new THREE.MeshBasicMaterial({
    color: 0x3fd8ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }),
  ...Array.from({ length: LINE_DRAW_FLASH_POOL }, () => () => new THREE.MeshBasicMaterial({
    color: 0xe8fbff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })),
])

const LINE_DRAW_FLASH_SLOTS = Array.from({ length: LINE_DRAW_FLASH_POOL }, (_, i) => i)

// 슬롯 하나 = 예전 LineDrawTrailEffect의 그림 트리 그대로. 무기 장착 때 한 번 마운트된다.
function LineDrawTrailSlot({ slot }) {
  const [trailMat, ...flashMats] = lineDrawTrailMaterials.get()[slot.index]
  const refs = slot.refs
  if (!refs.flashMeshes) refs.flashMeshes = []
  return (
    <group renderOrder={20}>
      <group ref={(node) => { refs.root = node }}>
        <mesh ref={(node) => { refs.trail = node }} geometry={getLineDrawTrailGeometry()} material={trailMat} visible={false} />
      </group>
      {LINE_DRAW_FLASH_SLOTS.map((i) => (
        <mesh
          key={i}
          ref={(node) => { refs.flashMeshes[i] = node }}
          geometry={getLineDrawFlashGeometry()}
          material={flashMats[i]}
          visible={false}
        />
      ))}
    </group>
  )
}

function hideLineDrawTrailSlot(slot) {
  if (!slot) return
  const mats = lineDrawTrailMaterials.get()[slot.index]
  if (slot.refs.trail) slot.refs.trail.visible = false
  for (let i = 0; i < LINE_DRAW_FLASH_POOL; i += 1) {
    const mesh = slot.refs.flashMeshes?.[i]
    if (mesh) mesh.visible = false
  }
  for (const material of mats) material.opacity = 0
}

// 슬롯 초기 상태 = 예전 새 마운트(궤적·번쩍임 숨김, 재질 투명도 0, 루트 원점, 번쩍임 풀 비움, 이 선 길이의 판).
function resetLineDrawTrailSlot(slot, entry) {
  hideLineDrawTrailSlot(slot)
  const { root, trail } = slot.refs
  if (root) {
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
  }
  if (trail) trail.geometry = getLineDrawTrailGeometry(entry.length)
  slot.cursor = 0
  if (!slot.flashes) slot.flashes = Array.from({ length: LINE_DRAW_FLASH_POOL }, () => ({ startMs: -Infinity, x: 0, z: 0 }))
  for (const flash of slot.flashes) { flash.startMs = -Infinity; flash.x = 0; flash.z = 0 }
}

// 예전 LineDrawTrailEffect ref의 flashAt: world XZ 좌표에 교차 번쩍임 하나를 띄운다. 반환값은 사용한 풀 슬롯 인덱스다.
function flashAt(slot, x, z, nowMs) {
  const index = slot.cursor % LINE_DRAW_FLASH_POOL
  slot.cursor += 1
  const flash = slot.flashes[index]
  flash.x = Number(x) || 0
  flash.z = Number(z) || 0
  flash.startMs = nowMs
  return index
}

// 예전 LineDrawTrailEffect의 usePlayingVisualFrame 본문 — 화면 연출만 한다(clock 기준 위치·투명도).
// now = 이번 렌더 프레임의 clock 시각(entry.frameNowMs, 렌더 루프가 넣는다).
function drawLineDrawTrail(entry) {
  const slot = entry.visual
  if (!slot) return
  const now = entry.frameNowMs
  const { root, trail, flashMeshes } = slot.refs
  const mats = lineDrawTrailMaterials.get()[slot.index]
  const trailMat = mats[0]

  if (root && trail) {
    const progress = THREE.MathUtils.clamp((now - entry.startMs) / entry.durationMs, 0, 1)
    const dir = normalizePlanarFacing(entry.facing)
    root.position.set(entry.x, LINE_DRAW_TRAIL_Y, entry.z)
    root.rotation.set(0, Math.atan2(dir.x, dir.z), 0)
    // 그은 직후 확 밝게 남았다가 2초에 걸쳐 옅어진다.
    const appear = THREE.MathUtils.clamp(progress / 0.04, 0, 1)
    trail.visible = progress < 1
    trailMat.opacity = appear * THREE.MathUtils.lerp(0.95, 0.12, progress)
  }

  for (let i = 0; i < LINE_DRAW_FLASH_POOL; i += 1) {
    const mesh = flashMeshes?.[i]
    if (!mesh) continue
    const flash = slot.flashes[i]
    const elapsed = now - flash.startMs
    if (!(elapsed >= 0 && elapsed <= LINE_DRAW_FLASH_MS)) {
      mesh.visible = false
      mats[i + 1].opacity = 0
      continue
    }
    const t = elapsed / LINE_DRAW_FLASH_MS
    mesh.visible = true
    mesh.position.set(flash.x, LINE_DRAW_TRAIL_Y + 0.01, flash.z)
    // 교차 지점에서 짧게 부풀었다 사라진다.
    mesh.scale.setScalar(0.3 + t * 0.75)
    mats[i + 1].opacity = (1 - t) * 0.9
  }
}

// ─── 무기 로직 ──────────────────────────────────────────────────────────────
//
// 쿨다운마다 전방으로 직선을 긋는다. 두 판정은 완전히 별개다.
//   1) 긋는 순간의 직격  — 선상의 적 전원에게 damage(20) 즉시. 관통 무제한, 넉백 0.
//   2) 잔류 절단선 통과  — 그 뒤 lineDurationMs 동안, 선을 **가로지른** 적만 lineCrossDamage(14).
//      선 위에 가만히 서 있는 적은 맞지 않는다. 판정 정본은 lib/lineDraw.js의 교차 테스트다.
//
// 선점형 무기라 사거리 안에 적이 없어도 쿨다운마다 긋는다(밀려올 길목에 미리 그어두는 것이
// 이 무기의 용법이다). 커터칼처럼 "대상이 있을 때만 발사"로 만들면 기획이 죽는다.
//
// 활성 절단선과 적별 재절단 쿨다운은 전부 useRef 런타임에 둔다. 매 프레임 바뀌는 값이라
// zustand 스토어에 올리면 전역 리렌더를 유발한다.

export function LineDrawWeapon() {
  const frameRef = useRenderFrameCounter()
  const trailPool = useMemo(() => createEffectSlotPool(LINE_DRAW_TRAIL_SLOTS, 'line-draw-trail'), [])
  const weapons = useGameStore((s) => s.weapons)
  const runtimeRef = useRef(null)
  if (runtimeRef.current === null) runtimeRef.current = createLineDrawRuntime()

  // 절단선은 동시에 여러 개일 수 있다(쿨다운 감소가 붙어 지속시간을 넘길 때).
  // 선마다 항목 하나(슬롯을 빌려 그린다), 교차 번쩍임은 그 선의 슬롯으로 보낸다.
  const trailsRef = useRef([])
  const trailById = useRef(new Map())
  // 긋는 동작(예전 swing 상태). 모델은 무기 장착 때 한 번 마운트해 두고 동작 동안만 보인다.
  const swingRef = useRef(null)
  const visualRef = useRef(null)
  const lastFireRef = useRef(-Infinity)

  const clearTrails = () => {
    for (const entry of trailsRef.current) hideLineDrawTrailSlot(entry.visual)
    trailsRef.current = []
    trailById.current.clear()
    trailPool.releaseAll()
  }

  // STUDIO_OUTER_MOTION_ONLY — 이 파일의 프레임 콜백은 LineDrawModel(StudioTunedGroup)을 감싼 바깥 그룹(visualRef)의
  // 위치·회전·표시와 Studio 밖 절단선 슬롯만 쓴다. Studio 파츠에는 손대지 않는다.
  // 예전 동작 모델의 마운트·언마운트 시점: setSwing 커밋 다음 프레임에 나타나고, 끝난(progress ≥ 1) 프레임까지 보인 뒤 사라졌다.
  useFrame(() => {
    const swing = swingRef.current
    if (!swing) return
    const group = visualRef.current
    const frame = frameRef.current
    if (swing.endFrame >= 0 && frame > swing.endFrame) {
      if (group) group.visible = false
      swingRef.current = null
      return
    }
    if (!group || frame - swing.bornFrame < 1) return
    if (!group.visible) {
      // 새 마운트 자세(예전 JSX position = 플레이어 위 0.22, 회전 0).
      group.visible = true
      group.position.set(playerPos.x, playerPos.y + 0.22, playerPos.z)
      group.rotation.set(0, 0, 0)
    }
  })

  usePlayingFrame(({ clock }) => {
    const w = weapons.lineDraw
    const runtime = runtimeRef.current
    const now = clock.elapsedTime * 1000

    if (!w?.active) {
      if (runtime.lines.length > 0) {
        runtime.lines = []
        runtime.tracked.clear()
        clearTrails()
      }
      return
    }

    // ① 만료된 절단선 정리
    const expired = pruneExpiredCutLines(runtime, now)
    if (expired.length > 0) {
      emitSfx({ id: 'lineDrawExpire', volume: 0.34 })
      for (const line of expired) {
        const entry = trailById.current.get(line.id)
        trailById.current.delete(line.id)
        // 예전 이펙트는 이 프레임까지 그려진 뒤 커밋 때 사라졌다 → 렌더 루프가 이번 프레임을 그린 뒤 슬롯을 돌려준다.
        if (entry) entry.expired = true
      }
    }

    // ② 잔류 절단선 통과 판정 — 이 무기의 핵심
    updateCutLineCrossings(runtime, {
      nowMs: now,
      damage: w.lineCrossDamage ?? 14,
      cooldownMs: w.lineCrossCooldownMs ?? 600,
      knockback: w.knockback ?? 0,
      critChance: w.critChance,
      critMultiplier: w.critMultiplier,
      onCut: ({ x, z, line }) => {
        // 2026-11-14 Terry 청취 지시 "볼륨 2배": 0.5 → 1.0(+6dB). 음원 피크 -9.8dBFS라 클리핑 여유가 있다.
        emitSfx({ id: 'lineDrawCross', volume: 1, rate: 0.95 + Math.random() * 0.12 })
        // 예전에는 이펙트가 마운트된 뒤(그은 다음 프레임부터)에만 ref가 있었다.
        const entry = trailById.current.get(line.id)
        if (entry?.visual && frameRef.current - entry.bornFrame >= entry.startDelayFrames) flashAt(entry.visual, x, z, now)
      },
    })

    // ③ 긋는 동작 중이면 무기 메시를 팔과 같은 위상으로 움직인다(커터칼과 동일 타이밍).
    const swing = swingRef.current
    if (swing && frameRef.current - swing.bornFrame >= 1 && (swing.endFrame < 0 || swing.endFrame === frameRef.current)) {
      const progress = Math.min(1, (now - swing.startMs) / BOX_CUTTER_ACTION_MS)
      const dir = normalizePlanarFacing(swing.facing)
      const yaw = Math.atan2(dir.x, dir.z)
      const { thrust, raise, env } = computeBoxCutterActionPhases(progress)
      const forward = (THREE.MathUtils.lerp(0.26, 0.66, thrust) - raise * 0.32) * env
      const lift = (0.22 + raise * 0.66) - (1 - env) * raise * 0.66
      if (visualRef.current) {
        visualRef.current.position.set(
          playerPos.x + dir.x * forward,
          playerPos.y + lift,
          playerPos.z + dir.z * forward,
        )
        visualRef.current.rotation.set(-0.2 - raise * 0.4 * env, yaw, -0.24 - thrust * 0.18 * env)
      }
      if (progress >= 1 && swing.endFrame < 0) swing.endFrame = frameRef.current
    }

    // ④ 쿨다운마다 새 선을 긋는다 — 대상 유무와 무관(선점형)
    if (now - lastFireRef.current < (w.cooldown ?? 4200)) return
    lastFireRef.current = now

    const facing = rotateLineDrawFacing90(playerFacing)
    const range = w.range ?? 6.0
    const durationMs = w.lineDurationMs ?? 2000
    const line = spawnCutLine(runtime, { origin: playerPos, facing, range, nowMs: now, durationMs })

    emitSfx({ id: 'lineDrawSlash' })
    startPlayerArmAction(playerArmActionState, 'boxCutter', now, BOX_CUTTER_ACTION_MS)
    swingRef.current = { startMs: now, facing, bornFrame: frameRef.current, endFrame: -1 }

    // 긋는 순간의 직격 — 잔류선 통과 판정과 별개로 선상의 적 전원에게 즉시 들어간다.
    applyLineDrawStrike({
      origin: playerPos,
      facing,
      range,
      width: w.width ?? 0.22,
      damage: w.damage,
      knockback: w.knockback ?? 0,
      critChance: w.critChance,
      critMultiplier: w.critMultiplier,
    })

    const entry = {
      id: line.id,
      x: line.ax,
      z: line.az,
      facing,
      startMs: now,
      durationMs,
      length: range,
      bornFrame: frameRef.current,
      startDelayFrames: 1, // 예전 setTrails(useState) 커밋 다음 프레임에 마운트됐다
      clock: null,
      visual: null,
      expired: false,
      frameNowMs: now,
    }
    resetLineDrawTrailSlot(trailPool.acquire(entry), entry)
    trailsRef.current.push(entry)
    trailById.current.set(line.id, entry)
  })

  // 예전 절단선 이펙트들의 usePlayingVisualFrame(무기 콜백 뒤, 목록 순서). 만료된 선은 이번 프레임을 그린 뒤 슬롯을 돌려준다.
  usePlayingRawFrame((state, delta) => {
    const trails = trailsRef.current
    if (trails.length === 0) return
    const frame = frameRef.current
    const now = state.clock.elapsedTime * 1000
    let anyExpired = false
    for (let i = 0; i < trails.length; i += 1) {
      const entry = trails[i]
      entry.frameNowMs = now
      runEntryVisualFrame(entry, frame, delta, drawLineDrawTrail)
      if (entry.expired) anyExpired = true
    }
    if (!anyExpired) return
    for (const entry of trails) {
      if (!entry.expired) continue
      hideLineDrawTrailSlot(entry.visual)
      trailPool.release(entry.visual)
    }
    trailsRef.current = trails.filter((entry) => !entry.expired)
  })

  if (!weapons.lineDraw?.active) return null

  return (
    <>
      <group ref={visualRef} visible={false}>
        <LineDrawModel />
      </group>
      {trailPool.slots.map((slot) => <LineDrawTrailSlot key={slot.index} slot={slot} />)}
    </>
  )
}

// 진입 예열(lib/runtimePrewarm.js, 2026-12-20 일반성 규칙): 선긋기 궤적·번쩍임(가산 양면)의 슬롯 재질.
// 무기 풀(stageRunProfile.weaponIds)에 이 무기가 있는 스테이지면 게임이 쓰는 바로 그 슬롯 재질을 숨긴 스텁에 붙여 진입 때 컴파일한다
// (공유 재질이라 스텁이 버리지 않는다). 이후 판 도중 재질을 새로 만들지 않는다.
registerPrewarm({
  key: 'weapon-fx:LineDraw.jsx',
  when: { weapons: ['lineDraw'] },
  create: () => createMaterialStubs('line-draw-fx', [], { shared: lineDrawTrailMaterials.all() }),
  source: 'components/Weapons/LineDraw.jsx',
})
