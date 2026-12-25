import { LOGIN_FORM_TEXTS, RISK_TEXTS, classifyPageState, type PageSignal } from './risk'

export const NO_MORE_TEXTS = [
  '没有更多了',
  '没有更多职位',
  '没有更多',
  '已加载全部',
  '已经到底了',
  '到底了'
]

export type VbcliRawJob = {
  sourceUrl: string
  url?: string
  title: string
  company: string
  city: string
  salary: string
  experience: string
  degree: string
  description: string
  rawText?: string
  salaryRaw?: string
}

export type CrawlStopReason = {
  code: string
  message: string
  reason: string | null
}

// 在真实 Chrome 页面上下文执行的卡片提取脚本（只读当前可见 DOM）
export const EXTRACT_JS = `(() => {
  const anchors = Array.from(document.querySelectorAll('ul.rec-job-list a[href*="/job_detail/"]'))
    .filter(a => a.href.includes('/job_detail/') && a.href.length > 40);
  const getComputed = (node) => {
    try {
      if (typeof getComputedStyle === 'function') return getComputedStyle(node) || null;
    } catch (e) {}
    try {
      const view = node && node.ownerDocument && node.ownerDocument.defaultView;
      if (view && typeof view.getComputedStyle === 'function') return view.getComputedStyle(node) || null;
    } catch (e) {}
    return null;
  };
  const isZeroOpacity = (value) => {
    if (value === null || value === undefined || value === '') return false;
    const parsed = Number(String(value).trim());
    return Number.isFinite(parsed) && parsed <= 0;
  };
  const styleValue = (style, prop) => {
    if (!style) return '';
    try {
      if (typeof style.getPropertyValue === 'function') {
        const value = style.getPropertyValue(prop);
        if (value) return String(value);
      }
    } catch (e) {}
    try {
      const camel = prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const value = style[camel];
      if (value !== null && value !== undefined) return String(value);
    } catch (e) {}
    try {
      const raw = style[prop];
      if (raw !== null && raw !== undefined) return String(raw);
    } catch (e) {}
    return '';
  };
  const isElementHidden = (el) => {
    if (!el) return true;
    try {
      if (el.hidden === true) return true;
      if (typeof el.getAttribute === 'function') {
        if (el.getAttribute('hidden') !== null) return true;
        const aria = el.getAttribute('aria-hidden');
        if (aria !== null && String(aria).trim().toLowerCase() === 'true') return true;
      }
    } catch (e) {}
    const style = el.style;
    if (style) {
      if (String(style.display || '').trim().toLowerCase() === 'none') return true;
      const visibility = String(style.visibility || '').trim().toLowerCase();
      if (visibility === 'hidden' || visibility === 'collapse') return true;
      if (isZeroOpacity(style.opacity)) return true;
      if (String(styleValue(style, 'content-visibility')).trim().toLowerCase() === 'hidden') return true;
    }
    const computed = getComputed(el);
    if (computed) {
      if (String(computed.display || '').trim().toLowerCase() === 'none') return true;
      const visibility = String(computed.visibility || '').trim().toLowerCase();
      if (visibility === 'hidden' || visibility === 'collapse') return true;
      if (isZeroOpacity(computed.opacity)) return true;
      if (String(computed.contentVisibility || styleValue(computed, 'content-visibility')).trim().toLowerCase() === 'hidden') return true;
    }
    return false;
  };
  const parentOf = (el) => {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    const parentNode = el.parentNode;
    return parentNode && parentNode.nodeType === 1 ? parentNode : null;
  };
  const isDetailsOpen = (details) => {
    try {
      if (typeof details.open === 'boolean') return details.open;
      if (typeof details.hasAttribute === 'function') return details.hasAttribute('open');
    } catch (e) {}
    return false;
  };
  const firstSummaryChild = (details) => {
    try {
      const children = details.children || details.childNodes || [];
      for (let index = 0; index < children.length; index += 1) {
        const child = children[index];
        if (child && child.nodeType === 1 && String(child.tagName || '').toUpperCase() === 'SUMMARY') return child;
      }
    } catch (e) {}
    return null;
  };
  const isWithinNode = (el, ancestor) => {
    const visited = new Set();
    let current = el;
    while (current && !visited.has(current)) {
      visited.add(current);
      if (current === ancestor) return true;
      current = parentOf(current);
    }
    return false;
  };
  const isHiddenByClosedDetails = (el) => {
    const visited = new Set();
    let current = el;
    while (current && !visited.has(current)) {
      visited.add(current);
      const parent = parentOf(current);
      if (parent && String(parent.tagName || '').toUpperCase() === 'DETAILS' && !isDetailsOpen(parent)) {
        const summary = firstSummaryChild(parent);
        if (!summary || !isWithinNode(el, summary)) return true;
      }
      current = parent;
    }
    return false;
  };
  const isVisible = (el) => {
    if (!el) return false;
    const visited = new Set();
    let current = el;
    while (current && !visited.has(current)) {
      visited.add(current);
      if (isElementHidden(current)) return false;
      if (isHiddenByClosedDetails(current)) return false;
      current = parentOf(current);
    }
    return true;
  };
  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'DL', 'DT', 'DD', 'FIELDSET',
    'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR',
    'TD', 'TH', 'UL'
  ]);
  const isRealNode = (el) => Boolean(el && el.nodeType === 1 && typeof el.childNodes !== 'undefined');
  const collectVisibleText = (node, parts) => {
    if (!node) return;
    if (node.nodeType === 3) {
      const value = node.nodeValue || '';
      if (value) parts.push(value);
      return;
    }
    if (node.nodeType !== 1) return;
    if (!isVisible(node)) return;
    const tag = String(node.tagName || '').toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') return;
    if (tag === 'BR') {
      parts.push('\\n');
      return;
    }
    const computed = getComputed(node);
    const display = (computed && computed.display) || '';
    const isBlock = BLOCK_TAGS.has(tag) ||
      /^(block|flex|grid|list-item|table|table-row|table-cell|flow-root)$/.test(display);
    if (isBlock) parts.push('\\n');
    if (tag === 'DETAILS' && !isDetailsOpen(node)) {
      const summary = firstSummaryChild(node);
      if (summary) collectVisibleText(summary, parts);
    } else {
      const children = node.childNodes;
      if (children) {
        for (let index = 0; index < children.length; index += 1) {
          collectVisibleText(children[index], parts);
        }
      }
    }
    if (isBlock) parts.push('\\n');
  };
  const visibleNodeText = (node) => {
    if (!node || !isVisible(node)) return '';
    if (isRealNode(node)) {
      const parts = [];
      collectVisibleText(node, parts);
      return parts.join('')
        .replace(/\\u00a0/g, ' ')
        .replace(/[ \\t]+\\n/g, '\\n')
        .replace(/\\n[ \\t]+/g, '\\n')
        .replace(/\\n{3,}/g, '\\n\\n')
        .trim();
    }
    const raw = typeof node.innerText === 'string' ? node.innerText : '';
    return raw.replace(/\\u00a0/g, ' ').trim();
  };
  const queryNodes = (root, selector) => {
    if (!root) return [];
    try {
      if (typeof root.querySelectorAll === 'function') {
        return Array.from(root.querySelectorAll(selector) || []);
      }
    } catch (e) {}
    try {
      if (typeof root.querySelector === 'function') {
        const found = root.querySelector(selector);
        if (found) return [found];
      }
    } catch (e) {}
    return [];
  };
  const COMPANY_SELECTORS = [
    '.company-name',
    '[class*="company-name"]',
    '[class*="companyName"]',
    '[class*="brand-name"]',
    '[class*="brandName"]'
  ];
  const INDUSTRY_LIKE = /^(?:互联网|电子商务|金融|游戏|企业服务|教育培训|社交网络|医疗健康|生活服务|广告营销|软件开发|计算机软件|IT服务|信息技术|人工智能|大数据|云计算|信息安全|文化传媒|物流|房地产|汽车|零售|制造业|通信|电子|半导体|新能源|消费品|医疗|教育|咨询|人力资源服务|专业服务|非营利|政府|其他)$/i;
  const CITY_LIKE = /^(?:北京|上海|广州|深圳|杭州|成都|南京|武汉|西安|苏州|天津|重庆|长沙|郑州|青岛|厦门|合肥|福州|济南|大连|沈阳|宁波|东莞|无锡|佛山|珠海|昆明|哈尔滨|长春|石家庄|南昌|贵阳|南宁|太原|兰州|海口|银川|西宁|乌鲁木齐|呼和浩特|拉萨|香港|澳门|台北|全国)$/;
  const SKILL_LIKE = /^(?:react|reactjs|reactnative|vue|vuejs|vue3|angular|angularjs|svelte|node(?:\\.?js)?|typescript|javascript|java|python|go|golang|rust|ruby|php|swift|kotlin|scala|c\\+\\+|c#|\\.net|sql|mysql|postgresql|postgres|oracle|mongodb|redis|elasticsearch|kafka|rabbitmq|docker|kubernetes|k8s|helm|linux|unix|git|bash|shell|nginx|html5?|css3?|sass|less|webpack|vite|babel|next\\.?js|nuxt|spring|springboot|springcloud|django|flask|fastapi|graphql|restful|tailwind(?:\\.?css)?|redux|jquery|微服务|分布式|高并发|前端|前端开发|后端|后端开发|全栈|移动端|客户端|服务端|算法|测试|自动化测试|运维|devops|产品经理|设计师|运营|销售|市场|财务|法务|数据分析|大数据|人工智能|机器学习|嵌入式|技术支持|客服|文员|行政|助理|实习生?)(?:开发|工程师)?$/i;
  const STAGE_LIKE = /^(?:未融资|不需要融资|天使轮|种子轮|Pre-A轮|Pre-B轮|A\\+?轮|B\\+?轮|C\\+?轮|D\\+?轮及以上|E\\+?轮及以上|D轮及以上|已上市|战略融资|新三板|IPO)$/i;
  const SCALE_LIKE = /^\\d+(?:-\\d+)?人(?:以上)?$/;
  const ROLE_LIKE = /(?:工程师|开发|技术支持|运维|测试|设计|运营|销售|客服|助理|实习|会计|出纳|文员|行政|前台|教师|讲师|顾问|专员|经理|主管|总监|负责人|架构师|分析师)$/;
  const BENEFIT_LIKE = /(?:五险一金|六险一金|七险一金|带薪年假|带薪病假|年终奖|绩效奖金|节日福利|定期体检|弹性工作|免费班车|零食下午茶|股票期权|补充医疗|六险|七险|公积金|餐补|房补|交通补助|通讯补贴|双休|大小周)/;
  const isCompanyMetaSegment = (segment) => {
    const value = String(segment || '').trim();
    if (!value) return false;
    return SCALE_LIKE.test(value) || STAGE_LIKE.test(value) || INDUSTRY_LIKE.test(value);
  };
  const isCompanyMetaLine = (line) => {
    const value = String(line || '').trim();
    if (!value) return false;
    if (isCompanyMetaSegment(value)) return true;
    const parts = value.split(/[·|,，\\s]+/).map(s => s.trim()).filter(Boolean);
    if (parts.length > 1 && parts.some(isCompanyMetaSegment)) return true;
    return /(?:^|[^\\d])\\d+(?:-\\d+)?人(?:以上)?(?:$|[^\\d])/.test(value);
  };
  const seen = new Set();
  const jobs = [];
  for (const a of anchors) {
    const cleanUrl = a.href.split('?')[0];
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    const title = visibleNodeText(a).replace(/\\s+/g, ' ').trim();
    if (!title || title === '查看更多信息') continue;
    let card = a.closest('li');
    if (!card || visibleNodeText(card).length < 10) card = a.closest('div[class*="job-card"]') || a.parentElement?.parentElement;
    const lines = visibleNodeText(card).split('\\n').map(s => s.trim()).filter(Boolean);
    const pick = (re) => lines.find(l => re.test(l)) || '';
    const pickCompanyFromCard = () => {
      for (const selector of COMPANY_SELECTORS) {
        for (const node of queryNodes(card, selector)) {
          const value = visibleNodeText(node).replace(/\\s+/g, ' ').trim();
          if (value) return value;
        }
      }
      return '';
    };
    const salaryRaw = pick(/K|薪|面议|元/) || '';
    const exp = pick(/年|经验不限|在校|应届/) || '未注明';
    const degree = pick(/本科|大专|硕士|博士|学历不限|高中|中专/) || '未注明';
    const cityLine = lines.find(l => l.includes('·') && !l.includes('K')) || '';
    const city = cityLine.split('·')[0] || '上海';
    const isMetadataLine = (line) => {
      if (!line) return true;
      if (line === title || line === salaryRaw || line === cityLine || line === exp || line === degree) return true;
      if (isCompanyMetaLine(line)) return true;
      if (/K|薪|面议|元/.test(line)) return true;
      if (line.includes('·')) return true;
      if (/年|经验不限|在校|应届/.test(line)) return true;
      if (/本科|大专|硕士|博士|学历不限|高中|中专/.test(line)) return true;
      if (/活跃|在线/.test(line)) return true;
      if (line === '招聘者') return true;
      return false;
    };
    const isCompanyCandidate = (line) => {
      const value = String(line || '').trim().replace(/\\s+/g, ' ');
      if (!value || value.length < 2 || value.length > 40) return false;
      if (isMetadataLine(value)) return false;
      if (isCompanyMetaLine(value)) return false;
      if (/[\\u0000-\\u001f]/.test(value)) return false;
      if (/[\\uE000-\\uF8FF]/.test(value)) return false;
      if (CITY_LIKE.test(value)) return false;
      if (INDUSTRY_LIKE.test(value)) return false;
      if (SKILL_LIKE.test(value)) return false;
      if (ROLE_LIKE.test(value)) return false;
      if (/^(?:软件|系统|平台|应用|游戏)?开发$/.test(value)) return false;
      if (BENEFIT_LIKE.test(value)) return false;
      if (/(?:先生|女士|小姐|老师)$/.test(value)) return false;
      if (/^(?:HR|人事|招聘|经理|主管|总监|专员|顾问|负责人|老板|CEO|CTO|COO|CFO)$/i.test(value)) return false;
      if (/^(?:[\\u4e00-\\u9fa5]{1,3})(?:先生|女士|小姐|老师|经理|主管|总监|专员|顾问|负责人)$/.test(value)) return false;
      if (/(?:招聘|人事|HR)(?:经理|主管|专员|总监|顾问)/.test(value)) return false;
      return true;
    };
    let company = pickCompanyFromCard();
    if (!company) {
      const candidateFlags = lines.map((line) => isCompanyCandidate(line));
      const metaFlags = lines.map((line) => line !== title && isCompanyMetaLine(line));
      const plausible = new Set();
      let runStart = -1;
      for (let index = 0; index <= lines.length; index += 1) {
        const isCandidate = index < lines.length && candidateFlags[index];
        if (isCandidate) {
          if (runStart < 0) runStart = index;
          continue;
        }
        if (runStart >= 0) {
          const runEnd = index - 1;
          const beforeMeta = runStart > 0 && metaFlags[runStart - 1];
          const afterMeta = runEnd + 1 < lines.length && metaFlags[runEnd + 1];
          if (beforeMeta || afterMeta) {
            for (let item = runStart; item <= runEnd; item += 1) {
              const value = String(lines[item] || '').trim().replace(/\\s+/g, ' ');
              if (value) plausible.add(value);
            }
          }
          runStart = -1;
        }
      }
      company = plausible.size === 1 ? Array.from(plausible)[0] : '';
    }
    const salary = /[\\uE000-\\uF8FF]/.test(salaryRaw) ? '面议' : (salaryRaw || '面议');
    jobs.push({
      salaryRaw: salaryRaw || undefined,
      sourceUrl: cleanUrl,
      url: location.href,
      title,
      company: company.slice(0, 60),
      city,
      salary,
      experience: exp,
      degree,
      description: lines.join('；').slice(0, 1000),
      rawText: lines.join('；').slice(0, 2000)
    });
  }
  const fullText = visibleNodeText(document.body);
  const riskTexts = ${JSON.stringify(RISK_TEXTS)};
  const loginTexts = ${JSON.stringify(LOGIN_FORM_TEXTS)};
  const noMoreTexts = ${JSON.stringify(NO_MORE_TEXTS)};
  const hasMore = !noMoreTexts.some(t => fullText.includes(t));
  let kind = 'ok';
  let reason = null;
  if (riskTexts.some(t => fullText.includes(t))) {
    kind = 'risk';
    reason = 'risk_text';
  } else if (loginTexts.some(t => fullText.includes(t))) {
    kind = 'login';
    reason = 'login_wall';
  } else if (fullText.includes('没有找到相关职位')) {
    kind = 'empty';
    reason = 'empty_results';
  } else if (!jobs.length) {
    kind = 'changed';
    reason = 'page_changed';
  }
  let httpStatus = null;
  try {
    const entries = [
      ...(performance.getEntriesByType('navigation') || []),
      ...(performance.getEntriesByType('resource') || []).filter(e => typeof e.name === 'string' && e.name.includes('zhipin.com'))
    ];
    for (const entry of entries) {
      if (entry.responseStatus === 403 || entry.responseStatus === 429) {
        httpStatus = entry.responseStatus;
        break;
      }
    }
  } catch (e) {}
  return JSON.stringify({
    jobs,
    url: location.href,
    signal: { kind, reason },
    httpStatus,
    hasMore,
    textExcerpt: fullText.slice(0, 500)
  });
})()`

