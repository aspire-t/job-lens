# 职览 JobLens

邀请制岗位情报工作台。用于整理、搜索、监控和匹配你主动提供的岗位信息。支持 BOSS 直聘岗位 JD 的手动导入、本机辅助导入与本机限额批量采集，不在服务端批量抓取招聘平台。

## 功能

- 邀请码登录、用户数据隔离
- 手动粘贴 JD / 上传文本导入
- 本机辅助导入入口，需用户主动确认当前页面内容
- BOSS 直聘详情导入：在真实 Chrome 已打开的职位详情页通过浏览器扩展读取当前可见 DOM，服务端不抓取招聘平台（原 `npm run import:boss` 自动打开页面的 Playwright 入口已禁用）
- BOSS 直聘本机批量采集：`npm run crawl:boss:vbcli` 按关键词与城市限额串行采集真实 Chrome 当前可见搜索结果，带每日 30 条配额、断点续跑与风险停止（原 `npm run crawl:boss` Playwright 入口已禁用）
- 岗位归一化、去重、缓存期限与来源标注
- 关键词、城市、薪资、经验、学历、来源筛选
- 规则匹配优先，可选 LLM 解释匹配理由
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

服务启动后访问 `http://localhost:3000`。生产环境请在 `.env` 中修改 `SESSION_SECRET`、`INVITE_CODE`、`CRON_SECRET`。

## 测试

```bash
npm test
npm run test:e2e
```

## 数据与合规边界

- 服务端不批量抓取 BOSS 直聘，不保存 Cookie / Token。
- 本机辅助导入只处理用户主动展示的当前页面内容；本机批量采集只读取当前可见搜索结果，不自动打开详情页，单批 30 条、每日配额 30 条（跨查询全局共享）、串行、断点续跑。
- 不绕过验证码、不换 IP、不养号、不批量打招呼。
- 数据只进入用户个人空间，不形成公共职位池，不公开售卖。
- 默认缓存 30 天，用户可删除个人数据。
- BOSS 直聘接入方式与合规边界见 `docs/boss-zhipin.md`。
- 当前岗位来源、推荐选项来源与演示数据说明见 `docs/data-sources.md`。
- 详细边界见 `docs/research.md` 与 `docs/compliance.md`。

## 技术栈

Next.js 14 + React 18 + TypeScript + Tailwind CSS + Prisma + SQLite。测试使用 Vitest 与 Playwright。生产部署使用多阶段 Docker 构建与非 root 运行。

## License

MIT
