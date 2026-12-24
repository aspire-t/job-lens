import { LOGIN_FORM_TEXTS, RISK_TEXTS, classifyPageState, type PageSignal } from './risk'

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
  const seen = new Set();
  const jobs = [];
  for (const a of anchors) {
    const cleanUrl = a.href.split('?')[0];
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    const title = (a.innerText || '').trim();
    if (!title || title === '查看更多信息') continue;
    let card = a.closest('li');
    if (!card || (card.innerText || '').length < 10) card = a.closest('div[class*="job-card"]') || a.parentElement?.parentElement;
    const lines = (card?.innerText || '').split('\\n').map(s => s.trim()).filter(Boolean);
    const pick = (re) => lines.find(l => re.test(l)) || '';
    const nodeText = (node) => ((node && (node.innerText || node.textContent)) || '').trim();
    const pickFromCard = (selectors) => {
      if (!card || typeof card.querySelector !== 'function') return '';
      for (const selector of selectors) {
        const value = nodeText(card.querySelector(selector));
        if (value) return value;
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
      if (/K|薪|面议|元/.test(line)) return true;
      if (line.includes('·')) return true;
      if (/年|经验不限|在校|应届/.test(line)) return true;
      if (/本科|大专|硕士|博士|学历不限|高中|中专/.test(line)) return true;
      if (/活跃|在线/.test(line)) return true;
      if (/^\\d+(?:-\\d+)?人(?:以上)?$/.test(line)) return true;
      if (line === '招聘者') return true;
      return false;
    };
    let company = pickFromCard(['.company-name', '[class*="company-name"]', '[class*="brand-name"]']);
    if (!company) {
      const lastMetadata = lines.reduce((acc, line, index) => isMetadataLine(line) ? index : acc, -1);
      const afterMetadata = lastMetadata >= 0 ? lines.slice(lastMetadata + 1).find(l => !isMetadataLine(l)) : '';
      const candidates = lines.filter(l => !isMetadataLine(l));
      company = afterMetadata || candidates[0] || '';
    }
    const salary = /[\\uE000-\\uF8FF]/.test(salaryRaw) ? '面议' : (salaryRaw || '面议');
    jobs.push({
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
  const fullText = document.body?.innerText || '';
  const riskTexts = ${JSON.stringify(RISK_TEXTS)};
  const loginTexts = ${JSON.stringify(LOGIN_FORM_TEXTS)};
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
