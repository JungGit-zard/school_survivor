import { EXPANSION_STAGES, EXPANSION_BOSSES, expansionObstacleRotationY, getExpansionStats } from './expansionContent.js'
import { isChiefType } from './stageChiefContent.js'
// 단위: 월드 유닛(u), 1블록 = 4u.

function bodyRadius(type, scaleOverride) {
 const stats=getExpansionStats(type)
 const scale=scaleOverride??stats?.scale??1
 return { scale, radius: .28*scale*4/3 }
}
function overlapsObstacle(x,z,radius,obstacles) {
 return obstacles.some(o=>{const dx=x-o.x,dz=z-o.z,c=o.cosY??Math.cos(o.rotationY??0),sn=o.sinY??Math.sin(o.rotationY??0);return Math.abs(dx*c-dz*sn)<o.halfX+radius&&Math.abs(dx*sn+dz*c)<o.halfZ+radius})
}
function insideMap(x,z,radius,bounds) {
 return Math.abs(x)<=bounds.halfX-radius && Math.abs(z)<=bounds.halfZ-radius
}
function overlapsTaken(x,z,radius,taken) {
 return taken.some(p=>Math.hypot(p[0]-x,p[2]-z)<radius*2+.1)
}
// 화면 사각형(게임이 발행하는 screenBounds — 카메라 끝 노출 연출과 무관한 기본 클램프 사각형, 실제 화면에 보이는 경기장 부분을 늘 포함)을
// margin + 몸 반경만큼 넓힌 안쪽이면 "화면 안"이다. 사각형이 없거나 숫자가 아니면 판정하지 않는다(false).
export function isInsideExpandedScreenRect(x,z,rect,pad) {
 if(!rect || ![rect.minX,rect.maxX,rect.minZ,rect.maxZ].every(Number.isFinite))return false
 return x>=rect.minX-pad && x<=rect.maxX+pad && z>=rect.minZ-pad && z<=rect.maxZ+pad
}

// ── 화면 밖 재배치(2026-11-19 Stage 6: 고정 지점도 화면 밖에서) ──────────────────────────────────────
// spawnPolicy.offscreenMarginUnits가 있는 스테이지만 쓴다. 원래 점에서 0.5u 격자(원래 점을 지나는 격자 — 같은 z/같은 x 줄이 먼저
// 후보가 된다)를 가까운 순으로 훑어 첫 번째 유효 점을 돌려준다: 맵 안 · 장애물·이미 놓인 몸과 안 겹침 · 플레이어와 minPlayerDistance 이상 ·
// (requireOffscreen이면) 화면 사각형 + margin + 몸 반경 밖. 없으면 null. 원래 점이 이미 유효하면 원래 점(거리 0).
const RELOCATE_STEP = 0.5
const RELOCATE_MAX_RADIUS = 34 // 17 × 28u 경기장 대각선(약 32.8u)보다 길다 — 맵 안 모든 격자점을 본다
const RELOCATE_OFFSETS = (() => {
 const n = Math.ceil(RELOCATE_MAX_RADIUS / RELOCATE_STEP), out = []
 for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * RELOCATE_STEP; if (d <= RELOCATE_MAX_RADIUS) out.push([i * RELOCATE_STEP, j * RELOCATE_STEP, d]) }
 // 같은 거리면 z를 덜 바꾸는(같은 줄) 쪽, 그다음 x를 덜 바꾸는 쪽이 먼저다.
 out.sort((a, b) => a[2] - b[2] || Math.abs(a[1]) - Math.abs(b[1]) || Math.abs(a[0]) - Math.abs(b[0]) || a[0] - b[0] || a[1] - b[1])
 return out
})()
export function relocateSpawnPoint(x, z, radius, { bounds, obstacles = [], taken = [], player = null, minPlayerDistance = 0, screenRect = null, pad = 0, requireOffscreen = true }) {
 for (const [dx, dz] of RELOCATE_OFFSETS) {
  const cx = x + dx, cz = z + dz
  if (!insideMap(cx, cz, radius, bounds)) continue
  if (requireOffscreen && isInsideExpandedScreenRect(cx, cz, screenRect, pad)) continue
  if (player && Math.hypot(cx - player.x, cz - player.z) < minPlayerDistance) continue
  if (overlapsObstacle(cx, cz, radius, obstacles) || overlapsTaken(cx, cz, radius, taken)) continue
  return [cx, cz]
 }
 return null
}
function offscreenPad(stage, radius, screenRect) {
 const margin = stage?.spawnPolicy?.offscreenMarginUnits
 return Number.isFinite(margin) && screenRect ? margin + radius : null
}
// 고정 지점 스폰 공통: 화면 밖 유효 점 → (화면 밖 점이 하나도 없으면, 예: 화면이 경기장 폭을 다 덮는 가로 화면) 화면 무시 유효 점 → 원래 점.
// 마릿수는 절대 버리지 않는다.
function placeFixedOffscreen(x, z, radius, ctx) {
 return relocateSpawnPoint(x, z, radius, ctx)
  ?? relocateSpawnPoint(x, z, radius, { ...ctx, requireOffscreen: false })
  ?? relocateSpawnPoint(x, z, radius, { ...ctx, requireOffscreen: false, taken: [], minPlayerDistance: 0 })
  ?? [x, z]
}

