'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { importHint } from '@/lib/compliance'

export function ManualImportPanel() {
  const router = useRouter()
  const toast = useToast()
  const [text, setText] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [loading, setLoading] = useState(false)

  function readFile(file?: File) {
    if (!file) return
    file.text().then((value) => setText(value)).catch((error) => console.error('file_read_failed', error))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    const response = await fetch('/api/imports', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, sourceUrl })
    }).catch((error) => {
      console.error('import_failed', error)
      return null
    })
    setLoading(false)
    if (!response?.ok) {
      toast.show('导入失败，请检查 JD 内容是否完整', 'error')
      return
    }
    const data = await response.json() as { score: number }
    toast.show(`岗位已导入，匹配分 ${data.score}`)
    setText('')
    setSourceUrl('')
    router.push('/jobs')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="panel p-6">
      <h2 className="text-lg font-semibold">粘贴 JD 导入</h2>
      <p className="mt-2 text-xs leading-5 text-muted">{importHint()}</p>
      <div className="mt-5">
        <label className="label" htmlFor="import-text">职位描述</label>
        <Textarea id="import-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="示例：职位名称：高级前端工程师\n公司名称：星环科技\n工作地点：上海\n薪资：25-40K\n..." />
      </div>
      <div className="mt-4">
        <label className="label" htmlFor="import-url">原始链接（可选）</label>
        <input id="import-url" className="field" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://..." />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="submit" loading={loading}>导入并匹配</Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:border-brand-cyan/40 hover:text-ink">
          <Upload className="h-4 w-4" aria-hidden />
          上传文本文件
          <input type="file" accept="text/plain,.md,.txt" className="hidden" onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
      </div>
    </form>
  )
}
