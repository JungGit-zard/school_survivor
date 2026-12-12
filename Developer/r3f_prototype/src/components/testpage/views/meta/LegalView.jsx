// 설정의 약관·개인정보 전문(P4, mt-legal). 설정 창(계정 삭제가 있는 창)은 띄우지 않고 글만 보여 준다.
import { PRIVACY_TITLE, PRIVACY_TEXT, TERMS_TITLE, TERMS_TEXT } from '../../../../lib/legalDocuments.js'
import { viewStyles as s } from './viewStyles.js'

const DOCS = { terms: [TERMS_TITLE, TERMS_TEXT], privacy: [PRIVACY_TITLE, PRIVACY_TEXT] }

export default function LegalView({ doc = 'terms' }) {
  const [title, text] = DOCS[doc] ?? DOCS.terms
  return (
    <main style={s.page} data-testid="test-legal-view">
      <h1 style={s.title}>{title}</h1>
      <pre style={s.longText}>{text}</pre>
    </main>
  )
}