// 드레인 직전 재확인(2026-11-19): 풀 스폰은 프레임당 3마리씩 큐에서 나온다. 좌표를 뽑은 뒤 나오기까지 플레이어·카메라가 움직이면
// 화면 밖이던 점이 화면 안이 된다(프로브 실측: 3,376 중 5건, 대기 중 카메라가 1~2u 이동). 화면 밖 규칙이 있는 스테이지에서만
// 나오는 순간의 화면 사각형으로 다시 보고, 안이면 가장 가까운 화면 밖 유효 점으로 옮긴다. 보스·치프·화면 밖 점이 없을 때는 그대로.
// cache = { id, bounds, obstacles } (Enemies.jsx stageRuntimeCache와 같은 모양). 마릿수·타입·HP는 건드리지 않는다.
export const SCREEN_FILL_EDGE_PAD = 0.2 // 빈 화면 채우기 몸은 화면 끝에서 이만큼만 밖(보통은 offscreenMarginUnits 1u)
export const QUEUED_SPAWN_MIN_PLAYER_DISTANCE = 3.0 // 0.75블록 = 조회 줄 슬롯 최소 거리와 같다
export function refreshQueuedExpansionSpawn(entry, cache, player, screenRect) {
 const stage=EXPANSION_STAGES[cache?.id]
// 가게 문 앞 기습(entry.shopDoor, Stage 7)은 문 앞에 서 있는 것이 규칙이라 화면 안이어도 옮기지 않는다.
 if(!entry?.pos || !stage || !cache?.bounds || EXPANSION_BOSSES[entry.type] || isChiefType(entry.type) || entry.shopDoor)return entry
 const {radius}=bodyRadius(entry.type)
 const pad=entry.screenFill?radius+SCREEN_FILL_EDGE_PAD:offscreenPad(stage,radius,screenRect)
 if(pad==null || !isInsideExpandedScreenRect(entry.pos[0],entry.pos[2],screenRect,pad))return entry
 const moved=relocateSpawnPoint(entry.pos[0],entry.pos[2],radius,{bounds:cache.bounds,obstacles:cache.obstacles??[],player,minPlayerDistance:QUEUED_SPAWN_MIN_PLAYER_DISTANCE,screenRect,pad})
 return moved?{...entry,pos:[moved[0],entry.pos[1],moved[1]]}:entry
}

// 보스 앵커(Stage 6 조회대 앞 (0, −11), 2026-11-18 축소 전 (0, −17)): 맵 안이고 장애물과 겹치지 않고 플레이어와 4u(1블록) 이상이면 앵커,
// 아니면 기존 bossSpawnDistanceUnits 링 규칙(스펙 Part C C-3-6).
export const EXPANSION_BOSS_ANCHOR_MIN_PLAYER_DISTANCE = 4

// Bounded safe-ring search, no fallback onto player or obstructed positions.
// spawnPolicy.offscreenMarginUnits가 있는 스테이지(2026-11-18 Stage 6 축소)는 screenRect 밖 후보를 먼저 고르고, maxAttempts 안에
// 화면 밖 후보가 없으면 맵 안·겹침 없는 첫 후보로 돌아간다(마릿수 보존). 없는 스테이지는 예전과 같은 결과·같은 난수 소비다.
export function expansionSpawnPosition(type,stageId,player,bounds,taken=[],obstacles=[],random=Math.random,scaleOverride,screenRect=null) {
 const s=EXPANSION_STAGES[stageId];if(!s)return null
 const {scale,radius}=bodyRadius(type,scaleOverride)
 const boss=!!EXPANSION_BOSSES[type]
 const anchor=boss?s.layout?.bossAnchorUnits:null
 if(anchor){
  const x=anchor[0],z=anchor[2]
  if(insideMap(x,z,radius,bounds) && !overlapsObstacle(x,z,radius,obstacles) && !overlapsTaken(x,z,radius,taken)
   && Math.hypot(x-player.x,z-player.z)>=EXPANSION_BOSS_ANCHOR_MIN_PLAYER_DISTANCE) return [x,.25*scale*4/3,z]
 }
 const offscreenMargin=!boss && Number.isFinite(s.spawnPolicy.offscreenMarginUnits) && screenRect ? s.spawnPolicy.offscreenMarginUnits : null
 let fallback=null
 for(let i=0;i<s.spawnPolicy.maxAttempts;i++){
  const angle=random()*Math.PI*2
  const r=boss?s.spawnPolicy.bossSpawnDistanceUnits:s.spawnPolicy.minDistanceUnits+random()*(s.spawnPolicy.maxDistanceUnits-s.spawnPolicy.minDistanceUnits)
  const x=player.x+Math.sin(angle)*r,z=player.z+Math.cos(angle)*r
  if(!insideMap(x,z,radius,bounds))continue
  if(overlapsTaken(x,z,radius,taken))continue
  if(overlapsObstacle(x,z,radius,obstacles))continue
  if(offscreenMargin!=null && isInsideExpandedScreenRect(x,z,screenRect,offscreenMargin+radius)){fallback??=[x,.25*scale*4/3,z];continue}
  return [x,.25*scale*4/3,z]
 }
 // 2026-11-19: 24번 다 화면 안이었으면 첫 유효 후보에서 가장 가까운 화면 밖 유효 점으로 옮긴다(링 거리 규칙 대신 플레이어와 최소 거리만).
 // 유효 후보가 하나도 없었으면 마지막 링 방향 점에서 찾는다. 그래도 화면 밖 점이 없으면 예전처럼 fallback(화면 안)을 쓴다.
 if(offscreenMargin!=null){
  const seed=fallback??[player.x,0,player.z+s.spawnPolicy.minDistanceUnits]
  const moved=relocateSpawnPoint(seed[0],seed[2],radius,{bounds,obstacles,taken,player,minPlayerDistance:s.spawnPolicy.minDistanceUnits*.5,screenRect,pad:offscreenMargin+radius})
  if(moved) return [moved[0],.25*scale*4/3,moved[1]]
  if(!fallback){
   const any=relocateSpawnPoint(seed[0],seed[2],radius,{bounds,obstacles,taken,player,minPlayerDistance:s.spawnPolicy.minDistanceUnits*.5,requireOffscreen:false})
   if(any) return [any[0],.25*scale*4/3,any[1]]
  }
 }
 return fallback
}

