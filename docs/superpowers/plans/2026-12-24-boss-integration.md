# BOSS 合规能力融合 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 `eatmoreduck/boss-zhipin-scraper` 中可合规复用的城市/筛选/本地过滤、可见详情字段提取、本地岗位洞察与求职提示词能力融入 JobLens，同时维持现有 BOSS 合规边界与新鲜度/风控逻辑。

**Architecture:** 纯函数模块承载城市码、搜索 URL、公司过滤、详情字段归一化与洞察计算；CLI、Playwright/扩展、导入服务和页面只做薄接入。所有 BOSS 访问仍限定为用户已打开的真实 Chrome 可见页面；洞察只读当前用户本地已导入岗位；不引入隐藏 API、CDP、字体解密或自动详情访问。

**Tech Stack:** TypeScript, Next.js App Router, Prisma/SQLite, Vitest, Playwright, Chrome MV3 extension, `vagent-bridge`/vbcli。

**Spec:** 本计划 + `docs/compliance.md` + 用户确认的方案 C 范围：A（城市映射、搜索筛选、本地公司过滤、本轮摘要、站内洞察与提示词）+ 详情页可见字段增强。

## Global Constraints

- 服务端永不访问 BOSS；不得在服务端存储 BOSS Cookie/Token。
- 本地脚本只读取用户已打开的真实 Chrome 当前可见页面；不直连 CDP、不监听/注入 joblist/详情隐藏 API、不解密字体、不模拟鼠标/反检测、不复制登录态。
- 不自动打开详情页；批量 ≤30、每日配额 30、串行、抖动节流 ≥1s、断点续抓、30 分钟风控冷却保持不变。
- 遇到验证码/安全验证/code=37/风控提示必须立即停止并保留统一结构化输出；不绕过。
- 新增详情字段只从当前可见 DOM 提取；未知/空字段不得覆盖已有已知值。
- 第三方 MIT 署名与许可证必须保留在 `THIRD_PARTY_NOTICES.md`。
- 每个行为变更先写失败测试，再最小实现，最后运行完整验证。

## Review Focus

- 筛选参数含中文标签/编码/非法值/空值时的 URL 编码与报错，避免把非法筛选静默发往搜索页。
- 公司过滤为空、全角分隔符、大小写差异、部分匹配时的计数，且过滤不应写入 processed 状态或消耗每日配额产生误判。
- 重复导入时 `skills`/`benefits`/`recruiterName`/`recruiterTitle` 为空/缺失不得清空既有数据；超长/重复/噪声标签应被归一化。
- 详情 DOM 有多个 `.job-sec` 或包含“竞争力分析/安全提示”时，JD 只取职位描述主体，不把招募者页脚/安全提示拼入正文。
- 本地岗位为空、全为“面议”、薪资只有单边或描述为空时，洞察统计与提示词仍稳定且不虚构经历；API 仅返回当前登录用户的未过期岗位。

---

### Task 1: 城市码与查询/过滤纯函数模块

**Files:**
- Create: `scripts/lib/boss-crawl/cities.ts`
- Create: `scripts/lib/boss-crawl/query.ts`
- Test: `tests/unit/boss-crawl-query.test.ts`
- Reference data (already downloaded outside repo): `/tmp/opencode/boss-city-codes.json`, `/tmp/opencode/boss-LICENSE`

