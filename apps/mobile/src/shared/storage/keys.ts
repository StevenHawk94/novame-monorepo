import { deleteBurrowRoomPhotos, deleteOnboardingAvatar, deleteRecordDraftAudio, deleteSurpriseDraftFiles,deleteProfileAvatars } from './artifacts';
import { defineKey, definePrefixKey } from './registry';
/** Confirmed visual identity + immutable onboarding selection intent; no economy. */
export const kBunnyIdentity=defineKey('burrow_bunny_identity_v1','user');
export const kGrowthOpens = defineKey('burrow_growth_opens_v1', 'user');
export const kAdventureRulesSeen = defineKey('burrow_adventure_rules_seen_v1', 'user');
export const kAdventureNudges=defineKey('burrow_adventure_nudges_v1','user');
export const kTouchNotes=definePrefixKey('burrow_touch7:v1:','user');
export const kPlushieTouch=defineKey('burrow_plushie_touch_v1','user');
/** First vibration confirmation on this installation, isolated by account. */
export const kTouchVibrationVerified=defineKey('burrow_touch_vibration_verified_v1','user');
/** Account-owned preferences, prompt receipt and immutable pending saves. OS permission remains per device. */
export const kNotificationPreferences=defineKey('burrow_notification_preferences_v1','user');
/** Bounded encrypted pending-content acceleration only; never authorization. */
export const kMomentsArchive=definePrefixKey('burrow_moments_archive:v1:','user');
export const kNotificationContent=definePrefixKey('burrow_notification_content:v1:','user');
/** Small unread index survives a kill before the deferred full room snapshot. */
export const kBurrowNotificationIndex=defineKey('burrow_notification_index_v1','user');
/** Bounded account/pair-generation presentation receipts; never authorization. */
export const kPartnerConnectionPresented=defineKey('burrow_partner_connection_presented_v1','user');

/**
 * THE key manifest. Every MMKV key in the app, declared exactly once, with an
 * explicit scope. Nowhere else.
 * ===========================================================================
 *
 * Choosing a scope
 * ----------------
 *   'user'    The value describes the signed-in account: anything derived from
 *             an authenticated API call, anything the user typed, any counter
 *             about their behaviour.
 *
 *             WHEN IN DOUBT, CHOOSE THIS. Over-clearing costs one extra fetch.
 *             Under-clearing means user B reads user A's data.
 *
 *   'device'  The value describes this phone: notification schedule, the R2
 *             asset manifest, "have we already asked for a rating". Survives a
 *             user switch on purpose.
 *
 * How this list was established (2026-07)
 * ---------------------------------------
 * Not by reading the sign-out handler -- that handler was the bug. Every entry
 * below was derived from a scan of the real tree for string and template
 * literals, cross-checked against every storage read and write call site,
 * with three assertions:
 *
 *   - `iap.ts` never touches `storage`, so its six `novame.*` literals are App
 *     Store product IDs, not keys.
 *   - The two multi-line `storage.set(` calls (ai-consent.ts, record.tsx) pass
 *     the keys claimed here.
 *   - `novame_weekly_report:` has a getString and a set, and no remove anywhere
 *     in the repo. It leaks by construction.
 *
 * Before the registry, sign-out cleared 6 of these 31 keys. The 14 user-scoped
 * keys marked LEAKED below survived a user switch on a shared device.
 *
 * Retirement (Phase 2)
 * --------------------
 * Voice recording, the weekly report, Discover/Seek, and the 48-keyword card
 * system are all removed in v2.0. Their keys must NOT be deleted from this
 * file when their writers go away: users upgrading from 1.0.x still carry that
 * data on disk, and `clearScope()` is the only thing that will ever remove it.
 * Mark them clear-only, like `kLeaderboardLegacy` below.
 * ===========================================================================
 */

// ===========================================================================
// USER SCOPE (25) -- cleared on SIGNED_IN and on SIGNED_OUT
// ===========================================================================

// --- Authenticated API caches ---------------------------------------------

