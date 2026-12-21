import { describe, expect, it } from 'vitest'
import { scoreByRules } from '@/lib/matching/rules'
import type { PreferenceView } from '@/types/job'

const preference: PreferenceView = {
  keywords: ['React', 'TypeScript'],
  cities: ['上海'],
  salaryMin: 20,
  experience: '3-5年',
  degree: '本科',
  skills: ['React', 'Python'],
  weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
}

describe('matching rules', () => {
  it('scores matching job', () => {
    const result = scoreByRules({
      title: '高级前端工程师',
      company: '星环科技',
      city: '上海',
      salaryMin: 25,
      description: '使用 React、TypeScript 与 Python 构建数据平台'
    }, preference)
    expect(result.score).toBe(100)
    expect(result.reasons.join(' ')).toContain('React')
  })

  it('scores low match without keywords and skills', () => {
    const result = scoreByRules({
      title: '销售顾问',
      company: '未知公司',
      city: '广州',
      salaryMin: 8,
      description: '负责客户拜访与合同签署'
    }, preference)
    expect(result.score).toBe(0)
  })
})
