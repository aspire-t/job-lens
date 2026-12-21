import { twMerge } from 'tailwind-merge'

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={twMerge('panel', className)} {...props}>
      {children}
    </div>
  )
}
