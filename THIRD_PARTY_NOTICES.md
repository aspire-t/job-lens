# 第三方声明与许可证 / Third-Party Notices

本项目参考了以下开源项目的部分合规思路与数据映射，并在此保留署名与许可证声明。

## eatmoreduck/boss-zhipin-scraper

- 仓库：https://github.com/eatmoreduck/boss-zhipin-scraper
- 许可证：MIT License
- 版权声明：`Copyright (c) 2026 eatmoreduck`

### 实际借鉴内容

- 城市名称到 BOSS 城市代码的映射表（用于 `scripts/lib/boss-crawl/cities.ts` 的完整城市解析）。
- 搜索筛选参数与本地公司过滤的解析、匹配思路（用于 `scripts/lib/boss-crawl/query.ts` 的筛选编码、逗号/全角逗号/顿号分隔与部分匹配）。
- 职位详情页可见区域的分区方式，以及技能/福利标签分类思路（用于 `src/lib/visible-detail.ts` 的可见详情字段提取与归类）。
- 本地运行摘要与求职提示词的组织思路（用于 `scripts/lib/boss-crawl/query.ts` 的 `summary` 字段与 `src/lib/insights.ts` 的本地统计提示词）。
- 一键环境检查与跨轮新增标记的合规思路（用于 `scripts/lib/boss-crawl/check.ts` 的自检报告与 `scripts/lib/boss-crawl/diff.ts` 的 `is_new` / `--diff-base` 基准对比；均未引入 CDP 直连或隐藏 API 捕获，仅读取可见 DOM 与本机快照）。

### 明确未引入的技术与能力

本项目的借鉴仅限上述合规思路与数据映射，不包含、未引入、未复用以下技术或能力：

- CDP 直连或浏览器调试端口控制；
- Network 捕获或直连隐藏 joblist/详情 API；
- 字体解密或薪资字体绕过；
- 反检测、鼠标/行为模拟或验证码绕过；
- 登录态复制、Cookie/Token 上传或服务端保存登录态；
- 自动打开职位详情页或批量自动访问详情接口。

## MIT License

Copyright (c) 2026 eatmoreduck

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
