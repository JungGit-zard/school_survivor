import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const componentsDir = path.dirname(fileURLToPath(import.meta.url))
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const runtimeImage2Glb = 'player-image2-2026-08-29.glb'

describe('Player graphics rollback with comparison-only Image2 GLB', () => {
  it('moves gameplay and Studio PlayerVisual to the authorized v9 model without the Image2 variant', () => {
    const player = read('./Player.jsx')

    expect(player).toContain("import PlayerV9Model from './PlayerV9Model.jsx'")
    expect(player).toContain('<PlayerV9Model movingRef={movingRef} hitFlashToken={hitFlashToken} previewArmAction={previewArmAction} gameplay={gameplay} outfit={outfit} shadow={floorShadow} />')
    expect(player).not.toContain('modelVariant="image2"')
  })

  it('removes Image2 GLB runtime wiring from the shared PlayerMesh component', () => {
    const playerMesh = read('./PlayerMesh.jsx')

    expect(playerMesh).not.toContain('useGLTF')
    expect(playerMesh).not.toContain(runtimeImage2Glb)
    expect(playerMesh).not.toContain('PLAYER_IMAGE2_GLB_PARTS')
    expect(playerMesh).not.toContain('PlayerImage2Mesh')
    expect(playerMesh).not.toContain('modelVariant')
    expect(playerMesh).toContain("export default function PlayerMesh({ groupRef, movingRef, hitFlashToken = 0, previewArmAction = null, outfit = 'default', idleRig = null, shadow = true })")
    expect(playerMesh).toContain('<StudioTunedGroup itemId="player">')
    expect(playerMesh).toContain('getCachedChamferedBoxGeo(...size, PLAYER_CHARACTER_CHAMFER_STEPS)')
  })

  // 2026-12-08 Terry "로자리는 표준으로 가고": the title draws the 표준 model (PlayerV9Model); the old PlayerMesh
  // stays only as the GLB-failure fallback. The comparison-only Image2 GLB still never reaches the title.
  it('keeps the comparison-only Image2 GLB off the title player call site', () => {
    const title = read('./TitleScene3D.jsx')
    const titlePlayer = title.match(/function TitlePlayer\(\{[\s\S]*?<\/group>\s*\)/)?.[0] ?? ''
    const fallback = title.match(/function TitlePlayerFallback[\s\S]*?\n\}/)?.[0] ?? ''

    expect(titlePlayer).toContain('<PlayerV9Model groupRef={meshGroup} movingRef={movingRef} outfit={outfit} shadow={player.blobShadow ?? true} />')
    expect(fallback).toContain('<PlayerMesh groupRef={meshGroup} movingRef={movingRef} outfit={outfit} idleRig={idleRig} />')
    expect(titlePlayer).not.toContain('modelVariant="image2"')
    expect(fallback).not.toContain('modelVariant="image2"')
  })
})
