import { forwardRef } from 'react'
import { twMerge } from 'tailwind-merge'

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', loading = false, children, disabled, ...props },
  ref
) {
  const variants = {
    primary: 'bg-brand-blue text-white hover:bg-blue-400',
    secondary: 'border border-white/15 bg-raised text-ink hover:border-brand-cyan/50 hover:bg-white/10',
    ghost: 'text-subtle hover:bg-white/5 hover:text-ink',
    danger: 'bg-signal-red/15 text-signal-red hover:bg-signal-red/25'
  }
  return (
    <button
      ref={ref}
      className={twMerge(
        'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan/60 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? '处理中...' : children}
    </button>
  )
})
