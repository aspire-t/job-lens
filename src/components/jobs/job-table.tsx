import Link from 'next/link'
import { salaryLabel } from '@/lib/normalize'
import type { JobView } from '@/types/job'

export function JobTable({ jobs }: { jobs: JobView[] }) {
  return (
    <div className="panel overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-white/10 text-xs text-muted">
          <tr>
            <th className="px-4 py-3">岗位</th>
            <th className="px-4 py-3">公司</th>
            <th className="px-4 py-3">城市</th>
            <th className="px-4 py-3">薪资</th>
            <th className="px-4 py-3">匹配</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} className="border-b border-white/5 last:border-0 hover:bg-white/5">
              <td className="px-4 py-3"><Link href={`/jobs/${job.id}`} className="hover:text-brand-cyan">{job.title}</Link></td>
              <td className="px-4 py-3 text-slate-400">{job.company}</td>
              <td className="px-4 py-3 text-slate-400">{job.city}</td>
              <td className="px-4 py-3 text-slate-300">{salaryLabel(job.salaryMin, job.salaryMax)}</td>
              <td className="px-4 py-3 text-brand-cyan">{job.score ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