**Interfaces:**
- Consumes: 现有 `scripts/lib/boss-crawl/envelope.ts` 风格（如需错误码）；上游 MIT 城市码表与筛选代码值。
- Produces:
  - `BOSS_CITY_CODES: Readonly<Record<string, string>>`（完整 374 项中文城市名到代码）
  - `resolveBossCityCode(input: string): string`（trim 后支持中文名、9 位数字代码直通，未匹配返回 `""`）
  - `type BossFilterKey = "scale" | "stage" | "salary" | "experience" | "degree" | "industry"`
  - `BOSS_FILTER_OPTIONS: Record<BossFilterKey, ReadonlyArray<{ label: string; code: string }>>`（标签与代码严格采用上游映射；`"不限" -> "0"` 覆盖 salary/experience/degree）
  - `resolveBossFilter(key: BossFilterKey, raw: string): string`（支持标签或数字代码；空串返回 `""`；非法值抛错 `Error("INVALID_FILTER:<key>:<raw>")`）
  - `buildBossSearchUrl(input: { keyword: string; cityCode: string; page: number; filters?: Partial<Record<BossFilterKey, string>> }): string`（固定 `https://www.zhipin.com/web/geek/jobs`，query 含 `query`、`city`、`page`，仅追加非空筛选；使用 `URLSearchParams` 编码）
  - `parseCompanyFilter(raw?: string | null): string[]`（按 `[,，、]+` 分割、trim、去重、忽略空项、保留大小写）
  - `matchesCompanyFilter(company: string, filters: readonly string[]): boolean`（无过滤返回 true；大小写不敏感的公司名子串匹配）
  - `type BossRunSummary = { new: number; existing: number; failed: number; skipped_existing: number; filtered_out: number }`
  - `summarizeBossRun(counts: { imported: number; duplicate: number; failed: number }, skippedExisting: number, filteredOut: number): BossRunSummary`

- [ ] **Step 1: 写失败测试** `tests/unit/boss-crawl-query.test.ts`

