import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useStore, useThree } from '@react-three/fiber'
import { Html, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import {
  ROSARI_BED_SEAT,
  ROSARI_RADIUS,
  ROSARI_ROOM_FURNITURE,
  capRosariFrameDelta,
  getRosariNearbyProp,
  roomRecordsKey,
  selectRoomRecords,
  windowSceneFor,
  isNearRosariRadio,
  isRosariNearWardrobe,
  isRosariTextEntryTarget,
  moveRosariRoomPosition,
  resolveRosariMoveVector,
} from '../lib/rosariRoom.js'
import { buildRosariBedroom, createRosariWoodFloorTexture } from '../lib/rosariBedroomMesh.js'
import { createRosariRoomDecor, createRosariWindowOverlay } from '../lib/rosariWindowView.js'
import RosariRecordPanel, { RosariRecordButton } from './RosariRecordPanel.jsx'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { buildLocalPlayerRankingEntry } from '../lib/userRanking.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { ROSARI_FOLLOW_TARGET_Y, clampRosariFollowTarget, getRosariCameraLayout } from '../lib/rosariRoomCamera.js'
import { BACKGROUND_OUTLINE_SCALE } from '../lib/backgroundOutline.js'
import RosariRadioPanel, { RosariRadioButton } from './RosariRadioPanel.jsx'
import { roomRadio } from '../lib/roomRadio.js'
import { DEFAULT_ROSARI_OUTFIT_ID, applyRosariOutfit, getRosariGarmentSlot, resolveRosariOutfit } from '../lib/rosariOutfits.js'
import { loadPlayerOutfit, savePlayerOutfit } from '../lib/titleSettings.js'
import { getOwnedOutfitIds } from '../lib/outfitUnlocks.js'
import { t as translate, useT } from '../lib/i18n.js'
import RosariWardrobeBody, { ButtonBalance, OutfitFeatureTable, OutfitStatSidePanel, OutfitTableButton, WardrobeAngleControls } from './RosariWardrobePanel.jsx'
import { joystickDir } from '../lib/refs.js'
import { emitUiSfx } from '../lib/uiSfx.js'
import { isMobileJoystickEnvironment } from '../lib/mobileInput.js'
import VirtualJoystick from './VirtualJoystick.jsx'
import PopupMascotTitle from './PopupMascotTitle.jsx'
import rosariGlbUrl from '../assets/models/PLAYER_wholebody_refined_t_efe49b7c.glb?url'

// Touch phone/tablet: same detection as the gameplay joystick (ReadyGameApp), so the web page and the
// Android app (same bundle, same UA rules) show the same hints. Touch players see no keyboard hints.
export function useRosariTouchInput() {
  const [touch, setTouch] = useState(() => isMobileJoystickEnvironment())
  useEffect(() => {
    const update = () => setTouch(isMobileJoystickEnvironment())
    update()
    const media = window.matchMedia?.('(pointer: coarse)')
    media?.addEventListener?.('change', update)
    window.addEventListener('resize', update)
    return () => {
      media?.removeEventListener?.('change', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return touch
}

// The same hashed GLB PlayerRosariModel imports (2026-12-20, AUDIT gap 25: the duplicate public/assets/rosari-room copy is gone).
const ROSARI_GLB_URL = rosariGlbUrl
const rosariLoadErrors = new WeakSet()
const OUTLINE_STENCIL_REF = 3
const OUTLINE_WIDTH_PX = 2
// Room furniture / walls (background): 0.7× Rosari's 2 px line, so the room never reads heavier than her (Terry 2026-12-10,
// lib/backgroundOutline.js).
export const ROSARI_ROOM_OUTLINE_WIDTH_PX = OUTLINE_WIDTH_PX * BACKGROUND_OUTLINE_SCALE
const OUTLINE_COLOR = 0x050209
const MOVE_SPEED = 1.85
const EMPTY_KEYS = Object.freeze({ up: false, down: false, left: false, right: false })
// Rosari's soles sit on the floor top (y 0.01), not 1 cm inside it.
const ROSARI_FLOOR_Y = 0.012
export { getRosariCameraLayout }
// Wardrobe view mode: Rosari turns on the spot (yaw only) in front of a fixed close-up camera.
// 0 = facing the camera. Positive yaw turns her front toward screen right, same as a rightward drag.
export const ROSARI_VIEW_ANGLES = Object.freeze({ front: 0, threeQuarter: Math.PI / 4, side: Math.PI / 2, back: Math.PI })
export const ROSARI_VIEW_KEY_STEP = Math.PI / 12
export const ROSARI_VIEW_DRAG_RAD_PER_PX = 0.012
// Vanity mirror split view (Terry 2026-12-09): the top half is the mirror close-up as before, the bottom
// half a viewer where Rosari turns freely. The viewer pass draws only this three.js layer: her meshes,
// the two room lights and her contact blob. Cameras default to layer 0, so the room never sees the bit.
export const ROSARI_MIRROR_VIEWER_LAYER = 7
const ROSARI_MIRROR_FRAME_COLOR = '#f3d3e3'
const ROSARI_MIRROR_VIEWER_BG = '#f1e8ff'
const enableMirrorViewerLayer = (object) => { object?.layers.enable(ROSARI_MIRROR_VIEWER_LAYER) }
// Vanity ribbon box (리본 상자): look-only swatches. Nothing is saved and Rosari's model is not changed.
export const ROSARI_RIBBON_COLORS = Object.freeze([
  Object.freeze({ id: 'red', color: '#e2334b' }),
  Object.freeze({ id: 'pink', color: '#ff8fbd' }),
  Object.freeze({ id: 'sky', color: '#8fd0ff' }),
  Object.freeze({ id: 'yellow', color: '#ffd86b' }),
  Object.freeze({ id: 'lilac', color: '#c49bff' }),
  Object.freeze({ id: 'mint', color: '#7fd3c0' }),
])

// Shelf records: read only from what the game already keeps (account records + ranking personal best).
export function readRosariRoomRecords() {
  try {
    const records = loadPlayerRecords()
    return selectRoomRecords({ records, bestScore: buildLocalPlayerRankingEntry(records)?.score ?? 0 })
  } catch {
    return selectRoomRecords()
  }
}

export default function RosariRoom({ onBack }) {
  const t = useT()
  const touchInput = useRosariTouchInput()
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  // Outfit feature table (의상 능력표), opened from inside the wardrobe.
  const [featureTableOpen, setFeatureTableOpen] = useState(false)
  const featureTableButtonRef = useRef(null)
  // Wardrobe choice is titleSettings.playerOutfit: account cloud save when signed in and hydrated,
  // this tab's guest session memory otherwise. Separate axis from playerAppearance.
  // A saved outfit that is not owned (yet) shows as the school uniform, same as the run start.
  const [outfitId, setOutfitId] = useState(() => {
    const saved = loadPlayerOutfit()
    return getOwnedOutfitIds().has(saved) ? saved : DEFAULT_ROSARI_OUTFIT_ID
  })
  const [outfitSaveFailed, setOutfitSaveFailed] = useState(false)
  const outfitSaveSeq = useRef(0)
  const currentOutfit = resolveRosariOutfit(outfitId)
  // Card the wardrobe has selected but not worn yet (any card, owned or locked). The room model previews
  // the selection either way, so a locked/unbought outfit can be tried on by sight (Terry 2026-12-08);
  // only 착용 wears it, and that stays owned-only. Closing the wardrobe drops it, so Rosari goes back to
  // what she is wearing.
  const [wardrobePreviewId, setWardrobePreviewId] = useState(null)
  // Bumped after a 단추 purchase so the header balance re-renders with the new count.
  const [, setBalanceTick] = useState(0)
  const previewOutfitId = wardrobePreviewId ? resolveRosariOutfit(wardrobePreviewId).id : currentOutfit.id
  // An owned outfit stays on even when the cloud save fails (Terry 2026-11-29: no snap-back);
  // savePlayerOutfit keeps it worn for this tab and the note only says it was not saved.
  const selectOutfit = (nextId) => {
    if (nextId === currentOutfit.id) return
    const seq = ++outfitSaveSeq.current
    setOutfitId(nextId)
    setOutfitSaveFailed(false)
    void savePlayerOutfit(nextId).then((saved) => {
      if (saved || seq !== outfitSaveSeq.current) return
      setOutfitSaveFailed(true)
    })
  }
  const [nearWardrobe, setNearWardrobe] = useState(false)
  // Room radio (music logic + panel live in roomRadio.js / RosariRadioPanel.jsx).
  const [radioOpen, setRadioOpen] = useState(false)
  const [nearRadio, setNearRadio] = useState(false)
  const radioButtonRef = useRef(null)
  // Leaving the room always hands the music back to the room/lobby track.
  useEffect(() => () => { roomRadio.stop() }, [])
  // Walking away closes only the panel; the song keeps playing.
  // Walking up to the radio opens the music panel; walking away closes it.
  useEffect(() => { setRadioOpen(nearRadio) }, [nearRadio])
  // The wardrobe and the radio panel share the same screen area: one at a time.
  useEffect(() => { if (wardrobeOpen) setRadioOpen(false) }, [wardrobeOpen])
  useEffect(() => { if (radioOpen) setWardrobeOpen(false) }, [radioOpen])
  // Record shelf + furniture reactions (bed / dolls / vanity mirror + ribbon box).
  const progressStatus = useAuthStore((s) => s.progressStatus)
  const authUser = useAuthStore((s) => s.user)
  const roomRecords = useMemo(() => readRosariRoomRecords(), [progressStatus, authUser])
  const [nearbyProp, setNearbyProp] = useState(null)
  const [recordOpen, setRecordOpen] = useState(false)
  const recordButtonRef = useRef(null)
  const [seated, setSeated] = useState(false)
  const [mirrorOpen, setMirrorOpen] = useState(false)
  const [ribbonOpen, setRibbonOpen] = useState(false)
  const [pickedRibbon, setPickedRibbon] = useState(null)
  const [petCount, setPetCount] = useState(0)
  const viewOpen = wardrobeOpen || mirrorOpen
  // Read by the window key handler. A ref, so walking past furniture (which changes these) never
  // re-subscribes the handler and drops a held movement key.
  const reactionRef = useRef(null)
  reactionRef.current = { ribbonOpen, recordOpen, seated, nearbyProp }
  // Walking up to the shelf opens the record panel; walking away closes it (same as the radio).
  useEffect(() => { setRecordOpen(nearbyProp === 'shelf') }, [nearbyProp])
  useEffect(() => {
    if (nearbyProp !== 'vanity') { setMirrorOpen(false); setRibbonOpen(false) }
    if (nearbyProp !== 'bed') setSeated(false)
  }, [nearbyProp])
  useEffect(() => { if (recordOpen) { setRadioOpen(false); setWardrobeOpen(false) } }, [recordOpen])
  useEffect(() => { if (radioOpen || wardrobeOpen) setRecordOpen(false) }, [radioOpen, wardrobeOpen])
  useEffect(() => { if (mirrorOpen) { setWardrobeOpen(false); setRibbonOpen(false) } }, [mirrorOpen])
  useEffect(() => { if (ribbonOpen) setMirrorOpen(false) }, [ribbonOpen])
  const standUp = useCallback(() => setSeated(false), [])
  const runPropAction = useCallback((prop) => {
    if (prop === 'shelf') setRecordOpen((open) => !open)
    else if (prop === 'bed') setSeated((value) => !value)
    else if (prop === 'plush') setPetCount((count) => count + 1)
    else if (prop === 'vanity') setMirrorOpen((open) => !open)
  }, [])
  const [overview, setOverview] = useState(false)
  const [pressedKeys, setPressedKeys] = useState(EMPTY_KEYS)
  const mobileKeysRef = useRef({ ...EMPTY_KEYS })
  const keyboardKeysRef = useRef({ ...EMPTY_KEYS })
  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const wardrobeButtonRef = useRef(null)
  const heldKeyboard = useRef(new Map())
  const wasWardrobeOpen = useRef(false)
  const heldPointers = useRef(new Map())
  const padKeyboard = useRef(new Map())
  const [roomSize, setRoomSize] = useState({ width: 0, height: 0 })
  // The 3D stage (= canvas) size: the stat card beside Rosari is placed in stage pixels.
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 })
  const layout = getRosariRoomLayout(roomSize)
  // Wardrobe view mode yaw target. A ref, not state: a drag updates it every pointermove and the
  // scene reads it per frame, so the room does not re-render on every pixel.
  const viewYawRef = useRef(0)
  const [viewAngle, setViewAngle] = useState('front')
  const viewDragRef = useRef(null)
  const rotateView = useCallback((amount) => {
    viewYawRef.current += amount
    setViewAngle(null)
  }, [])
  const chooseViewAngle = useCallback((name) => {
    viewYawRef.current = nearestRosariYaw(viewYawRef.current, ROSARI_VIEW_ANGLES[name])
    setViewAngle(name)
  }, [])

  useEffect(() => {
    if (wasWardrobeOpen.current && !wardrobeOpen) {
      setFeatureTableOpen(false)
      setWardrobePreviewId(null)
      // Every opening starts from the front view.
      viewYawRef.current = 0
      viewDragRef.current = null
      setViewAngle('front')
      wardrobeButtonRef.current?.focus()
    }
    wasWardrobeOpen.current = wardrobeOpen
  }, [wardrobeOpen])
  // The mirror viewer shares the view yaw: every mirror opening also starts from the front.
  const wasMirrorOpen = useRef(false)
  useEffect(() => {
    if (wasMirrorOpen.current && !mirrorOpen) {
      viewYawRef.current = 0
      viewDragRef.current = null
      setViewAngle('front')
    }
    wasMirrorOpen.current = mirrorOpen
  }, [mirrorOpen])

  const closeFeatureTable = useCallback(() => {
    setFeatureTableOpen(false)
    // Return focus to the device that opened the table.
    setTimeout(() => featureTableButtonRef.current?.focus(), 0)
  }, [])

  useEffect(() => {
    const element = rootRef.current
    const measure = (size) => setRoomSize({ width: size.width, height: size.height })
    measure(element.getBoundingClientRect())
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // The stage is sized by the room layout, so re-read it whenever the room size changes (no second observer).
  useLayoutEffect(() => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return
    setStageSize((prev) => (prev.width === rect.width && prev.height === rect.height ? prev : { width: rect.width, height: rect.height }))
  }, [roomSize.width, roomSize.height, wardrobeOpen, mirrorOpen])

  useEffect(() => {
    const clearAllKeys = () => {
      heldKeyboard.current.clear()
      keyboardKeysRef.current = { ...EMPTY_KEYS }
      for (const [id, held] of heldPointers.current) {
        if (held.target.hasPointerCapture?.(id)) held.target.releasePointerCapture?.(id)
      }
      heldPointers.current.clear()
      padKeyboard.current.clear()
      mobileKeysRef.current = { ...EMPTY_KEYS }
      setPressedKeys(EMPTY_KEYS)
    }
    const applyKey = (event, pressed) => {
      const key = keyToDirection(event.key)
      if (!key) return
      if (wardrobeOpen || mirrorOpen) return
      // Typing in a text field must never walk Rosari (keyup still releases a held key).
      if (pressed && isRosariTextEntryTarget(event.target)) return
      const physicalKey = event.code || event.key.toLowerCase()
      if (pressed) heldKeyboard.current.set(physicalKey, key)
      else heldKeyboard.current.delete(physicalKey)
      const next = { ...EMPTY_KEYS }
      for (const direction of heldKeyboard.current.values()) next[direction] = true
      keyboardKeysRef.current = next
      event.preventDefault()
    }
    const down = (event) => {
      if (event.key === 'Escape') {
        if (event.repeat) return
        if (featureTableOpen) closeFeatureTable()
        else if (wardrobeOpen) setWardrobeOpen(false)
        else if (mirrorOpen) setMirrorOpen(false)
        else if (reactionRef.current.ribbonOpen) setRibbonOpen(false)
        else if (reactionRef.current.recordOpen) setRecordOpen(false)
        else if (radioOpen) setRadioOpen(false)
        else if (reactionRef.current.seated) setSeated(false)
        else onBack?.()
        return
      }
      // E: the nearby furniture's main action (sit, pet, mirror, records).
      if ((event.key === 'e' || event.key === 'E') && !event.repeat && !wardrobeOpen && reactionRef.current.nearbyProp && !isRosariTextEntryTarget(event.target)) {
        runPropAction(reactionRef.current.nearbyProp)
        event.preventDefault()
        return
      }
      // While the wardrobe or the mirror viewer is open, the left/right arrows turn Rosari instead of walking her.
      const viewStep = (wardrobeOpen && !featureTableOpen) || mirrorOpen ? rosariViewKeyStep(event) : 0
      if (viewStep) {
        rotateView(viewStep)
        event.preventDefault()
        return
      }
      applyKey(event, true)
    }
    const up = (event) => applyKey(event, false)
    window.addEventListener('keydown', down)
    const visibility = () => { if (document.hidden) clearAllKeys() }
    if (wardrobeOpen || mirrorOpen) clearAllKeys()
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clearAllKeys)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pointercancel', clearAllKeys)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clearAllKeys)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pointercancel', clearAllKeys)
      clearAllKeys()
    }
  }, [onBack, wardrobeOpen, mirrorOpen, runPropAction, radioOpen, featureTableOpen, closeFeatureTable, rotateView])

  const clearMobileKeys = useCallback(() => {
    for (const [id, held] of heldPointers.current) {
      if (held.target.hasPointerCapture?.(id)) held.target.releasePointerCapture?.(id)
    }
    heldPointers.current.clear()
    padKeyboard.current.clear()
    mobileKeysRef.current = { ...EMPTY_KEYS }
    setPressedKeys(EMPTY_KEYS)
  }, [])
  const refreshMobileKeys = useCallback(() => {
    const next = { ...EMPTY_KEYS }
    for (const held of heldPointers.current.values()) next[held.key] = true
    for (const key of padKeyboard.current.values()) next[key] = true
    mobileKeysRef.current = next
    setPressedKeys(next)
  }, [])
  const makePadHandlers = useCallback((key) => {
    const release = (event) => {
      heldPointers.current.delete(event.pointerId)
      refreshMobileKeys()
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture?.(event.pointerId)
    }
    return {
      'aria-pressed': Boolean(pressedKeys[key]),
      disabled: viewOpen,
      onPointerDown: (event) => {
        if (event.button !== 0 || viewOpen) return
        event.preventDefault()
        heldPointers.current.set(event.pointerId, { key, target: event.currentTarget })
        refreshMobileKeys()
        event.currentTarget.setPointerCapture?.(event.pointerId)
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onKeyDown: (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        if (viewOpen) return
        event.preventDefault()
        padKeyboard.current.set(event.code || event.key, key)
        refreshMobileKeys()
      },
      onKeyUp: (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        padKeyboard.current.delete(event.code || event.key)
        refreshMobileKeys()
      },
      onBlur: clearMobileKeys,
    }
  }, [clearMobileKeys, refreshMobileKeys, viewOpen, pressedKeys])
  const canUseWardrobeButton = canRosariWardrobeToggle({ wardrobeOpen, nearWardrobe })
  const bottomSheet = layout.wardrobeSheet === 'bottom'
  // The move pad is inert in both view modes, so portrait collapses the HUD for the wardrobe and the mirror.
  const hudCollapsed = viewOpen && bottomSheet
  // Mirror split regions in stage overlay pixels (the canvas is the stage minus its 3px border).
  const mirrorSplit = mirrorOpen ? getRosariMirrorSplitLayout({ width: stageSize.width - 6, height: stageSize.height - 6 }) : null
  const statSide = wardrobeOpen ? getRosariWardrobeStatPanelLayout(stageSize, layout.wardrobeSheet) : null
  const endViewDrag = (event) => {
    if (viewDragRef.current?.id !== event.pointerId) return
    viewDragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture?.(event.pointerId)
  }
  // Drag/swipe to turn Rosari: the wardrobe scene and the mirror viewer use the same handlers.
  const rotateSurfaceHandlers = {
    onPointerDown: (event) => {
      if (event.button !== 0 || viewDragRef.current) return
      event.preventDefault()
      viewDragRef.current = { id: event.pointerId, x: event.clientX }
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    onPointerMove: (event) => {
      const drag = viewDragRef.current
      if (!drag || drag.id !== event.pointerId) return
      const dx = event.clientX - drag.x
      drag.x = event.clientX
      if (dx !== 0) rotateView(dx * ROSARI_VIEW_DRAG_RAD_PER_PX)
    },
    onPointerUp: endViewDrag,
    onPointerCancel: endViewDrag,
    onLostPointerCapture: endViewDrag,
  }

  return (
    <main ref={rootRef} style={{ ...styles.root, gridTemplateColumns: layout.sideRail ? 'minmax(0, 1fr) 158px' : 'minmax(0, 1fr)', gridTemplateRows: layout.sideRail ? 'auto minmax(0, 1fr)' : styles.root.gridTemplateRows }} aria-label={t('rosariRoom.title')}>
      <div style={styles.header}>
        <button type="button" data-ui-sfx="close" style={styles.backButton} onClick={onBack}>{t('rosariRoom.back')}</button>
        <div style={styles.titleBlock}>
          <h1 style={{ ...styles.title, ...(layout.compact ? { fontSize: 16 } : {}) }}>{t('rosariRoom.title')}</h1>
          {/* Portrait wardrobe: the subtitle line goes so the outfit sheet gets that height (2026-12-05 phone QA). */}
          <p hidden={layout.compact || hudCollapsed} style={styles.subtitle}>{t('rosariRoom.subtitle')}</p>
        </div>
      </div>
      <section ref={stageRef} style={styles.stage} aria-label={t('rosariRoom.sceneAria')}>
        <RoomErrorBoundary>
        <Canvas
          dpr={[1, 1.5]}
          gl={{ antialias: true, stencil: true, alpha: false }}
          camera={{ position: [0, 0, 1], fov: 50 }}
          style={styles.canvas}
        >
          <Suspense fallback={<Html center><div role="status" style={{ ...panel, padding: 12, width: 140, color: '#5f2d58' }}>{t('rosariRoom.loading')}</div></Html>}>
            <RoomScene
              overview={overview}
              keyboardKeysRef={keyboardKeysRef}
              mobileKeysRef={mobileKeysRef}
              wardrobeOpen={wardrobeOpen}
              mirrorOpen={mirrorOpen}
              wardrobeSheet={layout.wardrobeSheet}
              seated={seated}
              onStandUp={standUp}
              petCount={petCount}
              records={roomRecords}
              scoreLabel={t('roomRecord.bestScore')}
              onNearbyPropChange={setNearbyProp}
              viewYawRef={viewYawRef}
              outfitId={wardrobeOpen ? previewOutfitId : currentOutfit.id}
              onNearWardrobeChange={setNearWardrobe}
              onNearRadioChange={setNearRadio}
              onWardrobeToggle={() => setWardrobeOpen((open) => !open)}
            />
          </Suspense>
        </Canvas>
        </RoomErrorBoundary>
        {/* Same floating joystick as gameplay: touch the 3D scene anywhere and drag. */}
        <VirtualJoystick enabled={!viewOpen} phase="playing" playAreaRef={stageRef} />
        {!viewOpen && <button type="button" aria-pressed={overview} style={styles.cameraButton} onClick={() => setOverview((value) => !value)}>{t(overview ? 'rosariRoom.followCamera' : 'rosariRoom.overviewCamera')}</button>}
        {wardrobeOpen && (
          // Drag/swipe anywhere on the scene to turn Rosari. Pointer-only; the angle buttons and the
          // arrow keys are the keyboard/screen-reader route, so this layer stays out of the a11y tree.
          <div aria-hidden="true" data-wardrobe-rotate-surface style={styles.rotateSurface} {...rotateSurfaceHandlers} />
        )}
        {mirrorSplit && (
          <>
            {/* Top: the mirror (frame drawn over the scissored room pass). */}
            <div aria-hidden="true" data-room-mirror-frame style={{ ...styles.mirrorFrame, left: mirrorSplit.mirror.x, top: mirrorSplit.mirror.y, width: mirrorSplit.mirror.width, height: mirrorSplit.mirror.height }} />
            {/* Bottom: the free-turn viewer. Dragging here turns her; the angle buttons and ←/→ do the same. */}
            <div aria-hidden="true" data-room-mirror-viewer style={{ ...styles.mirrorViewer, left: mirrorSplit.viewer.x, top: mirrorSplit.viewer.y, width: mirrorSplit.viewer.width, height: mirrorSplit.viewer.height }} {...rotateSurfaceHandlers} />
            <WardrobeAngleControls active={viewAngle} onChoose={chooseViewAngle} touch={touchInput} style={{ ...styles.mirrorAngleBar, top: mirrorSplit.viewer.y + 8 }} />
          </>
        )}
        <RosariRadioPanel open={radioOpen} onClose={() => { setRadioOpen(false); radioButtonRef.current?.focus() }} sheet={layout.wardrobeSheet} />
        <RosariRecordPanel open={recordOpen} records={roomRecords} sheet={layout.wardrobeSheet} onClose={() => { setRecordOpen(false); recordButtonRef.current?.focus() }} />
        {mirrorOpen && (
          <div role="status" data-room-mirror-caption style={styles.mirrorCaption}>
            <span style={{ minWidth: 0 }}>{t('rosariRoom.mirror.caption', { name: t(`outfit.${currentOutfit.id}.name`, null, currentOutfit.id) })}</span>
            <button type="button" data-ui-sfx="close" aria-label={t('rosariRoom.react.mirrorClose')} style={styles.smallClose} onClick={() => setMirrorOpen(false)}>×</button>
          </div>
        )}
        {ribbonOpen && (
          <section role="dialog" aria-modal="false" aria-label={t('rosariRoom.ribbon.title')} data-room-ribbon-panel style={styles.ribbonPanel}>
            <div style={styles.ribbonHeader}>
              <h2 style={styles.ribbonTitle}><PopupMascotTitle popup="roomRibbon">{t('rosariRoom.ribbon.title')}</PopupMascotTitle></h2>
              <button type="button" data-ui-sfx="close" aria-label={t('rosariRoom.ribbon.closeAria')} style={styles.smallClose} onClick={() => setRibbonOpen(false)}>×</button>
            </div>
            <div role="group" aria-label={t('rosariRoom.ribbon.title')} style={styles.ribbonRow}>
              {ROSARI_RIBBON_COLORS.map((ribbon) => (
                <button
                  key={ribbon.id}
                  type="button"
                  data-room-ribbon={ribbon.id}
                  aria-pressed={pickedRibbon === ribbon.id}
                  aria-label={t(`rosariRoom.ribbon.color.${ribbon.id}`)}
                  style={{ ...styles.ribbonSwatch, background: ribbon.color, ...(pickedRibbon === ribbon.id ? styles.ribbonSwatchPicked : {}) }}
                  onClick={() => setPickedRibbon(ribbon.id)}
                >
                  <RibbonIcon />
                </button>
              ))}
            </div>
            <p aria-live="polite" style={styles.ribbonNote}>{pickedRibbon ? t('rosariRoom.ribbon.picked', { color: t(`rosariRoom.ribbon.color.${pickedRibbon}`) }) : t('rosariRoom.ribbon.note')}</p>
          </section>
        )}
        {wardrobeOpen && statSide && (
          <OutfitStatSidePanel
            outfitId={wardrobePreviewId ?? currentOutfit.id}
            worn={(wardrobePreviewId ?? currentOutfit.id) === currentOutfit.id}
            compact={statSide.compact}
            style={{ left: statSide.left, top: statSide.top, width: statSide.width, maxHeight: statSide.maxHeight, overflow: 'hidden' }}
          />
        )}
        {wardrobeOpen && (
          <WardrobeAngleControls
            active={viewAngle}
            onChoose={chooseViewAngle}
            touch={touchInput}
            style={bottomSheet ? styles.angleBarTop : styles.angleBarSide}
          />
        )}
        {wardrobeOpen && (
          <section
            role="dialog"
            aria-modal="false"
            aria-label={t('outfit.wardrobe.dialogAria')}
            data-wardrobe-sheet={layout.wardrobeSheet}
            style={bottomSheet ? { ...styles.wardrobeSheet, ...(stageSize.height > 0 ? { maxHeight: Math.floor(getRosariWardrobeSheetHeight({ width: stageSize.width, height: stageSize.height - 6 })) } : null) } : styles.wardrobePanel}
            onKeyDown={(event) => {
              const step = rosariViewKeyStep(event)
              if (step) {
                rotateView(step)
                event.preventDefault()
              }
              if (event.key !== 'Escape') event.stopPropagation()
            }}
          >
            <div style={styles.wardrobeHeader}>
              <h2 style={styles.wardrobeTitle}><PopupMascotTitle popup="roomWardrobe">{t('outfit.wardrobe.title')}</PopupMascotTitle></h2>
              <div style={styles.wardrobeHeaderActions}>
                {/* Portrait sheet: the 단추 balance rides in the header row instead of taking its own line. */}
                {bottomSheet && <ButtonBalance inline />}
                <OutfitTableButton buttonRef={featureTableButtonRef} onOpen={() => setFeatureTableOpen(true)} />
                <button autoFocus type="button" aria-label={t('outfit.wardrobe.closeAria')} style={styles.wardrobeCloseButton} onClick={() => setWardrobeOpen(false)}>×</button>
              </div>
              {/* Side panel: its own header line, so it never scrolls away with the list (Terry 2026-12-08). */}
              {!bottomSheet && <div style={styles.wardrobeBalanceRow}><ButtonBalance /></div>}
            </div>
            <div data-wardrobe-scroll style={styles.wardrobeBody}>
              <RosariWardrobeBody
                currentOutfitId={currentOutfit.id}
                onSelect={selectOutfit}
                saveFailed={outfitSaveFailed}
                previewId={wardrobePreviewId}
                onPreview={setWardrobePreviewId}
                dense={bottomSheet}
                headerBalance
                onPurchased={() => setBalanceTick((n) => n + 1)}
              />
            </div>
          </section>
        )}
      </section>
      {/* Portrait wardrobe: the move pad is inert in view mode, so the HUD collapses to its buttons in one row
          and the stage (Rosari + the outfit sheet) gets that height back (2026-11-30 phone QA). */}
      <div data-room-hud={hudCollapsed ? 'collapsed' : 'full'} style={{ ...styles.bottomHud, gridTemplateColumns: layout.sideRail || hudCollapsed ? 'minmax(0, 1fr)' : styles.bottomHud.gridTemplateColumns, alignContent: layout.sideRail ? 'space-between' : 'end' }}>
        <div hidden={hudCollapsed} style={hudCollapsed ? styles.hidden : styles.controlPanel} aria-label={t('rosariRoom.moveControlsAria')}>
          {/* Cross / D-pad: ▲ top, ◀ ▶ middle, ▼ bottom (2026-12-05 phone QA: was ▲▼ over ◀▶). */}
          <PadButton direction="up" style={{ ...styles.padButton, gridArea: 'up' }} handlers={makePadHandlers('up')}>▲</PadButton>
          <PadButton direction="left" style={{ ...styles.padButton, gridArea: 'left' }} handlers={makePadHandlers('left')}>◀</PadButton>
          <PadButton direction="right" style={{ ...styles.padButton, gridArea: 'right' }} handlers={makePadHandlers('right')}>▶</PadButton>
          <PadButton direction="down" style={{ ...styles.padButton, gridArea: 'down' }} handlers={makePadHandlers('down')}>▼</PadButton>
        </div>
        <div style={hudCollapsed ? styles.actionPanelRow : styles.actionPanel}>
          <p hidden={hudCollapsed} style={hudCollapsed ? styles.hidden : styles.hint} title={t(touchInput ? 'rosariRoom.hintTouch' : 'rosariRoom.hintTitle')}>{t(nearRadio && !nearWardrobe ? 'roomRadio.hintNear' : nearWardrobe ? 'rosariRoom.hintNear' : nearbyProp ? `rosariRoom.react.hint.${nearbyProp}` : 'rosariRoom.hintFar')}{!layout.compact && <><br /><span data-room-hint-input={touchInput ? 'touch' : 'keys'}>{t(touchInput ? 'rosariRoom.hintTouch' : 'rosariRoom.hintKeys')}</span></>}</p>
          <button
            ref={wardrobeButtonRef}
            type="button"
            style={canUseWardrobeButton ? styles.wardrobeButton : styles.wardrobeButtonDisabled}
            disabled={!canUseWardrobeButton}
            aria-expanded={wardrobeOpen}
            onClick={() => { if (canUseWardrobeButton) setWardrobeOpen((open) => !open) }}
          >
            {t(wardrobeOpen ? 'rosariRoom.wardrobeClose' : 'rosariRoom.wardrobeOpen')}
          </button>
          <div style={hudCollapsed ? styles.radioButtonSlotRow : styles.radioButtonSlot}>
            <RosariRadioButton near={nearRadio} open={radioOpen} buttonRef={radioButtonRef} onToggle={() => { if (radioOpen || nearRadio) setRadioOpen((open) => !open) }} />
          </div>
          {(nearbyProp === 'shelf' || recordOpen) && (
            <div style={styles.radioButtonSlot}>
              <RosariRecordButton near={nearbyProp === 'shelf'} open={recordOpen} buttonRef={recordButtonRef} onToggle={() => { if (recordOpen || nearbyProp === 'shelf') setRecordOpen((open) => !open) }} />
            </div>
          )}
          {nearbyProp === 'bed' && (
            <button type="button" data-room-action="bed" aria-pressed={seated} style={styles.actionButton} onClick={() => setSeated((value) => !value)}>
              {t(seated ? 'rosariRoom.react.standUp' : 'rosariRoom.react.sit')}
            </button>
          )}
          {nearbyProp === 'plush' && (
            <button type="button" data-room-action="pet" style={styles.actionButton} onClick={() => setPetCount((count) => count + 1)}>
              {t('rosariRoom.react.pet')}
            </button>
          )}
          {nearbyProp === 'vanity' && (
            <div style={styles.actionRow}>
              <button type="button" data-room-action="mirror" aria-pressed={mirrorOpen} style={styles.actionButton} onClick={() => setMirrorOpen((open) => !open)}>
                {t(mirrorOpen ? 'rosariRoom.react.mirrorClose' : 'rosariRoom.react.mirror')}
              </button>
              <button type="button" data-room-action="ribbons" aria-expanded={ribbonOpen} style={styles.actionButton} onClick={() => setRibbonOpen((open) => !open)}>
                {t('rosariRoom.react.ribbons')}
              </button>
            </div>
          )}
        </div>
      </div>
      {wardrobeOpen && featureTableOpen && <OutfitFeatureTable onClose={closeFeatureTable} />}
    </main>
  )
}

export class RoomErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError(error) { return { failed: true, error } }
  render() {
    if (this.state.failed) return (
      <div role="alert" style={{ padding: 12, overflowY: 'auto', maxHeight: '100%', boxSizing: 'border-box' }}>
        <p>{translate('rosariRoom.loadFailed')}</p>
        <button type="button" style={styles.backButton} onClick={() => {
          // Evict only a rejected room load, never a successful shared loader entry.
          if (this.state.error && rosariLoadErrors.has(this.state.error)) useGLTF.clear(ROSARI_GLB_URL)
          this.setState({ failed: false, error: null })
        }}>{translate('common.retry')}</button>
      </div>
    )
    return this.props.children
  }
}

function RibbonIcon() {
  return (
    <svg aria-hidden="true" width="26" height="18" viewBox="0 0 26 18">
      <path d="M13 9L3 2v14zM13 9l10-7v14z" fill="rgba(255,255,255,0.35)" stroke="#4e2449" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="13" cy="9" r="3" fill="#fff" stroke="#4e2449" strokeWidth="1.6" />
    </svg>
  )
}

function PadButton({ direction, style, handlers, children }) {
  const t = useT()
  const label = t(`rosariRoom.dir.${direction}`, null, direction)
  return (
    <button type="button" data-ui-sfx="none" style={{ ...style, ...(handlers['aria-pressed'] ? { background: '#b94f85', color: '#fff', boxShadow: 'inset 0 2px 4px #67315c' } : {}), ...(handlers.disabled ? { opacity: 0.55, cursor: 'not-allowed' } : {}) }} aria-label={t('rosariRoom.moveAria', { direction: label })} {...handlers}>
      {children}
    </button>
  )
}

export function canRosariWardrobeToggle({ wardrobeOpen, nearWardrobe }) {
  return Boolean(wardrobeOpen || nearWardrobe)
}

export function getRosariRoomLayout(size) {
  return {
    sideRail: size.width >= 500 && size.width > size.height * 1.25,
    compact: size.width > 0 && size.width < 280,
    // Portrait (or narrow) rooms put the outfit list in a bottom sheet so Rosari stays visible above it.
    wardrobeSheet: size.height > size.width || size.width < 560 ? 'bottom' : 'side',
  }
}

// Shortest-way target: the preset angle's equivalent closest to the current yaw.
export function nearestRosariYaw(current, preset) {
  const turn = Math.PI * 2
  return preset + Math.round((current - preset) / turn) * turn
}

export function rosariViewKeyStep(event) {
  if (isRosariTextEntryTarget(event.target)) return 0
  if (event.key === 'ArrowRight') return ROSARI_VIEW_KEY_STEP
  if (event.key === 'ArrowLeft') return -ROSARI_VIEW_KEY_STEP
  return 0
}

// Stage pixels the wardrobe UI covers in view mode. Mirrors styles.wardrobeSheet / wardrobePanel and
// the angle bar: bottom sheet at most 40% (+ gap); side panel min(292px, 100% - 8px) (+ gap).
export const ROSARI_VIEW_ANGLE_BAR_PX = 76
// Portrait wardrobe sheet height cap (share of the stage). 40% left a ~115px list on a 384x700 phone
// (2026-11-30 QA); the bottom HUD collapses while the sheet is open, so 52% keeps Rosari about as big as before.
export const ROSARI_WARDROBE_SHEET_RATIO = 0.52
// 2026-12-05 phone QA (A24, 390 wide): 0.52 still showed ~1.5 rows of outfits. The sheet now grows up to 58% of
// the stage, but only while Rosari keeps at least ROSARI_WARDROBE_MIN_FREE_PX of free height above it; it never
// drops below the old 52%. With dense cards, the 단추 balance in the header and the subtitle hidden that is ~2.4 rows.
export const ROSARI_WARDROBE_SHEET_MAX_RATIO = 0.58
export const ROSARI_WARDROBE_MIN_FREE_PX = 150
export function getRosariWardrobeSheetHeight(size) {
  const { height } = getRosariOutlineViewport(size)
  const top = Math.min(ROSARI_VIEW_ANGLE_BAR_PX, height * 0.2)
  const grown = Math.min(height * ROSARI_WARDROBE_SHEET_MAX_RATIO, height - top - 8 - ROSARI_WARDROBE_MIN_FREE_PX)
  return Math.max(height * ROSARI_WARDROBE_SHEET_RATIO, grown)
}
export function getRosariWardrobeViewInsets(size, sheet) {
  const { width, height } = getRosariOutlineViewport(size)
  // 'mirror' (vanity mirror, top half of the split) and 'viewer' (its bottom half; `size` is that region).
  if (sheet === 'mirror') {
    const { mirror } = getRosariMirrorSplitLayout(size)
    return { top: ROSARI_MIRROR_PAD_PX, right: width - mirror.x - mirror.width, bottom: height - mirror.height + ROSARI_MIRROR_PAD_PX, left: mirror.x }
  }
  if (sheet === 'viewer') return { top: Math.min(ROSARI_VIEW_ANGLE_BAR_PX, height * 0.3), right: 0, bottom: ROSARI_MIRROR_PAD_PX, left: 0 }
  return {
    top: Math.min(ROSARI_VIEW_ANGLE_BAR_PX, height * 0.2),
    right: sheet === 'side' ? Math.min(292, width - 8) + 8 : 0,
    bottom: sheet === 'bottom' ? getRosariWardrobeSheetHeight(size) + 8 : 0,
    left: 0,
  }
}

// Mirror split in canvas pixels (= stage overlay pixels): mirror on top, viewer below, the caption strip
// (×) under both. The viewer gets the angle bar's height extra, so Rosari is about the same size in both.
// The mirror is at most ROSARI_MIRROR_MAX_ASPECT wide (centred): on a wide PC stage a full-width mirror
// looked past the room's side walls.
export const ROSARI_MIRROR_CAPTION_PX = 64
export const ROSARI_MIRROR_GAP_PX = 6
const ROSARI_MIRROR_PAD_PX = 6
export const ROSARI_MIRROR_MAX_ASPECT = 1.4
// Mirror frame drawn over the top region: 5px border + 2px inner line (styles.mirrorFrame).
export const ROSARI_MIRROR_FRAME_PX = 7
// Mirror near plane depth in front of her centre: just inside her collider front (furniture never
// overlaps it), well in front of her body (~0.15).
export const ROSARI_MIRROR_CUT_DEPTH = ROSARI_RADIUS - 0.01
// Which way the vanity mirror looks (2026-12-10 QA): the vanity stands in the front-left corner and its mirror looks out across
// the room, so what it shows behind Rosari is the far side opposite it — the window and the bed in the back-right corner — not
// the wardrobe and shelf straight behind her (the old camera looked due north from wherever she stood). A mirror shows the room
// along its own axis whatever spot she uses it from, so the mirror camera always looks along this one direction (xz, unit),
// from the vanity's side of her; she turns to face it (ROSARI_VANITY_MIRROR_YAW).
const VANITY_MIRROR_XZ = [ROSARI_ROOM_FURNITURE.vanity.x, ROSARI_ROOM_FURNITURE.vanity.z - 0.12] // glass centre on the desk
const VANITY_MIRROR_LOOKS_AT_XZ = [ROSARI_ROOM_FURNITURE.window.x, ROSARI_ROOM_FURNITURE.bed.z - ROSARI_ROOM_FURNITURE.bed.depth / 2] // window over the bed head
export const ROSARI_VANITY_MIRROR_DIRECTION = Object.freeze((() => {
  const dx = VANITY_MIRROR_LOOKS_AT_XZ[0] - VANITY_MIRROR_XZ[0], dz = VANITY_MIRROR_LOOKS_AT_XZ[1] - VANITY_MIRROR_XZ[1], l = Math.hypot(dx, dz)
  return [dx / l, dz / l]
})())
// Room yaw that turns Rosari's front (+z at yaw 0) to the mirror camera, i.e. against the mirror's view direction.
export const ROSARI_VANITY_MIRROR_YAW = Math.atan2(-ROSARI_VANITY_MIRROR_DIRECTION[0], -ROSARI_VANITY_MIRROR_DIRECTION[1])
// Looking that way, part of the desk she stands at (she uses it from its back edge) is beside her rather than in front of the
// near plane, so the mirror pass also clips the desk's own box (above the floor) out of the room meshes: material clipping,
// intersection of the planes, so the floor, the walls and every other prop stay whole. Points inside the box are on the
// negative side of every plane.
export const ROSARI_VANITY_MIRROR_CLIP_PLANES = Object.freeze((() => {
  const v = ROSARI_ROOM_FURNITURE.vanity, pad = 0.06
  const x0 = v.x - v.width / 2 - pad, x1 = v.x + v.width / 2 + pad, z0 = v.z - v.depth / 2 - pad, z1 = v.z + v.depth / 2 + pad
  return [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), x0), new THREE.Plane(new THREE.Vector3(1, 0, 0), -x1),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), z0), new THREE.Plane(new THREE.Vector3(0, 0, 1), -z1),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.02),
  ]
})())
const ROOM_MESH_NAME = /^rosari_bedroom_/
function setRosariVanityMirrorClip(scene, viewer, on) {
  if (!viewer.roomMaterials) {
    viewer.roomMaterials = []
    scene?.traverse?.((node) => { if (node.isMesh && ROOM_MESH_NAME.test(node.name)) for (const m of [node.material].flat()) if (m && !viewer.roomMaterials.includes(m)) viewer.roomMaterials.push(m) })
  }
  for (const m of viewer.roomMaterials) { m.clippingPlanes = on ? ROSARI_VANITY_MIRROR_CLIP_PLANES : null; m.clipIntersection = on }
}
export function getRosariMirrorSplitLayout(size) {
  const { width, height } = getRosariOutlineViewport(size)
  const caption = Math.min(ROSARI_MIRROR_CAPTION_PX, height * 0.2)
  const free = Math.max(2, height - caption - ROSARI_MIRROR_GAP_PX)
  const mirrorHeight = Math.max(1, Math.floor(Math.max(free * 0.35, (free - ROSARI_VIEW_ANGLE_BAR_PX + ROSARI_MIRROR_PAD_PX) / 2)))
  const mirrorWidth = Math.min(width, Math.round(mirrorHeight * ROSARI_MIRROR_MAX_ASPECT))
  return {
    width,
    height,
    caption,
    mirror: { x: Math.floor((width - mirrorWidth) / 2), y: 0, width: mirrorWidth, height: mirrorHeight },
    viewer: { x: 0, y: mirrorHeight + ROSARI_MIRROR_GAP_PX, width, height: Math.max(1, free - mirrorHeight) },
  }
}

