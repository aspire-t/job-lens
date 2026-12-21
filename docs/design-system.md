# 职览 JobLens 设计系统

## 1. 设计定位

职览是一个邀请制的个人岗位情报终端，不是一个通用招聘门户。视觉上借鉴情报面板与雷达扫描：深色底、冷色数据高亮、细网格、来源信号与匹配强度。核心目标是让用户在密集岗位信息中快速判断“哪些值得继续看”。

## 2. 色彩令牌

| 名称 | 值 | 用途 |
| --- | --- | --- |
| base | `#0B1220` | 页面底色 |
| surface | `#111C2E` | 卡片与面板底色 |
| surface-raised | `#16243A` | 悬浮层、弹窗、输入框 |
| line | `rgba(148,163,184,0.16)` | 分隔线、网格线 |
| text-primary | `#E6EDF7` | 主文本 |
| text-muted | `#64748B` | 辅助文本 |
| blue | `#2563EB` | 主操作、品牌辅助 |
| cyan | `#06B6D4` | 雷达、匹配、新增信号 |
| violet | `#7C3AED` | 模型分析、评分理由 |
| green | `#22C55E` | 成功、已保存 |
| amber | `#F59E0B` | 提醒、待处理 |
| red | `#EF4444` | 错误、风险提示 |

## 3. 字体与层级

- 字体：`PingFang SC`, `Inter`, system-ui, sans-serif
- 页面标题：30px / 700
- 区块标题：18px / 600
- 正文：14px / 400
- 数据标签：12px / 500，使用 cyan 或 muted，不全大写
- 行高：正文 1.6，标题 1.25

## 4. 布局原则

- 桌面端优先，左侧主内容 + 右侧信息栏；平板端单列堆叠。
- 顶部导航固定，内容区预留 `pt-[72px]`。
- 岗位卡片使用紧凑列表，不堆砌大图；每张卡片承载职位、公司、薪资、地点、匹配分、来源、新增标记。
- 雷达元素只用于品牌区与监控中心，不滥用。
- 背景使用极淡网格与局部光晕，不使用大面积渐变洗屏。

## 5. 组件规范

### Button

- primary：蓝底白字，hover 提亮，active 下沉。
- secondary：透明底 + line 边框，hover 提亮边框。
- ghost：无边框，hover 背景微亮。
- danger：红底白字。
- 所有按钮使用 `<button>`，包含 focus-visible 环。

### Card

- 背景 `surface/70`，边框 `line`，圆角 14px，backdrop-blur。
- hover 时轻微抬升并出现 cyan 边框，不做大幅动画。

### Badge

- 来源标签：manual 用 blue，browser-assisted 用 cyan，public-api 用 green，commercial 用 violet。
- 匹配等级：A 用 green，B 用 cyan，C 用 amber，D 用 muted。

### Input

- 使用真实 `<input>`，去除默认边框与阴影。
- 背景 `surface-raised`，边框 `line`，focus 时 cyan 环。
- 不使用 div 模拟输入框。

## 6. 动效

- 页面首次进入：品牌区做一次 320ms 的雷达扫描线扫过，只播放一次。
- 新增岗位：青色脉冲点，持续 3 秒后转为静态。
- 收藏与保存：绿色 toast，2.5 秒自动消失。
- 尊重 `prefers-reduced-motion`，开启时禁用扫描与脉冲。

## 7. 文案语气

- 使用“保存岗位”“重新匹配”“导入 JD”“查看来源”等明确动词。
- 错误文案说明原因与下一步，例如“邀请码无效，请检查后重试”。
- 空状态是行动指引，例如“还没有岗位。粘贴一段 JD，开始建立你的岗位库。”

## 8. 可访问性

- 所有交互元素支持键盘 focus。
- 文本对比度不低于 4.5:1。
- 图标按钮必须有 aria-label。
- 动效尊重 reduced-motion。
- 表单字段有可见 label。
