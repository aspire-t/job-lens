import { NextResponse } from 'next/server'
import { setSessionCookie } from '@/lib/auth'
import { db } from '@/lib/db'
import { isInviteValid, markInviteUsed } from '@/lib/invite'
import { logger } from '@/lib/logger'
import { loginSchema } from '@/lib/validation'

export async function POST(request: Request) {
  const body = await request.json()
  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  }
  const valid = await isInviteValid(parsed.data.inviteCode)
  if (!valid) {
    logger.warn('invite_rejected', { email: parsed.data.email })
    return NextResponse.json({ error: '邀请码无效' }, { status: 401 })
  }
  const user = await db.user.upsert({
    where: { email: parsed.data.email },
    update: {},
    create: { email: parsed.data.email, name: parsed.data.email.split('@')[0] }
  })
  await markInviteUsed(parsed.data.inviteCode, user.id)
  setSessionCookie(user.id)
  logger.info('login_success', { userId: user.id })
  return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } })
}