// Points the viewer camera at Rosari's spot, framed in its own region (below the angle bar).
export function aimRosariMirrorViewerCamera(camera, region, position) {
  const layout = getRosariWardrobeViewLayout(region, { position, sheet: 'viewer' })
  camera.aspect = region.width / region.height
  enterRosariWardrobeView(camera, layout)
  return layout
}

// One canvas, two scissored passes per frame (no second model, no second WebGL context):
// 1. the room through the mirror close-up camera, top region only (Rosari faces it, as before);
// 2. Rosari alone (viewer layer) through the viewer camera, bottom region, turned to the viewer yaw for
//    that pass only. Her room facing, outline viewport, background and the GL state are put back after.
export function renderRosariMirrorFrame(gl, { scene, camera, root, viewer, targetYaw = 0, delta = 0, size }) {
  const key = `${size?.width}x${size?.height}`
  if (viewer.key !== key || !viewer.split) {
    viewer.key = key
    viewer.split = getRosariMirrorSplitLayout(size)
    viewer.aimed = false
  }
  const split = viewer.split
  if (!viewer.aimed && root) {
    aimRosariMirrorViewerCamera(viewer.camera, split.viewer, { x: root.position.x, z: root.position.z })
    viewer.aimed = true
  }
  viewer.yaw += (targetYaw - viewer.yaw) * (1 - Math.exp(-delta * 10))
  if (Math.abs(targetYaw - viewer.yaw) < 1e-4) viewer.yaw = targetYaw
  const { width, height, mirror, viewer: region } = split
  const clearColor = gl.getClearColor(viewer.savedClear)
  const clearAlpha = gl.getClearAlpha()
  gl.setScissorTest(false)
  gl.setViewport(0, 0, width, height)
  gl.setClearColor(ROSARI_MIRROR_FRAME_COLOR, 1)
  gl.clear()
  gl.setScissorTest(true)
  gl.setScissor(mirror.x, height - mirror.y - mirror.height, mirror.width, mirror.height)
  const localClipping = gl.localClippingEnabled
  gl.localClippingEnabled = true
  setRosariVanityMirrorClip(scene, viewer, true)
  gl.render(scene, camera)
  setRosariVanityMirrorClip(scene, viewer, false)
  gl.localClippingEnabled = localClipping
  if (root) {
    const roomYaw = root.rotation.y
    const background = scene.background
    root.rotation.y = viewer.yaw
    scene.background = viewer.background
    updateOutlineUniforms(root, region)
    const bottom = height - region.y - region.height
    gl.setViewport(region.x, bottom, region.width, region.height)
    gl.setScissor(region.x, bottom, region.width, region.height)
    gl.render(scene, viewer.camera)
    root.rotation.y = roomYaw
    scene.background = background
    updateOutlineUniforms(root, split)
  }
  gl.setScissorTest(false)
  gl.setViewport(0, 0, width, height)
  gl.setClearColor(clearColor, clearAlpha)
}

