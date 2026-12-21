'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LayoutGrid, List, RefreshCw } from 'lucide-react'
import { JobCard } from '@/components/jobs/job-card'
import { JobFiltersBar } from '@/components/jobs/job-filters'
import { JobTable } from '@/components/jobs/job-table'
import { ManualImportPanel } from '@/components/import/manual-import-panel'
import { BrowserImportButton } from '@/components/import/browser-import-button'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { useJobs } from '@/hooks/useJobs'

export default function JobsPage() {
  const { jobs, filters, setFilters, loading, reload } = useJobs()
  const toast = useToast()
  const [view, setView] = useState<'card' | 'table'>('card')
  const [importOpen, setImportOpen] = useState(false)

  const stats = useMemo(() => ({
    total: jobs.length,
    highMatch: jobs.filter((job) => (job.score ?? 0) >= 80).length,
    watched: jobs.filter((job) => job.watched).length
  }), [jobs])

  async function toggleWatch(id: string) {
    const job = jobs.find((item) => item.id === id)
    const response = await fetch(`/api/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ watched: !job?.watched })
    })
    if (response.ok) {
      toast.show(job?.watched ? '已取消收藏' : '已收藏岗位')
      reload()
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">岗位看板</h1>
          <p className="mt-1 text-sm text-slate-400">共 {stats.total} 个岗位，{stats.highMatch} 个高匹配，{stats.watched} 个已收藏。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BrowserImportButton />
          <Button onClick={() => setImportOpen(true)}>导入 JD</Button>
          <Button variant="secondary" onClick={reload} aria-label="刷新岗位"><RefreshCw className="h-4 w-4" aria-hidden /></Button>
          <div className="flex rounded-xl border border-white/10 p-1">
            <button type="button" onClick={() => setView('card')} aria-label="卡片视图" className={`rounded-lg p-2 ${view === 'card' ? 'bg-white/10 text-ink' : 'text-muted'}`}><LayoutGrid className="h-4 w-4" aria-hidden /></button>
            <button type="button" onClick={() => setView('table')} aria-label="表格视图" className={`rounded-lg p-2 ${view === 'table' ? 'bg-white/10 text-ink' : 'text-muted'}`}><List className="h-4 w-4" aria-hidden /></button>
          </div>
        </div>
      </section>

      <JobFiltersBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters({ query: '', city: '', source: '', salaryMin: '', watched: false })}
      />

      {loading ? (
        <div className="panel p-10 text-center text-sm text-muted">正在读取岗位情报...</div>
      ) : jobs.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="text-base font-medium">还没有岗位。粘贴一段 JD，开始建立你的岗位库。</p>
          <Button className="mt-5" onClick={() => setImportOpen(true)}>导入第一段 JD</Button>
        </div>
      ) : view === 'card' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {jobs.map((job) => <JobCard key={job.id} job={job} onWatch={toggleWatch} />)}
        </div>
      ) : (
        <JobTable jobs={jobs} />
      )}

      <Dialog open={importOpen} title="导入岗位 JD" onClose={() => setImportOpen(false)}>
        <ManualImportPanel />
      </Dialog>
      <p className="text-xs text-muted">需要查看完整 JD 与匹配理由？<Link href="/preferences" className="text-brand-cyan hover:underline">先完善偏好</Link>。</p>
    </div>
  )
}
