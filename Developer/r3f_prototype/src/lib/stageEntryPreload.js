import { useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import stage1TileUrl from '../assets/background_floor/tile_stage01_honey.webp'
import stage2TileUrl from '../assets/background_floor/tile_stage02_corridor_cream.webp'
import stage2EndWallUrl from '../assets/background_floor/stage02_corridor_end_wall.webp'
import stage4TileUrl from '../assets/background_floor/tile_stage04_white_ceramic_mint.webp'
import indoorFloorAtlasUrl from '../assets/background_floor/indoor_floor_atlas.webp'
import spawnSmokeUrl from '../assets/effects/spawn_smoke_puff.webp'

// Network/cache warm-up only.  GPU upload still happens in the one real game
// Canvas, which prevents the useless second-WebGL-context prewarm pattern.
// Boss faces are procedural shaders (BossProceduralFace.jsx) — no face image to warm up.
export const STAGE_ENTRY_TEXTURE_URLS = Object.freeze({
  stage1: Object.freeze([stage1TileUrl, indoorFloorAtlasUrl, spawnSmokeUrl]),
  stage2: Object.freeze([stage2TileUrl, stage2EndWallUrl, indoorFloorAtlasUrl, spawnSmokeUrl]),
  stage3: Object.freeze([indoorFloorAtlasUrl, spawnSmokeUrl]),
  stage4: Object.freeze([stage4TileUrl, indoorFloorAtlasUrl, spawnSmokeUrl]),
  stage5: Object.freeze([indoorFloorAtlasUrl, spawnSmokeUrl]),
})

export function getStageEntryTextureUrls(stageId) {
  return STAGE_ENTRY_TEXTURE_URLS[stageId] ?? STAGE_ENTRY_TEXTURE_URLS.stage1
}

export function preloadStageEntryAssets(stageId) {
  if (typeof document === 'undefined' || import.meta.env?.MODE === 'test') return
  const urls = getStageEntryTextureUrls(stageId)
  for (let index = 0; index < urls.length; index += 1) {
    try {
      useLoader.preload(THREE.TextureLoader, urls[index])
    } catch {
      // A failed opportunistic warm-up must not block stage entry; the same
      // loader cache retries from the real Canvas mount.
    }
  }
}
