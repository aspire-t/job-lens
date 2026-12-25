import { describe, expect, it } from 'vitest'
import { BOSS_CITY_CODES, resolveBossCityCode } from '../../scripts/lib/boss-crawl/cities'
import {
  BOSS_FILTER_OPTIONS,
  MAX_BOSS_CRAWL_LIMIT,
  buildBossSearchUrl,
  matchesCompanyFilter,
  matchesTitleKeywords,
  parseBossCliArgs,
  parseCompanyFilter,
  parseTitleKeywords,
  resolveBossFilter,
  resolveEffectiveBossLimit,
  selectBossCards,
  summarizeBossRun
} from '../../scripts/lib/boss-crawl/query'

describe('BOSS 城市码解析', () => {
  it('包含完整 374 项城市码并包含全国等常用键', () => {
    expect(Object.keys(BOSS_CITY_CODES)).toHaveLength(374)
    expect(BOSS_CITY_CODES['全国']).toBe('100010000')
    expect(BOSS_CITY_CODES['北京']).toBe('101010100')
  })

  it('按中文城市名解析并 trim 9 位数字代码', () => {
    expect(resolveBossCityCode('北京')).toBe('101010100')
    expect(resolveBossCityCode(' 101010100 ')).toBe('101010100')
    expect(resolveBossCityCode(' 上海 ')).toBe('101020100')
    expect(resolveBossCityCode('全国')).toBe('100010000')
  })

  it('未知城市或非法代码返回空字符串', () => {
    expect(resolveBossCityCode('不存在的城市')).toBe('')
    expect(resolveBossCityCode('12345')).toBe('')
    expect(resolveBossCityCode('')).toBe('')
    expect(resolveBossCityCode('1010101000')).toBe('')
  })
})

describe('BOSS 筛选选项与解析', () => {
  it('按上游映射提供全部筛选选项', () => {
    expect(Object.keys(BOSS_FILTER_OPTIONS).sort()).toEqual([
      'degree',
      'experience',
      'industry',
      'salary',
      'scale',
      'stage'
    ])
    for (const key of ['salary', 'experience', 'degree'] as const) {
      expect(BOSS_FILTER_OPTIONS[key]).toContainEqual({ label: '不限', code: '0' })
    }
    expect(BOSS_FILTER_OPTIONS.scale).toContainEqual({ label: '1000-9999人', code: '305' })
    expect(BOSS_FILTER_OPTIONS.stage).toContainEqual({ label: 'D轮及以上', code: '806' })
    expect(BOSS_FILTER_OPTIONS.industry).toContainEqual({ label: '互联网', code: '1001' })
  })

  it('支持中文标签或数字代码并规范化空白', () => {
    expect(resolveBossFilter('scale', '1000-9999人')).toBe('305')
    expect(resolveBossFilter('scale', '305')).toBe('305')
    expect(resolveBossFilter('scale', ' 305 ')).toBe('305')
    expect(resolveBossFilter('salary', '不限')).toBe('0')
    expect(resolveBossFilter('salary', '20-50K')).toBe('406')
    expect(resolveBossFilter('experience', '3-5年')).toBe('105')
    expect(resolveBossFilter('degree', '本科')).toBe('203')
    expect(resolveBossFilter('industry', '互联网')).toBe('1001')
  })

  it('空串返回空字符串', () => {
    expect(resolveBossFilter('scale', '')).toBe('')
    expect(resolveBossFilter('salary', '   ')).toBe('')
  })

  it('非法标签或不属于该维度的代码抛 INVALID_FILTER 错误', () => {
    expect(() => resolveBossFilter('scale', '不存在')).toThrow(
      'INVALID_FILTER:scale:不存在'
    )
    expect(() => resolveBossFilter('scale', '406')).toThrow(
      'INVALID_FILTER:scale:406'
    )
    expect(() => resolveBossFilter('salary', '999')).toThrow(
      'INVALID_FILTER:salary:999'
    )
  })
})