// 빈 화면 채우기(lib/screenFill.js) 전용 자리: 일반 링(8.5~12.5u)은 느린 좀비가 화면까지 8초 넘게 걸려 화면 가장자리 바로 밖에서 낸다.
// 플레이어 둘레 3~7u의 무작위 방향 점에서 가장 가까운 화면 밖 유효 점(맵 안·장애물·몸 겹침 없음). 없으면 일반 링 규칙.
export function expansionEdgeSpawnPosition(type,stageId,player,bounds,taken=[],obstacles=[],random=Math.random,scaleOverride,screenRect=null) {
 const {scale,radius}=bodyRadius(type,scaleOverride)
 const angle=random()*Math.PI*2,r=3+random()*4
 const at=relocateSpawnPoint(player.x+Math.sin(angle)*r,player.z+Math.cos(angle)*r,radius,{bounds,obstacles,taken,player,minPlayerDistance:QUEUED_SPAWN_MIN_PLAYER_DISTANCE,screenRect,pad:radius+SCREEN_FILL_EDGE_PAD})
 return at?[at[0],.25*scale*4/3,at[1]]:expansionSpawnPosition(type,stageId,player,bounds,taken,obstacles,random,scaleOverride,screenRect)
}

// 뒤처진 좀비 옮기기(lib/screenFill.js takeLeftBehindMoves)용 자리: 플레이어가 가는 방향의 화면 끝(좌우로 ±4u 흩뿌림)에서 가장 가까운
// 화면 밖 유효 점. 옆·뒤에 두면 달리는 플레이어를 못 따라와 화면에 안 들어온다. 없으면 null(옮기지 않는다).
export function leftBehindMovePosition(type,player,facing,bounds,taken,obstacles=[],random=Math.random,scale,screenRect=null) {
 const {radius}=bodyRadius(type,scale)
 const len=Math.hypot(facing?.x??0,facing?.z??0),fx=len?facing.x/len:0,fz=len?facing.z/len:1
 const toX=screenRect?(fx>0?screenRect.maxX-player.x:player.x-screenRect.minX)/Math.abs(fx):7
 const toZ=screenRect?(fz>0?screenRect.maxZ-player.z:player.z-screenRect.minZ)/Math.abs(fz):7
 const reach=Math.max(0,Math.min(fx?toX:Infinity,fz?toZ:Infinity)),side=(random()-.5)*8
 return relocateSpawnPoint(player.x+fx*reach-fz*side,player.z+fz*reach+fx*side,radius,{bounds,obstacles:obstacles??[],taken,player,minPlayerDistance:QUEUED_SPAWN_MIN_PLAYER_DISTANCE,screenRect,pad:radius+SCREEN_FILL_EDGE_PAD})
}

// ── Stage 6 신규 포메이션(스펙 Part C C-5-3) ─────────────────────────────────────
export const ASSEMBLY_ROW_SPACING = 1.1          // 0.275블록. E19 몸 지름 0.747u + 여유
export const ASSEMBLY_ROW_SCREEN_MARGIN = 1.0    // 화면 끝 바로 밖 1u
export const ASSEMBLY_ROW_MIN_PLAYER_Z_GAP = 6.0 // 1.5블록. 이보다 가까우면 반대쪽으로 1회 바꾼다
export const ASSEMBLY_ROW_MIN_PLAYER_DISTANCE = 3.0 // 0.75블록. 화면 안 생성 허용 시 슬롯별 최소 거리
// 정본은 stage6 layout.trackLanePointsUnits(2026-11-18 축소: ±5.5 × −4.2/0/+4.2, 둘째 바퀴 +2.1u). 여기는 그 사본이다.
const STAGE6_LAYOUT = EXPANSION_STAGES.stage6.layout
export const TRACK_LANE_POINTS = Object.freeze(STAGE6_LAYOUT.trackLanePointsUnits.map((p) => Object.freeze([p[0], p[1]])))
export const TRACK_LANE_SECOND_LAP_Z_OFFSET = STAGE6_LAYOUT.trackLaneSecondLapZOffsetUnits
export const TRACK_LANE_MIN_PLAYER_DISTANCE = 4.0 // 1블록

// ── Stage 7 'shop_doors'(2026-11-29) — 가게 문 앞 기습 앵커(stage layout.ambushAnchorsUnits: 문방구·분식집·편의점) ──
// 플레이어에게 가까운 앵커부터 고른다(지나갈 길목의 문 앞이 먼저 찬다). 플레이어 3u(0.75블록) 안 · 장애물 · 이미 그 문 앞에 선 개체
// (occupied = 살아 있는 몸 좌표 [x, y, z], 0.6u 안) · 이번 묶음 자리와 겹치는 앵커는 건너뛴다. 못 받은 몫은 부르는 쪽이 일반 링 규칙으로 낸다.
export const SHOP_DOOR_MIN_PLAYER_DISTANCE = 3.0 // 0.75블록 — 기습 트리거 거리와 같다(스폰 순간 바로 덤비지 않게)
export const SHOP_DOOR_OCCUPIED_RADIUS = 0.6
export function expansionShopDoorPositions(type,stageId,player,bounds,count,obstacles=[],taken=[],occupied=[],scale=1) {
 const anchors=EXPANSION_STAGES[stageId]?.layout?.ambushAnchorsUnits
 if(!Array.isArray(anchors) || !(count>0))return []
 const radius=.28*scale*4/3
 const y=.25*scale*4/3
 const order=anchors.map(([x,z],i)=>({x,z,i,d:Math.hypot(x-player.x,z-player.z)})).sort((a,b)=>a.d-b.d||a.i-b.i)
 const out=[],placed=[...taken]
 for(const a of order){
  if(out.length>=count)break
  if(a.d<SHOP_DOOR_MIN_PLAYER_DISTANCE || !insideMap(a.x,a.z,radius,bounds) || overlapsObstacle(a.x,a.z,radius,obstacles) || overlapsTaken(a.x,a.z,radius,placed))continue
  if(occupied.some(p=>Math.hypot(p[0]-a.x,p[2]-a.z)<SHOP_DOOR_OCCUPIED_RADIUS))continue
  const pos=[a.x,y,a.z]
  out.push(pos);placed.push(pos)
 }
 return out
}

