export function StatusFooter() {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 h-10 border-t border-white/10 bg-base/95">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-8 text-xs text-muted">
        <span>岗位来自你本机已登录浏览器的主动采集与导入</span>
        <span className="hidden sm:block">服务端不抓取 BOSS 直聘 · 默认缓存 30 天</span>
      </div>
    </footer>
  )
}
