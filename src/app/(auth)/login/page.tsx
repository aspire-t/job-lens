'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Radar, ShieldCheck } from 'lucide-react'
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
    <main className="grid-bg flex min-h-screen items-center justify-center bg-base px-6 py-12">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-surface shadow-2xl lg:grid-cols-2">
        <section className="relative hidden overflow-hidden border-r border-white/10 bg-raised p-12 lg:block">
          <div className="scanline absolute -top-10 left-0 h-40 w-full animate-sweep" aria-hidden />
          <Link href="/" className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brand-cyan/40 bg-brand-cyan/10">
              <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
            </span>
            <span className="text-lg font-semibold text-ink">职览 JobLens</span>
          </Link>
          <h1 className="relative mt-20 text-4xl font-bold leading-tight text-ink">把岗位整理成<br />一张可判断的地图</h1>
          <p className="relative mt-6 max-w-sm text-[15px] leading-7 text-subtle">
            职览只整理你主动提供的岗位信息。不批量抓取，不公共共享，不替代招聘平台。
          </p>
          <div className="relative mt-12 flex items-center gap-3 rounded-2xl border border-white/10 bg-base/60 p-4">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden />
            <p className="text-sm leading-6 text-subtle">邀请制访问 · 数据进入个人空间 · 可随时删除</p>
          </div>
        </section>

        <section className="p-8 sm:p-12">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-cyan/40 bg-brand-cyan/10">
              <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
            </span>
            <span className="text-base font-semibold text-ink">职览 JobLens</span>
          </div>
          <h2 className="text-3xl font-bold leading-tight text-ink">使用邀请码进入</h2>
          <p className="muted-copy mt-3">请输入邮箱与邀请码，开始整理你的岗位情报。</p>
          <form onSubmit={submit} className="mt-9 space-y-6">
            <div>
              <label className="label" htmlFor="email">邮箱</label>
              <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="inviteCode">邀请码</label>
              <Input id="inviteCode" value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} placeholder="请输入邀请码" required />
            </div>
            <Button type="submit" className="w-full" loading={loading}>进入工作台</Button>
          </form>
          <p className="mt-7 text-xs leading-5 text-muted">登录即表示你同意仅将本工具用于个人岗位整理，不进行批量抓取、自动打招呼或规避平台风控。</p>
        </section>
      </div>
    </main>
  )
}
