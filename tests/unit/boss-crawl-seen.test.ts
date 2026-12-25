import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { extractJobListResponse } from '../../scripts/lib/boss-crawl/joblist'
import { enrichCapturedJob } from '../../scripts/lib/boss-crawl/active'
import {
  hasSeenJob,
  loadSeenLedger,
  markSeenJobs,
  pruneSeenLedger,
  saveSeenLedger,
  seenJobKey,
  seenLedgerPath
} from '../../scripts/lib/boss-crawl/seen'

describe('BOSS 全局去重账本', () => {
  it('按规范化岗位链接去重并持久化', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-seen-'))
    try {
      const path = seenLedgerPath(dir)
      expect(path).toBe(join(dir, 'boss-crawl-seen.json'))
      const ledger = loadSeenLedger(path)
      expect(seenJobKey('https://www.zhipin.com/job_detail/abc.html?lid=1#x')).toBe('https://www.zhipin.com/job_detail/abc.html')
      markSeenJobs(ledger, ['https://www.zhipin.com/job_detail/abc.html?lid=1'], new Date('2026-12-25T00:00:00Z'))
      expect(hasSeenJob(ledger, 'https://www.zhipin.com/job_detail/abc.html')).toBe(true)
      saveSeenLedger(path, ledger)
      expect(hasSeenJob(loadSeenLedger(path), 'https://www.zhipin.com/job_detail/abc.html')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('清理长期未再出现的记录', () => {
    const ledger = loadSeenLedger('/nonexistent/file.json')
    markSeenJobs(ledger, ['https://www.zhipin.com/job_detail/old.html'], new Date('2026-08-01T00:00:00Z'))
    markSeenJobs(ledger, ['https://www.zhipin.com/job_detail/new.html'], new Date('2026-12-25T00:00:00Z'))
    pruneSeenLedger(ledger, new Date('2026-12-25T00:00:00Z'), 90)
    expect(hasSeenJob(ledger, 'https://www.zhipin.com/job_detail/old.html')).toBe(false)
    expect(hasSeenJob(ledger, 'https://www.zhipin.com/job_detail/new.html')).toBe(true)
  })
})

describe('列表与详情的新鲜度合并', () => {
  it('列表映射保留发布与招聘者活跃字段，详情合并不被未知页面字段覆盖', () => {
    const list = extractJobListResponse({
      code: 0,
      zpData: {
        jobList: [{
          encryptJobId: 'abc',
          jobName: 'Flutter 开发',
          salaryDesc: '20-35K',
          cityName: '上海',
          brandName: '示例公司',
          jobStatusDesc: '最新',
          activeTimeDesc: '今日活跃'
        }]
      }
    }).jobs[0]
    expect(list.publishStatus).toBe('new')
    expect(list.hrActiveLabel).toBe('今日活跃')
    const merged = enrichCapturedJob(list, { activeLabel: '昨日活跃', statusLabel: '最新' }, {
      title: 'Flutter 开发',
      company: '示例公司',
      city: '上海',
      salary: '20-35K',
      experience: '3-5年',
      degree: '本科',
      description: '负责 Flutter 跨端应用开发，持续优化性能与体验。',
      skills: [],
      benefits: [],
      recruiterName: '',
      recruiterTitle: '',
      publishStatus: 'unknown',
      postedAt: null,
      hrActiveLabel: null
    })
    expect(merged.publishStatus).toBe('new')
    expect(merged.hrActiveLabel).toBe('昨日活跃')
  })
})
