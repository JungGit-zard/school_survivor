// 약관·개인정보처리방침이 코드의 실제 수집 동작과 어긋나지 않도록 고정한다
// (2026-10-29 Terry: "방침에 적어라, 약관은 거짓없게").
// 수집 동작을 바꾸면 이 테스트와 legalDocuments.js / locales 의 문구를 함께 갱신한다.
import { describe, expect, it } from 'vitest'
import {
  EFFECTIVE_DATE,
  PRIVACY_EFFECTIVE_DATE,
  PRIVACY_TEXT,
  PRIVACY_VERSION,
  TERMS_TEXT,
  TERMS_VERSION,
} from './legalDocuments.js'
import en from './locales/en.js'
import ja from './locales/ja.js'

describe('legal documents truthfulness', () => {
  it('bumps both document versions so existing users are asked to consent again', () => {
    expect(TERMS_VERSION).toBeGreaterThanOrEqual(3)
    expect(PRIVACY_VERSION).toBeGreaterThanOrEqual(3)
    // Terms text unchanged since 10-29. 2026-12-12: privacy-only access-log disclosure update
    // (stage entry / internal-test mark); versions unchanged.
    expect(EFFECTIVE_DATE).toBe('2026년 10월 29일')
    expect(PRIVACY_EFFECTIVE_DATE).toBe('2026년 12월 12일')
    expect(TERMS_TEXT).toContain('시행일: 2026년 10월 29일')
    expect(PRIVACY_TEXT).toContain('시행일: 2026년 12월 12일')
  })

  it('no longer claims that email addresses are not stored', () => {
    // firebaseAdminVisitors.js stores the verified Google email in adminVisitors/{uid}.
    expect(PRIVACY_TEXT).not.toContain('이메일 주소 자체를 게임 데이터베이스에 저장하지 않습니다')
    expect(PRIVACY_TEXT).toContain('Google 로그인 이용자는 이메일 주소도 함께 기록합니다')
    expect(en['legal.privacy.text']).not.toMatch(/email address and profile photo URL themselves are not stored/)
    expect(ja['legal.privacy.text']).not.toContain('メールアドレスとプロフィール写真URL自体はゲームのデータベースに保存しません')
  })

  it('discloses every processor and data flow the code actually uses', () => {
    for (const text of [PRIVACY_TEXT, en['legal.privacy.text'], ja['legal.privacy.text']]) {
      expect(text).toContain('Cloudflare')
      expect(text).toContain('Google Analytics for Firebase')
      expect(text).toContain('Firebase Realtime Database')
      expect(text).toContain('music.escapezombie.com')
      expect(text).toContain('asia-southeast1')
      // The project uses Realtime Database only; Firestore is never initialized.
      expect(text).not.toContain('Firestore')
    }
    expect(PRIVACY_TEXT).toContain('접속 기록')
    expect(PRIVACY_TEXT).toContain('게스트')
    expect(PRIVACY_TEXT).toContain('게시판')
  })

  it('does not deny advertising-ID collection while the Android shell bundles firebase-analytics', () => {
    expect(PRIVACY_TEXT).not.toMatch(/광고 식별자를 수집하지 않습니다/)
    expect(PRIVACY_TEXT).toContain('광고 ID가 수집될 수 있습니다')
    expect(en['legal.privacy.text']).not.toMatch(/or advertising identifiers\./)
    expect(ja['legal.privacy.text']).not.toMatch(/広告識別子を収集しません/)
  })

  it('does not promise ranking deletion that account deletion cannot perform', () => {
    // accountDeletion.js only reaches the current daily/weekly buckets and the all-time boards.
    expect(TERMS_TEXT).not.toContain('계정을 삭제하면 진행 기록, 게임 내 재화, 랭킹 기록이 함께 삭제되며')
    expect(PRIVACY_TEXT).not.toContain('진행 기록과 랭킹 기록을 지체 없이 삭제합니다')
    expect(PRIVACY_TEXT).toContain('이미 지난 기간의 일간·주간 랭킹 기록은 계정 삭제로 자동 삭제되지 않습니다')
  })

  it('states that guests can play and every run reaches the ranking', () => {
    expect(TERMS_TEXT).not.toContain('게임은 Google 계정 로그인으로 이용합니다.')
    expect(TERMS_TEXT).toContain('로그인하지 않고 게스트로 이용할 수 있습니다')
    expect(TERMS_TEXT).toContain('0점 판을 포함해')
  })

  it('discloses that Google sign-in stays in the browser (IndexedDB) instead of claiming memory-only', () => {
    // firebaseAuth.js keeps the game's Google session in Firebase's IndexedDB store (Terry 2026-11-08).
    expect(PRIVACY_TEXT).not.toContain('메모리에만 유지하며 기기 저장소에 남기지 않습니다')
    expect(PRIVACY_TEXT).not.toContain('기기 저장소에 남기지 않고 메모리에만 유지합니다')
    expect(PRIVACY_TEXT).toContain('Firebase Authentication이 브라우저 저장소(IndexedDB)에 저장하므로')
    expect(en['legal.privacy.text']).not.toContain('kept only in memory and is not left in device storage')
    expect(en['legal.privacy.text']).toContain('stored by Firebase Authentication in browser storage (IndexedDB)')
    expect(ja['legal.privacy.text']).not.toContain('端末のストレージには残しません')
    expect(ja['legal.privacy.text']).not.toContain('端末のストレージに残さず')
    expect(ja['legal.privacy.text']).toContain('ブラウザのストレージ（IndexedDB）に保存するため')
  })

  it('discloses the stage-entry time and the internal-test marker on the access log (2026-12-11)', () => {
    // The access log stores lastStageEnteredAt and internal:true; the IP is only compared at the edge.
    expect(PRIVACY_TEXT).toContain('최근 스테이지 진입 시각')
    expect(PRIVACY_TEXT).toContain('"내부 테스트" 표시')
    expect(PRIVACY_TEXT).toContain('그 IP 주소는 저장하지 않습니다')
    expect(en['legal.privacy.text']).toContain('most recent stage entry time')
    expect(en['legal.privacy.text']).toContain('that IP address is not stored')
    expect(ja['legal.privacy.text']).toContain('最新ステージ進入日時')
    expect(ja['legal.privacy.text']).toContain('そのIPアドレスは保存しません')
    // The stamp is written on stage entry, not on every visit; the mark covers automation + manual marking.
    expect(PRIVACY_TEXT).toContain('스테이지에 들어가면 최근 스테이지 진입 시각도 기록합니다')
    expect(PRIVACY_TEXT).not.toContain('최근 접속 시각, 최근 스테이지 진입 시각을 기록합니다')
    expect(PRIVACY_TEXT).toContain('자동화 프로그램으로 조작되는 것으로 보이는 브라우저')
    expect(PRIVACY_TEXT).toContain('이 표시를 직접 붙이거나 지울 수 있습니다')
    expect(en['legal.privacy.text']).toContain('When you enter a stage, the most recent stage entry time is also recorded.')
    expect(en['legal.privacy.text']).toContain('controlled by automation software')
    expect(en['legal.privacy.text']).toContain('add or remove this mark by hand')
    expect(ja['legal.privacy.text']).toContain('ステージに入ると、最新ステージ進入日時も記録します')
    expect(ja['legal.privacy.text']).toContain('自動化ソフトウェアで操作されているとみられるブラウザ')
    expect(ja['legal.privacy.text']).toContain('手動で付けたり外したりできます')
  })

  it('lists the edge operator-test check under the Cloudflare processor entry (section 6)', () => {
    const cloudflareEntry = (text, start) => text.slice(text.indexOf(start), text.indexOf(start) + 600)
    expect(cloudflareEntry(PRIVACY_TEXT, '나. Cloudflare, Inc.')).toContain('운영자 테스트 접속인지 확인(IP 주소는 저장하지 않음)')
    expect(cloudflareEntry(en['legal.privacy.text'], 'Cloudflare, Inc.')).toContain('checking whether a visit is an operator test')
    expect(cloudflareEntry(ja['legal.privacy.text'], 'Cloudflare, Inc.')).toContain('運営者のテストアクセスかどうかを確認すること')
  })

  it('keeps the English and Japanese documents on the same effective date', () => {
    expect(en['legal.terms.text']).toContain('Effective date: October 29, 2026')
    expect(en['legal.privacy.text']).toContain('Effective date: December 12, 2026')
    expect(ja['legal.terms.text']).toContain('施行日: 2026年10月29日')
    expect(ja['legal.privacy.text']).toContain('施行日: 2026年12月12日')
  })
})
