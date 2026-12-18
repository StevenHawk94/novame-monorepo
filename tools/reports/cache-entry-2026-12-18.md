# Burrow 回访与启动验收 · 2026-12-18

本轮按开发规范 1.476 检查缓存和显示交接。范围是移动端，未发布。全量指文件路由和动态分发的策略检查。真机为下列抽样，未逐页做像素验收。

## 回访时用户能看到什么

| 功能 | 可复用的数据、图片、解码、页面进度 | 刷新与边界 |
| --- | --- | --- |
| Home、Burrow、Quests、Shop、Moments 等保留页 | `burrow-cache`、`retained-page-model` 和已有标签页保留机制。首页在原图像队列中准备背景、家具、兔子，并行准备本人的相框与在用玩偶照片 | 普通回访需当前账号、完整目录、首页布局、可交互标签及美术资源。待处理内容、通知跳转、新人交接、强更和公告仍走各自的规则 |
| 家具、装扮、冒险、玩偶 | `home-art-preparation`、`prepared-burrow-images`、`prepared-bunny` 与 `burrow-room-photo-cache` 复用已准备资源。身份、配对版本、装扮、照片修订参与匹配 | 再查原生解码引用，丢失后重做。旧版房间只用于展示。换装、购买、探险结算仍按原意图与回执 |
| 礼物收藏、Collection | 复用原有 R2 与图像缓存。按身份、关系、列表和布局记住此进程内滚动位置，最多 32 条 | 有数据时刷新失败保留原内容。切换身份、关系或布局不套用旧位置。未解锁礼物仍按原规则隐藏 |
| Game Room、各房间首屏素材 | `burrow-page-entry`、`burrow-page-art` 和 `display-refresh` 合并相同版本的读取，首屏素材标记最多保留 24 条 | 新版本到达或授权改变后，过时结果不得提交。仍需检查原生引用。游戏解锁、限额与扣款沿用业务控制器 |
| Love Notes、Our Memories、Touch Note、Pouty Monsters、Affection、Date、Press or Pass | 使用各自历史、草稿和通知准备控制器。信件缓存读取前检查当前用户和配对授权。已知内容版本须实际可打开 | 关系未核验时不能由缓存恢复伴侣授权。消息、回放、答题、通知已读和计次均保留原业务规则。弱网时受保护的内容可能需要等待 |
| Love Museum、Moments、Doodle、Gift Room | 沿用 `gallery-warm`、`moments-cache`、`surprise-media-cache` 等及原生解码。照片按资源版本复用，编辑继续走原离线协议 | 不保存相机视图、输入框、会话令牌或 React 页面树。照片权限变化优先，未准备资源不能作为已接收依据 |
| 登录、配对、任务、设置、订单、PLUS 和金币 | 非敏感静态资源可重用，动态流程只恢复各控制器允许的进度 | 价格、库存、钱包、资格和购买结果不能从展示缓存推断。启动会话读取仅在同一身份世代合并，不合并写操作的校验 |

启动时分批安排可延后的素材检查和个人统计，网络失败不清空已有内容。文件路由与动态房间用 `page-cache-policy.ts` 登记，`tools/test-entry-performance-contracts-cache.cjs` 比较实际目录与分发清单。策略标签只做审计和计时。新增页面还需在对应业务控制器执行身份检查、准备与替换，验证过期响应、后台恢复、授权丢失和重新进入。

## 真机抽样

独立 Cache QA 连接 QA 服务，使用访客状态。启动顺序为正常、弱网、断网、恢复正常。弱网是在 JS 的 HTTP 请求前加 2,200 ms 等待，断网是使这些请求立即失败。未修改系统网络，未覆盖无线电断连、原生下载器及长连接全部中断。脚本在目录可用且首页交接完成后，依次进入菜单、返回、进入礼物收藏、返回，共两轮，然后恢复请求并静默刷新。

各值为毫秒。房间交接与版本公告列相对 JS 冷启动预算起点，两个关口都通过后才能观察无遮挡的首页。菜单和礼物两次读数为对应路由提交后两次 requestAnimationFrame 的耗时。它们不包含手指抬起前后的全部路由等待，也不代表最终像素呈现或端到端可交互时间。页面记录只保留静态标签，最近 64 条存于内存。

| 设备 | 场景 | 房间交接 | 版本公告 | 菜单 | 礼物收藏 | 恢复后重新核验 |
| --- | --- | ---: | ---: | --- | --- | --- |
| iPhone 12 | 正常回访 | 1549 | 1901 | 201 / 176 | 151 / 165 | 通过 |
| iPhone 12 | 延迟 23 个请求 | 1454 | 3342 | 183 / 187 | 187 / 161 | 通过 |
| iPhone 12 | 拒绝 29 个请求 | 1345 | 50 | 183 / 184 | 163 / 154 | 通过 |
| iPhone 12 | 恢复正常 | 1326 | 1259 | 200 / 197 | 163 / 152 | 通过 |
| 三星 SM-G9730 | 延迟 24 个请求 | 1181 | 3679 | 168 / 125 | 144 / 111 | 通过 |
| 三星 SM-G9730 | 拒绝 29 个请求 | 1172 | 82 | 148 / 123 | 99 / 144 | 通过 |
| 三星 SM-G9730 | 恢复正常 | 1148 | 1533 | 145 / 124 | 80 / 116 | 通过 |

