// 로비 그림 원본 꺼내기(2026-12-18 2차). 게임 번들에는 들어가지 않는다 — dev 서버에서만 불러온다.
// 보스·장소 장면을 화면에 세운 뒤 보이는 메시를 전부 JSON(gzip+base64)으로 꺼낸다. scripts/lobby_places/renderCards.py(Blender)가 읽는다.
//   await window.__lobbyDump('boss', 'B04') · ('place', 'stage4') · ('rosari', 'uniform') → 글자 수, window.__lobbyDumpPart(i) → 조각
import { Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { EnemyVisual } from '../../src/components/Enemy.jsx'
import PlayerRosariModel from '../../src/components/PlayerRosariModel.jsx'
import { PLACES } from './bakePlaces.jsx'

const PART = 3_000_000
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const r4 = (v) => Math.round(v * 1e4) / 1e4
function Grab({ into }) { const s = useThree(); useEffect(() => { into.three = s }, [s, into]); return null }
function Look({ at }) { const { camera } = useThree(); useEffect(() => { camera.lookAt(...at); camera.updateProjectionMatrix(); camera.updateMatrixWorld() }, [at, camera]); return null }

function imageUrl(image) {
  if (!image) return null
  const w = image.width || image.videoWidth, h = image.height || image.videoHeight
  if (!w || !h || image.data) return null
  const k = Math.min(1, 1024 / Math.max(w, h))
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k)
  c.getContext('2d').drawImage(image, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
// 셰이더로 그리는 얼굴판(SDF)은 판 하나를 정면에서 찍어 그림으로 바꾼다.
let flatGl = null
function shaderPlaneUrl(mesh) {
  const { width, height } = mesh.geometry.parameters ?? {}
  if (!width || !height) return null
  flatGl ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  flatGl.setSize(1024, Math.round(1024 * height / width), false); flatGl.setClearColor(0, 0)
  const scene = new THREE.Scene(); const m = mesh.material.clone()
  for (const k of Object.keys(mesh.material.uniforms)) m.uniforms[k].value = mesh.material.uniforms[k].value
  if (m.uniforms.uTime) m.uniforms.uTime.value = m.uniforms.uWarn ? 4 : 0.4 // 눈 뜬 순간
  m.polygonOffset = false
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(width, height), m))
  const cam = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, -1, 1)
  flatGl.render(scene, cam)
  return flatGl.domElement.toDataURL('image/png')
}

