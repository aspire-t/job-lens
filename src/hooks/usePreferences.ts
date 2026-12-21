'use client'

import { useCallback, useEffect, useState } from 'react'
import type { PreferenceView } from '@/types/job'

const emptyPreference: PreferenceView = {
  keywords: [],
  cities: [],
  salaryMin: null,
  experience: '',
  degree: '',
  skills: [],
  weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
}

export function usePreferences() {
  const [preference, setPreference] = useState<PreferenceView>(emptyPreference)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const response = await fetch('/api/preferences').catch((error) => {
      console.error('preferences_fetch_failed', error)
      return null
    })
    if (response?.ok) {
      const data = await response.json() as { preference: PreferenceView }
      setPreference(data.preference)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const save = useCallback(async (value: PreferenceView) => {
    const response = await fetch('/api/preferences', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        keywords: value.keywords.join(','),
        cities: value.cities.join(','),
        salaryMin: value.salaryMin,
        experience: value.experience,
        degree: value.degree,
        skills: value.skills.join(','),
        weights: value.weights
      })
    })
    if (response.ok) setPreference(value)
    return response.ok
  }, [])

  return { preference, setPreference, loading, save }
}
