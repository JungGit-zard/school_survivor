import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  TITLE_BOARD_BACK_LIMIT_Z,
  TITLE_PLAYER_RUN_BASE_POSITION,
  TITLE_PLAYER_RUN_BASE_ROTATION,
  TITLE_PLAYER_RUN_BOUNCE_Y,
  TITLE_PLAYER_RUN_SPEED,
  TITLE_PLAYER_RUN_SWAY_X,
  TITLE_SCENE_BASE_POSITION,
  TITLE_SCENE_DIRECTION,
  TITLE_ZOMBIE_GROUND_LIFT_Y,
  TITLE_DAYLIGHT,
  TITLE_CHRISTMAS_NIGHT,
  TITLE_CHRISTMAS_TREE,
  TITLE_CHRISTMAS_SNOWMAN,
  TITLE_FLOOR_CHALK_COLOR,
  TITLE_FLOOR_COLOR,
  applyTitlePlayerRunFrame,
  applyTitleCharacterOutline,
  clampTitleBackgroundZ,
  disposeTitleCharacterOutlines,
  getTitleSceneRootPosition,
  prepareTitleCharactersForStudioUpdate,
  resolveTitleBossCast,
  TITLE_KAYKIT_EXTRA_PROPS,
} from './TitleScene3D.jsx'
import { applyStudioTuning } from './StudioTunedGroup.jsx'
import { sunnyPalette } from '../lib/uiStyle.js'

