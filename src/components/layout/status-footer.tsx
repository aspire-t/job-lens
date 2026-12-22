export function StatusFooter() {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 h-10 border-t border-white/10 bg-base/95">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-8 text-xs text-muted">
        <span>演示岗位来自本地种子数据 · 其余岗位来自你的主动导入</span>
        <span className="hidden sm:block">服务端不抓取 BOSS 直聘 · 默认缓存 30 天</span>
      </div>
    </footer>
  )
}
