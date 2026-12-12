// 시즌 이벤트(날짜) 버튼(P1, 2026-12-12). 산타 좀비는 소환 요청으로 날짜와 상관없이 나온다.
// 자연 등장(표의 산타 행)과 스테이지 장식은 실제 날짜가 기간 안일 때만 보인다 — 기간이 지나면 회색 「불가」와 이유가 뜬다.
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { SANTA_RUNTIME_EVENTS, SANTA_SLEIGH_TYPE, SANTA_TYPES, getSantaRuntimeEvents, isSantaEventActive } from '../../../lib/santaEvent.js'
import { CHRISTMAS_DECOR_STAGE_IDS, isChristmasSeason } from '../../../lib/christmasSeason.js'
import { requestQaSpawn } from '../../../lib/qaTestBridge.js'
import { mmss, stageNo, zombieName } from './enemies.js'

const S = 'seasonal'
const OUT_OF_SEASON = '크리스마스 기간(실제 날짜 12-25까지)이 지나 지금은 자연 등장·장식이 꺼져 있습니다. 날짜 바꾸기는 다음 버전입니다. 산타 좀비 자체는 위 「바로」 버튼으로 언제든 나옵니다.'

// 산타 행은 스테이지 1~6 표 끝에 붙는다. 스1 표 기준으로 회차마다 3초 전부터 시작한다.
const santaRows = getSantaRuntimeEvents('stage1')
const inSeason = isSantaEventActive() && santaRows.length > 0

export default [
  ...SANTA_TYPES.map((type) => ({
    id: `se-santa:${type}`, section: S, group: '산타 좀비', ko: `${zombieName(type)} 바로 (스1 빈 경기장)`, kind: 'run',
    run: { stageId: 'stage1', arenaEmpty: true },
    then: () => { requestQaSpawn(type === SANTA_SLEIGH_TYPE ? { kind: 'formation', name: 'santaSleigh' } : { kind: 'enemy', type, count: 1 }) },
  })),
  ...SANTA_RUNTIME_EVENTS.map((evt) => ({
    id: `se-santa:${evt.type}:${evt.sec}`, section: S, group: '산타 좀비', ko: `스1 ${zombieName(evt.type)} 자연 등장 (${mmss(evt.sec)})`, kind: 'run',
    ...(inSeason ? {} : { badge: '불가', reason: OUT_OF_SEASON }),
    run: { stageId: 'stage1', startSec: Math.max(0, evt.sec - 3) },
  })),
  ...CHRISTMAS_DECOR_STAGE_IDS.filter((stageId) => Object.hasOwn(STAGE_CONFIGS, stageId)).map((stageId) => ({
    id: `se-decor:${stageId}`, section: S, group: '스테이지 장식', ko: `${stageNo(stageId)} 트리·선물·눈사람 + 눈`, kind: 'run',
    ...(isChristmasSeason() ? {} : { badge: '불가', reason: OUT_OF_SEASON }),
    run: { stageId, arenaEmpty: true },
  })),
]
