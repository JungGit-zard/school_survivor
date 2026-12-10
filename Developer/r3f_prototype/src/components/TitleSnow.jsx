import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  KeepStencilOp,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NotEqualStencilFunc,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from 'three'

// 2026-11-24 Terry: "눈은 눈의 결정 그래픽이 회전하면서 떨어지는걸로 해."
// 타이틀 전용 계절 눈. 6갈래 눈 결정 4종을 실행 중에 캔버스 한 장(2x2 아틀라스)에 그리고,
// 메시 하나(인스턴스 지오메트리)로 전부 그린다 — draw call 1회.
// 떨어짐·좌우 흔들림·자전은 전부 버텍스 셰이더가 시간 uniform 하나로 계산한다.
// 2026-12-02 Terry "눈송이는 모두 정면을 보며 떨어진다": 결정은 화면(카메라)을 정면으로 보는 사각형이고,
// 화면 평면 안에서만 천천히 돈다. 앞뒤로 기울어 납작해지거나(옆면) 뒤집히는 흔들림은 없다.
// 게임 스테이지 눈(ChristmasGameplayLayer)도 이 컴포넌트라 위에서 내려다보는 카메라에서도 똑같이 정면이다.
// 매 프레임 CPU가 하는 일은 uTime 숫자 하나 바꾸기뿐이고, React 상태는 건드리지 않는다.
// 화면 밖(아래)으로 나간 결정은 셰이더의 fract()로 위에서 다시 떨어진다(재활용).
// 카메라는 건드리지 않는다: 결정은 클립 공간에 직접 그려 장면 카메라와 무관하다.

// 2026-12-11 Terry "타이틀 화면 떨어지는 눈송이의 양 절반": 타이틀 개수만 절반(80/110/36 → 40/55/18).
// 게임 화면 눈 개수(lib/christmasSeason.js GAMEPLAY_SNOW_COUNT_*)는 그대로다.
export const TITLE_SNOW_COUNT_PHONE = 40
export const TITLE_SNOW_COUNT_WIDE = 55
export const TITLE_SNOW_COUNT_REDUCED = 18
export const TITLE_SNOW_VARIANTS = 4
const ATLAS_CELL = 128

export function titleSnowCount({ width = 0, height = 0, reducedMotion = false } = {}) {
  if (reducedMotion) return TITLE_SNOW_COUNT_REDUCED
  return Math.min(width, height) < 600 ? TITLE_SNOW_COUNT_PHONE : TITLE_SNOW_COUNT_WIDE
}

// 고정 시드 난수: 매번 같은 눈 배치(재현 가능한 화면).
export function seededRandom(seed = 0x5a17a) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 결정 하나의 6갈래 경로(중심 기준, 반지름 r). 외곽선 패스와 흰 패스가 같은 경로를 쓴다.
function traceCrystal(ctx, r, variant) {
  const arm = (fn) => {
    for (let k = 0; k < 6; k += 1) {
      ctx.save()
      ctx.rotate((k * Math.PI) / 3)
      fn()
      ctx.restore()
    }
  }
  const line = (x1, y1, x2, y2) => {
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
  }
  // 팔 위 지점 d에서 바깥쪽으로 ±60° 가지 길이 len
  const branch = (d, len) => {
    const bx = Math.cos(Math.PI / 3) * len
    const by = Math.sin(Math.PI / 3) * len
    line(0, -d, -by, -d - bx)
    line(0, -d, by, -d - bx)
  }
  ctx.beginPath()
  if (variant === 0) {
    // 나뭇가지형(dendrite)
    arm(() => {
      line(0, 0, 0, -r)
      branch(r * 0.34, r * 0.3)
      branch(r * 0.6, r * 0.24)
      branch(r * 0.82, r * 0.13)
    })
  } else if (variant === 1) {
    // 별 판형: 가운데 육각판 + 끝이 갈라진 팔
    for (let k = 0; k <= 6; k += 1) {
      const a = (k * Math.PI) / 3 - Math.PI / 2
      const x = Math.cos(a) * r * 0.3
      const y = Math.sin(a) * r * 0.3
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    arm(() => {
      line(0, -r * 0.3, 0, -r)
      branch(r * 0.7, r * 0.22)
    })
  } else if (variant === 2) {
    // 단순 별: 끝이 V로 갈라지고 가운데 작은 고리
    arm(() => {
      line(0, -r * 0.18, 0, -r * 0.92)
      branch(r * 0.62, r * 0.3)
    })
    ctx.moveTo(r * 0.18, 0)
    ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2)
  } else {
    // 고사리형: 짧은 가지가 촘촘히
    arm(() => {
      line(0, 0, 0, -r)
      for (let i = 0; i < 5; i += 1) {
        const d = r * (0.22 + i * 0.16)
        branch(d, r * (0.2 - i * 0.03))
      }
    })
  }
}

