'use client'

import { useState } from 'react'
import { Terminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'

export function BossImportButton() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const command = `npm run import:boss -- --url "${url || 'https://www.zhipin.com/job_detail/xxxx.html'}" --confirm true`

  function copyCommand() {
    navigator.clipboard.writeText(command).then(() => {
      toast.show('命令已复制')
    }).catch((error) => console.error('copy_failed', error))
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Terminal className="h-4 w-4" aria-hidden />
        BOSS 导入
      </Button>
      <Dialog open={open} title="从 BOSS 直聘导入职位" onClose={() => setOpen(false)}>
        <div className="space-y-5">
          <div className="rounded-xl border border-white/10 bg-raised p-4">
            <p className="text-sm leading-6 text-subtle">
              粘贴你主动打开的 BOSS 职位详情页链接，在本地终端执行命令。脚本会在你本机浏览器中读取当前页面可见字段，服务端不会访问 BOSS，也不会保存登录态。
            </p>
          </div>
          <p className="text-xs leading-5 text-amber-200">
            使用前请登录 BOSS 直聘并确认页面无安全验证。遇到验证码请停止，不要尝试绕过。
          </p>
          <div>
            <label className="label" htmlFor="boss-url">职位详情页链接</label>
            <Input id="boss-url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.zhipin.com/job_detail/..." />
          </div>
          <div>
            <label className="label" htmlFor="boss-command">本地命令</label>
            <textarea id="boss-command" readOnly value={command} className="field h-auto min-h-28 resize-none py-3 font-mono text-xs" />
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="ghost" onClick={() => setOpen(false)}>关闭</Button>
            <Button onClick={copyCommand}>复制命令</Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
