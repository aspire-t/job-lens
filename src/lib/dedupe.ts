import { createHash } from 'crypto'
import { normalizeText } from './normalize'

export function hashRaw(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function normalFingerprint(input: {
  title: string
  company: string
  city: string
  salaryMin: number | null
  salaryMax: number | null
}) {
  const key = [
    normalizeText(input.title).toLowerCase(),
    normalizeText(input.company).toLowerCase(),
    normalizeText(input.city).toLowerCase(),
    input.salaryMin ?? '',
    input.salaryMax ?? ''
  ].join('|')
  return hashRaw(key)
}
