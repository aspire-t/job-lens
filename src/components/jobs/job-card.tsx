import Link from 'next/link'
import { Bookmark, Building2, MapPin, Wallet } from 'lucide-react'
import { SourceBadge } from './source-badge'
import { MatchScore } from '@/components/match/match-score'
import { salaryLabel } from '@/lib/normalize'
import type { JobView } from '@/types/job'

export function JobCard({ job, onWatch, watching }: { job: JobView; onWatch?: (id: string) => void; watching?: boolean }) {
  const isFresh = Date.now() - new Date(job.createdAt).getTime() < 1000 * 60 * 60 * 24
  return (
    <article className="panel panel-hover p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link href={`/jobs/${job.id}`} className="truncate text-base font-semibold hover:text-brand-cyan">
              {job.title}
            </Link>
            {isFresh && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand-cyan" aria-label="新增岗位" />}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" aria-hidden />{job.company}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{job.city}</span>
            <span className="inline-flex items-center gap-1"><Wallet className="h-3.5 w-3.5" aria-hidden />{salaryLabel(job.salaryMin, job.salaryMax)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onWatch?.(job.id)}
          aria-label={watching ? '取消收藏' : '收藏岗位'}
          className={`rounded-lg border p-2 transition ${watching ? 'border-brand-cyan/40 bg-brand-cyan/10 text-brand-cyan' : 'border-white/10 text-muted hover:text-ink'}`}
        >
          <Bookmark className={`h-4 w-4 ${watching ? 'fill-current' : ''}`} aria-hidden />
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <SourceBadge source={job.source} />
        <MatchScore score={job.score} reasons={job.reasons} />
      </div>
    </article>
  )
}
