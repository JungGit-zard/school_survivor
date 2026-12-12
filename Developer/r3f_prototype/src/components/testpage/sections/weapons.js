// 무기 · 레벨업 · 성장 버튼(P3). 무기·카드·패시브·영구 강화·보스 패시브 카탈로그에서 만든다 — 새 무기·카드가 생기면 버튼도 생긴다.
// 목록 버튼(kind 'run')은 스테이지 1 샌드박스 판을 열고 바로 그 상태로 만든다. 판 안 버튼(inRun)은 테스트 패널에 보인다.
// 기준 계정은 메타가 없는 기본 계정(D1): 계정 해금 무기는 레벨업 화면에 안 나오므로 「받기」 버튼으로 쥐여 준다.
// 빌드(패시브·영구 강화·보스 패시브)는 그 판에만 걸린다 — 「다시 시작」하면 기본으로 돌아간다(버튼을 다시 누른다).
import { UPGRADES } from '../../HUD.jsx'
import { UPGRADE_EFFECTS } from '../../../lib/upgrades.js'
import { WEAPON_CATALOG, getAllWeaponIds } from '../../../lib/weaponCatalog.js'
import { PASSIVE_CATALOG } from '../../../lib/passiveCatalog.js'
import { WEAPON_PERMANENT_UPGRADE_PLANS } from '../../../lib/weaponPermanentUpgrades.js'
import { BOSS_PASSIVE_ITEMS } from '../../../lib/bossPassiveItems.js'
import { requestQaSpawn } from '../../../lib/qaTestBridge.js'
import { useGameStore } from '../../../store/useGameStore.js'
import {
  QA_MAX_WEAPON_LEVEL, applyCardNow, canShowInLevelupScreen, dropButton, dropLunch, dropTextbooks, faintInucon,
  grantAllWeapons, grantWeapon, levelUpTimes, maxWeapon, openLevelupWith, openWeaponReplacement, setPlayerLevel,
} from '../../../lib/qaLevelup.js'

const S = 'weapons'
const STAGE = 'stage1'
const wName = (id) => WEAPON_CATALOG[id]?.label ?? id

const SUFFIX = [[/Damage$/, '피해'], [/Power$/, '위력'], [/Cooldown$/, '대기시간']]
export function cardLabel(upgrade) {
  if (upgrade.label) return upgrade.label
  const weapon = UPGRADE_EFFECTS[upgrade.key]?.weapon
  const suffix = SUFFIX.find(([re]) => re.test(upgrade.key))?.[1] ?? upgrade.key
  return `${wName(weapon)} ${suffix}`
}

// 판 안 버튼 결과: true면 알림, 문자열이면 그 이유를 보여 준다, false는 패널이 「샌드박스 판이 아님」으로 알린다.
function report(ctx, result, okText) {
  if (result === false) return false
  if (typeof result === 'string') ctx.toast(result)
  else if (okText) ctx.toast(okText)
  return true
}

// 샌드박스 판 안에서 실패하면 그 이유를 보여 준다(샌드박스가 아니면 false 그대로).
const orWhy = (fn, reason) => () => {
  const result = fn()
  return result === false && useGameStore.getState().qaSandboxRun === true ? reason : result
}

const run = (id, group, ko, opts = {}, then) => ({ id, section: S, group, ko, kind: 'run', run: { stageId: STAGE, ...opts }, ...(then ? { then } : {}) })
const inRun = (id, group, ko, fn, okText) => ({
  id, section: S, group, ko, kind: 'action', inRun: true, action: (ctx) => report(ctx, fn(ctx), okText),
})

// 스타링크 추락은 판 화면의 Starlink 무기가 듣는 창 이벤트다. 무기 컴포넌트는 판 화면 청크에 있어 늦게 읽는다.
function crashStarlinkSoon(delayMs = 0) {
  const fire = () => {
    if (useGameStore.getState().qaSandboxRun !== true) return
    import('../../Weapons/Starlink.jsx').then((m) => m.dispatchStarlinkCheatCrash())
  }
  if (delayMs > 0) setTimeout(fire, delayMs)
  else fire()
  return true
}

const weaponIds = getAllWeaponIds()
const showableCards = UPGRADES.filter((u) => canShowInLevelupScreen(u.key))
const lockedAcquireCards = UPGRADES.filter((u) => UPGRADE_EFFECTS[u.key]?.kind === 'acquire' && !canShowInLevelupScreen(u.key))
const passiveIds = Object.keys(PASSIVE_CATALOG)
const allPassives = (level) => Object.fromEntries(passiveIds.map((id) => [id, level === 'max' ? PASSIVE_CATALOG[id].maxLevel : level]))

