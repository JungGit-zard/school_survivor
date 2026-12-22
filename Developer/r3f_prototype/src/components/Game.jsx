import { useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useGameStore } from '../store/useGameStore.js'
import { getStageBounds, getStageConfig } from '../lib/stageConfig.js'
import { playerPos, screenBounds } from '../lib/refs.js'
import { publishPlayerScreen } from '../lib/playerScreen.js'
import Player from './Player.jsx'
import Floor from './Floor.jsx'
import { clearExpansionAttacks, stepExpansionHazardSnapshots } from '../lib/expansionAttackRuntime.js'
import { getExpansionStageHazards } from '../lib/expansionContent.js'
import { STAGE6_SFX, advanceAssemblySpeech, createAssemblySpeechState, emitAssemblySpeechRing, publishAssemblySpeechCue } from '../lib/stage6AssemblySpeech.js'
import Enemies from './Enemies.jsx'
import { useStage6StoryActive } from './expansion/useStage6StoryActive.js'
import SlteraEvent from './SlteraEvent.jsx'
import VillageBus from './VillageBus.jsx'
import VillageBungeoppangStall, { hasBungeoppangStall } from './VillageBungeoppangStall.jsx'
import MarketBreakableStalls, { hasMarketBreakableStalls } from './MarketBreakableStalls.jsx'
import ClassicCartStall, { hasClassicCartStall } from './ClassicCartStall.jsx'
import MarketPopCannon from './MarketPopCannon.jsx'
import { isPopCannonStage } from '../lib/marketPopCannon.js'
import { isVillageBusStage } from '../lib/villageBus.js'
import { isSlteraStage } from '../lib/slteraEvent.js'
import LunchItems from './LunchItems.jsx'
import ButtonPickups from './ButtonPickups.jsx'
import PajamaGuardEffect from './PajamaGuardEffect.jsx'
import VFXLayer from './VFXLayer.jsx'
import BurstVfxLayer from './BurstVfxLayer.jsx'
import EscapePortal, { EscapePortalSceneLight } from './EscapePortal.jsx'
import BossPropShaderPrewarm from './bossProps/BossPropShaderPrewarm.jsx'
import StoryCutScenes from './storyCutScenes.jsx'
import StudentDialogueTrigger from './StudentDialogueTrigger.jsx'
import QuestWorldLayer from './QuestWorldLayer.jsx'
import { emitSfx } from '../lib/sfxEvents.js'
import { getStage4CauldronFeedback } from '../lib/stage4CauldronFeedback.js'
import { getStage5CallLaneFeedback, getStage5CallLaneVisual } from '../lib/stage5CallLane.js'
import { createCriticalScreenShakeFrame, sampleCriticalScreenShake } from '../lib/criticalScreenShake.js'
import { PUBLISH_INTERVAL_MS, advanceRuntimeTime, getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { clampGameplayFrameDelta, createGameplayFixedStepClock, runGameplayFixedSteps } from '../lib/gameplayFrameTime.js'
import { PLAYER_MESH_WORLD_HALF_WIDTH, PLAYER_MESH_WORLD_HEIGHT } from '../lib/characterVisualScale.js'
import { EXPANSION_STAGE_VISUALS } from '../lib/expansionVisuals.js'
import { stage6StoryCamera, stage6StoryState } from '../lib/stage6StoryScene.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_EDGE_INSET_FRACTION, GAME_CAMERA_HEIGHT, getGameplayCameraView, getViewZoomFactor, stepViewZoomProgress } from '../lib/gameCameraFraming.js'
import { useViewZoom } from '../lib/viewZoom.js'
import {
  PRESSURE_CAULDRON_DAMAGE_RATIO,
  PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS,
  getPressureCauldronExplosionTimes,
  isInsidePressureCauldronBlastRadius,
} from '../lib/stage4PressureCauldronHazard.js'
import { PencilThrow, SchoolBagSwing, BoxCutterWeapon, TumblerOrbit, BellShockwave, ScienceFlaskSplash, OnigiiriWeapon, MiniRosariWeapon, StunGunWeapon, GuidedMissile, StarlinkWeapon, CompassBladeWeapon, UmbrellaGuardWeapon, EraserBombWeapon, ChibikoWeapon, HanakoWeapon, InuconWeapon, SharkMissileWeapon, StudentLanternWeapon, BikittyCutterWeapon, LineDrawWeapon, PaperPlaneWeapon } from './Weapons/index.js'

const _camTarget = new THREE.Vector3()
const _cameraPlayerVisualLeft = new THREE.Vector3()
const _cameraPlayerVisualRight = new THREE.Vector3()
const _cameraRight = new THREE.Vector3()
const _cameraUp = new THREE.Vector3()
const _cameraShakeOffset = new THREE.Vector3()
const _criticalScreenShakeFrame = createCriticalScreenShakeFrame()

// 카메라 경계 클램프 설정.
// 카메라가 focus 기준 (0, +17, +17) 오프셋 → 45° 내려다봄.
// 맵 경계(halfX/halfZ)는 스테이지별로 다르므로 clampFocus에 half를 인자로 넘긴다.
export default function Game() {
  const stage6StoryActive = useStage6StoryActive()
  const { camera } = useThree()
  const previousCameraShakeOffsetRef = useRef(null)
  const gameplayClockRef = useRef(null)
  // 「시점」 확대 진행도(0 평소 ~ 1 확대)와, 확대를 뺀 이번 스테이지의 평소 줌.
  const viewZoomProgressRef = useRef(useViewZoom.getState().zoomedIn ? 1 : 0)
  const plainZoomRef = useRef(null)
  if (previousCameraShakeOffsetRef.current === null) previousCameraShakeOffsetRef.current = new THREE.Vector3()
  if (gameplayClockRef.current === null) gameplayClockRef.current = createGameplayFixedStepClock()
  const phase      = useGameStore((s) => s.phase)
  const currentStageId = useGameStore((s) => s.currentStageId)
  const stageAmbient = EXPANSION_STAGE_VISUALS[currentStageId]?.ambient
  const escapePortalActive = useGameStore((s) => s.escapePortalActive)
  const activateEscapePortal = useGameStore((s) => s.activateEscapePortal)
  const spawnMatilda = useGameStore((s) => s.spawnMatilda)
  const matildaSpawned = useGameStore((s) => s.matildaSpawned)
  const checkSurvivalMilestone = useGameStore((s) => s.checkSurvivalMilestone)
  const publishRuntimeElapsedMs = useGameStore((s) => s.publishRuntimeElapsedMs)
  const gameKey = useGameStore((s) => s.gameKey)
  const cauldronAudioRef = useRef({ gameKey, stageId: currentStageId, warningCycle: -1, burstCycle: -1 })
  // Keep consumed cycles through pause/resume, but not across run/stage changes.
  const cauldronAudio = cauldronAudioRef.current
  if (cauldronAudio.gameKey !== gameKey || cauldronAudio.stageId !== currentStageId) {
    cauldronAudio.gameKey = gameKey
    cauldronAudio.stageId = currentStageId
    cauldronAudio.warningCycle = cauldronAudio.burstCycle = -1
  }
  // Stage 5 전교 호출 방송 SFX(차임/시작)를 회차당 1회만 낸다. 일시정지·재개 사이에는 유지, 런/스테이지가 바뀌면 초기화.
  const callLaneAudioRef = useRef({ gameKey, stageId: currentStageId, chimeCycle: -1, startCycle: -1 })
  const callLaneAudio = callLaneAudioRef.current
  if (callLaneAudio.gameKey !== gameKey || callLaneAudio.stageId !== currentStageId) {
    callLaneAudio.gameKey = gameKey
    callLaneAudio.stageId = currentStageId
    callLaneAudio.chimeCycle = callLaneAudio.startCycle = -1
  }
  const callLaneVisualRef = useRef({ chiming: false, calling: false, cycle: -1 })
  // Stage 6 '훈화 말씀' 해저드 스케줄 상태. 일시정지·재개 사이에는 유지, 런/스테이지가 바뀌면 새로 만든다.
  const hazardRef = useRef({ gameKey, stageId: currentStageId, states: new Map() })
  const hazardStepArgsRef = useRef({ deltaMs: 0, playing: true, playerX: 0, playerZ: 0, gameKey: 0 })
  useEffect(() => { clearExpansionAttacks(); return clearExpansionAttacks }, [gameKey,currentStageId])
  useEffect(() => { if(phase==='gameover'||phase==='cleared')clearExpansionAttacks() }, [phase])

  // DEV E2E 전용: resetGame이 상태를 초기화한 뒤(매 런 시작 = gameKey 증가) URL 쿼리로
  // 지정한 무기 무장·쿨다운·hp를 덮어쓴다. e2e 우회가 아니면 완전 no-op(프로덕션은 데드 브랜치).

  useEffect(() => {
    if (phase !== 'playing') return undefined
    const intervalId = window.setInterval(publishRuntimeElapsedMs, PUBLISH_INTERVAL_MS)
    return () => window.clearInterval(intervalId)
  }, [gameKey, phase, publishRuntimeElapsedMs])

  // 마을버스 판은 camera.zoom을 그대로 읽어 화면·스폰 자리를 정한다. 확대한 채 시작해도 평소 줌으로 되돌려 놓는다(판이 끝나면 다시 다가간다).
  const undoViewZoom = () => {
    if (viewZoomProgressRef.current === 0) return
    viewZoomProgressRef.current = 0
    if (plainZoomRef.current === null) return
    camera.zoom = plainZoomRef.current
    camera.updateProjectionMatrix()
  }
  // 버스 장면의 프레임은 이 컴포넌트보다 먼저 돈다(우선순위 −1) — 첫 프레임부터 맞도록 판이 켜지는 커밋에서 되돌린다.
  const busRound = useGameStore((s) => s.busRampage != null)
  useLayoutEffect(() => { if (busRound) undoViewZoom() }) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, delta) => {
    // The previous transient offset must not participate in follow lerp. Remove
    // it before computing the next base pose, then store only this frame's offset.
    const previousCameraShakeOffset = previousCameraShakeOffsetRef.current
    camera.position.sub(previousCameraShakeOffset)
    previousCameraShakeOffset.set(0, 0, 0)

    const cameraDt = clampGameplayFrameDelta(delta)
    if (useGameStore.getState().phase === 'playing') {
      runGameplayFixedSteps(gameplayClockRef.current, delta, (fixedDelta) => {
        const previousElapsedMs = getRuntimeElapsedMs()
        const elapsedMs = advanceRuntimeTime(fixedDelta * 1000)
        checkSurvivalMilestone(elapsedMs)
        // getState()로 최신 값 읽기 — React 클로저 stale 방지
        const gs = useGameStore.getState()
        // 스8 상점 재생 버프(어묵 국물·보라 물약). 버프가 없으면 바로 돌아간다.
        gs.tickPlayerBuffs?.(fixedDelta * 1000)
        const feedbackId = getStage4CauldronFeedback(previousElapsedMs, elapsedMs, gs.currentStageId, gs.phase)
        if (feedbackId) {
          const audio = cauldronAudioRef.current
          if (audio.gameKey !== gs.gameKey || audio.stageId !== gs.currentStageId) {
            audio.gameKey = gs.gameKey
            audio.stageId = gs.currentStageId
            audio.warningCycle = audio.burstCycle = -1
          }
          const cycle = Math.floor(elapsedMs / PRESSURE_CAULDRON_EXPLOSION_INTERVAL_MS)
          const edge = feedbackId === 'flaskHit' ? 'burstCycle' : 'warningCycle'
          if (cycle > audio[edge]) {
            audio[edge] = cycle
            // Audio is optional: a synchronous bus listener must never interrupt
            // hazard damage, portal activation or progression. Do not retry it.
            try { emitSfx({ id: feedbackId }) } catch { /* gameplay continues */ }
          }
        }
        // Stage 5 전교 호출: 스폰과 같은 실시간 경계를 본다.
        if (gs.currentStageId === 'stage5') {
          const callFeedbackId = getStage5CallLaneFeedback(previousElapsedMs, elapsedMs, gs.currentStageId, gs.phase)
          if (callFeedbackId) {
            const audio = callLaneAudioRef.current
            if (audio.gameKey !== gs.gameKey || audio.stageId !== gs.currentStageId) {
              audio.gameKey = gs.gameKey
              audio.stageId = gs.currentStageId
              audio.chimeCycle = audio.startCycle = -1
            }
            const cycle = getStage5CallLaneVisual(elapsedMs, gs.currentStageId, gs.phase, callLaneVisualRef.current).cycle
            const edge = callFeedbackId === 'stage5CallStart' ? 'startCycle' : 'chimeCycle'
            if (cycle > audio[edge]) {
              audio[edge] = cycle
              // 오디오는 선택 사항이다 — 실패해도 스폰·판정·진행은 계속된다. 재시도하지 않는다.
              try { emitSfx({ id: callFeedbackId }) } catch { /* gameplay continues */ }
            }
          }
        }
        // Stage 6 조회대 스피커 '훈화 말씀': 스케줄(런타임 시계) → 고리 스냅샷 발신 → 진행·피해(무적 존중).
        // 해저드가 없는 스테이지는 빈 배열이라 아무것도 하지 않는다.
        const stageHazards = getExpansionStageHazards(gs.currentStageId)
        if (stageHazards.length > 0) {
          const hz = hazardRef.current
          if (hz.gameKey !== gs.gameKey || hz.stageId !== gs.currentStageId) {
            hz.gameKey = gs.gameKey
            hz.stageId = gs.currentStageId
            hz.states = new Map()
          }
          const bounds = getStageBounds(gs.currentStageId)
          for (const hazard of stageHazards) {
            let speech = hz.states.get(hazard.id)
            if (!speech) { speech = createAssemblySpeechState(gs.gameKey); hz.states.set(hazard.id, speech) }
            advanceAssemblySpeech(speech, hazard, previousElapsedMs / 1000, elapsedMs / 1000,
              (entry) => Boolean(emitAssemblySpeechRing(speech, hazard, entry, {
                gameKey: gs.gameKey, playerX: playerPos.x, playerZ: playerPos.z, stageId: gs.currentStageId, halfX: bounds.halfX, halfZ: bounds.halfZ,
              })),
              (cue) => {
                publishAssemblySpeechCue(gs.gameKey, cue.kind, cue.cycle)
                const cueSfx = cue.kind === 'tutorial' ? STAGE6_SFX.schoolChime : STAGE6_SFX.micFeedback
                try { emitSfx({ id: cueSfx }) } catch { /* 오디오는 선택 사항 */ }
              })
          }
          const stepArgs = hazardStepArgsRef.current
          stepArgs.deltaMs = fixedDelta * 1000
          stepArgs.playing = gs.phase === 'playing'
          stepArgs.playerX = playerPos.x
          stepArgs.playerZ = playerPos.z
          stepArgs.gameKey = gs.gameKey
          const hazardStep = stepExpansionHazardSnapshots(stepArgs)
          if (hazardStep.activeStarts > 0) {
            try { emitSfx({ id: STAGE6_SFX.speechRingPulse }) } catch { /* 오디오는 선택 사항 */ }
          }
          if (hazardStep.damage > 0) {
            const live = useGameStore.getState()
            if (live.phase === 'playing') live.damagePlayer(hazardStep.damage, { source: 'stage6AssemblySpeech' })
          }
        }
        const cauldronExplosions = getPressureCauldronExplosionTimes(
          previousElapsedMs,
          elapsedMs,
          gs.currentStageId,
          gs.phase,
        )
        cauldronExplosions.forEach(() => {
          const live = useGameStore.getState()
          if (live.phase !== 'playing' || !isInsidePressureCauldronBlastRadius(playerPos.x, playerPos.z)) return
          live.damagePlayer(live.player.maxHp * PRESSURE_CAULDRON_DAMAGE_RATIO, {
            ignoreInvulnerability: true,
            source: 'stage4PressureCauldron',
          })
        })
        const stageConfig = getStageConfig(currentStageId)
        // 스테이지 설정 시간에 자동 클리어 대신 탈출구 등장
        if (!gs.escapePortalActive && elapsedMs >= stageConfig.escapePortalSec * 1000) {
          activateEscapePortal()
          emitSfx({ id: 'portalAppear' })
          // Stage 6: 정문 철문 미닫이 소리(soundmini가 등록하기 전까지 무음). 문 열림 비주얼은 threemini.
          if (gs.currentStageId === 'stage6') { try { emitSfx({ id: STAGE6_SFX.gateOpen }) } catch { /* 오디오는 선택 사항 */ } }
        }
        // 스테이지 설정 시간에 마틸다 스폰
        if (!gs.matildaSpawned && elapsedMs >= stageConfig.matildaWarningSec * 1000) {
          spawnMatilda()
        }
      })
    }

    // 마을버스 판(store.busRampage가 있는 동안 — 판 중·결과 화면 뒤): 카메라·screenBounds는 BusRampageScene이 쓴다. 본편 추적은 건너뛴다.
    if (useGameStore.getState().busRampage != null) { undoViewZoom(); return }

    // smooth camera follow + 경계 클램프.
    // 플레이어를 따라가되, 카메라 시야가 맵(±48)을 넘으면 focus를 맵 안으로 고정한다.
    // → 가장자리에서 스크롤이 멈추고 캐릭터는 화면 끝(벽)까지만, 빈/잘린 바닥이 안 보인다.
    const { halfX, halfZ } = getStageBounds(currentStageId)
    const viewArgs = {
      stageId: currentStageId, fov: camera.fov, aspect: camera.aspect, halfX, halfZ,
      playerX: playerPos.x, playerY: playerPos.y + PLAYER_MESH_WORLD_HEIGHT, playerZ: playerPos.z,
      playerHalfWidth: PLAYER_MESH_WORLD_HALF_WIDTH,
      // Expansion furniture sits outside the collision-safe arena. Clamping the
      // view to the floor hides it even at legal movement edges; follow there.
      followPlayerX: ['stage6', 'stage7', 'stage8', 'stage9', 'stage10'].includes(currentStageId),
    }
    // 게임플레이(스폰·무기·컬링)가 쓰는 화면 사각형은 「시점」 버튼과 무관하게 언제나 평소 시야다.
    const plainView = getGameplayCameraView(viewArgs)
    screenBounds.minX = plainView.plainFx - plainView.reachSide
    screenBounds.maxX = plainView.plainFx + plainView.reachSide
    screenBounds.minZ = plainView.plainFz - plainView.reachUp
    screenBounds.maxZ = plainView.plainFz + plainView.reachDown
    plainZoomRef.current = plainView.zoom
    // 아래는 그리는 카메라만: 「시점」을 켜면 1.3배까지 부드럽게 다가간다.
    const previousProgress = viewZoomProgressRef.current
    const viewProgress = stepViewZoomProgress(previousProgress, useViewZoom.getState().zoomedIn, cameraDt)
    const viewZoomMoving = viewProgress !== previousProgress
    viewZoomProgressRef.current = viewProgress
    const { zoom: cameraZoom, fx, fz, reachSide } = viewProgress === 0
      ? plainView
      : getGameplayCameraView({ ...viewArgs, viewFactor: getViewZoomFactor(viewProgress) })
    if (viewZoomMoving || Math.abs((camera.zoom ?? 1) - cameraZoom) > 1e-3) {
      camera.zoom = cameraZoom
      camera.updateProjectionMatrix()
    }
    if (viewZoomMoving) {
      // 맵 가장자리에서는 시야 크기에 따라 초점도 달라진다. 그 몫은 추적 지연 없이 줌과 함께 옮겨 로자리가 화면 밖으로 밀리지 않게 한다.
      const before = getGameplayCameraView({ ...viewArgs, viewFactor: getViewZoomFactor(previousProgress) })
      camera.position.x += fx - before.fx
      camera.position.z += fz - before.fz
    }
    // Stage 6 스토리 컷(구출 장면)의 카메라 팬: 같은 높이·각도·줌으로 옆으로 미끄러지기만 한다(screenBounds는 그대로).
    // 컷이 끝나면 오프셋은 0 — 다음 프레임부터 일반 추적과 완전히 같다.
    const storyPan = stage6StoryState.active
    const camFx = storyPan ? fx + stage6StoryCamera.x : fx
    const camFz = storyPan ? fz + stage6StoryCamera.z : fz
    _camTarget.set(camFx, GAME_CAMERA_HEIGHT, camFz + GAME_CAMERA_BACK)
    const followAlpha = 1 - Math.pow(0.92, cameraDt * 60)
    // 팬은 장면이 이미 부드럽게(ease) 계산한 목표라 그대로 따라간다(추적 지연이 팬을 늦추지 않게). 그 밖은 평소 추적.
    if (storyPan) camera.position.copy(_camTarget)
    else camera.position.lerp(_camTarget, followAlpha)
    camera.lookAt(camFx, 0, camFz)
    camera.updateMatrixWorld()
    // The calculated target is safe, but a lerped pose can still use a prior
    // viewing angle for this frame. Project the real PlayerVisual outer edges
    // and correct only if the actual frame crosses the screen-safe area.
    _cameraPlayerVisualLeft.set(playerPos.x - PLAYER_MESH_WORLD_HALF_WIDTH, playerPos.y + PLAYER_MESH_WORLD_HEIGHT, playerPos.z).project(camera)
    _cameraPlayerVisualRight.set(playerPos.x + PLAYER_MESH_WORLD_HALF_WIDTH, playerPos.y + PLAYER_MESH_WORLD_HEIGHT, playerPos.z).project(camera)
    if (!storyPan && Math.max(Math.abs(_cameraPlayerVisualLeft.x), Math.abs(_cameraPlayerVisualRight.x)) > 1 - GAME_CAMERA_EDGE_INSET_FRACTION * 2) {
      camera.position.copy(_camTarget)
      camera.lookAt(fx, 0, fz)
      camera.updateMatrixWorld()
    }

    publishPlayerScreen(camera)

    // Keep the normal follow/lookAt pose as the source of truth, then add one
    // transient screen-local offset. The next frame recomputes the base pose, so
    // shake can never drift into the camera's persistent follow position.
    const shake = sampleCriticalScreenShake(_criticalScreenShakeFrame)
    if (shake.active && (shake.horizontal !== 0 || shake.vertical !== 0)) {
      _cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion)
      _cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion)
      const impactRight = shake.impactX * _cameraRight.x + shake.impactZ * _cameraRight.z
      const impactUp = shake.impactX * _cameraUp.x + shake.impactZ * _cameraUp.z
      const screenWidth = reachSide * 2
      _cameraShakeOffset.copy(_cameraRight).multiplyScalar(shake.horizontal * screenWidth * impactRight)
      _cameraShakeOffset.addScaledVector(_cameraUp, shake.vertical * screenWidth * impactUp)
      camera.position.add(_cameraShakeOffset)
      previousCameraShakeOffset.copy(_cameraShakeOffset)
    }
  })

  return (
    <>
      {/* ── Lighting ── */}
      {/* 야외 스테이지(Stage 6 운동장)는 스테이지 비주얼의 ambient로 밝은 햇빛 톤을 쓴다. 광원 개수는 그대로다. */}
      <ambientLight intensity={stageAmbient?.intensity ?? 0.38} color={stageAmbient?.color ?? 0x6d6780} />
      <directionalLight
        position={[-10, 22, 12]}
        intensity={stageAmbient?.keyIntensity ?? 3.2}
        color={stageAmbient?.keyColor ?? 0xffffff}
      />
      <directionalLight position={[10, 12, -10]} intensity={0.85} color={stageAmbient?.rimColor ?? 0xffe2b0} />
      {/* 스테이지 색 구역은 런타임 광원이 아니라 바닥 lightMap으로 굽는다
          (ClassroomFloor → stageFloorLightBake.js). 실시간 SpotLight 3개는
          픽셀마다 감쇠·콘 연산과 툰 gradientMap 종속 페치를 추가해 모바일에서
          풀스크린 필레이트를 잡아먹었다. 여기에 광원을 다시 추가하지 마라. */}

      {/* ── World ── */}
      <Floor stageId={currentStageId} />
      <LunchItems />
      <ButtonPickups />

      {/* ── Player + weapons ── */}
      <Player />
      <PencilThrow />
      <SchoolBagSwing />
      <BoxCutterWeapon />
      <BikittyCutterWeapon />
      <LineDrawWeapon />
      <TumblerOrbit />
      <BellShockwave />
      <ScienceFlaskSplash />
      <OnigiiriWeapon />
      <MiniRosariWeapon />
      <StunGunWeapon />
      <GuidedMissile />
      <StarlinkWeapon />
      <CompassBladeWeapon />
      <UmbrellaGuardWeapon />
      <EraserBombWeapon />
      <ChibikoWeapon />
      <HanakoWeapon />
      <InuconWeapon />
      <PajamaGuardEffect />
      <SharkMissileWeapon />
      <StudentLanternWeapon />
      <PaperPlaneWeapon />

      {/* ── Shared VFX Layer (적 위에 그릴 효과는 이쪽으로) ── */}
      <VFXLayer />
      {/* ── Terry 2026-11-15 picked VFX: pooled instanced bursts (hits, kill puff, pickup, heal, level-up, explosions) ── */}
      <BurstVfxLayer />

      {/* ── Enemies (AI + physics). Persistent GPU visual pools live beside
          Physics in GameCanvas and are reset in-place by gameKey. ── */}
      <group visible={!stage6StoryActive}>
        <Enemies />
      </group>

      {/* ── Sltera 돌진 이벤트(S1~S5 매 판, lib/slteraEvent.js 스케줄) ── */}
      {isSlteraStage(currentStageId) && <SlteraEvent key={`${gameKey}:${currentStageId}`} stageId={currentStageId} gameKey={gameKey} />}

      {/* ── Stage 7 노란 학원 버스(도로 A·B 30초 번갈아 + 보스 B11 세로 호출, lib/villageBus.js) ── */}
      {isVillageBusStage(currentStageId) && <VillageBus key={`${gameKey}:${currentStageId}:bus`} stageId={currentStageId} gameKey={gameKey} />}

      {/* ── Stage 7 붕어빵 노점 + 주인아저씨(부서지는 장애물, 부서지면 아저씨 「붕어빵 백열난타」 — lib/bungeoppangStall.js) ── */}
      {hasBungeoppangStall(currentStageId) && <VillageBungeoppangStall key={`${gameKey}:${currentStageId}:bungeoppang`} stageId={currentStageId} gameKey={gameKey} />}
      {/* ── Stage 8 주인 있는 노점 4개(부서지면 주인마다 격노·난타, 205초 셔터 — 같은 규칙 길, MarketBreakableStalls.jsx) ── */}
      {hasMarketBreakableStalls(currentStageId) && <MarketBreakableStalls key={`${gameKey}:${currentStageId}:market-stalls`} stageId={currentStageId} gameKey={gameKey} />}
      {/* ── Stage 6 붕어빵 리어카 + 아저씨(스7 규칙 + 205초 덮개, 상점 'bungeoppangCart' — lib/classicCartStalls.js, ClassicCartStall.jsx) ── */}
      {hasClassicCartStall(currentStageId) && <ClassicCartStall key={`${gameKey}:${currentStageId}:classic-cart`} stageId={currentStageId} gameKey={gameKey} />}
      {/* ── Stage 8 뻥튀기 기계 「뻥이요!」(H08, 40·100·160·220초 — lib/marketPopCannon.js) ── */}
      {isPopCannonStage(currentStageId) && <MarketPopCannon key={`${gameKey}:${currentStageId}:pop-cannon`} stageId={currentStageId} />}

      {/* ── Escape Portal (스테이지 설정 시간 이후 등장) ── */}
      <EscapePortalSceneLight />
      {/* ── 보스 공격 소품 셰이더 예열(스테이지 내내 숨긴 스텁, 보스는 진입 예열 뒤 ~192초에 나온다) ── */}
      <BossPropShaderPrewarm stageId={currentStageId} />
      {/* ── 판 위 클리어 컷 장면(스테이지 데이터 storyCuts — 스6 구출 컷). 컷이 시작될 때만 배우를 그린다. 예열은 각 장면의 registerPrewarm ── */}
      <StoryCutScenes stageId={currentStageId} />
      {escapePortalActive && <EscapePortal stageId={currentStageId} />}

      {/* ── 쓰러진 학생 근접 대화 트리거(비주얼 없음) ── */}
      <StudentDialogueTrigger />
      <QuestWorldLayer stageId={currentStageId} />
    </>
  )
}