describe('BOSS 搜索 URL 构建', () => {
  it('固定 /web/geek/jobs 路径并使用合法 query 编码', () => {
    const url = new URL(
      buildBossSearchUrl({
        keyword: 'Java 风控',
        cityCode: '101020100',
        page: 1,
        filters: { salary: '406', scale: '305', stage: '' }
      })
    )
    expect(url.origin).toBe('https://www.zhipin.com')
    expect(url.pathname).toBe('/web/geek/jobs')
    expect(url.searchParams.get('query')).toBe('Java 风控')
    expect(url.searchParams.get('city')).toBe('101020100')
    expect(url.searchParams.get('page')).toBe('1')
    expect(url.searchParams.get('salary')).toBe('406')
    expect(url.searchParams.get('scale')).toBe('305')
    expect(url.searchParams.has('stage')).toBe(false)
    expect(url.search).toContain('query=Java+%E9%A3%8E%E6%8E%A7')
  })

  it('解析筛选标签并在空筛选时省略参数', () => {
    const url = new URL(
      buildBossSearchUrl({
        keyword: '前端',
        cityCode: '101010100',
        page: 2,
        filters: { scale: '1000-9999人', salary: '  ', degree: '不限' }
      })
    )
    expect(url.searchParams.get('scale')).toBe('305')
    expect(url.searchParams.get('degree')).toBe('0')
    expect(url.searchParams.has('salary')).toBe(false)
    expect(url.searchParams.get('page')).toBe('2')
  })

  it('非法筛选不会被静默发往搜索页', () => {
    expect(() =>
      buildBossSearchUrl({
        keyword: '前端',
        cityCode: '101010100',
        page: 1,
        filters: { scale: '非法规模' }
      })
    ).toThrow('INVALID_FILTER:scale:非法规模')
  })
})

describe('本地公司过滤', () => {
  it('支持英文逗号、全角逗号和顿号分割并去重', () => {
    expect(parseCompanyFilter('字节, 阿里，字节、腾讯')).toEqual(['字节', '阿里', '腾讯'])
  })

  it('忽略空项并保留大小写', () => {
    expect(parseCompanyFilter('  , 字节 , ByteDance，,、 字节 ')).toEqual([
      '字节',
      'ByteDance'
    ])
    expect(parseCompanyFilter('')).toEqual([])
    expect(parseCompanyFilter('   ')).toEqual([])
    expect(parseCompanyFilter()).toEqual([])
    expect(parseCompanyFilter(null)).toEqual([])
  })

  it('无过滤时全部匹配，否则大小写不敏感子串匹配', () => {
    expect(matchesCompanyFilter('字节跳动', [])).toBe(true)
    expect(matchesCompanyFilter('字节跳动', ['字节'])).toBe(true)
    expect(matchesCompanyFilter('ByteDance', ['bytedance'])).toBe(true)
    expect(matchesCompanyFilter('ByteDance', ['BYTE'])).toBe(true)
    expect(matchesCompanyFilter('字节跳动', ['阿里', '腾讯'])).toBe(false)
    expect(matchesCompanyFilter('字节跳动', parseCompanyFilter('阿里，字节'))).toBe(true)
  })
})

describe('BOSS 本轮摘要', () => {
  it('映射导入、重复、失败、跳过与过滤计数', () => {
    expect(summarizeBossRun({ imported: 2, duplicate: 1, failed: 0 }, 3, 4)).toEqual({
      new: 2,
      existing: 1,
      failed: 0,
      skipped_existing: 3,
      filtered_out: 4
    })
  })
})

