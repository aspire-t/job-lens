'use client'

import { useCallback, useEffect, useState } from 'react'
import type { JobView } from '@/types/job'

export type JobFilters = {
  query: string
  city: string
  source: string
  salaryMin: string
  watched: boolean
}

const initialFilters: JobFilters = { query: '', city: '', source: '', salaryMin: '', watched: false }

export function useJobs() {
  const [jobs, setJobs] = useState<JobView[]>([])
  const [filters, setFilters] = useState<JobFilters>(initialFilters)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, String(value))
    })
    const response = await fetch(`/api/jobs?${params.toString()}`).catch((error) => {
      console.error('jobs_fetch_failed', error)
      return null
    })
    if (response?.ok) {
      const data = await response.json() as { jobs: JobView[] }
      setJobs(data.jobs)
    }
    setLoading(false)
  }, [filters])

  useEffect(() => {
    load()
  }, [load])

  return { jobs, filters, setFilters, loading, reload: load }
}
