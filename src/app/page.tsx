import Link from 'next/link'
import { ArrowRight, LockKeyhole, Radar, ScanSearch, Sparkles } from 'lucide-react'

const features = [
  {
    icon: ScanSearch,
    title: '岗位整理',
    body: '粘贴 JD 或上传文本，自动生成职位、公司、城市、薪资与技能信息。'
  },
  {
    icon: Radar,
    title: '持续监控',
    body: '围绕你收藏的岗位建立时间线，查看新增、收藏与匹配变化。'
  },
  {
    icon: Sparkles,
    title: '匹配解释',
    body: '先做规则打分，再按需补充模型理由，清楚知道岗位为什么适合你。'
  }
]

export default function LandingPage() {
  return (
    <main className="grid-bg relative min-h-screen overflow-hidden bg-base">
      <div className="pointer-events-none absolute left-1/2 top-[-260px] h-[560px] w-[760px] -translate-x-1/2 rounded-full bg-brand-cyan/10 blur-3xl" />
      <header className="relative z-10 mx-auto flex h-[72px] max-w-[1280px] items-center justify-between px-8">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-cyan/40 bg-brand-cyan/10">
            <Radar className="h-5 w-5 text-brand-cyan" aria-hidden />
          </span>
          <div>
            <p className="text-base font-semibold leading-5 text-ink">职览 JobLens</p>
            <p className="text-xs leading-4 text-muted">邀请制岗位情报工作台</p>
          </div>
        </div>
        <Link href="/login" className="inline-flex h-11 items-center rounded-xl border border-white/15 px-5 text-sm font-medium text-ink transition hover:border-brand-cyan/50 hover:bg-white/5">
          使用邀请码
        </Link>
      </header>

      <section className="relative z-10 mx-auto max-w-[1280px] px-8 pb-20 pt-16">
        <div className="max-w-3xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-sm text-cyan-200">
            <LockKeyhole className="h-4 w-4" aria-hidden />
            小范围邀请制，数据只进入个人空间
          </div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-ink md:text-5xl">
            把散落的岗位，整理成一张可判断的地图
          </h1>
          <p className="muted-copy mt-7 max-w-2xl">
            职览不替代招聘平台，也不批量抓取岗位。它帮你整理主动提供的 JD，按偏好搜索、筛选、打分和监控，把注意力留给真正值得投递的机会。
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Link href="/login" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-blue px-6 text-sm font-semibold text-white transition hover:bg-blue-400">
              进入工作台
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/docs" className="inline-flex h-12 items-center rounded-xl border border-white/15 px-6 text-sm font-medium text-subtle transition hover:border-cyan-300/50 hover:text-ink">
              查看数据边界
            </Link>
          </div>
        </div>

        <div className="mt-20 grid gap-5 md:grid-cols-3">
          {features.map((feature) => (
            <article key={feature.title} className="panel p-7">
              <feature.icon className="h-5 w-5 text-brand-cyan" aria-hidden />
              <h2 className="mt-6 text-lg font-semibold text-ink">{feature.title}</h2>
              <p className="muted-copy mt-3">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