/** subscription.ts: STORAGE_KEY */
export const kSubscription = defineKey('novame_subscription', 'user');
/** Closed announcement IDs + retryable read acknowledgements, partitioned by user. */
export const kAnnouncementReads = definePrefixKey('burrow_announcement_reads:v1:', 'user');
export const kSurpriseDraft = defineKey('burrow_surprise_draft', 'user', { onClear: () => deleteSurpriseDraftFiles(true) });
export const kSurpriseHistory = definePrefixKey('burrow_surprise_history:v1:', 'user');
export const kSurpriseMedia = definePrefixKey('burrow_surprise_media:v2:', 'user');
export const kSurpriseOutbox = defineKey('burrow_surprise_outbox_v1', 'user', { onClear: () => deleteSurpriseDraftFiles(true) });
export const kCoinOperations = defineKey('burrow_coin_operations_v1','user');
/** Durable purchases must follow exactly the same sign-out policy as other monetary intents. */
export const kShopPurchases = defineKey('burrow.shop-purchases.v1','user');
export const kQuestProgress = defineKey('burrow_quest_progress_v1','user');
/** Gift IDs/replace intents only, partitioned again by account + pair epoch. */
export const kShopGiftClaims = definePrefixKey('burrow_shop_gift_claims:v1:','user');
/** First-use instructions; acknowledged separately from the paid-send draft. */
export const kSurpriseGuideSeen = defineKey('burrow_surprise_guide_seen_v1', 'user');
/** Completed games, isolated by account and relationship generation. */
export const kGameHistory = definePrefixKey('burrow_game_history:v1:', 'user');
/** Permanent check-circle progress/receipts only, never answers or prices. */
export const kGameProgress = definePrefixKey('burrow_game_progress:v1:', 'user');
export const kGameOverview = definePrefixKey('burrow_game_overview:v1:', 'user');
/** Local two-round answers/outbox; partitioned again by account and pair version. */
export const kGameLocal = defineKey('burrow_game_local_v1', 'user');
/** Prepared visit branches, frozen local progress and durable answer outbox. */
export const kFriendVisitLocal = defineKey('burrow_friend_visit_local_v3', 'user');

/** me-stats.ts: STORAGE_KEY */
export const kMeStats = defineKey('novame_me_stats', 'user');

/** Visit Master status cache (cache-first render, avoids the entry flash). */
export const kMasterState = defineKey('novame_master_state', 'user');

/** Selected Home scene + companion skin (personalization panel). */
export const kCosmetics = defineKey('novame_cosmetics', 'user');

/** Last-known bound email for the Connect Account screen (cache-first paint). */
export const kConnectedAccount = defineKey('burrow_connected_account', 'user');

/** Store-account country for seasonal Burrow art; refreshed without blocking UI. */
export const kBurrowStorefrontCountry = defineKey('burrow_storefront_country', 'user');

/** Public, store-localized coin prices; no account balance or server gate. */
export const kCoinStorePrices = defineKey('burrow_coin_store_prices_v1', 'device');

/** Clear-only legacy Focus voice state retained for upgrade cleanup. */
export const kFocusVoice = defineKey('burrow_focus_voice', 'user');

/** Cache-first Bunny Court catalog, active case and recent verdicts. */
export const kCourtLobby = defineKey('burrow_court_lobby_v1', 'user');

/** Cache-first Connection/Friends state: pairing, common items, insights. */
export const kPairingStatus = defineKey('burrow_pairing_status', 'user');
export const kCommonItems = defineKey('burrow_common_items', 'user');
export const kConnInsights = defineKey('burrow_conn_insights', 'user');
/** Latest Connection card already announced by the Home bunny, per pairing. */
export const kConnectionHomePrompt = defineKey('burrow_connection_home_prompt', 'user');

/** Clear-only legacy OTA items manifest; current items ship in the bundle. */
export const kRemoteItems = defineKey('burrow_remote_items', 'device');

/** Shared R2 video/scene manifest. Refreshed lazily with its own 6h TTL. */
export const kR2VideoManifest = defineKey('burrow_r2_video_manifest', 'device');

/** Tiny R2 content pointer checked fire-and-forget on every app launch. */
export const kContentVersions = defineKey('burrow_content_versions', 'device');

/** Latest companion bubble line from a reflection (shown on Home, then fades). */
export const kBubble = defineKey('novame_bubble', 'user');

/**
 * Retired pre-release split key. Keep registered so a dev build that wrote it
 * before the sequence moved into kBubble can still clear it safely.
 */
export const kBubbleSequence = defineKey('novame_bubble_sequence', 'user');

/** Cached Reflect Feed (My Logs), cache-first render. */
export const kReflectFeed = defineKey('novame_reflect_feed', 'user');

