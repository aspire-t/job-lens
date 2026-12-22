'use client'

import { useState } from 'react'
import { useEffect } from 'react'
import type { OptionData } from '@/lib/options'

export function useOptions() {
  const [options, setOptions] = useState<OptionData | null>(null)

  useEffect(() => {
    fetch('/api/options').then((response) => {
      if (!response.ok) return null
      return response.json() as Promise<{ options: OptionData }>
    }).then((data) => {
      if (data) setOptions(data.options)
    }).catch((error) => console.error('options_fetch_failed', error))
  }, [])

  return { options }
}
