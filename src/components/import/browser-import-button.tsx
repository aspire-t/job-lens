'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { MousePointerClick } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'

export function BrowserImportButton() {
  const router = useRouter()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ title: '', company: '', city: '', salary: '', description: '', sourceUrl: '' })
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    const response = await fetch('/api/imports/browser', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(form)
    }).catch((error) => {
      console.error('browser_import_failed', error)
      return null
    })
    setLoading(false)
    if (!response?.ok) {
      toast.show('本机辅助导入失败，请确认字段完整', 'error')
      return
    }
    toast.show('当前页面岗位已导入')
    setOpen(false)
    setForm({ title: '', company: '', city: '', salary: '', description: '', sourceUrl: '' })
    router.push('/jobs')
    router.refresh()
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <MousePointerClick className="h-4 w-4" aria-hidden />
        本机辅助导入
      </Button>
      <Dialog open={open} title="从当前页面导入" onClose={() => setOpen(false)}>
        <div className="mb-5 rounded-xl border border-white/10 bg-raised p-4">
          <p className="text-sm leading-6 text-subtle">请由你本人确认当前页面内容后填写。职览不会访问其他页面，也不会保存招聘平台登录态。</p>
        </div>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="browser-title">职位名称</label><Input id="browser-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></div>
          <div><label className="label" htmlFor="browser-company">公司名称</label><Input id="browser-company" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} required /></div>
          <div><label className="label" htmlFor="browser-city">城市</label><Input id="browser-city" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required /></div>
          <div><label className="label" htmlFor="browser-salary">薪资</label><Input id="browser-salary" value={form.salary} onChange={(event) => setForm({ ...form, salary: event.target.value })} placeholder="如 25-40K" required /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="browser-url">原始链接</label><Input id="browser-url" value={form.sourceUrl} onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="browser-description">职位描述</label><Textarea id="browser-description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required /></div>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit" loading={loading}>确认导入</Button></div>
        </form>
      </Dialog>
    </>
  )
}
