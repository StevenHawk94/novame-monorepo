# Gallery 铭牌与选图验证 · 2026-12-13

iPhone 16e 模拟器使用隔离的 Gallery 测试数据，系统相册为 iOS 原生选择器。未上传私人照片，未发布正式版。

![五套主题的特殊日期和日期铭牌](plaques.png)

从左到右为 Ruby、Forest、Midnight、Peach、Coast。图片来自 testColorsAndEdit 的相同位置截图裁切，按比例缩小后并排展示。每套配色独立验证铭牌亮度和文字对比度。

| 原生用例 | 实测结果 |
| --- | --- |
| testSoloFirstVisit | 保存首次日期后点 Upload your first photo，打开系统相册，取消后回到空展墙，前后均未出现旧相框编辑页。 |
| testBulkOpensLibrary | 批量入口打开系统相册，取消后仍可操作 Gallery。 |
| testColorsAndEdit | 五套主题切换、日期草稿保留和已有日期编辑通过。 |

首次选择后的裁剪、保存、回执和身份切换由组件与领域测试覆盖。本轮未在 Android 或 iPhone 真机复测。

## 墙面纹理 · 1.414

![四种主题的展墙](walls.png)

iPhone 16e 模拟器 testColorsAndEdit 截图裁切。上排为 Forest、Midnight，下排为 Peach、Coast。Ruby 保留纯色。截图仅用于验收，应用内墙面由代码绘制。320×460、390×739、430×910 三种展厅尺寸分别对比连续三屏与分页渲染，逐通道像素差不超过 2（满值 255）。