export function createRosariMirrorViewer() {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50)
  camera.layers.set(ROSARI_MIRROR_VIEWER_LAYER)
  return { camera, yaw: 0, key: null, split: null, aimed: false, background: new THREE.Color(ROSARI_MIRROR_VIEWER_BG), savedClear: new THREE.Color(), roomMaterials: null }
}

// Mounted only while the mirror is open. A priority-1 frame callback takes over the render, so the
// room's normal single pass comes back by itself on close (unmount).
function RosariMirrorSplitRenderer({ characterRef, viewYawRef }) {
  const [viewer] = useState(createRosariMirrorViewer)
  useFrame((state, rawDelta) => {
    renderRosariMirrorFrame(state.gl, {
      scene: state.scene,
      camera: state.camera,
      root: characterRef.current,
      viewer,
      targetYaw: viewYawRef?.current ?? 0,
      delta: capRosariFrameDelta(rawDelta),
      size: state.size,
    })
  }, 1)
  return null
}

// Close-up full-body framing of Rosari, centred in the part of the stage the wardrobe UI leaves free.
// The view offset slides the projection centre into that free area; the near plane sits just in front
// of her so furniture between the camera and Rosari can never hide her.
export function getRosariWardrobeViewLayout(size, { position = { x: 0, z: 0.65 }, sheet = 'side' } = {}) {
  const { width, height } = getRosariOutlineViewport(size)
  const insets = getRosariWardrobeViewInsets(size, sheet)
  const visibleWidth = Math.max(1, width - insets.left - insets.right)
  const visibleHeight = Math.max(1, height - insets.top - insets.bottom)
  const fov = 38
  const tanY = Math.tan(THREE.MathUtils.degToRad(fov / 2))
  // Body is 1.32 tall and hats/hoods rise above it: fit 1.6 into ~88% of the free height, and
  // ~1.0 (arms, any yaw) into ~85% of the free width.
  const byHeight = (1.6 / 0.88) * height / (visibleHeight * 2 * tanY)
  const byWidth = (1.0 / 0.85) * width / (visibleWidth * 2 * tanY * (width / height))
  const distance = Math.max(1.6, Math.min(12, Math.max(byHeight, byWidth)))
  // The mirror looks at her straight on (eye level, like a reflection) along ROSARI_VANITY_MIRROR_DIRECTION, from the vanity's
  // side, so its near plane is a wall standing at her collider front: the vanity desk and its round mirror (and the side wall
  // behind them), which are always beyond her collider, are cut away instead of covering her (HEAD showed only the vanity).
  // The cut also takes the floor strip in front of her, so the eye rises just enough that the mirror
  // frame's inner bottom edge meets the floor at the cut: the frame border hides the cut floor edge and
  // she stands at the bottom of a full-length mirror, fully framed.
  const mirror = sheet === 'mirror'
  const nearHalfWorld = (visibleHeight / 2 + ROSARI_MIRROR_PAD_PX - ROSARI_MIRROR_FRAME_PX) * 2 * (distance - ROSARI_MIRROR_CUT_DEPTH) * tanY / height
  const target = new THREE.Vector3(position.x, mirror ? Math.max(0.72, ROSARI_FLOOR_Y + 0.006 + nearHalfWorld) : 0.72, position.z)
  const direction = mirror
    ? new THREE.Vector3(-ROSARI_VANITY_MIRROR_DIRECTION[0], 0, -ROSARI_VANITY_MIRROR_DIRECTION[1])
    : new THREE.Vector3(0, 0.2, 1).normalize()
  const centerX = insets.left + visibleWidth / 2
  const centerY = insets.top + visibleHeight / 2
  return {
    position: target.clone().addScaledVector(direction, distance).toArray(),
    target: target.toArray(),
    fov,
    near: Math.max(0.1, distance - (mirror ? ROSARI_MIRROR_CUT_DEPTH : 0.9)),
    viewOffset: { fullWidth: width, fullHeight: height, x: width / 2 - centerX, y: height / 2 - centerY, width, height },
  }
}

