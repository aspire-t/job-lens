import { describe, expect, it } from 'vitest'
import {
  extractJobListResponse,
  isJobListResponseUrl,
  mapJobListJob,
  mergeCapturedJobs
} from '../../scripts/lib/boss-crawl/joblist'

describe('BOSS joblist 被动响应映射', () => {
  it('只识别 zhipin 的 joblist 搜索响应', () => {
    expect(isJobListResponseUrl('https://www.zhipin.com/wapi/zpgeek/search/joblist.json?query=前端')).toBe(true)
    expect(isJobListResponseUrl('https://www.zhipin.com/wapi/zpgeek/search/joblist.json')).toBe(true)
    expect(isJobListResponseUrl('https://www.zhipin.com/wapi/zpgeek/job/detail.json')).toBe(false)
    expect(isJobListResponseUrl('https://evil.example.com/wapi/zpgeek/search/joblist.json')).toBe(false)
    expect(isJobListResponseUrl('not a url')).toBe(false)
  })

  it('从搜索响应中提取明文薪资和结构化字段', () => {
    const result = extractJobListResponse({
      code: 0,
      message: 'Success',
      zpData: {
        hasMore: false,
        jobList: [
          {
            encryptJobId: 'abc123',
            jobName: '前端工程师',
            salaryDesc: '20-40K·16薪',
            cityName: '上海',
            areaDistrict: '浦东新区',
            businessDistrict: '张江',
            jobExperience: '3-5年',
            jobDegree: '本科',
            brandName: '示例公司',
            bossName: '张女士',
            bossTitle: 'HR',
            bossOnline: true,
            activeTimeDesc: '刚刚活跃',
            jobStatusDesc: '最新',
            skills: ['Vue', 'TypeScript', 'Vue'],
            welfareList: ['五险一金', '带薪年假'],
            jobLabels: ['前端']
          },
          { jobName: '缺少链接', salaryDesc: '10K' },
          null
        ]
      }
    })
    expect(result.code).toBe(0)
    expect(result.hasMore).toBe(false)
    expect(result.jobs).toHaveLength(1)
    expect(result.jobs[0]).toMatchObject({
      sourceUrl: 'https://www.zhipin.com/job_detail/abc123.html',
      title: '前端工程师',
      company: '示例公司',
      city: '上海',
      salary: '20-40K·16薪',
      experience: '3-5年',
      degree: '本科',
      skills: ['Vue', 'TypeScript'],
      benefits: ['五险一金', '带薪年假'],
      recruiterName: '张女士',
      recruiterTitle: 'HR'
    })
    expect(result.jobs[0].rawText).toContain('刚刚活跃')
    expect(result.jobs[0].rawText).toContain('最新')
  })

  it('字段缺失时安全回退', () => {
    const job = mapJobListJob({ encryptJobId: 'x1', jobName: '后端', brandName: '公司' })
    expect(job).toMatchObject({
      sourceUrl: 'https://www.zhipin.com/job_detail/x1.html',
      salary: '面议',
      experience: '未注明',
      degree: '未注明'
    })
    expect(extractJobListResponse(null)).toMatchObject({ jobs: [], hasMore: null, code: null })
    expect(extractJobListResponse({ code: 0, zpData: {} })).toMatchObject({ jobs: [], hasMore: null })
  })

  it('用 API 字段补齐 DOM 岗位并保留 DOM 描述与顺序', () => {
    const dom = [
      {
        sourceUrl: 'https://www.zhipin.com/job_detail/abc123.html',
        title: '前端工程师',
        company: '示例公司',
        city: '上海',
        salary: '面议',
        experience: '3-5年',
        degree: '本科',
        description: 'DOM 卡片描述',
        rawText: '前端工程师；20-40K·16薪；上海；刚刚活跃'
      }
    ]
    const api = [
      {
        sourceUrl: 'https://www.zhipin.com/job_detail/abc123.html',
        title: '前端工程师',
        company: '示例公司',
        city: '上海',
        salary: '20-40K·16薪',
        experience: '3-5年',
        degree: '本科',
        description: 'API 摘要',
        rawText: '前端工程师；示例公司；上海；20-40K·16薪；刚刚活跃；最新',
        skills: ['Vue'],
        benefits: ['五险一金'],
        recruiterName: '张女士',
        recruiterTitle: 'HR'
      },
      {
        sourceUrl: 'https://www.zhipin.com/job_detail/xyz789.html',
        title: '全栈工程师',
        company: '另一公司',
        city: '上海',
        salary: '30-50K',
        experience: '5-10年',
        degree: '本科',
        description: '另一岗位摘要',
        rawText: '全栈工程师；另一公司；上海；30-50K'
      }
    ]
    const merged = mergeCapturedJobs(dom, api)
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({
      sourceUrl: 'https://www.zhipin.com/job_detail/abc123.html',
      salary: '20-40K·16薪',
      description: 'DOM 卡片描述',
      skills: ['Vue'],
      benefits: ['五险一金'],
      recruiterName: '张女士',
      recruiterTitle: 'HR'
    })
    expect(merged[0].rawText).toContain('最新')
    expect(merged[1]).toMatchObject({
      sourceUrl: 'https://www.zhipin.com/job_detail/xyz789.html',
      title: '全栈工程师',
      salary: '30-50K'
    })
  })
})
