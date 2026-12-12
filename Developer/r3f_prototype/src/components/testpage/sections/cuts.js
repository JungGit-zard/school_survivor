// 컷신 · 스토리 · 탈것 · 특수 모드 — P4 패키지가 이 파일을 채운다. P0이 다른 세션 작업 두 개를 먼저 넣어 둔다.
export default [
  {
    // 3d_work 91d4110f: 스토어 startQaBusRampage()(샌드박스 — 저장·기록·랭킹·GA4 없음).
    id: 'c-bus-rampage', section: 'cuts-rides', group: '특수 모드', ko: '스8 버스 판 바로 시작', kind: 'run',
    start: (actions) => actions.startBusRampageRun(),
  },
  {
    id: 'c-s5-bike', section: 'cuts-rides', group: '특수 모드', ko: '스5 뒤 바이크 레이스 구간', kind: 'run', badge: '준비중',
    reason: '다른 세션(ezs-bike)의 스5 바이크 구간이 아직 트렁크에 없습니다. 들어오면 이 버튼이 켜집니다.',
  },
]
