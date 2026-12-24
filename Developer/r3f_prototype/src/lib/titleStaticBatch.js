import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// 타이틀의 움직이지 않는 소품(책상·의자·창가 학생)을 재질별로 한 덩어리로 묶는다. 모델 파일·재질·모양은 그대로이고 그리기 호출만 준다.
// 이미 묶인 메시와 숨긴 원본은 건너뛰므로 늦게 도착한 모델(GLB)을 위해 여러 번 불러도 된다. 돌려주는 값 = 새로 만든 묶음 메시들.
export function batchTitleStaticMeshes(root) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const buckets = new Map()
  const visit = (node) => {
    if (!node.visible || node.userData.titleStaticBatch) return
    const { geometry, material } = node
    if (node.isMesh && !node.isInstancedMesh && !node.isSkinnedMesh && !Array.isArray(material) && node.matrixWorld.determinant() > 0
      && !Object.keys(geometry.morphAttributes ?? {}).length) {
      const names = Object.keys(geometry.attributes).sort().map((name) => `${name}${geometry.attributes[name].itemSize}`).join()
      const key = `${material.uuid}|${node.renderOrder}|${node.receiveShadow}|${node.castShadow}|${names}`
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(node)
    }
    node.children.forEach(visit)
  }
  visit(root)
  const made = []
  for (const nodes of buckets.values()) {
    if (nodes.length < 2) continue
    const parts = nodes.map((node) => {
      const part = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone()
      part.morphAttributes = {}
      return part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld))
    })
    const geometry = mergeGeometries(parts)
    parts.forEach((part) => part.dispose())
    if (!geometry) continue
    const first = nodes[0]
    const mesh = new THREE.Mesh(geometry, first.material)
    mesh.renderOrder = first.renderOrder
    mesh.receiveShadow = first.receiveShadow
    mesh.castShadow = first.castShadow
    mesh.userData.titleStaticBatch = true
    mesh.raycast = () => null
    // 원본은 자식까지 숨기지 않도록 그리기 층만 끈다.
    nodes.forEach((node) => { node.layers.disableAll(); node.userData.titleStaticBatch = true })
    root.add(mesh)
    made.push(mesh)
  }
  return made
}
