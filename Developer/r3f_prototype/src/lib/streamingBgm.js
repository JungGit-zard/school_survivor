// Shared streaming BGM player for CDN music (music.escapezombie.com).
//
// Why not Howler html5: Howler loops html5 audio with a setTimeout sized to the
// track duration, then stop()+play(). While a streamed track stalls on the
// network, playback falls behind that wall-clock timer, so the song jumps back
// to 0 mid-phrase (or gaps at the seam). A native <audio loop> follows the real
// playhead and loops without a timer.
//
// One player per URL is shared by every holder. Release is deferred by a tick,
// so when one screen unmounts and the next mounts in the same React commit with
// the same track (lobby -> coin shop, StrictMode remount), the music continues.
//
// Owner rule (2026-10-27): music never goes silent mid-session. When the last
// holder of an audible track leaves (lobby -> stage, title -> lobby, stage ->
// results -> lobby), that track keeps playing as a "bridge" until the next track
// actually starts sounding ('playing'), so a lazy screen chunk or a slow CDN
// stream never leaves a silent gap. BRIDGE_MAX_MS caps a bridge into a screen
// that has no music of its own; while some held track is still waiting to sound
// (CDN slow or unreachable) the bridge keeps going instead (2026-12-22).
//
// Self-heal (2026-10-28, phone report "music always stops in dialogue"): the OS
// may pause the element from outside (iOS audio-session interruption when WebAudio
// starts, a call, another app). While the track is still wanted and the tab is
// visible we put it back: on the 'pause' event, on a slow watchdog (covers engines
// that pause without an event or refuse play() for a moment), when the shared
// AudioContext comes back to 'running', and on the next user gesture if autoplay
// is refused. A hidden tab is never fought: wanted() is false there.
//
// Player music volume (2026-10-28): the settings slider only rewrites `volume` and
// `muted` on the element. It never pauses, reloads or seeks, so the track keeps its
// playhead. At 0 the element stays playing but muted: wanted() is unchanged, so the
// watchdog/pause self-heal keeps the track running silently instead of fighting a
// pause, and raising the slider again is instant with no restart. `muted` matters on
// iOS Safari, where HTMLMediaElement.volume is read-only (always 1).

import { configureAudioSession, onSharedAudioResume } from './sharedAudioContext.js'
import { getMusicVolumeScale, onAudioVolumesChange } from './audioSettings.js'

const GESTURE_EVENTS = ['pointerdown', 'touchstart', 'keydown']
export const STALL_RECOVERY_MS = 6000
const MAX_ERROR_RETRY_MS = 30000
export const BRIDGE_MAX_MS = 15000
export const BGM_WATCHDOG_MS = 2000

const players = new Map()

// Sltera Coast Run exception (Terry 2026-11-22): while the racer mini-game iframe is open it plays its
// own engine/music, so every game track is held paused. Playheads are kept; lifting the hold resumes.
let suspended = false

function isHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function clampUnit(value) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0.5
}

function applyMusicVolume(audio, baseVolume) {
  const scale = getMusicVolumeScale()
  try { audio.volume = clampUnit(baseVolume * scale) } catch { /* read-only volume (iOS) */ }
  try { audio.muted = scale <= 0 } catch { /* ignore */ }
}

