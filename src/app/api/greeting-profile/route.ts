import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { serializeGreetingProfile } from '@/lib/greeting/profile'
import { greetingProfileSchema } from '@/lib/validation'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const record = await db.greetingProfile.findUnique({ where: { userId: user.id } })
  return NextResponse.json({ profile: serializeGreetingProfile(record) })
}

export async function PUT(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const body = await request.json().catch(() => null) as { profile?: unknown } | null
  const parsed = greetingProfileSchema.safeParse(body?.profile)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  }

  const profile = parsed.data
  const saved = await db.greetingProfile.upsert({
    where: { userId: user.id },
    update: profile,
    create: { userId: user.id, ...profile }
  })

  return NextResponse.json({ profile: serializeGreetingProfile(saved) })
}
