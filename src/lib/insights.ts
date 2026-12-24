import { presetKeywords, presetSkills } from '@/lib/options'

export type InsightJob = {
  title: string
  company: string
  city: string
  experience?: string | null
  degree?: string | null
  description?: string | null
  skills?: string[] | null
  salaryMin?: number | null
  salaryMax?: number | null
  salary?: string | null
}

export type DistributionItem = {
  label: string
  count: number
}

export type JobInsights = {
  totalJobs: number
  salaryLabeled: number
  salaryUnlabeled: number
  salaryDistribution: DistributionItem[]
  salaryMedian: number | null
  salaryAverage: number | null
  experience: DistributionItem[]
  degree: DistributionItem[]
  city: DistributionItem[]
  company: DistributionItem[]
  skills: DistributionItem[]
  jdTerms: DistributionItem[]
}

const TOP_N = 10

function cleanLabel(value: string | null | undefined) {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ')
}

function increment(counts: Map<string, number>, label: string) {
  if (!label) return
  counts.set(label, (counts.get(label) ?? 0) + 1)
}

function isAsciiAlnum(char: string) {
  if (!char) return false
  const code = char.charCodeAt(0)
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
}

function containsTerm(lowerText: string, term: string) {
  const lowerTerm = term.toLowerCase()
  if (!lowerTerm) return false
  if (/[^\x00-\x7F]/.test(term)) return lowerText.includes(lowerTerm)

  let from = 0
  while (from <= lowerText.length - lowerTerm.length) {
    const index = lowerText.indexOf(lowerTerm, from)
    if (index === -1) return false
    const before = index > 0 ? lowerText[index - 1] : ''
    const after = index + lowerTerm.length < lowerText.length ? lowerText[index + lowerTerm.length] : ''
    if (!isAsciiAlnum(before) && !isAsciiAlnum(after)) return true
    from = index + 1
  }
  return false
}

function toDistribution(counts: Map<string, number>, limit = TOP_N): DistributionItem[] {
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'))
    .slice(0, Math.max(0, limit))
}

function salaryBound(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return value
}

function salaryValue(job: InsightJob) {
  const min = salaryBound(job.salaryMin)
  const max = salaryBound(job.salaryMax)
  if (min !== null && max !== null) return (min + max) / 2
  return min ?? max
}

function salaryBinLabel(value: number) {
  if (value < 3) return '<3K'
  if (value < 5) return '3-5K'
  if (value < 10) return '5-10K'
  if (value < 20) return '10-20K'
  if (value < 50) return '20-50K'
  return '>=50K'
}

function median(values: number[]) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle]
  return (sorted[middle - 1] + sorted[middle]) / 2
}