// ── Stage 8 'sale_crowd'(2026-12-05) — 반짝 세일 「떨이 손님」(기획 Planner/stage8_market_street_plan_20261205.md §6-1) ──
// 세일 판매처(layout.marketStalls 주인 있는 노점 4 + marketShops 건물 2)마다 가게 문 2개(saleCrowdDoorsUnits, x ±7.8 — 경기장 안·플레이어
// 이동 한계 ±7.36 밖의 가장자리 띠)가 있다. 6마리를 문마다 3마리씩, 문 자리에서 z로 SALE_CROWD_SLOT_SPACING씩 벌려 세운다.
// 세일 창(flashSale.windowMs) 동안 손님은 그 판매처를 향해 ×crowdSpeedMultiplier로 걷고(목표 = 노점 몸 중심 → 노점 면(돈 노점은 돈 면)에 붙어 민다,
// 건물 판매처는 매대 앞 = 막기만 함), 로사리가 crowdChasePlayerWithinUnits 안에 오면 그때부터 보통 좀비(추격)가 된다. 창이 끝나도 보통 좀비.
// 205·235초 줄(saleTarget 'nearest' — 셔터 뒤, 세일 없음)은 가장 가까운 가게 문에 나와 처음부터 보통 좀비다.
// 이동은 lib/enemySimulation.js(saleUntilSec 슬롯), 노점 피해·세일 일정·값은 다른 담당(bungeoppangStall·stageShops)이 아래 함수로 읽는다.
export const SALE_CROWD_FORMATION = 'sale_crowd'
export const SALE_CROWD_NEAREST = 'nearest'
export const SALE_CROWD_SLOT_SPACING = 0.9      // 0.225블록 — E113 몸 지름 0.747u + 여유(겹침 판정 2r + 0.1 = 0.847u)
export const SALE_CROWD_MIN_PLAYER_DISTANCE = 2.0 // 0.5블록 — 문 바로 앞에 선 로사리 위에 손님이 나오지 않게(넘으면 가장 가까운 빈 자리로)
// 노점을 "미는 중" 판정: 몸 가장자리가 노점 사각형에서 이 거리 안(밀려 붙은 몸은 0 근처, 무리 밀어내기로 조금 떠도 들어오게).
export const SALE_CROWD_PUSH_REACH = 0.25        // 0.0625블록

// 세일 판매처 목록(고정 순서: 주인 있는 노점 → 건물). 없는 스테이지는 빈 배열. 순서 = 손님 몸의 saleShop 번호(Int8).
export function getSaleCrowdShops(stageId) {
 const layout=EXPANSION_STAGES[stageId]?.layout
 if(!layout)return []
 return [...(layout.marketStalls??[]),...(layout.marketShops??[])].filter(s=>Array.isArray(s.saleCrowdDoorsUnits)&&s.saleCrowdDoorsUnits.length>0)
}
export function getSaleCrowdShopIndex(stageId, shopId) {
 return getSaleCrowdShops(stageId).findIndex(s=>s.shopId===shopId)
}
// 손님이 가는 점(u). 노점 = 그 노점 콜라이더 중심(몸이 콜라이더 면에 막혀 붙는다 = 민다), 건물 = 매대(counterUnits, 막기만 함).
export function getSaleCrowdGoal(stageId, shopId) {
 const shop=getSaleCrowdShops(stageId).find(s=>s.shopId===shopId)
 if(!shop)return null
 const obstacle=shop.obstacleId?EXPANSION_STAGES[stageId].layout.obstacles?.find(o=>o.id===shop.obstacleId):null
 if(obstacle)return { x: obstacle.xUnits, z: obstacle.zUnits, obstacleId: obstacle.id, pushes: true }
 return { x: shop.counterUnits[0], z: shop.counterUnits[1], obstacleId: null, pushes: false }
}
// 세일 줄(evt.saleTarget)이 갈 판매처 id. 이름이 있으면 그 판매처(available이 false면 flashSale.order에서 그다음 쓸 수 있는 판매처 —
// 기획 §6-1 "부서진 판매처는 건너뛰고 다음으로"), 'nearest'면 로사리에게 가장 가까운 문을 가진 쓸 수 있는 판매처. 없으면 null.
// available(shopId) = 그 판매처를 쓸 수 있나(기본: 전부). 노점 담당이 부서진 노점을 false로 돌려준다.
export function resolveSaleCrowdShopId(stageId, saleTarget, player, available = () => true) {
 const shops=getSaleCrowdShops(stageId)
 if(shops.length===0)return null
 if(saleTarget && saleTarget!==SALE_CROWD_NEAREST){
  const order=EXPANSION_STAGES[stageId]?.flashSale?.order??shops.map(s=>s.shopId)
  const start=order.indexOf(saleTarget)
  if(start<0)return shops.some(s=>s.shopId===saleTarget)&&available(saleTarget)?saleTarget:null
  for(let k=0;k<order.length;k++){const id=order[(start+k)%order.length];if(shops.some(s=>s.shopId===id)&&available(id))return id}
  return null
 }
 let best=null,bestD=Infinity
 for(const s of shops){
  if(!available(s.shopId))continue
  for(const [x,z] of s.saleCrowdDoorsUnits){const d=Math.hypot(x-(player?.x??0),z-(player?.z??0));if(d<bestD){bestD=d;best=s.shopId}}
 }
 return best
}
// 세일 줄 자리 결정을 바꾸는 갈고리(세일 일정 담당용): fn({ stageId, saleTarget, sec, player }) → 판매처 id | null(기본 규칙).
// 예: 지금 세일 중인 판매처가 따로 정해져 있으면 그 id를 돌려준다. null을 넣으면 해제. 판(run)이 바뀔 때 부르는 쪽이 해제한다.
let saleCrowdShopResolver=null
export function setSaleCrowdShopResolver(fn) { saleCrowdShopResolver=typeof fn==='function'?fn:null }
export function getSaleCrowdShopResolver() { return saleCrowdShopResolver }

