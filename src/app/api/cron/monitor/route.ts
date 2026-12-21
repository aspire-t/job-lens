import { NextResponse } from 'next/server'
import { config } from '@/lib/config'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { connectors } from '@/lib/connectors/registry'

export async function GET(request: Request) {
  const secret = new URL(request.url).searchParams.get('secret')
  if (secret !== config.cronSecret) return NextResponse.json({ error: '无权访问' }, { status: 401 })
  const publicConnectors = connectors.filter((connector) => connector.id === 'public-api' || connector.id === 'commercial-scraper')
  const warnings = publicConnectors.map((connector) => ({
    id: connector.id,
    enabled: connector.isEnabled({ userId: 'cron', enabled: false, allowCommercial: false }),
    warning: '默认禁用，未执行 BOSS 直聘自动化抓取'
  }))
  const stats = {
    jobs: await db.job.count(),
    notifications: await db.notification.count({ where: { readAt: null } })
  }
  logger.info('monitor_run', { jobs: stats.jobs, notifications: stats.notifications })
  return NextResponse.json({ ok: true, warnings, stats })
}
