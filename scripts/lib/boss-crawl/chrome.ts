import { existsSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'

export const DEFAULT_CDP_PORT = 9222
export const DEFAULT_CHROME_PROFILE = '~/.boss-crawl-profile'
export const DEFAULT_CHROME_URL = 'https://www.zhipin.com/web/geek/jobs'

export function expandHome(path: string, home: string = homedir()): string {
  if (path === '~') return home
  if (path.startsWith('~/')) return join(home, path.slice(2))
  return path
}

export function defaultChromeProfileDir(home: string = homedir()): string {
  return expandHome(DEFAULT_CHROME_PROFILE, home)
}

export function chromeCandidates(platform: NodeJS.Platform = process.platform): string[] {
  if (platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    ]
  }
  if (platform === 'win32') {
    return [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ]
  }
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/usr/bin/microsoft-edge'
  ]
}

export function resolveChromeBinary(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform
): string {
  const configured = (env.CHROME_PATH ?? '').trim()
  if (configured) return configured
  return chromeCandidates(platform).find((candidate) => existsSync(candidate)) ?? chromeCandidates(platform)[0]
}

export function buildChromeLaunchArgs(input: {
  port?: number
  profileDir: string
  url?: string
}): string[] {
  const port = input.port ?? DEFAULT_CDP_PORT
  const url = input.url ?? DEFAULT_CHROME_URL
  return [
    `--remote-debugging-port=${port}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${input.profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    url
  ]
}

export function chromeEndpoint(port: number = DEFAULT_CDP_PORT): string {
  return `http://127.0.0.1:${port}`
}

export type ChromeSetupCheck = {
  name: 'chrome' | 'profile' | 'cdp'
  ok: boolean
  detail: string
}

export function buildChromeSetupCheck(input: {
  chromePath: string
  chromeExists: boolean
  profileDir: string
  cdpReachable: boolean
}): { ok: boolean; items: ChromeSetupCheck[] } {
  const items: ChromeSetupCheck[] = [
    {
      name: 'chrome',
      ok: input.chromeExists,
      detail: input.chromeExists
        ? `已找到 Chrome：${input.chromePath}`
        : `未找到 Chrome：${input.chromePath}，请通过 CHROME_PATH 指定浏览器路径`
    },
    {
      name: 'profile',
      ok: Boolean(input.profileDir),
      detail: `专用调试配置目录：${input.profileDir}（首次需在此浏览器中手动登录 BOSS）`
    },
    {
      name: 'cdp',
      ok: input.cdpReachable,
      detail: input.cdpReachable
        ? 'Chrome 调试端口已就绪'
        : '调试端口尚未连接；启动 Chrome 并完成登录后，再运行 crawl:boss:cdp -- --check'
    }
  ]
  return { ok: items.every((item) => item.ok), items }
}