// 문 자리(가까운 문부터 아님 — 문 순서대로 번갈아 채운다: 문 0, 문 1, 문 0 …). 문 자리가 막혔으면(진열대·이미 선 몸·로사리 2u 안)
// 그 자리에서 가장 가까운 빈 자리로 옮긴다(화면 밖 규칙 없음 — 문에서 나오는 것이 규칙). 마릿수는 버리지 않는다.
export function expansionSaleCrowdPositions(type,stageId,shopId,player,bounds,count,obstacles=[],taken=[],scale) {
 const shop=getSaleCrowdShops(stageId).find(s=>s.shopId===shopId)
 if(!shop || !(count>0))return []
 const {scale:usedScale,radius}=bodyRadius(type,scale)
 const y=.25*usedScale*4/3
 const doors=shop.saleCrowdDoorsUnits
 const out=[],placed=[...taken]
 for(let i=0;i<count;i++){
  const [dx,dz]=doors[i%doors.length]
  const slot=Math.floor(i/doors.length)            // 0, 1, 2 … → z 오프셋 0, +s, −s, +2s …
  const off=slot===0?0:(slot%2===1?1:-1)*Math.ceil(slot/2)*SALE_CROWD_SLOT_SPACING
  const x=dx,z=dz+off
  const ok=insideMap(x,z,radius,bounds) && !overlapsObstacle(x,z,radius,obstacles) && !overlapsTaken(x,z,radius,placed)
   && !(player && Math.hypot(x-player.x,z-player.z)<SALE_CROWD_MIN_PLAYER_DISTANCE)
  const [px,pz]=ok?[x,z]:placeFixedOffscreen(x,z,radius,{bounds,obstacles,taken:placed,player,minPlayerDistance:SALE_CROWD_MIN_PLAYER_DISTANCE,screenRect:null,pad:0,requireOffscreen:false})
  const pos=[px,y,pz]
  out.push(pos);placed.push(pos)
 }
 return out
}

// 세일 줄 한 묶음의 손님 표식(풀 슬롯 saleShop·saleGoalX/Z·saleUntilSec으로 들어간다). 세일이 없는 줄('nearest'·셔터 뒤)은 null.
// nowSec = 게임 시계(초, 시뮬레이션 context.elapsedSec와 같은 시계).
export function saleCrowdTagFor(stageId, shopId, saleTarget, nowSec) {
 const sale=EXPANSION_STAGES[stageId]?.flashSale
 if(!sale || !shopId || saleTarget===SALE_CROWD_NEAREST || !Number.isFinite(nowSec) || nowSec>=sale.shutterSec)return null
 const goal=getSaleCrowdGoal(stageId,shopId)
 const shopIndex=getSaleCrowdShopIndex(stageId,shopId)
 if(!goal || shopIndex<0)return null
 return { shopId, shopIndex, goalX: goal.x, goalZ: goal.z, untilSec: nowSec+(sale.windowMs??15000)/1000,
  speedMultiplier: sale.crowdSpeedMultiplier??1, chaseWithinUnits: sale.crowdChasePlayerWithinUnits??0 }
}

// Stage 8 보스 B12 '떨이 손님 호출'(summon.saleTag, 2026-12-06) 손님 표식. 떨이 표시(빨간 머리띠·전단 — 풀 saleShop ≥ 0)를 쓰고,
// 호출 순간 로사리 자리(goalX/Z)로 세일 손님과 같은 속도(×crowdSpeedMultiplier)로 몰려가다 로사리나 그 자리가 chaseWithin 안에 오거나 창(windowMs)이
// 끝나면 보통 추격이 된다(길을 막는 노점은 보통 좀비처럼 돌아간다 — lib/enemySimulation.js getSaleCrowdWalkParams). 판매처 번호는 판매처 목록 바깥(= 개수)이라 노점을 깎지 않고(breakableStallRuntime) 노점 미는 수에도 안 든다.
// 셔터(shutterSec) 뒤에도 붙는다(보스 호출은 세일과 별개). flashSale이 없는 스테이지·잘못된 값이면 null(표식 없음 = 예전과 같다).
export function bossSummonSaleTag(stageId, goalX, goalZ, nowSec) {
 const sale=EXPANSION_STAGES[stageId]?.flashSale
 if(!sale || !Number.isFinite(goalX+goalZ+nowSec))return null
 const shopIndex=getSaleCrowdShops(stageId).length
 if(shopIndex<=0 || shopIndex>=127)return null
 return { shopId: null, shopIndex, goalX, goalZ, untilSec: nowSec+(sale.windowMs??15000)/1000,
  speedMultiplier: sale.crowdSpeedMultiplier??1, chaseWithinUnits: sale.crowdChasePlayerWithinUnits??0, bossSummon: true }
}

