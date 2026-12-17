import lockSpinUrl from '../assets/lobby_places/lock_spin.webp'

// 로비 잠긴 카드의 자물쇠. StageLock.jsx의 3D 모델을 24장(반 바퀴, 앞뒤가 같은 모양)으로 구운 띠를 CSS로 넘긴다.
// 잠긴 카드마다 WebGL 캔버스를 하나씩 쓰던 것을 없앤다(처음 시작한 사람은 8개 → 1개). 한 바퀴 3초는 3D와 같다.
// 모델을 바꾸면 scripts/lobby_places 로 다시 굽는다. 미션센터 등은 계속 3D StageLockPreview를 쓴다.
export const LOCK_SPIN_FRAMES = 24

export default function StageLockSprite({ width = 40, ariaLabel = '잠긴 스테이지 3D 자물쇠', testId = 'stage-lock-preview', className }) {
  const height = Math.round(width * 1.2)
  return (
    <span role="img" aria-label={ariaLabel} data-testid={testId} className={className} style={{ display: 'block', width, height, overflow: 'hidden', pointerEvents: 'none' }}>
      <span
        className="lobby-anim"
        style={{
          display: 'block', width: width * LOCK_SPIN_FRAMES, height,
          backgroundImage: `url("${lockSpinUrl}")`, backgroundSize: '100% 100%',
          animation: `lobbyLockSpin 1500ms steps(${LOCK_SPIN_FRAMES}) infinite`,
        }}
      />
    </span>
  )
}
