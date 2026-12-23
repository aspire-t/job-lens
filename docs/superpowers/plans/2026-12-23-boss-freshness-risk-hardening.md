# BOSS 岗位新鲜度与合规反爬增强实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 BOSS 页面可见的发布状态、HR 活跃信息融入职览岗位库与界面，并增强本机采集脚本的风险识别、节流和冷却停止机制。

**Architecture:** 纯函数新鲜度解析放在 `src/lib/freshness.ts`，经导入 schema/connector/service 落库到 `Job` 新字段，API 与 UI 读取展示。采集脚本只读当前可见页文本并复用解析器；风险分类、节流抖动、冷却状态与统一信封放在 `scripts/lib/boss-crawl/`，供 Playwright 与 vagent-bridge 两条路径共用。不新增隐藏详情接口请求。

**Tech Stack:** Next.js 14、React 18、TypeScript、Prisma/SQLite、Vitest、Playwright、tsx。

**Spec:** `docs/superpowers/specs/2026-12-23-boss-freshness-risk-hardening-design.md`

## Global Constraints

- 单批最多 30 条；默认每日配额 30；串行执行；节流最低不少于 1000ms。
- 遇到验证码、安全验证、`code=37`、异常跳转、访问频繁提示立即停止，不自动重试、不绕过。
- 不调用隐藏详情接口补全；不保存 BOSS Cookie/Token 到服务端；`postedAt` 无真实日期时必须为 `null`，不得由“最新”推导。
- 不记录 Cookie、Token、邀请码、完整 JD 到日志。
- 新字段对旧数据默认 `publishStatus = 'unknown'`，其余可空；重复导入时未知/空值不覆盖已有已知值。

## Review Focus

- `postedAt`：页面只显示“最新”时必须保持 `null`，UI 只显示“一周内发布”而不是日期。
- 重复采集：已存 `new` 的岗位再次以 `unknown` 导入时不得回退为 `unknown`。
- 风控信号：URL 含 `_security_check`、HTTP 429、接口 `code=37` 任一出现都必须停止，不能被当成空结果或普通失败。
- 无结果与页面改版：有“没有找到相关职位”归为 `empty`；完全无卡片且非登录/风控/空结果归为 `changed`，不能误报为风控。
- 冷却期：风险停止后状态文件写入冷却截止时间，冷却期内再次续跑必须拒绝。

---

### Task 1: 新鲜度解析与排序纯函数

**Files:**
- Create: `src/lib/freshness.ts`
- Test: `tests/unit/freshness.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `type PublishStatus = 'new' | 'recruiting' | 'unknown'`
  - `type FreshnessFields = { publishStatus: PublishStatus; postedAt: string | null; hrActiveLabel: string | null }`
  - `parsePublishStatus(text: string): PublishStatus`
  - `parseHrActiveLabel(text: string): string | null`
  - `parseFreshness(text: string): FreshnessFields`
  - `normalizePublishStatus(value: unknown): PublishStatus`
  - `normalizeHrActiveLabel(value: unknown): string | null`
  - `normalizeDateString(value: unknown): string | null`
  - `publishStatusLabel(status: PublishStatus | string | null | undefined): string`
  - `sortJobsByFreshness<T extends { publishStatus?: string | null; createdAt: string }>(jobs: T[]): T[]`

- [ ] **Step 1: Write failing tests**

Create `tests/unit/freshness.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  normalizeDateString,
  normalizeHrActiveLabel,
  normalizePublishStatus,
  parseFreshness,
  parseHrActiveLabel,
  parsePublishStatus,
  publishStatusLabel,
  sortJobsByFreshness
} from '@/lib/freshness'

