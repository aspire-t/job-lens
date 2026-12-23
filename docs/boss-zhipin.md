# BOSS 直聘数据接入说明

## 1. 调研结论

BOSS 直聘没有面向第三方的公开职位搜索与详情批量导出 API。Bosshi 开放平台面向企业协作，与求职端岗位库无关。

`www.zhipin.com/robots.txt` 禁止职位搜索、筛选、详情和带查询参数的路径。服务端批量抓取会触发签名校验、验证码、IP 封禁，并带来不正当竞争与个人信息合规风险。

因此，职览采用**用户本机、主动触发、限额串行**的接入方式：服务端不访问 BOSS，只接收本机浏览器读取到的结构化岗位。

## 2. 支持范围

支持：

- 单条职位详情页导入：用户主动打开详情页并确认后导入。
- 关键词 + 城市搜索结果批量采集：用户在本机已登录浏览器中主动触发，读取当前搜索结果页可见岗位卡片；单批最多 30 条。
- 本机持久化 Profile：登录态只留在用户本机，不上传服务端。
- 每日配额、带随机抖动的节流停顿（每次等待不少于 1 秒）、断点续跑、风险停止与 30 分钟冷却。
- 单条职位标题、公司、城市、薪资、经验、学历、JD 提取。
- 只从当前可见页面读取新鲜度线索：`publishStatus`（`new` 对应“一周内发布”、`recruiting` 对应“招聘中”、否则“发布时间未知”）和 `hrActiveLabel`（如“刚刚活跃”“今日活跃”）；仅在页面明确展示真实发布日期时写入 `postedAt`，否则保持 `null`，不推算、不伪造。
- 统一识别风险、登录墙、无结果、页面改版四类页面状态，使用结构化 JSON 信封输出错误码、原因与冷却时间。
- 导入后自动归一化、匹配评分、去重和来源标注；`createdAt` 始终表示首次入库时间，不等同于发布时间。

不支持：

- 服务端批量抓取 BOSS。
- 自动翻页全站遍历、自动打招呼、自动投递。
- 验证码、风控或签名绕过。
- 字体解密、隐藏详情接口调用、代理/IP 轮换、多账号或并发抓取。
- 在服务端保存 BOSS Cookie、Token 或登录态。

## 3. 使用方式

### 3.1 单条详情页导入

```bash
npm run import:boss -- --url "https://www.zhipin.com/job_detail/xxxx.html" --confirm true
```

可选参数：

```bash
npm run import:boss -- \
  --url "https://www.zhipin.com/job_detail/xxxx.html" \
  --profile "./.boss-profile" \
  --api "http://127.0.0.1:3000" \
  --email "demo@joblens.local" \
  --invite "JOBLENS-INVITE-2026" \
  --confirm true
```

### 3.2 关键词搜索批量采集（推荐：vagent-bridge 驱动真实 Chrome）

Playwright 启动的浏览器带自动化特征，BOSS 服务端会触发 `code=37` 安全校验并跳到扫码页，因此 `crawl:boss` 在本机往往不可用。推荐用 `vagent-bridge`（真实 Chrome 扩展 + `vbcli`）驱动你已登录的浏览器，只读取当前可见搜索结果：

前置条件：真实 Chrome 已登录 BOSS 直聘，且 `vagent-bridge` 扩展已连接（`vbcli status` 显示 `ready`）。

```bash
npm run crawl:boss:vbcli -- --keyword "前端工程师" --city "上海" --pages 2 --confirm true
```

常用参数：

```bash
npm run crawl:boss:vbcli -- \
  --keyword "前端工程师" \
  --city "上海" \
  --pages 2 \
  --limit 30 \
  --throttle 3000 \
  --daily-limit 30 \
  --api "http://127.0.0.1:3000" \
  --confirm true
```

`--city` 支持中文城市名（内置常见城市到 BOSS 城市代码的映射，如上海 `101020100`），也可直接传 9 位城市代码。单批上限 30 条，带每日配额、断点续跑（`--resume true`）、风险停止与统一 JSON 信封输出。`--throttle` 最小 1000 毫秒，实际等待会带随机抖动且不低于 1 秒；触发风控后会写入 30 分钟冷却并拒绝立即续跑。采集只读取当前可见搜索页的 DOM 文本，不调用隐藏详情接口；薪资因 BOSS 字体加密，采集时兜底为「面议」，不尝试破解字体。新鲜度字段同样只来自可见卡片文本与随后的可见详情页。

### 3.3 关键词搜索批量采集（Playwright 驱动，实验性）

先确认本机浏览器已登录 BOSS，然后执行：

