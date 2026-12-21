import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { serializeJob } from '@/lib/jobs'

type Context = { params: { id: string } }

export async function GET(_request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const job = await db.job.findFirst({
    where: { id: params.id, userId: user.id },
    include: {
      matches: { orderBy: { createdAt: 'desc' }, take: 1 },
      watchlist: { where: { userId: user.id }, take: 1 }
    }
  })
  if (!job) return NextResponse.json({ error: '岗位不存在' }, { status: 404 })
  return NextResponse.json({ job: serializeJob(job) })
}

export async function PATCH(request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json() as { watched?: boolean; note?: string }
  const job = await db.job.findFirst({ where: { id: params.id, userId: user.id } })
  if (!job) return NextResponse.json({ error: '岗位不存在' }, { status: 404 })

  if (body.watched === true) {
    await db.watchlistItem.upsert({
      where: { userId_jobId: { userId: user.id, jobId: job.id } },
      update: { note: body.note ?? '' },
      create: { userId: user.id, jobId: job.id, note: body.note ?? '' }
    })
  }
  if (body.watched === false) {
    await db.watchlistItem.deleteMany({ where: { userId: user.id, jobId: job.id } })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  await db.job.deleteMany({ where: { id: params.id, userId: user.id } })
  await db.notification.deleteMany({ where: { userId: user.id, jobId: params.id } })
  return NextResponse.json({ ok: true })
}
