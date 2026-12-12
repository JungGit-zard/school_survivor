// 레이서 단독 실행(P4, c-racer-gym / c-racer-bike). 게임과 같은 임베드 주소로 띄운다. 레이서가 도는 동안
// 게임 음악은 설계대로 잠시 멈췄다가(11-22 결정) 닫으면 다시 나온다. 처치 수는 아무 데도 더하지 않는다.
import SlteraRunOverlay, { SLTERA_RUN_SRC } from '../../../SlteraRunOverlay.jsx'
import { STAGE7_RIDE_RACER_SRC } from '../../../NikuoCut.jsx'

export const RACER_SRCS = Object.freeze({ gym: SLTERA_RUN_SRC, bike: STAGE7_RIDE_RACER_SRC })

export default function RacerView({ which = 'gym', onClose }) {
  return <SlteraRunOverlay src={RACER_SRCS[which] ?? SLTERA_RUN_SRC} onExit={() => onClose?.()} />
}
