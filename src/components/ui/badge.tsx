import { twMerge } from 'tailwind-merge'

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  tone?: 'blue' | 'cyan' | 'green' | 'amber' | 'red' | 'violet' | 'muted'
}

const tones = {
  blue: 'border-brand-blue/30 bg-brand-blue/10 text-blue-300',
  cyan: 'border-brand-cyan/30 bg-brand-cyan/10 text-cyan-300',
  green: 'border-signal-green/30 bg-signal-green/10 text-green-300',
  amber: 'border-signal-amber/30 bg-signal-amber/10 text-amber-300',
  red: 'border-signal-red/30 bg-signal-red/10 text-red-300',
  violet: 'border-brand-violet/30 bg-brand-violet/10 text-violet-300',
  muted: 'border-white/10 bg-white/5 text-slate-400'
}

export function Badge({ tone = 'muted', className, children, ...props }: BadgeProps) {
  return (
    <span className={twMerge('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px]', tones[tone], className)} {...props}>
      {children}
    </span>
  )
}
