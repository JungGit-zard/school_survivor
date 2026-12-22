// 로비 설정 모달. 타이틀에서 이관된 게임 환경 설정 + 닉네임 편집을 담당한다.
// 설정 저장은 titleSettings(단일 저장 소스), 닉네임은 userNickname을 그대로 사용한다.
import { useEffect, useRef, useState } from 'react'
import { getFirebaseProgressRuntimeSnapshot, isFirebaseProgressHydrated, requestCloudProgressSave, updateFirebasePlayerProfile } from '../lib/firebaseProgress.js'
import { getGuestRankingNickname, getRankingUser, saveGuestRankingNickname } from '../lib/guestRankingIdentity.js'
import { displayNickname, getSavedNickname, saveNicknameForUser, validateNickname } from '../lib/userNickname.js'
import { DEFAULT_SETTINGS, applyHitCameraShake, applyLanguage, applyReducedEffects, applyScientificNotation, loadGuestSessionSettings, loadTitleSettings, saveGuestSessionSettings, saveTitleSettings } from '../lib/titleSettings.js'
import { schoolPanel, schoolButton, uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { LOCALE_OPTIONS, useLocale, useT } from '../lib/i18n.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { DEFAULT_PLAYER_APPEARANCE as DEFAULT_APPEARANCE } from '../lib/playerAppearance.js'
import { deleteAccountAndData, reauthenticateForDeletion } from '../lib/accountDeletion.js'
import { TERMS_TITLE, TERMS_TEXT, PRIVACY_TITLE, PRIVACY_TEXT } from '../lib/legalDocuments.js'
import { getAudioVolumes, onAudioVolumesChange, setMusicVolume, setSfxVolume } from '../lib/audioSettings.js'
import PopupMascotTitle from './PopupMascotTitle.jsx'

const panelTone = {
  navy: '#18372f',
  sky: uiPalette.cta,
  amber: uiPalette.reward,
  green: uiPalette.infection,
  violet: '#b996ff',
}

// 주인공 외형 선택지. 값은 Firebase titleSettings.playerAppearance 정본이고, 나열 순서는
// 모델 정밀도가 낮은 쪽에서 높은 쪽이다(단순 → 표준 → 정밀). 라벨은 버전명이 아니라
// 'settings.playerAppearance.<값>' 키로 꺼낸다 — 네 번째 모델이 와도 배열에만 추가하면 된다.
const APPEARANCE_OPTIONS = ['legacy', 'v9', 'rosari']

const DELETE_ERROR_KEYS = new Set([
  'reauthRequired', 'unauthenticated', 'network', 'progressDeleteFailed', 'unknown',
])

const deleteErrorText = (reason) => (
  `settings.err.${DELETE_ERROR_KEYS.has(reason) ? reason : 'unknown'}`
)

// inGame: opened from the in-run pause screen. Profile, appearance and account actions
// (logout/delete) are hidden there; a run must not be torn down from a settings row.
export default function LobbySettingsModal({ onClose, onNicknameChange, onLogoutToTitle, inGame = false }) {
  const t = useT()
  const locale = useLocale()
  const authUser = useAuthStore((s) => s.user)
  const progressStatus = useAuthStore((s) => s.progressStatus)
  const signOutOfGoogle = useAuthStore((s) => s.signOutOfGoogle)
  const [settingsOwnerUid] = useState(() => authUser?.uid ?? null)
  const remoteSettingsReady = isRemoteSettingsReady(authUser, settingsOwnerUid, progressStatus)
  // 게스트는 영구 저장소가 없다. 이번 접속 메모리에만 두어 모달을 다시 열거나 게임 중에도 되돌아가지 않게 한다.
  const guestSession = !settingsOwnerUid && !authUser?.uid
  const [settings, setSettings] = useState(() => (
    remoteSettingsReady ? loadTitleSettings() : guestSession ? loadGuestSessionSettings() : { ...DEFAULT_SETTINGS }
  ))
  const remoteSettingsLoadedRef = useRef(remoteSettingsReady)
  const [controlsOpen, setControlsOpen] = useState(false)
  const [nicknameOpen, setNicknameOpen] = useState(false)
  const [nicknameInput, setNicknameInput] = useState('')
  const [nicknameError, setNicknameError] = useState('')
  const [nicknameBusy, setNicknameBusy] = useState(false)
  const [guestNickname, setGuestNickname] = useState(getGuestRankingNickname)
  const nicknameOwnerRef = useRef(authUser?.uid ?? null)
  nicknameOwnerRef.current = authUser?.uid ?? null
  const [legalOpenId, setLegalOpenId] = useState(null)
  const [deleteStage, setDeleteStage] = useState('idle') // idle | confirm | deleting
  const [deleteError, setDeleteError] = useState(null)
  const [logoutError, setLogoutError] = useState(false)
  const [reauthBusy, setReauthBusy] = useState(false)
  const [appearanceBusy, setAppearanceBusy] = useState(false)
  const [appearanceError, setAppearanceError] = useState(false)
  // Music / SFX volumes live in lib/audioSettings.js (tab memory), never in titleSettings:
  // the account Rules reject unknown titleSettings keys, which would fail every cloud save.
  const [audioVolumes, setAudioVolumes] = useState(getAudioVolumes)
  useEffect(() => onAudioVolumesChange(setAudioVolumes), [])

  useEffect(() => {
    if (authUser) return
    let active = true
    void getRankingUser(null).then(() => {
      if (active) setGuestNickname(getGuestRankingNickname())
    }).catch(() => {})
    return () => { active = false }
  }, [authUser?.uid])

  useEffect(() => {
    // Appearance has its own confirmed cloud-save/rollback path.
    const { playerAppearance: _appearance, ...otherSettings } = settings
    // playerOutfit is owned by the Rosari room wardrobe; never write back this modal's possibly stale copy.
    const { playerOutfit: _outfit, ...settingsWithoutOutfit } = otherSettings
    const { playerOutfit: _guestOutfit, ...guestSettings } = settings
    if (remoteSettingsReady && remoteSettingsLoadedRef.current) saveTitleSettings(settingsWithoutOutfit)
    else if (guestSession) saveGuestSessionSettings(guestSettings)
    applyReducedEffects(settings.reducedEffects)
    applyHitCameraShake(settings.hitCameraShake)
    applyScientificNotation(settings.scientificNotation)
    applyLanguage(settings.language)
  }, [guestSession, remoteSettingsReady, settings])

  useEffect(() => {
    if (!remoteSettingsReady) {
      remoteSettingsLoadedRef.current = false
      return
    }
    if (remoteSettingsLoadedRef.current) return
    setSettings(loadTitleSettings())
    remoteSettingsLoadedRef.current = true
  }, [remoteSettingsReady])

  const toggleSetting = (key) => {
    setSettings((current) => {
      const next = { ...current, [key]: !current[key] }
      if (key === 'vibration' && next.vibration && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(18)
      }
      return next
    })
  }

  const selectAppearance = async (playerAppearance) => {
    if (appearanceBusy || playerAppearance === (settings.playerAppearance ?? DEFAULT_APPEARANCE)) return
    if (!remoteSettingsReady) {
      // 게스트는 저장 실패가 아니라 저장소가 없는 것이다. 이번 접속 동안만 바꿔 주고 안내 문구로 알린다.
      if (guestSession) {
        setAppearanceError(false)
        setSettings((current) => ({ ...current, playerAppearance }))
        return
      }
      setAppearanceError(true)
      return
    }
    const previous = settings.playerAppearance
    const uid = getFirebaseProgressRuntimeSnapshot().uid
    setAppearanceBusy(true)
    setAppearanceError(false)
    try {
      saveTitleSettings({ playerAppearance })
      setSettings((current) => ({ ...current, playerAppearance }))
      if (!await requestCloudProgressSave()) throw new Error('save-failed')
    } catch {
      if (getFirebaseProgressRuntimeSnapshot().uid !== uid) return
      if (isFirebaseProgressHydrated() && getFirebaseProgressRuntimeSnapshot().uid === uid) {
        saveTitleSettings({ playerAppearance: previous })
      }
      setSettings((current) => ({ ...current, playerAppearance: previous }))
      setAppearanceError(true)
    } finally {
      setAppearanceBusy(false)
    }
  }

  const openNicknameEditor = () => {
    setNicknameInput(authUser ? getSavedNickname(authUser) || authUser.displayName || '' : displayNickname(getGuestRankingNickname()))
    setNicknameError('')
    setNicknameOpen(true)
  }

  const handleNicknameSubmit = async (event) => {
    event.preventDefault()
    if (nicknameBusy) return
    const validation = validateNickname(nicknameInput)
    if (!validation.ok) {
      setNicknameError(validation.error)
      return
    }
    const owner = authUser?.uid ?? null
    const previous = getSavedNickname(authUser)
    setNicknameBusy(true)
    setNicknameError('')
    try {
      let result
      if (authUser) {
        if (!remoteSettingsReady) throw new Error('progress-not-ready')
        result = saveNicknameForUser(authUser, nicknameInput)
        if (!await requestCloudProgressSave()) throw new Error('save-failed')
        // 계정 닉네임이 저장된 뒤 내 랭킹 엔트리(오늘·이번 주·전체 보드)의 표시명도 바꾼다.
        if (result.ok) {
          const { renameRankingEntriesForUser } = await import('../lib/firebaseRanking.js')
          const renamed = await renameRankingEntriesForUser(authUser, result.nickname).catch(() => ({ failed: ['error'] }))
          if (renamed?.failed?.length || (renamed?.reason && renamed.reason !== 'unavailable')) {
            result = { ok: false, nickname: result.nickname, error: '', reason: 'rankingRename' }
          }
        }
      } else {
        result = await saveGuestRankingNickname(nicknameInput)
      }
      if (nicknameOwnerRef.current !== owner) return
      if (!authUser) {
        setGuestNickname(getGuestRankingNickname())
      }
      if (!result.ok) {
        // 닉네임은 저장됐고 랭킹 표시명만 못 바꿨다: 화면 이름은 새 닉네임으로, 저장을 다시 누르면 랭킹만 재시도된다.
        if (result.reason === 'rankingRename') onNicknameChange?.(result.nickname)
        else if (!authUser) onNicknameChange?.(getGuestRankingNickname())
        setNicknameError(result.reason === 'rankingRename' ? t('settings.err.nicknameRanking') : (result.error || t('settings.err.nicknameSave')))
        return
      }
      setNicknameOpen(false)
      onNicknameChange?.(result.nickname)
    } catch {
      if (nicknameOwnerRef.current !== owner) return
      if (authUser && isFirebaseProgressHydrated(authUser)) {
        updateFirebasePlayerProfile((profile) => ({ ...profile, nickname: previous }))
      }
      setNicknameError(t('settings.err.nicknameSave'))
    } finally {
      setNicknameBusy(false)
    }
  }

  const handleLogout = async () => {
    setLogoutError(false)
    if (await signOutOfGoogle() === false) {
      setLogoutError(true)
      return
    }
    onLogoutToTitle?.()
  }

  const modalBusy = appearanceBusy || nicknameBusy || deleteStage === 'deleting' || reauthBusy
  const escapeStateRef = useRef(null)
  escapeStateRef.current = { modalBusy, nicknameOpen, deleteStage, onClose }
  const dialogRef = useRef(null)
  useEffect(() => {
    // 열릴 때 포커스를 모달 안(첫 포커스 가능 요소 = 닫기 버튼)으로 옮기고, 닫히면 원래 자리로 돌려준다.
    const previous = document.activeElement
    const focusables = () => [...(dialogRef.current?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((el) => !el.disabled)
    focusables()[0]?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Tab') {
        // Tab/Shift+Tab을 모달 안에서 순환시켜 배경 로비 버튼으로 새지 않게 한다.
        const list = focusables()
        if (!list.length) return
        const first = list[0]
        const last = list[list.length - 1]
        const inside = dialogRef.current?.contains(document.activeElement)
        if (event.shiftKey && (!inside || document.activeElement === first)) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && (!inside || document.activeElement === last)) { event.preventDefault(); first.focus() }
        return
      }
      if (event.key !== 'Escape') return
      const state = escapeStateRef.current
      event.preventDefault()
      if (state.modalBusy) return
      // 한 단계씩 물러난다: 닉네임 편집·삭제 확인 → 설정 목록 → 모달 닫기.
      if (state.nicknameOpen) { setNicknameOpen(false); return }
      if (state.deleteStage !== 'idle') { setDeleteStage('idle'); setDeleteError(null); return }
      state.onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus?.()
    }
  }, [])

  const toggleLegal = (id) => {
    setLegalOpenId((current) => (current === id ? null : id))
  }

  const openDeleteConfirm = () => {
    setDeleteError(null)
    setDeleteStage('confirm')
  }

  const cancelDelete = () => {
    if (deleteStage === 'deleting') return
    setDeleteStage('idle')
    setDeleteError(null)
  }

  const runDelete = async () => {
    if (deleteStage === 'deleting') return
    setDeleteStage('deleting')
    const result = await deleteAccountAndData(authUser)
    if (result.ok) {
      onLogoutToTitle?.()
      return
    }
    setDeleteError(result)
    setDeleteStage('confirm')
  }

  const handleReauthAndRetry = async () => {
    setReauthBusy(true)
    const reauthed = await reauthenticateForDeletion()
    setReauthBusy(false)
    if (!reauthed) {
      setDeleteError({ reason: 'reauthRequired', message: t('settings.err.reauthFailed') })
      return
    }
    await runDelete()
  }

  return (
    <div style={styles.overlay}>
      <button type="button" data-ui-sfx="close" aria-label={t('settings.closeBackdropAria')} style={styles.scrim} onClick={onClose} disabled={appearanceBusy || nicknameBusy} />
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="lobby-settings-heading" style={styles.modal}>
        <div style={styles.modalHeader}>
          <h2 id="lobby-settings-heading" style={styles.modalTitle}><PopupMascotTitle popup="settings">{t('settings.title')}</PopupMascotTitle></h2>
          <button type="button" aria-label={t('common.close')} style={styles.closeButton} onClick={onClose} disabled={appearanceBusy || nicknameBusy}>×</button>
        </div>

        {nicknameOpen ? (
          <form style={styles.nicknameForm} onSubmit={handleNicknameSubmit}>
            <label style={styles.nicknameLabel} htmlFor="lobby-nickname-input">{t('settings.nicknameLabel')}</label>
            <input
              id="lobby-nickname-input"
              aria-label={t('settings.nicknameLabel')}
              value={nicknameInput}
              disabled={nicknameBusy}
              maxLength={12}
              style={styles.nicknameInput}
              onChange={(event) => {
                setNicknameInput(event.target.value)
                if (nicknameError) {
                  const result = validateNickname(event.target.value)
                  if (result.ok) setNicknameError('')
                }
              }}
              autoFocus
            />
            <p role={nicknameError ? 'alert' : undefined} style={nicknameError ? styles.nicknameError : styles.nicknameHint}>
              {nicknameError || t('settings.nicknameHint')}
            </p>
            <div style={styles.nicknameActions}>
              <button type="button" data-ui-sfx="close" style={styles.nicknameCancel} onClick={() => setNicknameOpen(false)} disabled={nicknameBusy}>{t('common.cancel')}</button>
              <button type="submit" data-ui-sfx="confirm" style={styles.nicknameSave} disabled={nicknameBusy}>{t('common.save')}</button>
            </div>
          </form>
        ) : deleteStage !== 'idle' ? (
          <div style={styles.deletePanel}>
            <h3 style={styles.deleteHeading}>{t('settings.deleteHeading')}</h3>
            <p style={styles.deleteWarning}>
              {t('settings.deleteWarning')}
            </p>
            {deleteError && (
              <p role="alert" style={styles.deleteErrorText}>
                {t(deleteErrorText(deleteError.reason))}
              </p>
            )}
            {deleteError?.reason === 'reauthRequired' ? (
              <div style={styles.nicknameActions}>
                <button
                  type="button"
                  data-ui-sfx="close"
                  style={styles.nicknameCancel}
                  onClick={cancelDelete}
                  disabled={deleteStage === 'deleting' || reauthBusy}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  style={styles.dangerConfirmButton}
                  onClick={handleReauthAndRetry}
                  disabled={deleteStage === 'deleting' || reauthBusy}
                >
                  {reauthBusy ? t('settings.reauthBusy') : t('settings.reauthRetry')}
                </button>
              </div>
            ) : (
              <div style={styles.nicknameActions}>
                <button
                  type="button"
                  data-ui-sfx="close"
                  style={styles.nicknameCancel}
                  onClick={cancelDelete}
                  disabled={deleteStage === 'deleting'}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  data-ui-sfx="confirm"
                  style={styles.dangerConfirmButton}
                  onClick={runDelete}
                  disabled={deleteStage === 'deleting'}
                >
                  {deleteStage === 'deleting' ? t('settings.deleting') : t('settings.deletePermanent')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div style={styles.sectionLabel}>{t('settings.sound')}</div>
            {!guestSession && <p data-testid="settings-audio-session-note" style={styles.guestNote}>{t('settings.audioSessionOnly')}</p>}
            <VolumeRow
              id="settings-music-volume"
              label={t('settings.music')}
              description={t('settings.musicDesc')}
              value={audioVolumes.musicVolume}
              offLabel={t('settings.volumeOff')}
              onChange={setMusicVolume}
            />
            <VolumeRow
              id="settings-sfx-volume"
              label={t('settings.sfx')}
              description={t('settings.sfxDesc')}
              value={audioVolumes.sfxVolume}
              offLabel={t('settings.volumeOff')}
              onChange={setSfxVolume}
            />

            {!inGame && <>
            <div style={styles.sectionLabel}>{t('settings.profile')}</div>
            <button type="button" data-ui-sfx="open" style={styles.settingRow} onClick={openNicknameEditor} disabled={!!authUser && !remoteSettingsReady}>
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.nickname')}</strong>
                <span style={styles.rowDescription}>{(authUser ? getSavedNickname(authUser) || authUser.displayName : displayNickname(guestNickname)) || t('settings.notSet')}</span>
              </span>
              <span style={styles.arrow}>›</span>
            </button>
            </>}

            <div style={styles.sectionLabel}>{t('settings.gameEnv')}</div>
            {guestSession && <p data-testid="settings-guest-session-note" style={styles.guestNote}>{t('settings.guestSessionOnly')}</p>}
            {!inGame && <>
            <div style={styles.languageRow}>
              <strong style={{ ...styles.rowTitle, ...styles.segmentLabel }}>{t('settings.playerAppearance')}</strong>
              <div style={styles.languageChoices} role="group" aria-label={t('settings.playerAppearance')} aria-busy={appearanceBusy}>
                {APPEARANCE_OPTIONS.map((appearance) => {
                  const selected = (settings.playerAppearance ?? DEFAULT_APPEARANCE) === appearance
                  return (
                    <button key={appearance} type="button"
                      aria-pressed={selected}
                      style={styles.languageButton(selected)}
                      disabled={appearanceBusy || nicknameBusy}
                      onClick={() => selectAppearance(appearance)}>
                      {t(`settings.playerAppearance.${appearance}`)}
                    </button>
                  )
                })}
              </div>
            </div>
            {appearanceError && <p role="alert" style={styles.deleteErrorText}>{t('settings.playerAppearanceSaveFailed')}</p>}
            </>}
            <div style={styles.languageRow}>
              <span style={{ ...styles.rowText, ...styles.segmentLabel }}>
                <strong style={styles.rowTitle}>{t('settings.language')}</strong>
                <span style={styles.rowDescription}>{t('settings.languageDesc')}</span>
              </span>
              <div style={styles.languageChoices} role="group" aria-label={t('settings.languageAria')}>
                {LOCALE_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    lang={option.id}
                    aria-pressed={locale === option.id}
                    style={styles.languageButton(locale === option.id)}
                    onClick={() => setSettings((current) => ({ ...current, language: option.id }))}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              aria-label={settings.vibration ? t('settings.vibrationOff') : t('settings.vibrationOn')}
              style={styles.settingRow}
              data-ui-sfx={settings.vibration ? 'toggleOff' : 'toggleOn'}
              onClick={() => toggleSetting('vibration')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.vibration')}</strong>
                <span style={styles.rowDescription}>{t('settings.vibrationDesc')}</span>
              </span>
              <span data-panel-state={settings.vibration ? 'enabled' : 'disabled'} style={styles.toggleTrack(settings.vibration)}>
                <span style={styles.toggleKnob(settings.vibration)} />
              </span>
            </button>

            <button
              type="button"
              aria-label={settings.reducedEffects ? t('settings.reducedEffectsOff') : t('settings.reducedEffectsOn')}
              style={styles.settingRow}
              data-ui-sfx={settings.reducedEffects ? 'toggleOff' : 'toggleOn'}
              onClick={() => toggleSetting('reducedEffects')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.reducedEffects')}</strong>
                <span style={styles.rowDescription}>{t('settings.reducedEffectsDesc')}</span>
              </span>
              <span data-panel-state={settings.reducedEffects ? 'enabled' : 'disabled'} style={styles.toggleTrack(settings.reducedEffects)}>
                <span style={styles.toggleKnob(settings.reducedEffects)} />
              </span>
            </button>

            <button
              type="button"
              aria-label={settings.hitCameraShake ? t('settings.hitShakeOff') : t('settings.hitShakeOn')}
              style={styles.settingRow}
              data-ui-sfx={settings.hitCameraShake ? 'toggleOff' : 'toggleOn'}
              onClick={() => toggleSetting('hitCameraShake')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.hitShake')}</strong>
                <span style={styles.rowDescription}>{t('settings.hitShakeDesc')}</span>
              </span>
              <span data-panel-state={settings.hitCameraShake ? 'enabled' : 'disabled'} style={styles.toggleTrack(settings.hitCameraShake)}>
                <span style={styles.toggleKnob(settings.hitCameraShake)} />
              </span>
            </button>

            <button
              type="button"
              aria-label={settings.scientificNotation ? t('settings.scientificOff') : t('settings.scientificOn')}
              style={styles.settingRow}
              data-ui-sfx={settings.scientificNotation ? 'toggleOff' : 'toggleOn'}
              onClick={() => toggleSetting('scientificNotation')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.scientific')}</strong>
                <span style={styles.rowDescription}>{t('settings.scientificDesc')}</span>
              </span>
              <span data-panel-state={settings.scientificNotation ? 'enabled' : 'disabled'} style={styles.toggleTrack(settings.scientificNotation)}>
                <span style={styles.toggleKnob(settings.scientificNotation)} />
              </span>
            </button>

            <div style={styles.sectionLabel}>{t('settings.help')}</div>
            <button type="button" data-ui-sfx={controlsOpen ? 'close' : 'open'} style={styles.settingRow} onClick={() => setControlsOpen((v) => !v)}>
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('settings.controls')}</strong>
                <span style={styles.rowDescription}>{t('settings.controlsDesc')}</span>
              </span>
              <span style={styles.arrow}>{controlsOpen ? '⌃' : '›'}</span>
            </button>
            {controlsOpen && (
              <div style={styles.controlsPanel}>
                <p style={styles.controlLine}>{t('settings.control1')}</p>
                <p style={styles.controlLine}>{t('settings.control2')}</p>
                <p style={styles.controlLine}>{t('settings.control3')}</p>
              </div>
            )}

            <div style={styles.sectionLabel}>{t('settings.legal')}</div>
            <button
              type="button"
              style={styles.settingRow}
              data-ui-sfx={legalOpenId === 'terms' ? 'close' : 'open'}
              onClick={() => toggleLegal('terms')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('legal.terms.title', null, TERMS_TITLE)}</strong>
                <span style={styles.rowDescription}>{t('settings.viewFull')}</span>
              </span>
              <span style={styles.arrow}>{legalOpenId === 'terms' ? '⌃' : '›'}</span>
            </button>
            {legalOpenId === 'terms' && (
              <div style={styles.legalPanel}>
                <div style={styles.legalBody}>{t('legal.terms.text', null, TERMS_TEXT)}</div>
              </div>
            )}
            <button
              type="button"
              style={styles.settingRow}
              data-ui-sfx={legalOpenId === 'privacy' ? 'close' : 'open'}
              onClick={() => toggleLegal('privacy')}
            >
              <span style={styles.rowText}>
                <strong style={styles.rowTitle}>{t('legal.privacy.title', null, PRIVACY_TITLE)}</strong>
                <span style={styles.rowDescription}>{t('settings.viewFull')}</span>
              </span>
              <span style={styles.arrow}>{legalOpenId === 'privacy' ? '⌃' : '›'}</span>
            </button>
            {legalOpenId === 'privacy' && (
              <div style={styles.legalPanel}>
                <div style={styles.legalBody}>{t('legal.privacy.text', null, PRIVACY_TEXT)}</div>
              </div>
            )}

            {!inGame && <>
            <div style={styles.sectionLabel}>{t('settings.account')}</div>
            <button type="button" style={accountActionStyle(styles.logoutButton, !authUser?.uid || appearanceBusy || nicknameBusy)} onClick={handleLogout} disabled={!authUser?.uid || appearanceBusy || nicknameBusy}>
              {t('settings.logout')}
            </button>
            {logoutError && <p role="alert" style={styles.deleteErrorText}>{t('settings.logoutSaveFailed')}</p>}
            <button type="button" data-ui-sfx="open" style={accountActionStyle(styles.deleteAccountButton, !authUser?.uid || appearanceBusy || nicknameBusy)} onClick={openDeleteConfirm} disabled={!authUser?.uid || appearanceBusy || nicknameBusy}>
              {t('settings.deleteAccount')}
            </button>
            </>}
          </>
        )}
      </section>
    </div>
  )
}

function VolumeRow({ id, label, description, value, offLabel, onChange }) {
  const off = value <= 0
  return (
    <div style={styles.volumeRow}>
      <span style={styles.rowText}>
        <label htmlFor={id} style={styles.rowTitle}>{label}</label>
        <span style={styles.rowDescription}>{description}</span>
      </span>
      <div style={styles.volumeControl}>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={5}
          value={value}
          aria-valuetext={off ? offLabel : `${value}%`}
          style={styles.volumeSlider}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span data-testid={`${id}-value`} style={styles.volumeValue(off)}>{off ? offLabel : `${value}%`}</span>
      </div>
    </div>
  )
}

// 비활성 계정 버튼이 활성 빨간 버튼과 똑같이 보이면 게스트가 눌러도 반응 없는 버튼으로 느낀다.
function accountActionStyle(base, disabled) {
  return disabled
    ? { ...base, opacity: 0.42, filter: 'grayscale(0.85)', boxShadow: 'none', cursor: 'not-allowed' }
    : base
}

function isRemoteSettingsReady(authUser, settingsOwnerUid, progressStatus) {
  if (!settingsOwnerUid || settingsOwnerUid !== authUser?.uid) return false
  if (progressStatus !== 'ready' || !isFirebaseProgressHydrated(authUser)) return false
  return getFirebaseProgressRuntimeSnapshot().uid === settingsOwnerUid
}

const styles = {
  overlay: {
    position: 'absolute',
    inset: 0,
    zIndex: 40,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: uiType.family,
  },
  scrim: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 0,
    padding: 0,
    background: 'rgba(5,2,9,0.5)',
    backdropFilter: 'blur(2px)',
    cursor: 'pointer',
  },
  modal: {
    ...schoolPanel('dark'),
    position: 'relative',
    width: 'min(100% - 28px, 420px)',
    maxHeight: 'min(calc(100dvh - 28px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)), 620px)',
    overflowY: 'auto',
    padding: 14,
    borderTop: `6px solid ${panelTone.sky}`,
    boxSizing: 'border-box',
  },
  modalHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 9,
  },
  modalTitle: {
    margin: 0,
    fontSize: 20,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
  },
  closeButton: {
    width: 44,
    height: 44,
    display: 'grid',
    placeItems: 'center',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.paperLight,
    color: uiPalette.ink,
    fontSize: 20,
    fontWeight: uiType.weightHeavy,
    cursor: 'pointer',
  },
  sectionLabel: {
    margin: '11px 0 7px',
    color: panelTone.amber,
    fontSize: 12,
    fontWeight: uiType.weightStrong,
  },
  settingRow: {
    width: '100%',
    minHeight: 50,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '8px 10px',
    marginBottom: 7,
    border: uiBorders.strong,
    borderRadius: 8,
    background: `linear-gradient(180deg, ${panelTone.navy}, ${uiPalette.chalkboardDeep})`,
    color: uiPalette.paperLight,
    textAlign: 'left',
    cursor: 'pointer',
    boxShadow: uiShadows.pressSmall,
  },
  languageRow: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: '8px 10px',
    marginBottom: 7,
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.chalkboard,
    color: uiPalette.paperLight,
    boxSizing: 'border-box',
    boxShadow: uiShadows.pressSmall,
  },
  // 단추 묶음 옆 글자 칸: 기준 폭 0 → 단추 묶음이 먼저 제 폭을 갖고, 글자는 남는 폭을 쓴다(최소 = 가장 긴 낱말).
  segmentLabel: { flex: '1 1 0' },
  // 2026-12-22 UI 디버깅: 줄어들지 않는(0 0 auto) 묶음이라 344px 영어 「Simple/Standard/Detailed」가 칸 오른쪽 밖으로
  // 19px 넘쳤다 → 줄어들 수 있게 하고, 모자라면 단추를 다음 줄로 넘긴다(오른쪽 정렬 유지).
  languageChoices: {
    flex: '0 1 auto',
    minWidth: 0,
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 4,
  },
  // 언어·주인공 외형 단추. 2026-12-22 UI 디버깅: 34px 높이는 터치 44px 기준 미달이었다.
  languageButton: (active) => ({
    minWidth: 44,
    minHeight: 44,
    padding: '0 7px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: active ? panelTone.sky : uiPalette.paperLight,
    color: uiPalette.ink,
    fontSize: 11,
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    cursor: 'pointer',
  }),
  logoutButton: {
    ...schoolButton('danger'),
    width: '100%',
    minHeight: 44,
    marginBottom: 7,
    fontSize: 14,
  },
  deleteAccountButton: {
    ...schoolButton('danger'),
    width: '100%',
    minHeight: 44,
    marginBottom: 7,
    fontSize: 14,
    opacity: 0.9,
  },
  legalPanel: {
    margin: '1px 0 3px',
    padding: '9px 10px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.chalkboardDeep,
    boxShadow: uiShadows.pressSmall,
    maxHeight: 220,
    overflowY: 'auto',
  },
  legalBody: {
    whiteSpace: 'pre-wrap',
    margin: 0,
    color: uiPalette.mutedChalk,
    fontSize: 10.5,
    lineHeight: 1.45,
    fontWeight: 600,
  },
  volumeRow: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
    padding: '8px 10px',
    marginBottom: 7,
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.chalkboard,
    color: uiPalette.paperLight,
    boxSizing: 'border-box',
    boxShadow: uiShadows.pressSmall,
  },
  volumeControl: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 36 },
  // 모바일 손가락 기준: 트랙 영역 높이 36px, 가로는 남은 폭 전부.
  volumeSlider: { flex: '1 1 auto', minWidth: 0, height: 36, margin: 0, accentColor: panelTone.sky, cursor: 'pointer' },
  volumeValue: (off) => ({
    flex: '0 0 auto',
    minWidth: 40,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: uiType.weightStrong,
    color: off ? uiPalette.mutedChalk : uiPalette.paperLight,
  }),
  guestNote: {
    margin: '0 0 7px',
    padding: '6px 9px',
    border: `1px dashed ${panelTone.amber}`,
    borderRadius: 8,
    color: uiPalette.paperLight,
    fontSize: 11,
    lineHeight: 1.35,
    fontWeight: 800,
  },
  deletePanel: { display: 'flex', flexDirection: 'column', gap: 8 },
  deleteHeading: {
    margin: 0,
    fontSize: 15,
    lineHeight: 1.3,
    fontWeight: uiType.weightHeavy,
    color: uiPalette.paperLight,
  },
  deleteWarning: {
    margin: 0,
    color: uiPalette.warning,
    fontSize: 11.5,
    lineHeight: 1.4,
    fontWeight: 800,
  },
  deleteErrorText: {
    margin: 0,
    color: uiPalette.warning,
    fontSize: 11.5,
    lineHeight: 1.4,
    fontWeight: 900,
  },
  dangerConfirmButton: { ...schoolButton('danger'), flex: 1, minHeight: 44, fontSize: 14 },
  rowText: { minWidth: 0, display: 'block' },
  rowTitle: { display: 'block', fontSize: 13, lineHeight: 1.2, fontWeight: uiType.weightStrong },
  rowDescription: {
    display: 'block',
    marginTop: 3,
    color: uiPalette.mutedChalk,
    fontSize: 10,
    lineHeight: 1.25,
    fontWeight: 700,
  },
  toggleTrack: (enabled) => ({
    flex: '0 0 auto',
    width: 50,
    height: 28,
    padding: 3,
    border: uiBorders.strong,
    borderRadius: 999,
    background: enabled ? panelTone.green : panelTone.violet,
    boxSizing: 'border-box',
  }),
  toggleKnob: (enabled) => ({
    display: 'block',
    width: 18,
    height: 18,
    border: uiBorders.strong,
    borderRadius: '50%',
    background: uiPalette.paperLight,
    transform: enabled ? 'translateX(20px)' : 'translateX(0)',
    transition: 'transform 120ms ease',
  }),
  arrow: {
    flex: '0 0 auto',
    color: uiPalette.reward,
    fontSize: 25,
    lineHeight: 1,
    fontWeight: 1000,
  },
  controlsPanel: {
    margin: '1px 0 3px',
    padding: '9px 10px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.chalkboardDeep,
    boxShadow: uiShadows.pressSmall,
  },
  controlLine: {
    margin: '0 0 5px',
    color: uiPalette.paperLight,
    fontSize: 11,
    lineHeight: 1.35,
    fontWeight: 750,
  },
  nicknameForm: { display: 'flex', flexDirection: 'column', gap: 8 },
  nicknameLabel: { color: uiPalette.reward, fontSize: 12, lineHeight: 1, fontWeight: uiType.weightStrong },
  nicknameInput: {
    width: '100%',
    minHeight: 46,
    padding: '0 11px',
    border: uiBorders.strong,
    borderRadius: 8,
    background: uiPalette.paperLight,
    color: uiPalette.ink,
    fontSize: 17,
    lineHeight: 1,
    fontWeight: 900,
    outline: 'none',
    boxShadow: uiShadows.pressSmall,
    boxSizing: 'border-box',
  },
  nicknameHint: { minHeight: 30, margin: 0, color: '#c8c1d7', fontSize: 11, lineHeight: 1.35, fontWeight: 800 },
  nicknameError: { minHeight: 30, margin: 0, color: uiPalette.warning, fontSize: 11, lineHeight: 1.35, fontWeight: 900 },
  nicknameActions: { display: 'flex', gap: 8 },
  nicknameCancel: { ...schoolButton('paper'), flex: 1, minHeight: 44, fontSize: 15 },
  nicknameSave: { ...schoolButton('primary'), flex: 1, minHeight: 44, fontSize: 15 },
}
