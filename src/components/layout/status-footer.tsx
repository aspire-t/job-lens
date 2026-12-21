export function StatusFooter() {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-base/85 backdrop-blur-xl">
      <div className="mx-auto flex h-10 max-w-7xl items-center justify-between px-5 text-[11px] text-muted">
        <span>数据源：手动导入 / 本机辅助导入（需用户主动触发）</span>
        <span className="hidden sm:inline">默认缓存 30 天 · 服务端不抓取 BOSS 直聘</span>
      </div>
    </footer>
  )
}
