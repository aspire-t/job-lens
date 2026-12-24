import { describe, expect, it } from 'vitest'
import { presetCities, presetKeywords, presetSkills } from '@/lib/options'
import {
  buildInsightPrompt,
  computeJobInsights,
  type InsightJob
} from '@/lib/insights'

describe('job insights', () => {
  it('exports reusable preset dictionaries from options', () => {
    expect(presetSkills).toContain('React')
    expect(presetKeywords).toContain('前端')
    expect(presetCities).toContain('北京')
  })

  it('returns stable empty insights and a grounded prompt when the library is empty', () => {
    const insights = computeJobInsights([])

    expect(insights).toEqual({
      totalJobs: 0,
      salaryLabeled: 0,
      salaryUnlabeled: 0,
      salaryDistribution: [],
      salaryMedian: null,
      salaryAverage: null,
      experience: [],
      degree: [],
      city: [],
      company: [],
      skills: [],
      jdTerms: []
    })

    const prompt = buildInsightPrompt(insights)
    expect(typeof prompt).toBe('string')
    expect(prompt.length).toBeGreaterThan(0)
    expect(prompt).toContain('岗位总数：0')
    expect(prompt).toContain('仅基于')
    expect(prompt).toContain('基于以上统计，不虚构经历')
    for (const section of ['技能补齐', '项目/工作经历改写', '面试准备', '投递策略']) {
      expect(prompt).toContain(section)
    }
    expect(prompt).not.toMatch(/undefined|NaN/)
  })

  it('computes counts, salary stats, distributions and top N ordering for mixed jobs', () => {
    const jobs: InsightJob[] = [
      {
        title: '高级前端工程师',
        company: '星环科技',
        city: '上海',
        experience: '3-5年',
        degree: '本科',
        description: '使用 React 和 TypeScript 构建数据平台，熟悉 Node.js',
        skills: ['React', 'Vue', 'Webpack'],
        salaryMin: 25,
        salaryMax: 45
      },
      {
        title: '后端工程师',
        company: '星环科技',
        city: '上海',
        experience: '3-5年',
        degree: '本科',
        description: '负责 Python 服务与 MySQL、Redis',
        skills: ['Python', 'MySQL'],
        salaryMin: 15,
        salaryMax: 25
      },
      {
        title: '前端开发',
        company: '字节跳动',
        city: '北京',
        experience: '1-3年',
        degree: '学历不限',
        description: 'React 与 CSS',
        skills: null,
        salaryMin: 8,
        salaryMax: null
      },
      {
        title: '数据分析师',
        company: '阿里',
        city: '北京',
        experience: null,
        degree: null,
        description: null,
        skills: [],
        salaryMin: null,
        salaryMax: 12
      },
      {
        title: '产品经理',
        company: '阿里',
        city: '北京',
        experience: '不限',
        degree: '本科',
        description: '薪资面议',
        skills: null,
        salaryMin: null,
        salaryMax: null,
        salary: '面议'
      }
    ]

    const insights = computeJobInsights(jobs)

    expect(insights.totalJobs).toBe(5)
    expect(insights.salaryLabeled).toBe(4)
    expect(insights.salaryUnlabeled).toBe(1)
    expect(insights.salaryDistribution).toEqual([
      { label: '20-50K', count: 2 },
      { label: '10-20K', count: 1 },
      { label: '5-10K', count: 1 }
    ])
    expect(insights.salaryMedian).toBe(16)
    expect(insights.salaryAverage).toBeCloseTo(18.75)
    expect(insights.experience).toEqual([
      { label: '3-5年', count: 2 },
      { label: '1-3年', count: 1 },
      { label: '不限', count: 1 }
    ])
    expect(insights.degree).toEqual([
      { label: '本科', count: 3 },
      { label: '学历不限', count: 1 }
    ])
    expect(insights.city).toEqual([
      { label: '北京', count: 3 },
      { label: '上海', count: 2 }
    ])
    expect(insights.company).toEqual([
      { label: '阿里', count: 2 },
      { label: '星环科技', count: 2 },
      { label: '字节跳动', count: 1 }
    ])
    expect(insights.skills).toEqual([
      { label: 'React', count: 2 },
      { label: '数据分析', count: 1 },
      { label: 'CSS', count: 1 },
      { label: 'MySQL', count: 1 },
      { label: 'Node.js', count: 1 },
      { label: 'Python', count: 1 },
      { label: 'Redis', count: 1 },
      { label: 'TypeScript', count: 1 },
      { label: 'Vue', count: 1 },
      { label: 'Webpack', count: 1 }
    ])
    expect(insights.jdTerms).toEqual([
      { label: '前端', count: 2 },
      { label: '数据', count: 2 },
      { label: 'React', count: 2 },
      { label: '产品', count: 1 },
      { label: '产品经理', count: 1 },
      { label: '后端', count: 1 },
      { label: '数据分析', count: 1 },
      { label: 'CSS', count: 1 },
      { label: 'MySQL', count: 1 },
      { label: 'Node.js', count: 1 }
    ])
  })

  it('uses midpoints and single bounds with fixed salary bin edges', () => {
    const jobs: InsightJob[] = [
      { title: 'A', company: 'A', city: '北京', salaryMin: 2, salaryMax: null },
      { title: 'B', company: 'B', city: '北京', salaryMin: 2, salaryMax: 4 },
      { title: 'C', company: 'C', city: '北京', salaryMin: 5, salaryMax: null },
      { title: 'D', company: 'D', city: '北京', salaryMin: 10, salaryMax: 10 },
      { title: 'E', company: 'E', city: '北京', salaryMin: 20, salaryMax: 20 },
      { title: 'F', company: 'F', city: '北京', salaryMin: null, salaryMax: 50 }
    ]

    const insights = computeJobInsights(jobs)

    expect(insights.salaryLabeled).toBe(6)
    expect(insights.salaryUnlabeled).toBe(0)
    expect(insights.salaryDistribution).toEqual([
      { label: '<3K', count: 1 },
      { label: '>=50K', count: 1 },
      { label: '10-20K', count: 1 },
      { label: '20-50K', count: 1 },
      { label: '3-5K', count: 1 },
      { label: '5-10K', count: 1 }
    ])
    expect(insights.salaryMedian).toBe(7.5)
    expect(insights.salaryAverage).toBeCloseTo(15)
  })

  it('merges versioned skill names with canonical preset skills', () => {
    const insights = computeJobInsights([
      {
        title: '前端工程师',
        company: '星环科技',
        city: '上海',
        description: '熟悉 React 与 TypeScript',
        skills: ['React 18', 'React18', 'Vue3', 'TypeScript5']
      }
    ])

    expect(insights.skills).toEqual([
      { label: 'React', count: 1 },
      { label: 'TypeScript', count: 1 },
      { label: 'Vue', count: 1 }
    ])
  })

  it('caps distributions at top 10', () => {
    const jobs: InsightJob[] = Array.from({ length: 12 }, (_, index) => ({
      title: `岗位${index + 1}`,
      company: `公司${index + 1}`,
      city: `城市${index + 1}`,
      skills: [`Skill${String(index + 1).padStart(2, '0')}`]
    }))

    const insights = computeJobInsights(jobs)

    expect(insights.skills).toHaveLength(10)
    expect(insights.skills[0]).toEqual({ label: 'Skill01', count: 1 })
    expect(insights.skills[9]).toEqual({ label: 'Skill10', count: 1 })
    expect(insights.company).toHaveLength(10)
    expect(insights.city).toHaveLength(10)
  })

  it('builds a grounded Chinese prompt with stats and four preparation sections', () => {
    const insights = computeJobInsights([
      {
        title: '高级前端工程师',
        company: '星环科技',
        city: '上海',
        experience: '3-5年',
        degree: '本科',
        description: '使用 React 和 TypeScript 构建数据平台',
        skills: ['React'],
        salaryMin: 25,
        salaryMax: 45
      },
      {
        title: '后端工程师',
        company: '星环科技',
        city: '上海',
        experience: '3-5年',
        degree: '本科',
        description: '负责 Python 服务',
        skills: ['Python'],
        salaryMin: 15,
        salaryMax: 25
      }
    ])

    const prompt = buildInsightPrompt(insights)

    expect(prompt).toContain('岗位总数：2')
    expect(prompt).toContain('React')
    expect(prompt).toContain('3-5年')
    expect(prompt).toContain('本科')
    expect(prompt).toContain('20-50K')
    expect(prompt).toContain('薪资中位数')
    expect(prompt).toContain('薪资均值')
    expect(prompt).toContain('基于以上统计，不虚构经历')
    expect(prompt).toContain('不要假装读取 BOSS 直聘')
    for (const section of ['技能补齐', '项目/工作经历改写', '面试准备', '投递策略']) {
      expect(prompt).toContain(section)
    }
    expect(prompt).not.toMatch(/undefined|NaN/)
  })
})