describe('freshness', () => {
  it('把可见发布标签解析为发布状态且不伪造日期', () => {
    expect(parsePublishStatus('前端工程师\n最新\n25-40K')).toBe('new')
    expect(parsePublishStatus('招聘中')).toBe('recruiting')
    expect(parsePublishStatus('岗位描述：跟踪最新技术')).toBe('unknown')
    expect(parseFreshness('最新')).toEqual({ publishStatus: 'new', postedAt: null, hrActiveLabel: null })
  })

  it('解析 HR 活跃文案并限制长度', () => {
    expect(parseHrActiveLabel('3日内活跃')).toBe('3日内活跃')
    expect(parseHrActiveLabel('刚刚活跃')).toBe('刚刚活跃')
    expect(parseHrActiveLabel('无活跃信息')).toBeNull()
    expect(normalizeHrActiveLabel('x'.repeat(80))?.length).toBe(50)
  })

  it('规范化导入字段', () => {
    expect(normalizePublishStatus('new')).toBe('new')
    expect(normalizePublishStatus('bad')).toBe('unknown')
    expect(normalizeDateString('2026-12-20T00:00:00.000Z')).toBe('2026-12-20T00:00:00.000Z')
    expect(normalizeDateString('not-a-date')).toBeNull()
    expect(publishStatusLabel('new')).toBe('一周内发布')
    expect(publishStatusLabel('recruiting')).toBe('招聘中')
    expect(publishStatusLabel('unknown')).toBe('发布时间未知')
  })

  it('按新鲜度排序并保留同组首次发现时间倒序', () => {
    const jobs = [
      { id: 'a', publishStatus: 'unknown', createdAt: '2026-12-23T10:00:00.000Z' },
      { id: 'b', publishStatus: 'recruiting', createdAt: '2026-12-23T09:00:00.000Z' },
      { id: 'c', publishStatus: 'new', createdAt: '2026-12-20T09:00:00.000Z' },
      { id: 'd', publishStatus: 'new', createdAt: '2026-12-22T09:00:00.000Z' }
    ]
    expect(sortJobsByFreshness(jobs).map((job) => job.id)).toEqual(['d', 'c', 'b', 'a'])
  })
})
```

- [ ] **Step 2: Run test and verify failure**

Run: `npx vitest run tests/unit/freshness.test.ts`
Expected: FAIL because `@/lib/freshness` does not exist.

- [ ] **Step 3: Implement `src/lib/freshness.ts`**

Rules:
- Split text by newline or `；`; trim lines.
- `new`: a line exactly matches `/^(最新|一周内发布|刚刚发布|最新发布)$/`.
- `recruiting`: a line exactly matches `/^(招聘中|超过一周)$/` and not `new`.
- Otherwise `unknown`. Do not match “最新技术” inside prose.
- `hrActiveLabel`: match `/(刚刚|今日|昨日|本周|本月|\d+日内|半年前)活跃|在线/` in text; trim, max 50.
- `parseFreshness` returns `postedAt: null` in this task (no hidden date inference).
- `normalizeDateString`: accept valid ISO/date input parseable by `Date`, return `new Date(value).toISOString()`, else `null`.
- `sortJobsByFreshness` rank `new=2, recruiting=1, unknown/other=0`, then `createdAt` desc.

- [ ] **Step 4: Run test and verify pass**

Run: `npx vitest run tests/unit/freshness.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/freshness.ts tests/unit/freshness.test.ts
git commit -m "add job freshness parsing and sorting helpers"
```

---

### Task 2: 数据模型与导入落库

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `src/types/job.ts`
- Modify: `src/lib/jobs.ts`
- Modify: `src/lib/connectors/types.ts`
- Modify: `src/lib/connectors/boss.ts`
- Modify: `src/lib/imports/boss.ts`
- Modify: `src/lib/validation.ts`
- Modify: `tests/unit/connectors.test.ts`
- Modify: `tests/unit/boss-import-service.test.ts`

**Interfaces:**
- Consumes: Task 1 `PublishStatus`, `normalizePublishStatus`, `normalizeHrActiveLabel`, `normalizeDateString`.
- Produces: `Job` 新列；`BossJobInput` 新可选字段；`JobView` 新字段；`RawJob` 新可选字段。

- [ ] **Step 1: Add failing import/connector tests**

In `tests/unit/connectors.test.ts`, add assertion in BOSS collection test that input with:
```ts
publishStatus: 'new', hrActiveLabel: '刚刚活跃', postedAt: null
```
is passed through as `publishStatus: 'new'`, `hrActiveLabel: '刚刚活跃'`.

In `tests/unit/boss-import-service.test.ts`:
- Update `findUnique` mock default to `null`.
- Add test `保存新鲜度字段并默认未知`:
```ts
await importBossJobs('user-1', [{ ...items[0], publishStatus: 'new', hrActiveLabel: '3日内活跃' }])
const create = mocks.jobUpsert.mock.calls[0][0].create
expect(create.publishStatus).toBe('new')
expect(create.postedAt).toBeNull()
expect(create.hrActiveLabel).toBe('3日内活跃')
```
- Add test `重复导入时未知状态不覆盖已知状态`: `findUnique` resolves existing `{ id: 'existing', publishStatus: 'new', postedAt: new Date('2026-12-20T00:00:00.000Z'), hrActiveAt: null, hrActiveLabel: '刚刚活跃' }`; incoming `items[0]` has no freshness; assert `jobUpsert.mock.calls[0][0].update.publishStatus === 'new'` and `hrActiveLabel === '刚刚活跃'` and `postedAt` equals existing Date.

Run: `npx vitest run tests/unit/connectors.test.ts tests/unit/boss-import-service.test.ts`
Expected: FAIL on missing freshness fields.

- [ ] **Step 2: Update Prisma schema and generate client**

Add to `model Job`:
```prisma
  publishStatus String    @default("unknown")
  postedAt      DateTime?
  hrActiveAt    DateTime?
  hrActiveLabel String?