/** Durable settlement edits, replayed only for their owning UUID. Not a TTL cache. */
export const kReflectSettlement = definePrefixKey('burrow_reflect_settlement:', 'user');
/** Local memories and explicit Save retries. Account + pair scoped, cleared on logout. */
export const kBurrowMemoryLocal = definePrefixKey('burrow_memory_local:v1:', 'user');
export const kBurrowPhotoDrafts = definePrefixKey('burrow_photo_drafts:v1:', 'user');
export const kPlushiePhotoOutbox = definePrefixKey('plushie_photo_outbox:v1:', 'user');
export const kFramePhotoOutbox = definePrefixKey('frame_photo_outbox:v1:', 'user');
export const kLoveNoteOutbox = definePrefixKey('love_note_outbox:v1:', 'user');
export const kProfileAvatar = defineKey('profile_avatar:v1','user',{onClear:deleteProfileAvatars});
export const kAccountProfile = defineKey('account_profile:v1','user');
export const kAccountProfileEdits = defineKey('account_profile_edits:v1','user');
export const kBurrowSnapshot = defineKey('burrow_snapshot:v1', 'user');
export const kBurrowWallet = defineKey('burrow_wallet:v1', 'user');
/** Read identifiers only, never partner messages or voice content. */
export const kSharedPlusWelcome = definePrefixKey('burrow_shared_plus_welcome:v1:', 'user');
export const kBurrowAttention = definePrefixKey('burrow_attention:v1:', 'user');
export const kBurrowJournal = definePrefixKey('burrow_journal:v1:', 'user');
export const kJournalOutbox = definePrefixKey('burrow_journal_outbox:v2:', 'user');
export const kBurrowTextDrafts = definePrefixKey('burrow_text_drafts:v1:', 'user');
/** Ordered, locally acknowledged Adventure Save/Start intents. */
export const kAdventureJournalJobs = defineKey('burrow_adventure_journal_jobs_v1', 'user');
export const kBurrowActionKeys = defineKey('burrow_action_keys:v1', 'user');
/** Small durable room intents; wire keys survive timeouts and process death. */
export const kBurrowRoomEdits = definePrefixKey('burrow_room_edits:v1:', 'user');
/** Legacy shared intents stay archived; never reinterpret them as personal charges. */
export const kPersonalRoomEdits = definePrefixKey('burrow_personal_room_edits:v2:', 'user');
/** Pending Toy input receipts belong to the account; never survive sign-out. */
export const kToyInputBatches = defineKey('burrow:toy-input-batches:v2', 'user');
/** Ordered adventure receipts; clicks never grant inventory themselves. */
export const kAdventureDelivery = defineKey('burrow_adventure_delivery:v1', 'user');
/** Completion cadence and deduplication receipts, never inventory or rewards. */
export const kAdventurePaywall = definePrefixKey('burrow_adventure_paywall:v1:', 'user');
export const kBurrowMusicMuted = defineKey('burrow_music_muted:v1', 'device');
export const kInteractionPreferences = defineKey('burrow_interaction_preferences:v1', 'device');
export const kStorageMigrated = defineKey('burrow_storage_migrated:v1', 'device');
/** Supabase owns these encrypted credentials, not feature cache clearing. */
export const kAuthStorage = definePrefixKey('burrow_auth:', 'device');
/** Persistent private frame/Toy photo paths, invalidated by photo version. */
export const kBurrowRoomPhotoCache = defineKey('burrow_room_photo_cache:v1', 'user', { onClear: deleteBurrowRoomPhotos });
/** Last displayed versions only; bytes remain in the one private photo cache. */
export const kBurrowRoomPhotoDisplay = defineKey('burrow_room_photo_display:v1', 'user');
/** Frame History metadata only; private bytes remain in the shared room cache.
 * Exact actor/partner/pair scope is checked again before displaying the index. */
export const kBurrowFrameHistory = defineKey('burrow_frame_history:v1', 'user');

/** Tap Your Day names/groups are private, UUID-scoped local preferences. */
export const kCustomTapItems = definePrefixKey('custom-tap-items:v1:', 'user');
/** Approved local-only optional choices. Legacy preferences remain untouched. */
export const kLocalTapItems = definePrefixKey('local-tap-items:v4:', 'user');

/** Public admin-reviewed matching rules, versioned by catalog, shared by accounts. */
// Retired cache tombstone: keep registered for older installations, never read.
export const kReviewedItemRules = definePrefixKey('reviewed-item-rules:', 'device');

/** Clovers balance + unlocked cosmetics (cache-first). */
export const kCosmeticUnlocks = defineKey('novame_cosmetic_unlocks', 'user');

/** Active quest plan status (cache-first). */
export const kQuestStatus = defineKey('novame_quest_status', 'user');

