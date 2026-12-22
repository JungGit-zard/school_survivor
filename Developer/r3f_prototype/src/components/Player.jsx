import { useRef, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { getMatildaKissStage, isMatildaKissPlayerFallen, subscribeMatildaKissStage } from '../lib/matildaKissDeath.js'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { RigidBody, CuboidCollider } from '@react-three/rapier'
import { useGameStore } from '../store/useGameStore.js'
import { bagSwingState, playerArmActionState, playerFacing, playerPos, joystickDir, playerSlow, playerImpulse } from '../lib/refs.js'
import { resolvePajamaKnockback } from '../lib/pajamaGuard.js'
import { resetSlteraPlayerLaunch, slteraPlayerLaunch, stepSlteraPlayerLaunch } from '../lib/slteraEvent.js'
import { clearPlayerArmAction } from '../lib/playerArmAction.js'
import { consumePlayerImpulse, consumePlayerSlow } from '../lib/projectileZombieShotPool.js'
import { moveKeys } from '../lib/keyboardInput.js'
import { clampPlayerPosition } from '../lib/playerMovementBounds.js'
import { getPlayerStartPosition } from '../lib/playerStartPosition.js'
import { createGameplayFixedStepClock, runGameplayFixedSteps } from '../lib/gameplayFrameTime.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from '../lib/vfxBursts.js'
import { isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { loadGuestSessionSettings, loadTitleSettings } from '../lib/titleSettings.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { resolvePlayerOutfitId } from '../lib/playerV9Outfits.js'
import { DEFAULT_PLAYER_APPEARANCE, isPlayerAppearance } from '../lib/playerAppearance.js'
import PlayerV9Model from './PlayerV9Model.jsx'
import { registerPlanarShadowCaster } from '../lib/planarShadow.js'
import { applyStage6StoryRosariPose } from '../lib/stage6StoryScene.js'
import PlayerRosariModel from './PlayerRosariModel.jsx'
import PlayerMesh from './PlayerMesh.jsx'
import MiniHealthBar from './MiniHealthBar.jsx'
import { HeroSeeThrough } from './HeroSight.jsx'
import { getBuffedMoveSpeed } from '../lib/playerBuffs.js'
// 테스트 페이지(P2): 샌드박스 판에서만 값이 있는 순간이동 요청·외형 덮어쓰기(lib/qaTestBridge.js).
import { getQaAppearance } from '../lib/qaTestBridge.js'
import { takeClampedQaTeleport } from '../lib/qaBodyControls.js'

// 저장 가능한 외형 값과 기본값의 정본은 lib/playerAppearance.js다 — 여기서 다시 적지 않는다.
// 이 파일이 더하는 것은 F8 비교 토글의 순환 순서와 DEV 배지 라벨뿐이다.
export const PLAYER_APPEARANCE_CYCLE = Object.freeze(['legacy', 'v9', 'rosari'])
export const PLAYER_APPEARANCE_LABELS = Object.freeze({
  legacy: '이전 모델',
  v9: '이번 V9',
  rosari: '로자리',
})

// 모르는 값을 조용히 V9로 떨어뜨리면 "Studio에서 조정했는데 게임이 안 바뀐다"가 된다.
// 렌더는 계속하되(그래픽을 숨기지 않는다) DEV에서 원인을 바로 알 수 있게 경고한다.
export function resolvePlayerAppearance(value) {
  if (isPlayerAppearance(value)) return value
  if (import.meta.env.DEV && value != null) {
    console.warn(`[Player] 알 수 없는 주인공 외형 "${value}" — ${DEFAULT_PLAYER_APPEARANCE}로 렌더한다. lib/playerAppearance.js의 PLAYER_APPEARANCE_VALUES에 없는 값이다.`)
  }
  return DEFAULT_PLAYER_APPEARANCE
}

// 저장된 주인공 외형. 계정 진행도가 오면 계정 설정, 게스트는 이번 접속 메모리, 로그인했지만 아직
// 계정 진행도가 오기 전이면 기본값. 주인공과 그 미니 분신(오니기리 발사체)이 같은 규칙을 쓴다.
export function loadSavedPlayerAppearance() {
  // 테스트 페이지 샌드박스 판의 외형 덮어쓰기(일반 판에서는 늘 null). 저장값은 읽지도 쓰지도 않는다.
  const qaAppearance = getQaAppearance()
  if (qaAppearance) return qaAppearance
  return isFirebaseProgressHydrated()
    ? (loadTitleSettings().playerAppearance ?? DEFAULT_PLAYER_APPEARANCE)
    : (useAuthStore.getState().user?.uid
        ? DEFAULT_PLAYER_APPEARANCE
        : (loadGuestSessionSettings().playerAppearance ?? DEFAULT_PLAYER_APPEARANCE))
}

export function nextPlayerAppearance(current) {
  const index = PLAYER_APPEARANCE_CYCLE.indexOf(resolvePlayerAppearance(current))
  return PLAYER_APPEARANCE_CYCLE[(index + 1) % PLAYER_APPEARANCE_CYCLE.length]
}

const _v = { x: 0, y: 0, z: 0 }
const _impulse = { x: 0, z: 0 }
// Terry 2026-11-22: 피격 무적 520 → 260ms, 피격 넉백 속도 4 → 2u/s(160ms 유지 → 거리 0.64 → 0.32u).
// 맞는 것이 무적 상태의 회피기가 되지 않게 한다.
export const INV_DURATION = 260
const TURN_SPEED = 14
export const PLAYER_HIT_KNOCKBACK_SPEED = 2
export const PLAYER_HIT_KNOCKBACK_MS = 160
// 2026-10-28 Terry 모바일 피드백: "회복 시각효과가 지나치다". 흡혈·랜턴처럼 회복이 잦아져도
// 화면을 덮지 않도록 작게·짧게·옅게 줄이고, 재생 중이거나 직전 재생 직후의 회복 토큰은 새로
// 재생하지 않는다(동시 이펙트 최대 1개, 최소 재생 간격). 그래도 한 번의 회복은 분명히 보인다.
// 2026-11-15: the heal visual is now Terry's picked Kenney toon cut (BurstVfxLayer VFX_BURST.HEAL, 0.8 s, trial life).
export const HEAL_EFFECT_DURATION_MS = 800
export const HEAL_EFFECT_MIN_INTERVAL_MS = 1200

// 새 회복 토큰을 재생할지. 이전 재생이 끝났고 마지막 재생 시작에서 최소 간격이 지났을 때만 true.
export function shouldStartHealEffect(nowMs, lastStartMs) {
  return !(nowMs - lastStartMs < Math.max(HEAL_EFFECT_DURATION_MS, HEAL_EFFECT_MIN_INTERVAL_MS))
}
export const MATILDA_FAINTED_POSE_ROTATION_Z = -Math.PI / 2
export const MATILDA_FAINTED_POSE_Y_OFFSET = 0.18
const PLAYER_UPRIGHT_POSE = Object.freeze({ rotation: Object.freeze([0, 0, 0]), position: Object.freeze([0, 0, 0]) })
const PLAYER_MATILDA_FAINTED_POSE = Object.freeze({
  rotation: Object.freeze([0, 0, MATILDA_FAINTED_POSE_ROTATION_Z]),
  position: Object.freeze([0, MATILDA_FAINTED_POSE_Y_OFFSET, 0]),
})

// 마틸다 즉사: 손키스 하트가 터지는 순간(kissStage가 'kiss'를 지나면) 쓰러진다. 연출이 없으면 기존대로 바로 쓰러짐.
export function getPlayerVisualPoseTransform({ phase, deathCause, kissStage = 'none' }) {
  return phase === 'gameover' && deathCause === 'matilda' && isMatildaKissPlayerFallen(kissStage)
    ? PLAYER_MATILDA_FAINTED_POSE
    : PLAYER_UPRIGHT_POSE
}

// 발소리는 '시간'이 아니라 '이동 거리'로 센다. 보폭(1.5 유닛)을 한 번 지날 때마다 한 발이다.
// 기본 이동 속도 3 u/s에서 정확히 초당 2보 — 사람 걸음 속도다. 이동속도 업그레이드를
// 받으면 보폭은 그대로고 걸음만 빨라지므로, 고정 ms 간격보다 다리 움직임과 잘 맞는다.
const PLAYER_STEP_STRIDE = 1.5
// 발소리는 이벤트가 아니라 배경이다. 코드베이스 최저 emit(0.18)보다도 낮게 깔아
// 피격·힐·무기 소리를 절대 덮지 않게 한다.
const PLAYER_STEP_VOLUME = 0.15

// 이동 중이면 보폭을 채울 때마다 true를 돌려준다. 정지·넉백 중에는 울리지 않는다.
// stepState는 useFrame 핫루프에서 매 프레임 새 객체를 만들지 않으려고 ref 객체를 직접 고친다.
export function advancePlayerStep(stepState, moving, speed, dt) {
  if (!moving || !(speed > 0) || !(dt > 0)) {
    // 멈춘 동안 보폭을 채워 둬야 다시 걷는 첫 프레임에 곧바로 한 발이 울린다.
    stepState.distance = PLAYER_STEP_STRIDE
    return false
  }
  stepState.distance += speed * dt
  if (stepState.distance < PLAYER_STEP_STRIDE) return false
  stepState.distance -= PLAYER_STEP_STRIDE
  return true
}

export function resolvePlayerHitKnockback(facing, speed = PLAYER_HIT_KNOCKBACK_SPEED) {
  const len = Math.hypot(facing?.x ?? 0, facing?.z ?? 0)
  const nx = len > 0 ? facing.x / len : 0
  const nz = len > 0 ? facing.z / len : 1
  return { x: nx === 0 ? 0 : -nx * speed, y: 0, z: -nz * speed }
}

function shortestAngleDiff(target, current) {
  let diff = target - current
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  return diff
}

// Terry 2026-11-15 pick: every HP recovery plays the Kenney magic_03 ground + circle_03 + rising star_07 toon cut
// (Kenney Particle Pack, CC0; no outline). BurstVfxLayer draws it pooled and keeps it on the player's feet.
// This component only turns heal tokens into that burst and keeps the 2026-10-28 throttle (one effect at a time,
// minimum interval) so frequent small heals (lifesteal, lantern, Inucon) never stack.
function PlayerHealEffect({ token = 0 }) {
  const lastTokenRef = useRef(token)
  const lastStartMsRef = useRef(-Infinity)
  useEffect(() => {
    if (token === lastTokenRef.current) return
    lastTokenRef.current = token
    const nowMs = performance.now()
    if (shouldStartHealEffect(nowMs, lastStartMsRef.current)) {
      lastStartMsRef.current = nowMs
      spawnVfxBurst(VFX_BURST.HEAL, playerPos.x, 0, playerPos.z, 1)
    }
  }, [token])
  return null
}

export function PlayerVisual({ meshGroup, movingRef, hp, maxHp, hitFlashToken = 0, healFlashToken = 0, showHealthBar = true, previewArmAction = null, visualPose = PLAYER_UPRIGHT_POSE, comparisonModel = null, gameplay = false, outfit = 'default', floorShadow = true }) {
  const appearance = resolvePlayerAppearance(comparisonModel ?? DEFAULT_PLAYER_APPEARANCE)
  return (
    <>
      <group position={visualPose.position} rotation={visualPose.rotation}>
        <group ref={meshGroup}>
          {appearance === 'legacy'
            ? <PlayerMesh movingRef={movingRef} hitFlashToken={hitFlashToken} previewArmAction={previewArmAction} outfit={outfit} shadow={floorShadow} />
            : appearance === 'rosari'
              ? <PlayerRosariModel movingRef={movingRef} hitFlashToken={hitFlashToken} previewArmAction={previewArmAction} gameplay={gameplay} outfit={outfit} shadow={floorShadow} />
              : <PlayerV9Model movingRef={movingRef} hitFlashToken={hitFlashToken} previewArmAction={previewArmAction} gameplay={gameplay} outfit={outfit} shadow={floorShadow} />}
          {gameplay && showHealthBar && <HeroSeeThrough rootRef={meshGroup} buildKey={`${appearance}:${outfit}`} />}
        </group>
      </group>
      <PlayerHealEffect token={healFlashToken} />
      {showHealthBar && <MiniHealthBar current={hp} max={maxHp} hero={gameplay} width={gameplay ? 0.62 : 0.38} height={gameplay ? 0.082 : 0.052} y={gameplay ? 0.8 : 0.75} />}
    </>
  )
}

export function resetPlayerPoseGlobals() {
  bagSwingState.active = false
  bagSwingState.progress = 0
  clearPlayerArmAction(playerArmActionState)
}

export default function Player() {
  const rb        = useRef()
  const gameplayClockRef = useRef(null)
  const meshGroup = useRef()
  const launchLiftRef = useRef(null) // Sltera에 치여 날아갈 때 비주얼 높이(바깥 그룹만)
  const movingRef = useRef(false)
  const [comparisonModel, setComparisonModel] = useState(null)
  // 게스트는 이번 접속 메모리의 선택을 쓴다. 로그인했지만 아직 계정 진행도가 오기 전이면 기본값.
  const savedAppearance = loadSavedPlayerAppearance()
  // 이번 판에 입은 옷(store.runOutfitId). resetGame이 "저장된 옷이 보유 목록에 있으면 그 옷, 아니면
  // default"로 한 번 정한다 — 능력과 외형이 같은 값을 써야 "보이는 옷 ≠ 능력"이 생기지 않는다.
  // 세 외형 전부가 의상을 입는다 — 팔레트 정본은 lib/rosariOutfits.js 하나이고,
  // v9는 playerV9Outfits.js, 단순(PlayerMesh)는 playerMeshOutfits.js가 거기서 리맵한다.
  const savedOutfit = resolvePlayerOutfitId(useGameStore((s) => s.runOutfitId))
  const invTimer  = useRef(0)
  const lastVisibleHitFlashToken = useRef(0)
  const hitFlashVisibleFrames = useRef(0)
  const knockbackRemainingMs = useRef(0)
  const knockbackVel = useRef(null) // 외부 주입 넉백 속도({x,z}); null이면 facing 기준 피격 넉백
  const stepState = useRef({ distance: PLAYER_STEP_STRIDE })
  const speed           = useGameStore((s) => s.player.speed)
  const phase           = useGameStore((s) => s.phase)
  const deathCause = useGameStore((s) => s.deathCause)
  const hp              = useGameStore((s) => s.player.hp)
  const maxHp           = useGameStore((s) => s.player.maxHp)
  const hitFlashToken   = useGameStore((s) => s.player.hitFlashToken)
  const healFlashToken  = useGameStore((s) => s.player.healFlashToken)
  const lastKnockbackHitToken = useRef(hitFlashToken)
  const endInvulnerable = useGameStore((s) => s.endInvulnerable)
  const damagePlayer    = useGameStore((s) => s.damagePlayer)
  const currentStageId  = useGameStore((s) => s.currentStageId)
  const kissStage = useSyncExternalStore(subscribeMatildaKissStage, getMatildaKissStage)
  const visualPose = getPlayerVisualPoseTransform({ phase, deathCause, kissStage })
  // 발밑 둥근 얼룩 대신 고정된 해의 방향 그림자(StagePlanarShadows.jsx). 쓰러지면 누운 모양 그대로 따라간다.
  useEffect(() => registerPlanarShadowCaster(meshGroup, { width: 1, height: 0.9, footY: -0.32 }), [])
  if (gameplayClockRef.current === null) gameplayClockRef.current = createGameplayFixedStepClock()

  // The arm/bag pose globals are shared with every other player model (title, Studio
  // preview, Mini Rosari).  Leaving a run mid-swing or mid-arm-action must not leave
  // them frozen or scheduled on a different Canvas clock.
  useEffect(() => () => resetPlayerPoseGlobals(), [])

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    const onKeyDown = (event) => {
      if (event.code !== 'F8' || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      setComparisonModel((current) => nextPlayerAppearance(current ?? savedAppearance))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [savedAppearance])

  // 마틸다 접촉 즉사는 이 커밋에서 프레임 루프를 멈춘다(GameCanvas frameloop 'never') — 아래 useFrame의 되살림이 돌지 않으므로
  // 무적 점멸의 꺼진 프레임에서 잡혀도 멈춘 화면에 로자리가 보이게 여기서 켠다.
  useLayoutEffect(() => {
    if (phase !== 'playing' && meshGroup.current) meshGroup.current.visible = true
  }, [phase])

  // 적 투사체가 플레이어를 감지할 수 있도록 RigidBody ref에 핸들러 등록
  useEffect(() => {
    if (!rb.current) return
    rb.current._playerHit = (dmg) => damagePlayer(dmg)
    // 피해 없는 외부 넉백 주입(도지 몸통 등) — 방향 벡터를 그대로 밀림 속도로 쓴다.
    rb.current._applyKnockback = (vx, vz, ms = PLAYER_HIT_KNOCKBACK_MS) => {
      knockbackVel.current = { x: vx, z: vz }
      knockbackRemainingMs.current = ms
    }
    slteraPlayerLaunch.body = rb.current // Sltera 차체 밀어내기·날리기(lib/slteraEvent.js)
  })
  useEffect(() => () => {
    slteraPlayerLaunch.body = null
    resetSlteraPlayerLaunch(slteraPlayerLaunch)
  }, [])

  useFrame((_, delta) => {
    if (!rb.current) return
    if (phase !== 'playing') {
      movingRef.current = false
      rb.current.setLinvel({ x: 0, y: 0, z: 0 }, true)
      // The invulnerability blink only runs while playing; never leave the body
      // hidden on a blink-off frame through level-up, pause, gameover or clear.
      if (meshGroup.current) meshGroup.current.visible = true
      // Stage 6 스토리 컷(구출 장면) 동안의 로자리 자세: 움찔·물러섬·돌아봄·고개 갸웃(모델 그룹만, 컷이 끝나면 원래대로).
      applyStage6StoryRosariPose(meshGroup.current)
      return
    }
    runGameplayFixedSteps(gameplayClockRef.current, delta, (dt) => {

    if (hitFlashToken !== lastKnockbackHitToken.current) {
      lastKnockbackHitToken.current = hitFlashToken
      // 이 피격이 끌림(E63 마이크줄)을 걸었으면 끌림이 이 피격의 넉백이다. 일반 넉백(0.16초)을 걸면 끌림 0.25초를
      // 먹어 1.4u가 0.5u로 줄었다. 끌림은 피해가 들어간 명중에만 걸리고 뒤이은 무적(INV_DURATION) 동안 일반 피격은 없으니 지금 끌림은 이 피격의 것이다.
      // 예외: 무적을 뚫는 피해(B01 삼각자·S4 압력솥)가 끌림 0.25초 안에 들어오면 그 넉백도 생략된다. S1-5에선 E63(S2)과 겹치지 않는다.
      // Sltera에 치여 날아가는 중이면 그 비행(_applyKnockback)이 이 피격의 넉백이다 — 짧은 일반 넉백으로 덮지 않는다.
      // 넉백 없는 피격 번쩍임(S7 붕어빵 백열난타 — useGameStore.applyUnmitigatedPlayerDamage flash)은 밀지 않는다(넉백 시간 0).
      const noKnockback = useGameStore.getState().player.noKnockbackHitToken === hitFlashToken
      if (!(playerImpulse.ms > 0) && !slteraPlayerLaunch.active) {
        knockbackRemainingMs.current = noKnockback ? 0 : PLAYER_HIT_KNOCKBACK_MS
        // 피격 넉백은 facing 기준. 예외: 곰돌이 잠옷이 마틸다 즉사를 막은 피격은 마틸다 반대쪽으로 밀린다(Terry 2026-11-29).
        const shove = useGameStore.getState().pajamaShove
        knockbackVel.current = shove && shove.hitFlashToken === hitFlashToken
          ? resolvePajamaKnockback(playerPos.x, playerPos.z, shove.matildaX, shove.matildaZ, PLAYER_HIT_KNOCKBACK_SPEED)
          : null
      }
    }

    const { up, down, left, right } = moveKeys
    const beingKnockedBack = knockbackRemainingMs.current > 0
    // STUDIO_OUTER_MOTION_ONLY — Sltera 비행 높이는 PlayerVisual을 감싼 바깥 그룹에만 준다(모델 파츠·물리 몸체 높이 불변).
    const launchLift = stepSlteraPlayerLaunch(slteraPlayerLaunch, dt)
    if (launchLiftRef.current) launchLiftRef.current.position.y = launchLift

    if (beingKnockedBack) {
      const knockback = knockbackVel.current ?? resolvePlayerHitKnockback(playerFacing)
      _v.x = knockback.x
      _v.z = knockback.z
      movingRef.current = false
      knockbackRemainingMs.current = Math.max(0, knockbackRemainingMs.current - dt * 1000)
    } else if (joystickDir.active) {
      _v.x = joystickDir.x
      _v.z = joystickDir.z
    } else {
      _v.x = (right ? 1 : 0) - (left ? 1 : 0)
      _v.z = (down  ? 1 : 0) - (up   ? 1 : 0)
    }

    const len = Math.hypot(_v.x, _v.z)
    if (!beingKnockedBack) movingRef.current = len > 0
    if (len > 0 && !beingKnockedBack) {
      const nx = _v.x / len
      const nz = _v.z / len
      const targetY = Math.atan2(nx, nz)

      if (meshGroup.current) {
        const turnRatio = Math.min(1, dt * TURN_SPEED)
        meshGroup.current.rotation.y += shortestAngleDiff(targetY, meshGroup.current.rotation.y) * turnRatio
      }

      // 투사체 좀비의 물웅덩이·물감·줄넘기 감속(lib/projectileZombieShotPool.js). 없으면 1.
      const slowMul = consumePlayerSlow(playerSlow, dt * 1000)
      // 스8 상점 이동 속도 버프(꿀호떡·파란 물약): 이속 카드 1.8 상한이 걸린 player.speed 뒤에 곱한다(버프 없으면 1).
      const moveSpeed = getBuffedMoveSpeed(speed)
      _v.x = nx * moveSpeed * slowMul
      _v.z = nz * moveSpeed * slowMul
    } else {
      consumePlayerSlow(playerSlow, dt * 1000)
    }

    // E63 마이크줄 끌림(0.25초). 외부 넉백(도지 몸통) 중에는 넉백이 우선이라 시간만 흘려보낸다.
    if (consumePlayerImpulse(playerImpulse, dt * 1000, _impulse) && !beingKnockedBack) {
      _v.x += _impulse.x
      _v.z += _impulse.z
    }

    rb.current.setLinvel({ x: _v.x, y: 0, z: _v.z }, true)

    // 발소리. movingRef는 넉백 중 false로 강제되므로 밀려나는 동안에는 울리지 않는다.
    // 같은 샘플이 정확히 반복되면 기계음으로 들려서 rate를 ±8% 흔든다(좌/우 발 느낌).
    if (advancePlayerStep(stepState.current, movingRef.current, speed, dt)) {
      emitSfx({ id: 'playerStep', volume: PLAYER_STEP_VOLUME, rate: 0.92 + Math.random() * 0.16 })
    }

    // 화면 밖으로 못 나가게 스테이지 맵 경계에서 안쪽 inset만큼 축별로 클램프.
    const stageId = useGameStore.getState().currentStageId
    const t = rb.current.translation()
    // 테스트 페이지 순간이동(샌드박스 판에서만 요청이 있다): 경계 안으로 당긴 자리로 한 번 옮긴다.
    const qaTeleport = takeClampedQaTeleport(stageId)
    if (qaTeleport) { t.x = qaTeleport.x; t.z = qaTeleport.z }
    const { x: cx, z: cz } = clampPlayerPosition(stageId, t)
    if (qaTeleport || cx !== t.x || cz !== t.z) {
      rb.current.setTranslation({ x: cx, y: t.y, z: cz }, true)
    }

    // 전역 위치 동기화
    playerPos.set(cx, t.y, cz)

    // 무적 타이머 (setTimeout 대신 useFrame에서 처리)
    const inv = useGameStore.getState().player.invulnerable
    if (inv) {
      invTimer.current += dt * 1000
      if (invTimer.current >= INV_DURATION) {
        invTimer.current = 0
        endInvulnerable()
      }
    } else {
      invTimer.current = 0
    }

    // 무적 점멸 (80ms 간격)
    if (meshGroup.current) {
      if (hitFlashToken !== lastVisibleHitFlashToken.current) {
        lastVisibleHitFlashToken.current = hitFlashToken
        hitFlashVisibleFrames.current = 1
      }
      meshGroup.current.visible = hitFlashVisibleFrames.current > 0 || !inv || Math.floor(performance.now() / 80) % 2 === 0
      if (hitFlashVisibleFrames.current > 0) hitFlashVisibleFrames.current -= 1
    }

    // 이동 방향으로 메시 회전 (최단경로 보간 — ±π 경계 처리)
    if (meshGroup.current) {
      playerFacing.set(Math.sin(meshGroup.current.rotation.y), 0, Math.cos(meshGroup.current.rotation.y))
    }
    })
  })

  return (
    <RigidBody
      ref={rb}
      type="dynamic"
      lockRotations
      linearDamping={10}
      position={(() => {
        const [x, y, z] = getPlayerStartPosition(currentStageId)
        return [x, y + 0.32, z]
      })()}
      colliders={false}
    >
      <CuboidCollider args={[0.136, 0.32, 0.136]} />
      <group ref={launchLiftRef}>
        <PlayerVisual meshGroup={meshGroup} movingRef={movingRef} hp={hp} maxHp={maxHp} hitFlashToken={hitFlashToken} healFlashToken={healFlashToken} visualPose={visualPose} comparisonModel={comparisonModel ?? savedAppearance} outfit={savedOutfit} gameplay floorShadow={false} />
      </group>
      {import.meta.env.DEV && comparisonModel && (
        <Html position={[0, 1.12, 0]} center style={{ pointerEvents: 'none', whiteSpace: 'nowrap', fontSize: 12, color: '#fff', background: '#111c', padding: '3px 6px', borderRadius: 4 }}>
          F8 · {PLAYER_APPEARANCE_LABELS[resolvePlayerAppearance(comparisonModel)]}
        </Html>
      )}
    </RigidBody>
  )
}