// 'sale_crowd' 묶음 전체(Enemies.jsx buildExpansionBurstBatch가 부른다). 판매처를 정하고(갈고리 → 기본 규칙) 문 자리와 표식을 붙인 항목을 돌려준다.
// 항목 = { type, pos, saleCrowd: 표식|null }. id·HP는 부르는 쪽이 붙인다. 판매처가 하나도 없으면 빈 배열(부르는 쪽이 일반 링으로 낸다).
export function buildSaleCrowdSpawns(stageId,evt,player,bounds,count,obstacles=[],{ nowSec=evt?.sec, available, scale }={}) {
 const hooked=saleCrowdShopResolver?saleCrowdShopResolver({ stageId, saleTarget: evt?.saleTarget, sec: nowSec, player }):null
 const shopId=hooked??resolveSaleCrowdShopId(stageId,evt?.saleTarget,player,available)
 if(!shopId)return []
 const tag=saleCrowdTagFor(stageId,shopId,evt?.saleTarget,nowSec)
 return expansionSaleCrowdPositions(evt.type,stageId,shopId,player,bounds,count,obstacles,[],scale).map(pos=>({ type: evt.type, pos, saleCrowd: tag }))
}

// 문 열림 예고(2026-12-05 단계 C, 기획 §6-1 "화면 밖" 줄): 손님이 나오는 문이 화면 안이면 문이 열리는 SALE_CROWD_DOOR_WARNING_MS(0.85초 —
// 스7 기습 최소 예고와 같은 값) 예고 뒤에 나온다. 화면 밖 문은 예전처럼 바로(엇갈림 규칙이 있으면 그대로) 나온다.
// 그림은 새로 만들지 않는다 — 부르는 쪽(Enemies.jsx)이 나올 자리마다 투사체 좀비 착탄 예정 원(DECAL_MARKER, r SALE_CROWD_DOOR_MARKER_RADIUS)을 띄운다.
export const SALE_CROWD_DOOR_WARNING_MS = 850
export const SALE_CROWD_DOOR_MARKER_RADIUS = 0.45 // 0.1125블록 — E113 몸 반경(0.37u)보다 조금 크게
// 이 자리가 화면 안인가(screenRect = refs.screenBounds 꼴 { minX, maxX, minZ, maxZ }). 사각형이 없거나 잘못되면 false(예고 없이 예전 그대로).
export function isSaleCrowdDoorOnScreen(x, z, screenRect) {
 const b=screenRect
 if(!b || ![b.minX,b.maxX,b.minZ,b.maxZ].every(Number.isFinite))return false
 return x>=b.minX && x<=b.maxX && z>=b.minZ && z<=b.maxZ
}
// 'sale_crowd' 묶음을 시각 목록(list = Enemies.jsx queue.staggered, takeDueStaggered로 꺼낸다)에 넣는다.
// 화면 안 문에서 나오는 몸(entry.shopDoor) 중 하나라도 있으면 묶음 전체를 목록에 넣고(화면 안 몸 = nowSec + 0.85초 + 엇갈림, 나머지 = 엇갈림만),
// 예고할 자리 [[x, z], …](화면 안 몸 자리)를 돌려준다. 화면 안 몸이 없으면 아무것도 넣지 않고 null(부르는 쪽이 예전 길로 낸다).
// 엇갈림 = 그 스테이지 earlyRowStagger 규칙(shouldStaggerExpansionBurst)이 이 줄에 걸릴 때의 i/n × spreadSec(scheduleStaggeredBurst와 같은 식).
export function scheduleSaleCrowdDoorWarning(list, stageId, evt, batch, nowSec, token, screenRect) {
 if(!Array.isArray(batch) || batch.length===0 || evt?.formation!==SALE_CROWD_FORMATION)return null
 const onScreen=batch.map(e=>Boolean(e?.shopDoor && e.pos && isSaleCrowdDoorOnScreen(e.pos[0],e.pos[2],screenRect)))
 if(!onScreen.some(Boolean))return null
 const spread=shouldStaggerExpansionBurst(stageId,evt,batch.length)?(EXPANSION_STAGES[stageId]?.earlyRowStagger?.spreadSec??0):0
 const warn=[]
 for(let i=0;i<batch.length;i++){
  const delay=onScreen[i]?SALE_CROWD_DOOR_WARNING_MS/1000:0
  list.push({atSec:nowSec+delay+spread*i/batch.length,entry:batch[i],token})
  if(onScreen[i])warn.push([batch[i].pos[0],batch[i].pos[2]])
 }
 return warn
}