/** Successful Custom Goal candidates, mirrored from the server's 24h cache. */
export const kQuestCustomGeneration = defineKey('burrow_quest_custom_generation', 'user');

/** character-state.ts: STORAGE_KEY */
export const kCharacterState = defineKey('novame_character_state', 'user');

/** wisdom-center-api.ts: WISDOM_CENTER_STORAGE_KEY */
export const kWisdomCenter = defineKey('novame_wisdom_center', 'user');

/** LEAKED. wisdoms-api.ts: WISDOMS_STORAGE_KEY -- the user's own entries. */
export const kWisdomLogs = defineKey('novame_wisdom_logs', 'user');

/** LEAKED. user-stats-api.ts: USER_STATS_STORAGE_KEY -- word counts, keywords. */
export const kUserStats = defineKey('novame_user_stats', 'user');

/** LEAKED. daily-tasks-api.ts: DAILY_TASKS_STORAGE_KEY */
export const kDailyTasks = defineKey('novame_daily_tasks', 'user');

/**
 * LEAKED. keyword-detail-cache.ts: PREFIX, read as `PREFIX + slug`.
 *
 * The name says artwork; the value is `WisdomLog[]` -- the user's own journal
 * entries filtered by keyword. Nothing about this key is user-agnostic.
 */
export const kKeywordDetail = definePrefixKey('novame_kwdetail:', 'user');

/**
 * LEAKED, and the one the literal scan missed on the first pass.
 *
 * wisdom-center-api.ts: `weeklyReportCacheKey(weekStart)` builds it with a
 * template literal, so a scan for quoted strings never saw it. It has a
 * getString (:412) and a set (:425) and no remove anywhere in the repo, while
 * its neighbour WISDOM_CENTER_STORAGE_KEY is cleared in three places. The
 * value is the user's AI-generated weekly report.
 */
export const kWeeklyReport = definePrefixKey('novame_weekly_report:', 'user');

/**
 * Clear-only since v2.0: the leaderboard feature was removed (design drops
 * the Home trophy entry; leaderboard-api.ts deleted). Installs that used it
 * still carry the cache on disk, so the key stays registered for clearScope,
 * per the Retirement policy above.
 */
export const kLeaderboard = defineKey('novame_leaderboard_v2', 'user');

/**
 * Clear-only. Never written by current code: leaderboard-api.ts:71 records that
 * the key was renamed to `_v2` so stale caches would be ignored. Ignored, but
 * not deleted -- every install that predates the rename still carries it.
 * Registered so `clearScope` collects it and `assertAllKeysRegistered` stays
 * quiet.
 */
export const kLeaderboardLegacy = defineKey('novame_leaderboard', 'user');

/**
 * LEAKED. seek-cards-cache.ts: PREFIX, read as `keyFor(questionId, userId)`.
 * The userId is baked into the suffix, so a switch orphans rather than leaks --
 * but it is still the previous account's data sitting on the disk.
 */
export const kSeekCards = definePrefixKey('novame_seek_cards_', 'user');

// --- Drafts: the incident --------------------------------------------------

/**
 * LEAKED, AND THE ONE THAT MATTERED.
 *
 * record-draft.ts: META_KEY. The value is `{ audioUri, durationSec, ... }`
 * where audioUri points at `documentDirectory/novame_record_draft.m4a` -- an
 * unpublished voice recording. User B signing in on the same phone was offered
 * user A's recording to resume and publish.
 *
 * `onClear` deletes the audio file, not merely the pointer.
 */
export const kRecordDraft = defineKey('novame_record_draft', 'user', {
  onClear: deleteRecordDraftAudio,
});

/** LEAKED. record.tsx:1944,2829,2834,2836 -- unpublished typed text. */
export const kRecordTypedDraft = defineKey('novame_record_typed_draft', 'user');

/** LEAKED. record.tsx:1928 (multi-line set) -- AI line about A's last entry. */
export const kLastPublishMessage = defineKey('novame_last_publish_message', 'user');

// --- Consent and entitlement -----------------------------------------------

/**
 * LEAKED. ai-consent.ts: STORAGE_KEY.
 *
 * `hasAiConsented()` reads this synchronously before any AI-touching flow
 * opens. A new user could pass that gate on the previous user's consent, in
 * the window before `fetchCharacterState` overwrote it from the server.
 * Bounded, and it self-heals -- but it is a consent record. Treat it as one.
 */
export const kAiConsent = defineKey('novame.ai_consent', 'user');

