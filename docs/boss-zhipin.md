# BOSS 直聘数据接入说明

## 1. 调研结论

BOSS 直聘没有面向第三方的公开职位搜索与详情批量导出 API。Bosshi 开放平台面向企业协作，与求职端岗位库无关。

`www.zhipin.com/robots.txt` 禁止职位搜索、筛选、详情和带查询参数的路径。服务端批量抓取会触发签名校验、验证码、IP 封禁，并带来不正当竞争与个人信息合规风险。

因此，职览采用**用户本机、主动触发、限额串行**的接入方式：服务端不访问 BOSS，只接收本机浏览器读取到的结构化岗位。

## 2. 支持范围

支持：

- 单条职位详情页导入：用户在真实 Chrome 中主动打开详情页，通过浏览器扩展确认后导入当前可见 DOM（`npm run import:boss` 已禁用并返回 `AUTOMATION_DISABLED`）。
- 关键词 + 城市搜索结果批量采集：用户通过 `npm run crawl:boss:cdp`（CDP 驱动本机已登录 Chrome）主动触发，默认在已登录页面上下文主动调用 `joblist.json` / `detail.json` 接口、自动打开详情页读取完整 JD，并动态解码 PUA 字体薪资；同时保留页面卡片 DOM 与被动响应兜底；单次上限 300 条，每日配额可设为 0 表示不限制（`npm run crawl:boss` 已禁用并返回 `AUTOMATION_DISABLED`）。
- 真实 Chrome 登录态只留在用户本机，不上传服务端，不复制登录态。
- 岗位质量过滤：只采集发布时间为「最新 / 一周内发布」（或明确发布时间在 30 天内）且招聘者活跃时间为「在线 / 刚刚活跃 / 今日活跃 / 昨日活跃 / 3 日内活跃」的岗位；发布时间未知/超过一周、招聘者活跃超过 3 天或未知、以及明确回复不活跃的岗位均跳过。BOSS 不提供逐岗位“是否回复”字段，因此用招聘者近期活跃度作为近似筛选条件。
- 多关键词采集与跨关键词/跨轮次全局去重账本；带随机抖动的节流停顿（每次等待不少于 1 秒）、断点续跑、风险停止与 30 分钟全局冷却。
- 单条职位标题、公司、城市、薪资、经验、学历、JD 提取。
- 支持 BOSS 城市名称/9 位城市代码解析，以及规模、融资阶段、薪资、经验、学历、行业筛选项（中文标签或数字代码）。
- 支持本地公司名过滤（逗号/全角逗号/顿号分隔、不区分大小写部分匹配，不产生额外 BOSS 请求）。
- 详情页可见字段增强：技能 `skills`、福利 `benefits`、招聘者姓名 `recruiterName` 与职位 `recruiterTitle`。
- 本地岗位洞察页面 `/insights` 与 `GET /api/insights`，以及可复制的本地求职材料提示词。
- 只从当前页面可见文案及页面自身 joblist 响应中的状态/活跃字段读取新鲜度线索：`publishStatus`（`new` 对应“一周内发布”、`recruiting` 对应“招聘中”、否则“发布时间未知”）和 `hrActiveLabel`（如“刚刚活跃”“今日活跃”）；仅在明确提供真实发布日期时写入 `postedAt`，否则保持 `null`，不推算、不伪造。
- 统一识别风险、登录墙、无结果、页面改版四类页面状态，使用结构化 JSON 信封输出错误码、原因与冷却时间。
- 导入后自动归一化、匹配评分、去重和来源标注；`createdAt` 始终表示首次入库时间，不等同于发布时间。

不支持：

- 服务端批量抓取 BOSS。
- 自动翻页全站遍历、自动打招呼、自动投递。
- 验证码、风控或签名绕过。
- 鼠标/反检测模拟、登录态复制、代理/IP 轮换、多账号或并发抓取。
- 在服务端保存 BOSS Cookie、Token 或登录态。

## 3. 使用方式

### 3.1 单条详情页导入（浏览器扩展）

