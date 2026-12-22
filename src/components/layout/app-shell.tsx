import { TopNav } from './top-nav'
import { StatusFooter } from './status-footer'

export function AppShell({ email, children }: { email: string; children: React.ReactNode }) {
  return (
    <div className="grid-bg min-h-screen bg-base">
      <TopNav email={email} />
      <main className="mx-auto max-w-[1280px] px-5 pb-28 pt-[132px] sm:px-8 md:pt-[104px]">{children}</main>
      <StatusFooter />
    </div>
  )
}
