export type OptionJob = {
  title: string
  company: string
  city: string
  experience: string | null
  degree: string | null
  description: string
  source: string
  salaryMin: number | null
  salaryMax: number | null
}

export type OptionData = {
  cities: string[]
  companies: string[]
  titles: string[]
  keywords: string[]
  skills: string[]
  experience: string[]
  degree: string[]
  sources: string[]
  salaryRange: { min: number; max: number }
  fromLibrary: number
}

export const presetKeywords = [
  '前端', '后端', '全栈', '移动开发', '桌面开发', '测试', '运维', '技术支持', '安全', '人工智能',
  '算法', '数据', '产品', '设计', '项目管理', '架构师', '技术总监', '销售', '运营', '人力资源',
  '财务', '法律', '教育', '医疗', '游戏', '嵌入式', '硬件', '芯片', '物联网', '机器人',
  '搜索推荐', '自然语言处理', '计算机视觉', '大模型', '机器学习', '深度学习', '数据分析',
  '数据开发', '数据仓库', '产品经理', '交互设计', '视觉设计', '用户研究', '增长', '供应链'
]

export const presetSkills = [
  'React', 'TypeScript', 'JavaScript', 'Vue', 'Angular', 'Node.js', 'Next.js', 'HTML', 'CSS', 'Tailwind CSS',
  'Python', 'Go', 'Java', 'Kotlin', 'Swift', 'C++', 'C#', 'Rust', 'PHP', 'Ruby', 'SQL', 'NoSQL',
  'PostgreSQL', 'MySQL', 'Redis', 'MongoDB', 'Elasticsearch', 'Kafka', 'RabbitMQ', 'Docker', 'Kubernetes',
  'AWS', 'Azure', 'GCP', 'Git', 'CI/CD', 'Linux', 'Nginx', 'GraphQL', 'REST API', 'gRPC',
  '机器学习', '深度学习', 'PyTorch', 'TensorFlow', '大模型', 'RAG', 'Prompt', '向量数据库',
  '数据分析', '数据仓库', 'ETL', 'Spark', 'Flink', 'Tableau', 'Power BI', 'Excel',
  'Figma', 'Sketch', '用户研究', '交互设计', '项目管理', '敏捷开发', 'Scrum', '沟通协作',
  '自动化测试', '性能测试', '安全测试', '渗透测试', 'DevOps', 'SRE', '监控告警'
]

export const presetCities = [
  '北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '苏州', '重庆', '西安', '天津',
  '长沙', '郑州', '青岛', '厦门', '福州', '合肥', '济南', '大连', '沈阳', '昆明', '宁波', '无锡',
  '佛山', '东莞', '珠海', '香港', '新加坡', '远程'
]

const presetExperience = ['不限', '应届生', '在校生', '1年以内', '1-3年', '3-5年', '5-10年', '10年以上']
const presetDegree = ['学历不限', '大专', '本科', '硕士', '博士']

function uniq(values: string[]) {
  return Array.from(new Set(values.map((item) => item.trim()).filter(Boolean)))
}

function collectByDictionary(text: string, dictionary: string[]) {
  const lower = text.toLowerCase()
  return dictionary.filter((term) => lower.includes(term.toLowerCase()))
}

function sortByCount(values: string[], counts: Map<string, number>) {
  return values.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b, 'zh-CN'))
}

export function buildOptions(jobs: OptionJob[], extra: { keywords?: string[]; cities?: string[]; skills?: string[] } = {}): OptionData {
  const cities = uniq(jobs.map((job) => job.city))
  const companies = uniq(jobs.map((job) => job.company))
  const titles = uniq(jobs.map((job) => job.title))
  const experiences = uniq(jobs.map((job) => job.experience ?? ''))
  const degrees = uniq(jobs.map((job) => job.degree ?? ''))
  const sources = uniq(jobs.map((job) => job.source))

  const counts = new Map<string, number>()
  const keywordSet = new Set<string>(extra.keywords ?? [])
  const skillSet = new Set<string>(extra.skills ?? [])
  const salaryValues = jobs.flatMap((job) => [job.salaryMin, job.salaryMax].filter((value): value is number => value !== null))

  jobs.forEach((job) => {
    const text = `${job.title} ${job.description}`
    collectByDictionary(text, presetKeywords).forEach((term) => {
      keywordSet.add(term)
      counts.set(term, (counts.get(term) ?? 0) + 1)
    })
    collectByDictionary(text, presetSkills).forEach((term) => {
      skillSet.add(term)
      counts.set(term, (counts.get(term) ?? 0) + 1)
    })
  })

  return {
    cities: uniq([...cities, ...(extra.cities ?? []), ...presetCities]),
    companies,
    titles,
    keywords: uniq([...sortByCount(Array.from(keywordSet), counts), ...presetKeywords]),
    skills: uniq([...sortByCount(Array.from(skillSet), counts), ...presetSkills]),
    experience: uniq([...experiences, ...presetExperience]),
    degree: uniq([...degrees, ...presetDegree]),
    sources: uniq([...sources, 'manual', 'browser-assisted', 'boss-zhipin', 'demo', 'public-api', 'commercial-scraper']),
    salaryRange: {
      min: salaryValues.length ? Math.min(...salaryValues) : 0,
      max: salaryValues.length ? Math.max(...salaryValues) : 100
    },
    fromLibrary: jobs.length
  }
}
