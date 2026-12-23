import { Badge } from '@/components/ui/badge'
import { publishStatusLabel } from '@/lib/freshness'

export function FreshnessBadge({ status }: { status: string | null | undefined }) {
  const tone = status === 'new' ? 'green' : status === 'recruiting' ? 'blue' : 'muted'
  return <Badge tone={tone}>{publishStatusLabel(status)}</Badge>
}
