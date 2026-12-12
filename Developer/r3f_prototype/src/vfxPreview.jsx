// Dev-only preview for Terry's 2026-11-15 VFX picks (open /__vfx_preview.html?scene=hits on the Vite dev server).
// The scenes live in components/VfxPreviewScenes.jsx (shared with the test page viewer); this file only mounts one.
// Not imported by the app and not part of the production build (index.html is the only build input).
//   scene = hits | big | heal | levelup | guard | portal | trails      t = frozen progress 0..1 (hits/big/heal/levelup)
import React from 'react'
import { createRoot } from 'react-dom/client'
import { useGameStore } from './store/useGameStore.js'
import { playerPos } from './lib/refs.js'
import VfxPreviewScenes, { VFX_PREVIEW_DEFAULT_DIST, clampVfxFreeze } from './components/VfxPreviewScenes.jsx'

useGameStore.setState({ phase: 'playing' })
const Q = new URLSearchParams(location.search)
const SCENE = Q.get('scene') || 'hits'
const FREEZE = Q.has('t') ? clampVfxFreeze(parseFloat(Q.get('t'))) : 0.4
const DIST = Q.has('dist') ? parseFloat(Q.get('dist')) : VFX_PREVIEW_DEFAULT_DIST

playerPos.set(0, 0, 0)
createRoot(document.getElementById('root')).render(
  <VfxPreviewScenes scene={SCENE} t={FREEZE} dist={DIST} gl={{ preserveDrawingBuffer: true }} />,
)
