// DEV 전용 ?qaBeachRide=1 — 실제 스테이지 탈출 뒤 마을 해변 바이크 구간을 켜는 URL 플래그(프로덕션에서는 늘 false).
import { describe, expect, it } from 'vitest'
import { readQaBeachRideRequest } from './qaSandbox.js'

const DEV = { DEV: true, PROD: false }

describe('readQaBeachRideRequest', () => {
  it('is true only for ?qaBeachRide=1 in a DEV build', () => {
    expect(readQaBeachRideRequest('?qaBeachRide=1', DEV)).toBe(true)
    expect(readQaBeachRideRequest('?lang=ko&qaBeachRide=1', DEV)).toBe(true)
    expect(readQaBeachRideRequest('?qaBeachRide=0', DEV)).toBe(false)
    expect(readQaBeachRideRequest('?qaStage6Ride=1', DEV)).toBe(false)
    expect(readQaBeachRideRequest('', DEV)).toBe(false)
  })

  it('never turns on in a production build', () => {
    expect(readQaBeachRideRequest('?qaBeachRide=1', { DEV: false, PROD: true })).toBe(false)
    expect(readQaBeachRideRequest('?qaBeachRide=1', { DEV: true, PROD: true })).toBe(false)
  })
})
