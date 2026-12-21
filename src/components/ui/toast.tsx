'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { CheckCircle2, Info, XCircle } from 'lucide-react'

type ToastTone = 'success' | 'error' | 'info'
type Toast = { id: number; message: string; tone: ToastTone }
type ToastContextValue = { show: (message: string, tone?: ToastTone) => void }

const ToastContext = createContext<ToastContextValue>({ show: () => undefined })

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const show = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, message, tone }])
    window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 2500)
  }, [])

  const value = useMemo(() => ({ show }), [show])
  const icons = { success: CheckCircle2, error: XCircle, info: Info }
  const tones = {
    success: 'border-signal-green/30 text-green-300',
    error: 'border-signal-red/30 text-red-300',
    info: 'border-brand-cyan/30 text-cyan-300'
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-6 right-6 z-[60] flex w-[320px] flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => {
          const Icon = icons[toast.tone]
          return (
            <div key={toast.id} className={`panel flex items-center gap-3 px-4 py-3 text-sm ${tones[toast.tone]}`}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{toast.message}</span>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
