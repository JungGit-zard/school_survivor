// 판 도중 늦은 컴파일·늦은 업로드·늦은 파일 받기 감지기(2026-12-20, Terry: "판 도중에는 아무것도 로드되면 안 된다",
// "모든 장치는 ... 일반성을 가지는 방법론적 성격을 가져야한다").
//
// 정적 감시(StagePrewarmCoverage.test.js)는 정해진 파일 모양만 본다. 이 감지기는 실제로 돌아가는 판에서 본다 — 파일이 어디 있든,
// 재질을 어디서 만들든 상관없다. 스테이지 진입 예열이 준비 완료를 찍은 순간(StageEntryRuntimeDiagnostics)부터:
//   - program  : 새 WebGL 프로그램(renderer.info.programs의 새 id). cacheKey·이름·그 프로그램을 쓰는 재질/메시 이름.
//   - texture  : 처음 GPU에 올라가는 텍스처(원시 컨텍스트의 createTexture 호출). 장면에서 찾으면 그 텍스처·재질·메시 이름.
//   - resource : 페이지가 받은 파일(PerformanceObserver 'resource'). firebase/googleapis/analytics는 뺀다.
// 기록은 window.__lateLoad(배열)에 쌓이고, 한 건마다 '[late-load]' 한 줄 console.warn을 낸다.
// window.__lateLoadArmed = 지금 감시 중인 판({ gameKey, stageId, at }) 또는 null, window.__lateLoadInfo() = { stageId, phase, elapsedSec }
// — 쓸기 스크립트(scripts/qa/late-load-sweep.mjs)가 읽는다.
//
// 개발 빌드와 QA 앱 빌드에서만 켠다. 부르는 쪽(StageEntryRuntimeDiagnostics)은 조건을 `import.meta.env.DEV || import.meta.env.VITE_QA_APP`
// 그대로 쓴다 — 배포 빌드에서 그 자리가 false 상수가 되어 이 모듈이 번들에서 통째로 빠진다(비용 0, 2026-12-20 빌드로 확인).

export const LATE_LOAD_IGNORED_URL = /firebase|googleapis|gstatic\.com\/firebasejs|google-analytics|googletagmanager|analytics|doubleclick|\/@vite\/|__vite_ping|\.hot-update\.|[?&]t=\d{10,}/i

const TEXTURE_SLOTS = ['map', 'emissiveMap', 'alphaMap', 'gradientMap', 'lightMap', 'aoMap', 'normalMap', 'bumpMap', 'specularMap', 'matcap', 'envMap', 'displacementMap', 'roughnessMap', 'metalnessMap']
const MAX_RECORDS = 500
const MAX_USERS = 4

function materialsOf(object) {
  return Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
}

function uniformTextures(uniforms, out) {
  if (!uniforms || typeof uniforms !== 'object') return
  for (const key in uniforms) {
    const value = uniforms[key]?.value
    if (value?.isTexture) out.push(value)
    else if (Array.isArray(value)) for (const v of value) if (v?.isTexture) out.push(v)
  }
}

// 재질이 무는 텍스처: 표준 슬롯, ShaderMaterial uniforms, onBeforeCompile이 userData에 둔 uniforms(shader.uniforms 등).
function texturesOf(material) {
  const out = []
  for (const slot of TEXTURE_SLOTS) if (material[slot]?.isTexture) out.push(material[slot])
  uniformTextures(material.uniforms, out)
  const data = material.userData
  if (data && typeof data === 'object') {
    for (const key in data) {
      const value = data[key]
      if (value?.isTexture) out.push(value)
      else if (value && typeof value === 'object') {
        if (value.uniforms) uniformTextures(value.uniforms, out)
        else if (value.value?.isTexture) out.push(value.value)
        else if (key === 'uniforms') uniformTextures(value, out)
      }
    }
  }
  return out
}

/** 'MeshToonMaterial:name @mesh<parent<grandparent' — 이름 붙은 조상 셋까지. */
export function describeUser(object, material) {
  const names = []
  for (let node = object; node && names.length < 3; node = node.parent) if (node.name) names.push(node.name)
  return `${material?.type ?? '?'}${material?.name ? `:${material.name}` : ''} @${names.join('<') || object?.type || '?'}`
}

function describeTexture(texture) {
  const image = texture?.image ?? texture?.source?.data
  let src = ''
  if (image) {
    if (typeof image.currentSrc === 'string' && image.currentSrc) src = image.currentSrc
    else if (typeof image.src === 'string' && image.src) src = image.src
    else if (image.width && image.height) src = `${image.constructor?.name ?? 'image'} ${image.width}x${image.height}`
  }
  if (src.startsWith('data:')) src = `${src.slice(0, 32)}…`
  return { name: texture?.name || texture?.constructor?.name || 'Texture', src }
}

function shortStack(stack) {
  if (typeof stack !== 'string') return ''
  return stack.split('\n').slice(2, 7).map((line) => line.trim().replace(/^at /, '')).join(' | ').slice(0, 400)
}

