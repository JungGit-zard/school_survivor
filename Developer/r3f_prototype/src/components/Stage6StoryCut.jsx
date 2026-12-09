import { useCallback, useEffect, useRef, useState } from 'react'
import { emitUiSfx } from '../lib/uiSfx.js'
import { playDialogueVoice, stopDialogueVoice } from '../lib/dialogueVoice.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'
import { useT } from '../lib/i18n.js'
import { uiPalette } from '../lib/uiStyle.js'
import { playerPos } from '../lib/refs.js'
import {
  STAGE6_STORY_BEAT_LINES,
  STAGE6_STORY_LINES,
  endStage6Story,
  getStage6StoryAutoBeatDuration,
  getStage6StoryNextAutoBeat,
  getStage6StoryNextBeatOnTap,
  markStage6StorySeen,
  setStage6StoryBeat,
  startStage6Story,
} from '../lib/stage6StoryScene.js'
import rosariIntroPortraitSrc from '../assets/character/rosari_intro.jpg'

// Stage 6 탈출 뒤 스토리 컷의 대사 층(Terry 2026-12-07, 구출 장면 개편 12-09). 3D 장면은 components/expansion/Stage6StoryScene.jsx.
// - UI는 니쿠오 컷·1부 엔딩과 같은 대사 상자(HUD가 nikuoCutDialogueStyles를 넘긴다). 다만 장면이 보이도록
//   화면을 어둡게 덮지 않고 상자를 아래에 둔다(카메라는 옆으로 미끄러지기만, 줌 그대로).
// - 박자: threat(대사 없음) → scream(로자리 「아아악!!!」) → reveal(대사 없음, 카메라가 학생에게) →
//   rush(??? 「위험해! 어서 피해!」) — 여기까지 자동, 탭하면 싸움을 건너뛴다 → ask(??? 「괜찮아?」, 탭) →
//   leave(학생이 뛰어 나간다, 상자 없음, 자동/탭) → thought(로자리 생각 (저 학생은 누구지?), 탭) → 끝.
//   건너뛰기는 언제나 컷 전체를 끝낸다.
// - 끝날 때 한 번 markStage6StorySeen()(한 번만 보기 표시, 저장 요청 없음) → onFinish(HUD가 1부 엔딩 컷으로 잇는다).
// - BGM은 건드리지 않는다(로자리 줄은 다른 컷처럼 주인공 목소리만 얹는다. 비명은 다급한 목소리).
export default function Stage6StoryCut({ onFinish, dialogueStyles: ds }) {
  const t = useT()
  const [beat, setBeat] = useState('threat')
  const doneRef = useRef(false)

  useEffect(() => {
    startStage6Story({ anchorX: playerPos.x, anchorZ: playerPos.z })
    return () => endStage6Story()
  }, [])

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    setBeat('done')
    markStage6StorySeen()
    endStage6Story()
    onFinish?.()
  }, [onFinish])

  const goTo = useCallback((next) => {
    if (!next) return
    setStage6StoryBeat(next)
    setBeat(next)
  }, [])

  // 자동 박자(threat·scream·reveal·rush·leave)는 시간이 되면 저절로 다음 박자로 넘어간다.
  useEffect(() => {
    const duration = getStage6StoryAutoBeatDuration(beat)
    if (duration == null) return undefined
    const id = setTimeout(() => goTo(getStage6StoryNextAutoBeat(beat)), duration)
    return () => clearTimeout(id)
  }, [beat, goTo])

  const lineKey = STAGE6_STORY_BEAT_LINES[beat]
  const line = lineKey ? STAGE6_STORY_LINES[lineKey] : null
  const isRosari = line?.speaker === 'rosari'

  useEffect(() => {
    if (!line || line.speaker !== 'rosari') return undefined
    playDialogueVoice(getDialogueText(line.id), line.thought ? 'protagonistIntro' : 'protagonistUrgent', { volume: 1 })
    return () => stopDialogueVoice()
  }, [line])

  if (beat === 'done') return null
  return (
    <div
      data-testid="stage6-story-catcher"
      data-beat={beat}
      style={{ ...ds.catcher, ...styles.catcher }}
      onPointerDown={() => {
        emitUiSfx('advance')
        const next = getStage6StoryNextBeatOnTap(beat)
        if (next) goTo(next)
        else finish()
      }}
    >
      <button
        type="button"
        data-testid="stage6-story-skip"
        data-ui-sfx="close"
        style={ds.skipButton}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={finish}
      >
        {t('hud.skipIntro')}
      </button>
      {line && (
        <div style={{ ...ds.box, ...styles.box }} role="dialog" aria-modal="true" aria-label={t('hud.stage6Story.aria')}>
          <div style={ds.row}>
            <div style={ds.portraitFrame}>
              {isRosari ? (
                <img data-testid="stage6-story-portrait" data-speaker="rosari" src={rosariIntroPortraitSrc} alt={t('hud.introPortraitAlt')} draggable={false} style={ds.portrait} />
              ) : (
                // 정체를 숨긴 학생: 사진 대신 실루엣 물음표(노란 머리 색).
                <div data-testid="stage6-story-portrait" data-speaker="stranger" role="img" aria-label={t('hud.stage6Story.strangerPortraitAlt')} style={styles.strangerPortrait}>?</div>
              )}
            </div>
            <div style={styles.textColumn}>
              <div data-testid="stage6-story-speaker" style={styles.speaker}>
                {t(isRosari ? 'hud.stage6Story.rosariName' : 'hud.stage6Story.strangerName')}
              </div>
              <div
                data-testid="stage6-story-line"
                data-thought={line.thought ? 'true' : undefined}
                style={{ ...ds.line, flex: 'none', ...(line.thought ? styles.thought : null) }}
                aria-live="polite"
              >
                {getDialogueText(line.id)}
              </div>
            </div>
          </div>
          <div style={ds.hint}>{t('hud.tapToContinue')}</div>
        </div>
      )}
    </div>
  )
}

const styles = {
  // 싸움이 보이게: 딤 없이 투명, 상자는 아래쪽.
  catcher: {
    background: 'transparent',
    alignItems: 'flex-end',
    paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))',
  },
  box: { textAlign: 'left' },
  textColumn: { flex: '1 1 140px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 },
  speaker: {
    color: uiPalette.reward,
    fontSize: 14,
    fontWeight: 900,
    letterSpacing: 0.5,
  },
  // 속생각: 괄호 + 기울임 + 조금 흐리게.
  thought: { fontStyle: 'italic', opacity: 0.86 },
  strangerPortrait: {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(180deg, #2a3350, #11141f)',
    color: '#f6cf36',
    fontSize: 56,
    fontWeight: 900,
    textShadow: '0 3px 0 rgba(0,0,0,0.6)',
    userSelect: 'none',
  },
}
