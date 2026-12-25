import { describe, expect, it } from 'vitest'
import { buildCdpCheckReport, normalizeCdpEndpoint } from '../../scripts/lib/boss-crawl/cdp'

describe('CDP 采集自检', () => {
  it('只接受本机 CDP 地址', () => {
    expect(normalizeCdpEndpoint()).toBe('http://127.0.0.1:9222')
    expect(normalizeCdpEndpoint('http://localhost:9222/')).toBe('http://localhost:9222')
    expect(() => normalizeCdpEndpoint('http://192.168.1.10:9222')).toThrow('CDP 只允许连接本机 Chrome')
    expect(() => normalizeCdpEndpoint('ftp://127.0.0.1:9222')).toThrow('CDP 地址仅支持')
  })

  it('连接失败时不再检查登录态', () => {
    const report = buildCdpCheckReport({ connectError: 'connection refused' })
    expect(report.ok).toBe(false)
    expect(report.items).toHaveLength(1)
    expect(report.items[0]).toMatchObject({ name: 'cdp', ok: false })
  })

  it('已连接且登录时通过', () => {
    const report = buildCdpCheckReport({
      loginSignal: { kind: 'ok', reason: null },
      cardCount: 12
    })
    expect(report).toMatchObject({ ok: true, cardCount: 12 })
    expect(report.items.map((item) => item.name)).toEqual(['cdp', 'boss_login'])
  })

  it('未登录或风控时失败', () => {
    expect(buildCdpCheckReport({ loginSignal: { kind: 'login', reason: 'login_wall' } }).ok).toBe(false)
    expect(buildCdpCheckReport({ loginSignal: { kind: 'risk', reason: 'risk_url' } }).ok).toBe(false)
  })
})