/**
 * LEAKED. quota-flag.ts: KEY.
 *
 * The ONLY native-boolean key in the app: `storage.set(KEY, true)` +
 * `storage.getBoolean(KEY)`. Every other key is a string. (Repo-wide,
 * getBoolean appears once; getString 32 times; getNumber never.)
 *
 * Phase 0 does not touch reads, so this does not matter yet. Phase 1's typed
 * accessors MUST dispatch on the stored primitive, or `getString` on this key
 * returns undefined and the local paywall short-circuit silently dies.
 */
export const kQuotaExhausted = defineKey('novame_quota_exhausted', 'user');

// --- Behaviour counters ----------------------------------------------------

/** LEAKED. publish-count.ts: PUBLISH_COUNT_KEY. */
export const kPublishCount = defineKey('novame_publish_count', 'user');

/** Lifetime claimed reflections used only for the Free reflection paywall cadence. */
export const kReflectionPaywallCount = defineKey('burrow_reflection_paywall_count', 'user');

/** The next alternating post-Reflect Plus paywall variant: '1' or '2'. */
export const kReflectionPaywallNextVariant = defineKey('burrow_reflection_paywall_next_variant', 'user');

/** LEAKED. task-completion-count.ts: TASK_COMPLETION_COUNT_KEY. */
export const kTaskCompletionCount = defineKey('novame_task_completion_count', 'user');

/**
 * LEAKED. (tabs)/index.tsx: WR_DOT_SEEN_KEY.
 * Despite the name, the value is a fingerprint string, not a boolean.
 */
export const kWeeklyReportDotSeen = defineKey('novame_wr_dot_seen', 'user');

/** LEAKED. (tabs)/index.tsx: WR_DOT_CHECKED_DATE_KEY -- a yyyy-mm-dd string. */
export const kWeeklyReportDotCheckedDate = defineKey('novame_wr_dot_checked_date', 'user');

/** LEAKED. notification-settings.ts: PROMPTED_AFTER_PURCHASE_KEY. */
export const kNotifPromptedAfterPurchase = defineKey(
  'novame_notif_prompted_after_purchase',
  'user',
);

// --- Forms and flows -------------------------------------------------------

/**
 * onboarding.ts: STORAGE_KEY. 'preauth', not 'user'.
 *
 * The 11-step flow runs before sign-in, so at SIGNED_IN this blob belongs to
 * the person who just typed it. Clearing it there is not hygiene, it is data
 * loss: `syncOnboardingIfPending` (onboarding.ts:216) reads MMKV on its first
 * synchronous line and returns early when `pendingSync` is false, so the
 * aspire words and companion name never reach the server.
 *
 * At SIGNED_OUT the same blob belongs to the departing user, and goes.
 *
 * Also removed by (auth)/sign-in.tsx:111 -- a dev-only "replay onboarding"
 * button, unrelated to auth lifecycle.
 */
export const kOnboardingState = defineKey('novame_onboarding_state', 'preauth');

/** Cropped profile photo queued before or during anonymous account creation. */
export const kOnboardingAvatarUpload = defineKey(
  'burrow_onboarding_avatar_upload_v1',
  'preauth',
  { onClear: deleteOnboardingAvatar },
);

/**
 * Fresh-onboarding handoff for the one-time feature walkthroughs. This is
 * written before the user reaches authenticated screens, then promoted into
 * the user-scoped state on the first real feature visit. Existing users never
 * receive this marker, so an app update cannot unexpectedly replay guides.
 */
export const kFeatureGuidesPending = defineKey('burrow_feature_guides_pending', 'preauth');

/** One-time feature walkthrough completion state for the signed-in account. */
export const kFeatureGuideState = defineKey('burrow_feature_guide_state', 'user');

/** Fresh onboarding → first Home only. Survives its auth handoff, clears on sign-out. */
export const kHomeRoomGuide = defineKey('burrow_home_room_guide_v1', 'preauth');

/** Partner id whose first visible Reflect bubble guide has been acknowledged. */
export const kFirstPartnerReflectGuide = defineKey(
  'burrow_first_partner_reflect_guide',
  'user',
);

/** Reflect ids waiting to offer the partner-triggered Real-Time Insight paywall. */
export const kPartnerReflectPaywallQueue = defineKey(
  'burrow_partner_reflect_paywall_queue_v1',
  'user',
);

/** Content claimed from the server for the currently presented paywall. */
export const kPartnerReflectPaywallAssignment = defineKey(
  'burrow_partner_reflect_paywall_assignment_v1',
  'user',
);

