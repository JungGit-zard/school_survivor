// 곰돌이 잠옷이 마틸다 즉사를 막은 순간(lib/pajamaGuard.js triggerPajamaGuard) 로사리 머리 위에
// 분홍 하트 방패 + "잠옷이 지켜줬다!"(ko/en/ja) 글자를 1초 띄운다. 평소엔 visible=false(드로콜 0), 막을 때 1개.
// 글자 텍스처는 막는 순간에 그 언어로 다시 그린다(판에 한 번뿐이라 비용 없음). 어두운 외곽선 금지 규칙에 맞춰 분홍 테두리.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { playerPos } from '../lib/refs.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { PAJAMA_GUARD_TEXT_MS, subscribePajamaGuard } from '../lib/pajamaGuard.js'
import { t } from '../lib/i18n.js'

const CANVAS_W = 384
const CANVAS_H = 192
const WORLD_H = 0.9
const Y_ABOVE_PLAYER = 1.55

function drawHeart(ctx, cx, cy, size) {
  ctx.beginPath()
  ctx.moveTo(cx, cy + size * 0.35)
  ctx.bezierCurveTo(cx - size * 0.9, cy - size * 0.2, cx - size * 0.45, cy - size * 0.85, cx, cy - size * 0.38)
  ctx.bezierCurveTo(cx + size * 0.45, cy - size * 0.85, cx + size * 0.9, cy - size * 0.2, cx, cy + size * 0.35)
  ctx.closePath()
}

export function drawPajamaGuardCanvas(canvas, label) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
  ctx.lineJoin = 'round'
  drawHeart(ctx, CANVAS_W / 2, 74, 78)
  ctx.fillStyle = '#ff7eb6'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 8
  ctx.fill()
  ctx.stroke()
  const fontPx = 36
  ctx.font = `900 ${fontPx}px "Arial Black", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#ff5fa2'
  ctx.lineWidth = fontPx * 0.3
  ctx.strokeText(label, CANVAS_W / 2, 158, CANVAS_W - 16)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(label, CANVAS_W / 2, 158, CANVAS_W - 16)
}

// 순수 프레임 값(t = 경과 ms). 팝(0.6→1.15→1) 후 마지막 30%에 사라진다.
export function computePajamaGuardFrame(elapsedMs) {
  const p = Math.min(1, Math.max(0, elapsedMs / PAJAMA_GUARD_TEXT_MS))
  return {
    visible: elapsedMs < PAJAMA_GUARD_TEXT_MS,
    scale: p < 0.12 ? 0.6 + (p / 0.12) * 0.55 : p < 0.22 ? 1.15 - ((p - 0.12) / 0.1) * 0.15 : 1,
    rise: 0.2 * p,
    opacity: p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3),
  }
}

export default function PajamaGuardEffect() {
  const meshRef = useRef(null)
  const pendingRef = useRef(false)
  const stateRef = useRef({ active: false, elapsedMs: 0 })
  const assets = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = CANVAS_W
    canvas.height = CANVAS_H
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return {
      canvas,
      texture,
      geometry: new THREE.PlaneGeometry(WORLD_H * (CANVAS_W / CANVAS_H), WORLD_H),
      material: new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }),
    }
  }, [])
  useEffect(() => () => {
    assets.texture.dispose()
    assets.geometry.dispose()
    assets.material.dispose()
  }, [assets])
  useEffect(() => subscribePajamaGuard(() => { pendingRef.current = true }), [])

  usePlayingFrame(({ camera }, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const state = stateRef.current
    if (pendingRef.current) {
      pendingRef.current = false
      drawPajamaGuardCanvas(assets.canvas, t('outfit.pajama.guard'))
      assets.texture.needsUpdate = true
      state.active = true
      state.elapsedMs = 0
    }
    if (!state.active) {
      mesh.visible = false
      return
    }
    state.elapsedMs += delta * 1000
    const frame = computePajamaGuardFrame(state.elapsedMs)
    mesh.visible = frame.visible
    if (!frame.visible) {
      state.active = false
      return
    }
    mesh.position.set(playerPos.x, Y_ABOVE_PLAYER + frame.rise, playerPos.z)
    mesh.quaternion.copy(camera.quaternion)
    mesh.scale.setScalar(frame.scale)
    assets.material.opacity = frame.opacity
  })

  return (
    <mesh ref={meshRef} visible={false} geometry={assets.geometry} material={assets.material} renderOrder={1001} frustumCulled={false} userData={{ studioNonFocusable: true, studioNonTunable: true }} />
  )
}