覆盖：
- `resolveBossCityCode("北京") === "101010100"`、`resolveBossCityCode(" 101010100 ") === "101010100"`、未知城市返回 `""`。
- `resolveBossFilter("scale", "1000-9999人") === "305"`、`resolveBossFilter("scale", "305") === "305"`、`resolveBossFilter("salary", "不限") === "0"`；非法值抛错并包含 `INVALID_FILTER`。
- `buildBossSearchUrl({ keyword: "Java 风控", cityCode: "101020100", page: 1, filters: { salary: "406", scale: "305", stage: "" } })` 的 pathname 为 `/web/geek/jobs`，query 含 `query=Java+%E9%A3%8E%E6%8E%A7`（或等价合法编码）、`city=101020100`、`page=1`、`salary=406`、`scale=305`，不含 `stage`。
- 公司过滤：`"字节, 阿里，字节、腾讯"` 解析为 `["字节","阿里","腾讯"]`；空/大小写/全角分隔符/子串匹配断言。
- `summarizeBossRun({ imported: 2, duplicate: 1, failed: 0 }, 3, 4)` 返回 `{ new: 2, existing: 1, failed: 0, skipped_existing: 3, filtered_out: 4 }`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/boss-crawl-query.test.ts`

Expected: FAIL，提示模块不存在或导出缺失。

- [ ] **Step 3: 实现城市表与纯函数**

将 `/tmp/opencode/boss-city-codes.json` 内容整理为 `BOSS_CITY_CODES`（保留完整条目，确认“全国”等常用键）。在 `query.ts` 中实现上述签名；筛选选项严格复制 Task 1 前的上游代码表。保持纯函数、无网络/无浏览器依赖。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/boss-crawl-query.test.ts`

Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add scripts/lib/boss-crawl/cities.ts scripts/lib/boss-crawl/query.ts tests/unit/boss-crawl-query.test.ts
git commit -m "add compliant BOSS city, filter and company matching helpers"
```

### Task 2: vbcli CLI 接入筛选、公司过滤与本轮摘要

**Files:**
- Modify: `scripts/boss-vbcli-crawl.ts`
- Test: `tests/unit/boss-crawl-runtime.test.ts`（或新增 CLI 纯逻辑测试文件 `tests/unit/boss-vbcli-args.test.ts`，优先将可测纯逻辑留在 `query.ts`）

**Interfaces:**
- Consumes: Task 1 的 `resolveBossCityCode`、`resolveBossFilter`、`buildBossSearchUrl`、`parseCompanyFilter`、`matchesCompanyFilter`、`summarizeBossRun`；现有 `resolveCrawlState`/`importBatch`/envelope 逻辑。
- Produces: CLI 参数新增 `company?: string`、`filters: { scale?: string; stage?: string; salary?: string; experience?: string; degree?: string; industry?: string }`；运行结果 `data` 增加 `summary: BossRunSummary`、`filters`、`company`（保留现有 `keyword/city/requested/collected/imported/duplicate/failed/results/warnings`）。

- [ ] **Step 1: 写失败测试**

在 `tests/unit/boss-crawl-query.test.ts` 增加 CLI 参数解析/摘要相关可导出纯函数测试，或在新增测试中验证：
- 新增筛选/公司参数能被解析（若 `parseArgs` 未导出，先在 CLI 中导出 `parseBossCliArgs(argv: string[]): ...` 并测试）。
- 使用 `buildBossSearchUrl` 后 URL 不含未提供筛选。
- 传入非法筛选值时返回失败 envelope/抛出含 `INVALID_FILTER` 的错误，且不打开页面、不消耗导入。

Run: `npx vitest run tests/unit/boss-crawl-query.test.ts`

Expected: 新增断言失败。

- [ ] **Step 2: 运行测试确认失败**

Expected: FAIL，原因是新参数/解析函数未实现。

- [ ] **Step 3: 实现 CLI 接入**

- `parseArgs` 增加 `--company`、`--scale`、`--stage`、`--salary`、`--experience`、`--degree`、`--industry`；`--help` 文本补充说明。
- 城市解析改用完整 `resolveBossCityCode`，保留现有城市参数兼容；非法筛选在打开浏览器前报错并退出。
- 搜索 URL 改用 `buildBossSearchUrl`，保留 `/web/geek/jobs` 路径；筛选只通过页面 URL query 传递，不发任何 API 请求。
- 每轮卡片处理顺序：先 `matchesCompanyFilter(job.company, companyFilters)`；不匹配计 `filteredOut` 并跳过（不写入 processed）；再按现有 processed/collected 去重并计 `skippedExisting`。注意现有来自 bridge 的卡片字段名/详情字段以实际读取为准。
- 收集项透传新详情字段（若 `session.readDetail`/`JobDetail` 当下尚没有，先保留可选字段，Task 4 接入后自动带上）。
- 最终输出 `data.summary = summarizeBossRun(...)`、`data.filters`、`data.company`；所有停止/空结果出口保持统一 envelope 与 remaining_quota。
- 状态路径仍按 `keyword|city` 计算，避免通过筛选参数绕过每日配额；如需记录 filters 仅作为展示字段，不改变配额归属。

- [ ] **Step 4: 运行测试确认通过并执行类型检查**

Run: `npx vitest run tests/unit/boss-crawl-query.test.ts tests/unit/boss-crawl-runtime.test.ts`

Expected: PASS。

Run: `npx tsc --noEmit`

Expected: 无类型错误。

- [ ] **Step 5: 提交**

```bash
git add scripts/boss-vbcli-crawl.ts tests/unit/boss-crawl-query.test.ts tests/unit/boss-crawl-runtime.test.ts
git commit -m "wire BOSS filters, local company filtering and run summary into vbcli crawl"
```

### Task 3: 详情可见字段、数据模型与导入贯通

**Files:**
- Create: `src/lib/job-fields.ts`
- Modify: `prisma/schema.prisma`
- Modify: `src/lib/validation.ts`
- Modify: `src/lib/connectors/types.ts`
- Modify: `src/lib/connectors/boss.ts`
- Modify: `src/lib/imports/boss.ts`
- Modify: `src/types/job.ts`
- Modify: `src/lib/jobs.ts`
- Modify: `src/app/(app)/jobs/[id]/page.tsx`
- Test: `tests/unit/job-fields.test.ts`
- Test: `tests/unit/boss-import-service.test.ts`

**Interfaces:**
- Consumes: 现有 `browserImportSchema`、`RawJob`、`bossConnector`、`importBossJobs`、`serializeJob`。
- Produces:
  - `normalizeStringList(values: unknown, options?: { maxItems?: number; maxLength?: number }): string[]`（默认 30/40；仅接受字符串数组，trim、过滤空值、去除噪声/去重、截断单条长度与总条数）
  - `serializeStoredList(values: readonly string[] | undefined): string | null`（空数组 -> null；否则 JSON 字符串）
  - `parseStoredList(value: string | null | undefined): string[]`（非法 JSON/非数组返回 `[]`）
  - `normalizeOptionalText(value: unknown, maxLength?: number): string | null`（默认 max 50，trim 后空 -> null，截断）
  - `JobView` 增加 `skills: string[]`、`benefits: string[]`、`recruiterName: string | null`、`recruiterTitle: string | null`
  - `BossJobInput`/`RawJob`/`BossBatchItem` 增加可选字段：`skills?: string[]`、`benefits?: string[]`、`recruiterName?: string | null`、`recruiterTitle?: string | null`
  - `importBossJobs` 更新已有岗位时：新字段 incoming 非空（数组长度 >0 / 文本非 null）才写入；空/缺失保留旧值。创建时写归一化值或 null。

- [ ] **Step 1: 写失败测试**

`tests/unit/job-fields.test.ts`：
- `normalizeStringList([" React ", "React", "", 123, "a".repeat(80)], { maxItems: 2, maxLength: 10 })` 结果去重、去空、截断、最多 2 项。
- `serializeStoredList([]) === null`；`parseStoredList(serializeStoredList(["React"]))` 等值；非法 JSON 返回 `[]`。
- `normalizeOptionalText("  王  ", 3) === "王"`、超长截断、空白返回 null。

`tests/unit/boss-import-service.test.ts` 新增：
- 首次导入含技能/福利/招聘者字段时持久化并在返回/查询视图可读（按现有测试的方式模拟 db 或用现有 service 测试风格）。
- 已存在岗位先有技能/福利/招聘者，重复导入只带未知/空字段时原值保留；带新非空值时更新。
- Zod 校验接受新字段并拒绝超限（>30 项、单项 >40、招聘者 >50）。

Run: `npx vitest run tests/unit/job-fields.test.ts tests/unit/boss-import-service.test.ts`

Expected: FAIL（模块/字段/schema 校验缺失）。

- [ ] **Step 2: 实现字段工具与 schema/模型**

- 在 `src/lib/job-fields.ts` 实现纯函数。
- `prisma/schema.prisma` Job 增加 `skills String?`、`benefits String?`、`recruiterName String?`、`recruiterTitle String?`。
- `src/lib/validation.ts` 扩展 `bossImportSchema`：`skills`/`benefits` 为可选字符串数组（max 30，每项 max 40），`recruiterName`/`recruiterTitle` 可空且 max 50。保持 batch max 30 与 confirmed 约束。
- 在 connector 类型、`bossConnector`、`BossBatchItem` 透传字段。
- 在 `importBossJobs` 中归一化并写入 `baseJobData`；更新路径遵循“非空才覆盖”，创建路径空值存 null。
- `serializeJob` 读 `parseStoredList` 后输出数组；未迁移数据缺失时返回 `[]`/null。
- 详情页在有数据时展示技能 Badge、福利 Badge、招聘者姓名/职位，不改变现有新鲜度/描述布局。

- [ ] **Step 3: 运行测试确认通过**

Run: `npx vitest run tests/unit/job-fields.test.ts tests/unit/boss-import-service.test.ts`

Expected: PASS。

Run: `npx tsc --noEmit`

Expected: 通过（若 Prisma Client 类型未更新，先执行 `npm run db:push` 后再检查）。

- [ ] **Step 4: 提交**

```bash
git add prisma/schema.prisma src/lib/job-fields.ts src/lib/validation.ts src/lib/connectors/types.ts src/lib/connectors/boss.ts src/lib/imports/boss.ts src/types/job.ts src/lib/jobs.ts "src/app/(app)/jobs/[id]/page.tsx" tests/unit/job-fields.test.ts tests/unit/boss-import-service.test.ts
git commit -m "persist visible BOSS detail fields through imports and job views"
```

### Task 4: 当前可见详情页字段提取与各入口透传

**Files:**
- Modify: `scripts/lib/boss-crawl/selectors.ts`
- Modify: `scripts/lib/boss-crawl/api.ts`
- Modify: `scripts/boss-import.ts`
- Modify: `scripts/boss-crawl.ts`
- Modify: `extension/content.ts`
- Create: `extension/visible-detail.ts`
- Test: `tests/unit/boss-crawl.test.ts`
- Test: `tests/unit/extension-detail.test.ts`

**Interfaces:**
- Consumes: Task 3 字段名；现有 `extractJobDetail`、`readScopedFreshness`、`BossBatchItem`、`VisibleJob`。
- Produces:
  - `JobDetail` 增加 `skills: string[]`、`benefits: string[]`、`recruiterName: string`、`recruiterTitle: string`（无值为 `""`）。
  - Playwright `selectors.ts` 中 `extractJobDetail(page)` 只读当前页面 DOM；详情标签从可见 `.job-tags .tag-all span` / `.job-keyword-list span` 等读取，按福利词表分类为 `benefits` 或 `skills`，过滤噪声词；JD 优先取含“职位描述”的 `.job-detail-section`/`.job-sec` 最长可见 section，截断于“竞争力分析”“BOSS安全提示”等页脚 marker，fallback 现有描述选择器；招聘者从可见 `.job-boss-info`/boss name/title 选择器读取。
  - `extension/visible-detail.ts` 导出纯 DOM 函数（如 `extractVisibleDetail(doc: Document): Pick<VisibleJob, ...>`），由 `extension/content.ts` 的 `readDetail` 调用；不新增扩展权限。
  - `boss-import.ts`、`boss-crawl.ts`、扩展提交均透传这四个字段到导入 API；卡片路径可缺省这些字段。

- [ ] **Step 1: 写失败测试**

`tests/unit/boss-crawl.test.ts` 扩展现有 fake page/document：
- 详情 DOM 含技能标签（如 React、TypeScript）与福利（五险一金、带薪年假）时正确分类并去除噪声。
- `.job-sec` 文本含“职位描述”和后续“竞争力分析/安全提示”时，描述不包含后两者；多个 section 时选含职位描述的主体。
- 招聘者姓名/职位取可见节点，缺失为空字符串；超长/重复标签归一化。

`tests/unit/extension-detail.test.ts`：
- 使用 fake `Document` 验证与 Playwright 相同的分类/截断/招聘者行为（或共享逻辑后的等价断言）。
- 断言返回字段名与 `VisibleJob` 对齐。

Run: `npx vitest run tests/unit/boss-crawl.test.ts tests/unit/extension-detail.test.ts`

Expected: FAIL（新字段/函数缺失）。

- [ ] **Step 2: 实现详情提取与透传**

- 在 `selectors.ts` 的 evaluate 逻辑和 `JobDetail` 返回中加入四字段；所有列表归一化使用 Task 3 可共用逻辑或轻量等价去重/截断（scripts 不能直接依赖 Next 专属模块时，可将纯工具移到双方可导入的 lib 路径，避免重复不一致）。
- 更新 `scripts/boss-import.ts` 复用 `extractJobDetail` 或补齐同逻辑，并将新字段写入 POST body。
- 更新 `scripts/boss-crawl.ts` 将 `detail.skills/benefits/recruiterName/recruiterTitle` 放入采集项。
- 新增 `extension/visible-detail.ts`，修改 `extension/content.ts` 的 `VisibleJob`/`normalize`/`readDetail`，保证扩展构建通过；不改 `manifest` 权限。
- 更新 `scripts/lib/boss-crawl/api.ts` 类型字段。

- [ ] **Step 3: 运行测试确认通过**

Run: `npx vitest run tests/unit/boss-crawl.test.ts tests/unit/extension-detail.test.ts tests/unit/boss-crawl-runtime.test.ts`

Expected: PASS。

Run: `npx tsc --noEmit && npm run ext:build`

Expected: 均通过。

- [ ] **Step 4: 提交**

```bash
git add scripts/lib/boss-crawl/selectors.ts scripts/lib/boss-crawl/api.ts scripts/boss-import.ts scripts/boss-crawl.ts extension/content.ts extension/visible-detail.ts tests/unit/boss-crawl.test.ts tests/unit/extension-detail.test.ts
git commit -m "extract visible BOSS detail skills, benefits and recruiter fields"
```

### Task 5: 本地岗位洞察与求职材料提示词

**Files:**
- Modify: `src/lib/options.ts`（导出 `presetSkills`、`presetKeywords`、`presetCities`）
- Create: `src/lib/insights.ts`
- Create: `src/app/api/insights/route.ts`
- Create: `src/app/(app)/insights/page.tsx`
- Create: `src/components/insights/insights-view.tsx`（如页面需要客户端复制按钮）
- Modify: `src/components/layout/top-nav.tsx`
- Test: `tests/unit/insights.test.ts`

**Interfaces:**
- Consumes: `presetSkills`/`presetKeywords`、Task 3 `job.skills`、现有 auth/db 查询模式与 `Job` 薪资/经验/学历字段。
- Produces:
  - `type InsightJob = { title: string; company: string; city: string; experience?: string | null; degree?: string | null; description?: string | null; skills?: string[] | null; salaryMin?: number | null; salaryMax?: number | null; salary?: string | null }`
  - `type DistributionItem = { label: string; count: number }`
  - `type JobInsights = { totalJobs: number; salaryLabeled: number; salaryUnlabeled: number; salaryDistribution: DistributionItem[]; salaryMedian: number | null; salaryAverage: number | null; experience: DistributionItem[]; degree: DistributionItem[]; city: DistributionItem[]; company: DistributionItem[]; skills: DistributionItem[]; jdTerms: DistributionItem[] }`
  - `computeJobInsights(jobs: readonly InsightJob[]): JobInsights`
  - `buildInsightPrompt(insights: JobInsights): string`
  - API `GET /api/insights`：校验登录；只查询当前用户 `expiresAt` 未过期岗位；返回 `{ insights }`；无数据库外请求。
  - 页面 `/insights`：显示总数、薪资分布/中位数、经验/学历/城市/公司/技能/JD 高频词与可复制提示词；空库给出空状态。导航新增“岗位洞察”。

- [ ] **Step 1: 写失败测试** `tests/unit/insights.test.ts`

覆盖：
- 空岗位返回 `totalJobs:0`、各分布为空、薪资统计 null、提示词仍为可复制字符串且包含“不虚构/仅基于”。
- 混合岗位（有薪资区间、单边、面议/空、重复公司、已有 skills + 描述中的技能词）统计总数、已标注/未标注数、薪资分区、经验/学历/城市/公司/技能/JD 词频排序正确。
- 薪资中位数/均值对 3K 以下、3-5K、5-10K、10-20K、20-50K、50K 以上边界正确（按 job 的 `salaryMin`/`salaryMax` 或统一中点口径在实现中固定并测试）。若单边缺失则按可用值统计并标注规则固定。
- `buildInsightPrompt` 包含总岗位数、主要技能/经验/学历/薪资分布摘要，明确要求“基于以上统计，不虚构经历”，并输出技能补齐、项目/工作经历改写、面试准备、投递策略四部分。

Run: `npx vitest run tests/unit/insights.test.ts`

Expected: FAIL。

- [ ] **Step 2: 实现洞察纯函数与提示词**

导出 options 常量；实现 `computeJobInsights`（薪资区间映射与中位数/均值口径固定，列表按 count 降序、同频按标签排序，限制展示 top N）；实现 `buildInsightPrompt`（纯中文、无外部调用、不假装读取 BOSS）。技能优先合并 `job.skills` 与 `presetSkills` 在 title/description 的匹配，去重；JD 高频词使用 `presetKeywords` + `presetSkills` 匹配而非任意中文分词，避免噪声；空描述安全跳过。

- [ ] **Step 3: 实现 API、页面与导航**

- API route 复用项目现有 `auth()`/用户查询模式，查询字段包含 `title/company/city/experience/degree/description/salary/salaryMin/salaryMax/skills/expiresAt`，过滤 `userId` 与未过期，映射 `parseStoredList(job.skills)` 后调用 `computeJobInsights`。
- 页面使用服务器查询（或 fetch API 的现有客户端模式）展示；复制按钮使用 `navigator.clipboard` 并在不可用时降级可选中 textarea，不引入新依赖。
- `top-nav.tsx` 加 `/insights` 导航项，保持现有样式。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/unit/insights.test.ts`