describe('BOSS vbcli CLI 参数解析', () => {
  it('解析筛选、公司过滤与现有参数', () => {
    const args = parseBossCliArgs([
      '--keyword', '前端工程师',
      '--city', '上海',
      '--pages', '2',
      '--limit', '30',
      '--throttle', '2500',
      '--daily-limit', '20',
      '--company', '字节，阿里',
      '--scale', '1000-9999人',
      '--stage', 'B轮',
      '--salary', '20-50K',
      '--experience', '3-5年',
      '--degree', '本科',
      '--industry', '互联网',
      '--state-dir', '/tmp/joblens-test',
      '--resume', 'true',
      '--vbcli', '/bin/vbcli',
      '--confirm', 'true'
    ], {})
    expect(args).toMatchObject({
      keyword: '前端工程师',
      city: '上海',
      pages: 2,
      limit: 30,
      throttle: 2500,
      dailyLimit: 20,
      company: '字节，阿里',
      filters: {
        scale: '1000-9999人',
        stage: 'B轮',
        salary: '20-50K',
        experience: '3-5年',
        degree: '本科',
        industry: '互联网'
      },
      stateDir: '/tmp/joblens-test',
      resume: true,
      vbcli: '/bin/vbcli',
      confirm: 'true',
      help: false
    })
  })

  it('未提供筛选时 filters 为空并保留默认值', () => {
    const args = parseBossCliArgs(['--keyword', '前端', '--confirm', 'true'], { INVITE_CODE: 'INV' })
    expect(args.filters).toEqual({})
    expect(args.company).toBeUndefined()
    expect(args.city).toBe('全国')
    expect(args.invite).toBe('INV')
    expect(args.limit).toBe(300)
    expect(args.dailyLimit).toBe(300)
    expect(resolveBossCityCode(args.city)).toBe('100010000')
  })

  it('拒绝超过 300 的单次上限与每日配额', () => {
    expect(MAX_BOSS_CRAWL_LIMIT).toBe(300)
    expect(() => parseBossCliArgs([
      '--keyword', '前端',
      '--limit', '301',
      '--confirm', 'true'
    ], {})).toThrow('LIMIT_EXCEEDED:limit:301')
    expect(() => parseBossCliArgs([
      '--keyword', '前端',
      '--daily-limit', '600',
      '--confirm', 'true'
    ], {})).toThrow('LIMIT_EXCEEDED:daily-limit:600')
    const edge = parseBossCliArgs([
      '--keyword', '前端',
      '--limit', '300',
      '--daily-limit', '300',
      '--confirm', 'true'
    ], {})
    expect(edge.limit).toBe(300)
    expect(edge.dailyLimit).toBe(300)
  })

  it('有效采集上限永远不会超过 300', () => {
    expect(resolveEffectiveBossLimit(2000, 2000)).toBe(300)
    expect(resolveEffectiveBossLimit(600, 300)).toBe(300)
    expect(resolveEffectiveBossLimit(300, 1000)).toBe(300)
    expect(resolveEffectiveBossLimit(10, 5)).toBe(5)
  })

  it('解析 --help 标记', () => {
    expect(parseBossCliArgs(['--help'], {}).help).toBe(true)
  })

  it('--help 优先于非法筛选校验', () => {
    const args = parseBossCliArgs(['--help', '--scale', '非法规模'], {})
    expect(args.help).toBe(true)
    expect(args.filters).toEqual({})
  })

  it('非法筛选在解析时抛出 INVALID_FILTER', () => {
    expect(() => parseBossCliArgs([
      '--keyword', '前端',
      '--confirm', 'true',
      '--scale', '非法规模'
    ], {})).toThrow('INVALID_FILTER:scale:非法规模')
    expect(() => parseBossCliArgs([
      '--keyword', '前端',
      '--confirm', 'true',
      '--salary', '999'
    ], {})).toThrow('INVALID_FILTER:salary:999')
  })

  it('由解析结果构建的搜索 URL 只包含已提供筛选', () => {
    const args = parseBossCliArgs([
      '--keyword', '前端',
      '--city', '苏州',
      '--salary', '20-50K',
      '--confirm', 'true'
    ], {})
    const url = new URL(buildBossSearchUrl({
      keyword: args.keyword,
      cityCode: resolveBossCityCode(args.city),
      page: 1,
      filters: args.filters
    }))
    expect(url.origin).toBe('https://www.zhipin.com')
    expect(url.pathname).toBe('/web/geek/jobs')
    expect(url.searchParams.get('city')).toBe('101190400')
    expect(url.searchParams.get('salary')).toBe('406')
    for (const key of ['scale', 'stage', 'experience', 'degree', 'industry']) {
      expect(url.searchParams.has(key)).toBe(false)
    }
  })
})