// Where the wardrobe stat card goes: in the free stage area, just right of Rosari's close-up body
// (half width ~0.48 world units: arms at any yaw, feet nearer the tilted camera) and left of the side list panel. Uses the same
// camera framing as getRosariWardrobeViewLayout, so it follows her on every screen size. null when the
// strip is too narrow to be readable (the wardrobe detail still lists the same stats).
export const ROSARI_STAT_SIDE_MIN_PX = 92
export function getRosariWardrobeStatPanelLayout(size, sheet = 'side') {
  if (!(size?.width > 0) || !(size?.height > 0)) return null
  const { width, height } = getRosariOutlineViewport(size)
  const insets = getRosariWardrobeViewInsets(size, sheet)
  const view = getRosariWardrobeViewLayout(size, { sheet })
  const distance = Math.hypot(...view.position.map((value, index) => value - view.target[index]))
  const pxPerUnit = height / (2 * Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * distance)
  const centerX = insets.left + (width - insets.left - insets.right) / 2
  const left = Math.round(centerX + 0.48 * pxPerUnit + 8)
  const right = width - insets.right - 6
  const panelWidth = Math.min(220, right - left)
  if (panelWidth < ROSARI_STAT_SIDE_MIN_PX) return null
  return {
    left,
    top: Math.round(insets.top + 6),
    width: Math.floor(panelWidth),
    maxHeight: Math.max(60, Math.floor(height - insets.top - insets.bottom - 12)),
    compact: panelWidth < 150,
  }
}

