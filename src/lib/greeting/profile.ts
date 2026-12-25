import type { GreetingProfile as GreetingProfileRecord } from '@prisma/client'
import { emptyGreetingProfile, type GreetingProfile } from '@/types/greeting'

type GreetingProfileInput = Pick<GreetingProfileRecord, 'targetRole' | 'years' | 'highlights' | 'projects'>

export function serializeGreetingProfile(record: GreetingProfileInput | null | undefined): GreetingProfile {
  if (!record) return { ...emptyGreetingProfile }
  return {
    targetRole: record.targetRole ?? '',
    years: record.years ?? '',
    highlights: record.highlights ?? '',
    projects: record.projects ?? ''
  }
}
