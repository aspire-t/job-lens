'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Radar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'

export default function LoginPage() {
  const router = useRouter()
  const toast = useToast()
  const [email, setEmail] = useState('demo@joblens.local')
  const [inviteCode, setInviteCode] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, inviteCode })
    }).catch((error) => {
      console.error('login_request_failed', error)
      return null
    })
    setLoading(false)
    if (!response?.ok) {
      toast.show('邀请码或邮箱无效，请检查后重试', 'error')
      return
    }
    toast.show('已进入岗位情报工作台')
    router.push('/jobs')
    router.refresh()
  }

  return (
    <main className="grid-bg relative flex min-h-screen items-center justify-center px-5 py-12">
      <div className="pointer-events-none absolute left-1/2 top-0 h-72 w-96 -translate-x-1/2 rounded-full bg-brand-cyan/10 blur-3xl" />
      <div className="relative w-full max-w-md">
        <Link href="/" className="mb-8 flex items-center justify-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-cyan/30 bg-brand-cyan/10">
            <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
          </span>
          <span className="text-base font-semibold">职览 JobLens</span>
        </Link>
        <form onSubmit={submit} className="panel p-7">
          <h1 className="text-2xl font-semibold">使用邀请码进入</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">职览是邀请制工作台。请输入邮箱与邀请码，数据只会保存在你的个人空间。</p>
          <div className="mt-7 space-y-5">
            <div>
              <label className="label" htmlFor="email">邮箱</label>
              <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="inviteCode">邀请码</label>
              <Input id="inviteCode" value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} placeholder="请输入邀请码" required />
            </div>
          </div>
          <Button type="submit" className="mt-7 w-full" loading={loading}>进入工作台</Button>
          <p className="mt-5 text-xs leading-5 text-muted">登录即表示你同意仅将本工具用于个人岗位整理，不进行批量抓取、自动打招呼或规避平台风控。</p>
        </form>
      </div>
    </main>
  )
}