describe('TitleScene3D direction', () => {
  it('uses the Studio preview bypass only for an explicit Studio preview, while preserving title-root offsets', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(TITLE_SCENE_BASE_POSITION).toEqual([0, -1.15, 0])
    expect(getTitleSceneRootPosition({ position: [0.25, -0.4, 0.6] })).toEqual([0.25, expect.closeTo(-1.55), 0.6])
    expect(source).toContain('const studioMode = studioTuning != null')
    expect(source).toContain('{studioMode ? (')
    expect(source).toContain('<StudioTuningSnapshotProvider datasets={FROZEN_STUDIO_SNAPSHOT.datasets}>')
    expect(source).not.toContain('<StudioTuningPreviewProvider>\n        {sceneRoot}\n      </StudioTuningPreviewProvider>')
    const runtimeRootStart = source.indexOf('<StudioTunedGroup itemId="title-scene">')
    const runtimeRootEnd = source.indexOf('</StudioTunedGroup>', runtimeRootStart)
    const runtimeRoot = source.slice(runtimeRootStart, runtimeRootEnd)
    expect(runtimeRootStart).toBeGreaterThan(-1)
    expect(runtimeRoot).toContain('{sceneRoot}')
    expect(runtimeRoot).not.toContain('StudioTuningPreviewProvider')
  })

  it('lifts every title zombie family above the floor without changing model internals', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(TITLE_ZOMBIE_GROUND_LIFT_Y).toBe(0.16)
    expect(source.match(/const liftedPosition = \[position\[0\], position\[1\] \+ TITLE_ZOMBIE_GROUND_LIFT_Y, position\[2\]\]/g)).toHaveLength(3)
    expect(source).toContain('ref.current.position.y = liftedPosition[1] + Math.sin(t * 2.1) * 0.035')
    expect(source).toContain('ref.current.position.y = liftedPosition[1] + Math.sin(t * 1.9) * 0.035')
    expect(source.match(/position=\{liftedPosition\}/g)).toHaveLength(3)
  })

  it('keeps the title scene focused on exit and zombie pursuit', () => {
    expect(TITLE_SCENE_DIRECTION.scene).toMatchObject({
      exitGlow: true,
      infectionStreaks: 2,
      zombieStudents: 5,
      bossZombies: 3,
      bossZombiesMax: 5,
      matildaPursuers: 1,
      dancingDoges: 2,
      nikuoPassBy: 1,
      realForegroundResources: [
        'ZombieMesh',
        'MatildaMesh',
        'ClassroomDesk',
        'ClassroomChair',
        'KaykitPropModel',
        'UnconsciousStudent',
      ],
    })
  })

  it('puts standing students behind the title weapons and zombie layers', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    const studentBlock = source.match(/const TITLE_STANDING_STUDENTS = \[[\s\S]*?\n\]/)?.[0]
    const studentZs = [...studentBlock.matchAll(/position: \[[^,]+, [^,]+, (-?\d+(?:\.\d+)?)\]/g)].map((match) => Number(match[1]))

    expect(studentZs).toEqual([-8.8, -9.1, -8.6])
    expect(studentZs.every((z) => z < -8.0)).toBe(true)
  })

  it('drops the club light beams and dark fog for the sunny after-school title', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(TITLE_SCENE_DIRECTION.scene).not.toHaveProperty('clubLights')
    expect(source).not.toContain('ClubLightRig')
    expect(source).not.toContain('ClubLightBeam')
    expect(source).not.toContain('CLUB_LIGHT_BEAMS')
    expect(source).not.toContain('0xd64fa8')
    expect(source).not.toContain('<coneGeometry')
    expect(source).not.toContain('<fog')
    expect(source).not.toContain('0x140f1c')
    expect(TITLE_SCENE_DIRECTION.scene).not.toHaveProperty('warningLights')
    expect(source).not.toContain('WarningLight')
    expect(source).not.toContain('0xe99039')
    expect(source).not.toContain('CLUB_LIGHT_HOUSING_GEO')
    expect(source).not.toContain('housingMat')
  })

  it('paints the floor as the backdrop playfield with soft edges and keeps one contact-shadow catcher', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(TITLE_FLOOR_COLOR).toBe(sunnyPalette.chalkboard)
    expect(TITLE_FLOOR_CHALK_COLOR).toBe(sunnyPalette.cream)
    expect(source).not.toContain('toonMat(0x4a4054')
    expect(source).toContain('const mat = createTitlePlayfieldMaterial()')
    expect(source).toContain("ctx.globalCompositeOperation = 'destination-in'")
    expect(source).toContain('toneMapped: false')
    expect(source).toContain('new THREE.ShadowMaterial({ opacity: TITLE_FLOOR_SHADOW_OPACITY')
    expect(source.match(/castShadow/g)).toHaveLength(1)
  })

  it('lights the title like a sunny day: sky hemisphere plus a warm upper-left sun', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    // 낮(크리스마스 기간 밖)에는 TITLE_DAYLIGHT 그대로, 해는 왼쪽 위 [-5, 10, 6].
    expect(source).toContain('const light = christmasNight ? TITLE_CHRISTMAS_NIGHT : TITLE_DAYLIGHT')
    expect(source).toContain('<hemisphereLight args={[light.skyColor, light.groundColor, light.hemisphereIntensity]} />')
    expect(source).toContain('<directionalLight position={light.sunPosition ?? [-5, 10, 6]} intensity={light.sunIntensity} color={light.sunColor} castShadow />')
    expect(TITLE_DAYLIGHT).not.toHaveProperty('sunPosition')
    expect(TITLE_DAYLIGHT).not.toHaveProperty('exitLightIntensity')
    expect(source).not.toContain('0xffa34f')
    expect(source).not.toContain('<ambientLight')
    const sun = new THREE.Color(TITLE_DAYLIGHT.sunColor)
    expect(sun.r).toBeGreaterThan(sun.b)
    const sky = new THREE.Color(TITLE_DAYLIGHT.skyColor)
    expect(sky.b).toBeGreaterThan(sky.r)
  })

  // 2026-11-29 Terry: 12월 25일(현지)까지 크리스마스의 밤. 같은 광원 4개·그림자 1장, 값만 밤으로.
  it('switches to a readable Christmas night only inside the Santa-event window', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    expect(source).toContain('const [christmasNight] = useState(() => isChristmasNightTitle())')
    expect(source).toContain('{christmasNight && <TitleChristmasDecor reducedEffects={reducedEffects} />}')
    const moon = new THREE.Color(TITLE_CHRISTMAS_NIGHT.sunColor)
    expect(moon.b).toBeGreaterThan(moon.r)
    const warm = new THREE.Color(TITLE_CHRISTMAS_NIGHT.backFillColor)
    expect(warm.r).toBeGreaterThan(warm.b)
    // 얼굴이 읽히도록 너무 어둡게 하지 않는다.
    expect(TITLE_CHRISTMAS_NIGHT.hemisphereIntensity).toBeGreaterThanOrEqual(0.9)
    expect(TITLE_CHRISTMAS_NIGHT.sunIntensity).toBeGreaterThanOrEqual(1.8)
    // 트리·눈사람은 출연진 뒤 양옆(가장 뒤 보스 B03 z −3.3보다 뒤 또는 같은 깊이, 가로로 바깥).
    expect(TITLE_CHRISTMAS_TREE.position[0]).toBeLessThan(-2)
    expect(TITLE_CHRISTMAS_TREE.position[2]).toBeLessThan(-3.3)
    expect(TITLE_CHRISTMAS_SNOWMAN.position[0]).toBeGreaterThan(2)
    expect(TITLE_CHRISTMAS_SNOWMAN.position[2]).toBeLessThan(-3.3)
    expect(source.match(/castShadow/g)).toHaveLength(1)
  })

  it('uses the real Matilda model upright and facing the chase target', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import MatildaMesh from './MatildaMesh.jsx'")
    expect(source).toContain('const yaw = faceTitleTargetYaw(position)')
    expect(source).toContain('ref.current.rotation.y = yaw + Math.sin(t * 1.1) * 0.018')
    expect(source).toContain('rotation={[0, yaw, 0]} scale={scale}')
    expect(source).toContain('<MatildaMesh />')
  })

  it('fills title foreground props with real in-game resources', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import ZombieMesh from './ZombieMesh.jsx'")
    // 2026-11-15 Terry: our desks/chairs stay; KayKit pieces are mixed in as extras, never substitutes.
    expect(source).toContain("import ClassroomChair from './StageObjects/ClassroomChair.jsx'")
    expect(source).toContain("import ClassroomDesk from './StageObjects/ClassroomDesk.jsx'")
    expect(source).toContain("import { KaykitPropModel } from './StageObjects/KaykitProps.jsx'")
    expect(source).toContain("import UnconsciousStudent from './StageObjects/UnconsciousStudent.jsx'")
    expect(source).not.toContain("from './StageObjects/index.js'")
    // 2026-12-11 Terry "붉은 눈은 하지 마라" / "타이틀에서 눈도 흰색": title zombies and bosses keep the charge pose but a calm white-eyed face.
    expect(source).toContain('<ZombieMesh type={type} animPhase="charge" idleRig={idleRig} calmFace />')
    // 2026-12-07: 배경 보스는 만난 보스 진열(resolveTitleBossCast). 기록이 없으면 오늘의 세 보스가 오늘 값 그대로다.
    expect(resolveTitleBossCast([]).map(({ type, position, scale, delay }) => ({ type, position, scale, delay }))).toEqual([
      { type: 'B02', position: [-1.56, 0.18, -2.23], scale: 0.93, delay: 0.9 },
      { type: 'B03', position: [0.3, 0.4, -3.3], scale: 1.344, delay: 1.35 },
      { type: 'B01', position: [-0.35, 0.34, -1.01], scale: 1.02, delay: 0 },
    ])
    expect(source).toContain('<TitleBossZombie key={key} type={type} position={position} scale={scale} delay={delay} idleId={idleId} />')
    expect(source).toContain('<TitleZombie idleId="zombieE03" position={[-0.5, 0.18, -1.9]} delay={2.1} scale={0.52} type="E03" />')
    expect(source).toContain('<ClassroomDesk variant="overturned" />')
    expect(source).toContain('<ClassroomDesk variant="abandoned" />')
    expect(source).toContain('<ClassroomChair variant="tilted" />')
    expect(source).toContain('<ClassroomChair variant="overturned" />')
    expect(source).toContain('<KaykitPropModel kind={kind} variant={variant} />')
    expect(TITLE_KAYKIT_EXTRA_PROPS.map(({ kind }) => kind).sort()).toEqual(['classroomChair', 'classroomDesk'])
    expect(source).toContain('<UnconsciousStudent')
    expect(source).not.toContain('function LargeZombieSilhouette')
    expect(source).not.toContain('function ZombieHeadSilhouette')
    expect(source).not.toContain('function SchoolSign')
  })

  it('scales title classroom furniture 3x and Matilda 2x from the previous title layout', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('rotation={[0, 0.42, -0.06]} scale={0.72}')
    expect(source).toContain('rotation={[0, -0.36, 0.04]} scale={1.02}')
    expect(source).toContain('rotation={[0, 0.9, 0]} scale={0.84}')
    expect(source).toContain('rotation={[0, -0.78, 0]} scale={0.84}')
    expect(source).toContain('<TitleMatildaPursuer position={[1.04, 0.36, -1.89]} delay={1.8} scale={1.44} />')
  })

  it('places the real duck potty and Chibiko models in the title foreground', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import { CompassBladeModel } from './Weapons/CompassBlade.jsx'")
    expect(source).toContain("import { ChibikoModel } from './Weapons/Chibiko.jsx'")
    expect(source).toContain('duckRef.current.scale.set(1.05, 1.05 * (1 + breath), 1.05)')
    expect(source).toContain('Math.sin(clock.elapsedTime * 1.7) * 0.014')
    expect(source).toContain('ref={duckRef} position={[-0.04, 0.2, 0.92]}')
    expect(source).toContain('position={[-0.04, 0.2, 0.92]}')
    expect(source).toContain('<CompassBladeModel />')
    expect(source).toContain('<ChibikoModel attackPhaseRef={chibikoAttackPhaseRef} />')
    expect(source).toContain('<TitleCompanions />')
  })

  it('poses three shared student models upright across the visible foreground floor', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    const students = [...source.matchAll(/\{ position: \[([^\]]+)\], rotationY: ([^ }]+) \}/g)]

    expect(students).toHaveLength(3)
    expect(source).toContain('rotation={[0, rotationY, 0]}')
    expect(source).toContain('<group rotation={[-Math.PI / 2, 0, 0]}>')
    expect(source).toContain('<UnconsciousStudent variant="faceUp" />')
    expect(source).not.toContain('<UnconsciousStudent variant="sideLeft" />')
    expect(source).toContain('scale={0.4}')

    students.forEach(([, positionText, rotationYText]) => {
      const [, y] = positionText.split(',').map(Number)
      const heading = Number(rotationYText)
      const composedRotation = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0, heading, 0))
        .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
      const up = new THREE.Vector3(0, 1, 0).applyMatrix4(composedRotation)

      expect(up.x).toBeCloseTo(0)
      expect(up.y).toBeCloseTo(1)
      expect(up.z).toBeCloseTo(0)
      expect(y - (0.9 * 0.4)).toBeCloseTo(0.01)
    })
  })

  it('restores the far-background models below the blue and purple lights', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import { StarlinkSatelliteModel, ZomlonbiskModel } from './Weapons/StarlinkSatellite.jsx'")
    expect(source).toContain('function TitleFarBackgroundStory({ reducedEffects })')
    expect(source).toContain('<StarlinkSatelliteModel studioItemId="title-crashed-starlink" />')
    expect(source).toContain('<ZomlonbiskModel running={false} />')
    expect(source).toContain('<TitleFarBackgroundStory reducedEffects={reducedEffects} />')
  })

  it('restores the far Zomlonbisk animation and keeps both DancingDoges', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('const zomlonbiskRef = useRef()')
    expect(source).toContain('zomlonbiskRef.current.position.y = 0.68 + Math.abs(s) * 0.05')
    expect(source).toContain('<TitleIdleDoge idleId="dogeTwist" position={[-0.9, 0.0, 0.88]} dance="twist"')
    expect(source).toContain('<TitleIdleDoge idleId="dogeDisco" position={[1.74, 0.0, 1.18]} dance="disco"')
  })

  it('keeps far-background story models behind the title board', () => {
    expect(TITLE_BOARD_BACK_LIMIT_Z).toBe(-4.62)
    expect(clampTitleBackgroundZ(-4.2)).toBe(-4.62)
    expect(clampTitleBackgroundZ(-7)).toBe(-7)
  })

  it('keeps the title board surface and glow overlay at the restored size', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('const doorMat = useMemo(() => toonMat(0x805947, 0.05), [])')
    expect(source).toContain('position={[0, 1.3, -4.62]} material={doorMat}')
    expect(source).toContain('<boxGeometry args={[1.7, 1.3, 0.32]} />')
    expect(source).toContain('<boxGeometry args={[1.475, 1.15, 0.08]} />')
    expect(source).toContain('<circleGeometry args={[2.6, 36]} />')
  })

  it('removes the two dark side-wall rectangles behind the title text', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).not.toContain('const wallMat = useMemo(() => toonMat(0x2d2738, 0.05), [])')
    expect(source).not.toContain('position={[-3.15, 1.1, -0.4]} rotation={[0, 0.16, 0]} material={wallMat}')
    expect(source).not.toContain('position={[3.15, 1.1, -0.4]} rotation={[0, -0.16, 0]} material={wallMat}')
    expect(source).not.toContain('<boxGeometry args={[0.32, 3.3, 9.2]} />')
  })

  it('removes both clicked exit-light boxes and their unused component', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).not.toContain('ToonBox')
  })

  it('keeps the removed club-light housing boxes from returning', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).not.toContain('CLUB_LIGHT_HOUSING_GEO')
    expect(source).not.toContain('housingMat')
    expect(source).not.toContain('getCachedToonMat(0x17131e, 0.06)')
    expect(source).not.toContain('geometry={CLUB_LIGHT_HOUSING_GEO} material={housingMat}')
  })

  it('reports the clicked Three.js mesh to the CDP inspector', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('export function inspectTitleSceneObject(event)')
    expect(source).toContain('window.__zombieSchoolScreenInspector')
    expect(source).toContain('inspector.inspectThree({')
    expect(source).toContain('onPointerDown={inspectTitleSceneObject}')
  })

  it('turns all title zombies toward the chase target', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('const TITLE_CHASE_TARGET = [0.48, 0.08]')
    expect(source).toContain('function faceTitleTargetYaw(position)')
    expect(source).toContain('ref.current.rotation.y = yaw + Math.sin(t * 1.15) * 0.025')
    expect(source).toContain('ref.current.rotation.y = yaw + Math.sin(t * 0.95) * 0.018')
  })

  it('animates the existing Firebase-tuned Studio title player instead of adding a duplicate mesh', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    const outlineStart = source.indexOf('<TitleCharacterOutlineGroup>')
    const outlineEnd = source.indexOf('</TitleCharacterOutlineGroup>', outlineStart)
    const titlePlayerIndex = source.indexOf('<TitlePlayer reducedEffects={reducedEffects} />')

    expect(source).toContain("import PlayerMesh from './PlayerMesh.jsx'")
    // 2026-12-08 Terry "로자리는 표준으로 가고": 타이틀 로자리 = 표준(PlayerV9Model, 게임 표준 외형과 같은 모델) 하나뿐.
    // 단순 모델(PlayerMesh)은 GLB 실패 때만. 정밀 모델 분기·모델 전환 스위치는 없다.
    expect(source).toContain("import PlayerV9Model from './PlayerV9Model.jsx'")
    expect(source).toContain('<PlayerV9Model groupRef={meshGroup} movingRef={movingRef} outfit={outfit} />')
    expect(source).not.toContain('PlayerRosariModel')
    expect(source).not.toContain('TITLE_PLAYER_MODEL')
    expect(source).not.toContain('qaTitlePlayerModel')
    expect(source).toContain('<ErrorBoundary fallback={<TitlePlayerFallback')
    expect(source).toContain('<Suspense fallback={null}>')
    expect(source).toContain('StudioTuningSnapshotProvider')
    expect(source).toContain('StudioTuningPreviewProvider')
    expect(source).not.toContain("from './Player.jsx'")
    expect(source).toContain("function TitlePlayer({ reducedEffects, outfit = 'default' })")
    expect(source).toContain('useFrame((state) => {')
    // 깡충은 모델 걸음과 같은 시계(performance.now)로 돈다.
    expect(source).toContain('applyTitlePlayerRunFrame(runnerRef.current, performance.now() * 0.001, reducedEffects)')
    expect(source).toContain('<PlayerMesh groupRef={meshGroup} movingRef={movingRef} outfit={outfit} idleRig={idleRig} />')
    expect(source).toContain('movingRef.current = !reducedEffects')
    expect(source).not.toContain('function TitlePlayerRunner')
    expect(source).not.toContain('graphicsStudioPlayerSource')
    expect(source).not.toContain('{!studioMode && (')
    expect(source).not.toContain('hasFirebaseTitlePlayerTuning')
    expect(titlePlayerIndex).toBeGreaterThan(outlineEnd)
  })

  it('renders the title player unconditionally from the frozen snapshot, with no Firebase readiness gate', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    // 타이틀은 Firebase와 분리됐다: 준비 여부로 플레이어를 숨기는 경로가 남아 있으면 안 된다.
    expect(source).not.toContain('studioVisualsReady')
    expect(source).not.toContain('playerVisualReady')
    expect(source).not.toContain('hasFirebaseTitlePlayerTuning')

    // 세팅값은 동결 스냅샷에서 오므로 runtime(튜닝 적용) 경로로만 그린다.
    const playerIdx = source.indexOf('<TitlePlayer reducedEffects={reducedEffects} />')
    expect(playerIdx).toBeGreaterThan(-1)
    expect(source).toContain("import { FROZEN_STUDIO_SNAPSHOT } from '../title/frozenStudio.js'")
    const snapshotStart = source.indexOf('<StudioTuningSnapshotProvider datasets={FROZEN_STUDIO_SNAPSHOT.datasets}>')
    const snapshotEnd = source.indexOf('</StudioTuningSnapshotProvider>', snapshotStart)
    const playerBlock = source.slice(snapshotStart, snapshotEnd)
    expect(playerBlock).toContain('<StudioTunedGroup itemId="title-scene">')
    expect(playerBlock).toContain('<TitlePlayer reducedEffects={reducedEffects} outfit={playerOutfit} />')
    expect(playerBlock).not.toContain('StudioTuningRuntimeProvider')
    // 스냅샷 런타임 분기에는 플레이어 인스턴스가 정확히 1개다.
    expect(playerBlock.match(/<TitlePlayer reducedEffects=\{reducedEffects\} outfit=\{playerOutfit\} \/>/g)).toHaveLength(1)
  })

  it('applies a fleeing up-down hop frame to the existing title player and freezes it in reduced-effects mode', () => {
    const node = new THREE.Group()
    applyTitlePlayerRunFrame(node, Math.PI / (2 * TITLE_PLAYER_RUN_SPEED), false)

    expect(TITLE_PLAYER_RUN_BASE_POSITION).toEqual([0.48, 0.88, 0.38])
    expect(TITLE_PLAYER_RUN_BASE_ROTATION).toEqual([-0.08, 0.48, 0.05])
    expect(node.position.y).toBeCloseTo(TITLE_PLAYER_RUN_BASE_POSITION[1] + TITLE_PLAYER_RUN_BOUNCE_Y)
    expect(node.position.x).not.toBe(TITLE_PLAYER_RUN_BASE_POSITION[0])
    expect(node.rotation.z).not.toBe(TITLE_PLAYER_RUN_BASE_ROTATION[2])

    applyTitlePlayerRunFrame(node, 99, true)

    expect(node.position.toArray()).toEqual(TITLE_PLAYER_RUN_BASE_POSITION)
    expect(node.rotation.x).toBeCloseTo(TITLE_PLAYER_RUN_BASE_ROTATION[0])
    expect(node.rotation.y).toBeCloseTo(TITLE_PLAYER_RUN_BASE_ROTATION[1])
    expect(node.rotation.z).toBeCloseTo(TITLE_PLAYER_RUN_BASE_ROTATION[2])
  })

  it('gives character fills and outlines stencil ref 2 without changing background ref 1', () => {
    const scene = new THREE.Group()
    const characterRoot = new THREE.Group()
    const backgroundMaterial = new THREE.MeshBasicMaterial({ color: 0x224466 })
    backgroundMaterial.stencilWrite = true
    backgroundMaterial.stencilRef = 1
    backgroundMaterial.stencilFunc = THREE.AlwaysStencilFunc
    const background = new THREE.Mesh(new THREE.BoxGeometry(), backgroundMaterial)
    const outlineMaterial = new THREE.MeshBasicMaterial({
      color: 0x050209,
      opacity: 0.6,
      side: THREE.BackSide,
      transparent: true,
    })
    outlineMaterial.stencilWrite = true
    outlineMaterial.stencilRef = 1
    outlineMaterial.stencilFunc = THREE.NotEqualStencilFunc
    const fillMaterial = new THREE.MeshBasicMaterial({
      color: 0xff55aa,
      opacity: 0.72,
      transparent: true,
    })
    fillMaterial.stencilWrite = true
    fillMaterial.stencilRef = 1
    fillMaterial.stencilFunc = THREE.AlwaysStencilFunc
    const outline = new THREE.Mesh(new THREE.BoxGeometry(), outlineMaterial)
    const fill = new THREE.Mesh(new THREE.BoxGeometry(), fillMaterial)
    outline.scale.set(1.04, 1.08, 0.96)
    fill.scale.set(0.9, 1.1, 1.2)
    scene.add(background, characterRoot)
    characterRoot.add(outline, fill)

    const outlineBaseScale = outline.scale.clone()
    const fillBaseScale = fill.scale.clone()
    applyTitleCharacterOutline(characterRoot)

    expect(background.material).toBe(backgroundMaterial)
    expect(background.material.stencilRef).toBe(1)
    expect(fill.material).not.toBe(fillMaterial)
    expect(fill.material.stencilRef).toBe(2)
    expect(fill.material.color.getHex()).toBe(fillMaterial.color.getHex())
    expect(fill.material.opacity).toBe(fillMaterial.opacity)
    expect(fill.material.transparent).toBe(fillMaterial.transparent)
    expect(outline.material).not.toBe(outlineMaterial)
    expect(outline.material.stencilRef).toBe(2)
    expect(outline.material.color.getHex()).toBe(0x000000)
    expect(outline.material.opacity).toBe(1)
    expect(outline.material.transparent).toBe(false)
    expect(outline.scale.x).toBeCloseTo(outlineBaseScale.x * 1.02)
    expect(outline.scale.y).toBeCloseTo(outlineBaseScale.y * 1.02)
    expect(outline.scale.z).toBeCloseTo(outlineBaseScale.z * 1.02)
    expect(fill.scale.equals(fillBaseScale)).toBe(true)

    const appliedScale = outline.scale.clone()
    const appliedFill = fill.material
    applyTitleCharacterOutline(characterRoot)
    expect(outline.scale.equals(appliedScale)).toBe(true)
    expect(fill.material).toBe(appliedFill)
  })

  it('disposes only owned outline clones and can apply again from the base scale', () => {
    const root = new THREE.Group()
    const sourceMaterial = new THREE.MeshBasicMaterial({ side: THREE.BackSide })
    sourceMaterial.stencilFunc = THREE.NotEqualStencilFunc
    const outline = new THREE.Mesh(new THREE.BoxGeometry(), sourceMaterial)
    const fillSource = new THREE.MeshBasicMaterial({ color: 0x336699 })
    fillSource.stencilWrite = true
    fillSource.stencilRef = 1
    fillSource.stencilFunc = THREE.AlwaysStencilFunc
    const fill = new THREE.Mesh(new THREE.BoxGeometry(), fillSource)
    const fillTwin = new THREE.Mesh(new THREE.BoxGeometry(), fillSource)
    outline.scale.set(1.1, 0.9, 1.05)
    root.add(outline, fill, fillTwin)
    const baseScale = outline.scale.clone()
    const sourceDispose = vi.spyOn(sourceMaterial, 'dispose')
    const fillSourceDispose = vi.spyOn(fillSource, 'dispose')

    applyTitleCharacterOutline(root)
    const fillClone = fill.material
    expect(fillTwin.material).toBe(fillClone)
    const fillCloneDispose = vi.spyOn(fillClone, 'dispose')
    const firstClone = outline.material
    const firstCloneDispose = vi.spyOn(firstClone, 'dispose')
    const replacementSource = sourceMaterial.clone()
    const replacementDispose = vi.spyOn(replacementSource, 'dispose')
    outline.material = replacementSource
    applyTitleCharacterOutline(root)

    expect(firstCloneDispose).not.toHaveBeenCalled()
    const secondClone = outline.material
    const secondCloneDispose = vi.spyOn(secondClone, 'dispose')
    disposeTitleCharacterOutlines(root)

    expect(firstCloneDispose).toHaveBeenCalledOnce()
    expect(secondCloneDispose).toHaveBeenCalledOnce()
    expect(fillCloneDispose).toHaveBeenCalledOnce()
    expect(sourceDispose).not.toHaveBeenCalled()
    expect(fillSourceDispose).not.toHaveBeenCalled()
    expect(replacementDispose).not.toHaveBeenCalled()
    expect(outline.material).toBe(replacementSource)
    expect(fill.material).toBe(fillSource)
    expect(fillTwin.material).toBe(fillSource)
    expect(outline.scale.equals(baseScale)).toBe(true)
    expect(outline.userData.titleCharacterOutline).toBeUndefined()

    applyTitleCharacterOutline(root)
    expect(outline.material).not.toBe(replacementSource)
    expect(fill.material).not.toBe(fillSource)
    expect(fillTwin.material).toBe(fill.material)
    expect(fill.material.stencilRef).toBe(2)
    expect(outline.scale.x).toBeCloseTo(baseScale.x * 1.02)
  })

  it('restores live Studio materials before repeated reset and hydrate passes', () => {
    const root = new THREE.Group()
    const fillSource = new THREE.MeshToonMaterial({ color: 0xff4f86 })
    fillSource.stencilWrite = true
    fillSource.stencilFunc = THREE.AlwaysStencilFunc
    const fill = new THREE.Mesh(new THREE.BoxGeometry(), fillSource)
    root.add(fill)

    applyStudioTuning(root, {
      color: '#35c9f2',
      colorStrength: 1,
    })
    const studioOwnedSource = fill.material
    const studioOwnedDispose = vi.spyOn(studioOwnedSource, 'dispose')

    applyTitleCharacterOutline(root)
    expect(fill.material).not.toBe(studioOwnedSource)

    for (let pass = 0; pass < 3; pass += 1) {
      prepareTitleCharactersForStudioUpdate(root)
      expect(fill.material).toBe(studioOwnedSource)
      expect(studioOwnedDispose).not.toHaveBeenCalled()

      applyStudioTuning(root)
      applyTitleCharacterOutline(root)

      expect(fill.material.color.getHex()).toBe(0xff4f86)
      expect(fill.material.stencilRef).toBe(2)
      expect(studioOwnedDispose).not.toHaveBeenCalled()
    }

    prepareTitleCharactersForStudioUpdate(root)
    const hydratedSource = new THREE.MeshToonMaterial({ color: 0x6bcf63 })
    hydratedSource.stencilWrite = true
    hydratedSource.stencilFunc = THREE.AlwaysStencilFunc
    fill.material = hydratedSource
    applyTitleCharacterOutline(root)
    expect(fill.material.color.getHex()).toBe(0x6bcf63)

    prepareTitleCharactersForStudioUpdate(root)
    expect(fill.material).toBe(hydratedSource)
    expect(fill.material.color.getHex()).toBe(0x6bcf63)
  })

  it('reapplies outlines only for Firebase runtime tuning changes', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    expect(source).toContain('GRAPHICS_STUDIO_TUNING_EVENT')
    expect(source).toContain('prepareTitleCharactersForStudioUpdate(group)')
    expect(source).not.toContain("addEventListener('storage'")
    expect(source).toContain('disposeTitleCharacterOutlines(group)')
  })

  it('keeps scene props outside the title character outline pass', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    const wrapperStart = source.indexOf('<TitleCharacterOutlineGroup>')
    const wrapperEnd = source.indexOf('</TitleCharacterOutlineGroup>', wrapperStart)
    const characterSource = source.slice(wrapperStart, wrapperEnd)

    expect(wrapperStart).toBeGreaterThan(-1)
    expect(wrapperEnd).toBeGreaterThan(wrapperStart)
    expect(characterSource).toContain('<TitleFarBackgroundStory reducedEffects={reducedEffects} />')
    // 보스는 진열 목록을 하나의 map으로 그린다(기록 없음 = 3마리, 최대 5마리 — resolveTitleBossCast 테스트 참고).
    expect(characterSource.match(/<TitleBossZombie/g)).toHaveLength(1)
    expect(characterSource).toContain('{bossCast.map(')
    // 니쿠오(바이크·잔상)는 캐릭터 외곽선 패스 밖이다(바이크는 자기 외곽선, 잔상 효과는 외곽선 없음).
    expect(characterSource).not.toContain('TitleNikuoPassBy')
    expect(source).toContain('{!reducedEffects && <TitleNikuoPassBy frozenAt={qa?.nikuoAt ?? null} />}')
    expect(characterSource.match(/<TitleZombie/g)).toHaveLength(5)
    expect(characterSource).toContain('<TitleMatildaPursuer')
    expect(characterSource.match(/<TitleIdleDoge /g)).toHaveLength(2)
    expect(characterSource).toContain('<TitleCompanions />')
    expect(characterSource).not.toContain('<TitleClassroomProps />')
    expect(characterSource).not.toContain('<SpeedStreak')
    expect(characterSource).not.toContain('<WarningLight')
  })
})
