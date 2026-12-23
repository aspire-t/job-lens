'use client'

import { useCallback, useEffect, useState } from 'react'
import type { JobView } from '@/types/job'

export type JobFilters = {
  query: string
  city: string
  company: string
  experience: string
  degree: string
  source: string
  salaryMin: string
  matchMin: string
  watched: boolean
  publishStatus: string
  sort: string
}

const initialFilters: JobFilters = {
  query: '', city: '', company: '', experience: '', degree: '',
  source: '', salaryMin: '', matchMin: '', watched: false,
  publishStatus: '', sort: 'recent'
}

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