// 2026-12-11 Terry "눈송이는 희게 테두리 없어": 타이틀·게임 화면 모두 순백(#fff) 한 겹, 테두리(푸른/남색) 없음.
// 밝은 배경에서 묻히지 않게 아주 옅은 흰 번짐(shadowBlur)만 둔다 — 어둡거나 색 있는 가장자리는 절대 없다.
export const SNOWFLAKE_FILL = '#ffffff'
export const SNOWFLAKE_LINE_WIDTH = 8
export const SNOWFLAKE_GLOW = Object.freeze({ color: 'rgba(255, 255, 255, 0.55)', blur: 6 })
const SNOWFLAKE_RADIUS = ATLAS_CELL * 0.4

// 게임 화면 눈의 그림자(2026-12-11): 순백 결정이 S4 급식실 흰 바닥에 묻혀 안 보였다(예전 남색 테두리가 하던 일).
// 테두리 대신 결정 뒤에 아주 옅은 회색 번짐만 깐다 — 큰 blur라 또렷한 가장자리가 없고, 결정 자체는 순백 그대로다.
// 번짐이 칸 밖으로 잘리지 않게 게임 화면 아틀라스는 칸을 2배(256px)로 넓히고 결정은 같은 크기(r 51px)로 그린 뒤,
// 사각형을 2배로 키워 화면에 보이는 결정 크기는 그대로 둔다(createTitleSnow). 타이틀 눈은 바뀌지 않는다.
export const GAMEPLAY_SNOW_SHADOW = Object.freeze({ color: 'rgba(40, 50, 70, 0.6)', blur: 18, passes: 3 })
export const GAMEPLAY_SNOW_ATLAS_PAD = 2

