'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { usePreferences } from '@/hooks/usePreferences'
import type { PreferenceView } from '@/types/job'

const weightLabels: Record<keyof PreferenceView['weights'], string> = {
  keyword: '关键词权重',
  city: '城市权重',
  salary: '薪资权重',
  skill: '技能权重'
}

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
    if (!ok) {
      setSaving(false)
      toast.show('保存失败，请检查输入', 'error')
      return
    }
    const response = await fetch('/api/matches', { method: 'POST' }).catch((error) => {
      console.error('rematch_failed', error)
      return null
    })
    setSaving(false)
    toast.show(response?.ok ? '偏好已保存，已重新计算匹配分' : '偏好已保存，匹配分稍后重试', response?.ok ? 'success' : 'info')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="panel p-7">
        <h2 className="section-title">筛选偏好</h2>
        <p className="muted-copy mt-2">用逗号分隔多个值，例如 React,TypeScript。</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="keywords">关键词</label>
            <Input id="keywords" value={form.keywords.join(',')} onChange={(event) => setForm({ ...form, keywords: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
          </div>
          <div>
            <label className="label" htmlFor="cities">城市</label>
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

      <section className="panel p-7">
        <h2 className="section-title">技能与权重</h2>
        <p className="muted-copy mt-2">权重越高，对应条件对匹配分影响越大。</p>
        <div className="mt-6">
          <label className="label" htmlFor="skills">技能标签</label>
          <Input id="skills" value={form.skills.join(',')} onChange={(event) => setForm({ ...form, skills: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} />
        </div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          {(Object.keys(form.weights) as Array<keyof PreferenceView['weights']>).map((key) => (
            <div key={key}>
              <label className="label" htmlFor={`weight-${key}`}>{weightLabels[key]}</label>
              <Input id={`weight-${key}`} type="number" min="0" max="1" step="0.05" value={form.weights[key]} onChange={(event) => setForm({ ...form, weights: { ...form.weights, [key]: Number(event.target.value) } })} />
            </div>
          ))}
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted">保存后会自动重新计算已导入岗位的匹配分。</p>
        <Button type="submit" loading={saving || loading}>保存并重新匹配</Button>
      </div>
    </form>
  )
}
