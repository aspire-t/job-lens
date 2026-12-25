import { spawn, type ChildProcess } from 'child_process'
import { resolve } from 'path'
import {
  allocateKeywordLimit,
  nextScheduleDelayMs,
  parseCrawlerEnvelope,
  parseSchedulerConfig,
  type SchedulerConfig
} from './lib/boss-crawl/schedule'

const HELP_TEXT = `用法：npm run crawl:boss:cdp:schedule -- [--keyword "前端工程师"] [--keywords "前端,Flutter,React Native"] --city "上海" --confirm true [选项]

调度默认值：
  --city <城市|代码>      默认上海
  --every <分钟>          每隔多少分钟执行一次，默认 120（2 小时）
  --at <HH:MM>            改为每天在该时间执行一次（本机时区）
  --now                   启动时立即执行一次，再按计划等待
  --limit <1-200>         每轮最多采集数量，默认 200（多关键词共享预算并公平分配）
  --daily-limit <0-300>   每日配额，默认 0（不限制每日数量）
  --keywords <关键词...>  自定义多关键词，逗号/顿号分隔；未指定时使用内置岗位预设
  --keyword <关键词>      单个关键词（可重复或与 --keywords 混用）

默认岗位预设覆盖前端、Web 前端、React、Vue、Flutter、React Native、全栈、Node.js、后端、Java、Go、Python。
采集仍保留串行限速、每日风控冷却与遇验证码/登录墙立即停止；跨关键词和跨轮次共享全局去重账本，已采集岗位不会重复拉取。`

function log(message: string) {
  process.stderr.write(`[boss-cdp-schedule] ${message}\n`)
}

function hasConfirm(argv: string[]) {
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--confirm' && argv[index + 1] === 'true') return true
    if (argv[index] === '--confirm=true') return true
  }
  return false
}

let child: ChildProcess | null = null

function runOnce(argv: string[]): Promise<{ exitCode: number; stdout: string }> {
  const tsx = resolve(process.cwd(), 'node_modules/.bin/tsx')
  const script = resolve(process.cwd(), 'scripts/boss-cdp-crawl.ts')
  log(`开始执行：${new Date().toLocaleString()}`)
  return new Promise((done) => {
    let stdout = ''
    child = spawn(tsx, [script, ...argv], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: process.env
    })
    child.stdout?.on('data', (chunk: Buffer | string) => {
      const text = chunk.toString()
      stdout += text
      if (stdout.length > 200_000) stdout = stdout.slice(-100_000)
      process.stdout.write(text)
    })
    child.on('exit', (code) => {
      child = null
      log(`执行结束，退出码 ${code ?? 1}`)
      done({ exitCode: code ?? 1, stdout })
    })
    child.on('error', () => {
      child = null
      log('启动采集进程失败')
      done({ exitCode: 1, stdout })
    })
  })
}

async function runCycle(config: SchedulerConfig, cycleIndex: number) {
  const rotation = cycleIndex % config.keywords.length
  const ordered = [
    ...config.keywords.slice(rotation),
    ...config.keywords.slice(0, rotation)
  ]
  let spent = 0
  for (let index = 0; index < ordered.length; index += 1) {
    const remaining = config.cycleLimit - spent
    if (remaining <= 0) break
    const keyword = ordered[index]
    const remainingKeywords = ordered.length - index
    const allocation = allocateKeywordLimit(remaining, remainingKeywords)
    const args = [
      ...config.crawlerArgs,
      '--keyword', keyword,
      '--limit', String(allocation),
      '--daily-limit', String(config.dailyLimit)
    ]
    log(`本轮关键词 ${index + 1}/${ordered.length}：${keyword}（最多 ${allocation} 条）`)
    const { exitCode, stdout } = await runOnce(args)
    const result = parseCrawlerEnvelope(stdout)
    const collected = result.ok ? Math.max(0, result.collected) : 0
    spent += collected
    if (!result.ok || exitCode !== 0) {
      log(`关键词「${keyword}」采集中止（${result.errorCode ?? `exit ${exitCode}`}），本轮停止，等待下个周期`)
      break
    }
    log(`关键词「${keyword}」完成：采集 ${collected} 条，本轮累计 ${spent}/${config.cycleLimit}`)
  }
  log(`本轮结束：累计采集 ${spent}/${config.cycleLimit} 条`)
}

async function tick(config: SchedulerConfig, cycleIndex: number) {
  try {
    await runCycle(config, cycleIndex)
  } catch (error) {
    log(`本轮执行异常：${error instanceof Error ? error.message : String(error)}`)
  }
  const delay = nextScheduleDelayMs(new Date(), config.schedule)
  log(`下次执行：${new Date(Date.now() + delay).toLocaleString()}`)
  setTimeout(() => {
    tick(config, cycleIndex + 1)
  }, delay)
}

async function main() {
  const raw = process.argv.slice(2)
  if (raw.includes('--help')) {
    process.stdout.write(`${HELP_TEXT}\n`)
    return
  }
  if (!hasConfirm(raw)) throw new Error('请追加 --confirm true 确认允许定时采集')
  const config = parseSchedulerConfig(raw)
  const now = raw.includes('--now')
  if (now) {
    await tick(config, 0)
    return
  }
  const delay = nextScheduleDelayMs(new Date(), config.schedule)
  log(`首次执行：${new Date(Date.now() + delay).toLocaleString()}`)
  setTimeout(() => {
    tick(config, 0)
  }, delay)
}

function stop(signal: NodeJS.Signals) {
  log(`收到 ${signal}，停止调度`)
  child?.kill('SIGTERM')
  process.exit(0)
}

process.on('SIGINT', () => stop('SIGINT'))
process.on('SIGTERM', () => stop('SIGTERM'))

main().catch((error: unknown) => {
  log(error instanceof Error ? error.message : '调度启动失败')
  process.exitCode = 1
})