`npm run import:boss` 的旧 Playwright 独立 Profile 入口已禁用：执行时立即输出结构化 JSON 失败信封（错误码 `AUTOMATION_DISABLED`），不启动浏览器、不导航、不发起网络请求、不创建 Profile 目录。`npm run import:boss -- --help` 仍可查看说明；批量详情采集请使用下方 CDP 入口（默认主动接口、自动打开详情页、质量过滤，受单次上限、节流与风控即停约束）。

合规方式是在你已登录的真实 Chrome 中手动打开 BOSS 职位详情页，使用职览浏览器扩展（`extension/`，详见 `extension/README.md`）的“读取当前页并导入”：

1. 在真实 Chrome 中手动打开目标 BOSS 职位详情页并确认职位信息可见；
2. 点击职览扩展图标并执行“读取当前页并导入”；
3. 扩展只读取当前已打开详情页的可见 DOM：标题、公司、城市、薪资、经验、学历与 JD，以及 `skills`、`benefits`、`recruiterName`、`recruiterTitle`，不会自动打开或访问其他详情页。

### 3.2 关键词搜索批量采集（CDP 驱动本机 Chrome）

旧的 Playwright 入口 `npm run crawl:boss` 会自动启动独立浏览器，现已禁用并返回 `AUTOMATION_DISABLED`，不会启动浏览器或写入断点。批量采集使用 CDP 连接你已登录的本机 Chrome，默认主动调用列表/详情接口、自动打开详情页并解码 PUA 字体薪资，同时保留页面可见 DOM 与被动 joblist 响应兜底，不再依赖 `vagent-bridge`。

推荐用内置启动脚本创建独立配置目录并启动带调试端口的 Chrome，首次在弹出的浏览器中手动登录 BOSS 直聘（只需登录一次）：

```bash
npm run crawl:boss:cdp:chrome
# 只查看启动命令、不真正启动
npm run crawl:boss:cdp:chrome -- --print
# 检查调试端口是否已就绪
npm run crawl:boss:cdp:chrome -- --check
```

默认端口 `9222`、配置目录 `~/.boss-crawl-profile`，可用 `--port` / `--profile-dir` 修改；找不到 Chrome 时可通过环境变量 `CHROME_PATH` 指定浏览器路径。脚本只监听 `127.0.0.1`，不会读取或修改日常 Chrome 配置。

也可以手动启动：

```bash
google-chrome \
  --remote-debugging-port=9222 \
  --remote-debugging-address=127.0.0.1 \
  --user-data-dir="$HOME/.config/joblens/chrome-profile" \
  https://www.zhipin.com/web/geek/jobs
```

端口默认 `http://127.0.0.1:9222`，可用 `--cdp-url` 或环境变量 `BOSS_CDP_URL` 修改；只允许连接本机地址。日常 Chrome 可以同时使用，不影响这个采集用的配置目录。

采集前可先一键自检（只读，不采集、不写状态、不计配额），逐项检查 CDP 连接与 BOSS 登录态：

```bash
npm run crawl:boss:cdp -- --check
npm run crawl:boss:cdp -- --check --keyword "前端工程师" --city "上海"
```

自检返回 `command: "crawl:boss:cdp:check"` 的结构化信封，`data.checks` 列出每项的 `name`、`ok`、`detail`；任一项为 `false` 时 `error.code` 为 `CHECK_FAILED` 并给出处理提示。

开始采集：

```bash
npm run crawl:boss:cdp -- --keyword "前端工程师" --city "上海" --pages 2 --confirm true
```

常用参数（含本地公司过滤与搜索筛选）：

```bash
npm run crawl:boss:cdp -- \
  --keyword "前端工程师" \
  --city "上海" \
  --company "字节跳动，腾讯、阿里" \
  --salary "10-20K" \
  --experience "3-5年" \
  --degree "本科" \
  --scale "100-499人" \
  --stage "A轮" \
  --industry "互联网" \
  --pages 2 \
  --limit 200 \
  --throttle 3000 \
  --daily-limit 0 \
  --api "http://127.0.0.1:8789" \
  --confirm true
```

