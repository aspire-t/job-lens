'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Save, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { GREETING_CONTENT_MAX_LENGTH, type GreetingDraftView, type GreetingSource } from '@/types/greeting'

type GreetingDraftPanelProps = {
  jobId: string
  initialDraft: GreetingDraftView | null
  profileReady: boolean
}

const sourceMeta: Record<GreetingSource, { label: string; tone: 'cyan' | 'amber' | 'green' }> = {
  llm: { label: '模型生成', tone: 'cyan' },
  template: { label: '模板兜底', tone: 'amber' },
  manual: { label: '已手动修改', tone: 'green' }
}

async function readJson<T>(response: Response | null): Promise<T | null> {
  if (!response) return null
  return response.json().catch(() => null) as Promise<T | null>
}

function formatSavedAt(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(value))
}

export function GreetingDraftPanel({ jobId, initialDraft, profileReady }: GreetingDraftPanelProps) {
  const toast = useToast()
  const [draft, setDraft] = useState<GreetingDraftView | null>(initialDraft)
  const [content, setContent] = useState(initialDraft?.content ?? '')
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  const dirty = content.trim() !== (draft?.content ?? '').trim()
  const canSave = content.trim().length > 0 && dirty && !generating && !saving

  async function generate() {
    if (!profileReady) {
      toast.show('请先到「偏好匹配」补充打招呼资料或技能标签', 'info')
      return
    }
    if (content.trim() && !window.confirm('重新生成会覆盖当前草稿内容，确定继续吗？')) return

    setGenerating(true)
    const response = await fetch(`/api/jobs/${jobId}/greeting`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'generate' })
    }).catch((error) => {
      console.error('greeting_generate_failed', error)
      return null
    })
    const data = await readJson<{ draft?: GreetingDraftView; error?: string }>(response)
    setGenerating(false)

    if (!response?.ok || !data?.draft) {
      toast.show(data?.error ?? '生成失败，请稍后重试', 'error')
      return
    }

    setDraft(data.draft)
    setContent(data.draft.content)
    setCopied(false)
    if (data.draft.source === 'template') {
      toast.show('未配置 LLM 或调用失败，已使用本地模板生成草稿', 'info')
    } else {
      toast.show('已根据当前岗位 JD 生成草稿', 'success')
    }
  }

  async function save() {
    const trimmed = content.trim()
    if (!trimmed) {
      toast.show('草稿内容不能为空', 'error')
      return
    }

    setSaving(true)
    const response = await fetch(`/api/jobs/${jobId}/greeting`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: trimmed })
    }).catch((error) => {
      console.error('greeting_save_failed', error)
      return null
    })
    const data = await readJson<{ draft?: GreetingDraftView; error?: string }>(response)
    setSaving(false)

    if (!response?.ok || !data?.draft) {
      toast.show(data?.error ?? '保存失败，请稍后重试', 'error')
      return
    }

    setDraft(data.draft)
    setContent(data.draft.content)
    setCopied(false)
    toast.show('草稿已保存', 'success')
  }

  async function copy() {
    const trimmed = content.trim()
    if (!trimmed) {
      toast.show('还没有可复制的草稿', 'info')
      return
    }
    try {
      await navigator.clipboard.writeText(trimmed)
      setCopied(true)
      toast.show('打招呼文案已复制', 'success')
    } catch (error) {
      console.error('greeting_copy_failed', error)
      toast.show('复制失败，请手动选择文本复制', 'error')
    }
  }

  const source = draft ? sourceMeta[draft.source] : null

  return (
    <section className="panel p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-brand-cyan" aria-hidden />
            <h2 className="section-title">打招呼草稿</h2>
          </div>
          <p className="muted-copy mt-2">
            根据当前岗位 JD 和你的打招呼资料生成专属文案。仅保存为草稿，复制后可手动到 BOSS 发送，不会自动发送。
          </p>
        </div>
        {source && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={source.tone}>{source.label}</Badge>
            {dirty && <Badge tone="amber">有未保存修改</Badge>}
          </div>
        )}
      </div>

      {!profileReady && (
        <div className="mt-5 rounded-xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-sm leading-6 text-amber-200">
          还没有可用的打招呼资料。先到{' '}
          <Link href="/preferences" className="font-semibold underline decoration-amber-300/50 underline-offset-2 hover:text-amber-100">
            偏好匹配
          </Link>{' '}
          补充目标岗位、经历或技能标签，生成会更贴合你；也可以先手动写草稿。
        </div>
      )}

      <Textarea
        className="mt-5 min-h-[168px]"
        value={content}
        maxLength={GREETING_CONTENT_MAX_LENGTH}
        disabled={generating || saving}
        onChange={(event) => {
          setContent(event.target.value)
          setCopied(false)
        }}
        placeholder="点击「生成草稿」按当前岗位 JD 生成，或直接手动输入一段招呼..."
        aria-label="打招呼草稿内容"
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {draft
            ? `上次保存：${formatSavedAt(draft.updatedAt)}${draft.source === 'template' ? ' · 由本地模板兜底生成，可手动修改' : ''}`
            : '尚未保存草稿'}
        </span>
        <span>{content.length}/{GREETING_CONTENT_MAX_LENGTH}</span>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button
          type="button"
          onClick={generate}
          loading={generating}
          disabled={saving || !profileReady}
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          {draft ? '重新生成' : '生成草稿'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={save}
          loading={saving}
          disabled={!canSave}
        >
          <Save className="h-4 w-4" aria-hidden />
          保存草稿
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={copy}
          disabled={!content.trim() || generating || saving}
        >
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? '已复制' : '复制文案'}
        </Button>
      </div>
    </section>
  )
}
