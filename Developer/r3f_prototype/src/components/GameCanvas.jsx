import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Canvas, useStore, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import Game from './Game.jsx'
import MarketShutterWall, { isMarketShutterStage } from './MarketShutterWall.jsx'
import { HudPaintSamples } from './HUD.jsx'
import DamageNumbersLayer from './DamageNumbersLayer.jsx'
import ZombieInstanceLayer from './ZombieInstanceLayer.jsx'
import WaveRoleRingLayer from './WaveRoleRingLayer.jsx'
import PurifiedStudentLayer from './PurifiedStudentLayer.jsx'
import KnockFlightDeathLayer from './KnockFlightDeathLayer.jsx'
import ExpansionZombieInstanceLayer from './expansion/ExpansionZombieInstanceLayer.jsx'
import ExpansionHazardLayer from './expansion/ExpansionHazardLayer.jsx'
import ExpansionBossPropLayer from './expansion/ExpansionBossPropLayer.jsx'
import { expansionAttackSnapshots } from '../lib/expansionAttackRuntime.js'
import ProceduralFaceZombieLayer from './ProceduralFaceZombieLayer.jsx'
import SantaZombieLayer from './SantaZombieLayer.jsx'
import BlockyZombieLayer from './BlockyZombieLayer.jsx'
import MiniZombieLayer from './MiniZombieLayer.jsx'
import MiniHumanLayer from './MiniHumanLayer.jsx'
import ChristmasGameplayLayer from './ChristmasGameplayLayer.jsx'
import { getMiniHumanPlacements } from '../lib/miniHumanRoster.js'
import { novel2PickVariant, novel2PropScale } from './miniZombieHooks.js'
import LongRopeLayer from './LongRopeLayer.jsx'
import RollingBallLayer from './RollingBallLayer.jsx'
import Wave3bMotionLayer from './Wave3bMotionLayer.jsx'
import PooledEnemyProjectileLayer from './PooledEnemyProjectileLayer.jsx'
import { useStage6StoryActive } from './expansion/useStage6StoryActive.js'
import StagePlanarShadows from './StagePlanarShadows.jsx'
import StageEntryRuntimeDiagnostics, { isStageEntryWarmupPending, subscribeStageEntryWarmup } from './StageEntryRuntimeDiagnostics.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { isRacerOverlayOpen, subscribeRacerOverlay } from '../lib/racerOverlayState.js'
import { EXPANSION_STAGE_VISUALS } from '../lib/expansionVisuals.js'
import { t } from '../lib/i18n.js'
import MatildaKissDeathFx from './MatildaKissDeathFx.jsx'
import GraphicsLossGuard from './GraphicsLossGuard.jsx'
import { BONUS_ROUND_SCENES } from './storyCutScenes.jsx'
import { BUS_RAMPAGE_BOARD_ID, RAMPAGE_SPECIALS } from '../lib/busRampage.js'
import { getStageClearBonusRound } from '../lib/stageConfig.js'

const NO_EXTRA_PREBUILD = Object.freeze([])
// 보너스 판 동안 숨는 본편 묶음 표시. 진입 예열이 '본편 숨김 + 판 장면 보임' 구성으로도 컴파일·그린다(StageEntryRuntimeDiagnostics warmAlternateViews).
const MAIN_VIEW = { entryView: 'main' }
import { getMatildaKissStage, isMatildaKissGrayscale, MATILDA_KISS_GRAYSCALE_FADE_MS, subscribeMatildaKissStage } from '../lib/matildaKissDeath.js'
import { onProductCanvasCreated } from '../lib/productCanvas.js'

// ponytail: dev-only QA handle. window.gameThree.getState() lets QA read gameplay materials
// directly instead of inferring colors from tone-mapped pixels. Live store, not a snapshot.
function DevQaHandle() {
  const store = useStore()
  useEffect(() => {
    window.gameThree = store
    return () => { delete window.gameThree }
  }, [store])
  return null
}

