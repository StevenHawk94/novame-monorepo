# Press or Pass 实现与验证记录

日期：2026-12-11。对应开发基线 1.393，合同见 [开发规范 §10.9](burrow-development-standards.md#109-press-or-pass)。

## 交付范围

工作区已加入 Burrow 入口、缓存控制器、原生页面、服务端 API、381 新增迁移、480 道题和专项测试。题库来自用户提供的 `Burrow-Couple-Dilemmas (2).xlsx`；初版动效参考 `Burrow-Two-Stage-Motion.html`；本轮按新版 `(1).html` 重做两阶段表现，字体按用户要求改为随包 Nunito Bold。后续依用户明确授权，已仅向独立 QA 应用 381 迁移并部署 API，8081 已切为仓库 QA 配置。未执行生产迁移、生产 API 部署或 iOS/Android 商店发版。

确认的业务规则：共同 Free 每日 1 轮 / Plus 每日 3 轮；双方完成才可下一题；共同固定时区零点恢复；跨日未完成题保留原日；每日入场红点与双方结果未读分别管理；类别 01→02→03→04 循环、类别内随机未玩题；前台 10 秒到时 Pass，不提供 Pass 按钮；额度真实剩余时间仅显示向上取整的 h；每题一次性 100–500 模拟初始票，叠加去重真实票，显示初始模拟票说明。

## 已完成的自动验证

| 验证 | 结果 | 实际范围 |
| --- | --- | --- |
| `pnpm test:domain-isolation` | 2609 / 2609 通过 | 包含新控制器/API，以及现有房间、导航、身份、存储、通知等领域回归 |
| `pnpm --filter @novame/mobile exec tsc --noEmit` | 通过 | 最终移动端代码，包括最后的布局收紧 |
| API TypeScript 检查 | 通过 | 新 API 与既有通知能力集成 |
| `node --test tools/test-press-pass-database.cjs` | 4 / 4 通过 | PGlite 执行真实 381 SQL，基础身份/订阅/通知函数由隔离 fixture 提供 |
| iPhone SE 2 / iOS 26.2 原生自动化 | 5 / 5 通过 | 375×667 小屏；Start、Press、超时、返回、结果、History、最长题目 |
| iPhone 17 Pro / iOS 26.2 原生自动化 | 5 / 5 通过 | 402×874 高屏，同一组流程 |
| 最终高屏布局复核 | 2 / 2 通过 | 最长题目及 Press→结果→History；截图复核结果按钮和 h 提示无需滚动可见 |
| Android production-mode JS bundle | 通过 | Android 解析、打包真实页面与字体/音效资源；不等于原生交互通过 |

原生测试使用独立 `com.novame.pressqa` 模拟器宿主，加载真实页面、SVG、字体、头像组件与 RN 动画；账号、网络、导航、持久化与会员数据使用测试 fixture。iOS 启动宿主复用已存在的兼容模拟器原生壳，不能视作主工程完整 Xcode 发布构建通过。实际 App 控制器与 API/SQL 另由下列测试覆盖。

专项测试文件：

- [控制器与模型](../tools/test-press-pass.cjs)：9 组；包含选择矩阵、截止时间、离线重启、磁盘失败、旧身份回包、单调合并、红点、拒绝后原意图重试、共同轮次不重复扣额。
- [API](../tools/test-press-pass-api.cjs)：2 组；认证、输入大小/类型、命令、历史游标、功能开关与未知网络错误。
- [数据库](../tools/test-press-pass-database.cjs)：4 组；真实 SQL、权限、配对、共享配额、类别/全部文案、历史与通知资格。
- [原生 XCTest](../tools/native-press-pass-ui-tests.m)：5 个可复用流程。
- [推送回归](../tools/test-notification-recovery.cjs)：包含新房间通知能力过滤，旧设备不收新房间催促。

数据库测试需要 PGlite；可用 `BURROW_PGLITE_PATH` 指向已安装的模块。此次模块位于临时隔离测试目录，未添加生产依赖。PGlite 单连接验证不能代替 Supabase 多连接并发验收。

## 场景覆盖与结果

| 场景 | 已验证行为 |
| --- | --- |
| Start 后按 Press | 先保存选择，再显示个人反馈；重复点击不产生第二次选择 |
| 前台计时到零、截止边界点击 | 自动 Pass；迟到的 Press 不能越过真实截止时间 |
| 未答时退出/后台/杀进程 | 返回同题 Start，不因后台经过 10 秒而提交 Pass |
| 先完成 / 后完成 | 服务端在本人提交前隐藏伙伴选择；双方完成后返回完整结果；未完成时无 Next Question |
| 本地已答但网络未知 | 保留原意图与幂等键，后台重试；不把超时当拒绝、不要求重新答题 |
| 服务端明确拒绝 | 原选择保留；用户重试同一意图，不生成新答案 |
| 磁盘保存失败 | 不播放“已保存成功”的答题反馈，不发送未保存的意图 |
| 账号/关系变化与旧回包 | 不把旧状态写入新身份；原已完成历史仅本人私下可读 |
| 每日红点 / 结果红点 | 入场即清每日提示；同日额外 Plus 题不重复亮；完整结果另有未读与已读事实 |
| 旧的不完整回包 | 不清空已完成结果、已读状态或已显示投票统计 |
| Free / Plus / 升级 | 同一共同轮次只扣一次；1→3 总额度，已有轮次计入；后完成者不会再次扣除 |
| 共同零点 / 跨日续题 | 旧题仍归原日，完成后才开放新日题；DST 春季 23 小时日验证通过 |
| 480 题完整周期 | 四类轮换，每类 120 题，周期内无重复；下一周期保留历史且不重复增加真实唯一票 |
| 初始票与真票 | 初始总数 100–500；完整周期后初值不变，重复请求不重复计票 |
| History 分页 | 完成时间+ID 游标，481 轮分页无重复；展开题目保持原文 |
| Nudge | 当前关系、本人已答/伙伴未答才有效；同日去重；完成/重新配对后失效；旧客户端过滤 |
| UI 长文与高度 | 小屏和高屏检查最长题目、可点击按钮、结果页、历史展开；保留滚动以支持大字体 |

## 截图

[机器可读验证摘要与源文件指纹](../outputs/press-or-pass-2026-12-11/verification-summary.json)。

这些是原生模拟器截图，头像字母与投票数为测试 fixture，不是正式用户数据。短题与最长题均检查过。最终高屏结果页已收紧间距，使顶部导航、结果、题目、按钮、h 提示可同时显示。

- [iPhone SE 题目](../outputs/press-or-pass-2026-12-11/iphone-se/question.png)
- [iPhone SE 最长题](../outputs/press-or-pass-2026-12-11/iphone-se/longest-question.png)
- [iPhone SE 等待伙伴](../outputs/press-or-pass-2026-12-11/iphone-se/waiting-timeout.png)
- [iPhone 17 Pro Start](../outputs/press-or-pass-2026-12-11/iphone-17-pro/start.png)
- [iPhone 17 Pro 最长题](../outputs/press-or-pass-2026-12-11/iphone-17-pro/longest-question.png)
- [iPhone 17 Pro 最终结果](../outputs/press-or-pass-2026-12-11/iphone-17-pro/result.png)
- [iPhone 17 Pro History](../outputs/press-or-pass-2026-12-11/iphone-17-pro/history-expanded.png)

## 独立 QA 部署与双机补充验证

授权依据：用户要求“先部署到独立 QA”，并允许直接操作已解锁的 iPhone 12 / 12 Pro，正式版不动。

- Supabase：仅 `gutuvsmuyxspgeaqgajh` 应用 `20261211000381`。先在真实 QA 依赖上完整演练并回滚，再应用；480 道题、每题一次性 100–500 初始票、RLS/服务端专用 RPC 权限通过。旧函数定义与权限、旧设备数据均保持不变。
- API：独立 `burrow-api-qa` 部署 `dpl_8HJ1BXvnafC8MJf8JTVfqRswyyot`，稳定域名 `https://burrow-api-qa.vercel.app`。从原 QA 已部署源码恢复 326 个文件后，仅叠加 Press or Pass 路由及三处通知支持；上线后 327 个文件逐一校验，差异仅这四处。
- 正式域名 `api.soulsayit.com` 的部署保持 `dpl_GEFzicShaiTfsAuEjh4Rtkn9S9Nd`。未操作正式数据库。
- 发现原 8081 实际使用正式 API/数据库；已替换为 `apps/mobile/scripts/start-qa-metro.sh`。最终两台客户端均核对为独立 QA URL、BJJP93 / MPJSFE 互相配对。Metro 日志在本机 `/private/tmp/press-pass-qa-release/metro.log`，运行于本次工具会话，不在 VS Code 终端。

真实 QA 数据库的回滚事务通过：Free 1 题、共享 Plus 3 题、Free→Plus 总额度为 3、幂等提交、本人答题前隐藏对方选择、结果已读、入场提示、类别轮换、History、跨日旧票据和 DST。Plus 使用事务内的订阅 fixture，最终回滚；没有为测试账号持久开通权益，也没有绕过实际购买核验。

两台物理 iPhone 使用真实客户端、真实 QA API 和现有 Realtime 通道，通过：

1. 同题准备；Start 后提前返回，双方均无答案且用量仍为 0。
2. iPhone 12 先 Press；12 Pro 答题前不能看到该答案。
3. 12 Pro 前台倒计时 10 秒后自动 Pass；12 在 Burrow 页面收到结果与入口红点。
4. 两台显示同一完整结果，已读后入口红点消失；共同 Free 额度仅计 1 题，达到上限出现 Join Plus。
5. 双方 History 有本轮记录，展开状态正常。

测试使用 CDP 触发实际渲染页面的原有按钮处理器，未替换业务控制器、网络或服务器。**这不是物理触摸自动化通过**：独立 XCTest 驱动在两台均于握手前以 code 74 退出，清除命令代理后重试仍失败。用户确认 12 Pro 已看到 Burrow / Press or Pass。此次没有取得物理屏幕截图，History 的原文字段与 h 提示仍主要由既有原生模拟器验证支持。

首次真实手机 API 采样分别为 1,107 / 4,109ms；已有题目使用缓存进入，不能把服务端耗时等同动画等待。开发包一段 JS `requestAnimationFrame` 采样为 333 帧、p95 17.74ms、最大 103.90ms，6 次间隔大于 50ms；它不是 GPU 呈现帧测量，也不能据此承诺“绝无卡顿”。

双机测试结束后，依据测试前快照恢复本配对唯一测试轮、票据、计票与回执，并清除两台本功能测试缓存；照片、其他房间、登录和实际订阅不变。重新启动后核对双方同题、未作答、用量 0/1、无待提交或拒绝记录，留给用户自行体验。

[QA 机器可读验证摘要](../outputs/press-or-pass-2026-12-11/qa/verification.json)。

## HTML 动效与字体对齐补充验收（规范 1.391）

确认依据：用户要求按 `Burrow-Two-Stage-Motion (1).html` 对齐按钮位置、按下反馈、点击后动画，并替换 Comic Sans 风格字体。本轮仅调整客户端呈现；共同额度、跨日、红点、可靠提交和伙伴答案可见性规则保持不变，无 API、数据库或正式发布。

- 采用参考的 360×780 几何、题目卡轮廓、底部固定底座和可压缩按钮；等待页 Nudge 嵌入底座。字体统一为本地 Nunito Bold（随附 OFL），不增加启动或网络字体等待。
- 原生按钮按下 / 回弹、题面淡出、逐字个人选择、点按后 720ms 缩小归位与结果淡入；心形、眼镜、?! 气泡按既有分类规则呈现。HTML 演示 5 秒仍替换为产品已确认的 10 秒。
- 从原生截图修正了倒计时标签位置、小屏底部空间，以及长题目自动缩字时行距失配。480 道题使用实际字体度量预计算，最长题在小屏完整显示；没有删减题目内容。
- 原生交互补测中发现个人反馈页空白区域点按未进入下一阶段，已改为整页统一点击接收。History 返回原入口和反馈期间后台恢复也有专项覆盖。初次失败不计作通过，保留日志并以修复后复测为准。

| 验证 | 实际结果 / 边界 |
| --- | --- |
| `pnpm test:domain-isolation` | **2612/2612 通过**，含新增动效时序、曲线及 480 题字体适配检查。 |
| Mobile TypeScript | 通过。 |
| Android QA JS bundle | production-mode 打包通过；不代表 Android 原生交互通过。 |
| iPhone SE 2 模拟器，iOS 26.2，375×667 | 第一轮修复后 6 项通过；最终字体/生命周期调整后再测后台恢复、最长题、Press→结果、三类反应/结果重访 **4/4 通过**。 |
| iPhone 17 Pro 模拟器，iOS 26.2，402×874 | **7/7 通过**，覆盖开始、最长题、Press、超时 Pass、History 返回、反应重访、后台恢复。 |
| iPhone 12 / 12 Pro 独立 QA | 只读运行时检查均已加载新呈现模块和 Nunito。本轮没有重置用户正在体验的答案或额度，也未取得真机触摸 / GPU 帧时间的新通过证据。 |

模拟器使用真实原生页面组件，但控制器、账号、网络与路由为隔离 fixture；双机业务流程证据见上一节，不将两者混为一次全链路测试。录屏已逐帧抽查按下、回弹、个人反馈与结果转场，不能据此承诺所有设备绝无卡顿。

本轮证据：

- [小屏最长题](../outputs/press-or-pass-2026-12-11/motion-v2/iphone-se/longest-question.png)、[大屏最长题](../outputs/press-or-pass-2026-12-11/motion-v2/iphone-17-pro/longest-question.png)。
- [原生 Press 到结果录屏片段](../outputs/press-or-pass-2026-12-11/motion-v2/press-to-result.mp4)。
- [验证摘要与源码 SHA-256](../outputs/press-or-pass-2026-12-11/motion-v2/verification.json)。同目录保存领域回归、类型检查、Android 打包和原生测试日志。

独立 QA Metro 已提供本轮客户端修改；正式 App / API / 数据库均未发布。本轮无需新增原生模块，后续正式构建可包含代码与字体，但仍需完成下列未覆盖验收。

## 第二题入场与系统文案修复（规范 1.392）

用户在第一题完成后重新打开房间，第一次错误进入双人未玩状态，第二次才显示第二题 Start。根因是 `enterPress` 在入场 effect 中选中新题，但旧 render 的 effect 又将页面置为 `status`；新题 `mine` 为空时没有反向重置。页面状态与所选轮次脱节，同时触发了不适用的本地保存提示。

修复将空闲呈现直接绑定当前轮次：没有服务端或可靠本地选择时显示 Start；有任一布尔选择（包含 `false` / Pass）时显示状态页。进行中的倒计时、个人反馈和 History 保持各自生命周期，避免依靠后续 effect 纠正错误首帧。轮次选择、额度、红点、幂等键与网络协议不变。

移除保存于手机、后台同步、已保存答案检查、Nudge 保存等内部流程文案，伙伴未知状态统一为 Not Played Yet。真实操作失败保留简短重试操作；后台请求失败不清除缓存历史，也不弹出技术说明。题库内容不改动。一次性随机初始票加真实票的算法保持不变，来源说明继续保留，不把随机数改标为真实人数。

新增真实控制器回归覆盖“上一题已完成并被选中 → 当前计划已准备第二题 → 重新入场 → 首次 Start”；覆盖未作答、已保存 Press、已保存 Pass 和进行中阶段。专项 **14/14**、完整领域回归 **2614/2614** 及移动端类型检查通过。iPhone SE 2 / iOS 26.2 原生模拟器补测 **5/5** 通过：第二题入场与 Next Question、未收到回执的 Press/Pass、History 返回、正常 Press→结果、超时 Pass→等待。原生测试使用真实页面与隔离控制器 fixture；已检查第二题 Start 和本地 Pass 等待页截图，没有双人未玩状态或保存/同步文案。

[本轮验证摘要](../outputs/press-or-pass-2026-12-11/entry-fix/verification.json) · [第二题首次入场](../outputs/press-or-pass-2026-12-11/entry-fix/next-entry.png) · [本地 Pass 等待页](../outputs/press-or-pass-2026-12-11/entry-fix/pending-pass.png)。同目录保留本轮日志与截图。

仅更新工作区与独立 QA 客户端；12 Pro 的只读运行时检查已确认新判定加载，未触发手机答题、重置额度或操作正式版。

## 尚未覆盖的发布验收

不能将上述通过结果称为所有设备、所有网络零 Bug，或 UI 像素差异严格小于 1%。以下项目仍需发布前验收：

- Android 原生设备交互：当前本机 Pixel 7（含冷启动）与 Pixel 9a 模拟器在应用启动之前均出现 QEMU/system-service 卡住，JS bundle 已通过，系统故障不作为功能通过证据。
- iPhone 12 / 12 Pro 原生触摸驱动、逐帧视觉与音效/音频焦点体验；真实断网/后台恢复和系统推送送达。Android 实机联网流程未覆盖。
- 已部署 API 与 Supabase 的高并发压力、广播断线恢复、实际购买升级、自然零点双机流程及完整旧版本兼容矩阵。本次跨日/Plus 是真实 QA 数据库回滚模拟，不是实际购买或等候自然零点。
- 全机型 / 大字号 / Reduce Motion 全矩阵，以及 Instruments 或同等工具的实机帧时间采样。原生驱动与截图、交互测试不等于任意负载下绝无掉帧。

## 发布和兼容

发布顺序为新增 381 迁移 → API/推送能力支持 → 客户端。迁移仅新增本功能表与通知能力列，不更改既有钱包、库存、游戏额度或订阅核验。初始票不能每次部署重生成。旧客户端能力默认为 0，不接收新房间 Nudge；注册接口在未迁移环境保留兼容回退。

独立 QA 已按上述授权发布；正式版仍未发布。模拟器 fixture 截图不能当作正式双机实测证据。本次 QA 验证也不构成生产部署授权。

## 新截图布局对齐（1.393）

问题卡加宽并降低正文及 BUT 字号，维持倒计时与底座的纵向层级。结果页票数和比例合并到独立卡片，原题默认折叠为 View question，点按展开、收起；展开区可滚动，底部主按钮与额度说明不被挤走。保留现有来源说明、业务规则和动画。

领域回归 2614/2614、移动端类型检查通过。iPhone SE 2 / iOS 26.2 原生模拟器长题和 Press→结果→展开收起两项通过，补足底部说明空间后结果交互复测通过。截图检查题目卡、结果卡和底部完整性；此轮没有新增真机触摸或 Android 原生验证，不代表所有机型零 Bug。仅更新工作区/独立 QA，正式版未动。

[问题页](../outputs/press-or-pass-2026-12-11/layout-v3/question.png) · [结果页](../outputs/press-or-pass-2026-12-11/layout-v3/result.png) · [展开原题](../outputs/press-or-pass-2026-12-11/layout-v3/result-question-expanded.png)。同目录保留测试日志。
