import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGameStore } from '../store/useGameStore.js'
import { createStageEntryMetric, markStageEntryStart, publishStageEntryMetric } from '../lib/stageEntryMetrics.js'
import { preloadStageEntryRunAssets } from '../lib/stageEntryRunAssets.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { getLateLoadDetector } from '../lib/lateLoadDetector.js'
import { BUS_RAMPAGE } from '../lib/busRampage.js'

// 스테이지 진입 셰이더 예열이 끝난 gameKey. GameCanvas는 이 값이 지금 gameKey가 아닐 동안 프레임 루프를
// 멈추고('never') 로딩 화면을 덮는다. 예열 전에 첫 렌더가 돌면 three가 링크가 안 끝난 프로그램마다
// getProgramInfoLog/getProgramParameter에서 동기로 기다려 화면이 수 초 멈췄다(2026-11-17 실측 2.3~2.7초).
let warmedGameKey = null
const warmupListeners = new Set()

export function subscribeStageEntryWarmup(listener) {
  warmupListeners.add(listener)
  return () => warmupListeners.delete(listener)
}

export function isStageEntryWarmupPending(gameKey) {
  return warmedGameKey !== gameKey
}

function markStageEntryWarmed(gameKey) {
  warmedGameKey = gameKey
  warmupListeners.forEach((listener) => listener())
}

// 늦게 붙는 Suspense 자식(GLB 로드 후 마운트)까지 잡도록 새 프로그램이 안 생길 때까지 몇 번 더 돈다.
// 어느 경우에도 영원히 붙잡지 않는다: 패스 수·전체 시간 상한을 넘으면 그대로 게임을 시작한다(fail-open).
export const STAGE_ENTRY_WARMUP_MAX_PASSES = 6
export const STAGE_ENTRY_WARMUP_MAX_HOLD_MS = 10000
export const STAGE_ENTRY_WARMUP_PASS_GAP_MS = 50
// 효과음·그림 미리 받기를 기다리는 상한(느린 망). 넘으면 그대로 셰이더 예열로 넘어간다.
export const STAGE_ENTRY_ASSET_MAX_WAIT_MS = 6000

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

// gl.compileAsync(scene, camera)를 쓰지 않는다: three는 기다리는 동안 버려진 재질을 만나면 타이머 안에서 예외를 던지고
// 약속이 영영 끝나지 않는다. 다음 스테이지로 넘어갈 때 이전 보스 소품 재질이 바로 그 순간에 버려져
// 로딩이 시간 상한(10초)까지 멈췄다(2026-12-15). 같은 일을 직접 기다리되 버려진 재질은 건너뛴다.
async function compileOnce(gl, scene, camera, until, now) {
  if (typeof gl.compile !== 'function') return 'unsupported'
  const materials = gl.compile(scene, camera)
  if (!materials || !gl.properties) return 'compiled-sync'
  for (const material of materials) {
    // 버려진 재질은 currentProgram이 없다.
    while (gl.properties.get(material).currentProgram?.isReady() === false) {
      if (now() >= until) return 'timeout'
      await wait(10)
    }
    // gl.compile은 링크를 걸어만 두고 끝까지 기다리지 않는다. KHR_parallel_shader_compile이 없는 폰(A24)은 isReady()가 곧바로 true라,
    // 링크 대기(+ 유니폼 목록 읽기)가 그 프로그램을 처음 그리는 프레임 — 숨긴 예열 스텁만 쓰는 프로그램이면 판 도중 — 으로 밀렸다
    // (2026-12-20 실측: 진입 때 만든 프로그램의 첫 그리기 65 ms). 여기서 첫 사용 처리를 끝내 로딩 화면 뒤에서 기다린다.
    try {
      const program = gl.properties.get(material).currentProgram
      program?.getUniforms?.()
      program?.getAttributes?.()
    } catch { /* 첫 그리기 때 다시 한다 */ }
  }
  return 'compiled'
}

