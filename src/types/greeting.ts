export type GreetingProfile = {
  targetRole: string
  years: string
  highlights: string
  projects: string
}

export type GreetingSource = 'llm' | 'template' | 'manual'

export type GreetingDraftView = {
  id: string
  content: string
  source: GreetingSource
  model: string | null
  updatedAt: string
}

export const GREETING_CONTENT_MAX_LENGTH = 600

export const emptyGreetingProfile: GreetingProfile = {
  targetRole: '',
  years: '',
  highlights: '',
  projects: ''
}
