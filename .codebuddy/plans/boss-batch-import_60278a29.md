---
name: boss-batch-import
overview: 为 JobLens 增加 BOSS 直聘“关键词搜索 + 列表批量采集”能力：先落地本地 CLI，再分阶段加 Chrome 扩展；参考 boss-agent-cli 的预算/节流/断点/风险停止设计，同时保持本机、用户主动、不绕风控的边界。
design:
  architecture:
    framework: html
  styleKeywords:
    - Glassmorphism
    - Tech Dashboard
    - Dark Mode
    - Cyan Accent
    - Compact
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 18px
      weight: 600
    subheading:
      size: 14px
      weight: 600
    body:
      size: 13px
      weight: 400
  colorSystem:
    primary:
      - "#22D3EE"
      - "#0EA5E9"
      - "#6366F1"
    background:
      - "#07111F"
      - "#0F1B2D"
      - "#152238"
    text:
      - "#E6F1FF"
      - "#93A4B8"
    functional:
      - "#34D399"
      - "#FBBF24"
      - "#F87171"
      - "#22D3EE"
todos:
  - id: boss-batch-core
    content: 用 [subagent:code-explorer] 核对链路，抽取导入服务并新增批量接口
    status: completed
  - id: boss-crawl-cli
    content: 实现关键词搜索批量采集 CLI，含预算、断点与风险停止
    status: completed
    dependencies:
      - boss-batch-core
  - id: boss-panel-docs
    content: 更新导入面板、合规文档与单元测试
    status: completed
    dependencies:
      - boss-batch-core
      - boss-crawl-cli
  - id: boss-ext-ui
    content: 用 [skill:frontend-design] 构建 Chrome 扩展与内容脚本
    status: completed
    dependencies:
      - boss-batch-core
      - boss-crawl-cli
  - id: boss-verify
    content: 补充端到端验证、构建检查与发布说明
    status: completed
    dependencies:
      - boss-panel-docs
      - boss-ext-ui
---


## 用户要求
将 BOSS 直聘岗位批量扫描进职览，入口为关键词与城市搜索结果，不做自动打招呼或投递。参考 `boss-agent-cli` 的本地优先、预算、断点、风险停止和结构化输出思路，但只在本机浏览器自动化完成。

## 产品概述
用户在本机 CLI 或后续 Chrome 扩展中主动触发采集任务，系统读取当前搜索结果页可见岗位及必要详情，经过归一化、去重和匹配后写入个人岗位库；任务过程可限额、可中断、可恢复，并在遇到安全验证时停止。

## 核心功能
- 关键词、城市搜索结果批量采集，单批次上限 30 条。
- 串行浏览、节流停顿、断点续跑、每日配额与风险停止。
- 岗位字段提取、BOSS 来源标注、去重、匹配评分与结果摘要。
- 本机 CLI 优先；后续提供 Chrome 扩展弹出层展示参数、进度、风险提示和导入结果。



## Tech Stack Selection
- 现有栈保持不变：Next.js 14、React 18、TypeScript、Tailwind CSS、Prisma、SQLite、Vitest、Playwright、tsx。
- 批量采集 CLI：继续使用 `@playwright/test` 的 `chromium.launchPersistentContext`，在本机持久化 Profile 中运行，不引入服务端爬虫框架。
- 批量导入 API：新增 Next.js Route Handler，Zod 校验，复用现有 `sourceKey` 唯一约束、`normalizeCity`、`parseSalary`、`matchJob` 与 `logger`。
- 后续扩展：Chrome MV3，Vite + 原生 TypeScript + CSS 构建，不引入新组件库；弹出层调用本机批量导入 API。
- 保留现有单条 `npm run import:boss` 行为，新增 `npm run crawl:boss`；扩展阶段新增 `ext:build`、`ext:dev` 脚本。

## Implementation Approach
先在服务端抽离 BOSS 导入公共服务，单条接口与批量接口共用同一套校验、归一化、匹配、落库与日志逻辑；批量接口限制每次最多 30 条，一次读取用户偏好，避免重复查询。

CLI 使用用户本机已登录的持久化 Chromium，通过页面搜索框输入关键词和城市，读取当前搜索结果页可见卡片；必要时串行打开详情页补齐 JD。每个岗位以 BOSS 链接派生 `sourceKey`，复用 `@@unique([userId, source, sourceKey])` 去重。任务状态写入本机 checkpoint 文件，包含已处理 key、页码游标、当日计数和失败项，原子写入，不保存 Cookie 或 Token。