Expected: PASS。

Run: `npx tsc --noEmit && npm run build`

Expected: 通过（若构建前 Prisma Client 未更新，先运行 `npm run db:push`）。

- [ ] **Step 5: 提交**

```bash
git add src/lib/options.ts src/lib/insights.ts src/app/api/insights/route.ts "src/app/(app)/insights/page.tsx" src/components/insights/insights-view.tsx src/components/layout/top-nav.tsx tests/unit/insights.test.ts
git commit -m "add local job insights and grounded resume prompt"
```

### Task 6: 合规文档、使用文档与第三方声明

**Files:**
- Create: `THIRD_PARTY_NOTICES.md`
- Modify: `docs/compliance.md`
- Modify: `docs/boss-zhipin.md`

**Interfaces:**
- Consumes: Task 1-5 的最终参数/字段/页面行为与上游 `/tmp/opencode/boss-LICENSE`。
- Produces: 用户可读的使用说明与合规边界；MIT 完整许可证与版权声明。

- [ ] **Step 1: 写文档与声明**

- `THIRD_PARTY_NOTICES.md`：标题、项目 `eatmoreduck/boss-zhipin-scraper`、仓库链接、完整 MIT 许可证文本、`Copyright (c) 2026 eatmoreduck`；列出实际借鉴点（城市码表、筛选/公司过滤、可见详情分区与标签分类思路、本地摘要/提示词思路），明确未引入 CDP 直连、Network joblist 捕获、字体绕过、反检测/登录态复制。
- `docs/compliance.md`：补充详情仅读取当前已打开可见页面、技能/福利/招聘者仅来自可见 DOM；洞察仅基于当前用户本地已导入未过期岗位，不访问 BOSS、不上传外部；继续禁止列表/详情隐藏 API、CDP、字体解密、批量/自动详情；第三方归属声明。
- `docs/boss-zhipin.md`：新增 CLI 参数示例（`--company` 本地过滤、`--scale`/`--stage`/`--salary`/`--experience`/`--degree`/`--industry` 标签或代码）、完整城市解析说明、`summary` 字段含义、详情新字段、洞察页面路径与提示词用途/不虚构边界；明确 `/web/geek/jobs` 仅页面 URL query。

