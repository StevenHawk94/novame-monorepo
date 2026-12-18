# 独立 QA

## Monster QA

2026-12-15，独立 QA 从 389 单独应用 393，好友内容的 390–392 在 394 之后补齐。迁移 393 后仅在独立 QA 执行 [tame-together-unlimited.sql](tame-together-unlimited.sql)。脚本校验项目标记，默认不豁免任何人。只将专用匿名测试配对双方确认的 `burrow_pair_version_v1` 加入 `burrow_qa_private.tame_unlimited`。不复用个人测试号，不修改 PLUS、奖励、旧版入口及会话互斥。解绑后新关系需要另行授权。恢复默认次数时仅删除指定关系版本的豁免行，正常计数自动恢复，不删除聊天和结算。

2026-12-15，独立 QA 在 393 和测试配对豁免上应用 [394](../migrations/20261215000394_tame_reply_ideas.sql)。已核对项目标记、迁移记录和两位测试用户的豁免。部署仅涉及独立 `burrow-api-qa` 项目的 Monster Room 路由，未改变正式环境。

独立 Monster QA 包仅支持双机联机。两台测试机分别使用已配对的 QA 身份，覆盖安装保留登录信息。点选六个主题之一，确认 Ask for Some Love。左上角刷新只同步当前配对，不切换角色。接收方首次滑动累计 20 次有效命中后发送安慰，随后双方可在 Our chat 内滚动查看记录，点 Write a reply 原位输入。首次 Almost Tamed! 可选一句或自写。后续接收方点 Send More Love 可重新抽取温柔、俏皮、走心各一句，想自写时直接在 Our chat 输入。发起方底部仅保留 I Feel Better，结束后发起方看到按主题轮换的十句金句之一，接收方看到含发起方名字的感谢文案。结束后点 Back to Burrow 回到专用测试包的主题选择页，右上角问号旁的 History 可回看对话。退出保留本轮，发起方点 I Feel Better 才能重选。测试包内置脚本，不依赖 Metro。

2026-12-15，iPhone 12 与 iPhone 12 Pro 已覆盖安装 Monster QA 内置脚本 396。两机分别以不同测试身份启动，均已配对并同步到主题选择页。此次沿用 394 和 QA API，未更新正式环境。

2026-12-15，脚本 397 覆盖安装到上述两机，沿用原测试身份和 394。两端均恢复到已有的 waiting 会话，已验证启动、配对和同步。测试包中已核对 V3 的 60 条金句、1,800 条建议和 12 张透明 WebP。未清空会话或代替用户结束互动。

2026-12-15，脚本 398（Berry Moon）覆盖安装到上述两机。两端都已恢复到原有 waiting 会话并加载当前怪兽的两张图。12 Pro 首次网络请求失败，随后自动重连成功。已核对两端的配对、同步和启动状态，未代发消息或结束本轮。

2026-12-15，iPhone 12 与 iPhone 12 Pro 已逐台覆盖安装并启动脚本 399（字号层次与按钮外阴影）。两台均恢复到 Long Distance 的等待阶段，配对和同步正常，已确认 Nunito 粗体、常规体和当前怪兽的两张图加载成功。沿用原 QA 身份和会话，无服务端或正式环境更新。

2026-12-15，独立 QA 补齐 390–392，复核 389–394 的迁移摘要及 QA 测试配对例外。API 已切换到 `dpl_DkRGxzakBYfqz8WxxP5Z8hPCzb7Y`，保留四项 QA 排程。History 从第一条开始的改动随下次客户端更新生效，脚本 399 未包含该改动。

2026-12-18，Monster QA 脚本 472 已在 iPhone 12、12 Pro 覆盖安装并同步到选择页。保留原专用测试配对，已回读两端的无限发起资格。首次 20 次命中后，当前会话每条新消息触发一次受击动画。未代替用户发起新会话。

2026-12-18，Monster QA 脚本 477 已覆盖安装到两台手机。iPhone 12 使用 Ben，iPhone 12 Pro 使用 Kim，与 Gift QA 共用同一套头像和昵称，账号及配对保持独立。头像只随测试包提供，仅为指定测试配对版本启用。聊天收发消息时受击变形由 212 毫秒延长至 318 毫秒，火花和连续播放间隔由 285 毫秒延长至 428 毫秒。前 20 次滑动的时长和命中逻辑保持原样。这些改动仅在独立 Monster QA 生效。