关键决策：不调用服务端抓取，不 CDP 直连，不拦截平台接口，不绕验证码、签名、风控、代理或多账号。采用 DOM 可见内容提取和选择器集中维护，BOSS 改版时只改选择器与解析函数。CLI stdout 输出统一的 JSON 信封，日志输出到 stderr，便于脚本编排和人工排障。

性能方面：单批 n 不超过 30，落库与匹配为 O(n)，偏好读取为 O(1)，去重依赖现有唯一索引；主要耗时来自串行页面加载与节流停顿，内存占用保持在 O(n)。不并发、不自动重试、不无限翻页。

## Implementation Notes
- 新增 `BOSS_BATCH_ENABLED` 配置开关，默认开启但可快速关闭；后续扩展阶段使用 `BOSS_EXTENSION_ID` 做 CORS 白名单，禁止任意来源携带凭据访问本机 API。
- 日志只记录任务 ID、来源、数量、耗时、状态、错误码，不记录 Cookie、Token、邀请码、JD 原文、简历正文或登录态路径。
- 批量接口返回逐项结果，单条失败不影响其他岗位；风险停止时保存 checkpoint 并返回可恢复提示。
- 页面选择器、风险文案检测和字段兜底集中在同一模块，避免散落在脚本入口。
- 文档需要显式放宽“搜索结果列表批量采集不支持”，但保留“服务端不抓取、不绕风控、不代理、不多账号、不自动打招呼”的底线。
- 不修改 `prisma/schema.prisma`；复用现有唯一约束和来源枚举即可。

## Architecture Design
```mermaid
flowchart LR
  A["本机 CLI / Chrome 扩展"] -->|用户确认与参数| B["本机 Chromium 持久化 Profile"]
  B -->|页面可见 DOM| C["采集器: 列表与详情"]
  C -->|断点状态| D["本地 checkpoint JSON"]
  C -->|批量岗位 JSON| E["/api/imports/boss/batch"]
  E --> F["BOSS 导入服务"]
  F --> G["归一化与匹配"]
  F --> H["Prisma SQLite"]
  H --> I["岗位工作台"]
  F --> J["结构化结果与日志"]
```

## Directory Structure Summary
本次改动新增批量导入服务、批量 API、本机采集 CLI、后续扩展骨架，并更新导入面板、文档和测试；不改变数据库模型。

