import { buildEnvelope } from './lib/boss-crawl/envelope'

const HELP_TEXT = `用法：npm run crawl:boss -- --help

该 Playwright 入口已禁用（AUTOMATION_DISABLED）。
原入口会启动独立 Playwright Profile 并自动打开/导航搜索页与职位详情页，违反“不自动打开详情页、只读取用户已打开的真实 Chrome 可见页面”的合规要求，因此不再启动浏览器，也不会发起任何网络请求或写入断点。

合规的关键词搜索批量采集方式：
npm run crawl:boss:vbcli -- --keyword "前端工程师" --city "上海" --confirm true

单条详情导入请在你已打开的真实 Chrome 职位详情页使用职览浏览器扩展。`

const DISABLED_MESSAGE = 'crawl:boss 的 Playwright 自动导航采集入口已禁用；请改用 npm run crawl:boss:vbcli 在用户已打开的真实 Chrome 页面中采集可见搜索结果。'

function emitDisabled() {
  process.stdout.write(`${JSON.stringify(buildEnvelope({
    ok: false,
    command: 'crawl:boss',
    driver: 'disabled',
    data: {},
    error: {
      code: 'AUTOMATION_DISABLED',
      message: DISABLED_MESSAGE
    },
    hints: {
      next_actions: ['改用 npm run crawl:boss:vbcli -- --keyword "前端工程师" --city "上海" --confirm true'],
      operator_actions: ['请确认真实 Chrome 已登录 BOSS 直聘且 vagent-bridge 扩展已连接，不要绕过平台风控']
    }
  }))}\n`)
}

if (process.argv.slice(2).includes('--help')) {
  process.stdout.write(`${HELP_TEXT}\n`)
} else {
  emitDisabled()
  process.exitCode = 1
}
