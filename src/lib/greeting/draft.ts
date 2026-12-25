import type { GreetingDraft } from '@prisma/client'
import type { GreetingDraftView, GreetingSource } from '@/types/greeting'

type GreetingDraftInput = Pick<GreetingDraft, 'id' | 'content' | 'source' | 'model' | 'updatedAt'>

export function parseGreetingSource(value: string): GreetingSource {
  if (value === 'llm' || value === 'template' || value === 'manual') return value
  return 'template'
}

export function serializeGreetingDraft(record: GreetingDraftInput): GreetingDraftView {
  return {
    id: record.id,
    content: record.content,
    source: parseGreetingSource(record.source),
    model: record.model ?? null,
    updatedAt: record.updatedAt.toISOString()
  }
}
