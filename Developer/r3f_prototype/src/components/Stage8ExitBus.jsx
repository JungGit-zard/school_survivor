// Stage 8 「JY상점가」 탈출구 옆에 선 마을버스 + "타라" 손짓하는 버스기사 아저씨(Terry 2026-12-12 「스테이지 8에 나오는 버스기사 아저씨」, threemini).
// 그림만: 콜라이더·판정·스토어 쓰기 없음. 탈출구(escapePortalActive)가 열린 동안만 보인다.
// 판 시작부터 숨긴 채 붙여 둔다(2026-12-20 late-load 쓸기: 탈출구가 열릴 때 마운트하면 기사 SkinnedMesh의 뼈 텍스처가 판 도중 처음
// 올라갔다). 지오메트리·뼈·뼈 텍스처는 진입 예열(StageEntryRuntimeDiagnostics uploadSceneTextures)이 로딩 화면 뒤에서 만든다.
// 자리(lib/expansionContent.js stage8 layout을 읽어서 고른 빈 땅 — 파일은 건드리지 않음): 탈출구 앵커 (0, 14.5), 포털 고리 반지름 1.5.
//   버스 = 가운데 (3.6, 14.2), 코가 탈출구(−X)를 본다 → 몸 x 2.0~5.2 · z 13.4~15.0. 팝콘 기계(4, 12 ±0.7: z ≤ 12.7)·진열대 e4(4.6, 16.4 ±0.8:
//   z ≥ 15.6)·포털 고리(x ≤ 1.5) 어느 것과도 겹치지 않는다. 승강문(버스 오른쪽 = 화면 아래 +Z 쪽)이 카메라를 본다.
//   기사 = 승강문 앞 (2.6, 15.45), 카메라 쪽을 보고 손짓. 차 안 기사와 같은 사람이라 같은 배율(0.8).
import { useGameStore } from '../store/useGameStore.js'
import { skipMatrixWhenHidden } from '../lib/hiddenSubtree.js'
import RampageBus, { RAMPAGE_BUS_MODEL_SCALE } from './RampageBus.jsx'
import BusDriverModel from './BusDriverModel.jsx'

export const STAGE8_EXIT_BUS = Object.freeze({
  bus: Object.freeze({ x: 3.6, z: 14.2, heading: -Math.PI / 2 }),
  driver: Object.freeze({ x: 2.6, z: 15.45, yaw: 0 }),
})

export default function Stage8ExitBus() {
  const open = useGameStore((s) => s.escapePortalActive === true)
  const { bus, driver } = STAGE8_EXIT_BUS
  return (
    <group ref={skipMatrixWhenHidden} name="stage8-exit-bus" visible={open}>
      <group position={[bus.x, 0, bus.z]} rotation={[0, bus.heading, 0]}>
        <RampageBus speed={0} steer={0} showDriver={false} headlightBeams={false} />
      </group>
      <BusDriverModel pose="wave" position={[driver.x, 0, driver.z]} rotation={[0, driver.yaw, 0]} scale={RAMPAGE_BUS_MODEL_SCALE} />
    </group>
  )
}