// 숨긴 예열 스텁을 로딩 화면 뒤에서 한 번 실제로 그린다. Mali(A24) 드라이버는 프로그램을 만들어 둬도 블렌드·면 상태별 변형을
// 첫 실제 그리기 때 만든다 — 숨긴 스텁은 그려지지 않으니 그 일이 판 도중 첫 치명타 별 등에서 일어났다(2026-12-20 S8 실측 52 ms, 새 프로그램 0).
// 이 한 프레임은 로딩 화면에 덮여 보이지 않고, 첫 게임 프레임이 그대로 덮어쓴다.
export const STAGE_ENTRY_PREWARM_ROOT = 'boss-prop-shader-prewarm'
export function drawHiddenPrewarmOnce(gl, scene, camera) {
  const root = scene.getObjectByName?.(STAGE_ENTRY_PREWARM_ROOT)
  if (!root || typeof gl.render !== 'function') return false
  const culled = []
  root.traverse((object) => { if (object.frustumCulled) { culled.push(object); object.frustumCulled = false } })
  const wasVisible = root.visible
  root.visible = true
  try { gl.render(scene, camera) } finally {
    root.visible = wasVisible
    for (const object of culled) object.frustumCulled = true
  }
  return true
}

// 판 도중 바뀌는 화면 구성도 로딩 화면 뒤에서 한 번 만든다(2026-12-21 쓸기: 스8 탑니다 순간 프로그램 6개·텍스처 9장).
// userData.entryView = '<이름>'인 묶음(보너스 판 장면 등, GameCanvas BONUS_ROUND_SCENES)은 평소 숨어 있고, 그 화면이 켜지면
// userData.entryView = 'main'인 본편 묶음이 숨는다 — 조명 구성이 달라 본편에 남는 좀비 풀 레이어까지 셰이더 변형이 새로 생긴다.
// 그 구성으로 잠깐 바꿔 컴파일 + 한 번 그리기(컬링 끔: 텍스처·드라이버 변형)를 하고 되돌린다. 프레임 루프는 예열 동안 멈춰 있다.
export async function warmAlternateViews({ gl, scene, camera, isCancelled = () => false, now = () => performance.now() }) {
  const mains = []
  const views = []
  scene.traverse((object) => {
    const view = object.userData?.entryView
    if (view === 'main') mains.push(object)
    else if (typeof view === 'string') views.push(object)
  })
  let warmed = 0
  for (const view of views) {
    if (isCancelled()) break
    const mainVisible = mains.map((object) => object.visible)
    const viewVisible = view.visible
    const culled = []
    for (const object of mains) object.visible = false
    view.visible = true
    view.traverse((object) => { if (object.frustumCulled) { culled.push(object); object.frustumCulled = false } })
    try {
      await runStageEntryWarmup({ gl, scene, camera, isCancelled, now })
      if (typeof gl.render === 'function') gl.render(scene, camera)
      warmed += 1
    } catch { /* 그 화면 첫 그리기 때 한다 */ } finally {
      mains.forEach((object, index) => { object.visible = mainVisible[index] })
      view.visible = viewVisible
      for (const object of culled) object.frustumCulled = true
    }
  }
  return warmed
}

// 장면의 모든 재질이 물고 있는 텍스처를 GPU에 올린다. gl.compile은 셰이더만 만들고 텍스처는 첫 그리기 때 올라간다 —
// 숨긴 예열 스텁·나중에 나타나는 물체의 텍스처는 판 도중 처음 그릴 때 올라갔다. 이미 올라간 텍스처는 three가 건너뛴다.
const TEXTURE_SLOTS = ['map', 'emissiveMap', 'alphaMap', 'gradientMap', 'lightMap', 'aoMap', 'normalMap', 'bumpMap', 'specularMap', 'matcap', 'envMap']
export function uploadSceneTextures(gl, scene) {
  if (typeof gl.initTexture !== 'function') return 0
  const textures = new Set()
  scene.traverse((object) => {
    // SkinnedMesh의 뼈 텍스처는 첫 그리기 때 만들어 올린다 — 숨겨 둔 사람 모델(스8 탈출 버스 기사 등)은 판 도중에 그랬다. 여기서 만든다.
    if (object.isSkinnedMesh && object.skeleton) {
      try { if (!object.skeleton.boneTexture) object.skeleton.computeBoneTexture?.() } catch { /* 첫 그리기 때 만든다 */ }
      if (object.skeleton.boneTexture?.isTexture) textures.add(object.skeleton.boneTexture)
    }
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
    for (const material of materials) {
      for (const slot of TEXTURE_SLOTS) if (material[slot]?.isTexture && !material[slot].isCubeTexture) textures.add(material[slot])
      if (material.uniforms) for (const key in material.uniforms) { const value = material.uniforms[key]?.value; if (value?.isTexture && !value.isCubeTexture) textures.add(value) }
    }
  })
  let uploaded = 0
  for (const texture of textures) {
    if (!texture.image && !texture.isDataTexture) continue
    try { gl.initTexture(texture); uploaded += 1 } catch { /* 첫 그리기 때 다시 올린다 */ }
  }
  return uploaded
}

