import { PrismaClient } from '@prisma/client'
import { config } from '../src/lib/config'
import { hashRaw } from '../src/lib/dedupe'
import { scoreByRules } from '../src/lib/matching/rules'
import type { PreferenceView } from '../src/types/job'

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
  },
  {
    key: 'seed-fullstack',
    title: '全栈开发工程师',
    company: '北辰信息',
    city: '北京',
    salaryMin: 24,
    salaryMax: 38,
    experience: '3-5年',
    degree: '本科',
    description: '负责企业内部协作产品的前后端开发，使用 Next.js、TypeScript 与 Node.js 构建工作台，涉及 PostgreSQL 数据建模与权限体系。',
    sourceUrl: 'https://example.com/jobs/fullstack'
  },
  {
    key: 'seed-algo',
    title: '推荐算法工程师',
    company: '云澜智能',
    city: '上海',
    salaryMin: 35,
    salaryMax: 55,
    experience: '5-10年',
    degree: '硕士',
    description: '负责搜索推荐与排序模型迭代，使用 Python、PyTorch 做召回与精排，熟悉向量数据库、机器学习与在线实验。',
    sourceUrl: 'https://example.com/jobs/algo'
  },
  {
    key: 'seed-devops',
    title: 'DevOps 工程师',
    company: '流云网络',
    city: '深圳',
    salaryMin: 20,
    salaryMax: 32,
    experience: '3-5年',
    degree: '本科',
    description: '建设 CI/CD 流水线与容器编排平台，使用 Docker、Kubernetes、Linux 与监控告警体系，保障服务稳定性。',
    sourceUrl: 'https://example.com/jobs/devops'
  },
  {
    key: 'seed-product',
    title: '产品经理（数据方向）',
    company: '青屿咨询',
    city: '杭州',
    salaryMin: 20,
    salaryMax: 30,
    experience: '3-5年',
    degree: '本科',
    description: '负责数据分析产品的需求调研与方案设计，编写 PRD，推动研发交付，要求具备用户研究、交互设计与沟通协作能力。',
    sourceUrl: 'https://example.com/jobs/product'
  },
  {
    key: 'seed-test',
    title: '测试开发工程师',
    company: '北辰信息',
    city: '成都',
    salaryMin: 16,
    salaryMax: 26,
    experience: '1-3年',
    degree: '本科',
    description: '负责自动化测试与质量平台建设，使用 Playwright 与 TypeScript 编写端到端用例，熟悉性能测试与 CI/CD。',
    sourceUrl: 'https://example.com/jobs/test'
  },
  {
    key: 'seed-data-eng',
    title: '数据开发工程师',
    company: '星环科技',
    city: '上海',
    salaryMin: 22,
    salaryMax: 36,
    experience: '3-5年',
    degree: '本科',
    description: '负责数据仓库与 ETL 链路建设，使用 SQL、Spark、Flink 与 Kafka 处理实时和离线数据，保障数据质量。',
    sourceUrl: 'https://example.com/jobs/data-eng'
  },
  {
    key: 'seed-security',
    title: '安全工程师',
    company: '流云网络',
    city: '北京',
    salaryMin: 24,
    salaryMax: 38,
    experience: '3-5年',
    degree: '本科',
    description: '负责应用安全评估与渗透测试，熟悉安全测试、漏洞治理与应急响应，参与安全基线建设。',
    sourceUrl: 'https://example.com/jobs/security'
  },
  {
    key: 'seed-frontend-intern',
    title: '前端开发工程师（校招）',
    company: '青屿咨询',
    city: '武汉',
    salaryMin: 12,
    salaryMax: 18,
    experience: '应届生',
    degree: '本科',
    description: '参与前端页面与组件开发，使用 React、TypeScript、HTML、CSS 完成需求，要求基础扎实、沟通协作良好。',
    sourceUrl: 'https://example.com/jobs/frontend-intern'
  },
  {
    key: 'seed-ai-platform',
    title: '大模型平台工程师',
    company: '云澜智能',
    city: '深圳',
    salaryMin: 32,
    salaryMax: 48,
    experience: '3-5年',
    degree: '本科',
    description: '负责大模型推理服务与 RAG 平台建设，涉及 Prompt 管理、向量数据库、缓存与 API 网关，熟悉 Python 与 Go。',
    sourceUrl: 'https://example.com/jobs/ai-platform'
  },
  {
    key: 'seed-designer',
    title: '交互设计师',
    company: '北辰信息',
    city: '广州',
    salaryMin: 16,
    salaryMax: 26,
    experience: '3-5年',
    degree: '本科',
    description: '负责数据类产品的交互设计与用户体验优化，使用 Figma 输出方案，开展用户研究与可用性测试。',
    sourceUrl: 'https://example.com/jobs/designer'
  },
  {
    key: 'seed-pm-tech',
    title: '技术项目经理',
    company: '星环科技',
    city: '北京',
    salaryMin: 25,
    salaryMax: 40,
    experience: '5-10年',
    degree: '本科',
    description: '负责跨团队技术项目推进，管理排期与风险，熟悉敏捷开发、Scrum 与项目管理，具备良好沟通协作能力。',
    sourceUrl: 'https://example.com/jobs/pm-tech'
  },
  {
    key: 'seed-remote-fe',
    title: '资深前端工程师（远程）',
    company: '流云网络',
    city: '远程',
    salaryMin: 28,
    salaryMax: 45,
    experience: '5-10年',
    degree: '本科',
    description: '远程负责前端基础设施与设计系统建设，深度使用 React、TypeScript、Next.js 与 Tailwind CSS，要求具备架构与性能优化经验。',
    sourceUrl: 'https://example.com/jobs/remote-fe'
  }
]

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

  const retention = new Date(Date.now() + config.retentionDays * 24 * 60 * 60 * 1000)
  for (const job of jobs) {
    const raw = `${job.title}|${job.company}|${job.description}`
    const created = await db.job.upsert({
      where: { userId_source_sourceKey: { userId: user.id, source: 'demo', sourceKey: job.key } },
      update: {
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
      },
      create: {
        userId: user.id,
        source: 'demo',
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
    const result = scoreByRules({
      title: job.title,
      company: job.company,
      city: job.city,
      salaryMin: job.salaryMin,
      description: job.description
    }, seedPreference)
    await db.matchResult.upsert({
      where: { userId_jobId: { userId: user.id, jobId: created.id } },
      update: { score: result.score, reasons: result.reasons.join('；') },
      create: { userId: user.id, jobId: created.id, score: result.score, reasons: result.reasons.join('；') }
    })
  }

  console.log(`seeded ${jobs.length} demo jobs, user=${user.id}, invite=${config.inviteCode}`)
}

main().finally(() => db.$disconnect())
