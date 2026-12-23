'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LayoutGrid, List, RefreshCw } from 'lucide-react'
import { JobCard } from '@/components/jobs/job-card'
import { JobFiltersBar } from '@/components/jobs/job-filters'
import { JobTable } from '@/components/jobs/job-table'
import { ManualImportPanel } from '@/components/import/manual-import-panel'
import { BrowserImportButton } from '@/components/import/browser-import-button'
import { BossImportButton } from '@/components/import/boss-import-panel'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toast'
import { useJobs } from '@/hooks/useJobs'
import { useOptions } from '@/hooks/useOptions'

export default function JobsPage() {
  const { jobs, filters, setFilters, loading, reload } = useJobs()
  const { options } = useOptions()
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
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-surface px-7 py-7">
        <div className="scanline absolute -top-16 left-0 h-32 w-2/3 animate-sweep" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm text-cyan-200">
              <span className="h-2 w-2 rounded-full bg-brand-cyan" aria-hidden />
              岗位情报已就绪
            </div>
            <h1 className="hero-title">岗位看板</h1>
            <p className="muted-copy mt-2">把主动收集的岗位整理成可判断的机会清单。</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BossImportButton />
            <BrowserImportButton />
            <Button onClick={() => setImportOpen(true)}>导入 JD</Button>
            <Button variant="secondary" onClick={reload} aria-label="刷新岗位"><RefreshCw className="h-4 w-4" aria-hidden /></Button>
            <div className="flex rounded-xl border border-white/15 p-1">
              <button type="button" onClick={() => setView('card')} aria-label="卡片视图" className={`rounded-lg p-2 ${view === 'card' ? 'bg-white/10 text-ink' : 'text-muted'}`}><LayoutGrid className="h-4 w-4" aria-hidden /></button>
              <button type="button" onClick={() => setView('table')} aria-label="表格视图" className={`rounded-lg p-2 ${view === 'table' ? 'bg-white/10 text-ink' : 'text-muted'}`}><List className="h-4 w-4" aria-hidden /></button>
            </div>
          </div>
        </div>
        <div className="relative mt-7 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">当前岗位</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">高匹配岗位</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-200">{stats.highMatch}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">已收藏</p>
            <p className="mt-1 text-2xl font-semibold text-cyan-200">{stats.watched}</p>
          </div>
        </div>
      </section>

      <JobFiltersBar
        filters={filters}
        options={options}
        onChange={setFilters}
        onReset={() => setFilters({ query: '', city: '', company: '', experience: '', degree: '', source: '', salaryMin: '', matchMin: '', watched: false, publishStatus: '', sort: 'recent' })}
      />

      {loading ? (
        <div className="panel p-12 text-center text-subtle">正在读取岗位情报...</div>
      ) : jobs.length === 0 ? (
        <div className="panel p-12 text-center">
          <p className="section-title">还没有岗位。粘贴一段 JD，开始建立你的岗位库。</p>
          <Button className="mt-6" onClick={() => setImportOpen(true)}>导入第一段 JD</Button>
        </div>
      ) : view === 'card' ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {jobs.map((job) => <JobCard key={job.id} job={job} onWatch={toggleWatch} />)}
        </div>
      ) : (
        <JobTable jobs={jobs} />
      )}

      <Dialog open={importOpen} title="导入岗位 JD" onClose={() => setImportOpen(false)}>
        <ManualImportPanel />
      </Dialog>
      <p className="text-sm text-muted">需要查看完整 JD 与匹配理由？<Link href="/preferences" className="text-cyan-200 hover:underline">先完善偏好</Link>。</p>
    </div>
  )
}
