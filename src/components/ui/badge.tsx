import { twMerge } from 'tailwind-merge'

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  tone?: 'blue' | 'cyan' | 'green' | 'amber' | 'red' | 'violet' | 'muted'
}

const tones = {
  blue: 'border-blue-400/30 bg-blue-500/12 text-blue-200',
  cyan: 'border-cyan-300/30 bg-cyan-400/12 text-cyan-200',
  green: 'border-emerald-300/30 bg-emerald-400/12 text-emerald-200',
  amber: 'border-amber-300/30 bg-amber-400/12 text-amber-200',
  red: 'border-red-300/30 bg-red-400/12 text-red-200',
  violet: 'border-violet-300/30 bg-violet-400/12 text-violet-200',
  muted: 'border-white/15 bg-white/5 text-subtle'
}

export function Badge({ tone = 'muted', className, children, ...props }: BadgeProps) {
  return (
    <span className={twMerge('inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium', tones[tone], className)} {...props}>
      {children}
    </span>
  )
}