/** Whether the pre-auth onboarding intro has been seen on THIS phone. Device
 *  scope, not user/preauth: it must survive sign-out so a returning user goes
 *  straight to sign-in, never re-watches the intro (C4 decision B). Set true
 *  when onboarding reaches sign-in; read by app/index.tsx to route a
 *  session-less launch to onboarding (unseen) vs sign-in (seen). */
export const kOnboardingIntroSeen = defineKey('novame_onboarding_intro_seen', 'device');
/** A content-free first-Home handoff flag; survives optional account linking. */
export const kOnboardingAnnouncementPending = defineKey('burrow_onboarding_announcement_pending', 'device');

/** Ads funnel deduplication. No user content or identity is stored. */
export const kMetaFirstLaunchLogged = defineKey('burrow_meta_first_launch_logged', 'device');
export const kMetaOnboardingCompletedLogged = defineKey(
  'burrow_meta_onboarding_completed_logged',
  'device',
);
export const kMetaFirstReflectLogged = definePrefixKey(
  'burrow_meta_first_reflect_logged:',
  'device',
);
export const kTikTokOnboardingCompletedLogged = defineKey(
  'burrow_tiktok_onboarding_completed_logged',
  'device',
);
export const kTikTokRegistrationLogged = definePrefixKey(
  'burrow_tiktok_registration_logged:',
  'device',
);
/** Legacy Meta-only choice retained so upgrades can clear it safely. */
export const kMetaPrivacyChoice = defineKey('burrow_meta_privacy_choice', 'device');
/** EEA/UK ads-measurement choice covering the currently disclosed partners. */
export const kAdsPrivacyChoice = defineKey('burrow_ads_privacy_choice_v2', 'device');

/**
 * shipping-form.tsx: STORAGE_KEY. Read by order-history.tsx:122.
 *
 * 'user', not 'preauth': the address is typed after sign-in, inside the
 * checkout flow. The old SIGNED_IN handler preserved it on the grounds that it
 * "doesn't affect any auth-gated UI" -- but it is the previous user's home
 * address, and it renders straight into the next user's shipping form.
 */
export const kShipping = defineKey('novame.shipping', 'user');

/**
 * LEAKED. cache-refresh-all.ts: LAST_REFRESH_KEY.
 *
 * User-scoped on purpose: clearing it means the first foreground tick after a
 * sign-in refreshes everything for the new account, rather than trusting the
 * previous user's freshness stamp.
 */
export const kLastGlobalRefreshMs = defineKey('novame_last_global_refresh_ms', 'user');

/** reflect.tsx: today's reflect count + last submission snapshot (server
 *  authority -- a read-only shadow of what /api/reflect returned, refreshed
 *  from the response, never computed locally). Shape: { date, reflectsToday,
 *  lastSnapshot }. Stale cache only mis-renders briefly; the RPC's daily gate
 *  is the real limit. */
export const kReflectState = defineKey('novame_reflect_state', 'user');

// Reflect 右上角双开关的"记住上次选择"（2026-07-23 需求）：
// { visibleToFriend: boolean, shareToBox: boolean }
export const kReflectShareDefaults = defineKey('novame_reflect_share_defaults', 'user');

// Friends tab caches (2026-07-24 全局缓存优先): status + Messages feed, so
// the tab renders instantly from the last visit while revalidating.
export const kFriendsStatus = defineKey('novame_friends_status', 'user');
/** Stable personal code, independent of the current relationship cache. */
export const kPartnerInviteCode = defineKey('burrow_partner_invite_code_v1', 'user');
/** Confirmed Release quota/progress; never grants rewards locally. */
export const kReleaseRoomStatus = defineKey('burrow_release_status_v1', 'user');
export const kFriendsFeed = defineKey('novame_friends_feed', 'user');

// Guided Prompts (流程2) — the user's chosen reflect categories (3-20 keys).
// First run shows the chooser; afterwards the flow jumps straight to the
// prompt pages, editable via the pages' Edit button.
export const kGuidedCategories = defineKey('novame_guided_categories', 'user');

/** Guided Prompt items explicitly selected in successful reflections. */
export const kGuidedFavoriteItems = defineKey('burrow_guided_favorite_items', 'user');

/** quiet-wins.tsx: whether Quiet Wins was completed today, so the Home entry
 *  can hide once done and reappear next day. Shape: { date, done }. A read-only
 *  shadow of the server's once-per-day gate; a stale cache at worst shows the
 *  entry an extra time, which the RPC then rejects. */
export const kQuietWinsState = defineKey('novame_quiet_wins_state', 'user');

