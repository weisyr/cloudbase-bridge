# 腾讯云CloudBase（Magpie 供应商插件）

把腾讯云 CloudBase「微信 AI 小程序成长计划」的模型接进 [Magpie](https://github.com/yetone/magpie) 本地 AI 网关的供应商插件。当前版本 **0.3.3**。

- **聊天模型**：hy4-flash / hy4 / hy4-preview / hy3 / deepseek-v4.1-flash(-1017)，经你自己部署的 `aiProxy` 云函数调用。
- **生图模型**：Hy Image 3.5（`hy-image-v3.5-preview`），已并入 Magpie 生图设置，可设为默认生图模型。
- **主页用量**：账号出现在 Magpie 主页账号页，显示成长计划 Token（/10亿）与生图张数（/10万）两条用量。

> 本项目是 [DaBinBinah/cloudbase-bridge](https://github.com/DaBinBinah/cloudbase-bridge)（v0.2.16）的升级版，provider id `cloudbase`、包名与登录字段保持不变，覆盖更新不丢登录。许可证 MIT，见 [LICENSE](LICENSE)。

## 0.3.3 更新（输入瘦身）

- 文本模型转发前瘦身 agent 客户端每轮注入的整包：系统消息里技能目录只留技能名（点名后 skill 工具仍可按名加载全文）、重复 system-reminder 与整段重复系统消息去重；工具说明只留第一句，参数说明只留必填项短注，schema 结构（类型/必填/枚举/嵌套）原样保留，原生 tool calling 不受影响。历史、用户原话、tool 结果和生图路径不改。
- 合成样本（长系统提示+15 技能目录+重复提醒+52 个长描述工具+一句用户话）转发 event JSON 102,904 → 35,957 字符（约减 65%，字符数非 token）。账号卡、用量标签、登录、计量口径不变。

## 0.3.1 更新

- 主页账号名只显示环境 ID 中「-」前面的部分（内部调用仍用完整环境 ID）。
- 去掉用量卡底部「插件本地累计…」说明窗，只保留 Token 与生图张数两条「本地估算」用量。

## 安装

1. 在 Magpie 插件页导入插件包（把本仓库打成 zip 导入，或从 Releases 下载发布包），覆盖旧版时登录保留；若出现新旧两行，删旧行不丢登录。
2. 登录时填写：
   - **服务端 API Key**：CloudBase 控制台「环境配置 → API Key」里创建。**只填在你自己的 Magpie 里，不要发给任何人、不要提交到任何仓库。**
   - **环境 ID**：你的 CloudBase 环境 ID（粘完整网关地址也可以，插件会自动提取）。
   - 区域、云函数名按你的部署填写（与旧版一致）。
   - 可选：成长计划到期日、Token / 生图已用量校准值（对齐控制台数字用）。
3. （可选但推荐）把包内 `cloudfunctions/aiProxy` 更新部署到你的环境（超时设 120s 以上、安装依赖），这样参考图与尺寸由云函数原生处理；不更新也能文生图，旧部署会自动回退。
4. 设置 → 模型 → 生图，默认模型选 **Hy Image 3.5**。
5. 回主页账号页，应出现「腾讯云CloudBase」账号卡与两条用量。

## 优化点（相对原版 v0.2.16）

### 1. 生图真正并入插件

原版生图是默认关闭的选项，且模型声明为文本输出（聊天式 prompt→URL），进不了 Magpie 生图设置；Magpie 生图请求打 `/images/generations` 时还会因为 CloudBase 没有这个端点而 400。

0.3.0 改为：

- Hy Image 3.5 常驻声明为真正的生图模型（输出类型 image、tag「生图」），出现在生图设置与模型总列表；
- 插件拦截 `/images/generations` 与 `/images/edits`（JSON + multipart），翻译成云函数 `generateImage` 动作调用；旧部署自动回退 legacy `generateImage` 函数，参考图在旧函数上走 CloudBase wand 端点；
- 支持一次 n 张（≤4）、尺寸 / 比例 / 档位换算、参考图（≤4），默认返回 base64 避免图片 URL 过期，部分成功时返回已出图；
- 包内 `aiProxy` 云函数同步更新：新增 `generateImage` 动作（尺寸 + 参考图原生支持），ping 广播能力；
- 聊天里误选生图模型时仍回 Markdown 图片，不报错。

### 2. 用量显示补齐，主页账号页可见

原版只有 config / auth(loader) / provider.models 三个钩子，**没有 `auth.usage`**，而 Magpie 核心账号卡的第一道门就是用量钩子存在且已登录，缺了整家供应商不在主页账号页出现。

0.3.0 新增 `auth.usage`：套餐名「微信 AI 小程序成长计划」、账号名只显示环境 ID 中「-」前面的部分、显示到期日，以及 Token（/10亿）和生图张数（/10万）两条用量窗，形状与 Magpie 其他供应商插件一致。

**口径必须说清**：CloudBase 没有能用 API Key 查询成长包余额的接口，所以用量是**插件本地计量（估算）**——聊天响应里的 usage 累计 + 生图成功张数，持久化在账号 metadata 里，登录时可填到期日与控制台已用量校准值来对齐。官方用量以 CloudBase 控制台 / 微信开发者工具「云开发 → AI」为准。

### 3. 显示名与图标

显示名改为「腾讯云CloudBase」，图标使用 CloudBase 官网图标（https://cloudbase.net/img/favicon.png），manifest、provider、auth 三处一致，主页账号卡与已安装列表同读这两处。

### 4. 校准与到期字段

登录新增三个可选字段：成长计划到期日、Token 已用量校准、生图已用张数校准，本地估算可以和控制台数字对齐。

## 未复刻的旧版行为

0.3.0 是按原版公开契约（登录字段、aiProxy 事件形状、模型目录）重写的单文件 JS 实现，与已部署云函数兼容。以下旧版细粒度行为未全部复刻：

- DSH 标题 / 时钟请求特判；
- 429 冷却与重试队列（保留简单 429 重试 2 次）；
- reasoning 档位 ping 探测与 variants；
- inline 预览选项的差异化（聊天生图一律 Markdown）。

## 额度与来源治理（重要）

插件是普通 API Key 直连 + 云函数调用，**不伪装小程序来源**。按腾讯云开发来源治理，**2026-12-24 起**直连 HTTP / 第三方来源不再消耗成长计划免费包，改扣套餐资源点；套餐不符或模型未启用会直接失败，生图包同理。想长期使用成长计划免费额度，合规路径是小程序发起、云函数以用户身份调用。

## 验证状态

mock 测试 12/12（`node --test` 与 `bun test`，含用量窗形状、聊天计量、生图翻译、参考图、旧函数回退、错误映射、输入瘦身）。**尚未做真实账号 / 真机验证**，首次生图即实测；失败请带报错原文（不带 Key）提 issue。

## 致谢

原项目 [DaBinBinah/cloudbase-bridge](https://github.com/DaBinBinah/cloudbase-bridge)。图标版权归腾讯云 CloudBase 所有，仅用于标识供应商。