```

Run: `npm run db:generate`
Expected: Prisma Client generated successfully.

- [ ] **Step 3: Update types, connector, validation, service**

- `src/types/job.ts`: import/define `PublishStatus`; add to `JobView`:
```ts
  publishStatus: PublishStatus
  postedAt: string | null
  hrActiveAt: string | null
  hrActiveLabel: string | null
```
- `src/lib/jobs.ts`: `serializeJob` maps `publishStatus` via `normalizePublishStatus(job.publishStatus)`, `postedAt?.toISOString() ?? null`, `hrActiveAt?.toISOString() ?? null`, `hrActiveLabel ?? null`.
- `src/lib/connectors/types.ts`: add optional `publishStatus?: string`, `postedAt?: string | null`, `hrActiveAt?: string | null`, `hrActiveLabel?: string | null` to `RawJob`.
- `src/lib/connectors/boss.ts`: include those fields from input into returned job object when present.
- `src/lib/validation.ts`: extend `bossImportSchema`:
```ts
  publishStatus: z.enum(['new', 'recruiting', 'unknown']).optional(),
  postedAt: z.string().datetime().nullable().optional(),
  hrActiveAt: z.string().datetime().nullable().optional(),
  hrActiveLabel: z.string().max(50).nullable().optional()
```
- `src/lib/imports/boss.ts`: extend `BossJobInput` with same optional fields. In `importBossJobs`:
  - `findUnique` select `id`, `publishStatus`, `postedAt`, `hrActiveAt`, `hrActiveLabel`.
  - Normalize incoming:
```ts
const incomingStatus = normalizePublishStatus(raw.publishStatus)
const incomingPostedAt = normalizeDateString(raw.postedAt)
const incomingHrActiveAt = normalizeDateString(raw.hrActiveAt)
const incomingHrActiveLabel = normalizeHrActiveLabel(raw.hrActiveLabel)
```
  - Because `RawJob` has string timestamps, convert to Date when writing:
    - update status: incoming known wins, otherwise keep `existing?.publishStatus ?? 'unknown'`.
    - postedAt: incoming date ?? existing.postedAt ?? null.
    - hrActiveAt: incoming date ?? existing.hrActiveAt ?? null.
    - hrActiveLabel: incoming label ?? existing.hrActiveLabel ?? null.
  - `create`: `publishStatus` normalized incoming (default `unknown`), nullable dates/label.
  - `update`: merged values above (convert ISO strings to `new Date(...)`).

- [ ] **Step 4: Run focused tests and typecheck**

Run: `npx vitest run tests/unit/connectors.test.ts tests/unit/boss-import-service.test.ts tests/unit/freshness.test.ts`
Expected: PASS.

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma src/types/job.ts src/lib/jobs.ts src/lib/connectors/types.ts src/lib/connectors/boss.ts src/lib/imports/boss.ts src/lib/validation.ts tests/unit/connectors.test.ts tests/unit/boss-import-service.test.ts
git commit -m "persist job freshness fields on import"
```

