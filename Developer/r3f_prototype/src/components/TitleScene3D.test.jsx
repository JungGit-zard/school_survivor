import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  TITLE_PLAYER_RUN_BOUNCE_Y,
  TITLE_PLAYER_RUN_SPEED,
  TITLE_SCENE_BASE_POSITION,
  TITLE_SCENE_DIRECTION,
  TITLE_ZOMBIE_GROUND_LIFT_Y,
  TITLE_ZOMBIES,
  applyTitlePlayerRunFrame,
  applyTitleCharacterOutline,
  disposeTitleCharacterOutlines,
  getTitleSceneRootPosition,
  hasUntreatedTitleCharacter,
  prepareTitleCharactersForStudioUpdate,
} from './TitleScene3D.jsx'
import { applyStudioTuning } from './StudioTunedGroup.jsx'
import { TITLE_LOOKS } from '../title/looks/index.js'
import { classicLook } from '../title/looks/classic.jsx'
import { escapeLook } from '../title/looks/escape.jsx'

const NIGHT_SHADE = escapeLook.stage({ night: true }).shade.mid
// 무대·하늘은 모습 파일로 나뉘었다: "돌아오면 안 되는 것" 검사는 장면 엔진과 모습 파일 전부를 본다.
const lookSources = ['ground.jsx', ...TITLE_LOOKS.map((look) => `${look.id}.jsx`)]
  .map((file) => readFileSync(new URL(`../title/looks/${file}`, import.meta.url), 'utf8')).join('\n')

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

  it('drops the club light beams and dark fog in every look', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8') + lookSources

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

  it('paints each floor once on a canvas and keeps one contact-shadow catcher and one shadow light', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(lookSources.match(/new THREE\.ShadowMaterial\(/g)).toHaveLength(1)
    expect(lookSources.match(/<TitleGround /g)).toHaveLength(TITLE_LOOKS.length)
    expect(lookSources).toContain("ctx.globalCompositeOperation = 'destination-in'")
    expect(source.match(/castShadow/g)).toHaveLength(1)
    expect(lookSources).not.toContain('castShadow')
  })

  // 광원은 늘 네 개(반구광·키·뒤·출구). 모습과 계절은 값만 바꾼다 — 광원 수가 바뀌면 셰이더가 다시 만들어진다.
  it('uses the same four lights for every look: classic day is sunny, every night is moonlit with a warm exit', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    expect(source.match(/<(hemisphere|directional|point|ambient|spot)Light /g)).toEqual(['<hemisphereLight ', '<directionalLight ', '<directionalLight ', '<pointLight '])
    expect(lookSources).not.toMatch(/<(hemisphere|directional|point|ambient|spot)Light/)

    const day = classicLook.stage({ night: false }).light
    const sun = new THREE.Color(day.sun.color)
    expect(sun.r).toBeGreaterThan(sun.b)
    expect(day.sun.position[0]).toBeLessThan(0) // 해는 왼쪽 위
    const sky = new THREE.Color(day.sky[0])
    expect(sky.b).toBeGreaterThan(sky.r)
    for (const look of TITLE_LOOKS) {
      const { light } = look.stage({ night: true })
      const moon = new THREE.Color(light.sun.color)
      expect(moon.b).toBeGreaterThanOrEqual(moon.r)
      const warm = new THREE.Color(light.back.color)
      expect(warm.r).toBeGreaterThan(warm.b)
    }
  })

  // 2026-11-29 Terry: 12월 25일(현지)까지 크리스마스의 밤.
  it('puts up the tree and the snowman only inside the Christmas window', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')
    expect(source).toContain('const [season] = useState(() => readTitleSeason(look))')
    expect(source).toContain('{season.christmas && <TitleChristmasDecor reducedEffects={reducedEffects} />}')
    for (const { tree, snowman } of TITLE_LOOKS) {
      expect(tree.position ?? tree.edge).toBeTruthy()
      expect(snowman.position ?? snowman.edge).toBeTruthy()
    }
  })

  it('uses the real Matilda model upright and facing the chase target', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import MatildaMesh from './MatildaMesh.jsx'")
    expect(source).toContain('const yaw = faceTitleTargetYaw(chase, position)')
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
    // 2026-12-07: 배경 보스는 만난 보스 진열(resolveTitleBossCast — TitleScene3D.cast.test.js).
    expect(source).toContain('{bossCast.map(({ key, ...boss }) => <TitleBossZombie key={key} {...boss} />)}')
    expect(TITLE_ZOMBIES.map(([, type]) => type).sort()).toEqual(['E01', 'E02', 'E02', 'E03', 'E03'])
    expect(source).toContain('<ClassroomDesk variant="overturned" />')
    expect(source).toContain('<ClassroomDesk variant="abandoned" />')
    expect(source).toContain('<ClassroomChair variant="tilted" />')
    expect(source).toContain('<ClassroomChair variant="overturned" />')
    expect(source).toContain('<KaykitPropModel kind="classroomChair" variant="tilted" />')
    expect(source).toContain('<KaykitPropModel kind="classroomDesk" variant="abandoned" />')
    expect(source).toContain('<UnconsciousStudent')
    expect(source).not.toContain('function LargeZombieSilhouette')
    expect(source).not.toContain('function ZombieHeadSilhouette')
    expect(source).not.toContain('function SchoolSign')
  })

  it('places the real duck potty and Chibiko models in the title foreground', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain("import { CompassBladeModel } from './Weapons/CompassBlade.jsx'")
    expect(source).toContain("import { ChibikoModel } from './Weapons/Chibiko.jsx'")
    expect(source).toContain('duckRef.current.scale.set(1.05, 1.05 * (1 + breath), 1.05)')
    expect(source).toContain('Math.sin(clock.elapsedTime * 1.7) * 0.014')
    expect(source).toContain('ref={duckRef} position={duck.position}')
    expect(source).toContain('<CompassBladeModel />')
    expect(source).toContain('<ChibikoModel attackPhaseRef={chibikoAttackPhaseRef} />')
    expect(source).toContain('<TitleCompanions />')
  })

  it('stands the shared student models upright', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8')

    expect(source).toContain('{students.map(([x, y, z, yaw]) => (')
    expect(source).toContain('rotation={[0, yaw, 0]} scale={0.4}')
    expect(source).toContain('<group rotation={[-Math.PI / 2, 0, 0]}>')
    expect(source).toContain('<UnconsciousStudent variant="faceUp" />')
    expect(source).not.toContain('<UnconsciousStudent variant="sideLeft" />')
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
    expect(source).toContain('node.position.y = zomlonbisk.position[1] + Math.abs(s) * zomlonbisk.hop')
    expect(source).toContain('<TitleIdleDoge idleId="dogeTwist" dance="twist"')
    expect(source).toContain('<TitleIdleDoge idleId="dogeDisco" dance="disco"')
  })

  it('keeps the removed side walls, exit-light boxes and club-light housing from returning', () => {
    const source = readFileSync(new URL('./TitleScene3D.jsx', import.meta.url), 'utf8') + lookSources

    expect(source).not.toContain('wallMat')
    expect(source).not.toContain('<boxGeometry args={[0.32, 3.3, 9.2]} />')
    expect(source).not.toContain('ToonBox')
    expect(source).not.toContain('CLUB_LIGHT_HOUSING_GEO')
    expect(source).not.toContain('housingMat')
    expect(source).not.toContain('getCachedToonMat(0x17131e, 0.06)')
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

    expect(source.match(/const yaw = faceTitleTargetYaw\(chase, position\)/g)).toHaveLength(3) // 좀비·마틸다·보스
    for (const { chase } of TITLE_LOOKS) expect(chase[1]).toBeGreaterThan(0) // 추격 대상은 늘 앞(로자리 쪽)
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
    expect(source).toContain('<PlayerV9Model groupRef={meshGroup} movingRef={movingRef} outfit={outfit} shadow={player.blobShadow ?? true} />')
    expect(source).not.toContain('PlayerRosariModel')
    expect(source).not.toContain('TITLE_PLAYER_MODEL')
    expect(source).not.toContain('qaTitlePlayerModel')
    expect(source).toContain('<ErrorBoundary fallback={<TitlePlayerFallback')
    expect(source).toContain('<Suspense fallback={null}>')
    expect(source).toContain('StudioTuningSnapshotProvider')
    expect(source).toContain('StudioTuningPreviewProvider')
    expect(source).not.toContain("from './Player.jsx'")
    expect(source).toContain("function TitlePlayer({ reducedEffects, outfit = 'default' })")
    // 깡충은 모델 걸음과 같은 시계(performance.now)로 돈다.
    expect(source).toContain('applyTitlePlayerRunFrame(runnerRef.current, player, performance.now() * 0.001, reducedEffects)')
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
    for (const { player } of TITLE_LOOKS) {
      const node = new THREE.Group()
      applyTitlePlayerRunFrame(node, player, Math.PI / (2 * TITLE_PLAYER_RUN_SPEED), false)

      expect(node.position.y).toBeCloseTo(player.position[1] + TITLE_PLAYER_RUN_BOUNCE_Y)
      expect(node.position.x).not.toBe(player.position[0])
      expect(node.rotation.z).not.toBe(player.rotation[2])

      applyTitlePlayerRunFrame(node, player, 99, true)

      expect(node.position.toArray()).toEqual(player.position)
      expect(node.rotation.x).toBeCloseTo(player.rotation[0])
      expect(node.rotation.y).toBeCloseTo(player.rotation[1])
      expect(node.rotation.z).toBeCloseTo(player.rotation[2])
    }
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
    applyTitleCharacterOutline(characterRoot, 1.02)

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
    applyTitleCharacterOutline(characterRoot, 1.02)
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

    applyTitleCharacterOutline(root, 1.02)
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

  // 2026-12-18 시안: 로자리 뒤 출연진은 타이틀 복제 재질에서만 한 단계 어둡다. 순백 눈과 원본 재질은 그대로다.
  it('shades the crowd on title-owned clones only and leaves pure white eyes alone', () => {
    const root = new THREE.Group()
    const actor = new THREE.Group()
    actor.userData = { titleShade: NIGHT_SHADE }
    root.add(actor)
    const make = (parent, material) => {
      material.stencilWrite = true
      material.stencilFunc = THREE.AlwaysStencilFunc
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
      parent.add(mesh)
      return mesh
    }
    const skinMaterial = new THREE.MeshToonMaterial({ color: 0x8ab060 })
    const skin = make(actor, skinMaterial)
    const eye = make(actor, new THREE.MeshToonMaterial({ color: 0xffffff, emissive: 0xffffff }))
    const unshaded = make(root, skinMaterial)
    expect(hasUntreatedTitleCharacter(root)).toBe(true)
    applyTitleCharacterOutline(root)
    expect(hasUntreatedTitleCharacter(root)).toBe(false)
    make(actor, new THREE.MeshToonMaterial({ color: 0x445566 })) // 늦게 도착한 모델은 그 프레임에 찾아 입힌다
    expect(hasUntreatedTitleCharacter(root)).toBe(true)

    expect(skin.material.color.g).toBeCloseTo(skinMaterial.color.g * NIGHT_SHADE[1])
    expect(skinMaterial.color.getHex()).toBe(0x8ab060)
    expect(unshaded.material.color.getHex()).toBe(0x8ab060)
    expect(eye.material.color.getHex()).toBe(0xffffff)
    expect(eye.material.emissive.getHex()).toBe(0xffffff)

    applyTitleCharacterOutline(root)
    expect(skin.material.color.g).toBeCloseTo(skinMaterial.color.g * NIGHT_SHADE[1])
    disposeTitleCharacterOutlines(root)
    expect(skin.material).toBe(skinMaterial)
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
    expect(characterSource).toContain('{TITLE_ZOMBIES.map(')
    expect(characterSource).toContain('<TitleMatildaPursuer')
    expect(characterSource.match(/<TitleIdleDoge /g)).toHaveLength(2)
    expect(characterSource).toContain('<TitleCompanions />')
    expect(characterSource).not.toContain('<TitleClassroomProps')
    expect(characterSource).not.toContain('<SpeedStreak')
    expect(characterSource).not.toContain('<WarningLight')
  })
})
