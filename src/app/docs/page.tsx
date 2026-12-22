import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'

const sections = [
  { title: '数据来源', body: '手动导入、本机辅助导入，以及你主动触发的 BOSS 本机限额批量采集。服务端不访问 BOSS 直聘，不保存招聘平台登录态。' },
  { title: '数据边界', body: '岗位只进入用户个人空间，不形成公共职位池，不对外提供查询、导出或 API。' },
  { title: '风控边界', body: '用户主动触发、单账号、串行、单批 30 条、每日配额、断点续跑、失败即停；不绕过验证码、不换 IP、不批量打招呼。' },
  { title: '缓存期限', body: '默认缓存 30 天，到期自动从岗位列表隐藏，用户可随时删除个人数据。' }
]

export default function DocsPage() {
  return (
    <main className="grid-bg min-h-screen bg-base px-8 py-16">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm font-medium text-cyan-200 hover:underline">返回首页</Link>
        <h1 className="mt-8 flex items-center gap-3 text-3xl font-bold text-ink"><ShieldCheck className="h-7 w-7 text-brand-cyan" aria-hidden />数据边界</h1>
        <p className="muted-copy mt-4">职览是个人岗位情报工作台，不是招聘平台的替代品。下面这些边界不会随功能迭代改变。</p>
        <div className="mt-9 space-y-4">
          {sections.map((section, index) => (
            <article key={section.title} className="panel p-6">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-brand-cyan">0{index + 1}</span>
                <h2 className="text-base font-semibold text-ink">{section.title}</h2>
              </div>
              <p className="muted-copy mt-3">{section.body}</p>
            </article>
          ))}
        </div>
      </div>
    </main>
  )
}