---

### Task 3: 采集脚本提取可见新鲜度

**Files:**
- Modify: `scripts/lib/boss-crawl/api.ts`
- Modify: `scripts/lib/boss-crawl/selectors.ts`
- Modify: `scripts/boss-crawl.ts`
- Modify: `scripts/boss-vbcli-crawl.ts`
- Modify: `scripts/boss-import.ts`
- Modify: `extension/content.ts`

**Interfaces:**
- Consumes: Task 1 `parseFreshness`, `FreshnessFields`; Task 2 `BossBatchItem` fields.
- Produces: 各采集入口上传可选 `publishStatus`、`postedAt`、`hrActiveLabel`、`hrActiveAt`。

- [ ] **Step 1: Extend API type and selectors**

`BossBatchItem` add:
```ts
  publishStatus?: 'new' | 'recruiting' | 'unknown'
  postedAt?: string | null
  hrActiveAt?: string | null
  hrActiveLabel?: string | null
```
`JobCard` and `JobDetail` add `publishStatus`, `postedAt`, `hrActiveLabel`. `extractJobCards` maps each card `{ ...card, ...parseFreshness(card.rawText) }` after `page.evaluate`. `extractJobDetail` adds `rawText` from body innerText (already description slice) and maps freshness similarly. Keep `isDetailUsable` unchanged.

- [ ] **Step 2: Wire Playwright crawler and single importer**

`scripts/boss-crawl.ts`: when pushing collected item, include detail freshness falling back to card:
```ts
publishStatus: detail.publishStatus !== 'unknown' ? detail.publishStatus : card.publishStatus,
postedAt: detail.postedAt ?? card.postedAt,
hrActiveLabel: detail.hrActiveLabel ?? card.hrActiveLabel
```
`scripts/boss-import.ts`: add helper to read body innerText and call `parseFreshness(await page.evaluate(() => document.body?.innerText ?? ''))`; include fields in POST body.

- [ ] **Step 3: Wire vbcli crawler**

In `EXTRACT_JS` job push add `rawText: lines.join('；').slice(0, 2000)` and `url: location.href`. In Node, define local raw type with optional `rawText`; when mapping `pageJobs`, compute `parseFreshness(job.rawText ?? job.description)` and construct `BossBatchItem` without `rawText`. Keep existing description/fields.

- [ ] **Step 4: Wire extension to accept visible freshness**

In `extension/content.ts`, add a minimal parser matching Task 1 rules on card/body text for publish status and HR active label; include optional fields on `VisibleJob`. Keep existing risk behavior.

- [ ] **Step 5: Verify scripts compile**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npx vitest run tests/unit/freshness.test.ts tests/unit/boss-import-service.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/boss-crawl/api.ts scripts/lib/boss-crawl/selectors.ts scripts/boss-crawl.ts scripts/boss-vbcli-crawl.ts scripts/boss-import.ts extension/content.ts
git commit -m "extract visible freshness metadata in BOSS collectors"
```

---

### Task 4: 岗位筛选、排序与界面展示

**Files:**
- Create: `src/components/jobs/freshness-badge.tsx`
- Modify: `src/app/api/jobs/route.ts`
- Modify: `src/hooks/useJobs.ts`
- Modify: `src/components/jobs/job-filters.tsx`
- Modify: `src/components/jobs/job-card.tsx`
- Modify: `src/components/jobs/job-table.tsx`
- Modify: `src/app/(app)/jobs/page.tsx`
- Modify: `src/app/(app)/jobs/[id]/page.tsx`
- Test: `tests/unit/freshness.test.ts` for sort helper already covers ordering.

**Interfaces:**
- Consumes: Task 1 labels/sort; Task 2 `JobView` fields.
- Produces: `GET /api/jobs` accepts `publishStatus` (`new|recruiting|unknown`) and `sort` (`recent|freshness`); `JobFilters` adds these fields.

- [ ] **Step 1: Update API query**

In `src/app/api/jobs/route.ts`:
- parse `publishStatus = params.get('publishStatus') ?? ''` and `sort = params.get('sort') ?? 'recent'`.
- validate publishStatus in `['new','recruiting','unknown']`; otherwise ignore.
- where add `...(publishStatus ? { publishStatus } : {})`.
- always fetch orderBy createdAt desc take 200; if `sort === 'freshness'`, sort response jobs with `sortJobsByFreshness` before serializing (needs view `createdAt` and `publishStatus`); easiest serialize first then sort views.

- [ ] **Step 2: Update hook and filters UI**

`JobFilters` add `publishStatus: string`, `sort: string`; initial `''` and `'recent'`. Since empty values skipped in query, `sort=recent` is sent; fine. Reset object in jobs page includes new fields.
`JobFiltersBar` add:
- select `#filter-publish-status` options: 全部发布状态 / 一周内发布(new) / 招聘中(recruiting) / 发布时间未知(unknown)
- select `#filter-sort` options: 最近发现(recent) / 发布新鲜度(freshness)

