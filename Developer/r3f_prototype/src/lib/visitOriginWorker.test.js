// @vitest-environment node
// public/_worker.js GET /__/visit-origin: answers only { internal }, never the IP (2026-12-11).
import { describe, expect, it, vi } from 'vitest'
import worker from '../../public/_worker.js'

const ask = (ip, internalIps) => worker.fetch(
  new Request('https://escapezombie.com/__/visit-origin', { headers: ip ? { 'CF-Connecting-IP': ip } : {} }),
  { INTERNAL_IPS: internalIps, ASSETS: { fetch: vi.fn() } },
)
const isInternal = async (ip, list) => (await (await ask(ip, list)).json()).internal

describe('/__/visit-origin', () => {
  it('says internal only for an IP on the secret list, trimming entries, without echoing it', async () => {
    const response = await ask('203.0.113.7', ' 198.51.100.1 , 203.0.113.7 ')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ internal: true })
    expect(text).not.toContain('203.0.113.7')
  })

  it('matches IPv4 exactly (no accidental prefix match)', async () => {
    expect(await isInternal('203.0.113.7', '203.0.113.7')).toBe(true)
    expect(await isInternal('203.0.113.70', '203.0.113.7')).toBe(false)
  })

  it('matches IPv6 exactly regardless of letter case', async () => {
    expect(await isInternal('2001:DB8:1:2::ABCD', '2001:db8:1:2::abcd')).toBe(true)
    expect(await isInternal('2001:db8:1:2::abcd', '2001:DB8:1:2::ABCD')).toBe(true)
  })

  it('matches an IPv6 prefix entry ending in * and rejects other prefixes', async () => {
    expect(await isInternal('2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:DB8:1:2:*')).toBe(true)
    expect(await isInternal('2001:db8:1:3:aaaa:bbbb:cccc:dddd', '2001:db8:1:2:*')).toBe(false)
  })

  it.each([
    ['bare *', '*'],
    ['spaced *', ' * , '],
    ['double *', '**'],
  ])('ignores a %s entry so a config slip never marks everyone internal', async (_, list) => {
    expect(await isInternal('203.0.113.7', list)).toBe(false)
    expect(await isInternal('2001:db8::1', list)).toBe(false)
  })

  it.each([
    ['unlisted IP', '192.0.2.9', '203.0.113.7'],
    ['missing secret', '203.0.113.7', undefined],
    ['empty secret', '203.0.113.7', ''],
    ['blank entries', '203.0.113.7', ' , '],
    ['missing header', '', '203.0.113.7'],
  ])('says not internal for %s', async (_, ip, list) => {
    expect(await isInternal(ip, list)).toBe(false)
  })
})
