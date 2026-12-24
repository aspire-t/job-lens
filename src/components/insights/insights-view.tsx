'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { DistributionItem, JobInsights } from '@/lib/insights'

function formatSalary(value: number | null) {
  if (value === null) return '暂无数据'
  return `${Math.round(value * 10) / 10}K`
}

function DistributionCard({ title, items }: { title: string; items: DistributionItem[] }) {
  return (
    <section className="rounded-xl border border-white/10 bg-raised p-5">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">暂无数据</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-subtle">{item.label}</span>
              <span className="shrink-0 font-medium text-ink">{item.count}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function InsightsView({ insights, prompt }: { insights: JobInsights; prompt: string }) {
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  async function copyPrompt() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt)
        setCopied(true)
        setStatus('提示词已复制')
        return
      }
    } catch {
      // Fall through to manual copy below.
    }
    const textarea = textareaRef.current
    if (textarea) {
      textarea.focus()
      textarea.select()
    }
    setCopied(false)
    setStatus('当前环境无法自动复制，请在上方文本框手动复制')
  }

  return (
    <div className="space-y-7">
      <section className="rounded-2xl border border-white/10 bg-surface px-7 py-7">
        <div className="mb-3 flex items-center gap-2 text-sm text-cyan-200">
          <span className="h-2 w-2 rounded-full bg-brand-cyan" aria-hidden />
          本地岗位洞察
        </div>
        <h1 className="hero-title">岗位洞察</h1>
        <p className="muted-copy mt-2">仅统计当前账号未过期的本地导入岗位；不访问 BOSS 直聘，也不调用外部 AI 服务。</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">岗位总数</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{insights.totalJobs}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">薪资已标注</p>
            <p className="mt-1 text-2xl font-semibold text-cyan-200">{insights.salaryLabeled}</p>
            <p className="mt-1 text-xs text-muted">未标注 {insights.salaryUnlabeled} 个</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">薪资中位数</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-200">{formatSalary(insights.salaryMedian)}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised px-5 py-4">
            <p className="text-xs text-muted">薪资均值</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{formatSalary(insights.salaryAverage)}</p>
          </div>
        </div>
      </section>

      {insights.totalJobs === 0 ? (
        <section className="panel p-12 text-center">
          <p className="section-title">本地岗位库为空。先导入岗位，才能生成岗位洞察。</p>
          <p className="muted-copy mt-2">洞察只统计当前账号未过期的本地岗位，不读取外部数据。</p>
          <Link href="/jobs" className="mt-6 inline-flex h-11 items-center rounded-xl bg-brand-blue px-5 text-sm font-semibold text-white">前往岗位看板</Link>
        </section>
      ) : (
        <section className="panel p-7">
          <div className="mb-5 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-brand-cyan" aria-hidden />
            <h2 className="section-title">统计分布</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <DistributionCard title="薪资分布" items={insights.salaryDistribution} />
            <DistributionCard title="经验分布" items={insights.experience} />
            <DistributionCard title="学历分布" items={insights.degree} />
            <DistributionCard title="城市分布" items={insights.city} />
            <DistributionCard title="公司分布" items={insights.company} />
            <DistributionCard title="高频技能" items={insights.skills} />
            <DistributionCard title="JD 高频词" items={insights.jdTerms} />
          </div>
        </section>
      )}

      <section className="panel p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="section-title">求职材料提示词</h2>
            <p className="mt-1 text-sm text-muted">仅基于本地岗位统计生成，可复制到任意 AI 助手；不会联网读取 BOSS 直聘。</p>
          </div>
          <Button type="button" variant="secondary" onClick={copyPrompt}>
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? '已复制' : '复制提示词'}
          </Button>
        </div>
        <textarea
          ref={textareaRef}
          readOnly
          value={prompt}
          aria-label="求职材料提示词"
          className="mt-4 min-h-[420px] w-full resize-y rounded-xl border border-white/10 bg-raised p-4 font-mono text-sm leading-6 text-ink outline-none focus:border-brand-cyan/60"
        />
        {status && <p className="mt-2 text-sm text-cyan-200" role="status">{status}</p>}
      </section>
    </div>
  )
}
