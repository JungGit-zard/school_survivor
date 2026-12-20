// 스테이지 음악을 판 도중에 받지 않게(2026-12-20 Terry "게임중에 로딩이 일어나면 안된다", soundmini).
//
// A24 실측(QA 빌드, 예열 전): 스테이지 곡을 판 도중 다시 받았다 — 스6 candy_girl.mp3 27초, 스7 stage7_village.mp3 19초(1.1 MB 통째).
// 음악은 <audio loop> 스트리밍(lib/streamingBgm.js)이라 폰 크롬이 앞부분만 받아 두고 나머지를 재생 중에 새 Range 요청으로 받는다.
//
// 여기서는 곡 파일 전체를 스테이지 진입 로딩 화면 뒤에서 한 번 받아 브라우저 HTTP 캐시에 넣는다. 그 뒤 <audio>가 내는 Range 요청은
// 캐시에서 나온다(데스크톱 크롬 실측: 미리 받은 곡은 미디어 요청 전송량 0 B, 안 받은 곡은 5.19 MB).
// - 재생 쪽(streamingBgm·Stage1Bgm)은 한 줄도 바꾸지 않는다: 어떤 곡이 언제 나오는지, 브리지·무음 방지는 그대로다.
// - 음악 CDN(music.escapezombie.com)은 CORS 헤더가 없어 바이트를 읽을 수 없다 → no-cors로 받는다(불투명 응답이라 몸통 끝을
//   알 수 없으니 Resource Timing 항목이 생기는 순간을 끝으로 본다). credentials 'include' = <audio>(crossorigin 없음)와 같은
//   캐시 키. 같은 출처 곡(/music/*)은 몸통을 끝까지 읽어 끝을 안다.
// - WebAudio 디코드는 없다(음악은 미디어 요소가 직접 재생한다). 바이트를 JS 메모리에 붙잡지 않는다.
// - 절대 reject·throw하지 않는다. 실패하면 이번 진입은 그냥 넘어가고(예전처럼 스트리밍) 다음 진입이 다시 받는다.
// - priority 'low': 효과음 디코드(판 도중 끊김의 더 큰 원인)가 먼저 대역폭을 쓴다.

export const BGM_PREFETCH_OBSERVE_MAX_MS = 60000

const jobs = new Map() // 절대 URL -> Promise<void> (끝난 것도 남겨 두어 두 번째 진입은 바로 끝난다)

function absoluteUrl(url) {
  try { return new URL(url, typeof location !== 'undefined' ? location.href : undefined).href } catch { return String(url) }
}

// 불투명 응답은 몸통 끝을 알 수 없다. Resource Timing 항목은 응답이 끝날 때 생긴다 — 그 순간을 기다린다.
// 버퍼(기본 250개)가 차도 옵저버는 항목을 받는다(getEntriesByName은 못 받는다).
function waitForFetchEntry(href) {
  let observer = null
  let timer = null
  let settle = () => {}
  const promise = new Promise((resolve) => {
    settle = () => {
      try { observer?.disconnect() } catch { /* ignore */ }
      if (timer) clearTimeout(timer)
      resolve()
    }
    try {
      if (typeof PerformanceObserver !== 'function') { settle(); return }
      observer = new PerformanceObserver((list) => {
        if (list.getEntries().some((entry) => entry.name === href && entry.initiatorType === 'fetch')) settle()
      })
      observer.observe({ type: 'resource', buffered: false })
      timer = setTimeout(settle, BGM_PREFETCH_OBSERVE_MAX_MS)
    } catch { settle() }
  })
  return { promise, cancel: () => settle() }
}

async function warmHttpCache(href) {
  const finished = waitForFetchEntry(href)
  try {
    const response = await fetch(href, { mode: 'no-cors', credentials: 'include', priority: 'low' })
    if (response.type === 'opaque') { await finished.promise; return }
    finished.cancel()
    if (!response.ok) throw new Error(`bgm ${response.status}`)
    await response.arrayBuffer() // 몸통 끝까지 = 캐시에 다 들어감. 결과는 버린다.
  } catch (error) {
    finished.cancel()
    throw error
  }
}

/** 곡 하나를 HTTP 캐시에 미리 받는다. 같은 곡은 세션에 한 번만. 절대 reject하지 않는다. */
export function prefetchBgm(url) {
  if (!url || typeof fetch !== 'function') return Promise.resolve()
  const href = absoluteUrl(url)
  if (!jobs.has(href)) {
    let job
    try {
      job = warmHttpCache(href).catch(() => { jobs.delete(href) }) // 실패 → 다음 진입이 다시 받는다
    } catch {
      return Promise.resolve()
    }
    jobs.set(href, job.then(() => undefined))
  }
  return jobs.get(href)
}

export function prefetchBgmList(urls) {
  if (!Array.isArray(urls)) return Promise.resolve()
  return Promise.all(urls.map((url) => prefetchBgm(url))).then(() => undefined, () => undefined)
}

export function _resetBgmPrefetchForTests() {
  jobs.clear()
}
