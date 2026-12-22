import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { importBossJob, isBossUrl } from '@/lib/imports/boss'
import { bossImportSchema } from '@/lib/validation'

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const body = await request.json()
  const parsed = bossImportSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400 })
  if (!isBossUrl(parsed.data.sourceUrl)) {
    return NextResponse.json({ error: '仅支持 BOSS 直聘职位链接' }, { status: 400 })
  }

  const { result, warnings } = await importBossJob(user.id, parsed.data)
  if (result.status === 'error') {
    return NextResponse.json({ error: result.error ?? '导入失败', warnings }, { status: 422 })
  }
  return NextResponse.json({ jobId: result.jobId, score: result.score, warnings })
}
