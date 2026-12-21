import Link from 'next/link'
import { ArrowRight, LockKeyhole, Radar, ScanSearch, Sparkles } from 'lucide-react'

const features = [
  {
    icon: ScanSearch,
    title: '岗位整理',
    body: '粘贴 JD 或上传文本，自动生成职位、公司、城市、薪资与技能标签。'
  },
  {
    icon: Radar,
    title: '持续监控',
    body: '围绕你导入的岗位建立时间线，查看新增、收藏与匹配变化。'
  },
  {
    icon: Sparkles,
    title: '匹配解释',
    body: '先做规则打分，再按需补充模型理由，清楚知道岗位为什么适合你。'
  }
]

export default function LandingPage() {
  return (
    <main className="grid-bg relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute left-1/2 top-[-240px] h-[520px] w-[720px] -translate-x-1/2 rounded-full bg-brand-cyan/10 blur-3xl" />
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-7">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-cyan/30 bg-brand-cyan/10">
            <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
          </span>
          <div>
            <p className="text-base font-semibold tracking-tight">职览 JobLens</p>
            <p className="text-xs text-muted">邀请制岗位情报工作台</p>
          </div>
        </div>
        <Link href="/login" className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm transition hover:border-brand-cyan/40 hover:bg-white/10">
          使用邀请码
        </Link>
      </header>

      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-16 pt-14">
        <div className="max-w-3xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-cyan/20 bg-brand-cyan/5 px-3 py-1 text-xs text-brand-cyan">
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden />
            小范围邀请制，数据只进入个人空间
          </div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            把散落的岗位，整理成一张可判断的地图
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-slate-300">
            职览不替代招聘平台，也不批量抓取岗位。它帮你整理主动提供的 JD，按偏好搜索、筛选、打分和监控，把注意力留给真正值得投递的机会。
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-brand-blue px-5 py-3 text-sm font-medium text-white transition hover:bg-blue-500">
              进入工作台
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/docs" className="rounded-xl border border-white/10 px-5 py-3 text-sm text-slate-300 transition hover:border-brand-cyan/40 hover:text-ink">
              查看数据边界
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-4 md:grid-cols-3">
          {features.map((feature) => (
            <article key={feature.title} className="panel panel-hover p-6">
              <feature.icon className="h-5 w-5 text-brand-cyan" aria-hidden />
              <h2 className="mt-5 text-lg font-semibold">{feature.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
