import { describe, expect, it } from 'vitest'
import { nextScheduleDelayMs, parseScheduleOptions, parseSchedulerConfig } from '../../scripts/lib/boss-crawl/schedule'

describe('BOSS 定时采集计划', () => {
  it('解析按间隔与每日时间', () => {
    expect(parseScheduleOptions(['--every', '60'])).toEqual({ kind: 'every', minutes: 60 })
    expect(parseScheduleOptions(['--at=09:30'])).toEqual({ kind: 'at', hour: 9, minute: 30 })
    expect(() => parseScheduleOptions(['--every', '0'])).toThrow('--every')
    expect(() => parseScheduleOptions(['--at', '25:00'])).toThrow('超出范围')
    expect(() => parseScheduleOptions([])).toThrow('请提供定时参数')
  })

  it('计算下一次每日执行时间', () => {
    const morning = new Date(2026, 11, 25, 8, 0, 0)
    expect(nextScheduleDelayMs(morning, { kind: 'at', hour: 9, minute: 30 })).toBe(90 * 60_000)
    const evening = new Date(2026, 11, 25, 10, 0, 0)
    expect(nextScheduleDelayMs(evening, { kind: 'at', hour: 9, minute: 30 })).toBe(23.5 * 60 * 60_000)
  })

  it('调度默认只采集上海，也允许显式覆盖城市', () => {
    expect(parseSchedulerConfig(['--confirm', 'true']).crawlerArgs).toContain('--city')
    expect(parseSchedulerConfig(['--confirm', 'true']).crawlerArgs).toContain('上海')
    const custom = parseSchedulerConfig(['--confirm', 'true', '--city', '北京'])
    expect(custom.crawlerArgs.slice(custom.crawlerArgs.indexOf('--city'), custom.crawlerArgs.indexOf('--city') + 2))
      .toEqual(['--city', '北京'])
  })
})
