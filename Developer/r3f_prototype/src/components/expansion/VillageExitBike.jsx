import NikuoBike from '../NikuoBike.jsx'

// Stage 7 「학교 앞 마을」 탈출구 그림: 니쿠오가 마을 끝에 세워 둔 바이크 「비씨알」(정지, 라이더 없음).
// 탈출 앵커(layout.portalAnchorUnits, (0, 12.5))에 서고, 210초에 열리는 EscapePortal 소용돌이가 같은 자리 바닥에 깔린다
// (포털 판정·흡입은 그대로 — 이 컴포넌트는 그림만). 시작점에서 화면 아래쪽 끝에 보이는 마을 끝 랜드마크.
// 크기: VILLAGE_EXIT_BIKE.scale 0.936(처음 0.72, 11-29 Terry: 1.3배) — 질주 바이크(NIKUO_BIKE_SIZE_SCALE 0.728)보다 조금 크게, 세로 화면에서 읽히게.
// 옆모습이 카메라 쪽으로 보이게 돌리고(yaw), 사이드 스탠드에 기댄 것처럼 살짝 눕힌다(lean).
export default function VillageExitBike({ bike }) {
  if (!bike) return null
  const { position, scale, yaw, lean } = bike
  return (
    <group name="stage7-exit-bike" position={position} rotation={[0, yaw, 0]} scale={scale} userData={{ studioNonFocusable: true }}>
      <NikuoBike headlight={false} lean={lean} rider={false} />
    </group>
  )
}
