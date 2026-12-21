import { EXPANSION_VISUALS, EXPANSION_STAGE_VISUALS } from './expansionVisuals.js'
import stage1FloorUrl from '../assets/background_floor/tile_stage01_honey.webp'
import stage2FloorUrl from '../assets/background_floor/tile_stage02_corridor_cream.webp'
import stage2EndWallUrl from '../assets/background_floor/stage02_corridor_end_wall.webp'
import pencilIconUrl from '../assets/weapon_icon/01_wea_pencil.png.webp'
import rulerIconUrl from '../assets/weapon_icon/02_wea_30ruller.png.webp'
import tumblerIconUrl from '../assets/weapon_icon/03_wea_tumbler.png.webp'
import scienceIconUrl from '../assets/weapon_icon/04_wea_science.png.webp'
import bellIconUrl from '../assets/weapon_icon/05_wea_bell.png.webp'
import stunGunIconUrl from '../assets/weapon_icon/06_wea_stungun.png.webp'
import onigiriIconUrl from '../assets/weapon_icon/07_wea_onigiri.png.webp'
import batteryIconUrl from '../assets/weapon_icon/08_wea_extrabattery.png.webp'
import starlinkIconUrl from '../assets/weapon_icon/09_wea_starlink.png.webp'
import compassIconUrl from '../assets/weapon_icon/10_wea_compass.png.webp'
import umbrellaIconUrl from '../assets/weapon_icon/11_wea_umb.png.webp'
import eraserIconUrl from '../assets/weapon_icon/12_wea_eraser.png.webp'
import boxCutterIconUrl from '../assets/weapon_icon/13_wea_boxcutter.webp'
import chibikoIconUrl from '../assets/weapon_icon/14_wea_chibiko.webp'
import hanakoIconUrl from '../assets/weapon_icon/15_wea_hanako.webp'
import inuconIconUrl from '../assets/weapon_icon/19_wea_inucon.webp'
import sharkMissileIconUrl from '../assets/weapon_icon/14_wea_shark_missile.webp'
import lanternIconUrl from '../assets/weapon_icon/16_wea_lantern.webp'
import bikittyCutterIconUrl from '../assets/weapon_icon/17_wea_bikitty_cutter.webp'
import lineDrawIconUrl from '../assets/weapon_icon/18_wea_line_draw.webp'
import { ENEMY_DEATH_COLLAPSE_STYLES } from './enemyDeathCollapse.js'
import {
  getFirebaseStudioRuntimeDataset,
  getFirebaseStudioRuntimeGeneration,
  setFirebaseStudioRuntimeDataset,
} from './studioRuntimeState.js'

export const GRAPHICS_STUDIO_TUNING_EVENT = 'escape-zombie-school.graphicsStudioTunings.changed'
export const STAGE_BOSS_PREVIEW_EVENT = 'escape-zombie-school.stageBossPreview.changed'
export const TEXTURE_DECALS_EVENT = 'escape-zombie-school.textureDecals.changed'
export const STAGE_LOCK_STUDIO_ITEM_ID = 'stage-lock'

export const TEXTURE_DECAL_FACE_AXES = Object.freeze(['+x', '-x', '+y', '-y', '+z', '-z'])

function isObsoleteStage2BossItemId(id) {
  const [family, type] = String(id ?? '').split('::', 1)[0].split('-')
  return family === 'zombie' && type === 'b02'
}

export function getStudioZombieItemId(type) {
  if (type === 'B02') return 'stage2-boss-v2'
  if (type === 'B03') return 'zombie-b03-pe-teacher'
  // E07은 SDF 기반 절차적 얼굴 드로잉 Studio 아이템을 사용한다.
  // 런타임 E07 매핑과 분리해 Firebase Studio 튜닝만 연결한다.
  if (type === 'E07') return 'zombie-procedural-face-test'
  return type === 'B04' ? 'zombie-b04-chef' : `zombie-${String(type).toLowerCase()}`
}

export const DEFAULT_TEXTURE_DECAL = Object.freeze({
  partId: '',
  faceAxis: '+z',
  imageDataUrl: '',
  offset: Object.freeze([0, 0]),
  scale: Object.freeze([0.4, 0.4]),
  rotation: 0,
})

export const DEFAULT_STUDIO_TUNING = Object.freeze({
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  positionX: 0,
  positionY: 0,
  positionZ: 0,
  outlineThickness: 1,
  outlineOpacity: 0.96,
  outlineColor: '#050209',
  color: '#ffffff',
  colorStrength: 0,
  saturation: 1,
  brightness: 1,
  emissiveIntensity: 0.14,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  animation: 'normal',
})

export const DEFAULT_STAGE_BOSS_PREVIEW = Object.freeze({
  // 144px 프레임을 얼굴/상반신으로 채우는 B01 기준 기본 zoom.
  // 라이브 실측(스튜디오 프리뷰를 로비 조건 144px로 강제해 브라우저 캡처):
  //   zoom 110 → B01 머리 전체가 상단 여백을 두고 프레임을 꽉 채움(권장),
  //   zoom 148 → 크라운이 상단에서 잘림. → 110 채택.
  // (B02는 올림머리로 크라운이 더 높아 StageBossPreview의 BOSS_PREVIEW_ZOOM_FACTOR로
  //  낮춰 같은 여백을 맞춘다.)
  zoom: 110,
  panX: 0,
  panY: 0,
})
export const STAGE_BOSS_PREVIEW_PAN_Y_RANGE = Object.freeze([-0.8, 0.5])

export const GRAPHICS_STUDIO_CATEGORIES = Object.freeze([
  { id: 'actor', label: 'Actor' },
  { id: 'enemy', label: 'Enemy' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'stageObject', label: 'Stage Object' },
  { id: 'floor', label: 'Floor' },
  { id: 'weapon', label: 'Weapon Model' },
  { id: 'vfx', label: 'VFX' },
  { id: 'title', label: 'Title Scene' },
  { id: 'ui', label: 'UI Overlay' },
])