function average(values: number[]) {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function buildJdDictionary() {
  const dictionary = new Map<string, string>()
  for (const term of [...presetKeywords, ...presetSkills]) {
    const key = term.toLowerCase()
    if (!dictionary.has(key)) dictionary.set(key, term)
  }
  return Array.from(dictionary.values())
}

const SKILL_VERSION_SUFFIX = /^(.+?)[\s_-]*v?\d+(?:\.\d+)*$/i

function canonicalSkill(
  cleaned: string,
  skillLabels: Map<string, string>
): { key: string; label: string } {
  const lower = cleaned.toLowerCase()
  const exact = skillLabels.get(lower)
  if (exact) return { key: lower, label: exact }
  const match = cleaned.match(SKILL_VERSION_SUFFIX)
  if (match) {
    const baseKey = match[1].trim().toLowerCase()
    const baseLabel = skillLabels.get(baseKey)
    if (baseLabel) return { key: baseKey, label: baseLabel }
  }
  return { key: lower, label: cleaned }
}

export function computeJobInsights(jobs: readonly InsightJob[]): JobInsights {
  const salaryCounts = new Map<string, number>()
  const experienceCounts = new Map<string, number>()
  const degreeCounts = new Map<string, number>()
  const cityCounts = new Map<string, number>()
  const companyCounts = new Map<string, number>()
  const skillCounts = new Map<string, number>()
  const jdTermCounts = new Map<string, number>()

  const salaryValues: number[] = []
  const skillLabels = new Map<string, string>()
  for (const skill of presetSkills) skillLabels.set(skill.toLowerCase(), skill)
  const jdDictionary = buildJdDictionary()

  for (const job of jobs) {
    const experience = cleanLabel(job.experience)
    if (experience) increment(experienceCounts, experience)

    const degree = cleanLabel(job.degree)
    if (degree) increment(degreeCounts, degree)

    const city = cleanLabel(job.city)
    if (city) increment(cityCounts, city)

    const company = cleanLabel(job.company)
    if (company) increment(companyCounts, company)

    const salary = salaryValue(job)
    if (salary !== null) {
      salaryValues.push(salary)
      increment(salaryCounts, salaryBinLabel(salary))
    }

    const title = cleanLabel(job.title)
    const description = cleanLabel(job.description)
    const searchText = `${title} ${description}`.toLowerCase()

    const jobSkillKeys = new Set<string>()
    for (const rawSkill of job.skills ?? []) {
      if (typeof rawSkill !== 'string') continue
      const cleaned = cleanLabel(rawSkill)
      if (!cleaned) continue
      const canonical = canonicalSkill(cleaned, skillLabels)
      if (jobSkillKeys.has(canonical.key)) continue
      jobSkillKeys.add(canonical.key)
      let label = canonical.label
      if (!skillLabels.has(canonical.key)) {
        label = cleaned
        skillLabels.set(canonical.key, label)
      }
      increment(skillCounts, label)
    }

    for (const skill of presetSkills) {
      const key = skill.toLowerCase()
      if (jobSkillKeys.has(key)) continue
      if (!containsTerm(searchText, skill)) continue
      jobSkillKeys.add(key)
      increment(skillCounts, skill)
    }

    for (const term of jdDictionary) {
      if (containsTerm(searchText, term)) increment(jdTermCounts, term)
    }
  }

  return {
    totalJobs: jobs.length,
    salaryLabeled: salaryValues.length,
    salaryUnlabeled: jobs.length - salaryValues.length,
    salaryDistribution: toDistribution(salaryCounts),
    salaryMedian: median(salaryValues),
    salaryAverage: average(salaryValues),
    experience: toDistribution(experienceCounts),
    degree: toDistribution(degreeCounts),
    city: toDistribution(cityCounts),
    company: toDistribution(companyCounts),
    skills: toDistribution(skillCounts),
    jdTerms: toDistribution(jdTermCounts)
  }
}

function formatDistribution(items: DistributionItem[]) {
  if (items.length === 0) return '暂无数据'
  return items.map((item) => `${item.label}（${item.count}）`).join('、')
}

function formatSalary(value: number | null) {
  if (value === null) return '暂无数据'
  return `${Math.round(value * 10) / 10}K`
}

export function buildInsightPrompt(insights: JobInsights): string {
  const lines = [
    '你是求职准备助手。请仅基于以下本地岗位库统计信息，帮助我补齐技能并准备求职材料与面试；不要假装读取 BOSS 直聘或其他外部数据，不得虚构我的个人经历、项目、学历或技能。',
    '基于以上统计，不虚构经历。',
    ''
  ]

  if (insights.totalJobs === 0) {
    lines.push('注意：当前本地岗位库为空。请只给出通用的资料准备清单，并提醒我先导入岗位；不要编造岗位或个人经历。')
    lines.push('')
  }

  lines.push(
    '## 本地岗位统计摘要',
    `- 岗位总数：${insights.totalJobs}`,
    `- 薪资标注：已标注 ${insights.salaryLabeled} 个，未标注 ${insights.salaryUnlabeled} 个`,
    `- 薪资中位数：${formatSalary(insights.salaryMedian)}`,
    `- 薪资均值：${formatSalary(insights.salaryAverage)}`,
    `- 薪资分布：${formatDistribution(insights.salaryDistribution)}`,
    `- 经验分布：${formatDistribution(insights.experience)}`,
    `- 学历分布：${formatDistribution(insights.degree)}`,
    `- 城市分布：${formatDistribution(insights.city)}`,
    `- 公司分布：${formatDistribution(insights.company)}`,
    `- 高频技能：${formatDistribution(insights.skills)}`,
    `- JD 高频词：${formatDistribution(insights.jdTerms)}`,
    '',
    '请严格依据以上统计输出以下四部分；遇到信息不足时明确说明需要我补充，不要编造：',
    '### 一、技能补齐',
    '对照高频技能与 JD 高频词，列出需要补齐的技能、优先级与学习/练习建议。',
    '### 二、项目/工作经历改写',
    '给出项目或工作经历的改写方向与示例句式；只能使用我后续提供的真实经历，不得虚构数字、职责或成果。',
    '### 三、面试准备',
    '根据高频技能、经验与学历要求，列出可能的面试问题与准备重点。',
    '### 四、投递策略',
    '结合城市、公司、薪资分布，给出投递优先级、目标岗位类型与薪资沟通建议。',
    '',
    '请始终基于以上统计，不虚构经历。'
  )

  return lines.join('\n')
}
