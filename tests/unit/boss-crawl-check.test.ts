import { describe, expect, it } from 'vitest'
import { buildCheckReport, parseVbcliStatus } from '../../scripts/lib/boss-crawl/check'

describe('vbcli status 解析', () => {
  it('解析真实表格输出中的 daemon 与 connected+ready 扩展', () => {
    const raw = [
      'vbcli daemon 2.5.0  at 127.0.0.1:15000',
      '',
      'contexts (1 connected, 1 ready):',
      '',
      '  contextId                   remoteIp          clientName          connected enc ready domain',
      '  ---------------------------- ------------------ -------------------- ---------- --- ----- ------',
      '  yvr9n2pc                    ::1               vagent-bridge       yes       no  yes   user'
    ].join('\n')
    expect(parseVbcliStatus(raw)).toEqual({
      daemonRunning: true,
      extensionConnected: true,
      extensionReady: true,
      domain: 'user',
      contextId: 'yvr9n2pc'
    })
  })

  it('扩展未连接时 connected/ready 为 false', () => {
    const raw = [
      'vbcli daemon 2.5.0  at 127.0.0.1:15000',
      '',
      'no extensions connected'
    ].join('\n')
    expect(parseVbcliStatus(raw)).toEqual({
      daemonRunning: true,
      extensionConnected: false,
      extensionReady: false,
      domain: null,
      contextId: null
    })
  })

  it('兼容 JSON 格式状态输出', () => {
    expect(parseVbcliStatus('{"ok":true,"data":{"ready":true}}')).toMatchObject({
      daemonRunning: true,
      extensionConnected: true,
      extensionReady: true
    })
  })

  it('未运行时 daemonRunning 为 false', () => {
    expect(parseVbcliStatus('{ "ok": false, "daemonRunning": false }').daemonRunning).toBe(false)
  })
})

describe('自检报告组装', () => {
  const readyStatus = parseVbcliStatus(
    'vbcli daemon 2.5.0 at 127.0.0.1:15000\n  yvr9n2pc ::1 vagent-bridge yes no yes user'
  )

  it('全部通过时 ok 为 true 且包含四项', () => {
    const report = buildCheckReport({
      status: readyStatus,
      loginSignal: { kind: 'ok', reason: null },
      cardCount: 15
    })
    expect(report.ok).toBe(true)
    expect(report.items.map((item) => item.name)).toEqual(['vbcli', 'daemon', 'extension', 'boss_login'])
    expect(report.items.every((item) => item.ok)).toBe(true)
    expect(report.cardCount).toBe(15)
  })

  it('扩展未连接时 ok 为 false 并给出提示', () => {
    const report = buildCheckReport({
      status: parseVbcliStatus('vbcli daemon 2.5.0 at 127.0.0.1:15000\nno extensions connected')
    })
    expect(report.ok).toBe(false)
    expect(report.items.find((item) => item.name === 'extension')?.ok).toBe(false)
  })

  it('登录墙与风控均判定为未通过', () => {
    expect(buildCheckReport({
      status: readyStatus,
      loginSignal: { kind: 'login', reason: 'login_wall' }
    }).ok).toBe(false)
    expect(buildCheckReport({
      status: readyStatus,
      loginSignal: { kind: 'risk', reason: 'risk_text' }
    }).ok).toBe(false)
  })

  it('已登录但无匹配结果视为通过', () => {
    const report = buildCheckReport({
      status: readyStatus,
      loginSignal: { kind: 'empty', reason: 'empty_results' }
    })
    expect(report.ok).toBe(true)
    expect(report.items.find((item) => item.name === 'boss_login')?.detail).toContain('已登录')
  })

  it('vbcli 不可用时不误报扩展状态', () => {
    const report = buildCheckReport({
      status: parseVbcliStatus(''),
      vbcliError: 'vbcli 执行失败'
    })
    expect(report.ok).toBe(false)
    expect(report.items.find((item) => item.name === 'vbcli')?.ok).toBe(false)
  })
})