describe('BOSS 每轮卡片选择', () => {
  const card = (sourceUrl: string, company: string) => ({ sourceUrl, company })

  it('先执行公司过滤，再对剩余卡片做 processed/collected 去重', () => {
    const checked: string[] = []
    const result = selectBossCards({
      jobs: [
        card('u-filtered', '其他公司'),
        card('u-processed', '字节跳动'),
        card('u-collected', '字节跳动'),
        card('u-new', '字节跳动')
      ],
      companyFilters: ['字节'],
      isProcessed: (key) => {
        checked.push(key)
        return key === 'u-processed'
      },
      collectedKeys: ['u-collected']
    })
    expect(result.selected.map((job) => job.sourceUrl)).toEqual(['u-new'])
    expect(result.filteredOut).toBe(1)
    expect(result.skippedExisting).toBe(2)
    expect(checked).toEqual(['u-processed', 'u-collected', 'u-new'])
  })

  it('公司过滤掉的卡片不进入 processed 检查也不写入 collectedKeys', () => {
    const checked: string[] = []
    const collectedKeys = ['u-old']
    const result = selectBossCards({
      jobs: [card('u-filtered', '其他公司')],
      companyFilters: ['字节'],
      isProcessed: (key) => {
        checked.push(key)
        return false
      },
      collectedKeys
    })
    expect(result.selected).toEqual([])
    expect(result.filteredOut).toBe(1)
    expect(result.skippedExisting).toBe(0)
    expect(checked).toEqual([])
    expect(collectedKeys).toEqual(['u-old'])
  })

  it('重复卡片与已采集卡片计入 skipped_existing，同一轮内也去重', () => {
    const result = selectBossCards({
      jobs: [
        card('u-dup', '字节跳动'),
        card('u-dup', '字节跳动'),
        card('u-old', '字节跳动')
      ],
      companyFilters: [],
      isProcessed: () => false,
      collectedKeys: ['u-old']
    })
    expect(result.selected.map((job) => job.sourceUrl)).toEqual(['u-dup'])
    expect(result.skippedExisting).toBe(2)
    expect(result.filteredOut).toBe(0)
  })

  it('遵守剩余上限并在达到上限后停止统计', () => {
    const result = selectBossCards({
      jobs: [
        card('u-filtered', '其他公司'),
        card('u-1', '字节跳动'),
        card('u-2', '字节跳动'),
        card('u-3', '其他公司')
      ],
      companyFilters: ['字节'],
      isProcessed: () => false,
      collectedKeys: [],
      remaining: 1
    })
    expect(result.selected.map((job) => job.sourceUrl)).toEqual(['u-1'])
    expect(result.filteredOut).toBe(1)
    expect(result.skippedExisting).toBe(0)
  })

  it('公司过滤为空时所有未处理卡片都可被选中', () => {
    const result = selectBossCards({
      jobs: [card('u-1', 'A 公司'), card('u-2', 'B 公司')],
      companyFilters: [],
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(result.selected.map((job) => job.sourceUrl)).toEqual(['u-1', 'u-2'])
    expect(result.filteredOut).toBe(0)
    expect(result.skippedExisting).toBe(0)
  })
})

describe('标题关键词白名单', () => {
  it('解析中英文逗号与顿号分隔并去重、转小写', () => {
    expect(parseTitleKeywords('前端, FULLSTACK，后端、前端,仿真')).toEqual([
      '前端', 'fullstack', '后端', '仿真'
    ])
    expect(parseTitleKeywords('')).toEqual([])
    expect(parseTitleKeywords()).toEqual([])
  })

  it('白名单为空时全部匹配，否则大小写不敏感子串匹配', () => {
    expect(matchesTitleKeywords('运维工程师', [])).toBe(true)
    expect(matchesTitleKeywords('高级 React 前端开发', ['前端', '后端'])).toBe(true)
    expect(matchesTitleKeywords('Full Stack Engineer', ['fullstack'])).toBe(false)
    expect(matchesTitleKeywords('FullStack Engineer', ['fullstack'])).toBe(true)
    expect(matchesTitleKeywords('仿真建模工程师', ['仿真'])).toBe(true)
    expect(matchesTitleKeywords('财务会计', ['前端', '后端', '仿真'])).toBe(false)
  })

  it('selectBossCards 对标题不匹配的卡片计入 filtered_out 且不扣减配额', () => {
    const jobs = [
      { sourceUrl: 'u-1', company: 'A', title: '前端工程师' },
      { sourceUrl: 'u-2', company: 'B', title: '后端开发' },
      { sourceUrl: 'u-3', company: 'C', title: '行政专员' }
    ]
    const result = selectBossCards({
      jobs,
      companyFilters: [],
      titleKeywords: ['前端', '后端'],
      isProcessed: () => false,
      collectedKeys: []
    })
    expect(result.selected.map((job) => job.sourceUrl)).toEqual(['u-1', 'u-2'])
    expect(result.filteredOut).toBe(1)
  })

  it('CLI 解析 --title-keywords', () => {
    const args = parseBossCliArgs([
      '--keyword', '全栈', '--confirm', 'true',
      '--title-keywords', '全栈,前端,后端,仿真'
    ], {})
    expect(args.titleKeywords).toEqual(['全栈', '前端', '后端', '仿真'])
  })
})
