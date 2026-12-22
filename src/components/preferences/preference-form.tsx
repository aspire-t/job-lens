'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MultiValueInput } from './multi-value-input'
import { SuggestInput } from './suggest-input'
import { useToast } from '@/components/ui/toast'
import { useOptions } from '@/hooks/useOptions'
import { usePreferences } from '@/hooks/usePreferences'
import type { PreferenceView } from '@/types/job'

const fallbackOptions = {
  cities: ['北京', '上海', '深圳', '杭州', '成都', '远程'],
  keywords: ['前端', '后端', 'AI', '数据', 'React', 'TypeScript', 'Python', 'Go'],
  skills: ['React', 'TypeScript', 'Python', 'Go', 'SQL', 'Docker'],
  experience: ['不限', '应届生', '1-3年', '3-5年', '5-10年', '10年以上'],
  degree: ['学历不限', '大专', '本科', '硕士', '博士']
}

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
  const { options } = useOptions()
  const [form, setForm] = useState<PreferenceView>(preference)
  const [saving, setSaving] = useState(false)
  const keywordOptions = options?.keywords ?? fallbackOptions.keywords
  const cityOptions = options?.cities ?? fallbackOptions.cities
  const skillOptions = options?.skills ?? fallbackOptions.skills
  const experienceOptions = options?.experience ?? fallbackOptions.experience
  const degreeOptions = options?.degree ?? fallbackOptions.degree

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
        <p className="muted-copy mt-2">
          推荐项来自你已导入的岗位库和常用词表，也可以输入自定义内容后按回车添加。
          {options && <span className="text-cyan-200"> 当前有 {options.fromLibrary} 条岗位参与推荐。</span>}
        </p>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <MultiValueInput
              id="keywords"
              label="关键词"
              values={form.keywords}
              onChange={(keywords) => setForm({ ...form, keywords })}
              options={keywordOptions}
              placeholder="输入关键词后按回车，例如 数据平台"
              hint="推荐项用于快速选择，自定义内容不会被限制。"
            />
          </div>
          <div>
            <MultiValueInput
              id="cities"
              label="城市"
              values={form.cities}
              onChange={(cities) => setForm({ ...form, cities })}
              options={cityOptions}
              placeholder="输入城市后按回车"
            />
          </div>
          <div>
            <label className="label" htmlFor="salaryMin">最低薪资（K）</label>
            <Input id="salaryMin" type="number" min="0" value={form.salaryMin ?? ''} onChange={(event) => setForm({ ...form, salaryMin: event.target.value ? Number(event.target.value) : null })} />
          </div>
          <SuggestInput id="experience" label="经验" value={form.experience} onChange={(experience) => setForm({ ...form, experience })} options={experienceOptions} placeholder="选择或输入经验要求" />
          <SuggestInput id="degree" label="学历" value={form.degree} onChange={(degree) => setForm({ ...form, degree })} options={degreeOptions} placeholder="选择或输入学历要求" />
        </div>
      </section>

      <section className="panel p-7">
        <h2 className="section-title">技能与权重</h2>
        <p className="muted-copy mt-2">权重越高，对应条件对匹配分影响越大。</p>
        <div className="mt-6">
          <MultiValueInput
            id="skills"
            label="技能标签"
            values={form.skills}
            onChange={(skills) => setForm({ ...form, skills })}
            options={skillOptions}
            placeholder="输入技能后按回车，例如 Prometheus"
          />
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