// Enter view mode on a live camera; the returned function puts back the exact previous camera.
export function enterRosariWardrobeView(camera, layout) {
  const snapshot = {
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
    fov: camera.fov,
    near: camera.near,
    view: camera.view ? { ...camera.view } : null,
  }
  camera.position.set(...layout.position)
  camera.fov = layout.fov
  camera.near = layout.near
  const offset = layout.viewOffset
  camera.setViewOffset(offset.fullWidth, offset.fullHeight, offset.x, offset.y, offset.width, offset.height)
  camera.lookAt(...layout.target)
  camera.updateProjectionMatrix()
  return () => {
    camera.position.copy(snapshot.position)
    camera.quaternion.copy(snapshot.quaternion)
    camera.fov = snapshot.fov
    camera.near = snapshot.near
    if (snapshot.view?.enabled) {
      const v = snapshot.view
      camera.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height)
    } else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
}

// Per-frame facing in view mode. The first open frame remembers Rosari's facing; while open her yaw
// eases toward the target; the first closed frame puts the remembered facing back exactly.
export function updateRosariViewFacing(root, state, { wardrobeOpen, targetYaw, delta }) {
  if (!root) return
  if (wardrobeOpen) {
    if (state.savedFacing === null) {
      state.savedFacing = root.rotation.y
      // Start from her current facing (the equivalent next to the target) so she turns to the camera.
      state.displayYaw = nearestRosariYaw(targetYaw, root.rotation.y)
    }
    state.displayYaw += (targetYaw - state.displayYaw) * (1 - Math.exp(-delta * 10))
    if (Math.abs(targetYaw - state.displayYaw) < 1e-4) state.displayYaw = targetYaw
    root.rotation.y = state.displayYaw
  } else if (state.savedFacing !== null) {
    root.rotation.y = state.savedFacing
    state.savedFacing = null
    state.displayYaw = 0
  }
}

function RoomScene({ keyboardKeysRef, mobileKeysRef, wardrobeOpen, mirrorOpen = false, wardrobeSheet = 'side', viewYawRef, overview, outfitId, seated = false, onStandUp, petCount = 0, records = null, scoreLabel, onNearWardrobeChange, onNearRadioChange, onNearbyPropChange, onWardrobeToggle }) {
  const viewOpen = wardrobeOpen || mirrorOpen
  const lastNearbyPropRef = useRef(null)
  const seatRef = useRef({ hipHeight: null, standRequested: false })
  const characterRef = useRef(null)
  const positionRef = useRef({ x: 0, z: 0.65 })
  const walkTimeRef = useRef(0)
  const limbRefs = useRef({})
  const lastNearWardrobeRef = useRef(false)
  const lastNearRadioRef = useRef(false)
  const blobRef = useRef(null)
  const setBlobRef = useCallback((mesh) => { blobRef.current = mesh; enableMirrorViewerLayer(mesh) }, [])
  const followRef = useRef(null)
  const followAimRef = useRef({ x: NaN, z: NaN })
  const followScratch = useRef({ x: 0, z: 0 })
  const canToggleWardrobeRef = useRef(false)
  const moveVectorRef = useRef({ x: 0, z: 0 })
  const viewFacingRef = useRef({ savedFacing: null, displayYaw: 0 })
  const { camera, size } = useThree()

  // ponytail: dev-only QA handle. rosari-room-visual-qa.js calls window.rosariThree.getState();
  // it needs the live store, not an onCreated RootState snapshot, or its later calls read stale state.
  const devQaStore = useStore()
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.rosariThree = devQaStore
    return () => { delete window.rosariThree }
  }, [devQaStore])

  useEffect(() => {
    const layout = getRosariCameraLayout(size, { overview, position: positionRef.current })
    camera.position.set(...layout.position)
    camera.fov = layout.fov
    camera.updateProjectionMatrix()
    camera.lookAt(...layout.target)
    followRef.current = layout.follow ?? null
    followAimRef.current = { x: layout.target[0], z: layout.target[2] }
  }, [camera, size.height, size.width, overview])

  // Wardrobe view mode camera. Declared after the room camera effect: on a resize while open, React
  // runs this cleanup (restore), then the room layout for the new size, then a fresh snapshot here.
  // The vanity mirror reuses this close-up (no list panel, so no side/bottom inset): Rosari turns to
  // face the camera as if seen in the mirror.
  const viewSheet = mirrorOpen ? 'mirror' : wardrobeSheet
  useEffect(() => {
    if (!viewOpen) return undefined
    const layout = getRosariWardrobeViewLayout(size, { position: positionRef.current, sheet: viewSheet })
    return enterRosariWardrobeView(camera, layout)
  }, [camera, size.height, size.width, viewOpen, viewSheet])
  useEffect(() => { seatRef.current.standRequested = false }, [seated])

  useFrame((_, rawDelta) => {
    const delta = capRosariFrameDelta(rawDelta)
    const keyboard = keyboardKeysRef.current
    const pad = mobileKeysRef.current
    const vector = viewOpen
      ? resolveRosariMoveVector(EMPTY_KEYS, null, moveVectorRef.current)
      : resolveRosariMoveVector(
        mergeKeysInto(MERGED_KEYS, keyboard, pad),
        joystickDir,
        moveVectorRef.current,
      )
    const wantsMove = vector.x !== 0 || vector.z !== 0
    // Any move input while sitting gets her up first (she stays put this frame).
    if (seated && wantsMove && !seatRef.current.standRequested) {
      seatRef.current.standRequested = true
      onStandUp?.()
    }
    const moving = wantsMove && !seated
    if (moving) {
      positionRef.current = moveRosariRoomPosition(positionRef.current, {
        x: vector.x * MOVE_SPEED * delta,
        z: vector.z * MOVE_SPEED * delta,
      })
      walkTimeRef.current += delta * 8
    }
    const root = characterRef.current
    const follow = followRef.current
    if (!overview && !viewOpen && follow) {
      // Translation-only follow keeps the orientation set on resize. The aim is clamped so the view
      // stays inside the room; the camera moves only when the aim does (an idle frame leaves it be).
      const aim = clampRosariFollowTarget(follow, positionRef.current, followScratch.current)
      const last = followAimRef.current
      if (Math.abs(aim.x - last.x) > 1e-6 || Math.abs(aim.z - last.z) > 1e-6) {
        camera.position.set(aim.x + follow.offset.x, ROSARI_FOLLOW_TARGET_Y + follow.offset.y, aim.z + follow.offset.z)
        last.x = aim.x
        last.z = aim.z
      }
    }
    const blob = blobRef.current
    if (blob) {
      blob.visible = !seated
      blob.position.x = positionRef.current.x
      blob.position.z = positionRef.current.z
    }
    if (root && seated) {
      seatRosari(root, limbRefs.current, seatRef.current)
    } else if (root) {
      root.position.set(positionRef.current.x, ROSARI_FLOOR_Y + (moving ? Math.sin(walkTimeRef.current * 2) * 0.015 : 0), positionRef.current.z)
      if (moving) root.rotation.y = Math.atan2(vector.x, vector.z)
      animateNamedLimbs(limbRefs.current, moving ? walkTimeRef.current : 0, moving)
    }
    updateRosariViewFacing(root, viewFacingRef.current, { wardrobeOpen: viewOpen, targetYaw: mirrorOpen ? ROSARI_VANITY_MIRROR_YAW : viewYawRef?.current ?? 0, delta })
    updateOutlineUniforms(root, size)
    const nearRadio = isNearRosariRadio(positionRef.current)
    if (nearRadio !== lastNearRadioRef.current) {
      lastNearRadioRef.current = nearRadio
      onNearRadioChange?.(nearRadio)
    }
    const nearbyProp = getRosariNearbyProp(positionRef.current)
    if (nearbyProp !== lastNearbyPropRef.current) {
      lastNearbyPropRef.current = nearbyProp
      onNearbyPropChange?.(nearbyProp)
    }
    const nearWardrobe = isRosariNearWardrobe(positionRef.current)
    canToggleWardrobeRef.current = canRosariWardrobeToggle({ wardrobeOpen, nearWardrobe })
    if (nearWardrobe !== lastNearWardrobeRef.current) {
      lastNearWardrobeRef.current = nearWardrobe
      onNearWardrobeChange(nearWardrobe)
    }
  })

  return (
    <>
      <color attach="background" args={[viewOpen ? '#ffe7ef' : '#f4e2ef']} />
      {/* Same key light direction and fill Rosari always had; the warm point light (floor banding) is
          gone. The room itself is unlit / vertex-coloured toon and not tone-mapped, so it keeps its colours. */}
      {/* Both lights also light the mirror viewer pass (its layer). */}
      <ambientLight ref={enableMirrorViewerLayer} intensity={1.2} />
      <directionalLight ref={enableMirrorViewerLayer} position={[-2.5, 5.5, 3.5]} intensity={2.15} />
      <RosariBedroom wardrobeOpen={wardrobeOpen} canToggleWardrobeRef={canToggleWardrobeRef} onWardrobeToggle={onWardrobeToggle} records={records} />
      <RoomWindowDecor bestScore={records?.bestScore ?? 0} label={scoreLabel} />
      <PetHearts trigger={petCount} />
      {mirrorOpen && <RosariMirrorSplitRenderer characterRef={characterRef} viewYawRef={viewYawRef} />}
      {/* Fake contact shadow under Rosari (no shadow map); also grounds her in the mirror viewer. */}
      <mesh ref={setBlobRef} position={[0, 0.021, 0.65]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 0.8, 1]} renderOrder={2}>
        <circleGeometry args={[0.3, 20]} />
        <meshBasicMaterial color="#4a2142" transparent opacity={0.26} depthWrite={false} toneMapped={false} />
      </mesh>
      <RosariModel refObject={characterRef} limbRefs={limbRefs} outfitId={outfitId} />
    </>
  )
}

