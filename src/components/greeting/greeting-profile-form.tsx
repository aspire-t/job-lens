'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { emptyGreetingProfile, type GreetingProfile } from '@/types/greeting'

export function GreetingProfileForm() {
  const toast = useToast()
  const [profile, setProfile] = useState<GreetingProfile>({ ...emptyGreetingProfile })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const response = await fetch('/api/greeting-profile').catch((error) => {
        console.error('greeting_profile_fetch_failed', error)
        return null
      })
      if (!response?.ok) {
        if (!cancelled) {
          setLoading(false)
          toast.show('打招呼资料加载失败，请刷新页面重试', 'error')
        }
        return
      }
      const data = await response.json() as { profile: GreetingProfile }
      if (!cancelled) {
        setProfile({ ...emptyGreetingProfile, ...data.profile })
        setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [toast])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const response = await fetch('/api/greeting-profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile })
    }).catch((error) => {
      console.error('greeting_profile_save_failed', error)
      return null
    })
    setSaving(false)
    if (!response?.ok) {
      const data = await response?.json().catch(() => null) as { error?: string } | null
      toast.show(data?.error ?? '保存失败，请检查输入', 'error')
      return
    }
    const data = await response.json() as { profile: GreetingProfile }
    setProfile({ ...emptyGreetingProfile, ...data.profile })
    toast.show('打招呼资料已保存', 'success')
  }

  return (
    <form onSubmit={submit} className="panel p-7">
      <h2 className="section-title">打招呼资料</h2>
      <p className="muted-copy mt-2">
        用于在岗位详情页按当前岗位 JD 生成专属招呼草稿。请只填写真实经历，生成时不会编造。
      </p>
      <p className="mt-1 text-sm leading-6 text-muted">
        生成时会将岗位 JD 与这里的资料发送给你配置的 LLM 服务；未配置 LLM 时使用本地模板。技能标签复用「技能与权重」中已保存的技能。草稿只保存在职览，不会自动发送到 BOSS。
      </p>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="greeting-target-role">目标岗位 / 方向</label>
          <Input
            id="greeting-target-role"
            value={profile.targetRole}
            maxLength={80}
            disabled={loading}
            onChange={(event) => setProfile({ ...profile, targetRole: event.target.value })}
            placeholder="例如：前端工程师 / 全栈工程师"
          />
        </div>
        <div>
          <label className="label" htmlFor="greeting-years">工作年限</label>
          <Input
            id="greeting-years"
            value={profile.years}
            maxLength={30}
            disabled={loading}
            onChange={(event) => setProfile({ ...profile, years: event.target.value })}
            placeholder="例如：5 年"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="greeting-highlights">个人亮点与经历</label>
          <Textarea
            id="greeting-highlights"
            value={profile.highlights}
            maxLength={2000}
            rows={4}
            disabled={loading}
            onChange={(event) => setProfile({ ...profile, highlights: event.target.value })}
            placeholder="例如：主导过数据可视化平台建设，负责前端性能优化与组件体系搭建。"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="greeting-projects">代表项目</label>
          <Textarea
            id="greeting-projects"
            value={profile.projects}
            maxLength={2000}
            rows={3}
            disabled={loading}
            onChange={(event) => setProfile({ ...profile, projects: event.target.value })}
            placeholder="例如：低代码组件库、实时监控大屏"
          />
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between gap-4">
        <p className="text-sm text-muted">保存后回到岗位详情页即可生成对应的打招呼草稿。</p>
        <Button type="submit" loading={saving || loading}>保存打招呼资料</Button>
      </div>
    </form>
  )
}