三星采用本地独立签名的 arm64 APK。Google 服务使用隔离的占位配置，未测试登录或推送。首次安装受锁屏影响，未纳入计时。其余三次 Android 均报告 COLD，系统 Activity 总时间分别为 1,369、1,368、1,348 ms，与上表为不同起点、不同终点，不相加。可见的弱网启动画面仍在等待公告，之后已显示完整首页。断网时截到了首页和三列礼物收藏列表。恢复正常后，实际点按菜单，按系统 Home 退到后台，约 3 秒后从桌面入口热恢复，菜单保持原位，再按系统返回键可回到首页。未观察到全局刷新错误提示。三星未测试后台半小时以上的恢复。

iPhone 12 使用嵌入 JS 的独立签名包。首次出现系统弹窗的启动由用户处理后确认看到首页，未计入回访样本。上表四轮均从进程重启开始，脚本记录到目录、首页交接、两轮进出和恢复核验。状态采样末尾手机已进入后台。没有 iOS 逐帧录像或实际触控到像素的测量。

两个明显瓶颈分别是首次布置场景和版本公告网络请求。iPhone 12 的数据就绪在 251–274 ms，美术就绪在 1,272–1,495 ms。正常网络也有一次房间交接略超 1.5 秒。保留启动裁决后，弱网整屏可能继续等待，不能承诺每次启动都在 1.5 秒内。未用相同条件测旧包，不推算提速百分比。

## 范围与兼容

本次为客户端变动，需要更新客户端才能生效。未迁移数据库，未提交商店构建，不会自动更新已安装的正式版。无新持久化数据格式。回退客户端后可继续使用原缓存。

自动检查覆盖加载先后、失效、账号隔离、过期响应、通知准备、权限和交易保护。没有在真机进行真实消费、解绑或多账号隐私攻防测试，也没有覆盖全部机型、系统或每个页面的所有状态。

### 回归结果

- `pnpm --filter @novame/mobile type-check` 通过。
- `pnpm test:domain-isolation` 最终 2,777 项通过，失败、跳过和取消均为 0。首轮 13 项失败已复查，修正列表 JSX 的 key 传递顺序、账号测试的会话依赖及旧信件用例的配对核验前置条件。保留对未授权状态的反向测试。
- `git diff --check` 通过。
- 7 次有效回访均读到完整目录，完成菜单和礼物收藏各两次访问，回到首页且静默刷新后核验通过。样本限独立 QA 访客，不能外推正式版线上分位数或双人会话。

## 策略登记清单

### 文件路由（89）

- **保留页（6）** `(main)/(tabs)/index`、`(main)/(tabs)/burrow`、`(main)/(tabs)/collection`、`(main)/(tabs)/friends`、`(main)/(tabs)/quests`、`(main)/(tabs)/shop`。
- **含配对数据（19）** `(main)/affection-detail`、`(main)/date-ideas`、`(main)/date-list`、`(main)/doodle-history`、`(main)/doodle-room`、`(main)/frame-photo-history`、`(main)/gallery`、`(main)/game-room`、`(main)/gift-preview`、`(main)/journal-history`、`(main)/love-note-detail`、`(main)/love-note-history`、`(main)/moment-detail`、`(main)/plushie-touch`、`(main)/press-pass`、`(main)/room-interaction`、`(main)/surprise-room`、`(main)/surprise-window`、`(main)/tame-enemy`。
- **个人快照（5）** `(main)/(modals)/me`、`(main)/menu`、`(main)/music-player`、`(main)/gift-library`、`(main)/toy-collection`。
- **任务和流程（17）** `index`、`auth-callback`、`pairing-notification-settings`、`(onboarding)/index`、`(auth)/sign-in`、`(auth)/signing-in`、`(main)/(modals)/account-management`、`(main)/(modals)/connect-account`、`(main)/(modals)/notification-settings`、`(main)/(modals)/support`、`(main)/moods`、`(main)/pair-partner`、`(main)/pairing-notification-settings`、`(main)/partner-connected`、`(main)/reflect`、`(main)/reflect-guided`、`(main)/reflect-typing`。
- **交易与资格（12）** `(main)/(modals)/order-detail`、`(main)/(modals)/order-history`、`(main)/(modals)/partner-reflect-paywall`、`(main)/(modals)/product-detail`、`(main)/(modals)/reflection-plus-paywall`、`(main)/(modals)/shipping-form`、`(main)/(modals)/subscription-paywall`、`(main)/coin-shop`、`(main)/insufficient-coins`、`(main)/jar-shop`、`(main)/shop-detail`、`(main)/toy-shop`。
- **兼容转交（29）** `(main)/(tabs)/bags`、`(main)/(tabs)/court`、`(main)/(tabs)/love`、`(main)/(tabs)/status`、`(main)/(modals)/payment-stub`、`(main)/(modals)/scene-select`、`(main)/(modals)/skin-select`、`(main)/ai-consent`、`(main)/companion-sheet`、`(main)/friend-add`、`(main)/friend-detail`、`(main)/friend-profile`、`(main)/friend-reflect-detail`、`(main)/friends-list`、`(main)/guess`、`(main)/guesses`、`(main)/item-sheet`、`(main)/my-logs`、`(main)/new-lens`、`(main)/quest-custom`、`(main)/quest-pick`、`(main)/quest-write-own`、`(main)/quiet-wins`、`(main)/reflect-detail`、`(main)/shared-memory-create`、`(main)/their-patterns`、`(main)/thump`、`(main)/true-north`、`(main)/visit-master`。
- **房间分发（1）** `(main)/burrow-detail`。

### 动态房间（13）

- **保留页（4）** `burrow`、`shop`、`moments`、`collection`。
- **含配对数据（5）** `affection`、`partner_room`、`friends_room`、`game_room`、`memories_room`。
- **个人快照（2）** `adventure`、`decorate`。
- **兼容转交（2）** `our_room`、`carrot_shop`。
