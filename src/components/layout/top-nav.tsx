'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Radar, LogOut } from 'lucide-react'

const links = [
  { href: '/jobs', label: '岗位看板' },
  { href: '/insights', label: '岗位洞察' },
  { href: '/preferences', label: '偏好匹配' },
  { href: '/watchlist', label: '监控中心' }
]

export function TopNav({ email }: { email: string }) {
  const pathname = usePathname()

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-base/95 backdrop-blur-md">
      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <div className="flex h-[72px] items-center justify-between gap-4">
          <Link href="/jobs" className="flex min-w-0 items-center gap-3" aria-label="职览首页">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-cyan/40 bg-brand-cyan/10">
              <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold leading-5 text-ink">职览 JobLens</p>
              <p className="truncate text-xs leading-4 text-muted">岗位情报工作台</p>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
            {links.map((link) => {
              const active = pathname.startsWith(link.href)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                    active ? 'bg-brand-cyan/10 text-cyan-200' : 'text-subtle hover:bg-white/5 hover:text-ink'
                  }`}
                >
                  {link.label}
                </Link>
              )
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-4">
            <span className="hidden text-sm text-subtle lg:block">{email}</span>
            <a href="/api/auth/logout" aria-label="退出登录" className="rounded-lg border border-white/10 p-2 text-subtle transition hover:border-white/20 hover:text-ink">
              <LogOut className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </div>

        <nav className="flex h-11 items-center gap-1 overflow-x-auto border-t border-white/5 md:hidden" aria-label="移动导航">
          {links.map((link) => {
            const active = pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  active ? 'bg-brand-cyan/10 text-cyan-200' : 'text-subtle hover:bg-white/5 hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