- [ ] **Step 2: 文档检查**

Run: `git diff --check`

Expected: 无空白错误；确认 MIT 许可证文本完整。

- [ ] **Step 3: 提交**

```bash
git add THIRD_PARTY_NOTICES.md docs/compliance.md docs/boss-zhipin.md
git commit -m "document BOSS integration boundaries and third-party notices"
```

### Task 7: 全量验证与收尾

**Files:**
- Test/verify only (如需修复则回到对应任务补测试并提交)。

- [ ] **Step 1: 更新本地数据库并运行完整测试**

Run: `npm run db:push`

Expected: 成功同步新增 Job 字段；确认不破坏现有数据。

Run: `npm test`

Expected: 所有测试文件通过、无未处理 warning。

- [ ] **Step 2: 类型检查、应用构建、扩展构建**

Run: `npx tsc --noEmit`

Expected: 通过。

Run: `npm run build`

Expected: 通过。

Run: `npm run ext:build`

Expected: 通过。

- [ ] **Step 3: 检查工作区与合规自审**

Run: `git status --short && git diff --stat`

确认无临时文件、无 BOSS 凭据/Cookie、无隐藏 API/CDP/字体绕过代码；确认扩展 manifest 未新增权限；确认新增导入字段在 API/详情页可读且空值不覆盖旧值。

- [ ] **Step 4: 完成后汇报**

汇报改动、验证命令结果、合规边界与任何未能验证的内容（如真实 Chrome 页面 DOM 选择器需用户在已登录页面实测时明确说明）。