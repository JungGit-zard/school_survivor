// T3 (테스트 페이지 P0): /test 주소는 완전한 프로덕션 설정에서도 GA4를 켜지 않는다. / 는 그대로(회귀 없음).
import { describe, expect, it } from 'vitest'
import { isAnalyticsEnabled } from './analytics.js'

const ENV = {
  MODE: 'production',
  DEV: false,
  VITE_FIREBASE_API_KEY: 'k',
  VITE_FIREBASE_AUTH_DOMAIN: 'd',
  VITE_FIREBASE_PROJECT_ID: 'p',
  VITE_FIREBASE_APP_ID: 'a',
  VITE_FIREBASE_MEASUREMENT_ID: 'G-TEST',
}
const at = (pathname) => ({ location: { protocol: 'https:', hostname: 'escapezombie.com', pathname } })

describe('analytics in the test session', () => {
  it('is off on https://escapezombie.com/test and /test/, still on for / and /testing', () => {
    expect(isAnalyticsEnabled(ENV, at('/test'))).toBe(false)
    expect(isAnalyticsEnabled(ENV, at('/test/'))).toBe(false)
    expect(isAnalyticsEnabled(ENV, at('/'))).toBe(true)
    expect(isAnalyticsEnabled(ENV, at('/testing'))).toBe(true)
  })
})
