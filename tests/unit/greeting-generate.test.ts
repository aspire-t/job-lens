import { describe, expect, it, vi } from 'vitest'
import {
  buildGreetingPrompt,
  buildTemplateGreeting,
  generateGreeting,
  hasGreetingProfile,
  normalizeGreetingText,
  type GreetingJobInput,
  type GreetingModelConfig
} from '@/lib/greeting/generate'
import type { GreetingProfile } from '@/types/greeting'

const reactJob: GreetingJobInput = {
  title: '高级前端工程师',
  company: '星环科技',
  city: '上海',
  experience: '3-5年',
  degree: '本科',
  skills: ['React', 'TypeScript', 'Vue'],
  description: '负责数据可视化平台前端开发，使用 React、TypeScript 构建复杂交互页面，关注性能优化。'
}

const goJob: GreetingJobInput = {
  title: 'Go 后端工程师',
  company: '云杉网络',
  city: '上海',
  experience: '3-5年',
  degree: '本科',
  skills: ['Go', 'Docker', 'MySQL'],
  description: '负责高并发微服务设计与开发，熟悉 Go 语言、Docker 容器化部署与 MySQL。'
}

const profile: GreetingProfile = {
  targetRole: '前端工程师',
  years: '5 年',
  highlights: '主导过数据可视化平台建设，熟悉前端性能优化',
  projects: '低代码组件库、实时监控大屏'
}

const llmConfig: GreetingModelConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://llm.example/v1/',
  model: 'test-model'
}

function jsonResponse(content: string, ok = true) {
  return {
    ok,
    json: async () => ({ choices: [{ message: { content } }] })
  } as unknown as Response
}

describe('greeting prompt', () => {
  it('includes job JD and profile, and forbids fabrication', () => {
    const prompt = buildGreetingPrompt(reactJob, profile, ['React', 'TypeScript', 'Go'])

    expect(prompt.system).toContain('不要编造')
    expect(prompt.system).toContain('只输出')
    expect(prompt.user).toContain('高级前端工程师')
    expect(prompt.user).toContain('星环科技')
    expect(prompt.user).toContain('数据可视化平台')
    expect(prompt.user).toContain('5 年')
    expect(prompt.user).toContain('低代码组件库')
    expect(prompt.user).toContain('React、TypeScript、Go')
  })

  it('produces different prompts for different JDs', () => {
    const reactPrompt = buildGreetingPrompt(reactJob, profile, ['React', 'Go'])
    const goPrompt = buildGreetingPrompt(goJob, profile, ['React', 'Go'])

    expect(reactPrompt.user).not.toBe(goPrompt.user)
    expect(goPrompt.user).toContain('Go 后端工程师')
    expect(goPrompt.user).toContain('高并发微服务')
  })
})

describe('greeting normalization', () => {
  it('strips code fences, labels and wrapping quotes', () => {
    const raw = '```markdown\n打招呼文案：“您好，看到 React 岗位。\n\n期待进一步沟通。”\n```'

    expect(normalizeGreetingText(raw)).toBe('您好，看到 React 岗位。 期待进一步沟通。')
  })

  it('keeps clean plain text unchanged', () => {
    expect(normalizeGreetingText('  您好，我对这个岗位很感兴趣。  ')).toBe('您好，我对这个岗位很感兴趣。')
  })
})

