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
  const [mode, setMode] = useState<'single' | 'batch'>('single')
  const [url, setUrl] = useState('')
  const [keyword, setKeyword] = useState('')
  const [city, setCity] = useState('全国')
  const [limit, setLimit] = useState('10')
  const singleCommand = `npm run import:boss -- --url "${url || 'https://www.zhipin.com/job_detail/xxxx.html'}" --confirm true`
  const batchCommand = `npm run crawl:boss -- --keyword "${keyword || '前端工程师'}" --city "${city || '全国'}" --limit ${limit || '10'} --confirm true`
  const command = mode === 'single' ? singleCommand : batchCommand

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
          <div className="flex gap-2">
            <Button variant={mode === 'single' ? 'primary' : 'ghost'} onClick={() => setMode('single')}>单条详情</Button>
            <Button variant={mode === 'batch' ? 'primary' : 'ghost'} onClick={() => setMode('batch')}>批量搜索</Button>
          </div>
          <div className="rounded-xl border border-white/10 bg-raised p-4">
            <p className="text-sm leading-6 text-subtle">
              {mode === 'single'
                ? '粘贴你主动打开的 BOSS 职位详情页链接，在本地终端执行命令。脚本会在你本机浏览器中读取当前页面可见字段，服务端不会访问 BOSS，也不会保存登录态。'
                : '按关键词与城市在本机已登录的浏览器中采集搜索结果，串行读取当前可见岗位并导入。单批最多 30 条，带每日配额、断点续跑与风险停止；服务端不访问 BOSS。'}
            </p>
          </div>
          <p className="text-xs leading-5 text-amber-200">
            使用前请登录 BOSS 直聘并确认页面无安全验证。遇到验证码请停止，不要尝试绕过。
          </p>
          {mode === 'single' ? (
            <div>
              <label className="label" htmlFor="boss-url">职位详情页链接</label>
              <Input id="boss-url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.zhipin.com/job_detail/..." />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="boss-keyword">关键词</label>
                <Input id="boss-keyword" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="前端工程师" />
              </div>
              <div>
                <label className="label" htmlFor="boss-city">城市</label>
                <Input id="boss-city" value={city} onChange={(event) => setCity(event.target.value)} placeholder="全国" />
              </div>
              <div>
                <label className="label" htmlFor="boss-limit">条数上限</label>
                <Input id="boss-limit" value={limit} onChange={(event) => setLimit(event.target.value)} placeholder="10" />
              </div>
            </div>
          )}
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