const weaponVisuals = [
  ['weapon-pencil', 'Pencil', 'pencil', pencilIconUrl, 'components/Weapons/Pencil.jsx', 'weaponModel', 'PencilModel'],
  ['weapon-ruler', '30cm Ruler', 'ruler', rulerIconUrl, 'components/Weapons/SchoolBag.jsx', 'weaponModel', 'ThirtyCmRulerModel'],
  ['weapon-tumbler', 'Tumbler', 'tumbler', tumblerIconUrl, 'components/Weapons/Tumbler.jsx', 'weaponModel', 'TumblerModel'],
  ['weapon-science-flask', 'Science Flask', 'scienceFlask', scienceIconUrl, 'components/Weapons/Flask.jsx', 'weaponModel', 'FlaskModel'],
  ['weapon-bell', 'Bell', 'bell', bellIconUrl, 'components/Weapons/Bell.jsx', 'weaponModel', 'BellModel'],
  ['weapon-stun-gun', 'Stun Gun', 'stunGun', stunGunIconUrl, 'components/Weapons/StunGun.jsx', 'weaponModel', 'LightningBoltModel'],
  ['weapon-onigiri', 'Onigiri', 'onigiri', onigiriIconUrl, 'components/Weapons/Onigiri.jsx', 'weaponModel', 'OnigiiriModel'],
  ['weapon-extra-battery', 'Chocolate Box Upgrade Icon', 'extraBattery', batteryIconUrl, 'lib/upgrades.js', 'image'],
  ['weapon-starlink', 'Starlink', 'starlink', starlinkIconUrl, 'components/Weapons/Starlink.jsx', 'weaponModel', 'StrikeVisual'],
  ['weapon-compass', 'Compass', 'compass', compassIconUrl, 'components/Weapons/CompassBlade.jsx', 'weaponModel', 'CompassBladeModel'],
  ['weapon-umbrella', 'Umbrella', 'umbrella', umbrellaIconUrl, 'components/Weapons/UmbrellaGuard.jsx', 'weaponModel', 'UmbrellaModel'],
  ['weapon-eraser', 'Eraser', 'eraser', eraserIconUrl, 'components/Weapons/EraserBomb.jsx', 'weaponModel', 'EraserModel'],
  ['weapon-box-cutter', 'Box Cutter', 'boxCutter', boxCutterIconUrl, 'components/Weapons/BoxCutter.jsx', 'weaponModel', 'BoxCutterModel'],
  ['weapon-chibiko', 'Chibiko', 'chibiko', chibikoIconUrl, 'components/Weapons/Chibiko.jsx', 'weaponModel', 'ChibikoModel'],
  ['weapon-hanako', 'Hanako', 'hanako', hanakoIconUrl, 'components/Weapons/Hanako.jsx', 'weaponModel', 'HanakoModel'],
  ['weapon-inucon', 'Inucon', 'inucon', inuconIconUrl, 'components/Weapons/Inucon.jsx', 'weaponModel', 'InuconModel'],
  ['weapon-guided-missile', 'Guided Missile', 'guidedMissile', batteryIconUrl, 'components/Weapons/Missile.jsx', 'weaponModel', 'MissileBody'],
  ['weapon-shark-missile', 'Shark Missile', 'sharkMissile', sharkMissileIconUrl, 'components/Weapons/SharkMissile.jsx', 'weaponModel', 'SharkMissileModel'],
  ['weapon-student-lantern', 'Student Lantern', 'studentLantern', lanternIconUrl, 'components/Weapons/StudentLantern.jsx', 'weaponModel', 'StudentLanternVisual'],
  ['weapon-bikitty-cutter', 'Bikitty Cutter', 'bikittyCutter', bikittyCutterIconUrl, 'components/Weapons/BikittyCutter.jsx', 'weaponModel', 'BikittyCutterModel'],
  ['weapon-line-draw', 'Line Draw', 'lineDraw', lineDrawIconUrl, 'components/Weapons/LineDraw.jsx', 'weaponModel', 'LineDrawModel'],
]

const questVisualKinds = ['book', 'red-book', 'attendance-sheet', 'bandage', 'key', 'whistle', 'fuse', 'list', 'valve']

// 신규 일반 좀비 12종(E34-E45). 라벨만 이 파일에 둔다 — ZombieMesh.jsx가 이 모듈의
// getStudioZombieItemId를 import하므로 반대 방향 import는 순환이 된다.
// 아이템 id는 getStudioZombieItemId의 기본 규칙(`zombie-e34` …)을 그대로 쓴다.
const POSED_ZOMBIE_STUDIO_LABELS = Object.freeze({
  E34: 'Zombie E34 · 박자접기형',
  E35: 'Zombie E35 · 모서리비껴형',
  E36: 'Zombie E36 · 반걸음되짚기형',
  E37: 'Zombie E37 · 빗금엇갈림형',
  E38: 'Zombie E38 · 빈칸반응형',
  E39: 'Zombie E39 · 선끝접기형',
  E40: 'Zombie E40 · 중심축비틀기형',
  E41: 'Zombie E41 · 쌍박자교대형',
  E42: 'Zombie E42 · 반원발맞춤형',
  E43: 'Zombie E43 · 엇높이교차형',
  E44: 'Zombie E44 · 발맞춤후퇴형',
  E45: 'Zombie E45 · 무게중심넘김형',
})
export const POSED_ZOMBIE_STUDIO_TYPES = Object.freeze(Object.keys(POSED_ZOMBIE_STUDIO_LABELS))