export function RosariModel({ refObject, limbRefs, outfitId = DEFAULT_ROSARI_OUTFIT_ID }) {
  let gltf
  try { gltf = useGLTF(ROSARI_GLB_URL) }
  catch (error) {
    if (error && typeof error === 'object' && typeof error.then !== 'function') rosariLoadErrors.add(error)
    throw error
  }
  const { gl } = useThree()
  const [container] = useState(() => new THREE.Group())
  // Each committed setup owns a fresh clone, including R3F StrictMode replay.
  // The resource-free primitive boundary keeps R3F from dismantling the clone
  // before passive cleanup can release its materials/hulls on true unmount.
  useEffect(() => mountRosariModel(container, gltf.scene, limbRefs.current, gl, outfitId), [container, gltf.scene, limbRefs, gl, outfitId])
  return <group ref={refObject} position={[0, ROSARI_FLOOR_Y, 0.65]}><primitive object={container} /></group>
}

export function mountRosariModel(parent, source, limbs, gl, outfitId = DEFAULT_ROSARI_OUTFIT_ID) {
  const cloned = source.clone(true)
  // One toon material per (GLB material, garment slot), not per node (2026-12-20, AUDIT gap 34). The outfit recolours
  // by slot, and legwear is picked by node name, so the slot is part of the key; same colours as one-per-node.
  const toonBySource = new Map()
  const toonFor = (node, mat) => {
    const key = `${mat.uuid}|${getRosariGarmentSlot(node.name, mat.name) ?? ''}`
    let material = toonBySource.get(key)
    if (!material) { material = makeArchiveToonMaterial(mat); toonBySource.set(key, material) }
    return material
  }
  cloned.traverse((node) => {
    if (!node.isMesh) return
    if (node.material) node.material = Array.isArray(node.material)
      ? node.material.map((mat) => toonFor(node, mat))
      : toonFor(node, node.material)
    markSurfaceMaterial(node)
  })
  // Outfit recolors only this clone's fresh materials; accessories are room-owned meshes
  // that go through the same stencil/outline/dispose path as the GLB surfaces.
  for (const accessory of applyRosariOutfit(cloned, outfitId, makeOutfitAccessoryMaterial)) {
    markSurfaceMaterial(accessory)
  }
  applyPixelOutlines(cloned, () => gl.getSize(new THREE.Vector2()))
  // Surfaces, accessories and hulls all join the mirror viewer layer (layers are per object, not inherited).
  cloned.traverse(enableMirrorViewerLayer)
  collectLimbRefs(cloned, limbs)
  const bounds = measureRosariBodyBounds(cloned)
  const size = bounds.getSize(new THREE.Vector3())
  const center = bounds.getCenter(new THREE.Vector3())
  const characterScale = size.y > 0 ? 1.32 / size.y : 0.86
  cloned.position.set(-center.x, -bounds.min.y, -center.z)
  parent.scale.setScalar(characterScale)
  parent.add(cloned)
  return () => {
    parent.remove(cloned)
    for (const key of Object.keys(limbs)) delete limbs[key]
    // Only this setup's materials/hulls; cached GLTF geometry/maps stay loader-owned.
    disposeRosariModel(cloned)
  }
}

// The approved room scale is fitted to the character's body. Outfit details (a hood or a
// mortarboard rises above the bob) and their outline hulls are left out, so changing clothes
// never resizes the character. Same per-mesh geometry boxes Box3.setFromObject would use.
function measureRosariBodyBounds(root) {
  const bounds = new THREE.Box3()
  const box = new THREE.Box3()
  root.updateWorldMatrix(true, true)
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return
    if (node.userData?.ownedGeometry || node.parent?.userData?.ownedGeometry) return
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
    bounds.union(box.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld))
  })
  return bounds
}

// Only call on the room clone: all its surface materials were replaced above.
// Geometry and maps on surfaces still belong to useGLTF's shared cache.
export function disposeRosariModel(root) {
  const materials = new Set()
  const outlineGeometries = new Set()
  root.traverse((node) => {
    if (!node.isMesh) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material) materials.add(material)
    }
    if ((node.userData?.isOutline || node.userData?.ownedGeometry) && node.geometry) outlineGeometries.add(node.geometry)
  })
  for (const geometry of outlineGeometries) geometry.dispose()
  for (const material of materials) material.dispose()
}

// The room is built once from rosariBedroomMesh.js: 4 merged meshes (toon, unlit, contact shadows,
// outline hulls). Room surfaces never write the stencil: Rosari's surfaces own stencil 3, and her hull
// must still draw over furniture behind her. Room hulls likewise skip the stencil test so a prop in
// front of Rosari keeps its outline across her.
// The trophies and boss miniatures are part of the merged room, so a records change (rare: the account's
// progress arriving) rebuilds it once; nothing is rebuilt per frame.
function RosariBedroom({ wardrobeOpen, canToggleWardrobeRef, onWardrobeToggle, records = null }) {
  const { size } = useThree()
  const sizeRef = useRef(size)
  sizeRef.current = size
  const recordsKey = records ? roomRecordsKey(records) : ''
  const recordsRef = useRef(records)
  recordsRef.current = records
  const room = useMemo(() => createRosariBedroom(() => sizeRef.current, recordsRef.current), [recordsKey])
  useEffect(() => room.dispose, [room])
  useFrame(() => {
    const uniforms = room.hullMaterial.userData.outlineUniforms
    if (!uniforms) return
    const viewport = getRosariOutlineViewport(sizeRef.current)
    uniforms.outlineViewport.value.set(viewport.width, viewport.height)
  })
  const wardrobe = ROSARI_ROOM_FURNITURE.wardrobe
  return (
    <group>
      <primitive object={room.group} />
      {/* Invisible click target for the merged wardrobe (raycast only, never drawn). */}
      <mesh
        position={[wardrobe.x, 0.96, wardrobe.z]}
        onClick={(event) => {
          event.stopPropagation()
          if (canRosariWardrobeToggle({ wardrobeOpen, nearWardrobe: canToggleWardrobeRef.current })) {
            // 3D 옷장 탭은 버튼이 아니라 캔버스 레이캐스트라 루트 UI 리스너가 못 본다 — 옷장 버튼과 같은 소리를 직접 낸다.
            emitUiSfx(wardrobeOpen ? 'close' : 'open')
            onWardrobeToggle?.()
          }
        }}
      >
        <boxGeometry args={[1.48, 1.92, 0.78]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  )
}

export function createRosariBedroom(getSize = () => null, records = null) {
  return buildRosariBedroom({
    gradientMap: ARCHIVE_TOON_GRADIENT(),
    hullMaterial: makeRoomOutlineMaterial(getSize),
    weldOutlineNormals: computeWeldedOutlineNormals,
    records,
    floorTexture: ROOM_WOOD_TEXTURE(),
  })
}

// One shared procedural plank texture (256 KB) for every room mount.
const ROOM_WOOD_TEXTURE = (() => {
  let texture
  return () => {
    if (!texture) texture = createRosariWoodFloorTexture()
    return texture
  }
})()

// Window view (real local time of day + snow / Santa season), the window's light on the bed and the
// best-score card: one atlas mesh, repainted only when the phase/season/score changes. Snow and the
// sleigh are a small overlay that exists only in season.
const WINDOW_SCENE_CHECK_SEC = 30
function RoomWindowDecor({ bestScore = 0, label = 'BEST' }) {
  const [decor] = useState(() => createRosariRoomDecor())
  const [overlay] = useState(() => createRosariWindowOverlay())
  const sceneRef = useRef(null)
  const checkRef = useRef(-Infinity)
  useEffect(() => () => { decor.dispose(); overlay.dispose() }, [decor, overlay])
  useEffect(() => {
    const scene = windowSceneFor(new Date())
    sceneRef.current = scene
    decor.update(scene, { bestScore, label })
    overlay.setScene(scene)
  }, [decor, overlay, bestScore, label])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (t - checkRef.current >= WINDOW_SCENE_CHECK_SEC) {
      checkRef.current = t
      const scene = windowSceneFor(new Date())
      sceneRef.current = scene
      decor.update(scene, { bestScore, label })
      overlay.setScene(scene)
    }
    overlay.tick(t)
  })
  return (
    <>
      <primitive object={decor.mesh} />
      <primitive object={overlay.mesh} />
    </>
  )
}

