export type ConnectorMode = 'manual' | 'browser-assisted' | 'public-api' | 'commercial-scraper'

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
}

export type CollectContext = {
  userId: string
  enabled: boolean
  browserConsent?: boolean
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