export function drawSnowflakeAtlas(canvas, { gameplay = false } = {}) {
  const cell = gameplay ? ATLAS_CELL * GAMEPLAY_SNOW_ATLAS_PAD : ATLAS_CELL
  const size = cell * 2
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext?.('2d')
  if (!ctx) return false
  ctx.clearRect(0, 0, size, size)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let variant = 0; variant < TITLE_SNOW_VARIANTS; variant += 1) {
    const cx = (variant % 2) * cell + cell / 2
    const cy = Math.floor(variant / 2) * cell + cell / 2
    ctx.save()
    ctx.translate(cx, cy)
    traceCrystal(ctx, SNOWFLAKE_RADIUS, variant)
    ctx.lineWidth = SNOWFLAKE_LINE_WIDTH
    if (gameplay) {
      // 그림자만 남기고 붓은 칸 밖(멀리)에 둔다: 같은 경로를 shadowOffset으로 되돌려 번짐만 결정 자리에 찍는다.
      ctx.save()
      ctx.shadowColor = GAMEPLAY_SNOW_SHADOW.color
      ctx.shadowBlur = GAMEPLAY_SNOW_SHADOW.blur
      ctx.shadowOffsetX = size * 4
      ctx.translate(-size * 4, 0)
      ctx.strokeStyle = '#000000'
      // 경로는 translate 전에 만들어졌으므로 변환을 따라가지 않는다 — 다시 그린다.
      traceCrystal(ctx, SNOWFLAKE_RADIUS, variant)
      for (let pass = 0; pass < GAMEPLAY_SNOW_SHADOW.passes; pass += 1) ctx.stroke()
      ctx.restore()
      traceCrystal(ctx, SNOWFLAKE_RADIUS, variant)
    } else {
      ctx.shadowColor = SNOWFLAKE_GLOW.color
      ctx.shadowBlur = SNOWFLAKE_GLOW.blur
    }
    ctx.strokeStyle = SNOWFLAKE_FILL
    ctx.stroke()
    ctx.restore()
  }
  return true
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uViewport;
  attribute vec4 aSeed;   // x: 가로 위치 0..1, y: 낙하 위상 0..1, z: 회전/흔들림 위상 0..1, w: 결정 종류 0..3
  attribute vec4 aMotion; // x: 낙하 속도(화면 높이/초), y: 크기(px), z: 화면 평면 안 자전 속도(rad/s), w: 미사용(예전 기울기)
  attribute vec3 aSway;   // x: 좌우 흔들림 폭(px), y: 흔들림 속도(rad/s), z: 불투명도
  varying vec2 vUv;
  varying float vAlpha;

  vec2 rotate2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  void main() {
    float sizePx = aMotion.y;
    float phase = aSeed.z * 6.2831853;
    vec2 toNdc = 2.0 / max(uViewport, vec2(1.0));

    // 낙하: 위쪽 화면 밖에서 아래쪽 화면 밖까지, fract로 끝없이 반복(재활용).
    float marginY = sizePx * toNdc.y;
    float span = 2.0 + 2.0 * marginY;
    float fall = fract(aSeed.y + uTime * aMotion.x * 2.0 / span);
    float y = 1.0 + marginY - fall * span;

    float marginX = (sizePx + aSway.x) * toNdc.x;
    float x = (aSeed.x * 2.0 - 1.0) * (1.0 + marginX)
      + sin(uTime * aSway.y + phase) * aSway.x * toNdc.x;

    // 결정 자체의 회전: 화면 평면 안 자전만(정면 유지, 납작해지거나 뒤집히지 않는다).
    vec2 p = rotate2(position.xy * sizePx, phase + uTime * aMotion.z);

    gl_Position = vec4(x + p.x * toNdc.x, y + p.y * toNdc.y, 0.0, 1.0);

    float variant = floor(aSeed.w + 0.5);
    vec2 cell = vec2(mod(variant, 2.0), floor(variant / 2.0));
    // 캔버스 위쪽 줄이 텍스처 v=1 쪽(flipY)이라 줄 번호를 뒤집는다.
    vUv = (uv + vec2(cell.x, 1.0 - cell.y)) * 0.5;
    vAlpha = aSway.z;
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float a = tex.a * vAlpha;
    if (a < 0.02) discard;
    // 텍스처는 premultiplied alpha로 올려 가장자리 검은 테두리(fringe)를 막는다.
    // 순백 그대로(2026-12-11 Terry "눈송이는 희게") — 게임 화면 눈도 색조를 입히지 않는다.
    gl_FragColor = tex * vAlpha;
  }
