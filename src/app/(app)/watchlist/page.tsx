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
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">监控中心</h1>
          <p className="mt-1 text-sm text-slate-400">追踪你收藏的岗位与时间线。服务端不会在后台抓取 BOSS 直聘。</p>
        </div>
        <Badge tone="cyan"><BellRing className="h-3 w-3" aria-hidden />{items.length} 个监控岗位</Badge>
      </section>

      <section className="panel p-6">
        <h2 className="text-base font-semibold">数据源状态</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-xs text-muted">手动导入</p><p className="mt-1 text-sm text-green-300">可用</p></div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-xs text-muted">本机辅助导入</p><p className="mt-1 text-sm text-cyan-300">需用户主动触发</p></div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4"><p className="text-xs text-muted">BOSS 后台抓取</p><p className="mt-1 text-sm text-muted">已禁用</p></div>
        </div>
      </section>

      {loading ? (
        <div className="panel p-10 text-center text-sm text-muted">正在读取监控时间线...</div>
      ) : items.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="text-base font-medium">还没有监控岗位。先在岗位看板收藏一个职位。</p>
          <Link href="/jobs" className="mt-5 inline-block rounded-xl bg-brand-blue px-4 py-2 text-sm text-white">前往岗位看板</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="panel panel-hover flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-cyan" aria-hidden />
                  <Link href={`/jobs/${item.job.id}`} className="font-medium hover:text-brand-cyan">{item.job.title}</Link>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {item.job.company} · {item.job.city} · {salaryLabel(item.job.salaryMin, item.job.salaryMax)} · 收藏于 {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                </p>
                {item.note && <p className="mt-2 text-sm text-slate-300">{item.note}</p>}
              </div>
              <div className="flex items-center gap-3">
                <Badge tone="cyan">匹配 {item.job.score ?? '—'}</Badge>
                <Button variant="ghost" onClick={() => remove(item.job.id)}>移出</Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs text-muted"><Clock3 className="h-3 w-3" aria-hidden />提醒规则：仅对已收藏岗位与公开/授权数据源做变更提示。</p>
    </div>
  )
}
