import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  buildDiffSnapshot,
  emptyBaseline,
  findDiffBaseline,
  markNewJobs,
  readDiffBaselineFromFile,
  saveDiffSnapshot
} from '../../scripts/lib/boss-crawl/diff'

const A = 'https://www.zhipin.com/job_detail/aaaaaaaa.html'
const B = 'https://www.zhipin.com/job_detail/bbbbbbbb.html'
const C = 'https://www.zhipin.com/job_detail/cccccccc.html'

describe('跨轮新增标记', () => {
  it('与基准对比标记 is_new 并统计', () => {
    const baseline = { keys: new Set([A]), source: 'base.json' }
    const { jobs, summary } = markNewJobs(
      [{ sourceUrl: A }, { sourceUrl: B }, { sourceUrl: `${C}?securityId=xyz` }],
      baseline
    )
    expect(jobs.map((job) => job.isNew)).toEqual([false, true, true])
    expect(summary).toEqual({
      baselineSource: 'base.json',
      baselineCount: 1,
      newCount: 2,
      existingCount: 1
    })
  })

  it('空基准时全部标记为新增', () => {
    const { jobs, summary } = markNewJobs([{ sourceUrl: A }, { sourceUrl: B }], emptyBaseline())
    expect(jobs.every((job) => job.isNew)).toBe(true)
    expect(summary.newCount).toBe(2)
    expect(summary.baselineSource).toBeNull()
  })
})

describe('基准快照读写', () => {
  it('从 JSON 数组、对象或嵌套结果中提取 sourceUrl', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-diff-'))
    try {
      const file = join(dir, 'base.json')
      writeFileSync(file, JSON.stringify({
        results: [
          { sourceUrl: A },
          { sourceUrl: `${B}?securityId=1` },
          { url: `${C}?x=1` }
        ]
      }))
      expect([...readDiffBaselineFromFile(file).keys].sort()).toEqual([A, B, C].sort())
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('基准文件不存在或为空时抛出可识别错误', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-diff-'))
    try {
      expect(() => readDiffBaselineFromFile(join(dir, 'missing.json'))).toThrow('DIFF_BASE_NOT_FOUND')
      const empty = join(dir, 'empty.json')
      writeFileSync(empty, '[]')
      expect(readDiffBaselineFromFile(empty).keys.size).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('按日期分快照：同日折叠，仅取早于本轮的最近一份作为基准', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-diff-'))
    const base = { stateDir: dir, keyword: '前端', city: '上海', company: '', filters: {} }
    const now = new Date('2026-12-24T10:00:00.000Z')
    try {
      // 保存 12-22 与 12-23 两份历史快照
      saveDiffSnapshot({
        ...base,
        now: new Date('2026-12-22T10:00:00.000Z'),
        snapshot: buildDiffSnapshot({ ...base, jobs: [{ sourceUrl: A }], createdAt: '2026-12-22T10:00:00.000Z' })
      })
      saveDiffSnapshot({
        ...base,
        now: new Date('2026-12-23T10:00:00.000Z'),
        snapshot: buildDiffSnapshot({ ...base, jobs: [{ sourceUrl: B }], createdAt: '2026-12-23T10:00:00.000Z' })
      })
      // 12-24 当天再存一份，不应影响基准判断
      saveDiffSnapshot({
        ...base,
        now,
        snapshot: buildDiffSnapshot({ ...base, jobs: [{ sourceUrl: C }], createdAt: now.toISOString() })
      })

      const found = findDiffBaseline({ ...base, now })
      expect(found.source).toContain('2026-12-23')
      expect([...found.keys]).toEqual([B])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('不同关键词/城市/公司/筛选互不影响基准', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-diff-'))
    try {
      saveDiffSnapshot({
        stateDir: dir,
        keyword: '前端',
        city: '上海',
        company: '',
        filters: {},
        now: new Date('2026-12-22T10:00:00.000Z'),
        snapshot: buildDiffSnapshot({
          keyword: '前端', city: '上海', company: '', filters: {},
          jobs: [{ sourceUrl: A }], createdAt: '2026-12-22T10:00:00.000Z'
        })
      })
      const other = findDiffBaseline({
        stateDir: dir,
        keyword: '后端',
        city: '上海',
        company: '',
        filters: {},
        now: new Date('2026-12-24T10:00:00.000Z')
      })
      expect(other.keys.size).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