// 노점 담당용: 지금 그 판매처를 밀고 있는 세일 손님 수(살아 있고 세일 창 안, 몸 가장자리가 노점 사각형에서 SALE_CROWD_PUSH_REACH 안).
// 건물 판매처(노점 아님)는 0. pool = enemyEntityPool, nowSec = 시뮬레이션 시계.
export function countSaleCrowdPushingShop(pool,stageId,shopId,nowSec,reach=SALE_CROWD_PUSH_REACH) {
 const goal=getSaleCrowdGoal(stageId,shopId)
 const index=getSaleCrowdShopIndex(stageId,shopId)
 if(!pool?.saleShop || !goal?.pushes || index<0)return 0
 const o=EXPANSION_STAGES[stageId].layout.obstacles.find(ob=>ob.id===goal.obstacleId)
 // 2026-12-09 스8 배치 A2: 돈 노점(yawDeg)은 노점 로컬 좌표로 잰다(회전 0이면 예전 식과 같다).
 const rot=expansionObstacleRotationY(o),c=Math.cos(rot),sn=Math.sin(rot)
 let n=0
 for(let i=0;i<=pool.highestActive;i++){
  if(pool.active[i]!==1 || pool.saleShop[i]!==index || !(pool.saleUntilSec[i]>nowSec))continue
  const r=enemyBodyRadiusOfScale(pool.visualScale[i])
  const dx=pool.posX[i]-o.xUnits,dz=pool.posZ[i]-o.zUnits
  const gx=Math.max(0,Math.abs(dx*c-dz*sn)-o.halfXUnits),gz=Math.max(0,Math.abs(dx*sn+dz*c)-o.halfZUnits)
  if(Math.hypot(gx,gz)<=r+reach)n++
 }
 return n
}
// 세일 일정 담당용: 살아 있는 세일 손님을 다른 판매처로 돌리거나(shopId) 놓아준다(shopId null → 보통 좀비). 돌린 수를 돌려준다.
// fromShopId를 주면 그 판매처 손님만. untilSec를 주면 창 끝도 바꾼다.
export function retargetSaleCrowd(pool,stageId,shopId,{ fromShopId=null, untilSec=null }={}) {
 if(!pool?.saleShop)return 0
 const from=fromShopId==null?-2:getSaleCrowdShopIndex(stageId,fromShopId)
 const goal=shopId?getSaleCrowdGoal(stageId,shopId):null
 const to=shopId?getSaleCrowdShopIndex(stageId,shopId):-1
 let n=0
 for(let i=0;i<=pool.highestActive;i++){
  if(pool.active[i]!==1 || pool.saleShop[i]<0 || (from!==-2 && pool.saleShop[i]!==from))continue
  if(!goal || to<0){pool.saleShop[i]=-1;pool.saleUntilSec[i]=0}
  else {pool.saleShop[i]=to;pool.saleGoalX[i]=goal.x;pool.saleGoalZ[i]=goal.z;if(Number.isFinite(untilSec))pool.saleUntilSec[i]=untilSec}
  n++
 }
 return n
}
// 풀 visualScale(= 스탯 scale × ENEMY_SIZE_MULTIPLIER 4/3) → 몸 반경(0.28 × scale × 4/3, bodyRadius와 같은 식).
function enemyBodyRadiusOfScale(visualScale) {
 return .28*(Number.isFinite(visualScale)&&visualScale>0?visualScale:4/3)
}

// 'assembly_row' — X축 평행 가로줄(조회 줄). side: top(화면 위 밖) / bottom·gate(화면 아래 밖, 정문 = +Z) / auto(경계까지 여유 큰 쪽).
// 실패한 슬롯만 건너뛴다(대체 위치 없음 = skip_individual).
export function expansionRowPositions(type,stageId,player,bounds,screenRect,count,side='top',obstacles=[],taken=[]) {
 const stage=EXPANSION_STAGES[stageId]
 if(!stage || !(count>0))return []
 const {scale,radius}=bodyRadius(type)
 // 2026-11-19 화면 밖 규칙(offscreenMarginUnits)이 있는 스테이지: 줄은 화면 끝에서 margin + 몸 반경 밖에 선다(몸 전체가 화면 밖 + 1u).
 // 경기장 끝에 막혀 화면 안에 걸리는 슬롯·플레이어에 너무 가깝거나 골대·다른 몸과 겹치는 슬롯은 버리지 않고
 // 가장 가까운 화면 밖 유효 점으로 옮긴다(같은 z 줄의 화면 좌우 바깥이 먼저 — 조회 줄이 화면 양옆에서 들어온다).
 const pad=offscreenPad(stage,radius,screenRect)
 const rowMargin=pad??ASSEMBLY_ROW_SCREEN_MARGIN
 const y=.25*scale*4/3
 const width=(count-1)*ASSEMBLY_ROW_SPACING
 const minCx=-bounds.halfX+radius+width/2, maxCx=bounds.halfX-radius-width/2
 const cx=minCx>maxCx?0:Math.min(maxCx,Math.max(minCx,player.x))
 const screen=screenRect??{minZ:player.z-12,maxZ:player.z+7}
 let resolved=side==='gate'?'bottom':side
 if(resolved==='auto') resolved=(screen.minZ+bounds.halfZ)>=(bounds.halfZ-screen.maxZ)?'top':'bottom'
 const zFor=(which)=>{
  const raw=which==='top'?screen.minZ-rowMargin-1e-6:screen.maxZ+rowMargin+1e-6
  return Math.min(bounds.halfZ-radius,Math.max(-bounds.halfZ+radius,raw))
 }
 let z=zFor(resolved)
 if(Math.abs(z-player.z)<ASSEMBLY_ROW_MIN_PLAYER_Z_GAP){
  const other=resolved==='top'?'bottom':'top'
  const z2=zFor(other)
  if(Math.abs(z2-player.z)>Math.abs(z-player.z)) z=z2
 }
 const out=[],placed=[...taken]
 for(let i=0;i<count;i++){
  const x=cx-width/2+i*ASSEMBLY_ROW_SPACING
  if(pad!=null){
   const [px,pz]=placeFixedOffscreen(x,z,radius,{bounds,obstacles,taken:placed,player,minPlayerDistance:ASSEMBLY_ROW_MIN_PLAYER_DISTANCE,screenRect,pad})
   const pos=[px,y,pz]
   out.push(pos);placed.push(pos)
   continue
  }
  if(!insideMap(x,z,radius,bounds))continue
  if(Math.hypot(x-player.x,z-player.z)<ASSEMBLY_ROW_MIN_PLAYER_DISTANCE)continue
  if(overlapsObstacle(x,z,radius,obstacles) || overlapsTaken(x,z,radius,placed))continue
  const pos=[x,y,z]
  out.push(pos);placed.push(pos)
 }
 return out
}

