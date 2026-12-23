import { PrismaClient } from '@prisma/client'
import { normalizeCity, parseDegree, parseExperience, parseSalary } from '../src/lib/normalize'
import { scoreByRules } from '../src/lib/matching/rules'
import type { PreferenceView } from '../src/types/job'

const db = new PrismaClient()

function decodeFont(text: string) {
  return [...text].map((char) => {
    const code = char.codePointAt(0) ?? 0
    return code >= 0xe031 && code <= 0xe03a ? String(code - 0xe031) : char
  }).join('')
}

export function parseBossCard(description: string) {
  const parts = description.split('；').map((item) => item.trim()).filter(Boolean)
  const salaryText = decodeFont(parts.find((item) => /[-]|[0-9]/.test(item) && /K/.test(item)) ?? '')
  const salary = parseSalary(salaryText)
  const experience = parseExperience(parts.find((item) => /年|应届|不限/.test(item)) ?? '')
  const degree = parseDegree(parts.find((item) => /本科|硕士|博士|大专|学历不限/.test(item)) ?? '')
  const knownCities = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '苏州', '重庆', '西安', '天津']
  const location = parts.find((item) => knownCities.some((name) => item.startsWith(name))) ?? ''
  const city = location ? normalizeCity(location.split('·')[0] ?? '') : ''
  return { salary, experience, degree, city, salaryText }
}

async function main() {
  const preference = await db.preference.findFirst()
  const pref: PreferenceView = preference ? {
    keywords: preference.keywords.split(',').map((item) => item.trim()).filter(Boolean),
    cities: preference.cities.split(',').map((item) => item.trim()).filter(Boolean),
    salaryMin: preference.salaryMin,
    experience: preference.experience ?? '',
    degree: preference.degree ?? '',
    skills: preference.skills.split(',').map((item) => item.trim()).filter(Boolean),
    weights: JSON.parse(preference.weights) as PreferenceView['weights']
  } : {
    keywords: [], cities: [], salaryMin: null, experience: '', degree: '', skills: [],
    weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
  }

  const jobs = await db.job.findMany({ where: { source: 'boss-zhipin' } })
  let updated = 0
  for (const job of jobs) {
    const parsed = parseBossCard(job.description)
    if (!parsed.salary.min) continue
    await db.job.update({
      where: { id: job.id },
      data: {
        salaryMin: parsed.salary.min,
        salaryMax: parsed.salary.max,
        experience: parsed.experience,
        degree: parsed.degree,
        ...(parsed.city ? { city: parsed.city } : {})
      }
    })
    const result = scoreByRules({
      title: job.title,
      company: job.company,
      city: parsed.city || job.city,
      salaryMin: parsed.salary.min,
      description: job.description
    }, pref)
    await db.matchResult.upsert({
      where: { userId_jobId: { userId: job.userId, jobId: job.id } },
      update: { score: result.score, reasons: result.reasons.join('；') },
      create: { userId: job.userId, jobId: job.id, score: result.score, reasons: result.reasons.join('；') }
    })
    updated += 1
  }
  console.log(`normalized ${updated} boss-zhipin jobs`)
}

main().finally(() => db.$disconnect())
