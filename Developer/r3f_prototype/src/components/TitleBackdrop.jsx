import { useEffect, useState } from 'react'
import { sunnyPalette as P } from '../lib/uiStyle.js'
import { DEFAULT_TITLE_LOOK, readTitleSeason } from '../title/looks/index.js'
import { STROKE, TITLE_NIGHT_COLORS } from '../title/looks/skyParts.jsx'

// 3D 캔버스 뒤에 깔리는 평면 SVG 배경. 그림은 모습(src/title/looks/*.jsx)마다 다르고, 여기에는 공용 틀만 있다:
// 하늘 한 장 → 천천히 흐르는 구름 3개 → (있으면) 학교 정면 한 장, 그리고 6~10초마다 하나씩 벌어지는 작은 이벤트.

// 구름: 트랙(프레임 폭)을 통째로 옮겨 화면 왼쪽 밖에서 오른쪽 밖까지 흐른다.
// rest는 움직임 줄이기 설정에서 멈춰 있을 자리다.
export const TITLE_CLOUDS = [
  { id: 'a', top: '7%', width: '34%', duration: 72, delay: -18, rest: '48%' },
  { id: 'b', top: '27%', width: '24%', duration: 54, delay: -40, rest: '112%' },
  { id: 'c', top: '41%', width: '29%', duration: 80, delay: -62, rest: '22%' },
]

// 2026-11-04 타이틀 Stage 3(Terry): 6~10초마다 하나씩 무작위로 벌어지는 작은 배경 이벤트.
// 소리 없음, 글자·로고 없음. 배경 레이어 안에서만 그려져서 로고/START를 가리지 않는다.
export const TITLE_EVENT_MIN_DELAY = 6000
export const TITLE_EVENT_MAX_DELAY = 10000

// 순수 함수: 이 모습의 다음 이벤트와 대기 시간(ms). 직전 이벤트는 다시 고르지 않는다.
// 움직임 줄이기 설정이면 null(이벤트 없음).
export function pickNextTitleEvent({ look = DEFAULT_TITLE_LOOK, previous = null, reducedMotion = false, random = Math.random } = {}) {
  if (reducedMotion) return null
  const pool = look.events.filter((t) => t !== previous)
  const type = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  const span = TITLE_EVENT_MAX_DELAY - TITLE_EVENT_MIN_DELAY
  const delay = TITLE_EVENT_MIN_DELAY + Math.min(span, Math.round(random() * span))
  const windowIndex = Math.max(0, Math.min(look.peekWindows - 1, Math.floor(random() * look.peekWindows)))
  return { type, delay, windowIndex }
}

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  } catch {
    return false
  }
}

// setTimeout 하나로 다음 이벤트를 예약한다. 이벤트 길이(최대 5초)가 최소 대기 6초보다 짧아 한 번에 하나만 보인다.
function useTitleAmbientEvent(look) {
  const [event, setEvent] = useState(null)
  useEffect(() => {
    let timer = null
    let previous = null
    let serial = 0
    const schedule = () => {
      const next = pickNextTitleEvent({ look, previous, reducedMotion: prefersReducedMotion() })
      if (!next) return
      timer = setTimeout(() => {
        previous = next.type
        serial += 1
        setEvent({ ...next, key: serial })
        schedule()
      }, next.delay)
    }
    schedule()
    return () => clearTimeout(timer)
  }, [look])
  return event
}

