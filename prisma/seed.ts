import { PrismaClient } from '@prisma/client'
import { config } from '../src/lib/config'
import { hashRaw } from '../src/lib/dedupe'

const db = new PrismaClient()

const jobs = [
  {
    key: 'seed-fe-remote',
    title: '高级前端工程师',
    company: '星环科技',
    city: '上海',
    salaryMin: 25,
    salaryMax: 40,
    experience: '3-5年',
    degree: '本科',
    description: '负责数据平台前端架构与组件体系建设，使用 React、TypeScript 与可视化库交付分析工作台。要求熟悉性能优化、工程化构建与跨团队协作。',
    sourceUrl: 'https://example.com/jobs/frontend'
  },
  {
    key: 'seed-ai-engineer',
    title: 'AI 应用工程师',
    company: '云澜智能',
    city: '北京',
    salaryMin: 30,
    salaryMax: 50,
    experience: '3-5年',
    degree: '硕士',
    description: '搭建大模型应用评估与检索增强链路，负责提示词工程、工具调用与结果可解释性。要求熟悉 Python、向量检索与服务端 API 设计。',
    sourceUrl: 'https://example.com/jobs/ai'
  },
  {
    key: 'seed-backend-go',
    title: 'Go 后端工程师',
    company: '流云网络',
    city: '深圳',
    salaryMin: 22,
    salaryMax: 35,
    experience: '3-5年',
    degree: '本科',
    description: '参与招聘数据服务的设计与开发，负责接口稳定性、任务调度和数据管道。要求熟悉 Go、PostgreSQL、Redis 与容器化部署。',
    sourceUrl: 'https://example.com/jobs/go'
  },
  {
    key: 'seed-data-analyst',
    title: '数据分析师',
    company: '青屿咨询',
    city: '杭州',
    salaryMin: 15,
    salaryMax: 25,
    experience: '1-3年',
    degree: '本科',
    description: '围绕招聘市场开展数据清洗、指标建模和可视化分析，输出行业薪酬与技能趋势报告。要求熟悉 SQL、Python 和常见分析框架。',
    sourceUrl: 'https://example.com/jobs/data'
  }
]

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
      keywords: '前端,AI,数据,React,TypeScript',
      cities: '上海,北京,深圳,杭州',
      salaryMin: 20,
      experience: '3-5年',
      degree: '本科',
      skills: 'React,TypeScript,Python,Go,SQL',
      weights: '{"keyword":0.35,"city":0.2,"salary":0.2,"skill":0.25}'
    }
  })

  const retention = new Date(Date.now() + config.retentionDays * 24 * 60 * 60 * 1000)
  for (const job of jobs) {
    const raw = `${job.title}|${job.company}|${job.description}`
    const created = await db.job.upsert({
      where: { userId_source_sourceKey: { userId: user.id, source: 'manual', sourceKey: job.key } },
      update: { expiresAt: retention },
      create: {
        userId: user.id,
        source: 'manual',
        sourceKey: job.key,
        title: job.title,
        company: job.company,
        city: job.city,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        experience: job.experience,
        degree: job.degree,
        description: job.description,
        sourceUrl: job.sourceUrl,
        rawHash: hashRaw(raw),
        expiresAt: retention
      }
    })
    const score = 60 + (job.salaryMin ?? 0)
    await db.matchResult.upsert({
      where: { userId_jobId: { userId: user.id, jobId: created.id } },
      update: { score: Math.min(100, score), reasons: '薪资达到预期；技能关键词相关；城市符合' },
      create: { userId: user.id, jobId: created.id, score: Math.min(100, score), reasons: '薪资达到预期；技能关键词相关；城市符合' }
    })
  }

  console.log(`seeded user=${user.id} invite=${config.inviteCode}`)
}

main().finally(() => db.$disconnect())
