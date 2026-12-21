import { TopNav } from './top-nav'
import { StatusFooter } from './status-footer'

export function AppShell({ email, children }: { email: string; children: React.ReactNode }) {
  return (
    <div className="grid-bg min-h-screen">
      <TopNav email={email} />
      <main className="mx-auto max-w-7xl px-5 pb-24 pt-[96px]">{children}</main>
      <StatusFooter />
    </div>
  )
}