// frameloop 'never' (Matilda contact freeze) stops all rendering, but a resize or
// rotation still resizes — and clears — the drawing buffer. Redraw the scene once per
// size change (never on the freeze itself) without running useFrame, so the frozen
// frame stays frozen and visible.
function RedrawFrozenOnResize({ active }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const sizeKey = useThree((state) => `${state.size.width}x${state.size.height}@${state.viewport.dpr}`)
  const frozenSizeRef = useRef(null)
  useLayoutEffect(() => {
    if (!active) {
      frozenSizeRef.current = null
      return
    }
    if (frozenSizeRef.current === null) {
      frozenSizeRef.current = sizeKey
      return
    }
    if (frozenSizeRef.current === sizeKey) return
    frozenSizeRef.current = sizeKey
    gl.render(scene, camera)
  }, [active, sizeKey, gl, scene, camera])
  return null
}

// 보스 체력 띠를 화면에 처음 올릴 때 브라우저가 GPU 준비를 새로 만들어, 보스 등장 0.5초 뒤 화면이 0.1~0.3초 멈췄다
// (2026-12-22 추적, 하나에 100~200 ms: ① 둥글게 잘린 층 합성 ② 5~8단 그라데이션을 네모로 칠하기 ③ 같은 그라데이션을 둥글게 칠하기.
// 그 순간 옆에 움직이는 안내가 있으면 ①②, 없으면 ③으로 그린다 — 스1·8은 앞쪽, 스6·7은 뒤쪽이었다. 하나라도 빠지면 그대로 멈춘다).
// 로딩 화면에 같은 구조를 하나 띄워 그때 만들게 한다 — 보스·스테이지와 무관하다. 색이 로딩 화면과 같아 보이지 않는다.
// 조건: 자식이 자기 층(will-change)이고, 단색이 아니고(글자·거의 같은 두 색), 가려지거나 투명하지 않아야 브라우저가 실제로 그린다.
const HUD_WARMUP_GRADIENT = 'linear-gradient(180deg, #16121d 0 18%, #17121d 18% 78%, #16121d 78% 100%)'
export function HudPaintWarmup() {
  const color = warmupLoadingStyle.background
  return (
    <>
      <div data-testid="hud-paint-warmup" aria-hidden="true" style={{ position: 'absolute', top: 80, left: 20, color, pointerEvents: 'none' }}>
        <span style={{ position: 'absolute', width: 120, height: 32, borderRadius: 9, overflow: 'hidden', background: color }}><span style={{ position: 'absolute', inset: 0, background: HUD_WARMUP_GRADIENT, willChange: 'transform' }}>■</span></span>
        <span style={{ position: 'absolute', top: 40, left: 0, width: 120, height: 28, borderRadius: 7, background: HUD_WARMUP_GRADIENT }} />
      </div>
      {/* 판 도중 처음 뜨는 창들(대사·퀘스트·레벨 업)도 같은 이유로 멈췄다(2026-12-24). 견본은 창 모양의 정본인 HUD.jsx에 있다. */}
      <HudPaintSamples />
    </>
  )
}