project-root/
├── src/
│   ├── lib/
│   │   ├── config.ts                              # [MODIFY] 新增 BOSS_BATCH_ENABLED 与 BOSS_EXTENSION_ID 配置，支持快速关闭批量能力和扩展 CORS 白名单。
│   │   ├── validation.ts                          # [MODIFY] 新增 bossBatchImportSchema，复用 bossImportSchema 并限制单批 1-30 条、confirmed 必须为 true。
│   │   ├── imports/
│   │   │   └── boss.ts                            # [NEW] BOSS 导入公共服务。封装归一化、匹配、岗位 upsert、结果 upsert、日志与逐项错误返回，供单条和批量接口共用。
│   │   └── connectors/
│   │       └── boss.ts                            # [MODIFY] 支持单条与数组输入，基于 sourceUrl 生成稳定 sourceKey，返回批量 warnings。
│   ├── app/
│   │   ├── api/imports/boss/
│   │   │   ├── route.ts                           # [MODIFY] 改为调用公共导入服务，保持现有单条接口响应兼容。
│   │   │   └── batch/
│   │   │       └── route.ts                       # [NEW] 批量导入接口。校验登录、批量开关、来源域名、批次上限与扩展 CORS 白名单，返回逐项结果。
│   │   └── docs/
│   │       └── page.tsx                           # [MODIFY] 更新页面文案，说明本机批量采集、限额、失败即停和扩展阶段边界。
│   └── components/import/
│       └── boss-import-panel.tsx                  # [MODIFY] 增加批量采集模式命令生成：关键词、城市、条数、confirm 参数与风险提示。
├── scripts/
│   ├── boss-crawl.ts                              # [NEW] 批量采集 CLI 入口。解析参数、确认提示、调用采集器、输出 JSON 信封与退出码。
│   └── lib/boss-crawl/
│       ├── selectors.ts                           # [NEW] 集中维护搜索卡片、详情字段、风险提示文案和 rawText 兜底解析。
│       ├── session.ts                             # [NEW] Playwright 持久化上下文、页面搜索、串行详情打开、节流、限额与风险停止。
│       ├── state.ts                               # [NEW] checkpoint 读写、已处理 key、页码游标、每日配额、原子写入和隐私约束。
│       └── api.ts                                 # [NEW] 登录职览、提交批量导入、整理导入摘要；不在本地状态保存 Cookie。
├── extension/
│   ├── manifest.json                              # [NEW] MV3 配置：popup、content script、background、activeTab、zhipin 与本机 API host 权限。
│   ├── popup.html                                 # [NEW] 扩展弹出层结构：参数区、进度区、结果区和安全提示区。
│   ├── popup.ts                                   # [NEW] 弹出层交互：读取配置、触发当前页采集或调用批量接口、展示进度与摘要。
│   ├── content.ts                                 # [NEW] 当前搜索结果页可见卡片提取与风险标记，只读取页面可见内容。
│   ├── background.ts                              # [NEW] 消息中转与本机 API 请求封装，校验扩展来源和响应格式。
│   ├── popup.css                                  # [NEW] 深色玻璃拟态样式、进度状态、风险停止和结果卡片样式。
│   ├── vite.config.ts                             # [NEW] 扩展构建配置，输出到 extension/dist。
│   ├── tsconfig.json                              # [NEW] 扩展 TypeScript 配置。
│   ├── icon.svg                                   # [NEW] 扩展图标，复用项目青色科技风格。
│   └── README.md                                  # [NEW] 加载未打包扩展、权限说明、本机 API 要求与合规边界。
├── docs/
│   ├── boss-zhipin.md                             # [MODIFY] 将“单条导入”改为“本机批量采集”，新增命令、参数、断点、风险停止和恢复说明。
│   ├── data-sources.md                            # [MODIFY] 更新 BOSS 来源说明，增加本机批量采集入口。
│   ├── compliance.md                              # [MODIFY] 允许本机可见搜索结果批量采集，补充每日配额、串行、断点与风险停止要求。
│   ├── research.md                                # [MODIFY] 更新推荐路线表述，说明扩展 + 本机桥 + CLI 的分阶段边界。
│   ├── e2e-verification.md                        # [MODIFY] 更新验证清单，加入批量接口和 CLI 的验证结论。
│   └── README.md                                  # [MODIFY] 根目录说明同步功能列表、脚本命令与合规边界。
├── package.json                                   # [MODIFY] 新增 crawl:boss、ext:build、ext:dev 脚本。
├── .gitignore                                     # [MODIFY] 忽略 .boss-crawl-profile/、.boss-crawl/、extension/dist/。
└── tests/
    ├── unit/
    │   ├── connectors.test.ts                     # [MODIFY] 覆盖 bossConnector 数组输入、去重 key 和 consent 行为。
    │   ├── boss-import-service.test.ts            # [NEW] 覆盖批量导入、逐项失败、偏好复用、去重和日志字段。
    │   └── boss-crawl.test.ts                     # [NEW] 覆盖选择器解析、checkpoint、配额、风险停止和 JSON 信封。
    └── e2e/
        └── import.spec.ts                         # [MODIFY] 增加批量导入接口端到端用例，验证写入、去重与结果摘要。



## 设计方向
Chrome 扩展采用单个紧凑弹出层，延续职览的深色科技风格，不做复杂多页结构。弹出层固定宽度约 360px，首屏即可完成参数输入、开始任务、查看进度和确认结果。

## 页面 Block
1. 顶部状态栏：显示 JobLens 图标、连接状态、本机运行标识；连接异常时用琥珀色提示。
2. 采集参数区：关键词、城市、条数上限三个输入控件，带默认值和简明说明，按钮使用青色主色。
3. 任务进度区：显示当前页、已采集数、剩余配额、最近状态；进度条采用低饱和青色渐变。
4. 风险提示区：遇到验证码、安全验证、异常跳转时切换为红色警示卡，明确“已停止，请手动处理”。
5. 结果摘要区：展示成功、跳过、重复、失败数量，并可复制 JSON 摘要；底部保留合规边界提示。

现有 BOSS 导入面板只增加批量命令生成模式，不重做整体视觉，保持与当前 Tailwind 组件一致。


## Agent Extensions
### SubAgent
- **code-explorer**
  - Purpose: 在抽取公共导入服务前核对 BOSS 导入链路、调用点、校验与测试覆盖。
  - Expected outcome: 得到准确的影响范围清单，避免重复逻辑和遗漏回归点。

### Skill
- **frontend-design**
  - Purpose: 为 Chrome 扩展弹出层制定深色玻璃拟态视觉方案和紧凑交互结构。
  - Expected outcome: 产出可执行的样式方向、层级、字号、色彩和状态反馈规范。
