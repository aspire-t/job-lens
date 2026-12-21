'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Radar, LogOut } from 'lucide-react'

const links = [
  { href: '/jobs', label: '岗位看板' },
  { href: '/preferences', label: '偏好匹配' },
  { href: '/watchlist', label: '监控中心' }
]

export function TopNav({ email }: { email: string }) {
  const pathname = usePathname()

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-base/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5">
        <div className="flex items-center gap-8">
          <Link href="/jobs" className="flex items-center gap-2.5" aria-label="职览首页">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-cyan/30 bg-brand-cyan/10">
              <Radar className="h-4 w-4 text-brand-cyan" aria-hidden />
            </span>
            <span className="text-sm font-semibold">职览 JobLens</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-lg px-3 py-2 text-sm transition ${
                  pathname.startsWith(link.href) ? 'bg-white/10 text-ink' : 'text-slate-400 hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-muted sm:block">{email}</span>
          <a href="/api/auth/logout" aria-label="退出登录" className="rounded-lg p-2 text-muted transition hover:bg-white/5 hover:text-ink">
            <LogOut className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </div>
    </header>
  )
}