// 'track_lanes' — 트랙 직선 위 6지점(stage6 layout.trackLanePointsUnits), 6마리 넘으면 z +2.1u로 한 바퀴 더(최대 12).
// 2026-11-19 화면 밖 규칙(offscreenMarginUnits + screenRect)이 있으면: 화면 안(+ margin + 몸 반경)이거나 플레이어 4u 안이거나 겹치는 지점은
// 버리지 않고 ① 아직 안 쓴 다른 계주 지점(12점 중 화면 밖·유효, 원래 점에서 가까운 순) → ② 원래 점에서 가장 가까운 화면 밖 유효 점으로 옮긴다.
export function expansionTrackLanePositions(type,stageId,player,bounds,count,obstacles=[],taken=[],screenRect=null) {
 const stage=EXPANSION_STAGES[stageId]
 if(!stage || !(count>0))return []
 const {scale,radius}=bodyRadius(type)
 const y=.25*scale*4/3
 const out=[],placed=[...taken]
 const total=Math.min(count,TRACK_LANE_POINTS.length*2)
 const pad=offscreenPad(stage,radius,screenRect)
 if(pad!=null){
  const lanePoints=[...TRACK_LANE_POINTS.map(([x,z])=>[x,z]),...TRACK_LANE_POINTS.map(([x,z])=>[x,z+TRACK_LANE_SECOND_LAP_Z_OFFSET])]
  const used=new Set()
  const valid=([x,z])=>insideMap(x,z,radius,bounds) && Math.hypot(x-player.x,z-player.z)>=TRACK_LANE_MIN_PLAYER_DISTANCE
   && !overlapsObstacle(x,z,radius,obstacles) && !overlapsTaken(x,z,radius,placed) && !isInsideExpandedScreenRect(x,z,screenRect,pad)
  for(let i=0;i<total;i++){
   const own=lanePoints[i]
   let pick=null
   if(!used.has(i) && valid(own)){pick=own;used.add(i)}
   else {
    let best=-1,bestD=Infinity
    for(let k=0;k<lanePoints.length;k++){
     if(used.has(k) || k<total&&k>i)continue // 뒤에 올 자기 지점은 남겨 둔다
     if(!valid(lanePoints[k]))continue
     const d=Math.hypot(lanePoints[k][0]-own[0],lanePoints[k][1]-own[1])
     if(d<bestD){bestD=d;best=k}
    }
    if(best>=0){pick=lanePoints[best];used.add(best)}
    else pick=placeFixedOffscreen(own[0],own[1],radius,{bounds,obstacles,taken:placed,player,minPlayerDistance:TRACK_LANE_MIN_PLAYER_DISTANCE,screenRect,pad})
   }
   const pos=[pick[0],y,pick[1]]
   out.push(pos);placed.push(pos)
  }
  return out
 }
 for(let i=0;i<total;i++){
  const [bx,bz]=TRACK_LANE_POINTS[i%TRACK_LANE_POINTS.length]
  const x=bx,z=bz+(i>=TRACK_LANE_POINTS.length?TRACK_LANE_SECOND_LAP_Z_OFFSET:0)
  if(!insideMap(x,z,radius,bounds))continue
  if(Math.hypot(x-player.x,z-player.z)<TRACK_LANE_MIN_PLAYER_DISTANCE)continue
  if(overlapsObstacle(x,z,radius,obstacles) || overlapsTaken(x,z,radius,placed))continue
  const pos=[x,y,z]
  out.push(pos);placed.push(pos)
 }
 return out
}

// ── 2026-11-19 A8 ②: 90초 전 행 몸 나눠 내기(stage6 earlyRowStagger) ─────────────────────────────────────
// 같은 몸·같은 순서·같은 좌표(배치 때 뽑은 자리 — 나오는 순간 화면 밖 재확인은 드레인이 한다), 버리지 않는다.
// i번째 몸은 now + spreadSec × i / n 에 나온다(첫 몸은 즉시). 보스·한 마리 행은 대상이 아니다.
export function shouldStaggerExpansionBurst(stageId, evt, batchLength) {
 const policy=EXPANSION_STAGES[stageId]?.earlyRowStagger
 if(!policy || !evt || !(batchLength>1) || !Number.isFinite(evt.sec) || !(evt.sec<policy.beforeSec))return false
 return !EXPANSION_BOSSES[evt.type] && !/^B\d/.test(String(evt.type))
}
export function scheduleStaggeredBurst(list, stageId, batch, nowSec, token) {
 const spread=EXPANSION_STAGES[stageId]?.earlyRowStagger?.spreadSec??0
 for(let i=0;i<batch.length;i++) list.push({atSec:nowSec+spread*i/batch.length,entry:batch[i],token})
 return list
}
// 시각이 된 몸을 넣은 순서대로 꺼낸다(list는 제자리에서 줄어든다).
export function takeDueStaggered(list, nowSec, out=[]) {
 let w=0
 for(let r=0;r<list.length;r++){const item=list[r];if(item.atSec<=nowSec)out.push(item);else list[w++]=item}
 list.length=w
 return out
}