/**
 * 감지기 하나 = 렌더러 하나. arm()으로 감시를 시작하고 disarm()으로 멈춘다. poll()은 매 프레임 부른다(새 것이 없으면 O(1)).
 * 의존성은 모두 주입할 수 있다(테스트는 가짜 renderer·PerformanceObserver를 넣는다).
 */
export function createLateLoadDetector({
  gl,
  scene = null,
  now = () => performance.now(),
  PerformanceObserverImpl = globalThis.PerformanceObserver,
  target = globalThis.window ?? globalThis,
  warn = (line) => console.warn(line),
  getContextInfo = () => ({}),
} = {}) {
  if (!Array.isArray(target.__lateLoad)) target.__lateLoad = []
  if (!('__lateLoadArmed' in target)) target.__lateLoadArmed = null
  // 쓸기 스크립트가 게임 시간(판 경과 초)을 읽는 창구. QA 빌드에는 window.gameThree가 없다.
  target.__lateLoadInfo = () => { try { return getContextInfo() ?? {} } catch { return {} } }
  const records = target.__lateLoad

  let armed = null // { gameKey, stageId, at }
  let maxProgramId = -1
  let lastProgramCount = 0
  let lastProgramTailId = null
  let pendingCreates = [] // 감시 중 createTexture 호출마다 { glTexture, stack }
  let observer = null
  let rawContext = null
  let originalCreateTexture = null
  let originalRenderBufferDirect = null
  // 지금 그리는 물체(renderBufferDirect 안). 텍스처 업로드는 그 그리기 안에서 일어나므로 범인이 바로 이것이다.
  let drawing = null

  const programList = () => gl?.info?.programs ?? []

  function push(kind, detail) {
    if (!armed) return
    const info = (() => { try { return getContextInfo() ?? {} } catch { return {} } })()
    const record = {
      kind,
      t: Math.round(now() - armed.at),
      gameKey: armed.gameKey,
      stageId: info.stageId ?? armed.stageId ?? null,
      phase: info.phase ?? null,
      elapsedSec: Number.isFinite(info.elapsedSec) ? Math.round(info.elapsedSec * 10) / 10 : null,
      ...detail,
    }
    if (records.length < MAX_RECORDS) records.push(record)
    const what = kind === 'program'
      ? `#${record.id} ${record.name} key=${record.cacheKey}${record.users.length ? ` by ${record.users.join(' ; ')}` : ''}`
      : kind === 'texture'
        ? `${record.name} ${record.src}${record.users.length ? ` by ${record.users.join(' ; ')}` : ''}${record.stack ? ` [${record.stack}]` : ''}`
        : `${record.initiatorType} ${record.url}`
    try { warn(`[late-load] ${kind} ${record.stageId ?? '?'} +${(record.t / 1000).toFixed(1)}s ${what}`) } catch { /* 콘솔 없음 */ }
    return record
  }

  // 장면을 한 번 훑어 재질 → 쓰는 메시, 텍스처 → 쓰는 재질/메시를 모은다(새 것이 생겼을 때만).
  function collectUsers() {
    const byProgram = new Map()
    const byTexture = new Map()
    const root = scene
    if (!root?.traverse) return { byProgram, byTexture }
    root.traverse((object) => {
      for (const material of materialsOf(object)) {
        let program = null
        try { program = gl.properties?.get(material)?.currentProgram ?? null } catch { program = null }
        if (program) {
          if (!byProgram.has(program)) byProgram.set(program, [])
          const list = byProgram.get(program)
          if (list.length < MAX_USERS) list.push(describeUser(object, material))
        }
        for (const texture of texturesOf(material)) {
          if (!byTexture.has(texture)) byTexture.set(texture, [])
          const list = byTexture.get(texture)
          if (list.length < MAX_USERS) list.push(describeUser(object, material))
        }
      }
    })
    return { byProgram, byTexture }
  }

  const glTextureOf = (texture) => {
    try { return gl.properties?.get(texture)?.__webglTexture ?? null } catch { return null }
  }

  function hookCreateTexture() {
    if (rawContext || typeof gl?.getContext !== 'function') return
    const context = gl.getContext()
    if (!context || typeof context.createTexture !== 'function') return
    rawContext = context
    originalCreateTexture = context.createTexture
    context.createTexture = function lateLoadCreateTexture(...args) {
      const glTexture = originalCreateTexture.apply(this, args)
      if (armed) {
        const drawnBy = drawing ? describeUser(drawing.object, drawing.material) : null
        pendingCreates.push({ glTexture, drawnBy, stack: drawnBy ? '' : shortStack(new Error().stack) })
      }
      return glTexture
    }
  }

  // 그리기 한 번마다 (물체, 재질)을 기억한다 — 개발·QA 빌드에서만 붙는 함수 한 겹(배포 번들에는 이 모듈이 없다).
  function hookRenderBufferDirect() {
    if (originalRenderBufferDirect || typeof gl?.renderBufferDirect !== 'function') return
    originalRenderBufferDirect = gl.renderBufferDirect
    gl.renderBufferDirect = function lateLoadRenderBufferDirect(camera, drawScene, geometry, material, object, group) {
      const previous = drawing
      drawing = { object, material }
      try { return originalRenderBufferDirect.call(this, camera, drawScene, geometry, material, object, group) } finally { drawing = previous }
    }
  }

  function startObserver() {
    if (observer || typeof PerformanceObserverImpl !== 'function') return
    try {
      observer = new PerformanceObserverImpl((list) => {
        if (!armed) return
        for (const entry of list.getEntries()) {
          if (entry.startTime < armed.at) continue
          if (LATE_LOAD_IGNORED_URL.test(entry.name)) continue
          push('resource', {
            url: entry.name,
            initiatorType: entry.initiatorType ?? '',
            durationMs: Math.round(entry.duration ?? 0),
            transferSize: entry.transferSize ?? null,
          })
        }
      })
      observer.observe({ type: 'resource', buffered: false })
    } catch { observer = null }
  }

  function rememberProgramState() {
    const programs = programList()
    lastProgramCount = programs.length
    lastProgramTailId = programs[programs.length - 1]?.id ?? null
  }

  return {
    get armed() { return armed },
    records,

    /** 진입 예열이 끝난 순간 부른다. 이때까지 만든 프로그램·텍스처는 '진입 때 것'으로 친다. */
    arm({ gameKey = null, stageId = null } = {}) {
      armed = { gameKey, stageId, at: now() }
      target.__lateLoadArmed = { ...armed }
      maxProgramId = programList().reduce((max, p) => Math.max(max, Number.isFinite(p?.id) ? p.id : -1), -1)
      rememberProgramState()
      pendingCreates = []
      hookCreateTexture()
      hookRenderBufferDirect()
      startObserver()
    },

    disarm() {
      armed = null
      target.__lateLoadArmed = null
      pendingCreates = []
    },

    /** 매 프레임. 새 프로그램·새 텍스처 업로드가 없으면 길이·끝 id 비교만 한다. */
    poll() {
      if (!armed) return 0
      const programs = programList()
      const tailId = programs[programs.length - 1]?.id ?? null
      const programsChanged = programs.length !== lastProgramCount || tailId !== lastProgramTailId
      const freshPrograms = []
      if (programsChanged) {
        for (const program of programs) if (Number.isFinite(program?.id) && program.id > maxProgramId) freshPrograms.push(program)
        rememberProgramState()
      }
      if (freshPrograms.length === 0 && pendingCreates.length === 0) return 0
      const { byProgram, byTexture } = collectUsers()
      let count = 0
      for (const program of freshPrograms.sort((a, b) => a.id - b.id)) {
        maxProgramId = Math.max(maxProgramId, program.id)
        push('program', {
          id: program.id,
          name: program.name ?? '',
          cacheKey: String(program.cacheKey ?? '').slice(0, 160),
          users: byProgram.get(program) ?? [],
        })
        count += 1
      }
      if (pendingCreates.length > 0) {
        // createTexture가 돌려준 GL 텍스처를 three 텍스처의 __webglTexture와 맞춰 본다(정확히 그 업로드만).
        const created = new Map(pendingCreates.map((c) => [c.glTexture, c]))
        pendingCreates = []
        for (const [texture, users] of byTexture) {
          const hit = created.get(glTextureOf(texture))
          if (!hit) continue
          created.delete(hit.glTexture)
          push('texture', { ...describeTexture(texture), users: hit.drawnBy && !users.includes(hit.drawnBy) ? [hit.drawnBy, ...users] : users, stack: hit.stack })
          count += 1
        }
        // 장면 재질 슬롯에서 못 찾은 텍스처(onBeforeCompile 클로저 uniform·렌더 타깃 등)도 업로드는 업로드다 — 그리던 물체나 스택을 남긴다.
        for (const hit of created.values()) {
          push('texture', { name: '(texture not found on scene materials)', src: '', users: hit.drawnBy ? [hit.drawnBy] : [], stack: hit.stack })
          count += 1
        }
      }
      return count
    },

    dispose() {
      armed = null
      target.__lateLoadArmed = null
      try { observer?.disconnect() } catch { /* 이미 끊김 */ }
      observer = null
      if (rawContext && originalCreateTexture) rawContext.createTexture = originalCreateTexture
      if (originalRenderBufferDirect) gl.renderBufferDirect = originalRenderBufferDirect
      rawContext = null
      originalCreateTexture = null
      originalRenderBufferDirect = null
    },
  }
}

// 렌더러마다 하나(게임 캔버스는 판 사이에도 유지된다).
const detectors = new WeakMap()

export function getLateLoadDetector(gl, options = {}) {
  if (!gl) return null
  let detector = detectors.get(gl)
  if (!detector) {
    detector = createLateLoadDetector({ gl, ...options })
    detectors.set(gl, detector)
  }
  return detector
}
