# Press or Pass 交互复核 · 2026-12-11

用户确认依据见[开发规范 §10.9](burrow-development-standards.md)，版本 1.398。本次调整移动端交互，沿用原题目、共享额度、跨日、未读及通知资格。无需生产数据库迁移，未发布正式版。

- [首页](qa/press-pass-flow-2026-12-11/first.png)按参考图收紧标题与副文案。重新进房间仍显示 Start，退出未完成的题不会自动作答。
- [题卡](qa/press-pass-flow-2026-12-11/question.png)基准字号 17 降至 15，水平内边距从 15 增至 22.5，垂直内边距从 20 增至 30。按屏幕尺寸缩放。
- [个人反馈](qa/press-pass-flow-2026-12-11/personal.png)提示 Tap anywhere to close。本人已作答、伙伴未作答时，提醒写入本地队列后[转圈 1 秒](qa/press-pass-flow-2026-12-11/nudge-spinner.png)，随后显示 [Nudge Sent](qa/press-pass-flow-2026-12-11/nudge-sent.png)。这表示已提交提醒，不能证明对方已收到系统推送。
- 对照[收起](qa/press-pass-flow-2026-12-11/before-expand.png)和[展开](qa/press-pass-flow-2026-12-11/expanded-top.png)。题目向下展开，超长时仅题目正文滚动，底部操作保留安全间距。
- 有额度、下一题已准备且没有其他未读结果时，Next Question 直接进入[第二题倒计时](qa/press-pass-flow-2026-12-11/second-question.png)。沿用 Start 相同的本地持久化及计时入口。

## 验证范围

移动端类型检查通过。Press or Pass 专项 23 项通过，包括待提交的 Pass 后排队提醒、480 道题在四组尺寸下的文字适配检查。领域隔离 2627 项通过。

独立 QA 的 iPhone 12、12 Pro 均读取到新版首页、相同题目和有效答题凭据。仅此 QA 配对在 12 月 11 日临时上限 7，已用 4，交付首页调整时剩余共享 3 题。后续复核 Nudge 时这 3 题已用完。太平洋时间 12 月 12 日零点后按原权益计算。保留历史和配对状态。未在这两台设备消耗答题额度或发出真实提醒。

iPhone SE 模拟器分组验证首页、[长题](qa/press-pass-flow-2026-12-11/longest-question.png)、Press、超时 Pass、Nudge 按钮、切后台取消、重新进房间及连续答题。[普通题展开](qa/press-pass-flow-2026-12-11/result-question-expanded.png)与加倍长题的[上滑前](qa/press-pass-flow-2026-12-11/overflow-before.png)、[上滑后](qa/press-pass-flow-2026-12-11/overflow-after.png)均使用隔离测试数据。首轮冷启动曾发生点击未进入答题，后续长题连续两次复测通过。最后修正滑到底部的提示后，重跑长题、长结果、溢出滚动三项，以及移动端类型检查和 23 项专项。领域隔离全量检查在最后的滚动提示调整前运行。未覆盖 Android 真机。

## 1.399 提醒复核

用户要求 Nudge 点击后转圈一秒再切换为 Nudge Sent，提醒使用 Game invites from your partner 开关。移动端将 press_pass_nudge 归入 games，服务端在发送前沿用 game_invite 资格检查。动画和发送并行。开关关闭、关系变更、对方已作答时不发出新推送，不通过按钮状态披露对方设置。

通知标题为 **Press or Pass**，正文为 **[Name] made a choice. Will you press the button?**，无姓名时使用 Your partner。原事件、版本门槛和跳转协议不变，不需要迁移。独立 QA API 仅更新通知文案文件，核对了发布前后正式版部署 ID 未变。

iPhone SE 模拟器验证超时 Pass、等待页点击提醒、转圈及禁用、Nudge Sent。2627 项领域隔离测试及 102 项通知与答题测试通过，覆盖关闭邀请、已答、每日去重和推送内容，移动端类型检查通过。两台 QA 手机均已加载 games 映射。本轮未向真实设备发送测试通知，未验证系统横幅或锁屏送达。
