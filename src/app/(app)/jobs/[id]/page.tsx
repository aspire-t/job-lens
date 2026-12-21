import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Building2, CalendarClock, MapPin, Wallet } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { SourceBadge } from '@/components/jobs/source-badge'
import { MatchScore } from '@/components/match/match-score'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { serializeJob } from '@/lib/jobs'
import { salaryLabel } from '@/lib/normalize'

export default async function JobDetailPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) notFound()
  const job = await db.job.findFirst({
    where: { id: params.id, userId: user.id },
    include: {
      matches: { orderBy: { createdAt: 'desc' }, take: 1 },
      watchlist: { where: { userId: user.id }, take: 1 }
    }
  })
  if (!job) notFound()
  const view = serializeJob(job)

  return (
    <div className="space-y-6">
      <Link href="/jobs" className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        返回岗位看板
      </Link>
      <section className="panel p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{view.title}</h1>
              <SourceBadge source={view.source} />
            </div>
            <div className="mt-4 grid gap-2 text-sm text-slate-400 sm:grid-cols-2">
              <span className="inline-flex items-center gap-2"><Building2 className="h-4 w-4" aria-hidden />{view.company}</span>
              <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4" aria-hidden />{view.city}</span>
              <span className="inline-flex items-center gap-2"><Wallet className="h-4 w-4" aria-hidden />{salaryLabel(view.salaryMin, view.salaryMax)}</span>
              <span className="inline-flex items-center gap-2"><CalendarClock className="h-4 w-4" aria-hidden />缓存至 {new Date(view.expiresAt).toLocaleDateString('zh-CN')}</span>
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-center">
            <p className="text-xs text-muted">匹配分</p>
            <p className="mt-1 text-3xl font-semibold text-brand-cyan">{view.score ?? '—'}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Badge tone="blue">{view.experience ?? '经验未注明'}</Badge>
          <Badge tone="violet">{view.degree ?? '学历未注明'}</Badge>
          {view.watched && <Badge tone="green">已收藏</Badge>}
        </div>
      </section>

      <section className="panel p-7">
        <h2 className="text-lg font-semibold">职位描述</h2>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-300">{view.description}</p>
        {view.sourceUrl && (
          <a href={view.sourceUrl} target="_blank" rel="noreferrer" className="mt-5 inline-block text-sm text-brand-cyan hover:underline">
            查看原始链接
          </a>
        )}
      </section>

      <section className="panel p-7">
        <h2 className="text-lg font-semibold">匹配理由</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <MatchScore score={view.score} reasons={view.reasons} />
        </div>
        {view.reasons.length > 0 && (
          <ul className="mt-4 space-y-2 text-sm text-slate-300">
            {view.reasons.map((reason) => <li key={reason}>· {reason}</li>)}
          </ul>
        )}
      </section>
    </div>
  )
}
