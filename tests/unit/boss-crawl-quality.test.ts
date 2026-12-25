import { describe, expect, it } from 'vitest'
import { BOSS_DEFAULT_KEYWORDS, parseBossKeywords } from '../../scripts/lib/boss-crawl/keywords'
import {
  assessJobQuality,
  couldPassJobQuality,
  isDefinitiveQualityRejection,
  isRecruiterActiveWithin
} from '../../scripts/lib/boss-crawl/quality'
import { parseBossCliArgs, resolveEffectiveBossLimit } from '../../scripts/lib/boss-crawl/query'
import { remainingQuota } from '../../scripts/lib/boss-crawl/state'
import type { CrawlState } from '../../scripts/lib/boss-crawl/state'
import {
  allocateKeywordLimit,
  parseCrawlerEnvelope,
  parseSchedulerConfig
} from '../../scripts/lib/boss-crawl/schedule'

const now = new Date('2026-12-25T00:00:00.000Z')

describe('BOSS 岗位质量过滤', () => {
  it('招聘者 3 日内活跃才算可沟通，明确更久或未知均拒绝', () => {
    for (const label of ['在线', '刚刚活跃', '今日活跃', '昨日活跃', '1日内活跃', '3日内活跃']) {
      expect(isRecruiterActiveWithin(label, 3)).toBe(true)
    }
    for (const label of ['本周活跃', '本月活跃', '半年前活跃', '4日内活跃', '', null, undefined]) {
      expect(isRecruiterActiveWithin(label, 3)).toBe(false)
    }
  })

  it('只保留一周内发布或 30 天内明确发布日期的岗位', () => {
    expect(assessJobQuality({ publishStatus: 'new', hrActiveLabel: '今日活跃' }, now)).toMatchObject({ ok: true })
    expect(assessJobQuality({
      publishStatus: 'recruiting',
      postedAt: '2026-12-01T00:00:00.000Z',
      hrActiveLabel: '刚刚活跃'
    }, now)).toMatchObject({ ok: true })
    expect(assessJobQuality({
      publishStatus: 'unknown',
      postedAt: '2026-11-24T00:00:00.000Z',
      hrActiveLabel: '在线'
    }, now)).toMatchObject({ ok: false, reason: 'publish_too_old' })
    expect(assessJobQuality({ publishStatus: 'unknown', hrActiveLabel: '在线' }, now)).toMatchObject({
      ok: false,
      reason: 'publish_unknown'
    })
    expect(assessJobQuality({ publishStatus: 'recruiting', hrActiveLabel: '在线' }, now)).toMatchObject({
      ok: false,
      reason: 'publish_too_old'
    })
    expect(assessJobQuality({ publishStatus: 'new', hrActiveLabel: '本周活跃' }, now)).toMatchObject({
      ok: false,
      reason: 'recruiter_inactive'
    })
    expect(assessJobQuality({ publishStatus: 'new', hrActiveLabel: null }, now)).toMatchObject({
      ok: false,
      reason: 'recruiter_unknown'
    })
  })

  it('仅明确过期或不活跃的淘汰结果写入去重账本，未知字段保留重试机会', () => {
    expect(isDefinitiveQualityRejection('publish_too_old')).toBe(true)
    expect(isDefinitiveQualityRejection('recruiter_inactive')).toBe(true)
    expect(isDefinitiveQualityRejection('publish_unknown')).toBe(false)
    expect(isDefinitiveQualityRejection('recruiter_unknown')).toBe(false)
    expect(isDefinitiveQualityRejection(null)).toBe(false)
  })

  it('从原始文本兜底读取发布与活跃状态，预过滤放行未知字段但拦截明确不合格项', () => {
    expect(assessJobQuality({ rawText: '前端工程师；最新；刚刚活跃' }, now)).toMatchObject({ ok: true })
    expect(assessJobQuality({ rawText: '前端工程师；一月前发布' }, now)).toMatchObject({ ok: false })
    expect(couldPassJobQuality({ publishStatus: 'unknown', hrActiveLabel: null }, now)).toBe(true)
    expect(couldPassJobQuality({ publishStatus: 'recruiting', hrActiveLabel: '在线' }, now)).toBe(false)
    expect(couldPassJobQuality({ publishStatus: 'new', hrActiveLabel: '半年前活跃' }, now)).toBe(false)
    expect(couldPassJobQuality({
      publishStatus: 'new',
      postedAt: '2026-11-01T00:00:00.000Z',
      hrActiveLabel: '在线'
    }, now)).toBe(false)
  })
})

