# Gallery 配色、日期与批量上传专项验证

日期：2026-12-11。需求依据：用户本轮提供 `Burrow-Pixel-Gallery (5).html`，明确指定地图图标、Plus 配色、直接批量选片、对称相框及已有日期编辑。发布范围沿用独立 QA 授权，生产不动。

## 问题与修复

- QA 的 `/api/vnext/gallery` 原为 404，QA 数据库缺少 `gallery_action` 和 `burrow-gallery` 私有桶。这是上传失败的已确认原因。只清除提示不能修复上传。
- 客户端原先等待上传完成，且待上传任务未投影为展品。现在 JPEG 解码验证、私有文件落盘及持久任务保存后立即上墙；传输由后台继续。远端移除检查排除待交付 ID，重试保留原 ID/摘要。服务端去重返回其他规范 ID 时合并照片及文件，消除临时重复展品。
- 日期队列增加单次并发交付，防止同步和批量上传同时出队。编辑生日/纪念日复用原键；服务端验证器接受三个内置日期键，继续支持自定义 UUID 键。
- `Press or Pass.webp`、`Our Gallery.webp` 分别用于对应地图入口。五种主题协调墙面、地板、边框、铭牌、踢脚线和面板；配色由 Plus 控制，选择保存在本人的受管缓存；与 HTML 一致，点选配色即时预览，点外部关闭。相框各边等宽，爱心缩小并居中贴在顶框。
- Bulk upload 在 iOS 弹层真正消失后直接打开系统相册，不展示中转页。最多选择缓存中的剩余额度扣除待上传任务（最高 50）；原每账号滚动 30 天 50 张、Plus 权限、关系隔离不变。
- 照片布局复用尺寸驱动的错落规则：长竖图独占列、兼容尺寸上下错挂、特殊日主位与铭牌留白。照片先本机展示，后台同步失败不遮挡画廊；本地准备失败保留可理解提示。

## 自动化证据

- 移动端 `tsc --noEmit` 通过。
- `pnpm test:domain-isolation`：2,614 通过，0 失败。
- Gallery mobile/database：13 通过，0 失败。覆盖实际 JPEG 压缩、50 张批量、断网/丢回执重试、重复文件合并、待上传照片可见、已有日期编辑、日期队列并发、主题账号隔离与恢复、双账号私有缓存、来源删除、配对隔离和原额度。
- 测试命令：`BURROW_PGLITE_MODULE=/private/tmp/burrow-gallery-tests/node_modules/@electric-sql/pglite node --test tools/test-gallery-mobile.cjs tools/test-gallery-database.cjs`。

## QA 发布与边界

- 数据库：仅 QA `gutuvsmuyxspgeaqgajh` 安装原 Gallery 迁移 379/380，先完整事务回滚演练再提交。只读复核 RPC、私有桶 512 KiB 限制、RLS、迁移登记均为 true。
- API：`burrow-api-qa.vercel.app` → `dpl_Cv5daCnjetBRBGA13kSFQ3gzXn4U`。对照旧 QA 部署逐文件摘要，唯一变更为 Gallery API、Gallery 输入验证、Gallery 清理接口及 QA cron 配置四项，330 个部署文件全部与隔离发布目录匹配。
- QA Gallery 无凭证请求由 404 恢复为 401 `unauthorized`，说明路由存在且鉴权仍有效。
- 正式 `api.soulsayit.com` 的部署 ID 未改变。未发布正式 App、未执行生产迁移。正式上线仍须按顺序发布 Gallery 后端及客户端。
- 本轮没有已连接的 Metro 真机调试目标，未声称完成本轮 iPhone 12/12 Pro 双机真实相册端到端测试。原生界面专项使用隔离 GalleryQA 与测试身份/照片；真实照片字节、断网及队列传输另由领域测试覆盖。

## 原生 UI 与画面复核

- SE 375×667：系统相册呈现/取消、菜单等高、日期校验、照片详情与返回、空馆首次日期设置、Free 不切换配色、长竖图分列及混合尺寸错挂均通过。
- 五种配色连续预览、选择状态、编辑已有 Anniversary、打开日期滚轮并保存：最终专项通过（`gallery5-colors-final.xcresult`）。
- 首轮隔离壳缺少依赖映射导致启动失败，已修正测试隔离；随后 5 个 UI 用例中 4 个通过、配色反复关闭重开时出现一次入口未响应。最终按 HTML 保留配色面板连续预览，复测完整配色/日期路径通过。未删除业务保护断言来掩盖失败。
- iPhone 16e 模拟器 390×844：实际画面检查页头、长竖图、铭牌、栏杆、地板和访客的布局。截图为测试风景素材，不含用户私有照片。
- 系统相册测试确认原生选择器真正呈现且取消回到 Gallery；截图时系统照片库仍显示加载中，未把该项称为真实手机 50 张选片上传端到端通过。50 张压缩、队列与双账号交付由真实 JPEG 专项覆盖。Android 本轮未原生实测，亦未作真机帧率/零掉帧保证。

画面证据：[高屏展墙](qa/gallery-2026-12-11/gallery-tall.png)、[五种配色预览](qa/gallery-2026-12-11/gallery-colors.png)、[混合尺寸错挂](qa/gallery-2026-12-11/gallery-mixed.png)。