// 새 프로그램이 0개인 패스가 나오면 끝. 반환값 = 마지막 상태(지표용).
export async function runStageEntryWarmup({ gl, scene, camera, isCancelled, now = () => performance.now() }) {
  const startedAt = now()
  let status = 'unsupported'
  for (let pass = 0; pass < STAGE_ENTRY_WARMUP_MAX_PASSES; pass += 1) {
    const before = gl.info?.programs?.length ?? 0
    const until = startedAt + STAGE_ENTRY_WARMUP_MAX_HOLD_MS
    if (now() >= until) return 'timeout'
    try {
      status = await compileOnce(gl, scene, camera, until, now)
    } catch {
      return 'failed'
    }
    if (isCancelled() || status === 'timeout' || status === 'unsupported') return status
    const created = (gl.info?.programs?.length ?? 0) - before
    if (created <= 0) return status
    await wait(STAGE_ENTRY_WARMUP_PASS_GAP_MS)
    if (isCancelled()) return status
  }
  return status
}

// A Canvas-local, one-shot warmup.  It deliberately runs only after the real
// scene mounts, so compilation/upload work is shared with gameplay's WebGL
// context instead of constructing a throwaway lobby Canvas.  The real lights
// are already mounted here, so programs compiled now are the ones the first
// render uses; GameCanvas keeps the frame loop stopped until this resolves.
export default function StageEntryRuntimeDiagnostics({ gameKey }) {
  const { gl, scene, camera } = useThree()
  // Canvas is intentionally retained across a run reset, but Physics mounts a
  // fresh scene subtree.  Warm each gameKey once, including the new subtree.
  const lastWarmupGameKeyRef = useRef(null)

  useLayoutEffect(() => {
    if (lastWarmupGameKeyRef.current === gameKey) return undefined
    lastWarmupGameKeyRef.current = gameKey
    // 배포 빌드에서는 프로그램마다 링크 로그를 읽는 동기 대기를 하지 않는다(개발 빌드는 셰이더 오류를 계속 보여 준다).
    if (!import.meta.env.DEV && gl.debug) gl.debug.checkShaderErrors = false
    const devMetricsEnabled = import.meta.env.DEV
    const names = devMetricsEnabled ? markStageEntryStart(gameKey) : null
    let cancelled = false
    let finished = false
    let publishFrame = 0
    const publish = (compileStatus) => {
      if (!devMetricsEnabled) return
      // Metrics wait one frame so renderer info reflects the completed warm-up
      // without delaying the warm-up itself.
      publishFrame = requestAnimationFrame(() => {
        if (cancelled) return
        const stageId = useGameStore.getState().currentStageId
        publishStageEntryMetric(createStageEntryMetric({
          gameKey,
          stageId,
          info: gl.info,
          compileStatus,
        }), names)
      })
    }

    // Start immediately in the real gameplay Canvas: no lobby WebGL context,
    // no delay that could collide with the first wave.  gl.compile(scene, camera)
    // runs inside runStageEntryWarmup.
    // 판 도중 처음 받는 파일이 없게: 효과음·대사 목소리·HUD 그림을 로딩 화면 뒤에서 먼저 받는다(lib/stageEntryRunAssets.js).
    // 예열 시간 상한을 넘기면 기다리지 않는다(fail-open). 받는 동안 붙은 Suspense 자식(마틸다 얼굴 텍스처 등)은 뒤 예열이 잡는다.
    // 스테이지 곡(그 판에서 바뀔 수 있는 곡 전부)도 같이 받는다 — 그래서 지금 스테이지를 넘긴다.
    // 보드 텍스처·꾸밈 GLB(스테이지 데이터 entryAssets)도 게임이 쓰는 그 객체로 준비한다(등록된 로더, lib/stageAssetLoaders.js) —
    // 아래 예열·텍스처 업로드가 그 뒤에 돌아 느린 폰에서도 판 도중 첫 업로드·파싱이 없다.
    let assetJob
    try { assetJob = preloadStageEntryRunAssets(useGameStore.getState().currentStageId) } catch { assetJob = Promise.resolve() }
    const assetsReady = Promise.race([assetJob, wait(STAGE_ENTRY_ASSET_MAX_WAIT_MS)])
    assetsReady
      .then(() => (cancelled ? 'cancelled' : runStageEntryWarmup({ gl, scene, camera, isCancelled: () => cancelled })))
      .then((status) => (cancelled ? status : warmAlternateViews({ gl, scene, camera, isCancelled: () => cancelled }).then(() => status, () => status)))
      .then((status) => {
        if (cancelled) return
        try { drawHiddenPrewarmOnce(gl, scene, camera) } catch { /* 첫 그리기 때 한다 */ }
        try { uploadSceneTextures(gl, scene) } catch { /* 첫 그리기 때 올라간다 */ }
        finished = true
        markStageEntryWarmed(gameKey)
        // 개발·QA 빌드만: 준비 완료 이후 새 프로그램·첫 텍스처 업로드·파일 받기를 기록한다(lib/lateLoadDetector.js).
        if (import.meta.env.DEV || import.meta.env.VITE_QA_APP) lateLoadDetectorFor(gl, scene)?.arm({ gameKey, stageId: useGameStore.getState().currentStageId })
        publish(status)
      })

    return () => {
      cancelled = true
      if (import.meta.env.DEV || import.meta.env.VITE_QA_APP) lateLoadDetectorFor(gl, scene)?.disarm()
      // 예열 도중 정리되면(재마운트) 다음 마운트가 다시 예열하도록 표시를 되돌린다.
      if (!finished) lastWarmupGameKeyRef.current = null
      cancelAnimationFrame(publishFrame)
    }
  }, [camera, gameKey, gl, scene])

  // 조건은 매번 import.meta.env를 그대로 쓴다: 배포 빌드에서 그 자리가 false 상수가 되어 감지기 모듈이 번들에서 통째로 빠진다
  // (내보낸 상수 하나로 묶으면 함수가 번들에 남았다 — 2026-12-20 빌드 확인).
  return (import.meta.env.DEV || import.meta.env.VITE_QA_APP) ? <LateLoadProbe gl={gl} scene={scene} /> : null
}

function lateLoadDetectorFor(gl, scene) {
  return getLateLoadDetector(gl, {
    scene,
    getContextInfo: () => {
      const state = useGameStore.getState()
      // 클리어 뒤 보너스 판(스8 버스 판)은 phase 'cleared'라 게임 시계가 멈춘 채 돈다 — 판이 흐른 초를 따로 알린다(쓸기가 게임 시간으로 기다린다).
      const round = state.busRampage
      const bonusRoundSec = round ? Math.max(0, BUS_RAMPAGE.durationSec - (Number(round.remainingSec) || 0)) : 0
      return { stageId: state.currentStageId, phase: state.phase, elapsedSec: getRuntimeElapsedMs(state.elapsedMs) / 1000, bonusRoundSec, bonusRoundActive: round?.active === true }
    },
  })
}

// 매 프레임 감지기를 한 번 본다(새 것이 없으면 길이 비교뿐). 우선순위 0 — 렌더를 가져가지 않는다.
function LateLoadProbe({ gl, scene }) {
  useFrame(() => { lateLoadDetectorFor(gl, scene)?.poll() })
  return null
}
