// Pure query/filter helpers adapted from eatmoreduck/boss-zhipin-scraper (MIT License);
// see THIRD_PARTY_NOTICES.md.

export type BossFilterKey =
  | 'scale'
  | 'stage'
  | 'salary'
  | 'experience'
  | 'degree'
  | 'industry'

type BossFilterOption = { label: string; code: string }

export const BOSS_FILTER_OPTIONS: Record<
  BossFilterKey,
  ReadonlyArray<BossFilterOption>
> = {
  scale: [
    { label: '0-20人', code: '301' },
    { label: '20-99人', code: '302' },
    { label: '100-499人', code: '303' },
    { label: '500-999人', code: '304' },
    { label: '1000-9999人', code: '305' },
    { label: '10000人以上', code: '306' }
  ],
  stage: [
    { label: '未融资', code: '801' },
    { label: '天使轮', code: '802' },
    { label: 'A轮', code: '803' },
    { label: 'B轮', code: '804' },
    { label: 'C轮', code: '805' },
    { label: 'D轮及以上', code: '806' },
    { label: '已上市', code: '807' },
    { label: '不需要融资', code: '808' }
  ],
  salary: [
    { label: '不限', code: '0' },
    { label: '3K以下', code: '402' },
    { label: '3-5K', code: '403' },
    { label: '5-10K', code: '404' },
    { label: '10-20K', code: '405' },
    { label: '20-50K', code: '406' },
    { label: '50K以上', code: '407' }
  ],
  experience: [
    { label: '不限', code: '0' },
    { label: '在校生', code: '108' },
    { label: '应届生', code: '102' },
    { label: '经验不限', code: '101' },
    { label: '1年以内', code: '103' },
    { label: '1-3年', code: '104' },
    { label: '3-5年', code: '105' },
    { label: '5-10年', code: '106' },
    { label: '10年以上', code: '107' }
  ],
  degree: [
    { label: '不限', code: '0' },
    { label: '初中及以下', code: '209' },
    { label: '中专/中技', code: '208' },
    { label: '高中', code: '206' },
    { label: '大专', code: '202' },
    { label: '本科', code: '203' },
    { label: '硕士', code: '204' },
    { label: '博士', code: '205' }
  ],
  industry: [
    { label: '互联网', code: '1001' },
    { label: '电子商务', code: '1002' },
    { label: '金融', code: '1003' },
    { label: '游戏', code: '1004' },
    { label: '企业服务', code: '1005' },
    { label: '教育培训', code: '1006' },
    { label: '社交网络', code: '1007' },
    { label: '医疗健康', code: '1008' },
    { label: '生活服务', code: '1009' },
    { label: '广告营销', code: '1010' }
  ]
}

export const BOSS_FILTER_KEYS: readonly BossFilterKey[] = [
  'scale',
  'stage',
  'salary',
  'experience',
  'degree',
  'industry'
]

export function resolveBossFilter(key: BossFilterKey, raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  const options = BOSS_FILTER_OPTIONS[key]
  const byLabel = options.find((option) => option.label === value)
  if (byLabel) return byLabel.code
  if (options.some((option) => option.code === value)) return value
  throw new Error(`INVALID_FILTER:${key}:${raw}`)
}

export function buildBossSearchUrl(input: {
  keyword: string
  cityCode: string
  page: number
  filters?: Partial<Record<BossFilterKey, string>>
}): string {
  const url = new URL('https://www.zhipin.com/web/geek/jobs')
  url.searchParams.set('query', input.keyword)
  url.searchParams.set('city', input.cityCode)
  url.searchParams.set('page', String(input.page))
  if (input.filters) {
    for (const key of BOSS_FILTER_KEYS) {
      const raw = input.filters[key]
      if (raw === undefined || raw === null) continue
      const code = resolveBossFilter(key, raw)
      if (code) url.searchParams.set(key, code)
    }
  }
  return url.toString()
}

