# 职览 JobLens 技术调研报告

调研日期：2026-12-21  
目标：为小范围邀请制岗位聚合、搜索、监控与匹配网站确定可行的数据源组合和技术边界。

## 1. 结论摘要

| 维度 | 结论 |
| --- | --- |
| 官方公开 API | BOSS 直聘没有面向第三方的职位搜索、详情批量导出接口 |
| Bosshi 开放平台 | 面向企业协作（IM、通讯录、用户），与求职端岗位库无关 |
| robots.txt | 明确禁止职位搜索、筛选、详情及带查询参数的路径 |
| 自建爬虫 | 技术上可行，但依赖登录态、签名、字体映射和风控对抗，维护与账号风险高 |
| 商业抓取 API | Bright Data、XCrawl、AntsData 等可降维护成本，但不等于获得官方授权 |
| GitHub 开源方案 | 多为个人本地工具，缺少稳定维护和明确授权；架构思路可借鉴 |
| 推荐路线 | 用户主动导入为主，本机浏览器辅助导入与限额批量采集为补充，服务端不批量抓取 BOSS |
| 合规底线 | 数据只进用户私有空间，不形成公共职位池，不公开售卖，不绕过风控 |

## 2. 官方接口与平台规则

### 2.1 官方开放平台

BOSS 直聘存在 Bosshi / BOSSHI 开放平台，但文档示例为：

- `POST /open-apis/im/v2/messages`
- `GET /open-apis/contact/v2/users/{user_id}`
- `POST /open-apis/auth/app_access_token/internal`

这些接口面向企业协作场景，需要企业实名认证，不包含职位检索或详情批量导出能力。

### 2.2 robots.txt

`https://www.zhipin.com/robots.txt` 中明确禁止：

- `/zhaopin/*`
- `/job_detail/l*.html`
- `/job_pk/*`
- `/*?*`
- `/*?query=*`、`/*?key=*`、`*?city=*`、`*?salary=*`、`*?experience=*`、`*?degree=*`
- `/web/geek/job-recommend*`、`/web/geek/recommend*`

因此服务端不应自动化抓取这些路径。

## 3. 开源与商业方案

### 3.1 自建爬虫

常见技术路线：

- Playwright / Puppeteer / Selenium 驱动已登录浏览器
- 复用用户 storage state，拦截页面自身发出的 `wapi/zpgeek/search/joblist.json`
- 从 `zpData.jobList` 提取职位字段
- DOM 回退解析详情

主要问题：

- `code:37`、`zp_token`、`__zp_stoken__` 等签名与风控校验
- 薪资字体加密、验证码、IP 封禁
- 页面改版即失效
- 高频、并发、多账号、代理轮换会显著增加封号与法律风险

### 3.2 商业抓取 API

Bright Data 提供 BOSS 直聘 Scraper API，覆盖职位名、公司、行业、规模、薪资、城市、经验、学历、JD、发布日期等字段，支持定时运行、自愈修复、JSON/CSV 输出。

评价：

- 优点：降低代理、验证码、渲染和自愈维护成本
- 缺点：不获得 BOSS 官方授权，仍需做数据授权与合规尽调
- 适用：作为可配置补充，不作为默认主路径

### 3.3 GitHub 开源方案

按用途分为三类：

1. 直接采集/爬虫类
   - `D-White-Bear-L/BossJobCrawler`：MIT，扫码登录、state 复用、CSV 输出
   - `skyddyyu/boss-zhipin-crawl`：Playwright MCP、模拟滚动停顿
   - `amaozhao/jobber`：Scrapy + Playwright + stealth
   - `SolidifyTime/BossZP-Spider`：Selenium，无 License，最后推送 2025-02
   - `Icey-Lan/job-hunter-web`：本地全栈，批量粘贴详情页链接，无 License
   - `w7374520/boss-zhipin-scraper`：Chrome CDP，结构化 JSON/CSV
   - `HeyClioo/boss-zhipin-jd-scraper`、`wuhonglei/boss_analysis`：Skill 形态

2. 扩展 + 本地桥 + MCP
   - `drydraft/boss-recruit-kit`：MV3 扩展 + 本地桥 + CLI + MCP，明确不用 CDP，数据本地保存
   - `ZIHAO-WAN/ZhiTan-Boss-MCP`：浏览器扩展复用登录态，`search_jobs` / `get_job_detail`，打招呼默认关闭
   - `mucsbr/mcp-bosszp`、`mergedao/mcp-jobs`：MCP 登录 + 搜索 + 后续动作

3. 聚合/工作台产品
   - `strelov1/freehire`：MIT，4075 stars，Go + PostgreSQL + Meilisearch，API/CLI/MCP
   - `ever-jobs`：MIT，128 stars，TypeScript，模块化来源连接器
   - `w1570187062/zhipin-shield`：四站聚合 + 风控过滤 + 多维评分，无 License
   - `eatdrop/career-radar`：MIT，本地优先，简历证据匹配
   - `jolie-z/jobhunter-ai`：AGPL-3.0，四平台 + AI 评估 + 自动投递

结论：GitHub 方案证明技术可行，但多数是个人本地工具、星数少、维护弱、授权不明确。借鉴架构与字段解析思路，不直接复制无 License 或 AGPL/GPL 代码。

## 4. 法律与合规风险

2026 年北京互联网法院数据专款案：被告批量注册账号、编写爬虫绕过技术措施，抓取职场平台用户数据并搭建网站售卖查询权限，被判赔偿经济损失 20 万元及合理开支 3 万余元。

高风险行为：

- 批量注册账号、养号、多账号并发
- 绕过登录验证、访问权限、加密参数或风控
- 抓取全平台核心数据并同步到自建库
- 对外提供查询、导出、API 或短期访问权
- 形成对原平台的实质性替代

招聘数据还涉及个人信息保护，应遵守最小必要、授权、删除机制。

## 5. 推荐数据源组合

### 5.1 主路径：用户主动导入

- 粘贴 JD 文本
- 上传文本文件
- 后续可接入浏览器扩展从当前页面提取
- 数据只进入用户私有空间

### 5.2 补充路径：本机浏览器辅助导入

- 用户本机已登录浏览器
- 用户主动触发
- 只读取当前可见页面或当前搜索结果
- 支持关键词 + 城市搜索结果批量采集，单批上限 30 条，带每日配额与断点续跑
- 服务端不保存 Cookie / Token
- 失败即停，不自动重试、不换 IP、不绕过验证码

### 5.3 可配置补充：公开或授权数据源

- 公开岗位 API
- 企业官网 ATS
- 商业抓取 API（需授权尽调）

## 6. 技术选型建议

- Next.js + React + TypeScript + Tailwind CSS
- SQLite + Prisma（MVP）
- 手写 Tailwind 组件，不依赖 shadcn
- 规则匹配优先，LLM 作为增强
- Docker Compose 部署
- Vitest + Playwright 测试

## 7. 最终边界

职览 JobLens 是邀请制的个人岗位情报工作台，不是 BOSS 直聘替代品。它帮助用户整理、搜索、监控和匹配自己主动提供或在本机主动采集的岗位信息；不在服务端批量抓取、不集中共享、不公开售卖。