export const TITLE_BACKDROP_CSS = `
  @keyframes titleZombiePeek {
    0% { transform: translateY(22px); }
    22% { transform: translateY(3px); }
    34% { transform: translateY(4px) rotate(-6deg); }
    52% { transform: translateY(3px) rotate(5deg); }
    70% { transform: translateY(4px); }
    100% { transform: translateY(22px); }
  }
  @keyframes titlePlaneDrift {
    0% { transform: translate(-50px, 196px) rotate(6deg); }
    25% { transform: translate(60px, 172px) rotate(-7deg); }
    50% { transform: translate(170px, 186px) rotate(6deg); }
    75% { transform: translate(280px, 166px) rotate(-6deg); }
    100% { transform: translate(410px, 180px) rotate(4deg); }
  }
  @keyframes titleBellSwing {
    0% { transform: rotate(0deg); }
    14% { transform: rotate(18deg); }
    32% { transform: rotate(-15deg); }
    50% { transform: rotate(11deg); }
    68% { transform: rotate(-7deg); }
    84% { transform: rotate(3deg); }
    100% { transform: rotate(0deg); }
  }
  @keyframes titleBellLines {
    0%, 100% { opacity: 0; }
    12%, 70% { opacity: 0.9; }
  }
  @keyframes titleShootingStar {
    0% { transform: translate(0px, 0px); opacity: 0; }
    15% { opacity: 1; }
    100% { transform: translate(-120px, 70px); opacity: 0; }
  }
  .title-ev-star { animation: titleShootingStar 1.1s ease-out both; }
  .title-ev-zombie { transform-box: fill-box; transform-origin: 50% 100%; transform: translateY(22px); animation: titleZombiePeek 2.6s ease-in-out both; }
  .title-ev-plane { transform-box: fill-box; transform-origin: center; transform: translate(-50px, 196px); animation: titlePlaneDrift 5s ease-in-out both; }
  .title-ev-bell { transform-box: fill-box; transform-origin: 50% 0%; }
  .title-ev-bell.is-swinging { animation: titleBellSwing 1.6s ease-out both; }
  .title-ev-bell-lines { opacity: 0; }
  .title-ev-bell-lines.is-swinging { animation: titleBellLines 1.6s ease-out both; }
  @media (prefers-reduced-motion: reduce) {
    .title-ev-zombie, .title-ev-plane, .title-ev-star { display: none; }
    .title-ev-bell, .title-ev-bell-lines { animation: none !important; }
  }
  @keyframes titleCloudDrift {
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(140%, 0, 0); }
  }
  @keyframes titleStarTwinkle {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  @keyframes titleSleighBob {
    0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
    50% { transform: translate(0px, -3px) rotate(-2deg); }
  }
  .title-star-twinkle { animation: titleStarTwinkle 2.8s ease-in-out infinite; }
  .title-sleigh { transform-box: fill-box; transform-origin: center; animation: titleSleighBob 4.6s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) {
    .title-star-twinkle, .title-sleigh { animation: none; }
  }
  .title-cloud-track { animation: titleCloudDrift var(--cloud-duration) linear infinite; animation-delay: var(--cloud-delay); }
  @media (prefers-reduced-motion: reduce) {
    .title-cloud-track { animation: none; transform: translate3d(var(--cloud-rest), 0, 0); }
  }
`

function Cloud({ cloud, fill, stroke = STROKE.stroke }) {
  return (
    <div
      className="title-cloud-track"
      data-title-cloud={cloud.id}
      style={{
        ...styles.cloudTrack,
        top: cloud.top,
        '--cloud-duration': `${cloud.duration}s`,
        '--cloud-delay': `${cloud.delay}s`,
        '--cloud-rest': cloud.rest,
      }}
    >
      <svg viewBox="0 0 120 52" style={{ ...styles.cloud, width: cloud.width }} aria-hidden="true" focusable="false">
        <path
          d="M14 44 C4 44 3 31 14 29 C13 17 29 13 36 21 C41 8 62 6 68 19 C76 11 92 14 92 27 C106 25 113 42 101 44 Z"
          fill={fill}
          {...STROKE}
          stroke={stroke}
        />
      </svg>
    </div>
  )
}

const LAYER = { viewBox: '0 0 360 640', preserveAspectRatio: 'xMidYMid slice', focusable: 'false' }

export default function TitleBackdrop({ look = DEFAULT_TITLE_LOOK }) {
  const event = useTitleAmbientEvent(look)
  // 계절은 마운트 때 한 번(타이틀은 화면 전환마다 다시 마운트된다).
  const [season] = useState(() => readTitleSeason(look))
  const { Sky, Front } = look
  return (
    <div
      data-title-backdrop
      aria-hidden="true"
      data-title-night={season.christmas ? 'christmas' : season.night ? 'moon' : undefined}
      style={{ ...styles.root, background: season.night ? TITLE_NIGHT_COLORS.sky : P.sky }}
    >
      <style data-title-backdrop-css>{TITLE_BACKDROP_CSS}</style>
      <svg {...LAYER} style={styles.scene}>
        <Sky season={season} event={event} />
      </svg>
      {TITLE_CLOUDS.map((cloud) => <Cloud key={cloud.id} cloud={cloud} {...look.stage(season).cloud} />)}
      {/* 학교 정면은 하늘과 다른 층 — 별·달이 움직여도 이 그림은 다시 그리지 않는다. */}
      {Front && (
        <svg {...LAYER} style={styles.scene} data-title-school-front>
          <Front season={season} event={event} />
        </svg>
      )}
    </div>
  )
}

const styles = {
  root: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  scene: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    display: 'block',
  },
  cloudTrack: {
    position: 'absolute',
    left: 0,
    width: '100%',
    height: 0,
  },
  cloud: {
    position: 'absolute',
    left: '-36%',
    top: 0,
    display: 'block',
    overflow: 'visible',
  },
}