export const GRAPHICS_STUDIO_CATALOG = Object.freeze([
  {
    id: 'player',
    category: 'actor',
    label: 'Player',
    source: 'components/PlayerMesh.jsx',
    previewKind: 'player',
    runtimePreviewSource: 'components/PlayerMesh.jsx',
    runtimePreviewComponent: 'PlayerMesh',
    applyTargets: ['components/PlayerMesh.jsx', 'lib/characterVisualScale.js', 'lib/toon.js'],
  },
  {
    id: 'player-v9',
    category: 'actor',
    label: 'Player V9',
    source: 'components/PlayerV9Model.jsx',
    previewKind: 'player',
    runtimePreviewSource: 'components/Player.jsx',
    runtimePreviewComponent: 'PlayerVisual',
    applyTargets: ['components/PlayerV9Model.jsx', 'components/Player.jsx'],
  },
  {
    id: 'player-rosari',
    category: 'actor',
    label: 'Player Rosari',
    source: 'components/PlayerRosariModel.jsx',
    previewKind: 'player',
    runtimePreviewSource: 'components/Player.jsx',
    runtimePreviewComponent: 'PlayerVisual',
    applyTargets: ['components/PlayerRosariModel.jsx', 'components/Player.jsx'],
  },
  // RZL/RZC(스테이지3 런좀비 크루)는 ZombieMesh.jsx에서 이미 StudioTunedGroup으로 감싸여
  // 게임 런타임 배선이 E01과 동일하다. 이 배열에서 빠져 있어 스튜디오에서 선택만 불가능했다.
  ...['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'RZL', 'RZC', 'RZT', 'RZG', 'B01', 'B02', 'B03', 'B04', 'B10', ...POSED_ZOMBIE_STUDIO_TYPES].map((type) => ({
    id: getStudioZombieItemId(type),
    category: 'enemy',
    label: POSED_ZOMBIE_STUDIO_LABELS[type] ?? (type === 'B02' ? 'Stage 2 Boss' : type === 'B03' ? 'Boss B03 · 몸짱 체육교사' : type === 'B04' ? 'Boss B04 · 주방장 좀비' : type === 'B10' ? 'Boss B10 · 교감 좀비' : type === 'RZL' ? 'Run Zombie · 리더' : type === 'RZC' ? 'Run Zombie · 크루' : type === 'RZT' ? 'Stage 2 Chase · 바바리맨' : type === 'RZG' ? 'Stage 2 Chase · 경비원' : `Zombie ${type}`),
    source: 'components/ZombieMesh.jsx',
    previewKind: 'zombie',
    runtimePreviewSource: 'components/Enemy.jsx',
    runtimePreviewComponent: 'EnemyVisual',
    zombieType: type,
    applyTargets: POSED_ZOMBIE_STUDIO_LABELS[type]
      ? ['components/ZombieMesh.jsx', 'components/ZombieInstanceLayer.jsx', 'components/Enemy.jsx', 'lib/toon.js']
      : type === 'B10'
        ? ['components/ZombieMesh.jsx', 'components/B10ViceBossMesh.jsx', 'components/Enemy.jsx', 'lib/toon.js']
        : ['components/ZombieMesh.jsx', 'components/Enemy.jsx', 'lib/toon.js'],
  })),
  {
    id: 'zombie-procedural-face-test',
    category: 'enemy',
    label: '실험 · SDF 절차적 얼굴 좀비',
    source: 'components/ProceduralFaceTestZombie.jsx',
    previewKind: 'proceduralFaceZombie',
    applyTargets: ['components/ProceduralFaceTestZombie.jsx', 'lib/toon.js'],
  },
  {
    id: 'actor-doge',
    category: 'actor',
    label: 'Doge',
    source: 'components/DogeMesh.jsx',
    previewKind: 'doge',
    applyTargets: ['components/DogeMesh.jsx', 'lib/toon.js'],
  },
  {
    id: 'enemy-matilda',
    category: 'enemy',
    label: 'Matilda',
    source: 'components/MatildaMesh.jsx',
    previewKind: 'matilda',
    runtimePreviewComponent: 'MatildaMesh',
    applyTargets: ['components/MatildaMesh.jsx', 'lib/toon.js'],
  },
  {
    id: 'pickup-gold-coin',
    category: 'pickup',
    label: 'Gold Coin',
    source: 'components/GoldCoin.jsx',
    previewKind: 'pickup',
    pickupType: 'goldCoin',
    applyTargets: ['components/GoldCoin.jsx', 'lib/pickup.js', 'lib/toon.js'],
  },
  {
    id: 'pickup-xp-textbook',
    category: 'pickup',
    label: 'XP Textbook',
    source: 'components/XpTextbook.jsx',
    previewKind: 'pickup',
    pickupType: 'xpTextbook',
    applyTargets: ['components/XpTextbook.jsx', 'lib/pickup.js', 'lib/toon.js'],
  },
  {
    id: 'pickup-xp-orb',
    category: 'pickup',
    label: 'XP Orb',
    source: 'components/XpOrb.jsx',
    previewKind: 'pickup',
    pickupType: 'xpOrb',
    applyTargets: ['components/XpOrb.jsx'],
  },
  {
    id: 'pickup-lunch-meal',
    category: 'pickup',
    label: 'Lunch Meal',
    source: 'components/LunchItems.jsx',
    previewKind: 'pickup',
    pickupType: 'lunchMeal',
    applyTargets: ['components/LunchItems.jsx', 'lib/toon.js'],
  },
  {
    id: 'pickup-lunch-milk',
    category: 'pickup',
    label: 'Lunch Milk',
    source: 'components/LunchItems.jsx',
    previewKind: 'pickup',
    pickupType: 'lunchMilk',
    applyTargets: ['components/LunchItems.jsx', 'lib/toon.js'],
  },
  {
    id: 'stage-object-desk',
    category: 'stageObject',
    label: 'Classroom Desk',
    source: 'components/StageObjects/ClassroomDesk.jsx',
    previewKind: 'stageObject',
    objectType: 'classroomDesk',
    variant: 'tilted',
    applyTargets: ['components/StageObjects/ClassroomDesk.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-chair',
    category: 'stageObject',
    label: 'Classroom Chair',
    source: 'components/StageObjects/ClassroomChair.jsx',
    previewKind: 'stageObject',
    objectType: 'classroomChair',
    variant: 'abandoned',
    applyTargets: ['components/StageObjects/ClassroomChair.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-classroom-seat',
    category: 'stageObject',
    label: 'Classroom Seat (desk + chair row)',
    source: 'components/StageObjects/ClassroomRowProps.jsx',
    previewKind: 'stageObject',
    objectType: 'classroomSeat',
    variant: 'notebook',
    applyTargets: ['components/StageObjects/ClassroomRowProps.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-teacher-podium',
    category: 'stageObject',
    label: "Teacher's Podium",
    source: 'components/StageObjects/ClassroomRowProps.jsx',
    previewKind: 'stageObject',
    objectType: 'teacherPodium',
    applyTargets: ['components/StageObjects/ClassroomRowProps.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-unconscious-student',
    category: 'stageObject',
    label: 'Unconscious Student',
    source: 'components/StageObjects/UnconsciousStudent.jsx',
    previewKind: 'stageObject',
    objectType: 'unconsciousStudent',
    variant: 'sideLeft',
    applyTargets: ['components/StageObjects/UnconsciousStudent.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-class-president-student',
    category: 'stageObject',
    label: 'Class President Student',
    source: 'components/StageObjects/ClassPresidentStudent.jsx',
    previewKind: 'stageObject',
    objectType: 'classPresidentStudent',
    variant: 'sideLeft',
    applyTargets: ['components/StageObjects/ClassPresidentStudent.jsx', 'components/StageObjects/UnconsciousStudent.jsx', 'components/StageObjects/propRendering.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-treasure-chest',
    category: 'stageObject',
    label: 'Treasure Chest',
    source: 'components/TreasureChest.jsx',
    previewKind: 'treasureChest',
    applyTargets: ['components/TreasureChest.jsx', 'lib/toon.js'],
  },
  {
    id: 'stage-object-escape-portal',
    category: 'stageObject',
    label: 'Escape Portal',
    source: 'components/EscapePortal.jsx',
    previewKind: 'escapePortal',
    applyTargets: ['components/EscapePortal.jsx', 'lib/portalVisualState.js'],
  },
  ...questVisualKinds.map((questVisualKind) => ({
    id: `quest-item-${questVisualKind}`,
    category: 'stageObject',
    label: `Quest Item / ${questVisualKind}`,
    source: 'components/QuestWorldLayer.jsx',
    previewKind: 'questItem',
    questVisualKind,
    applyTargets: ['components/QuestWorldLayer.jsx'],
  })),
  {
    id: 'stage-floor-stage1',
    category: 'floor',
    label: 'Stage 1 Floor',
    source: 'components/Floor.jsx',
    previewKind: 'floor',
    // Floor.jsx renders floors with materialTuning={false}; the preview must match.
    materialTuning: false,
    runtimePreviewComponent: 'FloorVisual',
    stageId: 'stage1',
    assetUrl: stage1FloorUrl,
    applyTargets: ['components/Floor.jsx', 'components/ClassroomFloor.jsx', 'lib/indoorFloorArt.js'],
  },
  {
    id: 'stage-floor-stage2',
    category: 'floor',
    label: 'Stage 2 Corridor Floor',
    source: 'components/Floor.jsx',
    previewKind: 'floor',
    // Floor.jsx renders floors with materialTuning={false}; the preview must match.
    materialTuning: false,
    runtimePreviewComponent: 'FloorVisual',
    stageId: 'stage2',
    assetUrl: stage2FloorUrl,
    companionAssetUrl: stage2EndWallUrl,
    applyTargets: [
      'components/Floor.jsx',
      'components/ClassroomFloor.jsx',
      'lib/stage2CorridorWall.js',
      'assets/background_floor/tile_stage02_corridor_cream.webp',
      'assets/background_floor/stage02_corridor_end_wall.webp',
    ],
  },
  {
    id: 'weapon-starlink-satellite',
    category: 'weapon',
    label: 'Starlink Satellite Model',
    source: 'components/Weapons/StarlinkSatellite.jsx',
    previewKind: 'starlinkSatellite',
    assetUrl: starlinkIconUrl,
    applyTargets: ['components/Weapons/StarlinkSatellite.jsx', 'lib/starlinkCrash.js', 'lib/toon.js'],
  },
  {
    id: 'weapon-starlink-crash-fall',
    category: 'weapon',
    label: 'Starlink Crash 01 - Falling',
    source: 'components/Weapons/StarlinkSatellite.jsx',
    previewKind: 'starlinkCrash',
    crashPhase: 'falling',
    assetUrl: starlinkIconUrl,
    applyTargets: ['components/Weapons/StarlinkSatellite.jsx', 'lib/starlinkCrash.js', 'lib/toon.js'],
  },
  {
    // TitleScene3D.jsx가 StarlinkSatelliteModel에 이 studioItemId를 넘겨 이미 게임에 배선돼 있는데
    // 카탈로그에만 없어서 스튜디오에서 선택이 불가능했다.
    id: 'title-crashed-starlink',
    category: 'title',
    label: '타이틀 · 추락한 스타링크',
    source: 'components/Weapons/StarlinkSatellite.jsx',
    previewKind: 'starlinkSatellite',
    assetUrl: starlinkIconUrl,
    applyTargets: ['components/TitleScene3D.jsx', 'components/Weapons/StarlinkSatellite.jsx', 'lib/toon.js'],
  },
  {
    id: 'weapon-starlink-crash-impact',
    category: 'weapon',
    label: 'Starlink Crash 02 - Impact',
    source: 'components/Weapons/StarlinkSatellite.jsx',
    previewKind: 'starlinkCrash',
    crashPhase: 'impact',
    assetUrl: starlinkIconUrl,
    applyTargets: ['components/Weapons/StarlinkSatellite.jsx', 'lib/starlinkCrash.js', 'lib/toon.js'],
  },
  {
    id: 'actor-zomlonbisk',
    category: 'actor',
    label: 'Zomlonbisk',
    source: 'components/Weapons/StarlinkSatellite.jsx',
    previewKind: 'zomlonbisk',
    applyTargets: ['components/Weapons/StarlinkSatellite.jsx', 'lib/starlinkCrash.js', 'lib/toon.js'],
  },
  {
    // 패러디 전기차(멜론마스크 제작). 비주얼 전용 — 돌진 이벤트 게임플레이는 아직 없다.
    // 미리보기는 평시 1.6초 → 예고 1.4초(꼬리 라이트바·헤드램프 맥동)를 반복한다.
    id: 'actor-sltera',
    category: 'actor',
    label: 'Sltera (멜론마스크)',
    source: 'components/SlteraCar.jsx',
    previewKind: 'slteraCar',
    applyTargets: ['components/SlteraCar.jsx', 'lib/toon.js'],
  },
  {
    // 니쿠오가 타는 슈퍼스포츠 오토바이(모델 전용, 2026-11-28). 게임플레이·레이서 연결 없음.
    id: 'actor-nikuo-bike',
    category: 'actor',
    label: '니쿠오 오토바이 비씨알',
    source: 'components/NikuoBike.jsx',
    previewKind: 'nikuoBike',
    applyTargets: ['components/NikuoBike.jsx', 'lib/toon.js'],
  },
  ...weaponVisuals.map(([id, label, weaponType, assetUrl, implementationTarget, previewKind = 'weaponModel', runtimePreviewComponent]) => ({
    id,
    category: 'weapon',
    label,
    source: previewKind === 'image'
      ? `assets/weapon_icon/${assetUrl.split('/').at(-1)}`
      : implementationTarget,
    previewKind,
    weaponType,
    ...(runtimePreviewComponent ? { runtimePreviewComponent } : {}),
    assetUrl,
    applyTargets: [`assets/weapon_icon/${assetUrl.split('/').at(-1)}`, implementationTarget],
  })),
  {
    id: 'vfx-hit-spark',
    category: 'vfx',
    label: 'Hit Spark',
    source: 'components/VFXLayer.jsx',
    previewKind: 'vfx',
    runtimePreviewComponent: 'HitSpark',
    vfxType: 'hitSpark',
    applyTargets: ['components/VFXLayer.jsx', 'lib/vfxPalette.js', 'lib/enemyHitVfx.js'],
  },
  {
    id: 'stage-object-corridor-lockers',
    category: 'stageObject',
    label: 'Corridor Locker Bank',
    source: 'components/StageObjects/CorridorProps.jsx',
    previewKind: 'stageObject',
    objectType: 'corridorLockerBank',
    applyTargets: ['components/StageObjects/CorridorProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-corridor-janitor-cart',
    category: 'stageObject',
    label: 'Corridor Janitor Cart',
    source: 'components/StageObjects/CorridorProps.jsx',
    previewKind: 'stageObject',
    objectType: 'corridorJanitorCart',
    applyTargets: ['components/StageObjects/CorridorProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-corridor-lost-found-board',
    category: 'stageObject',
    label: 'Lost and Found Board',
    source: 'components/StageObjects/CorridorProps.jsx',
    previewKind: 'stageObject',
    objectType: 'corridorLostFoundBoard',
    applyTargets: ['components/StageObjects/CorridorProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  // ── 체육관(stage3) 프랍 10종. id는 GymProps.jsx의 StudioTunedGroup itemId와 정확히 일치해야 한다. ──
  {
    id: 'stage-object-gym-basketball-hoop',
    category: 'stageObject',
    label: 'Basketball Hoop',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'basketballHoop',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-ball-cart',
    category: 'stageObject',
    label: 'Basketball Ball Cart',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'basketballBallCart',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-basketballs',
    category: 'stageObject',
    label: 'Basketball Cluster',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'basketballCluster',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-bench',
    category: 'stageObject',
    label: 'Gym Bench',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymBench',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-training-cones',
    category: 'stageObject',
    label: 'Training Cones',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymTrainingCones',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-mats',
    category: 'stageObject',
    label: 'Gym Mats',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymMats',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-scoreboard',
    category: 'stageObject',
    label: 'Gym Scoreboard',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymScoreboard',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-banner',
    category: 'stageObject',
    label: 'Sports Day Banner',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymBanner',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-exit-door',
    category: 'stageObject',
    label: 'Gym Exit Door',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymExitDoor',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-gym-equipment-spill',
    category: 'stageObject',
    label: 'Gym Equipment Spill',
    source: 'components/StageObjects/GymProps.jsx',
    previewKind: 'stageObject',
    objectType: 'gymEquipmentSpill',
    applyTargets: ['components/StageObjects/GymProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  // ── 급식실(stage4) 주방 프랍 9종. id는 KitchenProps.jsx의 StudioTunedGroup itemId와 정확히 일치해야 한다. ──
  {
    id: 'stage-object-kitchen-prep-table',
    category: 'stageObject',
    label: 'Kitchen Prep Table',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenPrepTable',
    variant: 'pans',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-cook-line',
    category: 'stageObject',
    label: 'Kitchen Cook Line',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenCookLine',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-sink-counter',
    category: 'stageObject',
    label: 'Kitchen Sink Counter',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenSinkCounter',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-refrigerator',
    category: 'stageObject',
    label: 'Kitchen Refrigerator',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenRefrigerator',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-tray-rack',
    category: 'stageObject',
    label: 'Kitchen Tray Rack',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenTrayRack',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-shelf-cart',
    category: 'stageObject',
    label: 'Kitchen Shelf Cart',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenShelfCart',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-trash-bins',
    category: 'stageObject',
    label: 'Kitchen Trash Bins',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenTrashBins',
    variant: 'wheelie',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-crate-stack',
    category: 'stageObject',
    label: 'Kitchen Crate Stack',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenCrateStack',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-kitchen-clutter',
    category: 'stageObject',
    label: 'Kitchen Clutter',
    source: 'components/StageObjects/KitchenProps.jsx',
    previewKind: 'stageObject',
    objectType: 'kitchenClutter',
    variant: 'trays',
    applyTargets: ['components/StageObjects/KitchenProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  // ── 교무실(stage5) 프랍 6종. id는 StaffroomProps.jsx의 StudioTunedGroup itemId와 정확히 일치해야 한다. ──
  {
    id: 'stage-object-staffroom-desk-island',
    category: 'stageObject',
    label: "Staff Room Desk Island",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomDeskIsland',
    variant: 'long',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-staffroom-vice-desk',
    category: 'stageObject',
    label: "Vice Principal's Desk",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomViceDesk',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-staffroom-copier',
    category: 'stageObject',
    label: "Staff Room Copier",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomCopier',
    variant: 'jammed',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-staffroom-entrance-door',
    category: 'stageObject',
    label: "Main Entrance Door",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomEntranceDoor',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-staffroom-speaker',
    category: 'stageObject',
    label: "PA Speaker",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomSpeaker',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'stage-object-staffroom-clutter',
    category: 'stageObject',
    label: "Approval Papers",
    source: 'components/StageObjects/StaffroomProps.jsx',
    previewKind: 'stageObject',
    objectType: 'staffroomClutter',
    variant: 'papers',
    applyTargets: ['components/StageObjects/StaffroomProps.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  // KayKit Furniture Bits(CC0) 프랍 — 런타임은 kind별 InstancedMesh 묶음(components/StageObjects/KaykitProps.jsx).
  {
    id: 'stage-object-kaykit-classroom-desk',
    category: 'stageObject',
    label: 'Classroom Desk (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'classroomDesk',
    variant: 'tilted',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-classroom-chair',
    category: 'stageObject',
    label: 'Classroom Chair (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'classroomChair',
    variant: 'abandoned',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-kitchen-prep-table',
    category: 'stageObject',
    label: 'Kitchen Prep Table (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'kitchenPrepTable',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-kitchen-shelf-cart',
    category: 'stageObject',
    label: 'Kitchen Shelf Cart (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'kitchenShelfCart',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-staffroom-desk-island',
    category: 'stageObject',
    label: 'Staff Room Desk Island (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'staffroomDeskIsland',
    variant: 'long',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-staffroom-vice-desk',
    category: 'stageObject',
    label: "Vice Principal's Desk (KayKit)",
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'staffroomViceDesk',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-staffroom-clutter',
    category: 'stageObject',
    label: 'Staff Room Clutter (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'staffroomClutter',
    variant: 'papers',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-kaykit-staffroom-board',
    category: 'stageObject',
    label: 'Staff Room Notice Board (KayKit)',
    source: 'components/StageObjects/KaykitProps.jsx',
    previewKind: 'kaykitProp',
    kaykitKind: 'staffroomBoard',
    applyTargets: ['components/StageObjects/KaykitProps.jsx', 'components/StageObjects/kaykitPropRecipes.js', 'lib/kaykitFurniture.js'],
  },
  {
    id: 'stage-object-pressure-cauldron',
    category: 'stageObject',
    label: 'Stage 4 Pressure Cauldron',
    source: 'components/StageObjects/PressureCauldron.jsx',
    previewKind: 'stageObject',
    objectType: 'pressureCauldron',
    applyTargets: ['components/StageObjects/PressureCauldron.jsx', 'components/StageObjects/stageObjectPlacements.js', 'lib/toon.js'],
  },
  {
    id: 'vfx-zombie-spawn-puff',
    category: 'vfx',
    label: 'Zombie Spawn Puff',
    source: 'components/Enemy.jsx',
    previewKind: 'vfx',
    runtimePreviewComponent: 'SpawnSmokeEffect',
    vfxType: 'spawnSmoke',
    applyTargets: ['components/Enemy.jsx', 'assets/effects/spawn_smoke_puff.webp'],
  },
  {
    id: 'vfx-charge-warning',
    category: 'vfx',
    label: 'Charge Warning',
    source: 'components/VFXLayer.jsx',
    previewKind: 'vfx',
    runtimePreviewComponent: 'ChargeWarningLine',
    vfxType: 'chargeWarning',
    applyTargets: ['components/VFXLayer.jsx', 'lib/vfxPalette.js', 'lib/vfxGeometry.js'],
  },
  {
    id: 'vfx-pickup-pop',
    category: 'vfx',
    label: 'Pickup Pop',
    source: 'components/VFXLayer.jsx',
    previewKind: 'vfx',
    runtimePreviewComponent: 'PickupPop',
    vfxType: 'pickupPop',
    applyTargets: ['components/VFXLayer.jsx', 'lib/vfxPalette.js', 'lib/vfxMath.js'],
  },
  {
    id: 'enemy-projectile-e04',
    category: 'vfx',
    label: 'Enemy Projectile',
    source: 'components/EnemyProjectileVisual.jsx',
    previewKind: 'projectile',
    runtimePreviewComponent: 'EnemyProjectileVisual',
    applyTargets: ['components/EnemyProjectileVisual.jsx', 'components/Enemy.jsx', 'lib/stage2ProjectileRules.js', 'lib/toon.js'],
  },
  {
    id: 'enemy-death-collapse',
    category: 'vfx',
    label: 'Zombie Death 00 - Cycle',
    source: 'components/EnemyDeathCollapse.jsx',
    previewKind: 'enemyCollapse',
    applyTargets: ['components/EnemyDeathCollapse.jsx', 'lib/enemyDeathCollapse.js', 'components/ZombieMesh.jsx', 'lib/toon.js'],
  },
  ...ENEMY_DEATH_COLLAPSE_STYLES.map((deathStyle, index) => {
    const number = String(index + 1).padStart(2, '0')
    return {
      id: `enemy-death-${number}`,
      category: 'vfx',
      label: `Zombie Death ${number} - ${deathStyle}`,
      source: 'components/EnemyDeathCollapse.jsx',
      previewKind: 'enemyCollapse',
      deathStyle,
      deathStyleIndex: index,
      applyTargets: ['components/EnemyDeathCollapse.jsx', 'lib/enemyDeathCollapse.js', 'components/ZombieMesh.jsx', 'lib/toon.js'],
    }
  }),
  {
    id: 'title-scene',
    category: 'title',
    label: 'Title Scene 3D',
    source: 'components/TitleScene3D.jsx',
    previewKind: 'titleScene',
    applyTargets: ['components/TitleScene3D.jsx', 'components/TitleScreen.jsx', 'lib/toon.js'],
  },
  {
    id: STAGE_LOCK_STUDIO_ITEM_ID,
    category: 'ui',
    label: 'Stage Lock',
    source: 'components/StageLock.jsx',
    previewKind: 'stageLock',
    runtimePreviewComponent: 'StageLockModel',
    applyTargets: ['components/StageLock.jsx', 'components/GraphicsStudioPreview.jsx', 'lib/toon.js'],
  },
  {
    id: 'ui-mini-health-bar',
    category: 'ui',
    label: 'Mini Health Bar',
    source: 'components/MiniHealthBar.jsx',
    previewKind: 'healthBar',
    applyTargets: ['components/MiniHealthBar.jsx', 'components/Enemy.jsx'],
  },
  ...Object.values(EXPANSION_VISUALS).map((def) => ({
    id: def.studioItemId, category: 'enemy', label: `${def.id} · ${def.label}`,
    source: 'components/expansion/ExpansionZombieMesh.jsx', previewKind: 'zombie',
    runtimePreviewSource: 'components/Enemy.jsx', runtimePreviewComponent: 'EnemyVisual',
    zombieType: def.id,
    applyTargets: ['components/expansion/ExpansionZombieMesh.jsx', 'components/expansion/ExpansionZombieInstanceLayer.jsx', 'lib/expansionVisuals.js'],
  })),
  ...Object.entries(EXPANSION_STAGE_VISUALS).map(([stageId, def]) => ({
    id: `stage-floor-${stageId}`, category: 'floor', label: `${stageId} · ${def.label}`,
    source: 'components/expansion/ExpansionStageEnvironment.jsx', previewKind: 'floor',
    runtimePreviewComponent: 'FloorVisual', stageId,
    applyTargets: ['components/Floor.jsx', 'components/expansion/ExpansionStageEnvironment.jsx', 'lib/expansionVisuals.js'],
  })),
])

const NUMERIC_RANGES = Object.freeze({
  scale: [0.35, 2.5],
  scaleX: [0.35, 2.5],
  scaleY: [0.35, 2.5],
  scaleZ: [0.35, 2.5],
  positionX: [-3, 3],
  positionY: [-3, 3],
  positionZ: [-3, 3],
  outlineThickness: [0.4, 2.2],
  outlineOpacity: [0, 1],
  colorStrength: [0, 1],
  saturation: [0.1, 1.8],
  brightness: [0.35, 1.8],
  emissiveIntensity: [0, 1.2],
  rotationX: [-180, 180],
  rotationY: [-180, 180],
  rotationZ: [-180, 180],
})

const VALID_ANIMATIONS = new Set(['normal', 'warn', 'charge', 'stun', 'lantern', 'lanternFlashlight'])

function clampNumber(value, [min, max], fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function normalizeHexColor(value, fallback) {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  const short = trimmed.match(/^#([0-9a-fA-F]{3})$/)
  if (short) {
    return `#${short[1].split('').map((char) => char + char).join('')}`.toLowerCase()
  }
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase()
  return fallback
}

export function normalizeStageBossPreview(input = {}) {
  const source = input && typeof input === 'object' ? input : {}
  return {
    // Lower bound 1, not 0: an orthographic zoom of 0 divides the frustum by zero
    // (NaN projection) and blanks the boss card. Also clamps already-saved payloads.
    zoom: Math.round(clampNumber(source.zoom, [1, 180], DEFAULT_STAGE_BOSS_PREVIEW.zoom)),
    panX: Number(clampNumber(source.panX, [-2, 2], DEFAULT_STAGE_BOSS_PREVIEW.panX).toFixed(2)),
    panY: Number(clampNumber(source.panY, STAGE_BOSS_PREVIEW_PAN_Y_RANGE, DEFAULT_STAGE_BOSS_PREVIEW.panY).toFixed(2)),
  }
}

export function normalizeStudioTuning(input = {}) {
  const source = input && typeof input === 'object' ? input : {}
  const normalized = { ...DEFAULT_STUDIO_TUNING }

  for (const [key, range] of Object.entries(NUMERIC_RANGES)) {
    normalized[key] = clampNumber(source[key], range, DEFAULT_STUDIO_TUNING[key])
  }

  normalized.scale = Number(normalized.scale.toFixed(2))
  normalized.scaleX = Number(normalized.scaleX.toFixed(2))
  normalized.scaleY = Number(normalized.scaleY.toFixed(2))
  normalized.scaleZ = Number(normalized.scaleZ.toFixed(2))
  normalized.positionX = Number(normalized.positionX.toFixed(2))
  normalized.positionY = Number(normalized.positionY.toFixed(2))
  normalized.positionZ = Number(normalized.positionZ.toFixed(2))
  normalized.outlineThickness = Number(normalized.outlineThickness.toFixed(2))
  normalized.outlineOpacity = Number(normalized.outlineOpacity.toFixed(2))
  normalized.colorStrength = Number(normalized.colorStrength.toFixed(2))
  normalized.saturation = Number(normalized.saturation.toFixed(2))
  normalized.brightness = Number(normalized.brightness.toFixed(2))
  normalized.emissiveIntensity = Number(normalized.emissiveIntensity.toFixed(2))
  normalized.rotationX = Math.round(normalized.rotationX)
  normalized.rotationY = Math.round(normalized.rotationY)
  normalized.rotationZ = Math.round(normalized.rotationZ)
  normalized.outlineColor = normalizeHexColor(source.outlineColor, DEFAULT_STUDIO_TUNING.outlineColor)
  normalized.color = normalizeHexColor(source.color, DEFAULT_STUDIO_TUNING.color)
  normalized.animation = VALID_ANIMATIONS.has(source.animation) ? source.animation : DEFAULT_STUDIO_TUNING.animation

  return normalized
}

// ?곗뭡 1?덉씠?? ?쒓퉭???뚰듃(studioPartId)???듭빱. 鍮꾧컼泥?臾댄슚 ?대?吏 ?낅젰? null濡?嫄몃윭?몃떎.
export function normalizeTextureDecal(input) {
  if (!input || typeof input !== 'object') return null
  if (typeof input.partId !== 'string' || !input.partId) return null
  if (typeof input.imageDataUrl !== 'string' || !input.imageDataUrl.startsWith('data:image/')) return null

  const offset = Array.isArray(input.offset) ? input.offset : []
  const scale = Array.isArray(input.scale) ? input.scale : []
  return {
    partId: input.partId,
    faceAxis: TEXTURE_DECAL_FACE_AXES.includes(input.faceAxis) ? input.faceAxis : DEFAULT_TEXTURE_DECAL.faceAxis,
    imageDataUrl: input.imageDataUrl,
    offset: [
      Number(clampNumber(offset[0], [-3, 3], 0).toFixed(2)),
      Number(clampNumber(offset[1], [-3, 3], 0).toFixed(2)),
    ],
    scale: [
      Number(clampNumber(scale[0], [0.05, 4], DEFAULT_TEXTURE_DECAL.scale[0]).toFixed(2)),
      Number(clampNumber(scale[1], [0.05, 4], DEFAULT_TEXTURE_DECAL.scale[1]).toFixed(2)),
    ],
    rotation: Math.round(clampNumber(input.rotation, [-180, 180], 0)),
  }
}

// { itemId: TextureDecal[] } 留??뺢퇋????臾댄슚 ?덉씠???쒓굅, 鍮?諛곗뿴 ??ぉ ??젣
export function normalizeTextureDecalMap(input) {
  if (!input || typeof input !== 'object') return {}
  return Object.fromEntries(
    Object.entries(input)
      .map(([itemId, layers]) => {
        assertSupportedStudioItemId(itemId)
        return [
          itemId,
          (Array.isArray(layers) ? layers : []).map(normalizeTextureDecal).filter(Boolean),
        ]
      })
      .filter(([, layers]) => layers.length > 0),
  )
}

export function loadTextureDecals(storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  return normalizeTextureDecalMap(getFirebaseStudioRuntimeDataset('decals'))
}

// ponytail: base64 ?꾨쿋?? 而ㅼ?硫??먯뀑?뚯씪 ?뚯씠?꾨씪?몄쑝濡?
export function saveTextureDecals(decals, storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  const normalized = normalizeTextureDecalMap(decals)
  setFirebaseStudioRuntimeDataset('decals', normalized)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TEXTURE_DECALS_EVENT, { detail: normalized }))
  }
  return normalized
}

export function getStudioItemById(id) {
  assertSupportedStudioItemId(id)
  return GRAPHICS_STUDIO_CATALOG.find((item) => item.id === id) ?? GRAPHICS_STUDIO_CATALOG[0]
}

export function assertSupportedStudioItemId(id) {
  const rootId = String(id ?? '').split('::', 1)[0]
  if (isObsoleteStage2BossItemId(rootId)) {
    const error = new Error(`Unsupported legacy Stage 2 boss Studio item: ${rootId}`)
    error.name = 'LegacyStage2BossStudioError'
    throw error
  }
  return id
}

export function normalizeStudioTuningMap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  return Object.fromEntries(
    Object.entries(input).map(([itemId, tuning]) => {
      assertSupportedStudioItemId(itemId)
      return [itemId, normalizeStudioTuning(tuning)]
    }),
  )
}

function mergeStudioTuningPatches(tunings, patches) {
  const merged = { ...tunings }
  if (!patches || typeof patches !== 'object' || Array.isArray(patches)) {
    return normalizeStudioTuningMap(merged)
  }
  Object.entries(patches).forEach(([itemId, patch]) => {
    const current = merged[itemId]
    merged[itemId] = {
      ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}),
      ...(patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {}),
    }
  })
  return normalizeStudioTuningMap(merged)
}

export function loadStudioTunings(storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  return normalizeStudioTuningMap(getFirebaseStudioRuntimeDataset('tunings'))
}

export function saveStudioTunings(tunings, storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  const existing = loadStudioTunings()
  const normalized = mergeStudioTuningPatches(existing, tunings)
  setFirebaseStudioRuntimeDataset('tunings', normalized)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GRAPHICS_STUDIO_TUNING_EVENT, { detail: normalized }))
  }
  return normalized
}

export function loadStageBossPreview(storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  const framing = getFirebaseStudioRuntimeDataset('stageBossPreview')
  if (!isCompleteStageBossPreview(framing)) {
    return DEFAULT_STAGE_BOSS_PREVIEW
  }
  return normalizeStageBossPreview(framing)
}

export function saveStageBossPreview(framing, storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  const normalized = normalizeStageBossPreview(framing)
  setFirebaseStudioRuntimeDataset('stageBossPreview', normalized)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STAGE_BOSS_PREVIEW_EVENT, { detail: normalized }))
  }
  return normalized
}

function isCompleteStageBossPreview(value) {
  return !!value
    && typeof value === 'object'
    && !Array.isArray(value)
    && ['zoom', 'panX', 'panY'].every((key) => Number.isFinite(value[key]))
}

let studioResetBaseline = null
let studioResetBaselineGeneration = -1

export function loadStudioResetBaseline(storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  if (studioResetBaselineGeneration !== getFirebaseStudioRuntimeGeneration()) return {}
  return studioResetBaseline ?? {}
}

export function ensureStudioResetBaseline(tunings = loadStudioTunings(), storage) {
  if (storage) throw new TypeError('Graphics Studio storage adapters are forbidden. Firebase runtime only.')
  const existing = loadStudioResetBaseline()
  if (Object.keys(existing).length) return existing

  const normalized = Object.fromEntries(
    Object.entries(tunings ?? {}).map(([itemId, tuning]) => [itemId, normalizeStudioTuning(tuning)]),
  )
  studioResetBaseline = normalized
  studioResetBaselineGeneration = getFirebaseStudioRuntimeGeneration()
  return normalized
}

export function serializeStudioSnapshot({ selectedItemId = 'player', tunings = loadStudioTunings(), stageBossPreview = loadStageBossPreview(), decals = loadTextureDecals() } = {}) {
  const selectedItem = getStudioItemById(selectedItemId)
  const normalizedTunings = Object.fromEntries(
    Object.entries(tunings ?? {}).map(([itemId, tuning]) => [itemId, normalizeStudioTuning(tuning)]),
  )

  return JSON.stringify({
    tool: 'graphics-studio',
    version: 1,
    generatedAt: new Date().toISOString(),
    selectedItem: {
      id: selectedItem.id,
      label: selectedItem.label,
      category: selectedItem.category,
      source: selectedItem.source,
      applyTargets: selectedItem.applyTargets,
    },
    tunings: normalizedTunings,
    stageBossPreview: normalizeStageBossPreview(stageBossPreview),
    decals: normalizeTextureDecalMap(decals),
  }, null, 2)
}
