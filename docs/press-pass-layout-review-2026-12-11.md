# Press or Pass 界面复核 · 2026-12-11

依据本轮用户图 1、4–6 和[开发规范 §10.9](burrow-development-standards.md)。图 2、3 用于定位旧版问题。

- 首次进入只显示返回、标题、副标题及 Start。已有记录时保留历史入口，历史页隐藏重复入口。
- 结果头像使用等尺寸的矢量勾叉。You 跟随本人选择，票条与两端数字对齐。模拟初始票说明保留。
- View question 和历史共用分段题面。展开后正文按内容高度排版，结果页底部操作区固定。
- History 按头像、姓名、统计排列。表头与每行共用列宽，展开不改变标记的水平位置。读屏标签保留轮次。

## 隔离 QA

使用 iOS 模拟器和本地测试数据，头像为首字母。截图记录本次布局复核，不代表线上账户、支付、网络同步或所有设备已验证。

| 场景 | 截图 |
| --- | --- |
| iPhone 16e | [首次进入](qa/press-pass-ui-2026-12-11/pop-first.png) · [结果](qa/press-pass-ui-2026-12-11/pop-result.png) |
| iPhone SE | [答题](qa/press-pass-ui-2026-12-11/question.png) · [超时等待](qa/press-pass-ui-2026-12-11/waiting-timeout.png) |
| iPhone SE 历史 | [收起](qa/press-pass-ui-2026-12-11/history.png) · [展开](qa/press-pass-ui-2026-12-11/long-history.png) |
| iPhone SE 长题 | [倒计时](qa/press-pass-ui-2026-12-11/longest-question.png) · [展开长题](qa/press-pass-ui-2026-12-11/long-expanded.png) · [展开短题](qa/press-pass-ui-2026-12-11/result-question-expanded.png) |

本轮运行 `pnpm test:domain-isolation`，2,624 项通过。移动端类型检查通过。首次测试发现冷启动后立即点击偶发停留首页，已将身份范围变化时的重置提前至布局阶段。隔离测试复测 Start 进入长题、History 返回、Press 后查看结果及历史展开通过。小屏展开时缩减卡片间距，专项检查题尾与按钮边界、结果文案与头像状态边界。

## 兼容和发布

仅修改移动端显示和隔离测试，无需数据库迁移或原生依赖升级。答题规则、共享额度、红点和投票口径保持不变。未部署生产环境。
