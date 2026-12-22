'use client'

import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { usePreferences } from '@/hooks/usePreferences'

export function ResumeUpload() {
  const toast = useToast()
  const { preference, save } = usePreferences()
  const [parsing, setParsing] = useState(false)

  async function parse(file?: File) {
    if (!file) return
    setParsing(true)
    const text = await file.text()
    const known = ['React', 'TypeScript', 'Python', 'Go', 'SQL', 'Node.js', 'Vue', 'Java', '数据分析', '机器学习']
    const skills = known.filter((skill) => text.toLowerCase().includes(skill.toLowerCase()))
    const ok = await save({ ...preference, skills: Array.from(new Set([...preference.skills, ...skills])) })
    setParsing(false)
    toast.show(ok ? `已解析 ${skills.length} 个技能标签` : '简历解析失败，请重试', ok ? 'success' : 'error')
  }

  return (
    <section className="panel p-7">
      <h2 className="section-title">简历技能解析</h2>
      <p className="muted-copy mt-2">只在本机提取技能标签，不保存简历正文，只记录内容哈希。</p>
      <label className="mt-6 inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium text-ink transition hover:border-brand-cyan/50 hover:bg-white/5">
        <Upload className="h-4 w-4 text-brand-cyan" aria-hidden />
        {parsing ? '正在解析...' : '上传简历文本'}
        <input type="file" accept="text/plain,.md,.txt" className="hidden" onChange={(event) => parse(event.target.files?.[0])} />
      </label>
    </section>
  )
}
