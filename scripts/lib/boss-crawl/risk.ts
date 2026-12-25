export type PageSignalKind = 'ok' | 'risk' | 'login' | 'empty' | 'changed'

export type PageSignal = {
  kind: PageSignalKind
  reason: string | null
}

export const RISK_TEXTS = [
  '安全验证',
  '请输入验证码',
  '验证码错误',
  '图形验证码',
  '滑动验证',
  '滑块验证',
  '访问频繁',
  '操作过于频繁',
  '操作太频繁',
  '安全校验',
  '请完成验证',
  '完成验证',
  '拖动滑块',
  '请稍后再试',
  '异常登录',
  '风险验证',
  '异常访问',
  '环境异常',
  '当前访问存在异常'
]

export const LOGIN_FORM_TEXTS = [
  '登录/注册',
  '请先登录',
  '登录后查看',
  '扫码登录',
  '短信登录',
  '验证码登录',
  '密码登录',
  '立即登录',
  'BOSS直聘APP扫码'
]

const RISK_URL_PATTERN = /_security_check|security[-_]?check|captcha|verify/i
const LOGIN_URL_PATTERN = /passport\/login/i

export function hasRiskSignalText(text: string) {
  return RISK_TEXTS.some((item) => text.includes(item))
}

export function hasLoginWallText(text: string) {
  return LOGIN_FORM_TEXTS.some((item) => text.includes(item))
}

export function classifyPageState(input: {
  url?: string
  text: string
  cardCount?: number
  status?: number
  code?: number | string
}): PageSignal {
  const { url = '', text, cardCount, status, code } = input
  if (url && RISK_URL_PATTERN.test(url)) return { kind: 'risk', reason: 'risk_url' }
  if (status === 401) return { kind: 'login', reason: 'login_status' }
  if (status === 403 || status === 429) return { kind: 'risk', reason: 'risk_status' }
  if (code !== undefined && code !== null && [31, 37].includes(Number(code))) return { kind: 'risk', reason: 'risk_code' }
  if (hasRiskSignalText(text)) return { kind: 'risk', reason: 'risk_text' }
  if (LOGIN_URL_PATTERN.test(url)) return { kind: 'login', reason: 'login_url' }
  if (hasLoginWallText(text)) return { kind: 'login', reason: 'login_wall' }
  if (/没有找到相关职位/.test(text)) return { kind: 'empty', reason: 'empty_results' }
  if (cardCount === 0) return { kind: 'changed', reason: 'page_changed' }
  return { kind: 'ok', reason: null }
}
