import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { serializeGreetingDraft } from '@/lib/greeting/draft'
import { generateGreeting, hasGreetingProfile } from '@/lib/greeting/generate'
import { serializeGreetingProfile } from '@/lib/greeting/profile'
import { parseStoredList } from '@/lib/job-fields'
import { greetingDraftSchema } from '@/lib/validation'

type Context = { params: { id: string } }

async function findOwnedJob(userId: string, jobId: string) {
  return db.job.findFirst({
    where: { id: jobId, userId },
    select: {
      id: true,
      title: true,
      company: true,
      city: true,
      experience: true,
      degree: true,
      description: true,
      skills: true
    }
  })
}

export async function GET(_request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const job = await db.job.findFirst({
    where: { id: params.id, userId: user.id },
    select: { id: true, greetingDraft: true }
  })
  if (!job) return NextResponse.json({ error: '岗位不存在' }, { status: 404 })

  return NextResponse.json({
    draft: job.greetingDraft ? serializeGreetingDraft(job.greetingDraft) : null
  })
}

export async function POST(_request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const job = await findOwnedJob(user.id, params.id)
  if (!job) return NextResponse.json({ error: '岗位不存在' }, { status: 404 })

  const [profileRecord, preference] = await Promise.all([
    db.greetingProfile.findUnique({ where: { userId: user.id } }),
    db.preference.findUnique({ where: { userId: user.id }, select: { skills: true } })
  ])
  const profile = serializeGreetingProfile(profileRecord)
  const skills = parseStoredList(preference?.skills)
  if (!hasGreetingProfile(profile, skills)) {
    return NextResponse.json({ error: '请先在「偏好匹配」页补充打招呼资料或技能标签' }, { status: 400 })
  }

  try {
    const result = await generateGreeting(
      { ...job, skills: parseStoredList(job.skills) },
      profile,
      skills
    )
    const draft = await db.greetingDraft.upsert({
      where: { userId_jobId: { userId: user.id, jobId: job.id } },
      update: { content: result.content, source: result.source, model: result.model },
      create: {
        userId: user.id,
        jobId: job.id,
        content: result.content,
        source: result.source,
        model: result.model
      }
    })

    return NextResponse.json({ draft: serializeGreetingDraft(draft) })
  } catch (error) {
    console.error('greeting_generate_failed', error)
    return NextResponse.json({ error: '生成打招呼草稿失败，请稍后重试' }, { status: 500 })
  }
}

export async function PUT(request: Request, { params }: Context) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const parsed = greetingDraftSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  }

  const job = await db.job.findFirst({
    where: { id: params.id, userId: user.id },
    select: { id: true }
  })
  if (!job) return NextResponse.json({ error: '岗位不存在' }, { status: 404 })

  const draft = await db.greetingDraft.upsert({
    where: { userId_jobId: { userId: user.id, jobId: job.id } },
    update: { content: parsed.data.content, source: 'manual', model: null },
    create: {
      userId: user.id,
      jobId: job.id,
      content: parsed.data.content,
      source: 'manual',
      model: null
    }
  })

  return NextResponse.json({ draft: serializeGreetingDraft(draft) })
}
