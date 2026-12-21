import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { preferenceSchema } from '@/lib/validation'
import type { PreferenceView } from '@/types/job'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const record = await db.preference.findUnique({ where: { userId: user.id } })
  const preference: PreferenceView = record ? {
    keywords: record.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    cities: record.cities.split(',').map((item) => item.trim()).filter(Boolean),
    salaryMin: record.salaryMin,
    experience: record.experience ?? '',
    degree: record.degree ?? '',
    skills: record.skills.split(',').map((item) => item.trim()).filter(Boolean),
    weights: JSON.parse(record.weights) as PreferenceView['weights']
  } : {
    keywords: [], cities: [], salaryMin: null, experience: '', degree: '', skills: [],
    weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
  }
  return NextResponse.json({ preference })
}

export async function PUT(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json()
  const parsed = preferenceSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  const data = parsed.data
  const weights = JSON.stringify(data.weights)
  await db.preference.upsert({
    where: { userId: user.id },
    update: {
      keywords: data.keywords,
      cities: data.cities,
      salaryMin: data.salaryMin,
      experience: data.experience,
      degree: data.degree,
      skills: data.skills,
      weights
    },
    create: {
      userId: user.id,
      keywords: data.keywords,
      cities: data.cities,
      salaryMin: data.salaryMin,
      experience: data.experience,
      degree: data.degree,
      skills: data.skills,
      weights
    }
  })
  return NextResponse.json({ ok: true })
}
