import * as THREE from 'three'

// ── Escape-portal glow on unlit ground (2026-12-20) ──
// The escape portal lights the floor with one point light (EscapePortal.jsx: EscapePortalSceneLight). Unlit ground
// (MeshBasicMaterial with the lit shade pre-multiplied, expansion/schoolyardGround.js) ignores real lights, so it adds
// that light's term itself: the exact toon point-light result three r164 computes for a flat +Y surface,
//   colour × intensity × distanceFalloff(d) × toonGradient(N·L) / π
// with three's physical falloff 1 / max(d^decay, 0.01) × saturate(1 − (d / distance)^4)^2 and N·L = normalize(L).y.
// The uniforms below are shared by every unlit ground material (and its Studio clones). They live from module load, so
// the ground program compiled at stage entry already contains the term; opening the exit only changes uniform values.
// Any ground that adopts `patchPortalGroundGlow` gets the glow, on any stage, with no stage checks.
export const PORTAL_LIGHT_DISTANCE = 6
export const PORTAL_LIGHT_DECAY = 2

// getToonGradient() texels (src/lib/toon.js, sRGB, NearestFilter); the lit shader reads texel floor((N·L·0.5 + 0.5) × 5).
const TOON_GRADIENT_TEXELS = ['#09070c', '#18131f', '#5c5368', '#beb4cc', '#ffffff']
const glsl = (v) => v.toFixed(7)
const T = TOON_GRADIENT_TEXELS.map((hex) => glsl(new THREE.Color(hex).r))

export const portalGroundGlowUniforms = Object.freeze({
  // Light colour × intensity in linear working space; (0, 0, 0) while the exit is closed.
  uPortalGlowColor: { value: new THREE.Color(0, 0, 0) },
  // World position of the portal light.
  uPortalGlowPos: { value: new THREE.Vector3() },
})

// Mirror of the portal light's state, called by the light host every frame it is on and once when it goes off.
export function setPortalGroundGlow(color, intensity, worldPosition) {
  const u = portalGroundGlowUniforms
  if (!(intensity > 0)) { u.uPortalGlowColor.value.setRGB(0, 0, 0); return }
  u.uPortalGlowColor.value.copy(color).multiplyScalar(intensity)
  if (worldPosition) u.uPortalGlowPos.value.copy(worldPosition)
}

export const PORTAL_GROUND_GLOW_GLSL = /* glsl */ `
uniform vec3 uPortalGlowColor;
uniform vec3 uPortalGlowPos;
varying vec3 vPortalGlowWorld;
vec3 portalGroundGlow() {
  if ( uPortalGlowColor.r + uPortalGlowColor.g + uPortalGlowColor.b <= 0.0 ) return vec3( 0.0 );
  vec3 l = uPortalGlowPos - vPortalGlowWorld;
  float d = length( l );
  float falloff = 1.0 / max( pow( d, ${glsl(PORTAL_LIGHT_DECAY)} ), 0.01 );
  falloff *= pow2( saturate( 1.0 - pow4( d / ${glsl(PORTAL_LIGHT_DISTANCE)} ) ) );
  float step5 = clamp( floor( ( l.y / max( d, 1e-6 ) * 0.5 + 0.5 ) * 5.0 ), 0.0, 4.0 );
  float g = step5 < 0.5 ? ${T[0]} : step5 < 1.5 ? ${T[1]} : step5 < 2.5 ? ${T[2]} : step5 < 3.5 ? ${T[3]} : ${T[4]};
  return uPortalGlowColor * ( falloff * g * RECIPROCAL_PI );
}
`

const VERTEX_WORLD = /* glsl */ `#include <project_vertex>
vec4 portalGlowWorld = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  portalGlowWorld = batchingMatrix * portalGlowWorld;
#endif
#ifdef USE_INSTANCING
  portalGlowWorld = instanceMatrix * portalGlowWorld;
#endif
vPortalGlowWorld = ( modelMatrix * portalGlowWorld ).xyz;`

// Adds the uniforms, the world-position varying and `portalGroundGlow()` to a MeshBasicMaterial shader. The caller adds
// `portalGroundGlow()` to the light shade that multiplies its diffuse colour (flat +Y surfaces only).
export function patchPortalGroundGlow(shader) {
  shader.uniforms.uPortalGlowColor = portalGroundGlowUniforms.uPortalGlowColor
  shader.uniforms.uPortalGlowPos = portalGroundGlowUniforms.uPortalGlowPos
  shader.vertexShader = `varying vec3 vPortalGlowWorld;\n${shader.vertexShader}`
    .replace('#include <project_vertex>', VERTEX_WORLD)
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PORTAL_GROUND_GLOW_GLSL}`)
  return shader
}

// CPU mirror of the GLSL term (tests and pixel checks).
export function portalGroundGlowAt(colorTimesIntensity, lightPos, point) {
  const lx = lightPos.x - point.x, ly = lightPos.y - point.y, lz = lightPos.z - point.z
  const d = Math.hypot(lx, ly, lz)
  let falloff = 1 / Math.max(d ** PORTAL_LIGHT_DECAY, 0.01)
  falloff *= Math.min(1, Math.max(0, 1 - (d / PORTAL_LIGHT_DISTANCE) ** 4)) ** 2
  const step5 = Math.min(4, Math.max(0, Math.floor(((ly / Math.max(d, 1e-6)) * 0.5 + 0.5) * 5)))
  return colorTimesIntensity.clone().multiplyScalar((falloff * Number(T[step5])) / Math.PI)
}
