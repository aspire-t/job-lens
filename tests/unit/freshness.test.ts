import { describe, expect, it } from 'vitest'
import {
  normalizeDateString,
  normalizeHrActiveLabel,
  normalizePublishStatus,
  parseFreshness,
  parseHrActiveLabel,
  parsePublishStatus,
  publishStatusLabel,
  sortJobsByFreshness
} from '@/lib/freshness'

describe('freshness', () => {
  it('把可见发布标签解析为发布状态且不伪造日期', () => {
    expect(parsePublishStatus('前端工程师\n最新\n25-40K')).toBe('new')
    expect(parsePublishStatus('招聘中')).toBe('recruiting')
    expect(parsePublishStatus('岗位描述：跟踪最新技术')).toBe('unknown')
    expect(parseFreshness('最新')).toEqual({ publishStatus: 'new', postedAt: null, hrActiveLabel: null })
  })

  it('解析 HR 活跃文案并限制长度', () => {
    expect(parseHrActiveLabel('3日内活跃')).toBe('3日内活跃')
    expect(parseHrActiveLabel('刚刚活跃')).toBe('刚刚活跃')
    expect(parseHrActiveLabel('无活跃信息')).toBeNull()
    expect(normalizeHrActiveLabel('x'.repeat(80))?.length).toBe(50)
  })

  it('规范化导入字段', () => {
    expect(normalizePublishStatus('new')).toBe('new')
    expect(normalizePublishStatus('bad')).toBe('unknown')
    expect(normalizeDateString('2026-12-20T00:00:00.000Z')).toBe('2026-12-20T00:00:00.000Z')
    expect(normalizeDateString('not-a-date')).toBeNull()
    expect(publishStatusLabel('new')).toBe('一周内发布')
    expect(publishStatusLabel('recruiting')).toBe('招聘中')
    expect(publishStatusLabel('unknown')).toBe('发布时间未知')
  })

  it('按新鲜度排序并保留同组首次发现时间倒序', () => {
    const jobs = [
      { id: 'a', publishStatus: 'unknown', createdAt: '2026-12-23T10:00:00.000Z' },
      { id: 'b', publishStatus: 'recruiting', createdAt: '2026-12-23T09:00:00.000Z' },
      { id: 'c', publishStatus: 'new', createdAt: '2026-12-20T09:00:00.000Z' },
      { id: 'd', publishStatus: 'new', createdAt: '2026-12-22T09:00:00.000Z' }
    ]
    expect(sortJobsByFreshness(jobs).map((job) => job.id)).toEqual(['d', 'c', 'b', 'a'])
  })
})