## Gift QA 双机互送

2026-12-18，用户确认仅为两台新建的专用 QA 身份自动补足测试金币。iPhone 12 与 12 Pro 已安装独立内置脚本 473（`com.novame.qa.gift472`），使用全新配对，均已同步到 Sweet Spot。两个测试应用均不依赖 Metro。保留安装和登录数据，卸载后重新生成的匿名身份不继承配对或补币资格。

同日，两台设备覆盖安装脚本 474，保留原配对。独立 Gift QA 使用 React Navigation 的 `NavigationContainer`，没有挂载 Expo Router 根节点。重新生成独立包时，礼物相机的 `useFocusEffect` 也要从 `@react-navigation/native` 导入，避免选礼物后读取未初始化的 `navigationRef.current`。正式客户端沿用原路由。回归时需从真实选择页点 Continue，确认相机可预览、返回、重进，并检查拒绝权限后的相册入口。

脚本 475 沿用上述配对，iPhone 12 为 Ben，iPhone 12 Pro 为 Kim。昵称仅更新在独立 QA 的两个专用账号上。两张头像仅随独立 Gift QA 安装包提供，窗口按已验证的账号组合读取对方图片，未上传至头像存储。重新构建时需单独提供原图，勿加入正式客户端素材目录。

从窗口左上角礼物图标打开 Gift Room。接收方在窗口长按礼盒或 Press to open，播放后轻点退出，按先后顺序继续打开未读礼物。沿用窗口的 24 小时展示期限和历史入口。前台约每 4 秒同步，服务端保留每账号每小时 90 次上传请求的限流。

仅独立 QA 库为这两个身份各记入 1,000 测试金币。触发器 `public.studio_gifts` 上的 `qa_gift472_refill` 限定双方 ID 和本次关系版本。首次完成付费礼物、核对真实扣款流水后按原价写入 `qa_gift_refill` 流水，按礼物 ID 去重。没有调整商店、PLUS、正式钱包或其他关系。双向各两次发送、重复提交、读取、确认和打开已在 QA 数据库事务中预演并回滚，两台手机留给用户实测。

停用自动补币时仅在独立 QA 执行下列脚本。保留既有余额、流水和礼物。

```sql
begin;
do $$ begin
  if not exists (select 1 from burrow_qa_private.environment
    where project_ref='gutuvsmuyxspgeaqgajh' and purpose='qa') then
    raise exception 'Independent QA required';
  end if;
end $$;
drop trigger if exists qa_gift472_refill on public.studio_gifts;
drop function if exists burrow_qa_private.refill_gift472();
commit;
```

## Recap 后快速冒险

2026-12-14 起在已核验的独立 QA 项目运行 [adventure-20s.sql](adventure-20s.sql)。脚本校验私有环境标记，仅修改新开局的基础时长。Free 和 Plus 均为 20 秒，洛杉矶时间 2026-12-18 00:00 自动恢复。通过 `pnpm metro:qa` 加载配套的客户端预估。原每日次数和组队门槛不变，不会重置旧行程或补发奖励。

如需提前恢复，在副本中将 `enable_fast_start` 设为 `false` 并在同一个 QA 库运行，同时撤掉移动端 `adventure-duration.ts` 的临时预估分支并重载。回退不会修改已提交的截止时间。不得将此脚本放入公共迁移或正式部署。

## Touch QA 本地试录（2026-12-18）

独立安装包 `com.novame.qa.touch478` 在每台手机上单独运行。选择任一爱心，点按或揉动玩偶，或点 Squeeze、Bonk。点 Pause 后点顶部爱心预览，播放结束可 Replay，返回选择页可再录一次。每次试录最多 60 秒，触碰节拍只暂存在内存中，不使用账号、不发送、不扣减额度。此包无需运行下方 SQL。

## Touch Note 双机 QA

使用一套独立的 Burrow QA API 和 Supabase。QA Supabase 需要已初始化的 Burrow schema（至少包含 Touch Note 331、333）、公开产品种子数据、可用的 Auth、私有 Realtime 和照片存储。QA 使用独立账号与数据，API 的 Supabase URL、Anon Key、Service Role Key 均指向 QA。先确认两套后端可以分别登录；新建的空 Supabase 项目还不能直接运行此流程。不要用根目录已链接的生产数据库执行本目录 SQL。

