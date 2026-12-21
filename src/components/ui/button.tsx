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
    primary: 'bg-brand-blue text-white hover:bg-blue-500',
    secondary: 'border border-white/10 bg-white/5 text-ink hover:border-brand-cyan/40 hover:bg-white/10',
    ghost: 'text-slate-300 hover:bg-white/5 hover:text-ink',
    danger: 'bg-signal-red/90 text-white hover:bg-signal-red'
  }
  return (
    <button
      ref={ref}
      className={twMerge(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan/50 disabled:cursor-not-allowed disabled:opacity-50',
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