// Petting the dolls: a few hearts float up from them. One instanced draw call, hidden when idle.
const PET_HEART_COUNT = 7
const PET_HEART_SEC = 1.6
function PetHearts({ trigger = 0 }) {
  const [hearts] = useState(() => {
    const shape = new THREE.Shape()
    const s = 0.075
    shape.moveTo(0, -s)
    shape.bezierCurveTo(-s * 1.6, s * 0.1, -s * 0.7, s * 1.3, 0, s * 0.55)
    shape.bezierCurveTo(s * 0.7, s * 1.3, s * 1.6, s * 0.1, 0, -s)
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.015, bevelEnabled: false, curveSegments: 5 })
    const material = new THREE.MeshBasicMaterial({ color: '#ff5fa2', toneMapped: false })
    const mesh = new THREE.InstancedMesh(geometry, material, PET_HEART_COUNT)
    mesh.name = 'rosari_pet_hearts'
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.renderOrder = 4
    return mesh
  })
  const startRef = useRef(null)
  const scratch = useRef(new THREE.Object3D())
  useEffect(() => () => { hearts.geometry.dispose(); hearts.material.dispose() }, [hearts])
  useEffect(() => { if (trigger > 0) startRef.current = -1 }, [trigger])
  useFrame(({ clock }) => {
    if (startRef.current === null) return
    if (startRef.current < 0) startRef.current = clock.elapsedTime
    const age = clock.elapsedTime - startRef.current
    if (age > PET_HEART_SEC) {
      hearts.visible = false
      startRef.current = null
      return
    }
    hearts.visible = true
    const plush = ROSARI_ROOM_FURNITURE.plush
    const dummy = scratch.current
    for (let i = 0; i < PET_HEART_COUNT; i += 1) {
      const delay = i * 0.08
      const p = Math.min(1, Math.max(0, (age - delay) / (PET_HEART_SEC - delay)))
      const spread = (i / (PET_HEART_COUNT - 1) - 0.5) * 0.9
      dummy.position.set(plush.x - 0.27 + spread + Math.sin(p * 9 + i) * 0.04, 0.55 + p * 0.75, plush.z + 0.12)
      dummy.rotation.set(0, 0, Math.sin(p * 6 + i) * 0.3)
      const scale = p <= 0 ? 0.0001 : Math.sin(Math.min(1, p * 1.4) * Math.PI) * (0.8 + (i % 3) * 0.2)
      dummy.scale.setScalar(Math.max(0.0001, scale))
      dummy.updateMatrix()
      hearts.setMatrixAt(i, dummy.matrix)
    }
    hearts.instanceMatrix.needsUpdate = true
  })
  return <primitive object={hearts} />
}

// Sitting on the bed edge: hips on the quilt, thighs forward, shins hanging, hands on the lap.
const SEAT_SCRATCH = new THREE.Vector3()
export function seatRosari(root, limbs, seat) {
  if (seat.hipHeight === null && limbs.leftHip) {
    // Measured once from the standing pose; a hip's own rotation never moves its pivot.
    limbs.leftHip.getWorldPosition(SEAT_SCRATCH)
    seat.hipHeight = Math.max(0.2, SEAT_SCRATCH.y - root.position.y)
  }
  const hipHeight = seat.hipHeight ?? 0.62
  root.position.set(ROSARI_BED_SEAT.x, ROSARI_BED_SEAT.seatTop - hipHeight + ROSARI_SIT_HIP_LIFT, ROSARI_BED_SEAT.z)
  root.rotation.y = ROSARI_BED_SEAT.yaw
  applyRosariSitPose(limbs)
}

export const ROSARI_SIT_HIP_LIFT = 0.06
export function applyRosariSitPose(limbs) {
  setLimbRotationX(limbs.leftHip, -1.45)
  setLimbRotationX(limbs.rightHip, -1.45)
  setLimbRotationX(limbs.leftKnee, 1.4)
  setLimbRotationX(limbs.rightKnee, 1.4)
  setLimbRotationX(limbs.leftAnkle, 0)
  setLimbRotationX(limbs.rightAnkle, 0)
  setLimbRotationX(limbs.leftShoulder, -0.45)
  setLimbRotationX(limbs.rightShoulder, -0.45)
  setLimbRotationX(limbs.leftElbow, -0.35)
  setLimbRotationX(limbs.rightElbow, -0.35)
  setLimbRotationZ(limbs.leftWrist, 0)
  setLimbRotationZ(limbs.rightWrist, 0)
}

export function makeRoomOutlineMaterial(getSize) {
  const material = makeOutlineMaterial(getSize, ROSARI_ROOM_OUTLINE_WIDTH_PX)
  material.name = 'rosari_bedroom_outline'
  material.stencilWrite = false
  return material
}

function keyToDirection(key) {
  if (key === 'ArrowUp' || key === 'w' || key === 'W') return 'up'
  if (key === 'ArrowDown' || key === 's' || key === 'S') return 'down'
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') return 'left'
  if (key === 'ArrowRight' || key === 'd' || key === 'D') return 'right'
  return null
}

// Module-level scratch: useFrame merges keys without allocating each frame.
const MERGED_KEYS = { up: false, down: false, left: false, right: false }
function mergeKeysInto(out, a, b) {
  out.up = a.up || b.up
  out.down = a.down || b.down
  out.left = a.left || b.left
  out.right = a.right || b.right
  return out
}

const ARCHIVE_TOON_GRADIENT = (() => {
  let texture
  return () => {
    if (texture) return texture
    const data = new Uint8Array([
      45, 45, 45, 255,
      105, 105, 105, 255,
      170, 170, 170, 255,
      225, 225, 225, 255,
      255, 255, 255, 255,
    ])
    texture = new THREE.DataTexture(data, 5, 1, THREE.RGBAFormat)
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.needsUpdate = true
    return texture
  }
})()

export function collectLimbRefs(root, refs) {
  for (const key of Object.keys(refs)) delete refs[key]
  root.traverse((node) => {
    const name = node.name || ''
    if (name === 'left_shoulder_pivot') refs.leftShoulder = node
    if (name === 'right_shoulder_pivot') refs.rightShoulder = node
    if (name === 'left_elbow_pivot') refs.leftElbow = node
    if (name === 'right_elbow_pivot') refs.rightElbow = node
    if (name === 'left_wrist_pivot') refs.leftWrist = node
    if (name === 'right_wrist_pivot') refs.rightWrist = node
    if (name === 'left_hip_pivot') refs.leftHip = node
    if (name === 'right_hip_pivot') refs.rightHip = node
    if (name === 'left_knee_pivot') refs.leftKnee = node
    if (name === 'right_knee_pivot') refs.rightKnee = node
    if (name === 'left_ankle_pivot') refs.leftAnkle = node
    if (name === 'right_ankle_pivot') refs.rightAnkle = node
  })
  // The GLB bakes small rest rotations into several pivots (shoulders, elbows, hips,
  // knees).  The room animation is an offset on top of that rest pose.
  for (const node of Object.values(refs)) {
    node.userData.roomBaseRotX = node.rotation.x
    node.userData.roomBaseRotZ = node.rotation.z
  }
}

function setLimbRotationX(node, offset) {
  if (node) node.rotation.x = (node.userData.roomBaseRotX ?? 0) + offset
}

function setLimbRotationZ(node, offset) {
  if (node) node.rotation.z = (node.userData.roomBaseRotZ ?? 0) + offset
}

export function animateNamedLimbs(refs, t, moving) {
  const armSwing = moving ? Math.sin(t) * 0.34 : 0
  const legSwing = moving ? Math.sin(t + Math.PI) * 0.3 : 0
  const elbowBend = moving ? 0.08 + Math.max(0, Math.sin(t + Math.PI)) * 0.16 : 0
  const kneeBend = moving ? Math.max(0, Math.sin(t)) * 0.18 : 0
  const settle = moving ? Math.sin(t * 2) * 0.03 : 0

  setLimbRotationX(refs.leftShoulder, armSwing)
  setLimbRotationX(refs.rightShoulder, -armSwing)
  setLimbRotationX(refs.leftHip, legSwing)
  setLimbRotationX(refs.rightHip, -legSwing)
  setLimbRotationX(refs.leftElbow, -elbowBend)
  setLimbRotationX(refs.rightElbow, -elbowBend)
  setLimbRotationX(refs.leftKnee, kneeBend)
  setLimbRotationX(refs.rightKnee, moving ? Math.max(0, Math.sin(t + Math.PI)) * 0.18 : 0)
  setLimbRotationZ(refs.leftWrist, settle)
  setLimbRotationZ(refs.rightWrist, -settle)
  setLimbRotationX(refs.leftAnkle, -kneeBend * 0.35)
  setLimbRotationX(refs.rightAnkle, (moving ? -Math.max(0, Math.sin(t + Math.PI)) * 0.18 : 0) * 0.35)
}

function makeArchiveToonMaterial(source) {
  const material = new THREE.MeshToonMaterial({
    name: source.name,
    color: source.color ? source.color.clone() : new THREE.Color(0xffffff),
    map: source.map || null,
    gradientMap: ARCHIVE_TOON_GRADIENT(),
    transparent: source.transparent,
    opacity: source.opacity,
    alphaTest: source.alphaTest,
    side: source.side ?? THREE.FrontSide,
  })
  if (source.name === 'faceSkin_under_jaw_clean_solid') {
    material.map = null
    material.color.setRGB(0.9310609698295593, 0.6928935647010803, 0.5660545825958252)
  }
  material.depthTest = source.depthTest
  material.depthWrite = source.depthWrite
  material.toneMapped = source.toneMapped
  material.userData.originalMaterialType = source.type
  return material
}

function makeOutfitAccessoryMaterial(color) {
  return new THREE.MeshToonMaterial({ name: 'outfit_accessory', color, gradientMap: ARCHIVE_TOON_GRADIENT() })
}

function markSurfaceMaterial(mesh) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  for (const material of materials) {
    if (!material) continue
    material.depthTest = true
    material.depthWrite = true
    material.stencilWrite = true
    material.stencilRef = OUTLINE_STENCIL_REF
    material.stencilFunc = THREE.AlwaysStencilFunc
    material.stencilFail = THREE.KeepStencilOp
    material.stencilZFail = THREE.KeepStencilOp
    material.stencilZPass = THREE.ReplaceStencilOp
    material.needsUpdate = true
  }
}

function applyPixelOutlines(root, getSize) {
  const surfaces = []
  root.traverse((node) => {
    if (node.isMesh && !node.userData?.isOutline && !node.name.startsWith('Decal_')) surfaces.push(node)
  })
  // Every hull has the same colour, width and stencil, so they share one material (AUDIT gap 34).
  const hullMaterial = surfaces.length ? makeOutlineMaterial(getSize) : null
  for (const surface of surfaces) {
    const geometry = computeWeldedOutlineNormals(surface.geometry.clone())
    const hull = new THREE.Mesh(geometry, hullMaterial)
    hull.name = `__outline_${surface.name}`
    hull.renderOrder = 91
    hull.frustumCulled = false
    hull.userData.isOutline = true
    surface.renderOrder = 90
    surface.add(hull)
  }
}

function computeWeldedOutlineNormals(geometry) {
  const position = geometry.attributes.position
  let normal = geometry.attributes.normal
  if (!normal) {
    geometry.computeVertexNormals()
    normal = geometry.attributes.normal
  }
  const sums = new Map()
  const keyFor = (i) => `${Math.round(position.getX(i) / 1e-5)},${Math.round(position.getY(i) / 1e-5)},${Math.round(position.getZ(i) / 1e-5)}`
  for (let i = 0; i < position.count; i += 1) {
    const key = keyFor(i)
    const entry = sums.get(key) || [0, 0, 0, 0]
    entry[0] += normal.getX(i)
    entry[1] += normal.getY(i)
    entry[2] += normal.getZ(i)
    entry[3] += 1
    sums.set(key, entry)
  }
  const outlineNormals = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i += 1) {
    const entry = sums.get(keyFor(i))
    let x = entry[0]
    let y = entry[1]
    let z = entry[2]
    let length = Math.hypot(x, y, z)
    if (length < 1e-8) {
      x = normal.getX(i)
      y = normal.getY(i)
      z = normal.getZ(i)
      length = Math.hypot(x, y, z) || 1
    }
    outlineNormals[i * 3] = x / length
    outlineNormals[i * 3 + 1] = y / length
    outlineNormals[i * 3 + 2] = z / length
  }
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(outlineNormals, 3))
  return geometry
}

