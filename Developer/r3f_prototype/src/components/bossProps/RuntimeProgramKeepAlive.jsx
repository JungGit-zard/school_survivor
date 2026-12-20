// 판 도중 잠깐 생겼다 사라지는 재질의 프로그램 고정(2026-12-20 A24 실측, "게임중에 로딩이 일어나면 안된다").
//
// 치명타 별·좀비 쓰러짐 조각·코인 반짝임처럼 이펙트마다 재질을 새로 만들고 끝나면 dispose하는 것들은,
// 그 키의 프로그램을 쓰는 재질이 0개가 되는 순간 three가 프로그램을 지운다 — 다음 치명타·다음 처치 때 다시 컴파일된다.
// KHR_parallel_shader_compile이 없는 폰(A24)에서는 그때마다 메인 스레드가 13~24 ms 멈췄다(판 도중 수십 번).
// 같은 생성 코드(같은 프로그램 키)의 숨긴 스텁을 여기 하나씩 붙여 두면 (1) 진입 예열(gl.compile)이 미리 만들고
// (2) 스텁이 붙어 있는 동안 사용 횟수가 0이 되지 않아 판 내내 지워지지 않는다.
// 부모 BossPropShaderPrewarm 그룹이 visible=false라 드로콜은 0이다. 마운트 때 만들고 판 도중 떼지 않는다.
// 키에 들어가는 값만 맞춘다: 재질 종류, transparent(+blending), side, toneMapped, map/vertexColors 유무, defines·셰이더 원문.
// 색·투명도·depthWrite·stencil은 키에 들어가지 않는다.
import { Suspense, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { toonMat } from '../../lib/toon.js'
import { getStageBossType } from '../../lib/stageConfig.js'
import { EXPANSION_BOSSES } from '../../lib/expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from '../../lib/stage5ViceBoss.js'
import { createBossSpecialPrewarmStubs } from '../expansion/bossSpecialTelegraphs.js'
import { TexturedFace } from '../MatildaMesh.jsx'
import { MarketShutterPrewarmStub, isMarketShutterStage } from '../MarketShutterWall.jsx'
import matildaFaceTextureUrl from '../../assets/character/matilda_face_texture.webp'

export const RUNTIME_PROGRAM_KEEPALIVE_MATERIALS = Object.freeze([
  // VFXLayer CriticalHitBurst 별: 투명 양면이라 three가 뒷면·앞면 두 프로그램을 쓴다(둘 다 gl.compile이 만든다).
  ['critical-hit-star', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })],
  // EnemyDeathCollapse 조각: toonMat + 투명 + toneMapped false.
  ['death-collapse-piece', () => { const m = toonMat(0xffffff, 0.28); m.transparent = true; m.depthWrite = false; m.toneMapped = false; return m }],
  // GoldCoin 반짝임·광택: toonMat + 투명.
  ['coin-shine', () => { const m = toonMat(0xffffff, 0.55); m.transparent = true; m.depthWrite = false; return m }],
  // 무기 이펙트(타격마다 마운트·dispose). 커터칼은 S8 전체 판 실측에서 베기마다(약 1.6초) 2개씩 새로 컴파일됐다(최대 58 ms).
  ['box-cutter-ribbon', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })],
  ['box-cutter-tip', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })],
  ['line-draw-trail', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })],
  ['stun-arc', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })],
  ['stun-bolt', () => new THREE.MeshBasicMaterial({ toneMapped: false })],
  // 미사일·상어 미사일 불꽃/연기, 우산 패널(투명·앞면), 종·스타링크·우산 고리(투명·양면).
  ['weapon-fx-front', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })],
  ['weapon-fx-double', () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })],
])

// 보스 특수기(결재 라인·훈화 고리·시험지·주판·셔터)가 있는 스테이지인가 — 그 스테이지에서만 기술 그림 스텁을 붙인다.
export function stageBossHasSpecials(stageId) {
  const type = getStageBossType(stageId)
  const boss = EXPANSION_BOSSES[type] ?? AUTHORED_ATTACK_BOSSES[type]
  return Boolean(boss?.patterns?.some((pattern) => pattern.special))
}

function BossSpecialStubs() {
  const stubs = useMemo(() => createBossSpecialPrewarmStubs(), [])
  useEffect(() => () => stubs.dispose(), [stubs])
  return <primitive object={stubs.group} />
}

export default function RuntimeProgramKeepAlive({ stageId } = {}) {
  const stub = useMemo(() => ({
    geometry: new THREE.PlaneGeometry(0.01, 0.01),
    materials: RUNTIME_PROGRAM_KEEPALIVE_MATERIALS.map(([name, make]) => [name, make()]),
  }), [])
  useEffect(() => () => {
    stub.geometry.dispose()
    for (const [, material] of stub.materials) material.dispose()
  }, [stub])
  return (
    <group name="runtime-program-keepalive">
      {stub.materials.map(([name, material]) => <mesh key={name} name={`keepalive-${name}`} geometry={stub.geometry} material={material} />)}
      {stageId && stageBossHasSpecials(stageId) && <BossSpecialStubs />}
      {stageId && isMarketShutterStage(stageId) && <MarketShutterPrewarmStub />}
      {/* 마틸다 얼굴: 탈출구가 열리고 마틸다가 처음 나올 때 webp를 받고 올렸다(S7 실측 6.1 s). 같은 URL이라 진짜 마틸다가 이 텍스처를 그대로 쓴다. */}
      <Suspense fallback={null}><TexturedFace textureUrl={matildaFaceTextureUrl} /></Suspense>
    </group>
  )
}
