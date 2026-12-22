// 띄어쓰기 없는 긴 한중일 글(일본어 「総合ランキング」 등)은 줄을 바꿀 자리가 없어 좁은 폰에서 낱말 중간이 꺾인다.
// 그런 글만 글씨를 한 단계 줄이려고 가려낸다. 띄어쓰기가 있는 한국어 제목과 글자 폭이 좁은 영어(Weekly)는 그대로다.
const WIDE_CHAR = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/

export function isLongUnspaced(text, minLength = 7) {
  return typeof text === 'string' && text.length >= minLength && !/\s/.test(text) && WIDE_CHAR.test(text)
}