`--cdp-url` 可指定其他本机 CDP 端口。采集会新建一个独立标签页，结束后关闭；不会操作你正在使用的其他标签页。

采集节奏与风控处理：

- 翻页前执行 3–6 次随机分步滚动，每次间隔约 0.5–4 秒，偶尔小幅回滚；滚完后按 `--throttle` 计算更长页间等待（最低约 8 秒）。
- 遇到 `401` / `403` / `429`、BOSS 错误码 `31` / `37`，或页面/响应文本中的安全校验、访问频繁、滑块验证等关键词时立即停止并进入 30 分钟冷却，不反复探测或重试。
- 页面出现“没有更多职位 / 已加载全部”等提示时提前结束翻页，不再依赖连续两轮卡片数量不变来判断到底。
- 不引入隐藏标签页可见性伪装、鼠标抖动或验证码绕过；滚动与等待只是降低访问频率，遇到风控仍需人工处理。

主动接口、详情页与字体能力（默认开启，可用开关关闭）：

- 主动列表：在已登录 Chrome 页面上下文请求 `https://www.zhipin.com/wapi/zpgeek/search/joblist.json`，按页码与当前筛选条件分页读取 `zpData.jobList`、`hasMore` 和明文 `salaryDesc`，复用页面登录态但不导出 Cookie。
- 主动详情：选中岗位后在页面上下文请求 `https://www.zhipin.com/wapi/zpgeek/job/detail.json?securityId=...`，补齐完整 JD、技能、福利、招聘者、活跃状态等结构化字段。
- 自动打开详情页：按 `--throttle` 计算慢速随机间隔，在独立标签页打开职位详情页，滚动等待后读取可见详情 DOM，并优先用完整页面 JD 覆盖列表摘要；页面缺少字段时由详情接口补齐。
- 字体解密：读取页面当前字体，通过 canvas 渲染 PUA 字形与 0-9 数字并做归一化位图匹配；无法确定映射时安全回退到「面议」，不会写入错误薪资。
- 被动响应兜底：仍旁听页面自身发出的 `joblist.json` 响应，在主动接口失败或关闭时保留 DOM/被动采集能力。
- 开关：`--active-api false`、`--auto-detail false`、`--decode-font false`（或 `--no-active-api` / `--no-auto-detail` / `--no-decode-font`）可关闭对应能力。
- 所有主动请求、详情页与响应都会经过风险识别；命中 401/403/429、`code=31/37`、验证码或登录墙时立即停止、保存断点并进入冷却，不自动重试。

`--city` 支持中文城市名与 9 位城市代码。内置映射覆盖 374 项城市/地区（含「全国」、港澳台及自治州/地区等，如上海 `101020100`），通过 `resolveBossCityCode` 解析；城市名需为映射中的名称，9 位数字按城市代码直接使用。未知城市名或空值当前会解析为空城市参数（不报错、不做额外校验），如遇异常请改用受支持城市名或 9 位城市代码。

搜索页 URL 固定为 `https://www.zhipin.com/web/geek/jobs`，页面 URL query 传递 `query`、`city`、`page` 以及非空筛选项解析后的代码；默认同时在该页面上下文主动调用 `joblist.json` / `detail.json` 接口、自动打开详情页并解码字体薪资，请求参数与筛选代码保持一致，接口失败时回退页面可见 DOM 与被动响应。

筛选项 `--scale` / `--stage` / `--salary` / `--experience` / `--degree` / `--industry` 接受中文标签或数字代码；传入非法值会在启动浏览器、读取状态或消耗配额前立即失败并返回 `INVALID_FILTER`。输出中的 `data.filters` 回显用户传入的标签或代码，而实际请求 URL 使用解析后的数字代码。支持的标签/代码：