```bash
npm run crawl:boss -- --keyword "前端工程师" --city "上海" --limit 10 --confirm true
```

常用参数：

```bash
npm run crawl:boss -- \
  --keyword "前端工程师" \
  --city "上海" \
  --city-code "101020100" \
  --limit 10 \
  --pages 3 \
  --throttle 4000 \
  --daily-limit 30 \
  --profile "./.boss-crawl-profile" \
  --state-dir "./.boss-crawl" \
  --api "http://127.0.0.1:3000" \
  --email "demo@joblens.local" \
  --invite "JOBLENS-INVITE-2026" \
  --confirm true
```

断点续跑：

```bash
npm run crawl:boss -- --keyword "前端工程师" --city "上海" --limit 10 --resume true --confirm true
```

`--confirm true` 是必填项。`--city-code` 可选；若 BOSS 搜索页不识别中文城市，可传入平台使用的城市代码。`--throttle` 最小 1000 毫秒（默认 4000），每次页间、岗位间与断点回放等待都使用随机抖动且不少于 1 秒；触发风控后写入 30 分钟冷却。只读取当前可见页面，不调用隐藏详情接口；新鲜度字段只来自可见文本，真实发布日期缺失时 `postedAt` 保持 `null`。

## 4. 本地 Profile 与断点

- `--profile` 指定本机浏览器数据目录，默认 `./.boss-crawl-profile`。
- `--state-dir` 指定断点目录，默认 `./.boss-crawl`，只保存关键词、城市、页码、已处理链接、失败项、当日计数，以及风控冷却信息 `cooldownUntil` / `lastRisk`，不保存 Cookie、Token、简历或 JD 原文。
- 两个目录均不应提交到 Git，也不要分享其中的登录态。

## 5. 数据边界

- 服务端不访问 BOSS 直聘。
- 服务端不保存 BOSS Cookie、Token 或登录态。
- 浏览器自动化只在用户本机运行，且必须显式传入 `--confirm true`。
- 只读取当前可见页面的卡片与详情文本，不调用隐藏详情接口，不破解字体加密；薪资无法读取时使用「面议」。
- 新鲜度字段属于平台页面可见元数据：`publishStatus` 只根据可见文案映射为 `new`（一周内发布）、`recruiting`（招聘中）或 `unknown`；`hrActiveLabel` 只保留可见活跃文案；`postedAt` 仅在页面明确给出真实日期时填写，否则为 `null`。不根据首次发现时间推算或伪造发布时间。
- 批量任务串行执行，单批不超过 30 条，默认每日配额 30 条，页间、岗位间与批次间等待使用抖动节流且不少于 1 秒。
- 统一页面状态识别：风险（风险 URL、403/429、`code=37` 或风险文案）、登录墙、无结果、页面改版（0 张岗位卡片）分别返回 `RISK_DETECTED`、`LOGIN_REQUIRED`、`NO_RESULTS`、`PAGE_CHANGED`，不把页面改版误判为风险。
- 遇到风险状态立即停止并保存断点，同时写入 30 分钟冷却；再次启动（无论是否 `--resume true`）若仍在冷却期返回 `COOLDOWN_ACTIVE`。不自动重试、不绕过验证码/风控/签名、不换 IP、不轮换账号、不规避 `code=37`。
- 风险识别只被动观察当前导航与页面已有响应状态（如 403/429、接口 JSON `code=37`）以及页面可见文本与 URL，不额外请求接口或隐藏详情。
- 所有脚本输出统一 JSON 信封；错误信封的 `details` 包含 `reason`，风险错误还包含 `cooldown_until`，并指向 `state_file`。
- 导入岗位标记为“BOSS 直聘本机导入”，来源值为 `boss-zhipin`。

## 6. 失败处理

脚本按错误码区分处理：

- `RISK_DETECTED`：确认本机浏览器无安全验证提示，等待 30 分钟冷却结束后手动完成平台验证，再使用 `--resume true` 续跑；不要尝试绕过平台风控。
- `COOLDOWN_ACTIVE`：冷却尚未结束，等待后再试；不要删除或修改断点文件以绕过冷却。
- `LOGIN_REQUIRED`：先在真实 Chrome 手动登录 BOSS，再重新采集。
- `NO_RESULTS`：检查关键词或城市（城市需为 BOSS 支持的名称或 9 位城市代码）。
- `PAGE_CHANGED`：确认搜索页确实展示了目标岗位卡片；若页面结构改版，需要更新 `scripts/lib/boss-crawl/selectors.ts` 中的选择器。
- “未能从当前页面读取职位信息”或“字段不足”：确认详情页已正常打开且岗位信息可见，不要尝试隐藏接口或绕过限制。
