import Link from 'next/link'
import { FreshnessBadge } from './freshness-badge'
import { salaryLabel } from '@/lib/normalize'
import type { JobView } from '@/types/job'

export function JobTable({ jobs }: { jobs: JobView[] }) {
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-white/10 bg-raised text-xs text-subtle">
            <tr>
              <th className="px-5 py-4 font-medium">岗位</th>
              <th className="px-5 py-4 font-medium">公司</th>
              <th className="px-5 py-4 font-medium">城市</th>
              <th className="px-5 py-4 font-medium">薪资</th>
              <th className="px-5 py-4 font-medium">发布状态</th>
              <th className="px-5 py-4 font-medium">匹配</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                <td className="px-5 py-4 font-medium text-ink">
                  <Link href={`/jobs/${job.id}`} className="hover:text-brand-cyan">{job.title}</Link>
                  {job.hrActiveLabel && <p className="mt-1 text-xs font-normal text-muted">HR {job.hrActiveLabel}</p>}
                </td>
                <td className="px-5 py-4 text-subtle">{job.company}</td>
                <td className="px-5 py-4 text-subtle">{job.city}</td>
                <td className="px-5 py-4 font-semibold text-ink">{salaryLabel(job.salaryMin, job.salaryMax)}</td>
                <td className="px-5 py-4"><FreshnessBadge status={job.publishStatus} /></td>
                <td className="px-5 py-4 font-semibold text-cyan-200">{job.score ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