| 参数 | 可选中文标签（数字代码） |
| --- | --- |
| `--scale` | 0-20人(301)、20-99人(302)、100-499人(303)、500-999人(304)、1000-9999人(305)、10000人以上(306) |
| `--stage` | 未融资(801)、天使轮(802)、A轮(803)、B轮(804)、C轮(805)、D轮及以上(806)、已上市(807)、不需要融资(808) |
| `--salary` | 不限(0)、3K以下(402)、3-5K(403)、5-10K(404)、10-20K(405)、20-50K(406)、50K以上(407) |
| `--experience` | 不限(0)、在校生(108)、应届生(102)、经验不限(101)、1年以内(103)、1-3年(104)、3-5年(105)、5-10年(106)、10年以上(107) |
| `--degree` | 不限(0)、初中及以下(209)、中专/中技(208)、高中(206)、大专(202)、本科(203)、硕士(204)、博士(205) |
| `--industry` | 互联网(1001)、电子商务(1002)、金融(1003)、游戏(1004)、企业服务(1005)、教育培训(1006)、社交网络(1007)、医疗健康(1008)、生活服务(1009)、广告营销(1010) |

`--company` 是本地过滤：按英文逗号 `,`、全角逗号 `，` 或顿号 `、` 分隔，去除首尾空白并去重；不区分大小写，公司名包含任一关键词即匹配。过滤只作用于当前可见搜索页已读取的卡片，不产生额外 BOSS 请求，被过滤卡片不会写入已处理状态，也不计入每日配额。公司名优先读取卡片内可见的公司专属节点（`.company-name`、`company-name`、`brand-name` 等）；隐藏、`aria-hidden="true"`、`display:none`、`visibility:hidden/collapse`、`opacity:0` 的节点及其祖先均会被忽略，不读取隐藏子树或 `textContent` 兜底文本。缺少专属节点时，仅接受紧邻公司元数据（行业、融资阶段、公司规模等）且本身不是元数据/技能/岗位/招聘者等噪声的唯一公司候选；若存在多个候选的歧义或只有噪声行则返回空公司，避免误过滤。卡片回退行与公司名同源使用可见文本遍历，隐藏节点文本不会通过回退重新出现。若本次采集 0 条且存在本地过滤（`filtered_out > 0`），输出会给出“本地公司过滤未匹配任何岗位”的警告，区别于 BOSS 无结果。

`summary` 字段含义：

- `new`：本轮新导入成功的岗位数（等于 `imported`）。
- `existing`：本轮提交到导入接口时判定为已存在的重复岗位数（等于 `duplicate`）。
- `failed`：本轮导入失败的岗位数。
- `skipped_existing`：本地因断点已处理、全局去重账本已见过或本轮已选过而跳过的卡片数。
- `filtered_out`：被本地 `--company`、`--title-keywords` 或岗位质量过滤排除的卡片数。

`skipped_existing` 与 `filtered_out` 按每轮当前展示的卡片累计统计；由于滚动加载后的 DOM 可能包含之前轮次的累计卡片，同一卡片可能在多轮被重复看到并重复计数。

**跨轮新增标记 `is_new` 与 `--diff-base`**：每次成功采集后，会把本轮岗位链接按「关键词/城市/公司/筛选 + 日期」保存为当天快照（同一天多轮覆盖同一份，折叠为一轮）。下一轮采集默认与同条件、日期早于本轮的最近一份历史快照对比，为每条结果标注 `isNew`；也可用 `--diff-base <文件>` 显式指定对比基准（支持 JSON 数组、对象或含 `results`/`items`/`jobs` 的嵌套结构，按 `sourceUrl` 规范化去查询参数后比对）。输出 `data.diff` 包含 `baselineSource`、`baselineCount`、`newCount`、`existingCount`、`snapshot_file`，`data.results` 每条带 `isNew`。首次采集或当天无历史基准时全部 `isNew: true`；`--diff-base` 指向不存在或空基准文件会分别以 `DIFF_BASE_NOT_FOUND` / `DIFF_BASE_EMPTY` 立即失败。