export default [
  {
    id: 'w-build-note', section: S, group: '안내', ko: '무기·빌드 버튼 안내', kind: 'note',
    reason: '목록 버튼은 스테이지 1 판을 새로 열고 그 상태로 만듭니다(무적 켬). 기준은 메타 없는 기본 계정입니다. '
      + '패시브·영구 강화·보스 패시브 프리셋은 그 판에만 걸리고 「다시 시작」하면 기본으로 돌아갑니다. '
      + '판 안 버튼(무기 받기 Lv·카드 바로 적용·떨구기)은 왼쪽 위 「테스트」 패널에 있습니다.',
  },

  // ── 무기 전부 / 하나 만렙 ──
  run('w-all:max-all', '무기 전부', '모든 무기 만렙으로 시작 (10칸 무시)', {}, () => grantAllWeapons()),
  run('w-all:max-10', '무기 전부', '무기 10개 만렙으로 시작', {}, () => grantAllWeapons({ limit: 10 })),
  ...weaponIds.map((id) => run(`w-max:${id}`, '무기 하나 만렙으로 시작', `${wName(id)} 만렙`, {}, () => maxWeapon(id))),

  // ── 레벨업 화면 ──
  run('w-levelup:start', '레벨업 화면', '레벨업 화면으로 시작', {}, () => levelUpTimes(1)),
  run('w-levelup:start-10', '레벨업 화면', '레벨업 10번 쌓고 시작', {}, () => levelUpTimes(10)),
  run('w-level:start-8', '레벨업 화면', '플레이어 레벨 8로 시작', {}, () => setPlayerLevel(8)),
  run('w-replace', '레벨업 화면', '무기 10개 꽉 참 → 교체 창', {}, () => openWeaponReplacement()),
  run('w-combo:hanako', '조합 카드', '하나코 카드 등장 (치비코 보유)', {}, () => openLevelupWith('acquireHanako')),
  run('w-combo:bikitty', '조합 카드', '바이키티 카드 등장 (커터칼 + Lv6)', {}, () => openLevelupWith('acquireBikittyCutter')),
  run('w-combo:lineDraw', '조합 카드', '선긋기 카드 등장 (자 + 커터칼 + Lv8)', {}, () => openLevelupWith('acquireLineDraw')),
  ...showableCards.map((u) => run(`w-card-screen:${u.key}`, '카드로 레벨업 화면', `「${cardLabel(u)}」 카드로 레벨업`, {}, () => openLevelupWith(u.key))),
  ...lockedAcquireCards.map((u) => ({
    id: `w-card-screen:${u.key}`, section: S, group: '카드로 레벨업 화면', ko: `「${cardLabel(u)}」 카드로 레벨업`, kind: 'run', badge: '불가',
    reason: '계정 해금 무기의 획득 카드라 메타 없는 테스트 계정의 레벨업 화면에는 나오지 않습니다. 「무기 하나 만렙」이나 판 안 「받기」 버튼을 쓰세요.',
  })),

  // ── 특수 무기 ──
  run('w-starlink', '특수 무기', '스타링크 받고 시작 (3초 뒤 위성 추락)', {}, () => { grantWeapon('starlink', 1); crashStarlinkSoon(3000) }),
  run('w-inucon', '특수 무기', '이누콘 기절로 시작 (35초 뒤 복귀)', {}, () => faintInucon()),
  run('w-hanako', '특수 무기', '하나코 + 체력 50%로 시작 (회복 확인)', {}, (a) => { grantWeapon('chibiko', 1); grantWeapon('hanako', 1); a.setHpRatio(0.5) }),

  // ── 빌드 프리셋 (그 판에만) ──
  run('w-passive:all-0', '패시브 레벨 프리셋', '패시브 전부 0 (기본)', { build: { passiveLevels: allPassives(0) } }),
  run('w-passive:all-5', '패시브 레벨 프리셋', '패시브 전부 5', { build: { passiveLevels: allPassives(5) } }),
  run('w-passive:all-max', '패시브 레벨 프리셋', '패시브 전부 최대', { build: { passiveLevels: 'max' } }),
  ...passiveIds.map((id) => run(`w-passive:${id}`, '패시브 레벨 프리셋', `${PASSIVE_CATALOG[id].label} 최대 (Lv${PASSIVE_CATALOG[id].maxLevel})`, { build: { passiveLevels: { [id]: 'max' } } })),
  run('w-perm:all-5', '무기 영구강화 프리셋', '영구 강화 전 무기 5 + 무기 전부', { build: { permanentLevels: 5 } }, () => grantAllWeapons({ level: 1 })),
  run('w-perm:all-10', '무기 영구강화 프리셋', '영구 강화 전 무기 10 + 무기 전부', { build: { permanentLevels: 10 } }, () => grantAllWeapons({ level: 1 })),
  ...Object.keys(WEAPON_PERMANENT_UPGRADE_PLANS).map((id) => run(`w-perm:${id}`, '무기 영구강화 프리셋', `${wName(id)} 영구 10 + 만렙`, { build: { permanentLevels: { [id]: 10 } } }, () => maxWeapon(id))),
  run('w-bosspassive:all', '보스 패시브', '보스 패시브 6종 켜기 + 해당 무기 전부', { build: { bossPassives: 'all' } }, () => {
    for (const item of Object.values(BOSS_PASSIVE_ITEMS)) for (const id of item.weaponIds) grantWeapon(id, 1)
  }),
  ...Object.values(BOSS_PASSIVE_ITEMS).map((item) => run(`w-bosspassive:${item.id}`, '보스 패시브', `${item.bossId} ${item.name} (${item.weaponIds.map(wName).join('·')})`, { build: { bossPassives: [item.id] } }, () => {
    for (const id of item.weaponIds) grantWeapon(id, 1)
  })),

  // ── 무기 도감 (보기 전용) ──
  {
    id: 'w-encyclopedia', section: S, group: '무기 도감', ko: '무기 도감 열기', kind: 'view', badge: '보기 전용', resultTarget: 'weaponEncyclopedia',
    view: () => import('../../WeaponModal.jsx'), props: { recordsStatus: 'ready', playerRecords: {} },
  },
  ...weaponIds.map((id) => ({
    id: `w-encyclopedia:${id}`, section: S, group: '무기 도감', ko: `도감: ${wName(id)}`, kind: 'view', badge: '보기 전용',
    view: () => import('../../WeaponModal.jsx'), props: { initialWeaponId: id, recordsStatus: 'ready', playerRecords: {} },
  })),

  // ── 판 안 (테스트 패널) ──
  inRun('w-levelup:+1', '레벨업', '레벨업 화면 바로 (+1)', () => levelUpTimes(1)),
  inRun('w-levelup:+10', '레벨업', '레벨업 +10', () => levelUpTimes(10)),
  ...[5, 8, 10, 20].map((n) => inRun(`w-level:${n}`, '레벨업', `플레이어 레벨 ${n}으로 (화면 없이)`, () => setPlayerLevel(n), `레벨 ${n}`)),
  inRun('w-replace:now', '레벨업', '무기 10개 꽉 참 → 교체 창', orWhy(openWeaponReplacement, '이미 무기가 10개를 넘었거나 하나코를 쥐고 있습니다. 판을 다시 시작하세요.')),
  inRun('w-all:now-all', '무기 전부', '모든 무기 만렙 (10칸 무시)', () => grantAllWeapons(), '모든 무기 만렙'),
  inRun('w-all:now-10', '무기 전부', '무기 10개까지 만렙', () => grantAllWeapons({ limit: 10 }), '무기 10개 만렙'),
  inRun('w-starlink:now', '특수 무기', '스타링크 위성 추락 지금', () => { const ok = grantWeapon('starlink', 1); return ok && crashStarlinkSoon(400) }),
  inRun('w-inucon:faint', '특수 무기', '이누콘 기절 (35초 뒤 복귀)', () => faintInucon(), '이누콘 기절'),
  inRun('w-hanako:now', '특수 무기', '하나코 받고 체력 50%', (ctx) => grantWeapon('chibiko', 1) && grantWeapon('hanako', 1) && ctx.actions.setHpRatio(0.5), '20초 안에 하나코가 회복합니다'),
  ...[10, 30].map((n) => inRun(`w-pack:${n}`, '시험용 좀비', `좀비 ${n}마리 둘러싸기`, () => requestQaSpawn({ kind: 'enemy', type: 'E01', count: n, placement: 'ring' }))),
  inRun('w-chest:e08', '시험용 좀비', '코인 좀비(E08) 부르기 — 보물상자 대신', () => requestQaSpawn({ kind: 'enemy', type: 'E08', count: 1, placement: 'near' })),
  inRun('w-chest:doge', '시험용 좀비', '도지 코인 부르기 — 보물상자 대신', () => requestQaSpawn({ kind: 'doge' })),
  inRun('w-drop:textbook', '떨구기', '교과서 3권 떨구기', orWhy(() => dropTextbooks(3), '교과서를 받을 판 화면이 아직 없습니다')),
  inRun('w-drop:lunch', '떨구기', '급식(우유·밥) 떨구기', () => dropLunch()),
  inRun('w-drop:button', '떨구기', '단추 하나 떨구기 (저장 안 됨)', orWhy(dropButton, '이번 스테이지 단추 상한(30)에 닿았습니다')),
  ...weaponIds.flatMap((id) => Array.from({ length: QA_MAX_WEAPON_LEVEL }, (_, i) => i + 1).map((lv) => inRun(
    `w-grant:${id}:${lv}`, `받기: ${wName(id)}`, `${wName(id)} ${lv === QA_MAX_WEAPON_LEVEL ? '만렙' : `Lv${lv}`}`, () => grantWeapon(id, lv), `${wName(id)} Lv${lv}까지`,
  ))),
  ...UPGRADES.map((u) => inRun(`w-card:${u.key}`, `카드 바로 적용: ${UPGRADE_EFFECTS[u.key]?.weapon ? wName(UPGRADE_EFFECTS[u.key].weapon) : '로자리'}`, cardLabel(u), () => applyCardNow(u.key), `${cardLabel(u)} 적용`)),
]
