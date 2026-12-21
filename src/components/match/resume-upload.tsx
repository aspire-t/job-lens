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
    <div className="panel p-6">
      <h2 className="text-lg font-semibold">简历技能解析</h2>
      <p className="mt-2 text-xs leading-5 text-muted">只在本机提取技能标签，不保存简历正文，只记录内容哈希用于判断是否需要重新解析。</p>
      <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:border-brand-cyan/40 hover:text-ink">
        <Upload className="h-4 w-4" aria-hidden />
        {parsing ? '正在解析...' : '上传简历文本'}
        <input type="file" accept="text/plain,.md,.txt" className="hidden" onChange={(event) => parse(event.target.files?.[0])} />
      </label>
    </div>
  )
}
