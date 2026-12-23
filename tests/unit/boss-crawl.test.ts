import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { hasRiskSignal, isDetailUsable, withFreshness } from '../../scripts/lib/boss-crawl/selectors'
import {
  createState,
  isProcessed,
  loadState,
  markProcessed,
  remainingQuota,
  saveState,
  statePath
} from '../../scripts/lib/boss-crawl/state'

describe('BOSS 采集器', () => {
  it('识别风险提示文本', () => {
    expect(hasRiskSignal('当前访问频繁，请稍后再试')).toBe(true)
    expect(hasRiskSignal('前端工程师 25-40K')).toBe(false)
  })

  it('从可见文本提取新鲜度且不伪造发布日期', () => {
    const card = withFreshness({
      href: 'https://www.zhipin.com/job_detail/abc.html',
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      rawText: '前端工程师\n25-40K\n最新\n刚刚活跃'
    })
    expect(card.publishStatus).toBe('new')
    expect(card.postedAt).toBeNull()
    expect(card.hrActiveLabel).toBe('刚刚活跃')
  })

  it('拒绝字段不足的详情', () => {
    expect(isDetailUsable({
      title: '前端工程师',
      company: '星环科技',
      city: '上海',
      salary: '25-40K',
      experience: '3-5年',
      degree: '本科',
      description: '负责前端架构与组件建设，熟悉 React 与 TypeScript。',
      publishStatus: 'unknown',
      postedAt: null,
      hrActiveLabel: null
    })).toBe(true)
    expect(isDetailUsable({
      title: '', company: '', city: '', salary: '', experience: '', degree: '', description: '短',
      publishStatus: 'unknown',
      postedAt: null,
      hrActiveLabel: null
    })).toBe(false)
  })

  it('保存并恢复断点状态与每日配额', () => {
    const dir = mkdtempSync(join(tmpdir(), 'joblens-crawl-'))
    try {
      const path = statePath(dir, '前端工程师', '上海')
      const state = createState('前端工程师', '上海', 10, 30)
      markProcessed(state, ['a', 'b'], 2)
      saveState(path, state)

      const loaded = loadState(path)
      expect(loaded).not.toBeNull()
      expect(loaded?.processedKeys).toEqual(['a', 'b'])
      expect(isProcessed(loaded!, 'a')).toBe(true)
      expect(remainingQuota(loaded!, 30)).toBe(28)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