/** Small Wins feedback version cursors, keyed by selection range or single item
 * id. Each bank advances independently and loops naturally. */
export const kQuietWinsFeedbackSequence = defineKey(
  'burrow_quiet_wins_feedback_sequence',
  'user',
);

/** new-lens.tsx: today's completion flag + the pre-fetched next card per theme.
 *  Shape: { date, done, nextCards: { [theme]: card } }. The done flag hides the
 *  Home entry once used (resets next day); nextCards is the "cache the next card
 *  on completion" so tomorrow's open is instant, falling back to a fetch if a
 *  card was edited away. A read-only shadow of the server's gate and cursor. */
export const kNewLensState = defineKey('novame_new_lens_state', 'user');

/** true-north.tsx: this week's completion + rankings for the reveal and the
 *  previous-result comparison. Shape: { weekKey, doneThisWeek,
 *  thisWeekRanking, lastRanking, nextAvailableAt }. A read-only shadow of
 *  kit_completions; the rolling seven-day gate stays
 *  server-side. */
export const kTrueNorthState = defineKey('novame_true_north_state', 'user');

/** Bags tab: collected items + their memories, cached for instant render.
 *  Display info (name, emoji, rarity) is derived from the shared dictionary by
 *  item_id, not stored here. */
export const kBagsState = defineKey('novame_bags_state', 'user');

/** Memories tab cache-first snapshots for the paired person's collection and
 * the pair-owned Ours box. Both include the partner id so a changed pairing
 * can never render the previous person's data. */
export const kTheirBagsState = defineKey('burrow_their_bags_state', 'user');
export const kSharedBoxState = defineKey('burrow_shared_box_state', 'user');

/** Skills tab: lessons learned, cached for instant render. source 'self' vs
 *  'friend' split client-side. */
export const kSkillsState = defineKey('novame_skills_state', 'user');

/** Tame Enemy daily done flag (local, like New Lens): { date, done }. Server
 *  kit_completions is authoritative, but the sheet reads this synchronously to
 *  drop the daily Kit once tamed. */
export const kTameEnemyState = defineKey('novame_tame_enemy_state', 'user');

/** Home memory bubbles: { date, popped: string[] } — which of today's friend
 *  item bubbles were already popped, so they stay gone across app restarts.
 *  Selection itself is recomputed deterministically (see home-bubbles.ts);
 *  only the popped set needs persistence. Currency for popping arrives with
 *  the P1 economy rework — until then popping is purely visual, so a lost
 *  flag costs nothing but a replayed animation. */
export const kHomeBubblesState = defineKey('novame_home_bubbles_state', 'user');

// ===========================================================================
// DEVICE SCOPE (6) -- survives a user switch, deliberately
// ===========================================================================

/**
 * app-config-api.ts: STORAGE_KEY. Pricing and unlock thresholds are app-wide,
 * not account-wide. The old sign-out handler cleared this; that was a needless
 * refetch on every sign-out, not a fix.
 */
export const kAppConfig = defineKey('novame_app_config', 'device');

/** notification-settings.ts: STORAGE_KEY. The reminder schedule for THIS phone. */
export const kNotificationSettings = defineKey('novame_notification_settings', 'device');

/**
 * rating-prompt.ts: KEY_LAST_PROMPT_AT / KEY_USER_EXPRESSED.
 *
 * Apple rate-limits `requestReview` per device. Tracking it per account would
 * let a user switch "reset" a limit they cannot actually reset -- we would
 * simply call an API that silently does nothing.
 */
export const kRatingPromptLastAt = defineKey('novame_rating_prompt_last_at', 'device');
export const kRatingPromptUserExpressed = defineKey(
  'novame_rating_prompt_user_expressed',
  'device',
);
/** Successful Reflect claims on this device, used only for official store-review cadence. */
export const kRatingReflectClaimCount = defineKey('novame_rating_reflect_claim_count', 'device');
/** Account-owned successful engagement receipts and one coalesced review opportunity. */
export const kOfficialRatingMilestones = definePrefixKey('burrow_official_rating_milestones:v1:', 'user');

/** asset-cache.ts: user-agnostic R2 Outfits/Maps runtime catalog. */
export const kAssetManifest = defineKey('asset-manifest:cached', 'device');
/** asset-cache.ts: independent six-hour freshness timestamp for the R2 manifest. */
export const kAssetManifestFetchedAt = defineKey('asset-manifest:fetched-at', 'device');

/** Android file-only P0 cache: immutable R2 URL -> verified local file URI. */
export const kAndroidR2FileIndex = defineKey('android-r2-p0:file-index:v1', 'device');

