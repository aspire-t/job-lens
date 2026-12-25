# 职览 JobLens

邀请制岗位情报工作台。用于整理、搜索、监控和匹配你主动提供的岗位信息。支持 BOSS 直聘岗位 JD 的手动导入、本机辅助导入与本机限额批量采集，不在服务端批量抓取招聘平台。

## 功能

- 邀请码登录、用户数据隔离
- 手动粘贴 JD / 上传文本导入
- 本机辅助导入入口，需用户主动确认当前页面内容
- BOSS 直聘详情导入：在真实 Chrome 已打开的职位详情页通过浏览器扩展读取当前可见 DOM，服务端不抓取招聘平台（原 `npm run import:boss` 自动打开页面的 Playwright 入口已禁用）
- BOSS 直聘本机批量采集：`npm run crawl:boss:cdp` 通过 CDP 连接已登录的本机 Chrome，按关键词与城市限额串行采集，默认主动调用列表/详情接口、自动打开详情页提取完整 JD、动态解码 PUA 字体薪资，并保留可见 DOM/被动 joblist 响应兜底；只保留一周内发布且招聘者 3 日内活跃的岗位，跨关键词/轮次全局去重；`npm run crawl:boss:cdp:chrome` 可一键启动独立调试 Chrome，支持本机定时刷新（默认每 2 小时、每轮 200 条、不限每日数量，可选每日配额）、断点续跑、待导入数据恢复与风控停止
- 岗位归一化、去重、缓存期限与来源标注
- 关键词、城市、薪资、经验、学历、来源筛选
- 规则匹配优先，可选 LLM 解释匹配理由
- 个性化打招呼草稿：在偏好页填写个人打招呼资料，岗位详情页按当前岗位 JD 生成专属中文招呼，可编辑、保存、复制；仅保存草稿，不自动发送到 BOSS
- 收藏、监控时间线、通知记录
- Docker Compose 一键部署

## 本地运行

```bash
npm install
cp .env.example .env
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

打开 `http://localhost:3000`，使用邀请码 `JOBLENS-INVITE-2026` 与邮箱 `demo@joblens.local` 登录。

## Docker 运行

```bash
mkdir -p data
docker compose up -d --build
```

服务启动后访问 `http://localhost:8789`。生产环境请在 `.env` 中修改 `SESSION_SECRET`、`INVITE_CODE`、`CRON_SECRET`。

### 在 Docker 中运行 BOSS 定时采集

BOSS 采集器也可以作为独立容器运行，但仍使用宿主机已登录的调试 Chrome（不在容器内启动浏览器或保存登录态）。容器使用 `host` 网络，因此能访问本机 `127.0.0.1:9222` 的 Chrome CDP 和 `127.0.0.1:8789` 的 Web 服务：

```bash
# 1. 先在宿主机启动调试 Chrome 并完成 BOSS 登录
npm run crawl:boss:cdp:chrome
npm run crawl:boss:cdp -- --check

# 2. 构建并启动定时采集容器（默认只采集上海，可在 .env 修改 BOSS_CITY）
docker compose --profile crawler up -d --build crawler
docker compose logs -f crawler
```

采集状态与全局去重账本挂载到 `./.boss-crawl`，容器重建后不会丢失。停止采集容器：

```bash
docker compose --profile crawler stop crawler
```

如果 Chrome 未启动、未登录或触发风控，采集器会按原有规则停止本轮并等待下一次计划，不会绕过验证。

## 个性化打招呼草稿

1. 在「偏好匹配」页填写「打招呼资料」（目标岗位、工作年限、个人亮点、代表项目）并保存，技能标签复用同一页的「技能与权重」。
2. 打开岗位详情页，在「打招呼草稿」面板按当前 JD 生成文案，可手动修改、保存、复制。
3. 如配置了 `LLM_API_KEY` 与 `LLM_BASE_URL`（可选 `LLM_MODEL`，默认 `gpt-4o-mini`），生成时会把当前岗位 JD 和打招呼资料发送到该 OpenAI-compatible LLM 服务；未配置或调用失败时使用本地模板兜底。
4. 草稿只保存在用户个人空间，**不会自动发送到 BOSS**，也不调用 BOSS 聊天接口。详见 `docs/greeting-drafts.md`。

## 测试

```bash
npm test
npm run test:e2e
```

## 数据与合规边界

- 服务端不批量抓取 BOSS 直聘，不保存 Cookie / Token。
- 本机辅助导入只处理用户主动展示的当前页面内容；本机批量采集默认主动调用列表/详情接口、自动打开详情页并解码字体薪资，保留被动 joblist 响应与可见 DOM 兜底，可用 `--active-api false` / `--auto-detail false` / `--decode-font false` 关闭，单批 30 条、单次上限 300 条、每日配额默认 300 条可设为 0 不限（跨查询全局共享）、串行、全局去重、断点续跑。
- 不绕过验证码、不换 IP、不养号、不批量打招呼；个性化打招呼仅生成本地草稿，不自动发送到 BOSS。
- 数据只进入用户个人空间，不形成公共职位池，不公开售卖。
- 默认缓存 30 天，用户可删除个人数据。
- BOSS 直聘接入方式与合规边界见 `docs/boss-zhipin.md`。
- 当前岗位来源、推荐选项来源与演示数据说明见 `docs/data-sources.md`。
- 详细边界见 `docs/research.md` 与 `docs/compliance.md`。

## 技术栈

Next.js 14 + React 18 + TypeScript + Tailwind CSS + Prisma + SQLite。测试使用 Vitest 与 Playwright。生产部署使用多阶段 Docker 构建与非 root 运行。

## License

MIT