`--title-keywords` 是本地标题关键词白名单：按英文逗号 `,`、全角逗号 `，` 或顿号 `、` 分隔，大小写不敏感子串匹配，岗位标题命中任一关键词才保留。不产生额外 BOSS 请求，被过滤卡片计入 `filtered_out` 且不计每日配额。例如只采集全栈/前端/后端/仿真开发相关岗位：

```bash
npm run crawl:boss:cdp -- \
  --keyword "全栈" --city "上海" \
  --title-keywords "全栈,fullstack,前端,frontend,后端,backend,仿真,simulation" \
  --pages 2 --limit 300 --confirm true
```

单次采集上限最高 300 条：`--limit` 只接受 1-300，超过 300 会以 `LIMIT_EXCEEDED` 拒绝。每日配额 `--daily-limit` 接受 0-300：默认 300 条，设为 0 表示不限制每日数量；`--limit` 与 `--daily-limit` 在启动浏览器、读取状态或消耗配额前校验。提交到本机导入接口时仍按每次最多 30 条自动分批，单批接口上限不变。每日配额大于 0 时，在卡片被接受进入采集时按条立即扣减并持久化到全局账本；每日配额为 0 时不扣减也不因配额停止。被本地过滤、质量过滤或已处理跳过的卡片不扣减。带断点续跑（`--resume true`）、风险停止与统一 JSON 信封输出。`--throttle` 最小 1000 毫秒，实际等待会带随机抖动且不低于 1 秒；触发风控后会写入 30 分钟全局冷却并拒绝立即续跑（即使更换关键词或城市）。当日已用配额与冷却跨重启、跨关键词/城市/筛选全局共享。批量搜索采集默认主动调用列表/详情接口、自动打开详情页提取完整 JD，并动态解码 PUA 字体薪资；接口或页面失败时回退可见卡片 DOM 与被动 `joblist.json` 响应。薪资优先使用接口明文 `salaryDesc`，其次页面/DOM 解密结果，无法确定时为「面议」。

岗位质量过滤默认开启且在详情补齐后再次复核：只接受 `publishStatus = new`（「最新 / 一周内发布」）或明确 `postedAt` 在 30 天内的岗位，跳过 `recruiting`（「招聘中 / 超过一周」）与发布时间未知的岗位；只接受招聘者活跃标签为「在线 / 刚刚活跃 / 今日活跃 / 昨日活跃 / 1-3 日内活跃」的岗位，跳过「本周活跃 / 本月活跃 / 半年前活跃」或未知活跃度的岗位。跨关键词和跨轮次使用状态目录下的全局去重账本 `boss-crawl-seen.json`（默认保留 90 天），在进入详情请求前即跳过已见过的岗位，导入成功后以及明确判定为过期/不活跃的岗位写入账本，避免每轮重复请求（字段未知的岗位暂不记忆，留待后续补全重试）；质量过滤或去重跳过的岗位不扣每日配额。内置默认岗位关键词覆盖前端、Web 前端、React、Vue、Flutter、React Native、全栈、Node.js、后端、Java、Go、Python，也可通过定时调度的 `--keywords` 自定义。新鲜度字段来自详情页可见文本、接口状态字段或列表响应中的状态/活跃字段。

### 3.2.1 定时刷新

需要定时拉取最新岗位时，使用本机调度命令（进程需保持运行，或在 systemd 中托管）。默认每 120 分钟一轮、每轮最多接受 200 条新岗位、不限制每日数量、使用内置岗位关键词预设并跨轮次轮换，已采集岗位由全局去重账本自动跳过：

```bash
# 推荐：默认每 2 小时执行，每轮 200 条，启动时先跑一轮
npm run crawl:boss:cdp:schedule -- --city "上海" --confirm true --now

# 自定义关键词与每天 09:30 执行
npm run crawl:boss:cdp:schedule -- --keywords "前端,Flutter,React Native,全栈,后端" --city "上海" --confirm true --at 09:30

# 自定义每轮上限与每日配额
npm run crawl:boss:cdp:schedule -- --every 120 --limit 200 --daily-limit 0 --city "上海" --confirm true
```

