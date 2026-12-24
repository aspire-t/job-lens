import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { loadUserJobInsights } from '@/lib/insights-query'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const insights = await loadUserJobInsights(user.id)
  return NextResponse.json({ insights })
}
