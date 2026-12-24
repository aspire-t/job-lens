import { extractVisibleDetailData } from '../src/lib/visible-detail'

export type VisibleJob = {
  sourceUrl: string
  title: string
  company: string
  city: string
  salary: string
  description: string
  skills?: string[]
  benefits?: string[]
  recruiterName?: string
  recruiterTitle?: string
  publishStatus?: 'new' | 'recruiting' | 'unknown'
  postedAt?: string | null
  hrActiveLabel?: string | null
  confirmed: true
}

export type VisibleDetail = Required<Pick<
  VisibleJob,
  'description' | 'skills' | 'benefits' | 'recruiterName' | 'recruiterTitle'
>>

export function extractVisibleDetail(doc: Document = document): VisibleDetail {
  return extractVisibleDetailData(doc)
}
