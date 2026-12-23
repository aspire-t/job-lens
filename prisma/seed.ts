import { PrismaClient } from '@prisma/client'
import { config } from '../src/lib/config'
import type { PreferenceView } from '../src/types/job'

const db = new PrismaClient()

const seedPreference: PreferenceView = {
  keywords: ['前端', 'AI', '数据', 'React', 'TypeScript'],
  cities: ['上海', '北京', '深圳', '杭州'],
  salaryMin: 20,
  experience: '3-5年',
  degree: '本科',
  skills: ['React', 'TypeScript', 'Python', 'Go', 'SQL'],
  weights: { keyword: 0.35, city: 0.2, salary: 0.2, skill: 0.25 }
}

async function main() {
  const user = await db.user.upsert({
    where: { email: 'demo@joblens.local' },
    update: { name: '职览演示用户' },
    create: { email: 'demo@joblens.local', name: '职览演示用户' }
  })

  await db.inviteCode.upsert({
    where: { code: config.inviteCode },
    update: {},
    create: { code: config.inviteCode }
  })

  await db.preference.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      keywords: seedPreference.keywords.join(','),
      cities: seedPreference.cities.join(','),
      salaryMin: seedPreference.salaryMin,
      experience: seedPreference.experience,
      degree: seedPreference.degree,
      skills: seedPreference.skills.join(','),
      weights: JSON.stringify(seedPreference.weights)
    }
  })

  console.log(`seeded user, invite and preference only (no demo jobs), user=${user.id}, invite=${config.inviteCode}`)
}

main().finally(() => db.$disconnect())
