import { Badge } from '@/components/ui/badge'
import { sourceLabel } from '@/lib/compliance'

const tones = {
  demo: 'muted',
  manual: 'blue',
  'browser-assisted': 'cyan',
  'boss-zhipin': 'cyan',
  'public-api': 'green',
  'commercial-scraper': 'violet'
} as const

export function SourceBadge({ source }: { source: string }) {
  const tone = tones[source as keyof typeof tones] ?? 'muted'
  return <Badge tone={tone}>{sourceLabel(source)}</Badge>
}
