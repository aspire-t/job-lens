import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { buildInsightPrompt } from '@/lib/insights'
import { loadUserJobInsights } from '@/lib/insights-query'
import { InsightsView } from '@/components/insights/insights-view'

export default async function InsightsPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const insights = await loadUserJobInsights(user.id)
  const prompt = buildInsightPrompt(insights)

  return <InsightsView insights={insights} prompt={prompt} />
}
