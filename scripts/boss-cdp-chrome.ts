import { spawn } from 'child_process'
import { mkdirSync } from 'fs'
import { existsSync } from 'fs'
import {
  DEFAULT_CDP_PORT,
  DEFAULT_CHROME_URL,
  buildChromeLaunchArgs,
  chromeEndpoint,
  defaultChromeProfileDir,
  expandHome,
  resolveChromeBinary
} from './lib/boss-crawl/chrome'

const HELP_TEXT = `用法：npm run crawl:boss:cdp:chrome -- [选项]

启动一个带本机调试端口的独立 Chrome 配置目录，用于登录 BOSS 直聘后配合 CDP 采集。
默认只监听 127.0.0.1，不会读取或修改你的日常 Chrome 配置。

选项：
  --port <端口>          调试端口，默认 9222
  --profile-dir <目录>   独立配置目录，默认 ~/.boss-crawl-profile
  --url <地址>           启动时打开的页面，默认 BOSS 搜索页
  --print                只打印启动命令，不启动 Chrome
  --check                只检查调试端口是否已就绪，不启动 Chrome
  --help                 显示本帮助

首次启动后，请在弹出的 Chrome 中手动登录 BOSS 直聘；登录态会保留在该独立配置目录。
随后运行 npm run crawl:boss:cdp -- --check 验证连接与登录状态。`

function log(message: string) {
  process.stderr.write(`[boss-cdp-chrome] ${message}\n`)
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

function parseArgs(argv: string[]) {
  let port = DEFAULT_CDP_PORT
  let profileDir = defaultChromeProfileDir()
  let url = DEFAULT_CHROME_URL
  let printOnly = false
  let checkOnly = false
  let help = false
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') help = true
    else if (arg === '--print') printOnly = true
    else if (arg === '--check') checkOnly = true
    else if (arg === '--port') {
      const raw = argv[++index]
      const parsed = Number(raw)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) fail(`无效端口：${raw ?? ''}`)
      port = parsed
    } else if (arg === '--profile-dir') {
      const raw = argv[++index]
      if (!raw) fail('--profile-dir 需要目录参数')
      profileDir = expandHome(raw)
    } else if (arg === '--url') {
      const raw = argv[++index]
      if (!raw) fail('--url 需要地址参数')
      url = raw
    } else {
      fail(`未知参数：${arg}`)
    }
  }
  return { port, profileDir, url, printOnly, checkOnly, help }
}

async function isReachable(endpoint: string): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 1200)
    const response = await fetch(`${endpoint}/json/version`, { signal: controller.signal })
    clearTimeout(timer)
    return response.ok
  } catch {
    return false
  }
}

async function waitForEndpoint(endpoint: string, timeoutMs = 15000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isReachable(endpoint)) return true
    await new Promise((done) => setTimeout(done, 500))
  }
  return false
}

function shellQuote(value: string): string {
  return /^[A-Za-z0-9_./:=@-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    process.stdout.write(`${HELP_TEXT}\n`)
    return
  }

  const endpoint = chromeEndpoint(options.port)
  if (options.checkOnly) {
    const reachable = await isReachable(endpoint)
    process.stdout.write(`${reachable ? 'CDP 已就绪' : 'CDP 未就绪'}：${endpoint}\n`)
    if (!reachable) process.exitCode = 1
    return
  }

  const chromePath = resolveChromeBinary(process.env)
  const chromeExists = existsSync(chromePath)
  const args = buildChromeLaunchArgs({
    port: options.port,
    profileDir: options.profileDir,
    url: options.url
  })

  if (options.printOnly) {
    process.stdout.write(`${[chromePath, ...args].map(shellQuote).join(' ')}\n`)
    if (!chromeExists) log(`提示：当前未找到浏览器可执行文件 ${chromePath}，可设置 CHROME_PATH`)
    return
  }

  if (await isReachable(endpoint)) {
    process.stdout.write(`Chrome 调试端口已在运行：${endpoint}\n配置目录：${options.profileDir}\n`)
    return
  }
  if (!chromeExists) {
    fail(`未找到 Chrome：${chromePath}。请通过环境变量 CHROME_PATH 指定浏览器路径`)
  }

  mkdirSync(options.profileDir, { recursive: true })
  const child = spawn(chromePath, args, { detached: true, stdio: 'ignore' })
  child.unref()
  log(`已启动 Chrome：${chromePath}`)
  log(`调试地址：${endpoint}`)
  log(`独立配置目录：${options.profileDir}`)

  const ready = await waitForEndpoint(endpoint)
  if (!ready) {
    fail(`Chrome 已启动，但调试端口 ${endpoint} 暂未响应；请检查端口占用或浏览器是否被策略限制`)
  }
  process.stdout.write(
    `Chrome 调试端口已就绪：${endpoint}\n` +
    `请在弹出的 Chrome 中手动登录 BOSS 直聘，然后运行：\n` +
    `npm run crawl:boss:cdp -- --check\n`
  )
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : '启动 Chrome 失败')
})
