import type { PreferenceView } from '@/types/job'

type ScoreInput = {
  title: string
  company: string
  city: string
  salaryMin: number | null
  description: string
}

export type RuleResult = {
  score: number
  reasons: string[]
}

function containsAny(text: string, items: string[]) {
  return items.filter((item) => item && text.toLowerCase().includes(item.toLowerCase()))
}

export function scoreByRules(job: ScoreInput, preference: PreferenceView): RuleResult {
  const reasons: string[] = []
  const weights = preference.weights
  const weightTotal = weights.keyword + weights.city + weights.salary + weights.skill || 1
  let score = 0

  const keywordHits = containsAny(`${job.title} ${job.description}`, preference.keywords)
  if (keywordHits.length > 0) {
    score += Math.round(100 * weights.keyword / weightTotal)
    reasons.push(`命中关键词：${keywordHits.slice(0, 3).join('、')}`)
  }

  if (preference.cities.length === 0 || preference.cities.includes(job.city)) {
    score += Math.round(100 * weights.city / weightTotal)
    reasons.push(`城市符合：${job.city}`)
  }

  if (preference.salaryMin && job.salaryMin && job.salaryMin >= preference.salaryMin) {
    score += Math.round(100 * weights.salary / weightTotal)
    reasons.push(`薪资达到预期：${job.salaryMin}K 起`)
  }

  const skillHits = containsAny(job.description, preference.skills)
  if (skillHits.length > 0) {
    score += Math.round(100 * weights.skill / weightTotal)
    reasons.push(`技能相关：${skillHits.slice(0, 4).join('、')}`)
  }

  if (job.company) reasons.push(`公司：${job.company}`)
  return { score: Math.min(100, score), reasons }
}
