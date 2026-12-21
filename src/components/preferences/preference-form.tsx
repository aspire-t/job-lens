'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { usePreferences } from '@/hooks/usePreferences'
import type { PreferenceView } from '@/types/job'

export function PreferenceForm() {
  const router = useRouter()
  const toast = useToast()
  const { preference, loading, save } = usePreferences()
  const [form, setForm] = useState<PreferenceView>(preference)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(preference)
  }, [preference])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    const ok = await save(form)
    setSaving(false)
    if (!ok) {
      toast.show('保存失败，请检查输入', 'error')
      return
    }
    const response = await fetch('/api/matches', { method: 'POST' }).catch((error) => {
      console.error('rematch_failed', error)
      return null
    })
    toast.show(response?.ok ? '偏好已保存，已重新计算匹配分' : '偏好已保存，匹配分稍后重试', response?.ok ? 'success' : 'info')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="panel p-6">
        <h2 className="text-lg font-semibold">筛选偏好</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="keywords">关键词（逗号分隔）</label>
            <Input id="keywords" value={form.keywords.join(',')} onChange={(event) => setForm({ ...form, keywords: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
          </div>
          <div>
            <label className="label" htmlFor="cities">城市（逗号分隔）</label>
            <Input id="cities" value={form.cities.join(',')} onChange={(event) => setForm({ ...form, cities: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
          </div>
          <div>
            <label className="label" htmlFor="salaryMin">最低薪资（K）</label>
            <Input id="salaryMin" type="number" min="0" value={form.salaryMin ?? ''} onChange={(event) => setForm({ ...form, salaryMin: event.target.value ? Number(event.target.value) : null })} />
          </div>
          <div>
            <label className="label" htmlFor="experience">经验</label>
            <Input id="experience" value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="degree">学历</label>
            <Input id="degree" value={form.degree} onChange={(event) => setForm({ ...form, degree: event.target.value })} />
          </div>
        </div>
      </section>

      <section className="panel p-6">
        <h2 className="text-lg font-semibold">技能与权重</h2>
        <div className="mt-5">
          <label className="label" htmlFor="skills">技能标签（逗号分隔）</label>
          <Input id="skills" value={form.skills.join(',')} onChange={(event) => setForm({ ...form, skills: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {Object.entries(form.weights).map(([key, value]) => (
            <div key={key}>
              <label className="label" htmlFor={`weight-${key}`}>{({ keyword: '关键词权重', city: '城市权重', salary: '薪资权重', skill: '技能权重' } as Record<string, string>)[key]}</label>
              <Input id={`weight-${key}`} type="number" min="0" max="1" step="0.05" value={value} onChange={(event) => setForm({ ...form, weights: { ...form.weights, [key]: Number(event.target.value) } })} />
            </div>
          ))}
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" loading={saving || loading}>保存并重新匹配</Button>
      </div>
    </form>
  )
}