function createPlayer(url, volume) {
  configureAudioSession()
  const audio = new Audio()
  const baseVolume = clampUnit(volume)
  audio.preload = 'auto'
  audio.loop = true
  applyMusicVolume(audio, baseVolume)
  audio.src = url

  const holders = new Set()
  let releaseTimer = null
  let stallTimer = null
  let errorTimer = null
  let errorDelay = 1000
  let lastTime = 0
  let disposed = false
  let bridgeTimer = null
  let sounding = false // between 'playing' and the next pause: play() alone clears `paused` before any sound

  const wanted = () => !disposed && !suspended && !isHidden() && (Boolean(bridgeTimer) || [...holders].some((h) => h.active))

  const armBridge = () => {
    bridgeTimer = setTimeout(() => {
      bridgeTimer = null
      if (holders.size) { sync(); return }
      if ([...players.values()].some((other) => other !== player && other.isWaitingToSound())) armBridge()
      else dispose()
    }, BRIDGE_MAX_MS)
  }
  const clearBridge = () => { if (bridgeTimer) { clearTimeout(bridgeTimer); bridgeTimer = null } }

  const clearStall = () => { if (stallTimer) { clearTimeout(stallTimer); stallTimer = null } }

  const tryPlay = () => {
    if (!wanted() || !audio.paused) return
    try {
      const result = audio.play()
      if (result && typeof result.catch === 'function') result.catch(() => { /* gesture retry */ })
    } catch { /* gesture retry */ }
  }

  const sync = () => {
    if (disposed) return
    if (wanted()) {
      tryPlay()
    } else {
      clearStall()
      try { audio.pause() } catch { /* never block navigation */ }
    }
  }

  // Reload the stream and resume where it stopped.
  const reload = () => {
    if (disposed) return
    clearStall()
    const resumeAt = audio.currentTime || lastTime || 0
    const onMeta = () => {
      audio.removeEventListener('loadedmetadata', onMeta)
      try { if (resumeAt > 0 && (!audio.duration || resumeAt < audio.duration)) audio.currentTime = resumeAt } catch { /* start over */ }
      sync()
    }
    audio.addEventListener('loadedmetadata', onMeta)
    try { audio.load() } catch { /* error handler retries */ }
    sync()
  }

  const armStallWatch = () => {
    if (stallTimer || !wanted()) return
    const startedAt = audio.currentTime
    stallTimer = setTimeout(() => {
      stallTimer = null
      if (wanted() && audio.currentTime === startedAt) reload()
    }, STALL_RECOVERY_MS)
  }

  const handlers = {
    playing: () => {
      sounding = true
      clearStall()
      errorDelay = 1000
      // The next track is audible now: end every bridge still covering the gap.
      if (holders.size) for (const other of [...players.values()]) if (other !== player) other.endBridge()
    },
    timeupdate: () => { lastTime = audio.currentTime; clearStall() },
    waiting: armStallWatch,
    stalled: armStallWatch,
    error: () => {
      if (disposed || errorTimer) return
      errorTimer = setTimeout(() => { errorTimer = null; reload() }, errorDelay)
      errorDelay = Math.min(errorDelay * 2, MAX_ERROR_RETRY_MS)
    },
    // loop=true should never end; this covers engines that ignore loop on streams.
    ended: () => {
      try { audio.currentTime = 0 } catch { /* ignore */ }
      sync()
    },
    // An OS interruption (call, other media) can pause us while still wanted.
    pause: () => { sounding = false; if (wanted()) setTimeout(sync, 0) },
  }
  for (const [event, handler] of Object.entries(handlers)) audio.addEventListener(event, handler)
  const onVisibility = () => sync()
  const onGesture = () => tryPlay()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pageshow', onVisibility)
  window.addEventListener('focus', onVisibility)
  for (const event of GESTURE_EVENTS) window.addEventListener(event, onGesture)
  const watchdog = setInterval(() => { if (wanted() && audio.paused) tryPlay() }, BGM_WATCHDOG_MS)

  const dispose = () => {
    disposed = true
    clearInterval(watchdog)
    clearStall()
    clearBridge()
    if (errorTimer) clearTimeout(errorTimer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pageshow', onVisibility)
    window.removeEventListener('focus', onVisibility)
    for (const event of GESTURE_EVENTS) window.removeEventListener(event, onGesture)
    for (const [event, handler] of Object.entries(handlers)) audio.removeEventListener(event, handler)
    try { audio.pause() } catch { /* ignore */ }
    try { audio.removeAttribute('src'); audio.load() } catch { /* ignore */ }
    if (players.get(url) === player) players.delete(url)
  }

  const player = {
    audio,
    holders,
    sync,
    dispose,
    isWaitingToSound: () => !sounding && [...holders].some((h) => h.active),
    applyVolume() { if (!disposed) applyMusicVolume(audio, baseVolume) },
    hold(handle) {
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null }
      // 소리 없이 붙잡기만 하는 holder(active false — 판 도중 바뀔 곡을 진입 때 열어 두기, Stage1Bgm)는 다리를 끊지 않는다.
      if (handle.active) clearBridge()
      holders.add(handle)
    },
    endBridge() {
      if (!bridgeTimer) return
      clearBridge()
      if (!holders.size) dispose()
      else sync()
    },
    drop(handle) {
      holders.delete(handle)
      if (holders.size) { sync(); return }
      // Audible and nobody left: bridge until the next track sounds (or the cap).
      if (!audio.paused && !isHidden() && !bridgeTimer) {
        armBridge()
        return
      }
      // Defer so a same-track holder mounting in this commit keeps the music going.
      if (!releaseTimer) releaseTimer = setTimeout(() => { releaseTimer = null; if (!holders.size) dispose() }, 0)
    },
  }
  return player
}

/**
 * Acquire the shared looping stream for `url`. Returns a handle:
 *   setActive(bool) - whether this holder wants the music audible now
 *   release()       - drop the hold (the player is freed a tick later if unused)
 */
export function acquireStreamingBgm(url, { volume = 0.5, active = true } = {}) {
  let player = players.get(url)
  if (!player) {
    player = createPlayer(url, volume)
    players.set(url, player)
  }
  const handle = { active }
  player.hold(handle)
  player.sync()
  let released = false
  return {
    audio: player.audio,
    setActive(next) {
      if (released) return
      handle.active = Boolean(next)
      player.sync()
    },
    release() {
      if (released) return
      released = true
      player.drop(handle)
    },
  }
}

// Whether `url` is already playing (held, or bridging after its last holder left). A new
// holder of such a track gets no fresh 'playing' event (MusicRoomBgm relies on this).
export function isStreamingBgmPlaying(url) {
  const player = players.get(url)
  return Boolean(player && !player.audio.paused)
}

// Re-assert every wanted track now (e.g. right after another audio source started).
// Never starts an unwanted or hidden-tab track.
export function resumeStreamingBgm() {
  for (const player of [...players.values()]) player.sync()
}
onSharedAudioResume(resumeStreamingBgm)

// Hold (true) or release (false) every game track for a full-screen mini-game with its own audio.
export function setStreamingBgmSuspended(next) {
  const value = Boolean(next)
  if (value === suspended) return
  suspended = value
  resumeStreamingBgm()
}

// Music slider: volume/muted only. Never sync()/play()/pause() here, so the track is
// neither restarted nor cut.
export function applyStreamingBgmVolume() {
  for (const player of [...players.values()]) player.applyVolume()
}
onAudioVolumesChange(applyStreamingBgmVolume)

export function _streamingBgmPlayersForTests() {
  return players
}

// Tests only: drop every player at once (bridges included).
export function _resetStreamingBgmForTests() {
  suspended = false
  for (const player of [...players.values()]) { player.holders.clear(); player.dispose() }
}