- [ ] **Step 3: Add badge and display**

Create `FreshnessBadge({ status }: { status: string | null | undefined })` using `publishStatusLabel`; tone new=green, recruiting=blue, unknown=neutral/gray consistent with UI Badge tones available. Check `src/components/ui/badge.tsx` tone options before implementing; if no neutral, use existing tone or plain span.

`JobCard`: render `FreshnessBadge`, HR active label if present, first-seen date (`new Date(job.createdAt).toLocaleDateString('zh-CN')`). Keep existing isFresh logic or keep.
`JobTable`: add “发布状态” column showing badge/label, and HR 活跃 in 岗位 or new column; keep min-width reasonable.
`JobDetailPage`: in meta section add:
- 发布状态：`publishStatusLabel(view.publishStatus)`（若 `postedAt` 存在额外显示日期）
- 首次发现：`new Date(view.createdAt).toLocaleString('zh-CN')`
- HR 活跃：`view.hrActiveLabel ?? (view.hrActiveAt ? new Date(view.hrActiveAt).toLocaleDateString('zh-CN') : '未知')`

- [ ] **Step 4: Verify build/typecheck/tests**

Run: `npm test`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: PASS.
Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/components/jobs/freshness-badge.tsx src/app/api/jobs/route.ts src/hooks/useJobs.ts src/components/jobs/job-filters.tsx src/components/jobs/job-card.tsx src/components/jobs/job-table.tsx 'src/app/(app)/jobs/page.tsx' 'src/app/(app)/jobs/[id]/page.tsx'
git commit -m "show and filter job freshness in job views"
```

---

### Task 5: 合规风险分类、节流抖动、冷却与统一信封

**Files:**
- Create: `scripts/lib/boss-crawl/risk.ts`
- Create: `scripts/lib/boss-crawl/pacing.ts`
- Create: `scripts/lib/boss-crawl/envelope.ts`
- Modify: `scripts/lib/boss-crawl/selectors.ts`
- Modify: `scripts/lib/boss-crawl/state.ts`
- Modify: `tests/unit/boss-crawl.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `classifyPageState(input: { url?: string; text: string; cardCount?: number; status?: number; code?: number | string }): PageSignal`
  - `type PageSignalKind = 'ok' | 'risk' | 'login' | 'empty' | 'changed'`
  - `type PageSignal = { kind: PageSignalKind; reason: string | null }`
  - `jitteredDelay(baseMs: number, random?: () => number): number`
  - `buildEnvelope(input: { ok: boolean; command: string; driver: string; data?: Record<string, unknown>; error?: { code: string; message: string; details?: Record<string, unknown> } | null; hints?: { next_actions: string[]; operator_actions: string[] }; extra?: Record<string, unknown> }): Record<string, unknown>`
  - `markRisk(state: CrawlState, code: string, message: string, now?: Date, cooldownMs?: number): void`
  - `cooldownRemainingMs(state: CrawlState, now?: Date): number`
  - `CrawlState` adds optional `cooldownUntil?: string | null`, `lastRisk?: { code: string; message: string; at: string } | null`

- [ ] **Step 1: Add failing tests**

