export type BossBatchItem = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
  publishStatus?: 'new' | 'recruiting' | 'unknown'
  postedAt?: string | null
  hrActiveAt?: string | null
  hrActiveLabel?: string | null
  skills?: string[]
  benefits?: string[]
  recruiterName?: string | null
  recruiterTitle?: string | null
  confirmed: true
}

export type BossBatchResponse = {
  ok?: boolean
  error?: string
  results?: Array<{ status: 'imported' | 'duplicate' | 'error'; jobId: string | null; score: number | null; error?: string }>
  counts?: { imported: number; duplicate: number; failed: number }
  warnings?: string[]
}

export async function login(api: string, email: string, inviteCode: string) {
  const response = await fetch(`${api}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, inviteCode })
  })
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!response.ok || !cookie) throw new Error('职览登录失败，请检查邮箱与邀请码')
  return cookie
}

export async function importBatch(api: string, cookie: string, items: BossBatchItem[]): Promise<BossBatchResponse> {
  const response = await fetch(`${api}/api/imports/boss/batch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ items, confirmed: true })
  })
  const data = await response.json() as BossBatchResponse
  if (!response.ok) throw new Error(data.error ?? `批量导入失败：${response.status}`)
  return data
}
