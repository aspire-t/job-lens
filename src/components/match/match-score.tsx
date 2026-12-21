import { Badge } from '@/components/ui/badge'

export function scoreTone(score: number) {
  if (score >= 80) return 'green'
  if (score >= 60) return 'cyan'
  if (score >= 40) return 'amber'
  return 'muted'
}

export function MatchScore({ score, reasons }: { score: number | null; reasons: string[] }) {
  if (score === null) return <Badge tone="muted">待匹配</Badge>
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge tone={scoreTone(score)}>匹配 {score}</Badge>
      {reasons.slice(0, 1).map((reason) => (
        <span key={reason} className="text-[11px] text-muted">{reason}</span>
      ))}
    </div>
  )
}
