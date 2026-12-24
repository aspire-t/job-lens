# 职览 · BOSS 本机采集扩展

Chrome MV3 扩展。只有你点击“读取当前页并导入”时，才读取当前 BOSS 页面可见岗位，并提交到本机职览服务。

## 构建与加载

```bash
npm run ext:build
```

在 Chrome 打开 `chrome://extensions/`，启用开发者模式，选择“加载已解压的扩展程序”，指向 `extension/dist/`。

开发监听：

```bash
npm run ext:dev
```

## 使用前配置

本机职览默认只允许白名单来源携带凭据调用批量接口。在 `.env` 中设置扩展 ID：

```bash
BOSS_EXTENSION_ID="你的扩展ID"
```

扩展 ID 可在 `chrome://extensions/` 的扩展卡片上查看。修改后重启职览服务。

## 能力边界

- 只读当前详情页或当前列表页“看得见”的岗位；不自动翻页、不自动点击、不后台轮询。
- 单条完整详情导入请在真实 Chrome 中手动打开职位详情页，再点击扩展“读取当前页并导入”；`npm run import:boss` 已禁用。
- 列表页字段不足的岗位会被跳过，并在弹出层显示跳过数量；关键词搜索批量采集请使用 `npm run crawl:boss:vbcli`（`npm run crawl:boss` 已禁用）。
- 可见性判断会排除隐藏祖先与计算样式不可见（`display:none`、`visibility:hidden`、`opacity:0`、`hidden`、`aria-hidden`）的子树。
- 遇到验证码、安全验证或访问频繁提示会立即停止，不尝试绕过。
- 服务端不访问 BOSS，不保存平台 Cookie、Token 或登录态。
- 不做自动打招呼、投递或全站遍历。