In `tests/unit/boss-crawl.test.ts` add imports/tests:
- `classifyPageState`:
  - URL `https://www.zhipin.com/web/user/?ka=...`? use actual patterns: `https://www.zhipin.com/web/user/safety-check?_security_check=1` with text '' → `risk`.
  - `https://www.zhipin.com/passport/login?callback=...` → `login`.
  - `{ status: 429, text: '' }` → `risk`; `{ code: 37, text: '' }` → `risk`.
  - `{ text: '没有找到相关职位', cardCount: 0 }` → `empty`.
  - `{ url: 'https://www.zhipin.com/web/geek/jobs', text: '页面加载完成', cardCount: 0 }` → `changed`.
  - `{ text: '前端工程师 25-40K', cardCount: 5 }` → `ok`.
- `jitteredDelay(2000, () => 0)` → `1700`; `jitteredDelay(2000, () => 1)` → `2500`; `jitteredDelay(2000, () => 0.5)` → `2000`.
- `markRisk` + `cooldownRemainingMs`: state cooldown 30 min from fixed date; remaining 1_800_000 at start, 0 after 31 min; `loadState` persists cooldownUntil/lastRisk.
- `buildEnvelope` success and error shape (`schema_version: '1.0'`, `ok`, `error`, `hints`, spread extra).

Run: `npx vitest run tests/unit/boss-crawl.test.ts`
Expected: FAIL.

- [ ] **Step 2: Implement modules**

`risk.ts`:
- risk URL regex: `/_security_check|security[-_]?check|captcha|verify/i` (risk), `/passport\/login/i` (login).
- status 403/429 risk; `Number(code) === 37` risk.
- risk texts list include existing `RISK_TEXTS` plus `异常访问`, `环境异常`, `当前访问存在异常`.
- empty text `/没有找到相关职位/` → empty.
- login wall patterns (move from selectors or import shared) → login. To avoid circular import, put text arrays in `risk.ts`, have `selectors.ts` re-export `hasRiskSignal` calling `classifyPageState({ text })` text risk only, and login helpers use exported predicate from risk.ts.
- classification order: risk (URL/status/code/text) → login → empty → changed (if cardCount === 0) → ok.
- For `changed`, only when `cardCount === 0` and text doesn't include loading? Regardless classify changed; caller can log.

`pacing.ts`: `jitteredDelay` uses factor `0.85 + random() * 0.4`, rounded.

`envelope.ts`: define builder exact shape matching existing:
```ts
{ ok, schema_version: '1.0', command, ...(driver ? { driver } : {}), data: data ?? {}, error: error ?? null, hints: hints ?? { next_actions: [], operator_actions: [] }, ...extra }
```

`state.ts`: add fields defaults `cooldownUntil: null, lastRisk: null`; `markRisk` sets `cooldownUntil = new Date(now.getTime()+cooldownMs).toISOString()`, `lastRisk`; `cooldownRemainingMs` max(0, until-now); `loadState` preserves fields. `createState` includes them.

- [ ] **Step 3: Run tests**

Run: `npx vitest run tests/unit/boss-crawl.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add scripts/lib/boss-crawl/risk.ts scripts/lib/boss-crawl/pacing.ts scripts/lib/boss-crawl/envelope.ts scripts/lib/boss-crawl/selectors.ts scripts/lib/boss-crawl/state.ts tests/unit/boss-crawl.test.ts
git commit -m "add risk classifier pacing cooldown and crawl envelope"
```

---

### Task 6: 把风险增强接入两条采集路径并更新文档

**Files:**
- Modify: `scripts/lib/boss-crawl/session.ts`
- Modify: `scripts/boss-crawl.ts`
- Modify: `scripts/boss-vbcli-crawl.ts`
- Modify: `docs/boss-zhipin.md`
- Modify: `docs/compliance.md`

**Interfaces:**
- Consumes: Task 5 `classifyPageState`, `jitteredDelay`, `buildEnvelope`, `markRisk`, `cooldownRemainingMs`.

- [ ] **Step 1: Update Playwright session**

