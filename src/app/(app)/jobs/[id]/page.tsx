import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Building2, CalendarClock, MapPin, Wallet } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { SourceBadge } from '@/components/jobs/source-badge'
import { MatchScore } from '@/components/match/match-score'
import { GreetingDraftPanel } from '@/components/greeting/greeting-draft-panel'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { publishStatusLabel } from '@/lib/freshness'
import { serializeGreetingDraft } from '@/lib/greeting/draft'
import { hasGreetingProfile } from '@/lib/greeting/generate'
import { serializeGreetingProfile } from '@/lib/greeting/profile'
import { parseStoredList } from '@/lib/job-fields'
import { serializeJob } from '@/lib/jobs'
import { salaryLabel } from '@/lib/normalize'

export default async function JobDetailPage({ params }: { params: { id: string } }) {
  const user = await getCurrentUser()
  if (!user) notFound()
  const job = await db.job.findFirst({
    where: { id: params.id, userId: user.id },
    include: {
      matches: { orderBy: { createdAt: 'desc' }, take: 1 },
      watchlist: { where: { userId: user.id }, take: 1 },
      greetingDraft: true
    }
  })
  if (!job) notFound()
  const view = serializeJob(job)
  const [profileRecord, preference] = await Promise.all([
    db.greetingProfile.findUnique({ where: { userId: user.id } }),
    db.preference.findUnique({ where: { userId: user.id }, select: { skills: true } })
  ])
  const profileReady = hasGreetingProfile(
    serializeGreetingProfile(profileRecord),
    parseStoredList(preference?.skills)
  )
  const initialDraft = job.greetingDraft ? serializeGreetingDraft(job.greetingDraft) : null

  return (
    <div className="space-y-6">
      <Link href="/jobs" className="inline-flex items-center gap-2 text-sm font-medium text-subtle transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        返回岗位看板
      </Link>

      <section className="panel p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold leading-tight text-ink">{view.title}</h1>
              <SourceBadge source={view.source} />
            </div>
            <p className="mt-3 text-base text-subtle">{view.company}</p>
            <div className="mt-6 grid gap-3 text-sm text-subtle sm:grid-cols-2">
              <span className="inline-flex items-center gap-2"><Building2 className="h-4 w-4 text-muted" aria-hidden />{view.company}</span>
              <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 text-muted" aria-hidden />{view.city}</span>
              <span className="inline-flex items-center gap-2 text-base font-semibold text-ink"><Wallet className="h-4 w-4 text-brand-cyan" aria-hidden />{salaryLabel(view.salaryMin, view.salaryMax)}</span>
              <span className="inline-flex items-center gap-2"><CalendarClock className="h-4 w-4 text-muted" aria-hidden />缓存至 {new Date(view.expiresAt).toLocaleDateString('zh-CN')}</span>
              <span className="inline-flex items-center gap-2">发布状态：{publishStatusLabel(view.publishStatus)}{view.postedAt ? ` ${new Date(view.postedAt).toLocaleDateString('zh-CN')}` : ''}</span>
              <span className="inline-flex items-center gap-2">首次发现：{new Date(view.createdAt).toLocaleString('zh-CN')}</span>
              <span className="inline-flex items-center gap-2">HR 活跃：{view.hrActiveLabel ?? (view.hrActiveAt ? new Date(view.hrActiveAt).toLocaleDateString('zh-CN') : '未知')}</span>
            </div>
          </div>
          <div className="min-w-[140px] rounded-2xl border border-cyan-300/20 bg-cyan-400/10 px-6 py-5 text-center">
            <p className="text-sm text-cyan-200">匹配分</p>
            <p className="mt-1 text-4xl font-bold text-cyan-100">{view.score ?? '—'}</p>
          </div>
        </div>
        <div className="mt-7 flex flex-wrap gap-2">
          {view.experience && view.experience !== '未注明' && <Badge tone="blue">{view.experience}</Badge>}
          {view.degree && view.degree !== '未注明' && <Badge tone="violet">{view.degree}</Badge>}
          {view.watched && <Badge tone="green">已收藏</Badge>}
        </div>
        {(view.skills.length > 0 || view.benefits.length > 0 || view.recruiterName || view.recruiterTitle) && (
          <div className="mt-6 space-y-4 border-t border-white/10 pt-5 text-sm text-subtle">
            {(view.recruiterName || view.recruiterTitle) && (
              <p>
                <span className="text-muted">招聘者：</span>
                <span className="text-ink">{[view.recruiterName, view.recruiterTitle].filter(Boolean).join(' · ')}</span>
              </p>
            )}
            {view.skills.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted">技能：</span>
                {view.skills.map((skill) => <Badge key={skill} tone="cyan">{skill}</Badge>)}
              </div>
            )}
            {view.benefits.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted">福利：</span>
                {view.benefits.map((benefit) => <Badge key={benefit} tone="green">{benefit}</Badge>)}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="panel p-8">
        <h2 className="section-title">职位描述</h2>
        <p className="mt-5 whitespace-pre-wrap text-[15px] leading-8 text-subtle">{view.description}</p>
        {view.sourceUrl && (
          <a href={view.sourceUrl} target="_blank" rel="noreferrer" className="mt-6 inline-block text-sm font-medium text-cyan-200 hover:underline">
            查看原始链接
          </a>
        )}
      </section>

      <GreetingDraftPanel jobId={view.id} initialDraft={initialDraft} profileReady={profileReady} />

      <section className="panel p-8">
        <h2 className="section-title">匹配理由</h2>
        <div className="mt-5"><MatchScore score={view.score} reasons={view.reasons} /></div>
        {view.reasons.length > 0 && (
          <ul className="mt-5 space-y-3 text-[15px] leading-7 text-subtle">
            {view.reasons.map((reason) => <li key={reason}>· {reason}</li>)}
          </ul>
        )}
      </section>
    </div>
  )
}