describe('template greeting fallback', () => {
  it('emphasizes the skills matched with each JD', () => {
    const skills = ['React', 'TypeScript', 'Go', 'Docker', 'MySQL']
    const reactGreeting = buildTemplateGreeting(reactJob, profile, skills)
    const goGreeting = buildTemplateGreeting(goJob, profile, skills)

    expect(reactGreeting).toContain('高级前端工程师')
    expect(reactGreeting).toContain('星环科技')
    expect(reactGreeting).toContain('React')
    expect(reactGreeting).toContain('TypeScript')
    expect(reactGreeting).not.toContain('Docker')
    expect(goGreeting).toContain('Go')
    expect(goGreeting).toContain('Docker')
    expect(goGreeting).not.toContain('React')
    expect(reactGreeting).not.toBe(goGreeting)
  })

  it('uses only provided profile facts and omits missing years/projects', () => {
    const greeting = buildTemplateGreeting(
      reactJob,
      { targetRole: '', years: '', highlights: '', projects: '' },
      ['React']
    )

    expect(greeting).toContain('React')
    expect(greeting).not.toMatch(/\d+\s*年经验/)
    expect(greeting).not.toContain('代表项目')
    expect(greeting).not.toContain('undefined')
  })

  it('includes provided years, highlights and projects naturally', () => {
    const greeting = buildTemplateGreeting(reactJob, profile, ['React', 'TypeScript'])

    expect(greeting).toContain('5 年')
    expect(greeting).toContain('主导过数据可视化平台建设')
    expect(greeting).toContain('低代码组件库')
  })
})

describe('hasGreetingProfile', () => {
  it('is false only when profile and skills are all empty', () => {
    expect(hasGreetingProfile({ targetRole: '', years: '', highlights: '', projects: '' }, [])).toBe(false)
    expect(hasGreetingProfile({ targetRole: '', years: '', highlights: '', projects: '' }, ['React'])).toBe(true)
    expect(hasGreetingProfile({ targetRole: '', years: '3 年', highlights: '', projects: '' }, [])).toBe(true)
  })
})

describe('generateGreeting', () => {
  it('calls the configured LLM and returns its normalized content', async () => {
    const content = '您好，看到贵司高级前端工程师岗位很关注 React 与 TypeScript，我有 5 年前端经验并主导过数据可视化平台建设，希望能进一步沟通。'
    const fetchImpl = vi.fn(async () => jsonResponse(content))

    const result = await generateGreeting(reactJob, profile, ['React', 'TypeScript'], {
      config: llmConfig,
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    expect(result).toEqual({ content, source: 'llm', model: 'test-model' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://llm.example/v1/chat/completions')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer test-key')
    const body = JSON.parse(String(init.body)) as { model: string; messages: Array<{ role: string; content: string }> }
    expect(body.model).toBe('test-model')
    expect(body.messages[1].content).toContain('星环科技')
  })

  it('uses template fallback without calling network when LLM is not configured', async () => {
    const fetchImpl = vi.fn()

    const result = await generateGreeting(reactJob, profile, ['React', 'TypeScript'], {
      config: { apiKey: '', baseUrl: '', model: 'test-model' },
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    expect(result.source).toBe('template')
    expect(result.model).toBeNull()
    expect(result.fallbackReason).toBe('llm_not_configured')
    expect(result.content).toContain('React')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('falls back to template when the LLM request fails or returns invalid output', async () => {
    const failed = vi.fn(async () => jsonResponse('', false))
    const failedResult = await generateGreeting(reactJob, profile, ['React'], {
      config: llmConfig,
      fetchImpl: failed as unknown as typeof fetch
    })
    expect(failedResult.source).toBe('template')
    expect(failedResult.fallbackReason).toBe('llm_request_failed')

    const empty = vi.fn(async () => jsonResponse('   '))
    const emptyResult = await generateGreeting(reactJob, profile, ['React'], {
      config: llmConfig,
      fetchImpl: empty as unknown as typeof fetch
    })
    expect(emptyResult.source).toBe('template')
    expect(emptyResult.fallbackReason).toBe('llm_invalid_output')
  })

  it('falls back to template when the LLM request throws', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down')
    })

    const result = await generateGreeting(reactJob, profile, ['React'], {
      config: llmConfig,
      fetchImpl: fetchImpl as unknown as typeof fetch
    })

    expect(result.source).toBe('template')
    expect(result.fallbackReason).toBe('llm_request_failed')
    expect(result.content).toContain('React')
  })
})
