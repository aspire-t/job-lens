import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { sortJobsByFreshness } from '@/lib/freshness'
import { serializeJob } from '@/lib/jobs'

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const params = new URL(request.url).searchParams
  const query = params.get('query') ?? ''
  const city = params.get('city') ?? ''
  const company = params.get('company') ?? ''
  const experience = params.get('experience') ?? ''
  const degree = params.get('degree') ?? ''
  const source = params.get('source') ?? ''
  const salaryMin = Number(params.get('salaryMin') ?? '0')
  const matchMin = Number(params.get('matchMin') ?? '0')
  const watched = params.get('watched') === 'true'
  const publishStatusParam = params.get('publishStatus') ?? ''
  const publishStatus = ['new', 'recruiting', 'unknown'].includes(publishStatusParam) ? publishStatusParam : ''
  const sort = params.get('sort') ?? 'recent'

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
      ...(company ? { company: { contains: company } } : {}),
      ...(experience ? { experience: { contains: experience } } : {}),
      ...(degree ? { degree: { contains: degree } } : {}),
      ...(source ? { source } : {}),
      ...(salaryMin > 0 ? { salaryMin: { gte: salaryMin } } : {}),
      ...(matchMin > 0 ? { matches: { some: { userId: user.id, score: { gte: matchMin } } } } : {}),
      ...(watched ? { watchlist: { some: { userId: user.id } } } : {}),
      ...(publishStatus ? { publishStatus } : {})
    },
    include: {
      matches: { orderBy: { createdAt: 'desc' }, take: 1 },
      watchlist: { where: { userId: user.id }, take: 1 }
    },
    orderBy: { createdAt: 'desc' },
    take: 200
  })
  const views = jobs.map(serializeJob)
  return NextResponse.json({ jobs: sort === 'freshness' ? sortJobsByFreshness(views) : views })
}
