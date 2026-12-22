'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BellRing, Clock3 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { salaryLabel } from '@/lib/normalize'
import type { JobView } from '@/types/job'

type WatchItem = {
  id: string
  note: string | null
  createdAt: string
  job: JobView
}

export default function WatchlistPage() {
  const toast = useToast()
  const [items, setItems] = useState<WatchItem[]>([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const response = await fetch('/api/watchlist').catch((error) => {
      console.error('watchlist_fetch_failed', error)
      return null
    })
    if (response?.ok) {
      const data = await response.json() as { items: WatchItem[] }
      setItems(data.items)
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  async function remove(jobId: string) {
    const response = await fetch(`/api/watchlist?jobId=${jobId}`, { method: 'DELETE' })
    if (response.ok) {
      toast.show('已移出监控列表')
      load()
    }
  }

  return (
    <div className="space-y-7">
      <section className="rounded-2xl border border-white/10 bg-surface px-7 py-7">
        <div className="mb-3 flex items-center gap-2 text-sm text-cyan-200">
          <span className="h-2 w-2 rounded-full bg-brand-cyan" aria-hidden />
          监控时间线
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="hero-title">监控中心</h1>
            <p className="muted-copy mt-2">追踪你收藏的岗位与时间线。服务端不会在后台抓取 BOSS 直聘。</p>
          </div>
          <Badge tone="cyan" className="px-3 py-1 text-sm"><BellRing className="h-4 w-4" aria-hidden />{items.length} 个监控岗位</Badge>
        </div>
      </section>

      <section className="panel p-7">
        <h2 className="section-title">数据源状态</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-raised p-5"><p className="text-sm text-muted">手动导入</p><p className="mt-1 text-base font-semibold text-emerald-200">可用</p></div>
          <div className="rounded-xl border border-white/10 bg-raised p-5"><p className="text-sm text-muted">本机辅助导入</p><p className="mt-1 text-base font-semibold text-cyan-200">需主动触发</p></div>
          <div className="rounded-xl border border-white/10 bg-raised p-5"><p className="text-sm text-muted">BOSS 后台抓取</p><p className="mt-1 text-base font-semibold text-subtle">已禁用</p></div>
        </div>
      </section>

      {loading ? (
        <div className="panel p-12 text-center text-subtle">正在读取监控时间线...</div>
      ) : items.length === 0 ? (
        <div className="panel p-12 text-center">
          <p className="section-title">还没有监控岗位。先在岗位看板收藏一个职位。</p>
          <Link href="/jobs" className="mt-6 inline-flex h-11 items-center rounded-xl bg-brand-blue px-5 text-sm font-semibold text-white">前往岗位看板</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <article key={item.id} className="panel p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-brand-cyan" aria-hidden />
                    <Link href={`/jobs/${item.job.id}`} className="text-lg font-semibold text-ink hover:text-brand-cyan">{item.job.title}</Link>
                  </div>
                  <p className="mt-2 text-sm text-subtle">
                    {item.job.company} · {item.job.city} · {salaryLabel(item.job.salaryMin, item.job.salaryMax)} · 收藏于 {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                  </p>
                  {item.note && <p className="mt-3 text-[15px] text-subtle">{item.note}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone="cyan" className="px-3 py-1 text-sm">匹配 {item.job.score ?? '—'}</Badge>
                  <Button variant="ghost" onClick={() => remove(item.job.id)}>移出</Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="flex items-center gap-2 text-sm text-muted"><Clock3 className="h-4 w-4" aria-hidden />提醒规则：仅对已收藏岗位与公开/授权数据源做变更提示。</p>
    </div>
  )
}
