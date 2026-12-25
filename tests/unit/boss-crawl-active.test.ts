import { describe, expect, it } from 'vitest'
import {
  activeApiSignal,
  buildJobDetailApiUrl,
  buildJobListApiUrl,
  enrichCapturedJob,
  extractJobDetailResponse,
  stripHtmlDescription
} from '../../scripts/lib/boss-crawl/active'
import { parseBossCliArgs, resolveBossFilter } from '../../scripts/lib/boss-crawl/query'
import { extractJobListResponse } from '../../scripts/lib/boss-crawl/joblist'
import type { JobDetail } from '../../scripts/lib/boss-crawl/selectors'

describe('BOSS 主动 API 与详情补齐', () => {
  it('构造带筛选条件的列表接口 URL 和详情接口 URL', () => {
    const listUrl = new URL(buildJobListApiUrl({
      keyword: '前端工程师',
      cityCode: '101020100',
      page: 2,
      filters: { salary: '20-50K', experience: '3-5年' }
    }))
    expect(listUrl.origin + listUrl.pathname).toBe('https://www.zhipin.com/wapi/zpgeek/search/joblist.json')
    expect(listUrl.searchParams.get('scene')).toBe('1')
    expect(listUrl.searchParams.get('query')).toBe('前端工程师')
    expect(listUrl.searchParams.get('city')).toBe('101020100')
    expect(listUrl.searchParams.get('page')).toBe('2')
    expect(listUrl.searchParams.get('pageSize')).toBe('30')
    expect(listUrl.searchParams.get('salary')).toBe(resolveBossFilter('salary', '20-50K'))
    expect(listUrl.searchParams.get('experience')).toBe(resolveBossFilter('experience', '3-5年'))

    const detailUrl = new URL(buildJobDetailApiUrl({ securityId: 'sec-1', lid: 'lid-1' })!)
    expect(detailUrl.origin + detailUrl.pathname).toBe('https://www.zhipin.com/wapi/zpgeek/job/detail.json')
    expect(detailUrl.searchParams.get('securityId')).toBe('sec-1')
    expect(detailUrl.searchParams.get('lid')).toBe('lid-1')
    expect(buildJobDetailApiUrl({ securityId: '' })).toBeNull()
  })

  it('解析详情接口与 HTML 描述，并识别风控/登录响应', () => {
    const result = extractJobDetailResponse({
      code: 0,
      message: 'Success',
      zpData: {
        jobInfo: {
          jobName: '前端工程师',
          salaryDesc: '20-40K·16薪',
          experienceName: '3-5年',
          degreeName: '本科',
          locationName: '上海·浦东新区',
          postDescription: '<p>负责前端研发</p><p>要求熟悉 TypeScript</p>',
          showSkills: ['Vue', 'TypeScript'],
          welfareList: ['五险一金'],
          jobStatusDesc: '最新',
          activeTimeDesc: '刚刚活跃'
        },
        brandComInfo: { brandName: '示例公司' },
        bossInfo: { name: '张女士', title: 'HR', online: true }
      }
    })
    expect(result.code).toBe(0)
    expect(result.detail).toMatchObject({
      title: '前端工程师',
      company: '示例公司',
      salary: '20-40K·16薪',
      experience: '3-5年',
      degree: '本科',
      city: '上海·浦东新区',
      description: '负责前端研发\n要求熟悉 TypeScript',
      skills: ['Vue', 'TypeScript'],
      benefits: ['五险一金'],
      recruiterName: '张女士',
      recruiterTitle: 'HR',
      activeLabel: '刚刚活跃',
      statusLabel: '最新'
    })
    expect(stripHtmlDescription('A<br>B&amp;C')).toBe('A\nB&C')

    expect(activeApiSignal({ url: 'https://www.zhipin.com/x', status: 401, body: null })).toMatchObject({ kind: 'login' })
    expect(activeApiSignal({ url: 'https://www.zhipin.com/x', status: 403, body: null })).toMatchObject({ kind: 'risk' })
    expect(activeApiSignal({ url: 'https://www.zhipin.com/x', status: 200, body: { code: 37, message: '' } })).toMatchObject({ kind: 'risk' })
    expect(activeApiSignal({ url: 'https://www.zhipin.com/x', status: 200, body: { code: 31, message: '访问频繁' } })).toMatchObject({ kind: 'risk' })
    expect(activeApiSignal({ url: 'https://www.zhipin.com/x', status: 200, body: { code: 0, message: 'Success' } })).toBeNull()
  })

  it('合并列表/详情/页面字段时优先明文薪资和完整 JD', () => {
    const list = extractJobListResponse({
      code: 0,
      zpData: {
        jobList: [{
          encryptJobId: 'abc123',
          jobName: '前端工程师',
          salaryDesc: '20-40K·16薪',
          cityName: '上海',
          brandName: '示例公司',
          jobExperience: '3-5年',
          jobDegree: '本科',
          skills: ['Vue'],
          securityId: 'sec-abc',
          lid: 'lid-abc'
        }]
      }
    }).jobs[0]
    const pageDetail: JobDetail = {
      title: '前端工程师',
      company: '示例公司',
      city: '上海',
      salary: '面议',
      experience: '3-5年',
      degree: '本科',
      description: '负责前端架构设计、组件库建设和性能优化项目落地。',
      skills: ['React', 'Vue'],
      benefits: ['五险一金', '带薪年假'],
      recruiterName: '张女士',
      recruiterTitle: 'HR',
      publishStatus: 'new',
      postedAt: null,
      hrActiveLabel: '刚刚活跃'
    }
    const merged = enrichCapturedJob(list, {
      salary: '20-40K·16薪',
      description: 'API 摘要内容',
      skills: ['TypeScript'],
      benefits: ['弹性工作'],
      activeLabel: '今日活跃',
      statusLabel: '最新'
    }, pageDetail)
    expect(merged.sourceUrl).toBe('https://www.zhipin.com/job_detail/abc123.html')
    expect(merged.securityId).toBe('sec-abc')
    expect(merged.salary).toBe('20-40K·16薪')
    expect(merged.description).toBe(pageDetail.description)
    expect(merged.skills).toEqual(['React', 'Vue', 'TypeScript'])
    expect(merged.benefits).toEqual(['五险一金', '带薪年假', '弹性工作'])
    expect(merged.recruiterName).toBe('张女士')
    expect(merged.publishStatus).toBe('new')
    expect(merged.hrActiveLabel).toBe('刚刚活跃')
    expect(merged.rawText).toContain('今日活跃')
  })

  it('主动 API、自动详情页和字体解密默认开启且支持关闭', () => {
    const defaults = parseBossCliArgs(['--keyword', '前端', '--confirm', 'true'], {})
    expect(defaults.activeApi).toBe(true)
    expect(defaults.autoDetail).toBe(true)
    expect(defaults.decodeFont).toBe(true)

    const disabled = parseBossCliArgs([
      '--keyword', '前端',
      '--confirm', 'true',
      '--no-active-api',
      '--auto-detail', 'false',
      '--decode-font=0'
    ], {})
    expect(disabled.activeApi).toBe(false)
    expect(disabled.autoDetail).toBe(false)
    expect(disabled.decodeFont).toBe(false)

    const explicit = parseBossCliArgs([
      '--keyword', '前端',
      '--confirm', 'true',
      '--active-api', 'false',
      '--auto-detail', 'true',
      '--decode-font', 'true'
    ], {})
    expect(explicit.activeApi).toBe(false)
    expect(explicit.autoDetail).toBe(true)
    expect(explicit.decodeFont).toBe(true)
  })
})
