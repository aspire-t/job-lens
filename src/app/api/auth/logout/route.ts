import { NextResponse } from 'next/server'
import { clearSessionCookie } from '@/lib/auth'

export async function GET() {
  clearSessionCookie()
  return NextResponse.redirect(new URL('/', process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:8789'))
}

export async function POST() {
  clearSessionCookie()
  return NextResponse.json({ ok: true })
}
