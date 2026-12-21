import type { PreferenceView } from '@/types/job'
import { explainWithLLM } from './llm'
import { scoreByRules } from './rules'

type MatchInput = {
  title: string
  company: string
  city: string
  salaryMin: number | null
  description: string
}

export async function matchJob(input: MatchInput, preference: PreferenceView) {
  const ruleResult = scoreByRules(input, preference)
  const explanation = await explainWithLLM(input.title, preference)
  const reasons = explanation ? [explanation, ...ruleResult.reasons] : ruleResult.reasons
  return { score: ruleResult.score, reasons: reasons.slice(0, 6) }
}
