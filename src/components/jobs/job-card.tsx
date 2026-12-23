import Link from 'next/link'
import { Bookmark, MapPin, Wallet } from 'lucide-react'
import { FreshnessBadge } from './freshness-badge'
import { SourceBadge } from './source-badge'
import { MatchScore } from '@/components/match/match-score'
import { salaryLabel } from '@/lib/normalize'
import type { JobView } from '@/types/job'

export function JobCard({ job, onWatch, watching }: { job: JobView; onWatch?: (id: string) => void; watching?: boolean }) {
  const isFresh = Date.now() - new Date(job.createdAt).getTime() < 1000 * 60 * 60 * 24
  return (
    <article className="panel panel-hover p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/jobs/${job.id}`} className="truncate text-lg font-semibold leading-7 text-ink hover:text-brand-cyan">
              {job.title}
            </Link>
            {isFresh && <span className="h-2 w-2 rounded-full bg-brand-cyan shadow-[0_0_0_4px_rgba(34,211,238,0.15)]" aria-label="新增岗位" />}
          </div>
          <p className="mt-1.5 text-[15px] font-medium text-subtle">{job.company}</p>
        </div>
        <button
          type="button"
          onClick={() => onWatch?.(job.id)}
          aria-label={watching ? '取消收藏' : '收藏岗位'}
          className={`shrink-0 rounded-xl border p-2.5 transition ${watching ? 'border-brand-cyan/50 bg-brand-cyan/10 text-cyan-200' : 'border-white/15 text-subtle hover:border-white/30 hover:text-ink'}`}
        >
          <Bookmark className={`h-4 w-4 ${watching ? 'fill-current' : ''}`} aria-hidden />
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-subtle">
        <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-muted" aria-hidden />{job.city}</span>
        <span className="inline-flex items-center gap-1.5 text-base font-semibold text-ink"><Wallet className="h-4 w-4 text-brand-cyan" aria-hidden />{salaryLabel(job.salaryMin, job.salaryMax)}</span>
        {job.experience && job.experience !== '未注明' && <span>{job.experience}</span>}
        {job.degree && job.degree !== '未注明' && <span>{job.degree}</span>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        <FreshnessBadge status={job.publishStatus} />
        {job.hrActiveLabel && <span>HR {job.hrActiveLabel}</span>}
        <span>首次发现 {new Date(job.createdAt).toLocaleDateString('zh-CN')}</span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <SourceBadge source={job.source} />
        <MatchScore score={job.score} reasons={job.reasons} />
      </div>
    </article>
  )
}
