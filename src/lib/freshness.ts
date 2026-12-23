export type PublishStatus = 'new' | 'recruiting' | 'unknown'

export type FreshnessFields = {
  publishStatus: PublishStatus
  postedAt: string | null
  hrActiveLabel: string | null
}

const NEW_PATTERN = /^(最新|一周内发布|刚刚发布|最新发布)$/
const RECRUITING_PATTERN = /^(招聘中|超过一周)$/
const ACTIVE_LABEL_PATTERN = /(?:^|[\s·|])((?:(?:刚刚|今日|昨日|本周|本月|\d+日内|半年前)活跃|在线))(?:$|[\s·|])/

function splitLines(text: string) {
  return text
    .split(/\r?\n|；/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function parsePublishStatus(text: string): PublishStatus {
  const lines = splitLines(text)
  if (lines.some((line) => NEW_PATTERN.test(line))) return 'new'
  if (lines.some((line) => RECRUITING_PATTERN.test(line))) return 'recruiting'
  return 'unknown'
}

export function parseHrActiveLabel(text: string): string | null {
  for (const line of splitLines(text)) {
    const match = line.match(ACTIVE_LABEL_PATTERN)
    if (match) return match[1].slice(0, 50)
  }
  return null
}

export function parseFreshnessParts(parts: {
  statusText?: string | null
  hrText?: string | null
}): FreshnessFields {
  return {
    publishStatus: parsePublishStatus(parts.statusText ?? ''),
    postedAt: null,
    hrActiveLabel: parseHrActiveLabel(parts.hrText ?? '')
  }
}

export function parseFreshness(text: string): FreshnessFields {
  return parseFreshnessParts({ statusText: text, hrText: text })
}

export function normalizePublishStatus(value: unknown): PublishStatus {
  return value === 'new' || value === 'recruiting' || value === 'unknown' ? value : 'unknown'
}

export function normalizeHrActiveLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 50) : null
}

export function normalizeDateString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

export function publishStatusLabel(status: PublishStatus | string | null | undefined): string {
  if (status === 'new') return '一周内发布'
  if (status === 'recruiting') return '招聘中'
  return '发布时间未知'
}

export function sortJobsByFreshness<T extends { publishStatus?: string | null; createdAt: string }>(jobs: T[]): T[] {
  const rank = (status?: string | null) => status === 'new' ? 2 : status === 'recruiting' ? 1 : 0
  return [...jobs].sort((left, right) => {
    const rankDiff = rank(right.publishStatus) - rank(left.publishStatus)
    if (rankDiff !== 0) return rankDiff
    return Date.parse(right.createdAt) - Date.parse(left.createdAt)
  })
}
