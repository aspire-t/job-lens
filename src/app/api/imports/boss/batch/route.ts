import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { config } from '@/lib/config'
import { importBossJobs, isBossUrl } from '@/lib/imports/boss'
import { logger } from '@/lib/logger'
import { bossBatchImportSchema } from '@/lib/validation'

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin || !origin.startsWith('chrome-extension://')) return {}
  // 配置了扩展 ID 时严格校验；未配置（本机使用）时允许任意扩展来源，接口仍需登录鉴权
  if (config.bossExtensionId && origin !== `chrome-extension://${config.bossExtensionId}`) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  }
}

export async function OPTIONS(request: Request) {
  const headers = corsHeaders(request.headers.get('origin'))
  if (!headers['Access-Control-Allow-Origin']) {
    return NextResponse.json({ error: '来源未被允许' }, { status: 403 })
  }
  return new NextResponse(null, { status: 204, headers })
}

export async function POST(request: Request) {
  const headers = corsHeaders(request.headers.get('origin'))
  if (request.headers.get('origin') && !headers['Access-Control-Allow-Origin']) {
    return NextResponse.json({ error: '来源未被允许' }, { status: 403 })
  }
  if (!config.bossBatchEnabled) {
    return NextResponse.json({ error: '批量导入当前已关闭' }, { status: 403, headers })
  }

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401, headers })

  const body = await request.json()
  const parsed = bossBatchImportSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '输入无效' }, { status: 400, headers })
  }
  if (parsed.data.items.some((item) => !isBossUrl(item.sourceUrl))) {
    return NextResponse.json({ error: '仅支持 BOSS 直聘职位链接' }, { status: 400, headers })
  }

  const summary = await importBossJobs(user.id, parsed.data.items)
  logger.info('boss_batch_imported', {
    userId: user.id,
    total: parsed.data.items.length,
    imported: summary.counts.imported,
    duplicate: summary.counts.duplicate,
    failed: summary.counts.failed
  })
  return NextResponse.json({ ok: true, ...summary }, { headers })
}