## QA 管理员启用一次

在确认项目为 QA 的 Supabase SQL Editor 执行：

```sql
alter database postgres set burrow.environment = 'qa';
```

再运行同目录的 [touch-note-unlimited.sql](touch-note-unlimited.sql)。脚本核对数据库级标记和各额度表达式，原子地启用 QA 开关。普通生产迁移流程不会读取这个目录。确认 QA 中的开关值：

```sql
select value from public.app_config where key = 'qa_touch_note_unlimited';
```

## 在已有手机开发版里测试

在 `apps/mobile/scripts/.env.qa.local` 写入以下四项。旧工作区可将原有指向 QA 的 `apps/mobile/.env.development.local` 移到这里。该文件由 Git 忽略，仅在显式启动 QA 时加载。QA 公开密钥使用同一 Supabase 项目的 Publishable key，Service Role Key 只留在 QA API 服务端。

```dotenv
EXPO_PUBLIC_API_URL=https://burrow-api-qa.vercel.app
EXPO_PUBLIC_SUPABASE_URL=https://gutuvsmuyxspgeaqgajh.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=填入QA项目的PublishableKey
EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE=1
```

停止当前 Metro（Ctrl+C），再启动：

```zsh
cd /Users/nihao/Desktop/Github/novame
pnpm metro:qa
```

1. 两台已装开发版的手机重新连到这个 Metro，Reload。在 QA 环境创建两个新账号并配对。验收时用两个匹配码在 QA 的 `public.profiles` 查到账号，单凭新匹配码无法区分 QA 和正式环境。
2. 两边各给自己的 Plushie 加一张测试照片，并打开 Touch Note 以登记实时能力。
3. A 发完一条后，等上一条实时会话的 8 秒结算宽限结束，再发第二条。B 可测试实时接收、结束后回放及反向发送。所有 QA 配对自动适用。Free 每人仍只保留最新一条收到的记录，Plus 每人仍保留最新十条。
4. 需要同时验收系统推送时，确认 QA API 的 Expo 推送权限可向两台测试开发包使用的项目投递，并且两台设备已在 QA 注册推送及开启 Touch Note 通知。本地数据库测试不验证系统投递。

验证完后停止 QA Metro，运行 `pnpm metro:prod` 并在手机 Reload 连接正式环境。这个额度改动本身无需重建 App。

## iOS 沙盒支付

在独立的 Vercel 项目 `burrow-api-qa` 的 Production 环境配置 `BURROW_STORE_SANDBOX_ONLY=true`、`BURROW_COIN_PURCHASES_ENABLED=true` 和 `BURROW_COIN_PURCHASE_PLATFORMS=ios`。Apple 验单凭据 `APPLE_APP_ID`、`APPLE_IAP_KEY_ID`、`APPLE_IAP_ISSUER_ID` 和 `APPLE_IAP_PRIVATE_KEY` 通过 Vercel 服务端变量管理。部署候选应先验证 Apple Sandbox 鉴权、iOS 金币入口和正式环境凭据拒绝，再切换 QA 域名。

如果 QA 通过只恢复 schema 初始化，在启用金币入口前执行 [coin-wallet-policy.sql](coin-wallet-policy.sql) 补齐入账策略。该脚本只在标记为 QA 的数据库运行，不会重置已有生效时间。其后新验证的沙盒金币会进入可消费的 QA 房间钱包；旧隔离交易仍不自动补发。

手机继续使用连接 QA Metro 的开发包，用 Apple Sandbox 测试账号打开 StoreKit。验收金币时对照购买前后的 QA 钱包。验收 Monthly 和 Yearly 时分别使用允许购买该计划的 Sandbox 状态，以免把同一个订阅组的换档当成新激活。确认金币及订阅分别有服务端回执，再检查已到账金额及 Plus 权益。

首次完成沙盒交易可能将该 QA 账号归入 Sandbox 经济域。若要在购买后继续互测 Surprise、Adventure 组队和共享 Plus，确保两个 QA 账号都通过沙盒交易进入同一经济域。QA 支付配置不会自动更改已有账号的经济域。

## 在 QA 中恢复额度测试

```sql
update public.app_config set value = 'false' where key = 'qa_touch_note_unlimited';
```

下次刷新 Touch Note 时按原额度计算。QA 中已经发送的记录仍然计入原额度。将值改回 `true` 可再次启用不限次。