`

function buildInstanceAttributes(count, random) {
  const seed = new Float32Array(count * 4)
  const motion = new Float32Array(count * 4)
  const sway = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) {
    // depth 0(먼 결정: 작고 느리고 옅음) .. 1(가까운 결정: 크고 빠르고 진함)
    const depth = random()
    seed[i * 4] = random()
    seed[i * 4 + 1] = random()
    seed[i * 4 + 2] = random()
    seed[i * 4 + 3] = Math.floor(random() * TITLE_SNOW_VARIANTS)
    motion[i * 4] = 0.06 + depth * 0.08 + random() * 0.02
    // 2026-11-29 Terry: 눈송이 2배 크게
    motion[i * 4 + 1] = (9 + depth * 17 + random() * 3) * 2
    const spin = 0.5 + random() * 1.1
    motion[i * 4 + 2] = random() < 0.5 ? -spin : spin
    motion[i * 4 + 3] = 0.6 + random() * 1.0
    sway[i * 3] = 8 + random() * 22
    sway[i * 3 + 1] = 0.35 + random() * 0.7
    sway[i * 3 + 2] = 1 // 2026-11-29 Terry: 반투명 금지 — 전부 불투명
  }
  return { seed, motion, sway }
}

// 메시·지오메트리·재질·텍스처를 만들고 dispose 하나로 전부 정리한다(WebGL 없이도 생성 가능).
// 게임 화면 눈(gameplay: true) — 2026-12-05 그래픽 전수 검토. 타이틀 눈(기본값)은 한 글자도 바뀌지 않는다.
//  - 크기 절반(좀비 머리만 하던 결정이 로사리 얼굴을 덮었다). 같은 난수 순서로 만든 뒤 크기만 줄인다.
//  - 살짝 반투명(게임 화면만; 타이틀은 Terry 지시로 불투명).
//  - 캐릭터 뒤로 지나간다: 툰 재질(로사리·좀비·소품)이 픽셀에 적는 외곽선 스텐실(ref 1)이 있는 곳에는 그리지 않는다.
//    깊이와 무관한 스텐실 비교뿐이라 드로콜·패스 추가 없음. 바닥은 스텐실을 쓰지 않아 바닥 위에는 그대로 보인다.
//  - (2026-12-11부터 테두리·푸른 기 없음 — 타이틀과 같은 순백 결정.) 정면 유지(화면 평면 자전만 — Terry 12-02)는 그대로.
export const GAMEPLAY_SNOW_SIZE_SCALE = 0.5
export const GAMEPLAY_SNOW_OPACITY = 0.85
const OUTLINE_STENCIL_REF = 1

export function createTitleSnow({
  count = TITLE_SNOW_COUNT_PHONE,
  random = seededRandom(),
  createCanvas = () => (typeof document !== 'undefined' ? document.createElement('canvas') : null),
  gameplay = false,
} = {}) {
  const canvas = createCanvas()
  if (canvas) drawSnowflakeAtlas(canvas, { gameplay })
  const texture = new CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.premultiplyAlpha = true
  texture.needsUpdate = Boolean(canvas)

  const plane = new PlaneGeometry(1, 1)
  const geometry = new InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('uv', plane.getAttribute('uv'))
  const { seed, motion, sway } = buildInstanceAttributes(count, random)
  if (gameplay) {
    for (let i = 0; i < count; i += 1) {
      // 아틀라스 칸이 GAMEPLAY_SNOW_ATLAS_PAD배라 사각형도 그만큼 키워 결정 크기는 그대로 보인다.
      motion[i * 4 + 1] *= GAMEPLAY_SNOW_SIZE_SCALE * GAMEPLAY_SNOW_ATLAS_PAD
      sway[i * 3 + 2] = GAMEPLAY_SNOW_OPACITY
    }
  }
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4))
  geometry.setAttribute('aMotion', new InstancedBufferAttribute(motion, 4))
  geometry.setAttribute('aSway', new InstancedBufferAttribute(sway, 3))
  geometry.instanceCount = count

  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uViewport: { value: new Vector2(1, 1) },
      uMap: { value: texture },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  })
  if (gameplay) {
    material.defines = { GAMEPLAY_SNOW: 1 }
    material.stencilWrite = true // three.js: 스텐실 테스트 켜기. 버퍼는 Keep으로 건드리지 않는다.
    material.stencilRef = OUTLINE_STENCIL_REF
    material.stencilFunc = NotEqualStencilFunc
    material.stencilFail = KeepStencilOp
    material.stencilZFail = KeepStencilOp
    material.stencilZPass = KeepStencilOp
  }

  const mesh = new Mesh(geometry, material)
  mesh.name = gameplay ? 'GameplaySnow' : 'TitleSnow'
  mesh.frustumCulled = false
  mesh.renderOrder = 1000
  mesh.raycast = () => {}

  return {
    mesh,
    geometry,
    material,
    texture,
    count,
    setViewport(width, height) {
      material.uniforms.uViewport.value.set(Math.max(1, width || 1), Math.max(1, height || 1))
    },
    setTime(seconds) {
      material.uniforms.uTime.value = seconds
    },
    dispose() {
      geometry.dispose()
      plane.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

// count: 정하면 그 개수(게임 화면 눈은 훨씬 적게 — ChristmasGameplayLayer). 생략하면 타이틀 기본 개수.
// gameplay: 게임 화면 눈(ChristmasGameplayLayer)만 true. 타이틀은 넘기지 않는다.
export default function TitleSnow({ reducedMotion = false, count = null, gameplay = false }) {
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const getState = useThree((state) => state.get)
  // 개수는 처음 마운트할 때 정한다(창 크기 바뀔 때마다 다시 만들지 않는다).
  const snow = useMemo(() => {
    const size = getState?.()?.size ?? {}
    return createTitleSnow({ count: count ?? titleSnowCount({ width: size.width, height: size.height, reducedMotion }), gameplay })
  }, [getState, reducedMotion, count, gameplay])
  useEffect(() => () => snow.dispose(), [snow])
  useEffect(() => {
    snow.setViewport(width, height)
  }, [snow, width, height])
  // 움직임 줄이기: 시간을 멈춰 결정이 제자리에 가만히 있다(캔버스도 demand 루프).
  useFrame(({ clock }) => {
    if (!reducedMotion) snow.setTime(clock.elapsedTime)
  })
  return <primitive object={snow.mesh} />
}