function dump(three, cull) {
  const { scene, camera } = three
  scene.updateMatrixWorld(true); camera.updateMatrixWorld()
  const out = { materials: [], geometries: [], meshes: [], nodes: {}, skipped: {}, camera: { m: camera.matrixWorld.elements.slice(), fov: camera.fov ?? null, aspect: camera.aspect ?? null } }
  const mats = new Map(), geos = new Map()
  const frustum = new THREE.Frustum()
  if (cull) { const wide = camera.clone(); wide.fov *= 1.5; wide.updateProjectionMatrix(); frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, camera.matrixWorldInverse)) }
  const matIndex = (mesh, m) => {
    const key = m.isShaderMaterial ? mesh.uuid : m.uuid
    if (mats.has(key)) return mats.get(key)
    const e = { type: m.type, name: m.name, color: m.color ? m.color.getHexString() : 'ffffff', over: m.color ? Math.max(m.color.r, m.color.g, m.color.b, 1) : 1, opacity: m.transparent ? m.opacity : 1, alphaTest: m.alphaTest, side: m.side, vc: !!m.vertexColors }
    if (m.color && e.over > 1) { const c = m.color.clone().multiplyScalar(1 / e.over); e.color = c.getHexString() }
    if (m.emissive) { e.emissive = m.emissive.getHexString(); e.emissiveIntensity = m.emissiveIntensity }
    if (m.isShaderMaterial) e.map = shaderPlaneUrl(mesh)
    else if (m.map) { e.map = imageUrl(m.map.image); e.repeat = m.map.repeat.toArray(); e.offset = m.map.offset.toArray(); e.flipY = m.map.flipY; e.wrap = m.map.wrapS === THREE.RepeatWrapping; e.nearest = m.map.magFilter === THREE.NearestFilter }
    e.alphaMap = !!m.isShaderMaterial || m.transparent || m.alphaTest > 0
    out.materials.push(e); mats.set(key, out.materials.length - 1); return out.materials.length - 1
  }
  const geoIndex = (g) => {
    if (geos.has(g.uuid)) return geos.get(g.uuid)
    const a = (n, k) => { const at = g.attributes[n]; if (!at) return null; const o = []; for (let i = 0; i < at.count; i++) for (let j = 0; j < k; j++) o.push(r4(at.getComponent(i, j))); return o }
    out.geometries.push({ p: a('position', 3), uv: a('uv', 2), c: a('color', 3), i: g.index ? Array.from(g.index.array) : null, groups: g.groups?.length > 1 ? g.groups : null })
    geos.set(g.uuid, out.geometries.length - 1); return out.geometries.length - 1
  }
  // 이름 없는 관절 묶음(B01)은 순번으로 부른다.
  let un = 0
  if (!cull) scene.traverse((o) => { if (!o.isMesh && !o.name) o.name = `u${un++}` })
  const sphere = new THREE.Sphere(), mw = new THREE.Matrix4(), im = new THREE.Matrix4(), col = new THREE.Color()
  // 보스는 숨겨 둔 공격 소품(프라이팬·출석부…)도 이름과 함께 꺼낸다 — 자세는 Blender 쪽 표에서 고른다.
  scene[cull ? 'traverseVisible' : 'traverse']((o) => {
    if (!cull && o.name && !o.isMesh) out.nodes[o.name] = o.matrixWorld.elements.slice()
    if (!o.isMesh || !o.geometry?.attributes?.position) return
    const list = Array.isArray(o.material) ? o.material : [o.material]
    const m = list[0]
    const skip = !m || m.visible === false || m.side === THREE.BackSide || o.userData.studioRenderOutline || /outline/i.test(`${o.name} ${m.name}`) || (m.isShaderMaterial && !o.geometry.parameters?.width) || m.isShadowMaterial || m.opacity === 0 || m.colorWrite === false
    if (skip) { out.skipped[m?.type ?? 'none'] = (out.skipped[m?.type ?? 'none'] ?? 0) + 1; return }
    let path = [], hidden = []; for (let n = o; n; n = n.parent) { if (n.name) path.push(n.name); if (!n.visible) hidden.push(n.name || '?') }
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
    const put = (matrix, color) => {
      if (cull) { sphere.copy(o.geometry.boundingSphere).applyMatrix4(matrix); if (!frustum.intersectsSphere(sphere)) return }
      out.meshes.push({ g: geoIndex(o.geometry), t: list.map((x) => matIndex(o, x)), m: matrix.elements.map((v) => Math.round(v * 1e5) / 1e5), n: path.join('<'), r: o.renderOrder, c: color, h: hidden.length ? hidden : undefined })
    }
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); mw.multiplyMatrices(o.matrixWorld, im); if (Math.abs(mw.determinant()) < 1e-12) continue; let c; if (o.instanceColor) { o.getColorAt(i, col); c = col.getHexString() } put(mw, c) }
    } else put(o.matrixWorld)
  })
  return out
}

async function pack(obj) {
  const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}

let last = ''
window.__lobbyDumpPart = (i) => last.slice(i * PART, (i + 1) * PART)
window.__lobbyDump = async (kind, id) => {
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:528px;height:327px;z-index:99999'
  document.body.appendChild(host)
  const into = {}; const root = createRoot(host)
  const p = kind === 'place' ? { cam: [0, 2.35, 10.4], look: [0, 1.72, 0], fov: 26.5, ...PLACES[id] } : { cam: [0, 1, 6], look: [0, 0.6, 0], fov: 30 }
  root.render(
    <Canvas dpr={1} camera={{ position: p.cam, fov: p.fov, near: 0.1, far: 400 }}>
      <Grab into={into} /><Look at={p.look} /><ambientLight intensity={1} />
      <Suspense fallback={null}>
        {kind === 'place' ? p.el : kind === 'boss' ? <EnemyVisual type={id} animPhase="normal" showHealthBar={false} staticPose /> : <PlayerRosariModel outfit={id === 'default' ? undefined : id} />}
      </Suspense>
    </Canvas>)
  await wait(kind === 'place' ? 5000 : 3000)
  try { const d = dump(into.three, kind === 'place'); last = await pack(d); return JSON.stringify({ parts: Math.ceil(last.length / PART), meshes: d.meshes.length, geos: d.geometries.length, skipped: d.skipped }) } finally { root.unmount(); host.remove() }
}