// 在真实 Chrome 页面上下文执行的滚动脚本：滚到列表容器底部触发懒加载
export const SCROLL_JS = `(() => {
  const els = Array.from(document.querySelectorAll('*'))
    .filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 400);
  const scroller = els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  if (scroller) {
    scroller.scrollTop = scroller.scrollHeight;
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
  }
  window.scrollTo(0, document.documentElement.scrollHeight);
  return JSON.stringify({ scrolled: !!scroller, cards: document.querySelectorAll('ul.rec-job-list li.job-card-box').length });
})()`

export function viewJobs(view: Record<string, unknown>) {
  return Array.isArray(view.jobs) ? view.jobs as VbcliRawJob[] : []
}

export function viewHasMore(view: Record<string, unknown>): boolean {
  if (typeof view.hasMore === 'boolean') return view.hasMore
  if (typeof view.noMore === 'boolean') return !view.noMore
  return true
}

export function viewSignal(view: Record<string, unknown>): PageSignal {
  const jobs = viewJobs(view)
  const url = typeof view.url === 'string' ? view.url : ''
  const status = typeof view.httpStatus === 'number' ? view.httpStatus : undefined
  const base = classifyPageState({ url, text: '', status, cardCount: jobs.length })
  if (base.kind === 'risk') return base

  const raw = view.signal
  if (raw && typeof raw === 'object') {
    const record = raw as { kind?: unknown; reason?: unknown }
    const reason = typeof record.reason === 'string' ? record.reason : null
    if (record.kind === 'risk') return { kind: 'risk', reason }
    if (base.kind === 'login') return base
    if (record.kind === 'login') return { kind: 'login', reason }
    if (record.kind === 'empty') return { kind: 'empty', reason }
    if (record.kind === 'changed') return { kind: 'changed', reason: reason ?? 'page_changed' }
  }
  if (base.kind === 'login') return base
  if (jobs.length === 0) return { kind: 'changed', reason: 'page_changed' }
  return { kind: 'ok', reason: null }
}

export function stopReasonForSignal(signal: PageSignal): CrawlStopReason | null {
  if (signal.kind === 'risk') {
    return {
      code: 'RISK_DETECTED',
      message: '检测到安全验证或访问频繁提示，已停止；请手动处理',
      reason: signal.reason
    }
  }
  if (signal.kind === 'login') {
    return {
      code: 'LOGIN_REQUIRED',
      message: '当前浏览器未登录 BOSS 直聘，请先在真实 Chrome 登录',
      reason: signal.reason
    }
  }
  if (signal.kind === 'empty') {
    return {
      code: 'NO_RESULTS',
      message: '没有找到相关职位，请检查关键词或城市（城市需使用 BOSS 城市代码）',
      reason: signal.reason
    }
  }
  if (signal.kind === 'changed') {
    return {
      code: 'PAGE_CHANGED',
      message: '页面未发现岗位卡片，可能已改版或未加载完成',
      reason: signal.reason ?? 'page_changed'
    }
  }
  return null
}
