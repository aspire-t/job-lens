import { config } from '../config'
import type { PreferenceView } from '@/types/job'

export async function explainWithLLM(jobTitle: string, preference: PreferenceView) {
  if (!config.llmApiKey || !config.llmBaseUrl) return null
  const response = await fetch(`${config.llmBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.llmApiKey}`
    },
    body: JSON.stringify({
      model: config.llmModel,
      messages: [
        { role: 'system', content: '用一句中文解释岗位与用户偏好的匹配点，不要编造。' },
        { role: 'user', content: `岗位：${jobTitle}；偏好关键词：${preference.keywords.join('、')}；技能：${preference.skills.join('、')}` }
      ]
    })
  }).catch((error) => {
    console.error('llm_request_failed', error)
    return null
  })

  if (!response?.ok) return null
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
  return data.choices?.[0]?.message?.content ?? null
}
