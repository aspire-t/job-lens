export type ConnectorMode = 'manual' | 'browser-assisted' | 'boss-zhipin' | 'public-api' | 'commercial-scraper'

export type RawJob = {
  sourceKey: string
  title: string
  company: string
  city: string
  salary: string
  experience?: string
  degree?: string
  description: string
  sourceUrl?: string
  publishStatus?: string
  postedAt?: string | null
  hrActiveAt?: string | null
  hrActiveLabel?: string | null
  skills?: string[]
  benefits?: string[]
  recruiterName?: string | null
  recruiterTitle?: string | null
}

export type CollectContext = {
  userId: string
  enabled: boolean
  browserConsent?: boolean
  bossConsent?: boolean
  allowCommercial?: boolean
}

export type CollectResult = {
  jobs: RawJob[]
  warnings: string[]
}

export interface SourceConnector {
  id: ConnectorMode
  label: string
  collect(input: unknown, ctx: CollectContext): Promise<CollectResult>
  isEnabled(ctx: CollectContext): boolean
}
