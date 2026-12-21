import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { watchlistSchema } from '@/lib/validation'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const items = await db.watchlistItem.findMany({
    where: { userId: user.id },
    include: { job: { include: { matches: { orderBy: { createdAt: 'desc' }, take: 1 } } } },
    orderBy: { createdAt: 'desc' }
  })
  return NextResponse.json({ items })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json()
  const parsed = watchlistSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: '输入无效' }, { status: 400 })
  const item = await db.watchlistItem.upsert({
    where: { userId_jobId: { userId: user.id, jobId: parsed.data.jobId } },
    update: { note: parsed.data.note ?? '' },
    create: { userId: user.id, jobId: parsed.data.jobId, note: parsed.data.note ?? '' }
  })
  await db.notification.create({
    data: { userId: user.id, jobId: parsed.data.jobId, type: 'watch', message: '已加入监控列表' }
  })
  return NextResponse.json({ item })
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const jobId = new URL(request.url).searchParams.get('jobId') ?? ''
  if (!jobId) return NextResponse.json({ error: '缺少岗位 ID' }, { status: 400 })
  await db.watchlistItem.deleteMany({ where: { userId: user.id, jobId } })
  return NextResponse.json({ ok: true })
}