调度参数：`--every <分钟>`（默认 120）、`--at <HH:MM>`、`--now`（启动时立即执行）、`--limit <1-200>`（每轮最多采集数量，默认 200，多关键词公平分配预算）、`--daily-limit <0-300>`（默认 0 表示不限每日数量）、`--keywords`（逗号/顿号分隔，可多次传入；未指定时使用内置前端/全栈/后端等预设，单个 `--keyword` 也可覆盖预设）。调度会顺序执行各关键词，每个关键词的采集仍保留串行限速、单次上限、30 分钟冷却与遇验证码/登录墙立即停止；任一关键词触发风险或失败时本轮立即停止，等待下一周期。调度在用户本机运行，不属于服务端后台抓取。

也可以把调度器放进 Docker 独立 `crawler` 服务中运行。该服务使用 host 网络以访问宿主机 `127.0.0.1:9222` 的调试 Chrome 与 `127.0.0.1:8789` 的 Web 服务，并将 `./.boss-crawl` 挂载到容器以保留断点和全局去重账本。Chrome 仍运行在宿主机，登录态不进入容器。启动前先完成宿主机 Chrome 登录，再运行 `docker compose --profile crawler up -d --build crawler`；默认只采集上海，可在 `.env` 设置 `BOSS_CITY` 覆盖。

### 3.3 关键词搜索批量采集（Playwright 驱动，已禁用）

`npm run crawl:boss` 原先会启动独立 Playwright Profile 并自动导航/打开详情页，已不符合合规边界，现予禁用：

- 任意执行（含 `--login true`）都会立即返回结构化 JSON 失败信封，错误码 `AUTOMATION_DISABLED`，不启动浏览器、不导航、不发起网络请求、不创建 Profile 或状态目录；
- 提示信息与 `--help` 都会指向 CDP 入口 `npm run crawl:boss:cdp`；
- 需要登录时，请在带调试端口的 Chrome 配置目录中手动登录 BOSS 直聘，再使用 `npm run crawl:boss:cdp`。

## 4. 本地状态与断点

- `npm run crawl:boss:cdp` 连接你手动启动的 Chrome 调试端口，复用该 Chrome 配置目录中的登录态；不复制 Cookie，不修改系统 Chrome 配置；禁用的 `import:boss` / `crawl:boss` 不再创建 `.boss-profile` 或 `.boss-crawl-profile`。
- `--state-dir` 指定状态目录，默认 `./.boss-crawl`，不保存 Cookie、Token、简历或 JD 原文。
- 每轮选中的待导入岗位会增量写入同目录的 `boss-crawl-<查询哈希>.pending.json`；导入全部完成后自动清除。若采集或导入中途异常退出，使用 `--resume true` 重新运行会恢复未导入的岗位，已处理成功的不会重复提交。
- 查询进度文件路径按 `keyword|city` 计算（SHA-256 前 12 位），只保存关键词、城市、页码、已处理链接与失败项，不包含筛选参数或 `--company`；`--resume true` 仅在相同关键词/城市续跑该查询进度。
- 当日已用配额与风控冷却/风险锁存分离到同一状态目录的全局文件 `boss-crawl-global.json`，跨重启、跨关键词/城市/筛选共享，仅在日期变化时归零已用配额；因此更换关键词、城市或筛选无法绕过已启用的每日配额或 30 分钟冷却。首次创建全局文件前若该文件尚不存在，会扫描同目录全部旧版按查询划分的状态文件，汇总当日已用配额（最多 300）并保留最新/最强冷却与最近风控记录后写入全局账本；全局账本一旦存在即以其为准，不再合并旧版文件。
- 跨关键词/跨轮次全局去重账本保存为同目录的 `boss-crawl-seen.json`，只记录已导入或明确质量淘汰岗位链接的首次/最近见到时间，默认清理 90 天前的记录；不保存 Cookie、Token、简历或 JD 原文。
- 跨轮对比快照文件名为 `boss-diff-snapshot-<查询哈希>-<YYYY-MM-DD>.json`，与状态同目录，只保存岗位链接与 `isNew` 标记，不含 Cookie、Token、简历或 JD 原文；同一天多轮覆盖同一份文件。
- 状态目录不应提交到 Git，也不要分享其中的本机运行记录。

