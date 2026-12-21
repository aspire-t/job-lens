import { createHmac, timingSafeEqual } from 'crypto'
import { cookies } from 'next/headers'
import { config } from './config'
import { db } from './db'
import type { SessionUser } from '@/types/user'

const COOKIE_NAME = 'joblens_session'
const MAX_AGE = 7 * 24 * 60 * 60

function sign(value: string) {
  return createHmac('sha256', config.sessionSecret).update(value).digest('base64url')
}

function createToken(userId: string) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + MAX_AGE * 1000 })).toString('base64url')
  return `${payload}.${sign(payload)}`
}

function verifyToken(token: string | undefined) {
  if (!token) return null
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null
  const expected = sign(payload)
  if (signature.length !== expected.length) return null
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string; exp: number }
  if (data.exp < Date.now()) return null
  return data.sub
}

export function setSessionCookie(userId: string) {
  cookies().set(COOKIE_NAME, createToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE
  })
}

export function clearSessionCookie() {
  cookies().set(COOKIE_NAME, '', { httpOnly: true, path: '/', maxAge: 0 })
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const userId = verifyToken(cookies().get(COOKIE_NAME)?.value)
  if (!userId) return null
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true } })
  return user
}
