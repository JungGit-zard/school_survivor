// @vitest-environment jsdom
// 진입 예열 일반성 감시(2026-12-20 Terry: "모든 장치는 다른 스테이지를 몇개를 더하더라도 통용될 수 있는 일반성을 가지는 방법론적 성격을 가져야한다").
//
// 데이터에 있는 모든 스테이지(초안 9·10 포함, 새 스테이지는 자동으로)를 돈다:
//  1. 그 스테이지 데이터에 나오는 모든 보스(스테이지 보스·스폰 표의 보스·소환 보스)가 예열 프로필에 있고, 얼굴 정의가 있고, 보스 비주얼 예열이 골라진다.
//  2. 그 스테이지 곡과 판 도중 바뀌는 곡(데이터 clearBonusRound의 보드 곡)이 진입 미리 받기 목록에 있다.
//  3. 등록된 모든 예열 중 when이 그 스테이지 데이터에 해당하는 것은 전부 골라진다(데이터를 따로 읽어 맞춰 본다).
//  4. 그 스테이지 데이터가 적은 판 위 컷(storyCuts)마다 장면 표(storyCutScenes.jsx)에 장면이 있고, 그 컷을 고르는 예열 등록이 골라진다.
// 그리고 게임 청크(GameCanvas.jsx에서 import·import.meta.glob·동적 import로 닿는 모든 파일)를 훑어, 재질(툰 외 재질·셰이더·인스턴스 풀)을
// 만드는 파일은 registerPrewarm을 부르거나 아래 면제 표에 이유가 있어야 한다(손으로 쓴 파일 모양 목록 없음 — 새 파일은 자동으로 훑인다).
// 등록 파일은 게임 청크에서 정적으로 닿아야 한다(안 닿으면 등록이 실행되지 않는다).
// 마지막 블록은 감시가 진짜 실패하는지 데이터·등록·소스를 일부러 빼서 확인한다.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS } from '../../lib/stageConfig.js'
import { EXPANSION_BOSSES, getExpansionStageHazards, isExpansionStage } from '../../lib/expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from '../../lib/stage5ViceBoss.js'
import { getRuntimeSpawnEventsForStage, isBossType } from '../../lib/burstEvents.js'
import { getDefaultWavePhases } from '../../lib/waveTimelines.js'
import { getStageRotationRoster } from '../../lib/stageRosterRotation.js'
import { getSantaRuntimeEvents } from '../../lib/santaEvent.js'
import { getAllWeaponIds } from '../../lib/weaponCatalog.js'
import { getMiniBossVisual } from '../../lib/miniBossRoster.js'
import { getStageRunProfile } from '../../lib/stageRunProfile.js'
import { getRegisteredPrewarms, selectStagePrewarms } from '../../lib/runtimePrewarm.js'
import { getStageEntryRunAssetPlan } from '../../lib/stageEntryRunAssets.js'
import { getStageBgmUrl } from '../Stage1Bgm.jsx'
import { BOSS_PROCEDURAL_FACE_SPECS } from '../BossProceduralFace.jsx'
import { BONUS_ROUND_SCENES, STORY_CUT_SCENES } from '../storyCutScenes.jsx'
import { getStageClearBonusRound } from '../../lib/stageConfig.js'
import { getStageQuestDefinitions } from '../../lib/quests.js'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const rel = (abs) => relative(SRC, abs).replaceAll('\\', '/')
const read = (relPath) => readFileSync(join(SRC, relPath), 'utf8')
const DATE = new Date('2026-12-20T12:00:00+09:00') // 계절 좀비가 나오는 날 — 가장 많은 것이 나오는 조건
const STAGE_IDS = Object.keys(STAGE_CONFIGS)

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(abs))
    else if (/\.(js|jsx)$/.test(entry.name) && !/\.test\.(js|jsx)$/.test(entry.name)) out.push(abs)
  }
  return out
}
const SOURCE_FILES = walk(SRC).map(rel)
const REGISTERING_FILES = SOURCE_FILES.filter((f) => f !== 'lib/runtimePrewarm.js' && /\bregisterPrewarm\(\{/.test(read(f)))

// 등록 모듈을 전부 불러 레지스트리를 채운다(게임에서는 GameCanvas 청크의 정적 import가 같은 일을 한다 — 아래 도달성 검사).
const HERE = dirname(fileURLToPath(import.meta.url))
const LOADERS = Object.fromEntries(Object.entries(import.meta.glob(['../../**/*.{js,jsx}', '!../../**/*.test.{js,jsx}'])).map(([key, load]) => [rel(resolve(HERE, key)), load]))
beforeAll(async () => {
  for (const file of REGISTERING_FILES) {
    const loader = LOADERS[file]
    if (!loader) throw new Error(`no loader for ${file}`)
    await loader()
  }
}, 120000)

// ── 스테이지 데이터를 직접 읽는 기대값(프로필을 믿지 않고 따로 계산한다) ─────────────────────
const bossDef = (type) => EXPANSION_BOSSES[type] ?? AUTHORED_ATTACK_BOSSES[type] ?? null
function rawStage(stageId) {
  const config = STAGE_CONFIGS[stageId]
  const events = getRuntimeSpawnEventsForStage(stageId) ?? []
  const bosses = new Set([config.bossType])
  for (const evt of events) for (const t of [evt.type, ...(evt.mixedTypes ?? [])]) if (isBossType(t)) bosses.add(t)
  for (const b of [...bosses]) {
    const s = bossDef(b)?.summon
    for (const t of [s?.type, ...(s?.types ?? [])]) if (t && isBossType(t)) bosses.add(t)
  }
  const specials = new Set()
  for (const b of bosses) for (const p of bossDef(b)?.patterns ?? []) if (p?.special) specials.add(p.special)
  const features = new Set()
  if (Number.isFinite(config.matildaSec)) features.add('matilda')
  if (Number.isFinite(config.escapePortalSec)) features.add('escapePortal')
  for (const h of [config.busHazard, config.flashSale, config.popCannon, ...getExpansionStageHazards(stageId)]) if (h?.id) features.add(h.id)
  if (config.clearBonusRound?.id) features.add(config.clearBonusRound.id)
  if (getStageQuestDefinitions(stageId).length > 0) features.add('quests')
  // 60초 춤추는 도지(→ 보물상자)는 확장 스테이지(자기 이벤트 표)가 아닌 판에서만 돈다(Enemies.jsx 스폰 게이트).
  if (!isExpansionStage(stageId)) features.add('dancingDoge')
  // 로스터 = 프로필과 같은 입력(스폰 표·웨이브 가중치·로스터 순환·계절 좀비·데이터 enemyIds·chiefId·보스 소환)을 따로 읽는다.
  const enemyTypes = new Set()
  const addEnemy = (t) => { if (typeof t === 'string' && t && !isBossType(t)) enemyTypes.add(t) }
  for (const evt of events) for (const t of [evt.type, ...(evt.mixedTypes ?? [])]) addEnemy(t)
  for (const phase of getDefaultWavePhases(stageId) ?? []) for (const t of Object.keys(phase?.weights ?? {})) addEnemy(t)
  for (const t of getStageRotationRoster(stageId) ?? []) addEnemy(t)
  for (const evt of getSantaRuntimeEvents(stageId, DATE) ?? []) for (const t of [evt?.type, ...(evt?.mixedTypes ?? [])]) addEnemy(t)
  for (const t of config.enemyIds ?? []) addEnemy(t)
  addEnemy(config.chiefId)
  for (const b of bosses) { const s = bossDef(b)?.summon; for (const t of [s?.type, ...(s?.types ?? [])]) addEnemy(t) }
  const storyCuts = Array.isArray(config.storyCuts) ? [...config.storyCuts] : []
  return { config, bosses: [...bosses].filter(Boolean), specials: [...specials], features: [...features], enemyTypes: [...enemyTypes], weapons: getAllWeaponIds(), storyCuts }
}

function rawNeeds(when, raw) {
  if (when.always) return true
  const hit = (wanted, have) => (wanted === 'any' ? have.length > 0 : wanted.some((x) => have.includes(x)))
  return Boolean(
    (when.bosses && hit(when.bosses, raw.bosses))
    || (when.bossSpecials && hit(when.bossSpecials, raw.specials))
    || (when.weapons && hit(when.weapons, raw.weapons))
    || (when.features && hit(when.features, raw.features))
    || (when.enemyTypes && hit(when.enemyTypes, raw.enemyTypes))
    || (when.storyCuts && hit(when.storyCuts, raw.storyCuts)),
  )
}

/** 한 스테이지의 감시 결과(실패 문장 목록, 빈 배열 = 통과). profile·entries를 바꿔 넣으면 감시가 실패하는지 확인할 수 있다. */
function auditStage(stageId, { profile = getStageRunProfile(stageId, { date: DATE }), entries = getRegisteredPrewarms(), bgmUrls = getStageEntryRunAssetPlan(stageId).bgmUrls, cutScenes = STORY_CUT_SCENES } = {}) {
  const failures = []
  const raw = rawStage(stageId)
  const selected = selectStagePrewarms(profile, entries).map((e) => e.key)
  for (const boss of raw.bosses) {
    if (!profile.bossTypes.includes(boss)) failures.push(`${stageId}: boss ${boss} is in the stage data but not in the warm-up profile`)
    // 얼굴 셰이더가 있는 보스는 그 정의가 있어야 한다. 초안 스테이지 보스(B08·B09)는 아직 전용 얼굴이 없어 일반 ZombieMesh로 그려진다 —
    // 그래도 위 프로필 검사로 게임과 같은 EnemyVisual이 예열되므로, 얼굴이 생기면 그대로 덮인다. 공개 스테이지는 얼굴 정의가 필수다.
    if (VISIBLE_STAGE_IDS.includes(stageId) && !(BOSS_PROCEDURAL_FACE_SPECS[boss] || getMiniBossVisual(boss))) failures.push(`${stageId}: boss ${boss} has no face definition`)
  }
  if (raw.bosses.length > 0 && !selected.includes('stage-boss-visuals')) failures.push(`${stageId}: boss visual warm-up (stage-boss-visuals) not selected`)
  for (const type of raw.enemyTypes) if (!profile.enemyTypes.includes(type)) failures.push(`${stageId}: enemy ${type} is in the stage data but not in the warm-up profile`)
  const bgm = bgmUrls
  const tracks = [getStageBgmUrl(stageId)]
  if (raw.config.clearBonusRound?.boardStageId) tracks.push(getStageBgmUrl(raw.config.clearBonusRound.boardStageId))
  for (const url of tracks) if (!url || !bgm.includes(url)) failures.push(`${stageId}: track ${url} missing from the entry prefetch`)
  for (const entry of entries) {
    if (rawNeeds(entry.when, raw) && !selected.includes(entry.key)) failures.push(`${stageId}: ${entry.key} applies to the stage data but is not selected`)
  }
  // 판 위 컷: 장면 표에 장면이 있어야 마운트되고, 그 컷을 고르는 예열 등록이 골라져야 컷 재질·글자 텍스처가 진입 때 준비된다.
  for (const cut of raw.storyCuts) {
    if (typeof cutScenes[cut] !== 'function' && typeof cutScenes[cut] !== 'object') failures.push(`${stageId}: story cut ${cut} has no scene in storyCutScenes.jsx`)
    if (!profile.storyCuts?.includes(cut)) failures.push(`${stageId}: story cut ${cut} is in the stage data but not in the warm-up profile`)
    const owners = entries.filter((e) => Array.isArray(e.when.storyCuts) && e.when.storyCuts.includes(cut))
    if (!owners.some((e) => selected.includes(e.key))) failures.push(`${stageId}: story cut ${cut} has no selected warm-up registration (registerPrewarm when.storyCuts)`)
  }
  return failures
}

// ── 게임 청크 전체 훑기: 재질을 만드는 파일은 등록하거나 이유를 적는다 ─────────────────────────────────────
// 툰(toonMat)·외곽선 외의 재질, 셰이더, 인스턴스 풀을 만드는 코드.
const RUNTIME_MATERIAL = /new THREE\.(MeshBasic|MeshLambert|MeshStandard|MeshPhong|MeshPhysical|Shader|RawShader|Points|LineBasic|LineDashed|Sprite|MeshToon)Material\(|<(meshBasic|meshLambert|meshStandard|meshPhong|shader|meshToon|points|lineBasic|sprite)Material\b|createTemplateInstancePool\(|new THREE\.InstancedMesh\(/
// 면제 이유(분류). 진입 예열은 마운트된 장면 전체에 gl.compile을 건다(three r164 compile은 숨긴 메시도 훑는다) — 스테이지와 함께
// 마운트되는 것은 숨겨져 있어도 로딩 화면 뒤에서 컴파일된다.
const ENTRY = 'mounted with the stage from entry (unconditionally or by stage data) — in the scene, hidden or not, when the entry warm-up compiles'
const FACTORY = 'factory/helper only — its materials are made by the callers named here when they mount'
// 등록하지 않아도 되는 파일과 그 이유(새 면제는 이유와 함께 여기 적는다).
const EXEMPT = Object.freeze({
  'components/expansion/bossProps/B11.js': 'built at stage entry by ExpansionBossPropLayer (useLayoutEffect, boss chosen from stage data) — compiled by the entry warm-up',
  'components/expansion/bossProps/B12.js': 'built at stage entry by ExpansionBossPropLayer (useLayoutEffect, boss chosen from stage data) — compiled by the entry warm-up',
  'components/expansion/bossProps/schoolBossPropKit.js': 'factory only — B10.js and B05.js register its prewarm stubs',
  'components/expansion/expansionTelegraphs.js': 'fills use createGrowingTelegraphMaterial (telegraph-grow, every stage); the B10 stamp decal key is the boss-special-telegraphs decal stub (stamp_line special)',
  // 보스 몸·얼굴: 'stage-boss-visuals'(Enemy.jsx)가 데이터의 모든 보스 EnemyVisual을 숨겨 붙인다.
  'components/B10ViceBossMesh.jsx': "boss body/face drawn through EnemyVisual — warmed by 'stage-boss-visuals' for every boss in the stage data",
  'components/BossProceduralFace.jsx': "boss SDF face inside ZombieMesh — warmed by 'stage-boss-visuals' (EnemyVisual staticPose)",
  'components/MiniBossMesh.jsx': "boss body/face drawn through EnemyVisual — warmed by 'stage-boss-visuals'",
  // 스테이지와 함께 마운트(바닥·보드·소품·항상 붙는 레이어·인스턴스 풀).
  'components/B10StampDeathMark.jsx': `${ENTRY}: Stage5Environment (Floor)`,
  'components/BlockyZombieLayer.jsx': `${ENTRY}: GameCanvas, instanced pools at count 0`,
  'components/ChristmasDecor.jsx': `${ENTRY}: ChristmasGameplayLayer (GameCanvas, seasonal data), shared Santa materials`,
  'components/DamageNumbersLayer.jsx': `${ENTRY}: GameCanvas, one InstancedMesh built in useMemo`,
  'components/EnemyDeathCollapseLayer.jsx': `${ENTRY}: Enemies.jsx; fallback pieces covered by 'enemy-death-collapse-piece'`,
  'components/Floor.jsx': `${ENTRY}: Game.jsx (invisible collider planes)`,
  'components/KnockFlightDeathLayer.jsx': `${ENTRY}: GameCanvas, instanced pools at count 0`,
  'components/LongRopeLayer.jsx': `${ENTRY}: GameCanvas, rope InstancedMesh at count 0`,
  'components/MatildaKissDeathFx.jsx': `${ENTRY}: GameCanvas, heart/burst/flash meshes built in useMemo and hidden`,
  'components/MiniHumanLayer.jsx': `${ENTRY}: GameCanvas, built per look from the stage placements at mount`,
  'components/MiniZombieLayer.jsx': `${ENTRY}: GameCanvas, variants prebuilt plus its own empty prewarm mesh pair`,
  'components/PajamaGuardEffect.jsx': `${ENTRY}: Game.jsx, hidden meshes from createPajamaGuardFx in useMemo`,
  'components/PlayerMesh.jsx': `${ENTRY}: Player`,
  'components/PooledEnemyProjectileLayer.jsx': `${ENTRY}: GameCanvas, module-level body/outline InstancedMeshes`,
  'components/ProceduralFaceTestZombie.jsx': `${ENTRY}: face material for ProceduralFaceZombieLayer (GameCanvas, hidden slots present)`,
  'components/PurifiedStudentLayer.jsx': `${ENTRY}: GameCanvas, InstancedMeshes at count 0`,
  'components/RollingBallLayer.jsx': `${ENTRY}: GameCanvas, ball/cart InstancedMeshes at count 0`,
  'components/SantaZombieMeshes.jsx': `${ENTRY}: SantaZombieLayer (GameCanvas); flash uses the shared toon flash material`,
  'components/SlteraCar.jsx': `${ENTRY}: SlteraEvent on stages with slteraPass (stage data), hidden group present`,
  'components/SlteraTailTrail.jsx': `${ENTRY}: SlteraEvent on stages with slteraPass (stage data)`,
  'components/Stage5StaffroomDecor.jsx': `${ENTRY}: Stage5Environment (Floor)`,
  'components/StageObjects/StaffroomProps.jsx': `${ENTRY}: stage props (Stage5Environment)`,
  'components/StageObjects/Stage4CauldronGroundWarning.jsx': `${ENTRY}: PressureCauldron stage prop, hidden until boiling; fill also covered by telegraph-grow`,
  'components/StageObjects/Stage5CallLaneGroundWarning.jsx': `${ENTRY}: Stage5Environment, hidden until the call lane`,
  'components/TextureDecal.jsx': `${ENTRY}: Studio decals inside StudioTunedGroup items that mount with the stage`,
  'components/VillageBungeoppangStall.jsx': `${ENTRY}: Game.jsx, gated by the stage's stall data`,
  'components/VillageBusModel.jsx': `${ENTRY}: hidden in VillageBus (busHazard stages); hatch swaps covered by 'village-bus-warning'`,
  'components/Wave3bMotionLayer.jsx': `${ENTRY}: GameCanvas, streak/arm InstancedMeshes in useMemo`,
  'components/WaveRoleRingLayer.jsx': `${ENTRY}: GameCanvas, ring mesh in useMemo, hidden until used`,
  'components/ZombieInstanceLayer.jsx': `${ENTRY}: GameCanvas, every body/outline/cue/bar/accessory pool built at mount`,
  // 버스 판(보너스 판) 전용: BusRampageScene이 기사 컷 동안 숨겨 미리 만들고 자기 gl.compile로 컴파일한다.
  'components/CoastRunZombieLayer.jsx': 'bus round only — BusRampageScene prebuilds it hidden during the driver cut and compiles it there',
  'components/RampageBus.jsx': 'bus round only — BusRampageScene prebuilds it hidden during the driver cut and compiles it there',
  // 공장·도우미: 부르는 쪽이 마운트할 때 만든다.
  'components/NikuoBike.jsx': `${FACTORY}: SlteraEvent (hidden bike), VillageExitBike (board) — both mounted at entry`,
  'components/breakableStallHitFx.js': `${FACTORY}: ClassicCartStall, MarketBreakableStalls — stall mount at entry, bars/sparks hidden but present`,
  'components/expansion/bungeoppangClassicCartModel.js': `${FACTORY}: ClassicCartStall (entry), BusRampageStalls (bus round prebuild)`,
  'components/expansion/bungeoppangStallModel.js': `${FACTORY}: VillageBungeoppangStall, market vendors (entry), BusDriverModel/BusRampageStalls (bus round prebuild)`,
  'components/expansion/expansionEnvironment.js': `${FACTORY}: ExpansionStageEnvironment (Floor, entry)`,
  'components/expansion/expansionInstances.js': `${FACTORY}: ExpansionZombieInstanceLayer (GameCanvas, useMemo at entry)`,
  'components/expansion/marketPopCannonFx.js': `${FACTORY}: MarketPopCannonVisual (popCannon stage data), pools hidden at count 0 from entry`,
  'components/expansion/marketProps.js': `${FACTORY}: marketEnvironment (board, entry)`,
  'components/expansion/marketSigns.js': `${FACTORY}: marketProps/marketStallModel (board, entry)`,
  'components/expansion/marketStallEffects.js': `${FACTORY}: MarketBreakableStalls at mount, effect meshes hidden but present`,
  'components/expansion/schoolyardGround.js': `${FACTORY}: expansion boards' ground and props (entry); its textures are awaited by the entry loading (registerStageAssetLoader)`,
  'components/expansion/stage6FinishTape.js': `${FACTORY}: Stage6FinishTape (board with finishTape data, entry)`,
  'components/expansion/villageProps.js': `${FACTORY}: villageEnvironment (board, entry)`,
  'components/expansion/villageSigns.js': `${FACTORY}: village ground/props (board, entry)`,
  'components/zombieLookAccessories.js': `${FACTORY}: ZombieInstanceLayer, BlockyZombieLayer, expansionInstances at layer creation`,
  'lib/bungeoppangCartGeometry.js': `${FACTORY}: RollingBallLayer (GameCanvas, entry)`,
  'lib/heroSight.js': `${FACTORY}: HeroSight, which builds an empty stand-in mesh for the entry warm-up`,
  'lib/marketZombieFace.js': `${FACTORY}: MiniZombieLayer prebuild (entry)`,
  'lib/planarShadow.js': `${FACTORY}: StagePlanarShadows (always mounted), expansionInstances`,
  'lib/projectileZombieFace.js': `${FACTORY}: ZombieInstanceLayer (entry)`,
  'lib/projectileZombieShotGeometry.js': `${FACTORY}: PooledEnemyProjectileLayer (entry)`,
  'lib/stageFloorLightBake.js': `${FACTORY}: ClassroomFloor, IndoorFloorArt (entry); their unlit floor/wall/zone/decal programs are the 'indoor-floor-unlit' stubs registered in ClassroomFloor.jsx`,
  'lib/templateInstanceLayer.js': `${FACTORY}: stage props (KaykitProps), XpTextbook, crowd layers (entry)`,
  'lib/templateInstancePool.js': `${FACTORY}: Weapons/Pencil.jsx, Weapons/Tumbler.jsx — 'weapon-pool:*' registrations`,
  'lib/toon.js': `${FACTORY}: shared toon/outline caches everywhere; flash variants share program keys with the toon materials compiled at entry`,
  'lib/vfxRibbonTrail.js': `${FACTORY}: Weapons/PaperPlane.jsx (hidden ribbon mounted at entry)`,
  'lib/vfxShaders.js': `${FACTORY}: BurstVfxLayer, DamageNumbersLayer, PajamaGuardEffect (entry) and weapon layers (own registrations)`,
  'components/expansion/Stage6StrangerStudent.jsx': 'drawn only inside the Stage 6 story cut; its face/slash materials are warmed by the story-cut registration in Stage6StoryScene.jsx (storyCuts data)',
})
// 알려진 빈틈: 판 도중 처음 그려질 수 있는데 아직 예열 등록이 없다(2026-12-21 감사). 고치면 여기서 지운다 — 등록이 생기면 아래 검사가
// "더 이상 빈틈이 아니다"로 실패해 목록이 낡지 않게 한다. 실행 중 감지기(lateLoadDetector)·쓸기(late-load-sweep)가 실제로 잡는다.
const KNOWN_GAPS = Object.freeze({})

// 게임 청크에서 닿는 파일(상대 경로만): 정적 import·export from, import.meta.glob 패턴, dynamic: true면 import('./x')도.
// import.meta.glob 인자(문자열 또는 배열, '!'는 제외 패턴) → 맞는 원본 파일.
function globMatches(fromRel, arg) {
  const patterns = [...arg.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1])
  const esc = (t) => t.replace(/[.+^$()|[\]\\]/g, '\\$&')
  const toRe = (pattern) => new RegExp(`^${rel(join(SRC, dirname(fromRel), pattern)).split(/(\*\*\/|\*|\{[^}]*\})/).map((part) => (
    part === '**/' ? '(?:.*/)?' : part === '*' ? '[^/]*' : part.startsWith('{') ? `(?:${part.slice(1, -1).split(',').map(esc).join('|')})` : esc(part)
  )).join('')}$`)
  const include = patterns.filter((p) => !p.startsWith('!')).map(toRe)
  const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => toRe(p.slice(1)))
  return SOURCE_FILES.filter((f) => include.some((re) => re.test(f)) && !exclude.some((re) => re.test(f)))
}

function reachableFrom(rootRel, { dynamic = false } = {}) {
  const seen = new Set()
  const queue = [rootRel]
  const resolveImport = (fromRel, spec) => {
    const base = join(SRC, dirname(fromRel), spec)
    for (const cand of [base, `${base}.js`, `${base}.jsx`, join(base, 'index.js')]) if (existsSync(cand) && /\.(js|jsx)$/.test(cand)) return rel(cand)
    return null
  }
  while (queue.length) {
    const file = queue.shift()
    if (seen.has(file)) continue
    seen.add(file)
    const src = read(file)
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s*['"](\.[^'"]+)['"]/g)) {
      const target = resolveImport(file, m[1] ?? m[2])
      if (target && !seen.has(target)) queue.push(target)
    }
    // import.meta.glob은 빌드 때 정적 import(eager) 또는 늦은 청크(기본)가 된다. eager만 정적으로 친다.
    for (const m of src.matchAll(/import\.meta\.glob\(\s*(\[[^\]]*\]|['"][^'"]+['"])\s*(,\s*\{[^}]*\})?/g)) {
      if (!dynamic && !/eager\s*:\s*true/.test(m[2] ?? '')) continue
      for (const target of globMatches(file, m[1])) if (!seen.has(target)) queue.push(target)
    }
    if (dynamic) {
      for (const m of src.matchAll(/\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
        const target = resolveImport(file, m[1])
        if (target && !seen.has(target)) queue.push(target)
      }
    }
  }
  return seen
}

const GAME_CHUNK = [...reachableFrom('components/GameCanvas.jsx', { dynamic: true })]

function scanEffectSources(readSource = read, files = GAME_CHUNK) {
  const failures = []
  for (const file of files) {
    const src = readSource(file)
    if (!RUNTIME_MATERIAL.test(src)) continue
    if (/\bregisterPrewarm\(\{/.test(src) || EXEMPT[file] || KNOWN_GAPS[file]) continue
    failures.push(`${file}: creates runtime materials but has no registerPrewarm entry`)
  }
  return failures
}

// ── 게임 청크 전체: 프레임·이벤트 콜백 안에서 재질을 만드는 곳 ─────────────────────────────────────
// 위 파일 모양 훑기는 정해진 이펙트 파일만 본다. 여기서는 GameCanvas.jsx에서 닿는 모든 파일을 보되, 오탐이 거의 없는 좁은 모양만 잡는다:
// useFrame·usePlayingFrame·addEventListener·setTimeout·setInterval·requestAnimationFrame·subscribe 콜백, JSX on*={…} 처리기 본문 안의
// 재질/InstancedMesh 생성자. 그런 재질은 판 도중 처음 그려질 때 컴파일된다 — 콜백 밖(모듈 싱글턴·useMemo)에서 한 번 만들고 registerPrewarm 한다.
// 도우미 함수를 거쳐 만드는 경우·조건부 마운트(JSX 재질)는 여기서 못 본다 — 그건 실행 중 감지기(lib/lateLoadDetector.js)와
// 쓸기(scripts/qa/late-load-sweep.mjs)가 잡는다.
const CALLBACK_OPENERS = /\b(useFrame|usePlayingFrame|addEventListener|setTimeout|setInterval|requestAnimationFrame|subscribe)\s*\(|\bon[A-Z]\w*=\{/g
const CALLBACK_MATERIAL = /new THREE\.(MeshBasic|MeshLambert|MeshStandard|MeshPhong|MeshPhysical|Shader|RawShader|Points|LineBasic|LineDashed|Sprite|MeshToon)Material\(|new THREE\.InstancedMesh\(|\b(toonMat|outlineMat)\(/g
// 이유 있는 예외(지금은 없다 — 새 예외는 이유와 함께 'file:line' 키로).
const CALLBACK_EXEMPT = Object.freeze({})

// 여는 괄호(또는 중괄호) 위치에서 짝이 맞는 닫는 위치. 문자열·주석은 건너뛴다.
function matchingClose(src, open) {
  const pairs = { '(': ')', '{': '}' }
  const close = pairs[src[open]]
  let depth = 0
  let quote = null
  for (let i = open; i < src.length; i += 1) {
    const c = src[i]
    if (quote) {
      if (c === '\\') { i += 1; continue }
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue }
    if (c === '/' && src[i + 1] === '/') { const nl = src.indexOf('\n', i); if (nl < 0) return src.length; i = nl; continue }
    if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); if (end < 0) return src.length; i = end + 1; continue }
    if (c === src[open]) depth += 1
    else if (c === close) { depth -= 1; if (depth === 0) return i }
  }
  return src.length
}

function scanCallbackMaterials(files, readSource = read) {
  const failures = []
  for (const file of files) {
    const src = readSource(file)
    if (!/Material\(|InstancedMesh\(|toonMat\(|outlineMat\(/.test(src)) continue
    for (const call of src.matchAll(CALLBACK_OPENERS)) {
      const open = call.index + call[0].length - 1
      const body = src.slice(open, matchingClose(src, open))
      for (const hit of body.matchAll(CALLBACK_MATERIAL)) {
        const line = src.slice(0, open + hit.index).split('\n').length
        if (CALLBACK_EXEMPT[`${file}:${line}`]) continue
        failures.push(`${file}:${line}: ${call[1] ?? call[0].slice(0, -2)} callback creates ${hit[0].replace(/\($/, '')} — create it once outside the callback and registerPrewarm it`)
      }
    }
  }
  return failures
}

describe('stage entry warm-up is derived from stage data for every stage', () => {
  it('stage registry includes the drafts and every stage profile is built from data', () => {
    expect(STAGE_IDS).toEqual(expect.arrayContaining(['stage1', 'stage8', 'stage9', 'stage10']))
    for (const id of STAGE_IDS) expect(getStageRunProfile(id, { date: DATE }).known).toBe(true)
  })

  it.each(STAGE_IDS)('%s: bosses + faces, music, and every applicable registered entry are covered', (stageId) => {
    expect(auditStage(stageId)).toEqual([])
  })

  it('every clear bonus round in the stage data has a scene that GameCanvas mounts from stage entry and tags for the alternate-view warm-up', () => {
    const missing = STAGE_IDS.map((id) => getStageClearBonusRound(id)?.id).filter((id) => id && !BONUS_ROUND_SCENES[id])
    expect(missing).toEqual([])
    const canvas = readFileSync(resolve(HERE, '../GameCanvas.jsx'), 'utf8')
    expect(canvas).toMatch(/getStageClearBonusRound\(state\.currentStageId\)/)
    expect(canvas).toMatch(/BONUS_ROUND_SCENES\[bonusRoundId\]/)
    expect(readFileSync(resolve(HERE, '../BusRampageScene.jsx'), 'utf8')).toMatch(/entryView: 'busRampage'/)
  })

  it('every registration names things that exist in the data (no entry that can never be selected)', () => {
    const all = STAGE_IDS.map(rawStage)
    const union = (k) => new Set(all.flatMap((r) => r[k]))
    const bosses = union('bosses'); const specials = union('specials'); const features = union('features'); const enemies = union('enemyTypes'); const cuts = union('storyCuts')
    const weapons = new Set(getAllWeaponIds())
    const bad = []
    for (const { key, when } of getRegisteredPrewarms()) {
      for (const b of Array.isArray(when.bosses) ? when.bosses : []) if (!bosses.has(b)) bad.push(`${key}: boss ${b}`)
      for (const s of Array.isArray(when.bossSpecials) ? when.bossSpecials : []) if (!specials.has(s)) bad.push(`${key}: special ${s}`)
      for (const w of when.weapons ?? []) if (!weapons.has(w)) bad.push(`${key}: weapon ${w}`)
      for (const f of when.features ?? []) if (!features.has(f)) bad.push(`${key}: feature ${f}`)
      for (const e of when.enemyTypes ?? []) if (!enemies.has(e)) bad.push(`${key}: enemy ${e}`)
      for (const c of when.storyCuts ?? []) if (!cuts.has(c)) bad.push(`${key}: story cut ${c}`)
    }
    expect(bad).toEqual([])
    expect(getRegisteredPrewarms().length).toBeGreaterThanOrEqual(REGISTERING_FILES.length)
  })

  // 2026-12-22: 호명 말풍선 글자 텍스처가 첫 호명 순간 판 도중 GPU에 올라갔다(late-load 기록).
  it('the B02 roll-call label texture is warmed up on every stage whose data has B02', () => {
    const withB02 = STAGE_IDS.filter((id) => getStageRunProfile(id, { date: DATE }).bossTypes.includes('B02'))
    expect(withB02).toContain('stage2')
    for (const id of withB02) expect(selectStagePrewarms(getStageRunProfile(id, { date: DATE })).map((e) => e.key), id).toContain('b02-roll-call-label')
  })

  it('the fainted-Inucon ghost gradient texture is part of its warm-up stub', () => {
    const realGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({ width: 0 }), set: () => true })
    let stub
    try { stub = getRegisteredPrewarms().find((e) => e.key === 'weapon-fx:Inucon.jsx').create() } finally { HTMLCanvasElement.prototype.getContext = realGetContext }
    const widths = []
    stub.object.traverse((o) => { if (o.material?.gradientMap) widths.push(o.material.gradientMap.image?.width) })
    expect(widths).toContain(2)
    stub.dispose()
  })

  it('every weapon in the pool that owns a registration is selected on every stage (pencil/tumbler instanced pools included)', () => {
    const keys = getRegisteredPrewarms().map((e) => e.key)
    expect(keys).toEqual(expect.arrayContaining(['weapon-pool:Pencil.jsx', 'weapon-pool:Tumbler.jsx']))
    for (const stageId of STAGE_IDS) {
      const selected = selectStagePrewarms(getStageRunProfile(stageId, { date: DATE })).map((e) => e.key)
      expect(selected).toEqual(expect.arrayContaining(['weapon-pool:Pencil.jsx', 'weapon-pool:Tumbler.jsx']))
    }
  })

  it('every game-chunk file that creates runtime materials has a registry entry (or a written exemption / known gap)', () => {
    expect(GAME_CHUNK.length).toBeGreaterThan(300)
    expect(scanEffectSources()).toEqual([])
    // 면제·빈틈 표가 낡지 않게: 게임 청크에 있고, 여전히 재질을 만들고, 등록이 없는 파일만 적혀 있다.
    for (const file of [...Object.keys(EXEMPT), ...Object.keys(KNOWN_GAPS)]) {
      expect(GAME_CHUNK, file).toContain(file)
      expect(RUNTIME_MATERIAL.test(read(file)), `${file} no longer creates runtime materials — drop its entry`).toBe(true)
      expect(/\bregisterPrewarm\(\{/.test(read(file)), `${file} registers now — drop its exemption`).toBe(false)
    }
    for (const [file, reason] of Object.entries({ ...EXEMPT, ...KNOWN_GAPS })) expect(reason.length, file).toBeGreaterThan(20)
  })

  it('no file reachable from the game chunk creates a material inside a frame, timer, event or click callback', () => {
    const reach = GAME_CHUNK
    expect(reach.length).toBeGreaterThan(300)
    expect(scanCallbackMaterials(reach)).toEqual([])
    for (const key of Object.keys(CALLBACK_EXEMPT)) expect(reach).toContain(key.split(':')[0])
  })

  it('every registering module is statically reachable from the game chunk (GameCanvas.jsx), so its registration runs before stage entry', () => {
    const reach = reachableFrom('components/GameCanvas.jsx')
    expect(REGISTERING_FILES.filter((f) => !reach.has(f))).toEqual([])
    expect(REGISTERING_FILES.length).toBeGreaterThan(20)
    // 보드 파일 준비 등록(lib/stageAssetLoaders.js)·보스 소품 모듈 등록(bossPropRegistry.js)도 같은 조건이다.
    const otherRegistries = SOURCE_FILES.filter((f) => !/(stageAssetLoaders|bossPropRegistry)\.js$/.test(f) && /^(registerStageAssetLoader|registerBossPropModule)\(/m.test(read(f)))
    expect(otherRegistries.length).toBeGreaterThanOrEqual(7)
    expect(otherRegistries.filter((f) => !reach.has(f))).toEqual([])
  })

  it('BossPropShaderPrewarm holds no stage, boss or effect list of its own', () => {
    const src = read('components/bossProps/BossPropShaderPrewarm.jsx')
    expect(src).not.toMatch(/['"]stage\d+['"]|['"]B\d\d['"]|_STAGES\b/)
    expect(src).toMatch(/selectStagePrewarms\(profile\)/)
  })
})

// ── 감시가 진짜 실패하는지 ─────────────────────────────────────────────────────────────────────
describe('the guards fail when coverage is removed', () => {
  it('a boss dropped from the warm-up profile fails (stage4 without B04, stage10 draft without B09)', () => {
    for (const [stageId, boss] of [['stage4', 'B04'], ['stage10', 'B09']]) {
      const profile = getStageRunProfile(stageId, { date: DATE })
      const failures = auditStage(stageId, { profile: { ...profile, bossTypes: profile.bossTypes.filter((b) => b !== boss) } })
      expect(failures.join('\n')).toMatch(new RegExp(`boss ${boss} is in the stage data but not in the warm-up profile`))
    }
  })

  it('a boss special dropped from the profile fails for the entry that needs it (stage8 shutter wall)', () => {
    const profile = getStageRunProfile('stage8', { date: DATE })
    const failures = auditStage('stage8', { profile: { ...profile, bossSpecials: profile.bossSpecials.filter((s) => s !== 'shutter_wall') } })
    expect(failures).toContain('stage8: market-shutter applies to the stage data but is not selected')
  })

  it('a deleted boss-visual registration fails on every stage', () => {
    const entries = getRegisteredPrewarms().filter((e) => e.key !== 'stage-boss-visuals')
    for (const stageId of STAGE_IDS) expect(auditStage(stageId, { entries })).toContain(`${stageId}: boss visual warm-up (stage-boss-visuals) not selected`)
  })

  it('a new game-chunk file that makes a material without registering fails the scan (no file-pattern list to miss it)', () => {
    const fake = { 'components/NewStageThing.jsx': "import * as THREE from 'three'\nconst m = new THREE.MeshBasicMaterial()\nexport default function NewStageThing() { return null }" }
    expect(scanEffectSources((f) => fake[f] ?? read(f), [...GAME_CHUNK, 'components/NewStageThing.jsx'])).toEqual(['components/NewStageThing.jsx: creates runtime materials but has no registerPrewarm entry'])
  })

  it('a roster enemy dropped from the profile fails (wave / rotation / seasonal inputs are read independently)', () => {
    const stageId = STAGE_IDS.find((id) => (getDefaultWavePhases(id) ?? []).some((phase) => Object.keys(phase?.weights ?? {}).length > 0))
    const profile = getStageRunProfile(stageId, { date: DATE })
    const waveType = Object.keys(getDefaultWavePhases(stageId).find((phase) => Object.keys(phase?.weights ?? {}).length > 0).weights).find((t) => !isBossType(t))
    const failures = auditStage(stageId, { profile: { ...profile, enemyTypes: profile.enemyTypes.filter((t) => t !== waveType) } })
    expect(failures).toContain(`${stageId}: enemy ${waveType} is in the stage data but not in the warm-up profile`)
  })

  it('a deleted registration in an effect file fails the source scan (B04 ladle shadow, tumbler pool)', () => {
    for (const file of ['components/bossProps/B04Props.jsx', 'components/Weapons/Tumbler.jsx']) {
      const stripped = (f) => (f === file ? read(f).replace(/registerPrewarm\(\{[\s\S]*?\n\}\)|registerPrewarm\(\{[^\n]*\}\)/g, '') : read(f))
      expect(scanEffectSources(stripped)).toEqual([`${file}: creates runtime materials but has no registerPrewarm entry`])
    }
  })

  it('a material created inside useFrame or a click handler fails the game-chunk callback scan', () => {
    const fake = {
      'components/FooBurst.jsx': [
        "import * as THREE from 'three'",
        'export default function FooBurst() {',
        '  useFrame(() => {',
        "    const m = new THREE.MeshBasicMaterial({ color: 'red' }) // ( unbalanced paren in a comment",
        '  })',
        '  return <mesh onClick={() => { mesh.material = toonMat(0xff0000) }} />',
        '}',
      ].join('\n'),
      'components/FineBurst.jsx': "const shared = new THREE.MeshBasicMaterial()\nexport default function FineBurst() { useFrame(() => { shared.opacity = 0.5 }); return null }",
    }
    expect(scanCallbackMaterials(Object.keys(fake), (f) => fake[f])).toEqual([
      'components/FooBurst.jsx:4: useFrame callback creates new THREE.MeshBasicMaterial — create it once outside the callback and registerPrewarm it',
      'components/FooBurst.jsx:6: onClick callback creates toonMat — create it once outside the callback and registerPrewarm it',
    ])
  })

  it('a story cut without its warm-up registration, profile entry or scene fails (stage6 rescue cut)', () => {
    const cut = STAGE_CONFIGS.stage6.storyCuts?.[0]
    expect(cut).toBe('stage6Rescue')
    const entries = getRegisteredPrewarms().filter((e) => !e.when.storyCuts?.includes(cut))
    expect(auditStage('stage6', { entries })).toContain(`stage6: story cut ${cut} has no selected warm-up registration (registerPrewarm when.storyCuts)`)
    const profile = getStageRunProfile('stage6', { date: DATE })
    expect(auditStage('stage6', { profile: { ...profile, storyCuts: [] } })).toContain(`stage6: story cut ${cut} is in the stage data but not in the warm-up profile`)
    expect(auditStage('stage6', { cutScenes: {} })).toContain(`stage6: story cut ${cut} has no scene in storyCutScenes.jsx`)
    // 다른 스테이지가 같은 컷을 적으면 그 스테이지도 저절로 예열을 고른다(스테이지 id 목록 없음).
    const borrowed = { ...getStageRunProfile('stage2', { date: DATE }), storyCuts: [cut] }
    expect(selectStagePrewarms(borrowed).map((e) => e.key)).toContain(`story-cut:${cut}`)
  })

  it('a bonus-round track missing from the prefetch fails (stage8 bus round plays the stage7 board track)', () => {
    const board = getStageBgmUrl(STAGE_CONFIGS.stage8.clearBonusRound.boardStageId)
    expect(auditStage('stage8', { bgmUrls: [getStageBgmUrl('stage8')] })).toEqual([`stage8: track ${board} missing from the entry prefetch`])
  })
})
