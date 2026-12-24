import { describe, expect, it } from 'vitest'
import { extractVisibleDetail, type VisibleJob } from '../../extension/visible-detail'

type FakeElement = {
  textContent: string
  innerText: string
  hidden?: boolean
  style?: { display?: string; visibility?: string }
  getAttribute: (name: string) => string | null
  querySelector: (selector: string) => FakeElement | null
}

function fakeElement(
  text: string,
  options: { hidden?: boolean; display?: string; visibility?: string } = {}
): FakeElement {
  return {
    textContent: text,
    innerText: text,
    hidden: options.hidden,
    style: { display: options.display, visibility: options.visibility },
    getAttribute: () => null,
    querySelector: () => null
  }
}

function fakeDocument(map: Record<string, FakeElement[]>) {
  return {
    body: { innerText: '' },
    querySelectorAll: (selector: string) => map[selector] ?? [],
    querySelector: (selector: string) => map[selector]?.[0] ?? null
  } as unknown as Document
}

describe('扩展可见详情提取', () => {
  it('从当前可见 DOM 分类标签、截断 JD 页脚并读取招聘者', () => {
    const longTag = `TypeScript${'扩展超长标签'.repeat(20)}`
    const doc = fakeDocument({
      '.job-detail-section': [fakeElement('公司介绍\n专注基础软件')],
      '.job-sec': [
        fakeElement(`任职要求\n${'负责其他模块与协作。'.repeat(30)}`),
        fakeElement(
          '职位描述\n负责前端架构与组件建设，熟悉 React 与 TypeScript。\n竞争力分析\n候选人竞争力一般\nBOSS安全提示\n请勿向招聘方支付费用'
        )
      ],
      '.job-tags .tag-all span': [
        fakeElement('React'),
        fakeElement('TypeScript'),
        fakeElement('五险一金'),
        fakeElement('带薪年假'),
        fakeElement('安全提示'),
        fakeElement('BOSS安全提示')
      ],
      '.job-keyword-list span': [
        fakeElement('React'),
        fakeElement('五险一金'),
        fakeElement(longTag),
        fakeElement(longTag)
      ],
      '.job-boss-info .boss-name': [fakeElement('王女士')],
      '.job-boss-info .boss-title': [fakeElement('招聘经理')],
      '.job-boss-info': [fakeElement('王女士\n招聘经理\n3日内活跃')]
    })

    const detail = extractVisibleDetail(doc)
    const typed: Required<Pick<VisibleJob, 'description' | 'skills' | 'benefits' | 'recruiterName' | 'recruiterTitle'>> = detail

    expect(typed.description).toContain('负责前端架构与组件建设')
    expect(typed.description).not.toContain('任职要求')
    expect(typed.description).not.toContain('竞争力分析')
    expect(typed.description).not.toContain('候选人竞争力一般')
    expect(typed.description).not.toContain('BOSS安全提示')
    expect(typed.skills).toContain('React')
    expect(typed.skills).toContain('TypeScript')
    expect(typed.skills).toContain(longTag.slice(0, 40))
    expect(typed.skills.filter((tag) => tag === longTag.slice(0, 40))).toHaveLength(1)
    expect(typed.benefits).toEqual(['五险一金', '带薪年假'])
    expect(typed.skills).not.toContain('安全提示')
    expect(typed.skills).not.toContain('BOSS安全提示')
    expect(typed.recruiterName).toBe('王女士')
    expect(typed.recruiterTitle).toBe('招聘经理')
    expect(Object.keys(detail).sort()).toEqual([
      'benefits',
      'description',
      'recruiterName',
      'recruiterTitle',
      'skills'
    ])
  })

  it('扩展详情缺失招聘者或节点不可见时返回空字符串与空数组', () => {
    const doc = fakeDocument({
      '.job-detail': [fakeElement('负责前端架构与组件建设，熟悉 React 与 TypeScript。')],
      '.boss-name': [fakeElement('隐藏姓名', { hidden: true })],
      '.boss-title': [fakeElement('隐藏职位', { display: 'none' })]
    })
    const detail = extractVisibleDetail(doc)
    expect(detail.recruiterName).toBe('')
    expect(detail.recruiterTitle).toBe('')
    expect(detail.skills).toEqual([])
    expect(detail.benefits).toEqual([])
    expect(detail.description).toContain('负责前端架构与组件建设')
  })

  it('扩展详情可从可见 .job-boss-info 文本回退读取招聘者姓名与职位', () => {
    const doc = fakeDocument({
      '.job-detail': [fakeElement('负责前端架构与组件建设，熟悉 React 与 TypeScript。')],
      '.job-boss-info': [fakeElement('李女士\nHRBP\n3日内活跃')]
    })
    const detail = extractVisibleDetail(doc)
    expect(detail.recruiterName).toBe('李女士')
    expect(detail.recruiterTitle).toBe('HRBP')
  })
})
