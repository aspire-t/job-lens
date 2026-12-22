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
    <form onSubmit={submit} className="space-y-5">
      <div className="rounded-xl border border-white/10 bg-raised p-4">
        <p className="text-sm leading-6 text-subtle">{importHint()}</p>
      </div>
      <div>
        <label className="label" htmlFor="import-text">职位描述</label>
        <Textarea id="import-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="示例：职位名称：高级前端工程师\n公司名称：星环科技\n工作地点：上海\n薪资：25-40K\n..." />
      </div>
      <div>
        <label className="label" htmlFor="import-url">原始链接（可选）</label>
        <input id="import-url" className="field" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://..." />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={loading}>导入并匹配</Button>
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-medium text-ink transition hover:border-brand-cyan/50 hover:bg-white/5">
          <Upload className="h-4 w-4 text-brand-cyan" aria-hidden />
          上传文本文件
          <input type="file" accept="text/plain,.md,.txt" className="hidden" onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
      </div>
    </form>
  )
}
