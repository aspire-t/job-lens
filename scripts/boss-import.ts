import { buildEnvelope } from './lib/boss-crawl/envelope'

const HELP_TEXT = `用法：npm run import:boss -- --help

该 Playwright 入口已禁用（AUTOMATION_DISABLED）。
原入口会在自带 Profile 中自动打开 BOSS 职位详情页，违反“不自动打开详情页、只读取用户已打开的真实 Chrome 可见页面”的合规要求，因此不再启动浏览器，也不会发起任何网络请求。

合规的单条详情导入方式：
1. 在你已登录的真实 Chrome 中手动打开 BOSS 职位详情页；
2. 在扩展弹窗点击“读取当前页并导入”，由浏览器扩展只读取当前已打开详情页的可见 DOM。

关键词搜索批量采集请使用：npm run crawl:boss:vbcli -- --keyword "前端工程师" --city "上海" --confirm true`

const DISABLED_MESSAGE = 'import:boss 的 Playwright 自动打开详情页入口已禁用；请使用浏览器扩展在你已打开的真实 Chrome 职位详情页读取当前可见内容并导入。'

function emitDisabled() {
  process.stdout.write(`${JSON.stringify(buildEnvelope({
    ok: false,
    command: 'import:boss',
    driver: 'disabled',
    data: {},
    error: {
      code: 'AUTOMATION_DISABLED',
      message: DISABLED_MESSAGE
    },
    hints: {
      next_actions: ['在你已登录的真实 Chrome 中手动打开 BOSS 职位详情页，使用职览浏览器扩展的“读取当前页并导入”'],
      operator_actions: ['不要自动打开或跳转职位详情页，不要使用 CDP、隐藏接口或复制的登录态；请遵守 BOSS 直聘服务协议']
    }
  }))}\n`)
}

if (process.argv.slice(2).includes('--help')) {
  process.stdout.write(`${HELP_TEXT}\n`)
} else {
  emitDisabled()
  process.exitCode = 1
}
