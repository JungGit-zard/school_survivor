// The dark line around every crowd body (2026-12-18).
//
// Before, the line was an inverted hull with "not where a toon body already is" (stencil != 1). So it only drew around the
// edge of a whole PILE: where one zombie stood in front of another, or in front of a desk, there was no line at all and
// the bodies melted into one shape. Now the hull is pushed a little away from the camera instead: it stays hidden behind
// the body it belongs to (no lines between a zombie's own head, arms and shirt) and shows on everything farther back.
// Near the floor the push fades out, or the floor would swallow the line around the feet.
// The line still never draws over Rosari or her see-through copy (stencil 3).
//
// Hull size and colour are instance attributes, so a hull mesh shares the matrices of its body mesh: half the matrices to
// build and upload every frame, and one shader program for all crowd layers.
import * as THREE from 'three'
import { DEFAULT_STUDIO_TUNING } from './graphicsStudioConfig.js'
import { outlineMat } from './toon.js'

const HERO_STENCIL = 3 // lib/playerV9Outline.js, lib/heroSight.js
const PUSH = 0.15 // world units; a fodder zombie is about 0.56 tall and 0.17 wide

export const DEFAULT_OUTLINE_RGBA = (() => { const c = new THREE.Color(DEFAULT_STUDIO_TUNING.outlineColor); return new Float32Array([c.r, c.g, c.b, DEFAULT_STUDIO_TUNING.outlineOpacity]) })()
export function fillDefaultOutline(array) { for (let i = 0; i < array.length; i += 4) array.set(DEFAULT_OUTLINE_RGBA, i) }

const PUSH_CHUNK = /* glsl */`#include <project_vertex>
#ifdef USE_INSTANCING
  float outlineFoot = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).y;
#else
  float outlineFoot = (modelMatrix * vec4(transformed, 1.)).y;
#endif
  vec4 outlineBack = projectionMatrix * (mvPosition - vec4(0., 0., ${PUSH.toFixed(2)} * smoothstep(.03, .2, outlineFoot), 0.));
  gl_Position.z = outlineBack.z / outlineBack.w * gl_Position.w;`
export function pushOutlineBack(vertexShader) { return vertexShader.replace('#include <project_vertex>', PUSH_CHUNK) }

export function setCrowdOutlineState(material) {
  material.stencilWrite = true; material.stencilRef = HERO_STENCIL; material.stencilFunc = THREE.NotEqualStencilFunc // keeps the stencil as it is
  return material
}
export function createCrowdOutlineMaterial() {
  return setCrowdOutlineState(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, transparent: true, opacity: 1, depthWrite: false }))
}

// The E07 bodies of ProceduralFaceZombieLayer keep the classic line (stencil "not where a toon body is", 1). Comparing only
// bit 1 keeps it off Rosari (3) too: it used to cross her face whenever one stood in front of her.
let heroSafeLine = null
export function getHeroSafeOutlineMat() { if (!heroSafeLine) { heroSafeLine = outlineMat(); heroSafeLine.stencilFuncMask = 1 } return heroSafeLine }

// Material stays white × 1; the instance attributes carry colour + opacity (rgba) and the hull size (xyz factor).
export function installInstanceOutline(geometry, material, count) {
  const scale = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3); scale.setUsage(THREE.DynamicDrawUsage)
  const outline = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); outline.setUsage(THREE.DynamicDrawUsage)
  fillDefaultOutline(outline.array)
  geometry.setAttribute('instanceOutlineScale', scale); geometry.setAttribute('instanceOutline', outline)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = pushOutlineBack(`attribute vec4 instanceOutline; attribute vec3 instanceOutlineScale; varying vec4 pooledInstanceOutline;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= instanceOutlineScale;\npooledInstanceOutline = instanceOutline;'))
    shader.fragmentShader = `varying vec4 pooledInstanceOutline;\n${shader.fragmentShader}`.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor *= pooledInstanceOutline;')
  }
  material.customProgramCacheKey = () => 'crowd-outline-v1'
  return outline
}