- `assertNoRisk(page)`: read visible text and `page.url()`, call `classifyPageState`; if `risk` throw `RiskStopError` with reason; if `login` throw `LoginRequiredError`; keep existing behavior for ok/empty/changed (no throw except callers handle). Remove local duplicate risk/login regex logic or delegate to risk.ts.
- Add `PageChangedError extends Error { code = 'PAGE_CHANGED' }` and have `readCards` throw it when `cards.length === 0` and classification was changed? Better leave to caller; but plan: `readCards` after extract if zero calls classify with cardCount 0; if `changed` throw `PageChangedError`. If empty already handled? `extractJobCards` on empty page returns []; classify sees text includes 没有找到相关职位 -> empty; return [] not throw. In `boss-crawl.ts` handle `PageChangedError` as a failure outcome with `error.code='PAGE_CHANGED'` and stop gracefully.

- [ ] **Step 2: Wire risk state/cooldown/envelope/jitter in Playwright crawler**

- At start after state init: if `cooldownRemainingMs(state) > 0` throw `CliError('COOLDOWN_ACTIVE', `风控冷却中，请 ... 后再试`)`.
- Replace `throttle(args.throttle)` with `throttle(jitteredDelay(args.throttle))` for waits between pages/details.
- On `RiskStopError`: `markRisk(state, riskError.code, riskError.message)`, save, emit error with `details: { reason, cooldown_until: state.cooldownUntil, state_file }` using `buildEnvelope`, hints manual handling.
- On login error: use `buildEnvelope` with error details. Catch PageChangedError similarly.
- Replace local `envelope` with `buildEnvelope` import; default hints preserve existing messages.

- [ ] **Step 3: Wire risk state/cooldown/envelope/jitter in vbcli crawler**

- Clamp `--throttle` min from 500 to 1000; default remains 3000.
- Start: reject if `cooldownRemainingMs(state) > 0` with `COOLDOWN_ACTIVE`.
- Replace `EXTRACT_JS` booleans with returned `{ jobs, url: location.href, text: (document.body?.innerText || '').slice(0, 5000) }`; in Node call `classifyPageState({ url, text, cardCount: jobs.length })`.
  - `risk` → stopReason RISK_DETECTED, break.
  - `login` → LOGIN_REQUIRED.
  - `empty` → NO_RESULTS.
  - `changed` after retries/round with 0 cards → no additional; set stopReason? If initial load has 0 cards repeated, stop with `PAGE_CHANGED` (not risk). If later scroll has same cards, existing stagnant logic handles.
- Use `parseFreshness` for each job (Task 3).
- Use `jitteredDelay` for round/detail/import waits; keep min max(1000, ...).
- On risk stop: `markRisk(state, 'RISK_DETECTED', message)`, save, emit error envelope with `details: { reason, cooldown_until, state_file }`.
- Use `buildEnvelope` helper; error `details` included.

- [ ] **Step 4: Update docs**

`docs/boss-zhipin.md`: document new Job fields/UI labels, only visible-page extraction, no hidden detail API, risk classifier categories, jittered throttle >=1s, 30-min cooldown after risk, structured envelope; update "单条职位...提取" list.
`docs/compliance.md`: update section 5.3 with cooldown and distinguish empty/page-changed/risk; state fields `publishStatus`/`hrActiveLabel` are platform-visible metadata, `postedAt` only real date; explicitly say no bypass.

- [ ] **Step 5: Verify full checks**

Run: `npm test`
Expected: ALL PASS.
Run: `npx tsc --noEmit`
Expected: PASS.
Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/boss-crawl/session.ts scripts/boss-crawl.ts scripts/boss-vbcli-crawl.ts docs/boss-zhipin.md docs/compliance.md
git commit -m "wire compliant risk handling into BOSS crawlers"
```

---

## Self-Review Notes

- Spec coverage: 新鲜度字段/只读可见页/Task 3、导入合并/Task 2、筛选排序与展示/Task 4、统一风险分类/节流/冷却/信封/Task 5、两条脚本接入与文档/Task 6、不新增隐藏详情接口/Tasks 3–4 & Global Constraints。
- Tests cover fake-date prevention, duplicate merge, risk URL/code/status, empty vs changed, cooldown persistence, sort ordering.