## 5. 数据边界

- 服务端不访问 BOSS 直聘。
- 服务端不保存 BOSS Cookie、Token 或登录态。
- 浏览器自动化只在用户本机运行，且必须显式传入 `--confirm true`；`npm run import:boss` 与 `npm run crawl:boss` 的 Playwright 自动打开/导航入口已禁用并返回 `AUTOMATION_DISABLED`。
- 批量搜索采集通过 CDP 在已登录页面上下文主动调用列表/详情接口、按慢速随机间隔自动打开详情页、动态解码 PUA 字体薪资，并保留可见 DOM 与被动 `joblist.json` 响应兜底；薪资无法确定时使用「面议」。
- 单条详情导入仍只读取用户当前已打开的可见详情页 DOM；批量自动打开详情页与详情接口会补齐技能、福利、招聘者、完整 JD 与新鲜度字段。可见性判断会排除祖先/自身 `hidden`、`aria-hidden="true"`、`display:none`、`visibility:hidden/collapse`、`opacity:0` 的隐藏子树；不使用鼠标/反检测模拟或复制登录态。
- `skills` / `benefits`：各最多 30 项、每项最多 40 字符，去除空白、噪声标签（如“竞争力分析”“安全提示”等）与未知占位（如“未知”“未注明”“暂无”“招聘者”）并去重后，以 JSON 字符串数组形式保存；常见福利词归入 `benefits`，其余归入 `skills`。
- `recruiterName` / `recruiterTitle`：仅从可见招聘者区域提取，每项最多 50 字符，过滤活跃状态文案、未知占位与噪声标签。
- 详情 `description` 取当前可见页面的“职位描述”主体区块，并在行边界截断“竞争力分析”“BOSS 安全提示/安全提示/求职安全提示”等页脚标记；仅在无法定位“职位描述”区块时回退到可见详情区域或正文文本。
- 缺失、空白或未知占位的详情字段不阻断导入；重复导入时不会用空值/未知占位清空已入库的 `skills`、`benefits`、`recruiterName`、`recruiterTitle`。
- 新鲜度字段属于平台页面可见元数据：`publishStatus` 只根据可见文案映射为 `new`（一周内发布）、`recruiting`（招聘中）或 `unknown`；`hrActiveLabel` 只保留可见活跃文案；`postedAt` 仅在页面明确给出真实日期时填写，否则为 `null`。不根据首次发现时间推算或伪造发布时间。
- 批量任务串行执行，单次上限 300 条，每日配额默认 300 条且可设为 0 表示不限制（导入接口按每批最多 30 条自动分批），页间、岗位间与批次间等待使用抖动节流且不少于 1 秒。定时调度默认每 2 小时一轮、每轮最多 200 条，跨关键词公平分配并全局去重。
- 岗位质量过滤只保留一周内发布且招聘者 3 日内活跃的岗位；BOSS 没有逐岗位的“是否回复”字段，本工具不推测真实回复记录，只以近期活跃度作为近似条件。
- 统一页面状态识别：风险（风险 URL、403/429、错误码 `31/37` 或风险文案）、登录墙（含 401）、无结果、页面改版（0 张岗位卡片）分别返回 `RISK_DETECTED`、`LOGIN_REQUIRED`、`NO_RESULTS`、`PAGE_CHANGED`，不把页面改版误判为风险。
- 遇到风险状态立即停止并保存断点，同时写入 30 分钟冷却；再次启动（无论是否 `--resume true`）若仍在冷却期返回 `COOLDOWN_ACTIVE`。不自动重试、不绕过验证码/风控/签名、不换 IP、不轮换账号、不规避 `code=37`。
- 风险识别覆盖当前导航、主动接口响应状态与 JSON（如 401/403/429、`code=31/37` 与 message 关键字）、页面已有响应状态以及页面可见文本与 URL；命中后立即停止，不再发起后续请求或隐藏详情。
- 所有脚本输出统一 JSON 信封；错误信封的 `details` 包含 `reason`，风险错误还包含 `cooldown_until`，并指向 `state_file`。
- 导入岗位标记为“BOSS 直聘本机导入”，来源值为 `boss-zhipin`。