/** Immutable remote Item overlay selected by content-version.itemsVersion. */
export const kRemoteItemManifest = defineKey('remote-item-manifest:v1', 'device');

/**
 * seek-questions-cache.ts: STORAGE_KEY_PREFIX, read as `keyForFilter(filter)`.
 * The public Seek feed. No userId in the key, no user data in the value.
 */
export const kSeekQuestions = definePrefixKey('novame_seek_questions:', 'device');

/** outfits.ts: cached outfit catalog from the R2 video-manifest (user-agnostic). */
export const kOutfitCatalog = defineKey('novame_outfit_catalog', 'device');

/** outfits.ts: which outfit this account has equipped (mirrors kCosmetics skins). */
export const kEquippedOutfit = defineKey('novame_equipped_outfit', 'user');
/** Pair-bound complete touch draft and introductory acknowledgement. */
export const kPlushieTouchDraft = defineKey('burrow_plushie_touch_draft_v1', 'user');
/** Active-time recording, bound to actor/partner/pair/toy/photo. */
export const kPlushieTouchRecording = defineKey('burrow_plushie_touch_recording_v1', 'user');
export const kLiveTouchSender = defineKey('burrow_touch_live_sender_v6', 'user');
export const kPlushieTouchGuide = defineKey('burrow_plushie_touch_guide_v1', 'user');
/** Gym Bro appearance selection, cleared with the owning session. */
export const kGymBroSkinTone = defineKey('burrow_gym_bro_skin_tone_v1', 'user');
export const kPlushieSkinTones = defineKey('burrow_plushie_skin_tones_v1', 'user');
export const kPlushieOwnerSkinTone = definePrefixKey('burrow_plushie_skin_tone_v3:', 'user');
export const kPlushieSkinTone = defineKey('burrow_plushie_skin_tone_v2', 'user');

/** scenes.ts: cached scene catalog from the R2 video-manifest (user-agnostic). */
export const kSceneCatalog = defineKey('novame_scene_catalog', 'device');

/** tame-enemy-api.ts: cached tame status (monsters + points), cache-first open. */
export const kTameStatus = defineKey('novame_tame_status', 'user');

export const kDoodleHistory = defineKey('burrow_doodle_history:v1', 'user');
export const kDoodleWork = definePrefixKey('burrow_doodle_work:v1:', 'user');
export const kDoodleArchiveIndex = definePrefixKey('burrow_doodle_archive_index:v3:', 'user');
export const kDoodleArchiveWork = definePrefixKey('burrow_doodle_archive_work:v3:', 'user');
export const kDoodleSaved = defineKey('burrow_doodle_saved:v2', 'user');
export const kDoodleOutbox = defineKey('burrow_doodle_outbox:v1', 'user');
export const kDoodlePen = definePrefixKey('burrow_doodle_pen:v1:', 'user');
export const kDoodleDraft = definePrefixKey('burrow_doodle_draft:v1:', 'user');
export const kDoodleFinished = definePrefixKey('burrow_doodle_finished:v1:', 'user');
export const kDoodleDraftPhoto = definePrefixKey('burrow_doodle_draft_photo:v1:', 'user');

export const kDateIdeas = defineKey('burrow_date_ideas:v1', 'user');

export const kJournalPhotoDevice = defineKey('burrow_journal_photo_device:v1', 'device');
export const kMomentsVisibility = definePrefixKey('burrow_moments_visibility:v1:', 'user');
export const kEmotionJar = definePrefixKey('burrow_emotion_jar:v1:', 'user');

export const kAvatarPickerOwner = definePrefixKey('burrow_intro_avatar_picker_v1:', 'user');
export const kOnboardingGifts = definePrefixKey('burrow_onboarding_gifts_v1:', 'user');
export const kRelationshipAnniversary = definePrefixKey('burrow_anniversary_pending_v1:', 'user');

export const kStudioGiftArchive=definePrefixKey('studio_gift_archive_v1:', 'user');
export const kStudioGiftDevice=defineKey('studio_gift_device_v1','device');

/** Private Gallery manifests and recoverable batch intents, keyed by the signed-in account. */
export const kGallery = definePrefixKey('burrow_gallery:v1:', 'user');

export const kTameTogether = definePrefixKey('burrow_tame_together:v1:', 'user');
export const kPressPass = defineKey('burrow_press_pass:v1', 'user');
export const kPressPassHistory = defineKey('burrow_press_pass_history:v1', 'user');
