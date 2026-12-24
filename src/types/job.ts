import type { PublishStatus } from '@/lib/freshness'

export type { PublishStatus } from '@/lib/freshness'

export type SourceType = 'demo' | 'manual' | 'browser-assisted' | 'boss-zhipin' | 'public-api' | 'commercial-scraper'

export type JobView = {
  id: string
  title: string
  company: string
  city: string
  salaryMin: number | null
  salaryMax: number | null
  experience: string | null
  degree: string | null
  skills: string[]
  benefits: string[]
  recruiterName: string | null
  recruiterTitle: string | null
  description: string
  sourceUrl: string | null
  source: SourceType
  rawHash: string
  publishStatus: PublishStatus
  postedAt: string | null
  hrActiveAt: string | null
  hrActiveLabel: string | null
  createdAt: string
  updatedAt: string
  expiresAt: string
  score: number | null
  reasons: string[]
  watched: boolean
}

export type PreferenceView = {
  keywords: string[]
  cities: string[]
  salaryMin: number | null
  experience: string
  degree: string
  skills: string[]
  weights: {
    keyword: number
    city: number
    salary: number
    skill: number
  }
}
