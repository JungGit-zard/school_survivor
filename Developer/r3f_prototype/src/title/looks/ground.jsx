import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

// 타이틀 무대 바닥의 공용 부품. 그림은 각 look이 캔버스에 그린다(실행 중 한 번, 이미지 파일 없음).
export function makeTitleTexture(px, draw, anisotropy = 8) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d')
  if (!ctx?.createRadialGradient) return null
  draw(ctx, px)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  return texture
}

// 가운데에서 바깥으로 스러지는 둥근 빛(불빛 웅덩이·번짐).
export const makeSoftPoolTexture = () => makeTitleTexture(64, (ctx) => {
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 64, 64)
})

// 조명을 받지 않는 바닥 그림 한 장 + 캐릭터 그림자만 받는 투명 판 한 장.
// fadedEdges = 가장자리를 알파로 흐려 뒤 SVG 땅과 잇는 바닥. 나머지는 불투명이어야 한다 — 투명 바닥은 도지·오리의
// 외곽선(깊이를 쓰지 않는다)을 덮는다.
export function TitleGround({ size, position, draw, color, px = 1024, tint = 0xffffff, shadowOpacity, fadedEdges = false, anisotropy }) {
  const materials = useMemo(() => {
    const map = makeTitleTexture(px, draw, anisotropy)
    const floor = new THREE.MeshBasicMaterial({
      color: map ? tint : color, map, transparent: fadedEdges, depthWrite: !fadedEdges, toneMapped: false, fog: false,
    })
    return { floor, shadow: new THREE.ShadowMaterial({ opacity: shadowOpacity, depthWrite: false }) }
  }, [px, draw, tint, color, fadedEdges, shadowOpacity, anisotropy])
  useEffect(() => () => {
    materials.floor.map?.dispose()
    materials.floor.dispose()
    materials.shadow.dispose()
  }, [materials])
  return (
    <>
      <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} material={materials.floor} renderOrder={-2}>
        <planeGeometry args={size} />
      </mesh>
      <mesh receiveShadow position={[position[0], position[1] + 0.005, position[2]]} rotation={[-Math.PI / 2, 0, 0]} material={materials.shadow} renderOrder={-1}>
        <planeGeometry args={size} />
      </mesh>
    </>
  )
}