export function parseCompanyFilter(raw?: string | null): string[] {
  if (!raw) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(/[,，、]+/)) {
    const value = part.trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

export function matchesCompanyFilter(
  company: string,
  filters: readonly string[]
): boolean {
  const needles = filters
    .map((filter) => filter.trim().toLowerCase())
    .filter(Boolean)
  if (needles.length === 0) return true
  const haystack = company.toLowerCase()
  return needles.some((needle) => haystack.includes(needle))
}

export type BossRunSummary = {
  new: number
  existing: number
  failed: number
  skipped_existing: number
  filtered_out: number
}

export function summarizeBossRun(
  counts: { imported: number; duplicate: number; failed: number },
  skippedExisting: number,
  filteredOut: number
): BossRunSummary {
  return {
    new: counts.imported,
    existing: counts.duplicate,
    failed: counts.failed,
    skipped_existing: skippedExisting,
    filtered_out: filteredOut
  }
}

export type BossCardCandidate = {
  sourceUrl: string
  company?: string
  title?: string
}

export type BossCardSelection<T extends BossCardCandidate> = {
  selected: T[]
  filteredOut: number
  skippedExisting: number
}

// 标题关键词白名单：逗号/全角逗号/顿号分隔，大小写不敏感子串匹配（英文关键词也兼容）
export function parseTitleKeywords(raw?: string | null): string[] {
  if (!raw) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(/[,，、]+/)) {
    const value = part.trim().toLowerCase()
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

export function matchesTitleKeywords(
  title: string,
  keywords: readonly string[]
): boolean {
  if (keywords.length === 0) return true
  const haystack = title.toLowerCase()
  return keywords.some((keyword) => haystack.includes(keyword))
}

export function selectBossCards<T extends BossCardCandidate>(input: {
  jobs: readonly T[]
  companyFilters: readonly string[]
  titleKeywords?: readonly string[]
  jobFilter?: (job: T) => boolean
  isProcessed: (sourceUrl: string) => boolean
  collectedKeys: readonly string[]
  remaining?: number
}): BossCardSelection<T> {
  const selected: T[] = []
  let filteredOut = 0
  let skippedExisting = 0
  const seen = new Set(input.collectedKeys)
  const remaining = input.remaining ?? Number.POSITIVE_INFINITY
  const titleKeywords = input.titleKeywords ?? []
  for (const job of input.jobs) {
    if (selected.length >= remaining) break
    if (!matchesCompanyFilter(job.company ?? '', input.companyFilters)) {
      filteredOut += 1
      continue
    }
    if (!matchesTitleKeywords(job.title ?? '', titleKeywords)) {
      filteredOut += 1
      continue
    }
    if (input.isProcessed(job.sourceUrl) || seen.has(job.sourceUrl)) {
      skippedExisting += 1
      continue
    }
    if (input.jobFilter && !input.jobFilter(job)) {
      filteredOut += 1
      continue
    }
    selected.push(job)
    seen.add(job.sourceUrl)
  }
  return { selected, filteredOut, skippedExisting }
}

export type BossCliFilters = Partial<Record<BossFilterKey, string>>

export const MAX_BOSS_CRAWL_LIMIT = 300

export function resolveEffectiveBossLimit(limit: number, quota: number): number {
  const normalizedLimit = Number.isFinite(limit) ? Math.max(0, Math.round(limit)) : 0
  const normalizedQuota = quota === Number.POSITIVE_INFINITY
    ? Number.POSITIVE_INFINITY
    : Number.isFinite(quota) ? Math.max(0, Math.round(quota)) : 0
  return Math.min(MAX_BOSS_CRAWL_LIMIT, normalizedLimit, normalizedQuota)
}

export type BossCliArgs = {
  keyword: string
  city: string
  pages: number
  limit: number
  throttle: number
  dailyLimit: number
  confirm: string
  api: string
  email: string
  invite: string
  stateDir: string
  resume: boolean
  vbcli: string
  cdpUrl: string
  activeApi: boolean
  autoDetail: boolean
  decodeFont: boolean
  company?: string
  titleKeywords: string[]
  filters: BossCliFilters
  check: boolean
  diffBase?: string
  help: boolean
}

export function parseBossCliArgs(
  argv: string[],
  env: Record<string, string | undefined> = process.env
): BossCliArgs {
  const params = new Map<string, string>()
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (!item.startsWith('--')) continue
    const equal = item.indexOf('=')
    if (equal > 0) {
      params.set(item.slice(2, equal), item.slice(equal + 1))
      continue
    }
    const key = item.slice(2)
    const next = argv[index + 1]
    if (next && !next.startsWith('--')) {
      params.set(key, next)
      index += 1
    } else {
      params.set(key, 'true')
    }
  }
  const clamp = (value: string | undefined, fallback: number, min: number, max: number) => {
    const parsed = Number(value ?? fallback)
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback
  }
  const boundedLimit = (key: 'limit' | 'daily-limit', value: string | undefined, fallback: number) => {
    if (value === undefined) return fallback
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return fallback
    const rounded = Math.round(parsed)
    if (rounded > MAX_BOSS_CRAWL_LIMIT) {
      throw new Error(`LIMIT_EXCEEDED:${key}:${value}`)
    }
    const minimum = key === 'daily-limit' ? 0 : 1
    return Math.min(MAX_BOSS_CRAWL_LIMIT, Math.max(minimum, rounded))
  }
  const boolFlag = (name: string, fallback: boolean) => {
    if (params.has(`no-${name}`)) return false
    const raw = params.get(name)
    if (raw === undefined) return fallback
    return raw !== 'false' && raw !== '0'
  }
  const filters: BossCliFilters = {}
  const help = params.get('help') === 'true'
  const check = params.get('check') === 'true'
  if (!help && !check) {
    for (const key of BOSS_FILTER_KEYS) {
      const raw = params.get(key)
      if (raw === undefined) continue
      const code = resolveBossFilter(key, raw)
      if (code) filters[key] = raw.trim()
    }
  }
  return {
    keyword: params.get('keyword') ?? '',
    city: params.get('city') ?? '全国',
    pages: clamp(params.get('pages'), 8, 1, 20),
    limit: boundedLimit('limit', params.get('limit'), MAX_BOSS_CRAWL_LIMIT),
    throttle: clamp(params.get('throttle'), 3000, 1000, 30000),
    dailyLimit: boundedLimit('daily-limit', params.get('daily-limit'), MAX_BOSS_CRAWL_LIMIT),
    confirm: params.get('confirm') ?? '',
    api: params.get('api') ?? env.JOBLENS_URL ?? 'http://127.0.0.1:8789',
    email: params.get('email') ?? 'demo@joblens.local',
    invite: params.get('invite') ?? env.INVITE_CODE ?? 'JOBLENS-INVITE-2026',
    stateDir: params.get('state-dir') ?? './.boss-crawl',
    resume: params.get('resume') === 'true',
    vbcli: params.get('vbcli') ?? 'vbcli',
    cdpUrl: params.get('cdp-url') ?? env.BOSS_CDP_URL ?? 'http://127.0.0.1:9222',
    activeApi: boolFlag('active-api', true),
    autoDetail: boolFlag('auto-detail', true),
    decodeFont: boolFlag('decode-font', true),
    company: params.get('company'),
    titleKeywords: parseTitleKeywords(params.get('title-keywords')),
    filters,
    check,
    diffBase: params.get('diff-base') ?? undefined,
    help
  }
}