describe('BOSS 多关键词与去重', () => {
  it('默认预设覆盖前端、跨端、全栈与后端方向', () => {
    for (const keyword of ['前端', 'Flutter', 'React Native', '全栈', '后端', 'Node.js', 'Java', 'Go', 'Python']) {
      expect(BOSS_DEFAULT_KEYWORDS.some((item) => item.includes(keyword))).toBe(true)
    }
    expect(BOSS_DEFAULT_KEYWORDS).toContain('前端工程师')
  })

  it('解析自定义关键词列表并去重', () => {
    expect(parseBossKeywords('前端, Flutter，React Native、前端')).toEqual(['前端', 'Flutter', 'React Native'])
    expect(parseBossKeywords('')).toEqual([])
  })

  it('每日配额设为 0 时不限制每日数量，但单次上限仍不超过 300', () => {
    const args = parseBossCliArgs(['--keyword', '前端', '--limit', '200', '--daily-limit', '0', '--confirm', 'true'], {})
    expect(args.dailyLimit).toBe(0)
    expect(remainingQuota({ daily: { date: '2026-12-25', count: 999 } } as CrawlState, 0)).toBe(Infinity)
    expect(resolveEffectiveBossLimit(200, Infinity)).toBe(200)
    expect(resolveEffectiveBossLimit(500, Infinity)).toBe(300)
  })
})

describe('BOSS 定时调度计划', () => {
  it('默认每 120 分钟、每轮 200 个、每日不限并使用预设关键词', () => {
    const config = parseSchedulerConfig(['--city', '上海', '--confirm', 'true'])
    expect(config.schedule).toEqual({ kind: 'every', minutes: 120 })
    expect(config.cycleLimit).toBe(200)
    expect(config.dailyLimit).toBe(0)
    expect(config.keywords).toEqual(BOSS_DEFAULT_KEYWORDS)
    expect(config.crawlerArgs).toContain('--city')
    expect(config.crawlerArgs).toContain('上海')
  })

  it('支持自定义多关键词并剔除调度参数', () => {
    const config = parseSchedulerConfig([
      '--keyword', '前端', '--keywords', 'Flutter,React Native',
      '--every', '60', '--city', '上海', '--confirm', 'true', '--now'
    ])
    expect(config.schedule).toEqual({ kind: 'every', minutes: 60 })
    expect(config.keywords).toEqual(['前端', 'Flutter', 'React Native'])
    expect(config.crawlerArgs).not.toContain('--keyword')
    expect(config.crawlerArgs).not.toContain('--now')
    expect(config.crawlerArgs).not.toContain('--every')
    expect(config.crawlerArgs).toContain('--city')
    expect(() => parseSchedulerConfig(['--confirm', 'true', '--every', '60', '--at', '09:30']))
      .toThrow('只能使用一个')
  })

  it('公平分配剩余预算并解析子进程采集结果', () => {
    expect(allocateKeywordLimit(200, 12)).toBe(17)
    expect(allocateKeywordLimit(183, 11)).toBe(17)
    expect(allocateKeywordLimit(1, 5)).toBe(1)
    expect(allocateKeywordLimit(0, 5)).toBe(0)
    expect(parseCrawlerEnvelope('log\n{"ok":true,"data":{"collected":18}}\n')).toEqual({
      ok: true,
      collected: 18,
      errorCode: null
    })
    expect(parseCrawlerEnvelope('{"ok":false,"error":{"code":"RISK_DETECTED"},"data":{}}')).toEqual({
      ok: false,
      collected: 0,
      errorCode: 'RISK_DETECTED'
    })
  })
})
