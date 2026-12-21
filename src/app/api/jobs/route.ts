import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { serializeJob } from '@/lib/jobs'

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const params = new URL(request.url).searchParams
  const query = params.get('query') ?? ''
  const city = params.get('city') ?? ''
  const source = params.get('source') ?? ''
  const salaryMin = Number(params.get('salaryMin') ?? '0')
  const watched = params.get('watched') === 'true'

  const jobs = await db.job.findMany({
    where: {
      userId: user.id,
      expiresAt: { gt: new Date() },
      ...(query ? { OR: [
        { title: { contains: query } },
        { company: { contains: query } },
        { description: { contains: query } }
      ] } : {}),
      ...(city ? { city: { contains: city } } : {}),
      ...(source ? { source } : {}),
      ...(salaryMin > 0 ? { salaryMin: { gte: salaryMin } } : {}),
      ...(watched ? { watchlist: { some: { userId: user.id } } } : {})
    },
    include: {
      matches: { orderBy: { createdAt: 'desc' }, take: 1 },
      watchlist: { where: { userId: user.id }, take: 1 }
    },
    orderBy: { createdAt: 'desc' },
    take: 200
  })
  return NextResponse.json({ jobs: jobs.map(serializeJob) })
}