export function updateOutlineUniforms(root, size) {
  if (!root) return
  root.traverse((node) => {
    if (!node.userData?.isOutline) return
    const uniforms = node.material?.userData?.outlineUniforms
    if (!uniforms) return
    uniforms.outlineWidthPx.value = node.material.userData.outlineWidthPx ?? OUTLINE_WIDTH_PX
    const viewport = getRosariOutlineViewport(size)
    uniforms.outlineViewport.value.set(viewport.width, viewport.height)
  })
}

export const ROSARI_OUTLINE_WIDTH_CSS_PX = OUTLINE_WIDTH_PX

export function getRosariOutlineViewport(size) {
  return {
    width: Number.isFinite(size?.width) && size.width > 0 ? size.width : 1,
    height: Number.isFinite(size?.height) && size.height > 0 ? size.height : 1,
  }
}

export function calculateRosariOutlineClipOffset({ direction, outlineWidthPx, viewport, clipW }) {
  const length = Math.hypot(direction.x, direction.y) || 1
  return {
    x: direction.x / length * (2 * outlineWidthPx / viewport.width) * clipW,
    y: direction.y / length * (2 * outlineWidthPx / viewport.height) * clipW,
  }
}

export function makeOutlineMaterial(getSize = () => null, widthPx = OUTLINE_WIDTH_PX) {
  const material = new THREE.MeshBasicMaterial({
    color: OUTLINE_COLOR,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.96,
    depthTest: true,
    depthWrite: false,
  })
  material.stencilWrite = true
  material.stencilRef = OUTLINE_STENCIL_REF
  material.stencilFunc = THREE.NotEqualStencilFunc
  material.stencilFail = THREE.KeepStencilOp
  material.stencilZFail = THREE.KeepStencilOp
  material.stencilZPass = THREE.KeepStencilOp
  material.userData.outlineWidthPx = widthPx
  material.onBeforeCompile = (shader) => {
    const rawSize = getSize()
    const viewport = getRosariOutlineViewport(rawSize?.isVector2 ? { width: rawSize.x, height: rawSize.y } : rawSize)
    shader.uniforms.outlineWidthPx = { value: widthPx }
    shader.uniforms.outlineViewport = { value: new THREE.Vector2(viewport.width, viewport.height) }
    material.userData.outlineUniforms = shader.uniforms
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 outlineNormal;\nuniform float outlineWidthPx;\nuniform vec2 outlineViewport;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 outlineClipBase = gl_Position;
        vec3 outlineViewNormal = normalize( normalMatrix * outlineNormal );
        vec4 outlineClipNormal = projectionMatrix * vec4( mvPosition.xyz + outlineViewNormal, 1.0 );
        vec2 outlineBaseNdc = outlineClipBase.xy / max( abs(outlineClipBase.w), 1e-6 );
        vec2 outlineNormalNdc = outlineClipNormal.xy / max( abs(outlineClipNormal.w), 1e-6 );
        vec2 outlineDirPx = ( outlineNormalNdc - outlineBaseNdc ) * outlineViewport;
        float outlineLen = length( outlineDirPx );
        if( outlineLen < 1e-5 ) outlineDirPx = outlineViewNormal.xy * outlineViewport;
        outlineLen = length( outlineDirPx );
        if( outlineLen > 1e-5 ) {
          vec2 outlineDir = outlineDirPx / outlineLen;
          gl_Position.xy += outlineDir * ( 2.0 * outlineWidthPx / outlineViewport ) * gl_Position.w;
        }`)
  }
  material.customProgramCacheKey = () => 'rosari-room-screen-space-pixel-outline-2px-css-dpr'
  return material
}

useGLTF.preload(ROSARI_GLB_URL)

const panel = {
  border: '3px solid #8a4a73',
  borderRadius: 18,
  background: 'rgba(255,247,230,0.9)',
  boxShadow: '0 10px 0 rgba(85,45,75,0.22), 0 18px 32px rgba(70,35,72,0.25)',
}

const styles = {
  root: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    display: 'grid',
    gridTemplateRows: 'auto minmax(0, 1fr) auto',
    gap: 6,
    padding: 'max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px)) max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px))',
    boxSizing: 'border-box',
    background: 'linear-gradient(180deg, #ffe8f2 0%, #fff5de 54%, #eadfff 100%)',
    color: '#5f2d58',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    touchAction: 'pan-y',
    userSelect: 'none',
  },
  header: {
    gridColumn: '1 / -1',
    zIndex: 3,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  backButton: {
    minHeight: 44,
    minWidth: 76,
    padding: '8px 12px',
    border: '3px solid #7c416e',
    borderRadius: 999,
    background: '#fff3cd',
    color: '#5f2d58',
    fontWeight: 900,
    cursor: 'pointer',
    touchAction: 'manipulation',
    userSelect: 'none',
  },
  titleBlock: { ...panel, flex: 1, minWidth: 0, padding: 6, boxSizing: 'border-box' },
  title: { margin: 0, fontSize: 20, lineHeight: 1.15, fontWeight: 1000, overflowWrap: 'anywhere' },
  subtitle: { margin: '4px 0 0', fontSize: 14, lineHeight: 1.3, fontWeight: 800, overflowWrap: 'anywhere' },
  stage: { ...panel, position: 'relative', minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: 18 },
  canvas: { position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none' },
  cameraButton: { position: 'absolute', bottom: 6, left: 6, zIndex: 2, minHeight: 44, maxWidth: 'calc(100% - 12px)', padding: '6px 10px', border: '2px solid #7c416e', borderRadius: 12, background: '#fff3cd', color: '#5f2d58', fontWeight: 800, cursor: 'pointer', touchAction: 'manipulation' },
  bottomHud: {
    zIndex: 3,
    display: 'grid',
    gridTemplateColumns: '150px minmax(0, 1fr)',
    alignItems: 'end',
    gap: 6,
    minWidth: 0,
  },
  // 3x3 cross: 3 x 44px + 2 x 2px gap + 2 x 4px padding + 2 x 3px border = 150px wide (bottomHud column).
  controlPanel: { ...panel, width: 'fit-content', display: 'grid', gridTemplateColumns: 'repeat(3, 44px)', gridTemplateRows: 'repeat(3, 44px)', gridTemplateAreas: '". up ." "left . right" ". down ."', justifyItems: 'center', gap: 2, padding: 4, touchAction: 'none', userSelect: 'none', boxSizing: 'border-box' },
  padButton: { width: 44, minWidth: 44, height: 44, minHeight: 44, border: '2px solid #894d82', borderRadius: 12, background: '#ffd4e4', color: '#67315c', fontWeight: 1000, cursor: 'pointer', touchAction: 'none', userSelect: 'none' },
  actionPanel: { ...panel, justifySelf: 'stretch', padding: 4, minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere' },
  hint: { margin: '0 0 4px', fontSize: 14, fontWeight: 900, lineHeight: 1.3 },
  radioButtonSlot: { marginTop: 4 },
  radioButtonSlotRow: { minWidth: 0 },
  actionPanelRow: { ...panel, justifySelf: 'stretch', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 4, padding: 4, minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere' },
  hidden: { display: 'none' },
  actionRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 4, marginTop: 4 },
  actionButton: { width: '100%', minHeight: 44, marginTop: 4, border: '3px solid #7c416e', borderRadius: 14, background: '#ffe39a', color: '#4e2449', fontWeight: 1000, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none', overflowWrap: 'anywhere' },
  mirrorCaption: { ...panel, position: 'absolute', zIndex: 3, left: 6, right: 6, bottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '4px 4px 4px 10px', fontWeight: 900, fontSize: 14, lineHeight: 1.3, boxSizing: 'border-box', overflowWrap: 'anywhere' },
  smallClose: { minWidth: 44, minHeight: 44, flexShrink: 0, border: '3px solid #7c416e', borderRadius: 999, background: '#fff3cd', color: '#4e2449', fontSize: 22, fontWeight: 1000, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none' },
  ribbonPanel: { ...panel, position: 'absolute', zIndex: 4, top: 4, left: 4, width: 'min(280px, calc(100% - 8px))', maxHeight: 'calc(100% - 8px)', overflowY: 'auto', boxSizing: 'border-box', padding: 6, touchAction: 'pan-y' },
  ribbonHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 },
  ribbonTitle: { margin: 0, fontSize: 18, lineHeight: 1.1, fontWeight: 1000 },
  ribbonRow: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  ribbonSwatch: { width: 44, height: 44, minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', border: '3px solid #7c416e', borderRadius: 12, cursor: 'pointer', touchAction: 'manipulation', padding: 0 },
  ribbonSwatchPicked: { outline: '3px solid #ffcf4a', outlineOffset: 1, transform: 'scale(1.08)' },
  ribbonNote: { margin: '6px 0 0', fontSize: 14, fontWeight: 800, lineHeight: 1.3 },
  wardrobeButton: { width: '100%', minHeight: 44, border: '3px solid #7c416e', borderRadius: 14, background: '#ffacd0', color: '#4e2449', fontWeight: 1000, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none' },
  wardrobeButtonDisabled: { width: '100%', minHeight: 44, border: '3px solid #b991ab', borderRadius: 14, background: '#eadfe7', color: '#8b7286', fontWeight: 900, cursor: 'not-allowed', touchAction: 'manipulation', userSelect: 'none' },
  wardrobePanel: { ...panel, position: 'absolute', zIndex: 4, top: 4, right: 4, width: 'min(292px, calc(100% - 8px))', maxHeight: 'calc(100% - 8px)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 6, touchAction: 'pan-y' },
  // Portrait: the list is a bottom sheet capped at ROSARI_WARDROBE_SHEET_RATIO of the stage so Rosari stays visible above it.
  // Once the stage is measured the room overrides maxHeight with getRosariWardrobeSheetHeight (52-58%, px).
  // (stage border 3px top + bottom: the canvas, which the camera insets use, is 6px shorter than the stage box.)
  wardrobeSheet: { ...panel, position: 'absolute', zIndex: 4, left: 4, right: 4, bottom: 4, maxHeight: `${ROSARI_WARDROBE_SHEET_RATIO * 100}%`, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 6, touchAction: 'pan-y' },
  rotateSurface: { position: 'absolute', inset: 0, zIndex: 1, cursor: 'grab', touchAction: 'none', userSelect: 'none' },
  mirrorFrame: { position: 'absolute', zIndex: 1, boxSizing: 'border-box', border: '5px solid #e5b866', borderRadius: 10, boxShadow: 'inset 0 0 0 2px #8a4a73, 0 0 0 2px #8a4a73', pointerEvents: 'none' },
  mirrorViewer: { position: 'absolute', zIndex: 1, boxSizing: 'border-box', border: '3px solid #b48ad0', borderRadius: 10, cursor: 'grab', touchAction: 'none', userSelect: 'none' },
  mirrorAngleBar: { position: 'absolute', zIndex: 3, left: 8, right: 8 },
  angleBarTop: { position: 'absolute', zIndex: 3, top: 6, left: 6, right: 6 },
  angleBarSide: { position: 'absolute', zIndex: 3, top: 6, left: 6, right: 'calc(min(292px, 100% - 8px) + 12px)' },
  wardrobeBody: { minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', overscrollBehavior: 'contain', overflowWrap: 'anywhere' },
  wardrobeHeader: { display: 'flex', flexWrap: 'wrap', flexShrink: 0, alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 },
  wardrobeTitle: { flex: '1 0 auto', margin: 0, fontSize: 24, lineHeight: 1, fontWeight: 1000 },
  // Title and the two buttons share a row; a longer translation drops the buttons to a second row, right-aligned.
  wardrobeHeaderActions: { display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  wardrobeBalanceRow: { flexBasis: '100%', display: 'flex', justifyContent: 'flex-end' },
  wardrobeCloseButton: { minWidth: 44, minHeight: 44, flexShrink: 0, border: '3px solid #7c416e', borderRadius: 999, background: '#fff3cd', color: '#4e2449', fontSize: 24, fontWeight: 1000, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none' },
}