## 6. 失败处理

脚本按错误码区分处理：

- `AUTOMATION_DISABLED`：`npm run import:boss` / `npm run crawl:boss` 的 Playwright 自动打开/导航入口已禁用；单条详情请使用浏览器扩展在你已打开的详情页导入，批量搜索请使用 `npm run crawl:boss:cdp`。
- `LIMIT_EXCEEDED`：`--limit` 超过 300，或 `--daily-limit` 不在 0-300 范围内；`--limit` 使用 1-300，`--daily-limit` 使用 0（不限）或 1-300，该错误会在启动浏览器、读取状态或消耗配额前返回。
- `RISK_DETECTED`：确认真实 Chrome 无安全验证提示，等待 30 分钟全局冷却结束后手动完成平台验证，再重试（可对同一查询使用 `--resume true` 续跑查询进度）；不要尝试绕过平台风控。
- `COOLDOWN_ACTIVE`：冷却尚未结束（跨关键词/城市同样生效），等待后再试；不要删除或修改状态目录以绕过冷却。
- `LOGIN_REQUIRED`：先在真实 Chrome 手动登录 BOSS，再重新采集。
- `NO_RESULTS`：检查关键词或城市（城市需为 BOSS 支持的名称或 9 位城市代码）。
- `PAGE_CHANGED`：确认搜索页确实展示了目标岗位卡片；若页面结构改版，需要更新 `scripts/lib/boss-crawl/bridge.ts` 或 `scripts/lib/boss-crawl/selectors.ts` 中的选择器。
- 详情字段不足：确认当前已打开的详情页岗位信息可见，不要尝试隐藏接口或绕过限制。
- `INVALID_FILTER`：检查 `--scale` / `--stage` / `--salary` / `--experience` / `--degree` / `--industry` 是否为上表支持的中文标签或数字代码；该错误会在启动浏览器、读取状态或消耗配额前返回。

## 7. 本地岗位洞察与求职提示词

- 页面入口：`/insights`（登录后访问）；数据接口：`GET /api/insights`，需要登录，仅返回当前登录用户未过期（`expiresAt` 未到）的本地已导入岗位统计。
- 统计内容：岗位总数、薪资已标注/未标注数量、薪资分布区间（`<3K`、`3-5K`、`5-10K`、`10-20K`、`20-50K`、`>=50K`）、薪资中位数与均值，以及经验、学历、城市、公司、高频技能与 JD 高频词分布（最多展示前 10 项，基于本地已导入字段与本地关键词/技能词典）。
- 不访问 BOSS 直聘，不调用外部 AI 服务，不上传任何数据到外部；所有统计只基于当前用户本地数据库中的未过期岗位。
- 页面提供可复制的求职材料提示词，明确要求仅基于本地统计摘要，不虚构个人经历、项目、学历或技能；本地岗位为空、薪资全为“面议”、仅有单边薪资或描述为空时仍生成稳定的本地摘要，并提示先导入岗位或说明数据不足。提示词由用户自行复制到外部工具，职览不会自动联网发送。

## 8. 第三方归属

- 本项目参考 `eatmoreduck/boss-zhipin-scraper` 的城市码表、筛选/公司过滤、可见详情分区与标签分类、本地摘要/提示词思路、被动旁听页面自身 joblist 响应与字段映射、风控分类、随机滚动等待、详情页慢速访问和 Chrome 启动自检思路，并在此基础上加入页面上下文主动列表/详情接口、自动打开详情页与动态字体字形匹配；未引入反检测/鼠标模拟或登录态复制。
- 完整 MIT 许可证文本与 `Copyright (c) 2026 eatmoreduck` 见项目根目录 `THIRD_PARTY_NOTICES.md`。
