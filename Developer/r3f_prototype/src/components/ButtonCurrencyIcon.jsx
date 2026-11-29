// 의상 화폐 "단추" 아이콘(옷장·HUD·결과창 공용). 둥근 단추 + 구멍 4개.
export default function ButtonCurrencyIcon({ size = 14, style }) {
  return (
    <svg aria-hidden="true" data-button-currency-icon width={size} height={size} viewBox="0 0 16 16" style={{ flexShrink: 0, verticalAlign: '-2px', ...style }}>
      <circle cx="8" cy="8" r="7" fill="#e0788f" stroke="#7a2d45" strokeWidth="1.4" />
      <circle cx="8" cy="8" r="4.6" fill="none" stroke="#b9506a" strokeWidth="1" />
      <circle cx="6.3" cy="6.3" r="1" fill="#5a1d31" />
      <circle cx="9.7" cy="6.3" r="1" fill="#5a1d31" />
      <circle cx="6.3" cy="9.7" r="1" fill="#5a1d31" />
      <circle cx="9.7" cy="9.7" r="1" fill="#5a1d31" />
    </svg>
  )
}
