import { execFileSync } from 'child_process'
import { existsSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { describe, expect, it } from 'vitest'

function runScript(script: string, args: string[]) {
  const file = resolve(process.cwd(), script)
  const tsx = resolve(process.cwd(), 'node_modules/.bin/tsx')
  try {
    const stdout = execFileSync(tsx, [file, ...args], {
      encoding: 'utf8',
      timeout: 30000
    })
    return { exitCode: 0, stdout }
  } catch (error) {
    const failure = error as { status?: number; stdout?: string }
    return { exitCode: failure.status ?? 1, stdout: failure.stdout ?? '' }
  }
}

describe('已禁用的 Playwright BOSS 入口', () => {
  it('import:boss 立即返回结构化 AUTOMATION_DISABLED 信封且不启动浏览器或创建配置目录', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-import-disabled-'))
    try {
      const profile = join(root, 'profile')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runScript('scripts/boss-import.ts', [
        '--url', 'https://www.zhipin.com/job_detail/abc123.html',
        '--profile', profile,
        '--state-dir', stateDir,
        '--api', 'http://127.0.0.1:9',
        '--confirm', 'true'
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        schema_version: string
        command: string
        error: { code: string; message: string } | null
        hints: { next_actions: string[]; operator_actions: string[] }
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.schema_version).toBe('1.0')
      expect(envelope.command).toBe('import:boss')
      expect(envelope.error?.code).toBe('AUTOMATION_DISABLED')
      expect(envelope.error?.message).toContain('扩展')
      expect(envelope.error?.message).toContain('已打开')
      expect(envelope.error?.message).toContain('详情页')
      expect(envelope.hints.next_actions.length).toBeGreaterThan(0)
      expect(existsSync(profile)).toBe(false)
      expect(existsSync(stateDir)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('import:boss --help 正常输出帮助且不创建目录', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-import-help-'))
    try {
      const profile = join(root, 'profile')
      const { exitCode, stdout } = runScript('scripts/boss-import.ts', [
        '--help',
        '--profile', profile
      ])
      expect(exitCode).toBe(0)
      expect(stdout).toContain('用法：')
      expect(stdout).toContain('扩展')
      expect(stdout).toContain('AUTOMATION_DISABLED')
      expect(existsSync(profile)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('crawl:boss 立即返回结构化 AUTOMATION_DISABLED 信封并指向 vbcli 合规路径', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-crawl-disabled-'))
    try {
      const profile = join(root, 'profile')
      const stateDir = join(root, 'state')
      const { exitCode, stdout } = runScript('scripts/boss-crawl.ts', [
        '--keyword', '前端工程师',
        '--city', '上海',
        '--profile', profile,
        '--state-dir', stateDir,
        '--api', 'http://127.0.0.1:9',
        '--confirm', 'true'
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        schema_version: string
        command: string
        error: { code: string; message: string } | null
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.schema_version).toBe('1.0')
      expect(envelope.command).toBe('crawl:boss')
      expect(envelope.error?.code).toBe('AUTOMATION_DISABLED')
      expect(envelope.error?.message).toContain('npm run crawl:boss:vbcli')
      expect(existsSync(profile)).toBe(false)
      expect(existsSync(stateDir)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('crawl:boss --login true 同样不会启动浏览器', () => {
    const root = mkdtempSync(join(tmpdir(), 'joblens-crawl-login-disabled-'))
    try {
      const profile = join(root, 'profile')
      const { exitCode, stdout } = runScript('scripts/boss-crawl.ts', [
        '--login', 'true',
        '--profile', profile
      ])
      expect(exitCode).toBe(1)
      const envelope = JSON.parse(stdout.trim()) as {
        ok: boolean
        error: { code: string; message: string } | null
      }
      expect(envelope.ok).toBe(false)
      expect(envelope.error?.code).toBe('AUTOMATION_DISABLED')
      expect(envelope.error?.message).toContain('npm run crawl:boss:vbcli')
      expect(existsSync(profile)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('crawl:boss --help 正常输出帮助并指向 vbcli 合规路径', () => {
    const { exitCode, stdout } = runScript('scripts/boss-crawl.ts', ['--help'])
    expect(exitCode).toBe(0)
    expect(stdout).toContain('用法：')
    expect(stdout).toContain('npm run crawl:boss:vbcli')
    expect(stdout).toContain('AUTOMATION_DISABLED')
  })
})