export default function GameCanvas({ gameKey, phase }) {
  const deathCause = useGameStore((state) => state.deathCause)
  const isMatildaContactDeath = phase === 'gameover' && deathCause === 'matilda'
  // 손키스 하트가 터진 뒤에야 흑백으로 넘어간다(Terry 2026-11-29). 그 전까지는 컬러 정지 화면 + 하트.
  const matildaKissStage = useSyncExternalStore(subscribeMatildaKissStage, getMatildaKissStage)
  const matildaGrayscale = isMatildaContactDeath && isMatildaKissGrayscale(matildaKissStage)
  // 야외 스테이지는 맵 밖 바닥 너머를 잔디색으로 칠한다(Stage 6 운동장). 실내 스테이지는 기존 회색.
  // 마을버스 판(store.busRampage가 있는 동안 — 끝난 뒤 결과 화면에서도 종점 장면이 뒤에 남도록 null이 될 때까지): 본편 Game 그림은
  // 숨기기만 하고(언마운트·gameKey 변경 없음) BusRampageScene(Stage 7 마을)을 그린다. 배경색도 마을 것으로.
  const busRampageOn = useGameStore((state) => state.busRampage != null)
  // 판 도중 로딩 금지(2026-12-20 Terry, 12-21 쓸기): 보너스 판이 있는 스테이지(데이터 clearBonusRound)는 판 장면을 스테이지 시작부터
  // 숨긴 채 붙여 둔다 — 장면의 GLB·텍스처·셰이더와 버스 판의 마을 특수 몸(E107·E109·E110·E111)을 진입 로딩 화면 뒤에서 준비한다.
  // 예전에는 기사 제안 컷이 뜰 때 붙였다(쓸기 실측: 컷 순간 프로그램 35개·GLB·텍스처, 탑니다 순간 프로그램 6개·텍스처 9장).
  const bonusRoundId = useGameStore((state) => (state.busRampage != null ? 'busRampage' : getStageClearBonusRound(state.currentStageId)?.id ?? null))
  const BonusRoundScene = bonusRoundId ? BONUS_ROUND_SCENES[bonusRoundId] ?? null : null
  const busRampagePrebuild = bonusRoundId === 'busRampage'
  const canvasBackground = useGameStore((state) => EXPANSION_STAGE_VISUALS[state.busRampage != null ? BUS_RAMPAGE_BOARD_ID : state.currentStageId]?.canvasBackground ?? '#c8c4bc')
  const currentStageId = useGameStore((state) => state.currentStageId)
  // 스테이지 진입 셰이더 예열(StageEntryRuntimeDiagnostics)이 끝날 때까지 프레임 루프를 멈춘다 — 게임 시간·물리·렌더가
  // 모두 멈춘 채 로딩 화면이 덮고, 예열이 끝나면 첫 렌더가 링크 대기 없이 바로 그려진다.
  const warmupPending = useSyncExternalStore(subscribeStageEntryWarmup, () => isStageEntryWarmupPending(gameKey))
  // 슬테라 레이서 iframe(자체 WebGL)이 떠 있는 동안 게임 렌더를 멈춘다 — 폰에서 WebGL 두 개가 동시에 돌지 않게.
  const racerOverlayOpen = useSyncExternalStore(subscribeRacerOverlay, isRacerOverlayOpen)
  const stage6StoryActive = useStage6StoryActive()
  // 그림이 끊기면 GraphicsLossGuard가 판을 멈추고 일시정지 창이 말한다. 버스 판에는 일시정지가 없어 여기서 말하고 프레임 루프를 멈춘다.
  const [graphicsLost, setGraphicsLost] = useState(false)
  const busGraphicsLost = graphicsLost && busRampageOn

  return (
    <>
    {warmupPending && <div data-testid="stage-entry-warmup-loading" style={warmupLoadingStyle}><HudPaintWarmup />{t('loading.game')}</div>}
    {busGraphicsLost && <div role="status" style={warmupLoadingStyle}>{t('hud.graphicsLostTitle')}</div>}
    <Canvas
      // 살짝 원근(perspective) — 좁은 화각(fov)으로 직교에 가깝되,
      // 상단(먼 쪽)으로 갈수록 아주 미세하게 멀어지는 3D 깊이감을 준다.
      // 화각이 좁을수록 원근감이 약해지고(직교에 가까움), 넓을수록 강해진다.
      // near 1 (2026-12-11, 깜빡임 정리): 깊이 정밀도는 near에 비례한다. 0.1이면 바닥 24u 거리에서 깊이 한 칸이
      // ≈0.0003u라 0.001~0.006u 차이로 겹친 바닥 칠·간판 글씨·외곽선이 폰에서 번쩍였다. 1이면 10배 정밀하다.
      // 화면 구도(x·y 투영)는 fov·aspect·zoom만 쓰므로 그대로이고, 카메라에서 1u 안에 들어오는 물체는 없다(높이 17).
      camera={{ fov: 30, position: [0, 17, 17], near: 1, far: 500 }}
      dpr={[1, 1.5]}
      shadows
      gl={{ stencil: true }}
      onCreated={onProductCanvasCreated}
      frameloop={isMatildaContactDeath || warmupPending || racerOverlayOpen || busGraphicsLost ? 'never' : 'always'}
      style={{ width: '100%', height: '100%', background: canvasBackground, display: 'block', filter: matildaGrayscale ? 'grayscale(1)' : isMatildaContactDeath ? 'grayscale(0)' : 'none', transition: isMatildaContactDeath ? `filter ${MATILDA_KISS_GRAYSCALE_FADE_MS}ms ease` : 'none' }}
    >
      {import.meta.env.DEV && <DevQaHandle />}
      <RedrawFrozenOnResize active={isMatildaContactDeath} />
      <GraphicsLossGuard onChange={setGraphicsLost} />
      <Physics key={gameKey} gravity={[0, 0, 0]} timeStep={1 / 60} paused={phase !== 'playing'}>
        {/* 버스 판 동안 본편 그림(바닥·로사리·조명·포털 …)을 숨긴다. 숨긴 묶음 안의 조명은 비추지 않으므로 버스 판 장면이 자기 조명을 둔다. */}
        <group visible={!busRampageOn} userData={MAIN_VIEW}>
          <Game />
          {/* Stage 8 보스 B12 '셔터 내리기' 벽(로사리 콜라이더 + 그림, 벽이 서 있는 6초만). 다른 스테이지는 올리지 않는다. */}
          {isMarketShutterStage(currentStageId) && <MarketShutterWall gameKey={gameKey} />}
        </group>
      </Physics>
      {/* 마을버스 판 장면. 보너스 판이 있는 스테이지는 판 시작부터 숨김·정지로 붙여(진입 예열이 마을 환경·셰이더·텍스처를 준비),
          탑니다(store.busRampage)로 켜기만 한다. 이 장면의 useFrame은 우선순위 −1이라 풀 레이어보다 먼저 enemyPool·screenBounds·playerPos·
          카메라를 쓴다(판 동안 본편 Game 카메라 추적은 쉰다). 풀 레이어는 다시 마운트하지 않는다(GPU 버퍼 유지). */}
      {BonusRoundScene && <BonusRoundScene resetKey={gameKey} shown={busRampageOn} />}
      {/* These visual pools have no Rapier hooks.  Keeping them outside the keyed
          Physics subtree preserves GPU buffers across run resets; resetKey clears
          all prior-run matrices/events in place.  They mount after game logic so
          their frame update keeps the original simulation-then-visual order. */}
      <DamageNumbersLayer resetKey={gameKey} />
      {/* Stage 6 스토리 컷 동안은 판에 남은 적(몸통·고리·투사체·위험 표시)을 숨겨 컷의 배우만 보이게 한다.
          판은 이미 끝났다(phase 'cleared') — 숨기기만 하고 풀·상태는 건드리지 않는다. */}
      <group visible={!stage6StoryActive}>
      <ZombieInstanceLayer resetKey={gameKey} />
      {/* 웨이브 특수 역할 발밑 고리(스테이지 1~6 특수만, 외곽선 없음, 드로콜 1개). lib/waveRoleMarker.js */}
      <WaveRoleRingLayer resetKey={gameKey} />
      <PurifiedStudentLayer resetKey={gameKey} />
      {/* '치여 날아가 펑' 사망 연출(슬테라 처치 등 deathStyleOverride=knockFlight). 풀 24·퍼프 96, 활성 시 드로콜 최대 7. */}
      <KnockFlightDeathLayer resetKey={gameKey} />
      <ExpansionZombieInstanceLayer resetKey={gameKey} />
      {/* E07 웃는얼굴 좀비 몸통(셰이더 얼굴이라 인스턴싱 대상이 아님). 그림자·체력바·
          스폰 연기는 위 ZombieInstanceLayer가 그대로 담당한다. */}
      <ProceduralFaceZombieLayer />
      {/* 크리스마스 한정 산타 좀비 XSG·XSL 몸통 + 바닥 그림자. 체력바·스폰 연기는 ZombieInstanceLayer가 담당한다. */}
      <SantaZombieLayer />
      {/* 블록 좀비 18종(E71~E88, Kenney CC0) 몸통. 그림자·체력바·스폰 연기는 ZombieInstanceLayer가 담당한다. */}
      <BlockyZombieLayer resetKey={gameKey} />
      {/* 2차 신규 좀비 18종(E89~E106, Kenney Mini Characters CC0) 몸통. 그림자·체력바·스폰 연기는 ZombieInstanceLayer가 담당한다. */}
      <MiniZombieLayer resetKey={gameKey} pickVariant={novel2PickVariant} propScale={novel2PropScale} extraPrebuildTypes={busRampagePrebuild ? RAMPAGE_SPECIALS : NO_EXTRA_PREBUILD} />
      {/* E95 긴줄넘기 줄: 줄 스냅샷의 고정 양끝에 그린다(InstancedMesh 1개 = 드로콜 1개, 줄이 없으면 0). */}
      <LongRopeLayer resetKey={gameKey} />
      {/* E104 공굴리기 대장의 큰 공: 손에 든 공·굴러가는 공·바닥의 공 모두(InstancedMesh 1개 = 드로콜 1개, 대장이 없으면 0).
          굴러가는 공의 중심 = 피해 판정 원의 중심(behavior ballStateInto). */}
      <RollingBallLayer resetKey={gameKey} />
      {/* E102 회전의자 속도선·회전선 + E106 기마전 엮은 팔(각 InstancedMesh 1개 = 드로콜 1개, 해당 종이 없으면 0). */}
      <Wave3bMotionLayer resetKey={gameKey} />
      </group>
      {/* 감염 안 된 사람 구경꾼(Kenney Mini 원래 색). 콜라이더·적 풀 없음, 목록이 비면 null — 지금은 구조만 있다. */}
      <group visible={!busRampageOn} userData={MAIN_VIEW}>
      <MiniHumanLayer placements={getMiniHumanPlacements(currentStageId)} />
      {/* 크리스마스(현지 12-25까지): 스테이지 1~6 시작점 근처 트리·선물·눈사람(그림만, 콜라이더 없음) + 적은 수의 눈. 기간 뒤엔 null. */}
      <ChristmasGameplayLayer key={`christmas:${gameKey}:${currentStageId}`} stageId={currentStageId} />
      </group>
      <group visible={!stage6StoryActive && !busRampageOn} userData={MAIN_VIEW}>
        <PooledEnemyProjectileLayer resetKey={gameKey} />
        <ExpansionHazardLayer events={expansionAttackSnapshots} resetKey={gameKey} />
        {/* S5~S8 보스 공격 소품(3D, 같은 스냅샷 읽기 전용). 스테이지 내내 살아 있고 텔레그래프 dispose 경로를 타지 않는다. */}
        <ExpansionBossPropLayer events={expansionAttackSnapshots} resetKey={gameKey} stageId={currentStageId} />
      </group>
      {/* 고정된 해 하나의 바닥 그림자(배경 소품은 진입 때 한 번 굽고, 로사리·보스·탈것은 매 프레임). */}
      <group visible={!busRampageOn} userData={MAIN_VIEW}>
        <StagePlanarShadows resetKey={gameKey} stageId={currentStageId} />
      </group>
      <StageEntryRuntimeDiagnostics gameKey={gameKey} />
      {/* 마틸다 즉사 손키스 하트(frameloop='never' 동안 자기 rAF로만 그린다). */}
      <MatildaKissDeathFx active={isMatildaContactDeath} />
    </Canvas>
    </>
  )
}

// GameplayScreen의 게임 로딩 화면(Suspense fallback)과 같은 모양이다.
const warmupLoadingStyle = {
  position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: '#16121d',
  color: '#f8fafc', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', fontWeight: 800, zIndex: 20,
}
