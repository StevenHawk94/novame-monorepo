# Bundled Shop catalog

`burrow-shop-products.json` is the only authoring source for product identity,
name, category, artwork, render geometry, lifecycle and initial seed settings.
Artwork remains in the native App bundle. There is no product CDN, runtime image
manifest download or startup download of the Shop catalog.

## Editing products

- Add: allocate a new permanent `id`, add local artwork and complete its manifest
  entry. Prefer a descriptive UUID-based ID; never derive identity from an array
  index, filename, price or current display order.
- Rename or replace artwork: edit the existing entry, retaining its ID. The
  generator hashes actual bytes, detecting a file replaced at the same path.
  Update visible/photo bounds when its shape changes. Surprise face geometry is
  recalculated automatically from changed image bytes.
- Product descriptions may be empty. The two retired development descriptions
  (`Replaceable artwork. Fixed-slot room decoration.` and
  `Replaceable catalog content used to validate purchase, gifting and decoration.`)
  are rejected by catalog validation. Their removal does not authorize rewriting
  normal descriptions, changing product settings, or publishing the full catalog.
- Remove from sale: set `status` to `retired`. Keep the entry and artwork because
  purchases, loadouts, gifts, rewards and histories can still reference it.
  `draft` entries are not offers or Adventure candidates.
  Exception approved 2026-10-26: the 28 test-era Dresser/Wallpaper entries marked
  `retiredArtRemoved` in the identity ledger have no bundled art/thumbnail or
  Admin preview. Their IDs and financial/history records remain; historical
  artwork renders empty, including stale cached ordinals. This is a bounded
  exception, not permission to delete artwork for other retired products.
- Do not edit generated registries, Admin previews, historical migrations or the
  append-only identity ledger to perform routine product updates.
- `node tools/refresh-shop-art.cjs --apply` reconciles the Dresser/Wallpaper
  authoring folders using explicit same-name/default matching. It allocates a
  UUID for each new style, archives verified old bytes for retired ownership,
  updates alpha bounds and rebuilds Wallpaper thumbnails. Missing old art must
  match the prior release fingerprint before it can be archived from Git.
  Existing compatibility ordinals are retained; new ones are appended, not reused.
- The 2026-10-30 authoring folders are `room decoration/cabinets` and
  `room decoration/plushie`; Plushie artwork bytes are unchanged. The approved
  Cabinets/Light String refresh uses the existing `refresh` helper with an
  explicit two-directory scope, `price:200` and `resetPrices:true`; do not run
  the default Wallpaper scope as part of it. Same-name/default IDs remain,
  75 new styles have UUID IDs, and 29 missing old styles retain verified
  historical artwork after retirement. Unlike the earlier 28 removed-art
  exceptions, these newly retired previews remain available in the archive.
  Both starters remain free; other current styles are 200/non-Plus. Approval
  is in `approvals/shop-art-refresh-2026-10-30.json`. Guarded migration 293
  publishes this narrow delta and capability set without invoking the broad
  publication RPC or rerolling any Adventure reservations. Existing Admin
  edits after the captured review baseline abort the entire batch.
- A new game also needs its real questions in the existing game-content source.
  The pipeline cannot invent questions. A new render category is a feature
  change, not a routine product addition.

Run `pnpm catalog:prepare` once. It validates IDs and local files and generates:

1. Permanent-ID mobile artwork, compatibility registries, outfit layers, game
   icons, Surprise frames, face geometry and send whitelists.
2. Admin previews/product mappings and game question details.
3. API bundle-capability index and one transactional publication SQL artifact.

`pnpm catalog:check` rejects missing art, stale outputs, deleted/reused IDs and
unexpected geometry. API builds and supported local EAS commands also check it.
Admin authoring builds run the same sync. Legacy art/service generation commands
now delegate here instead of assigning IDs or rewriting applied migrations.

## Approved Plushie refresh (2026-11-07)

45 current styles use offline-normalized 512×512 transparent canvases with a shared top line and `surfaceAnchor: [256,416]`. Keep original aspect ratios and costume whites; only clean the enclosed face window and its connected near-white seam. The common Home/Partner/Decorate renderer anchors the mid-leg point to the cabinet top. Rebuild face masks whenever the artwork changes.

Same-name/default styles retain 22 permanent IDs; 23 new styles receive UUID IDs. Archive verified original bytes for 11 missing styles and retain their identities/history. Pink Bunny remains free; other active Plushies seed at 200. Existing Plus/tradability are preserved and new styles are non-Plus. The approval and frozen pre-refresh fixtures protect all other categories and published support sets. Limited migration 315 updates only Plushie presentation/prices and adds the precise new capability set; never run broad catalog publication for this refresh. Client artwork requires Reload/new binary; API/Admin deployment cannot change an installed App bundle.

## Publication and compatibility

This prepares one catalog publication, not an unapproved production deployment.
After approval: apply migration 259 once, deploy matching API/Admin artifacts,
release the supporting App, then execute `generated/shop-catalog-release.sql`.
Keep the existing minimum-App-version/force-update release policy. Never publish
an unsupported product first and expect an old bundle to download its image.

Publication updates presentation/status atomically, preserving existing Admin
prices, Plus flags, tradability, ownership and receipts. `seed` settings apply
only to newly inserted rows. It does not advance the global content revision.

The 2026-10-28 development-copy cleanup clears only the two exact descriptions
above on 12 existing products. Other descriptions and all product settings stay
unchanged. Its generated catalog hash is a local release candidate, not a live
registration: before using that candidate against production, obtain approval
for the exact client-support registration and a conditional description-only
data update. Do not run full catalog publication just to remove this copy; it
can also refresh unstarted Adventure reservations. Production data and API
capability publication are separate from preparing these generated files.

The approved 2026-10-28 itemized pricing update is a scoped exception to ordinary
seed-only maintenance: migration 283 changes the reviewed live price/Plus values
and registers the exact new capability set, without running the publication RPC
or refreshing Adventure reservations. Approval evidence lives in
`approvals/pricing-2026-10-28.json`; it is not a runtime offer source. The original
suggested ratios are superseded by the user's final cells. See
`docs/burrow-shop-pricing.md` for sorting, quote and release/compatibility details.

The 2026-10-29 copy audit incorrectly classified the decor product Rabbit Carrots
(`burrow_kettle_01_07`) as currency. After clarification, the user explicitly
withdrew that rename. Keep all product names and other catalog fields unchanged;
currency wording fixes do not authorize renaming carrot-themed merchandise.
The unshipped `68b83c91…` capability entry and local candidate migration 290 were
removed. The generated release remains the existing `5acf169b…` with its original
support sets; no catalog publication or production title update is required for
this copy review. The original workbook decision and subsequent clarification
are both preserved in `approvals/copy-review-2026-10-29.json`.

The App reports a capability key for its sorted, renderable permanent product IDs.
The generator reuses an existing key for the same IDs, and preserves all older
keys. App version, price, text and artwork changes keep the same capability when
the renderable set is unchanged. Artwork hashes are still verified separately.
Metro defaults to the published key in `shop-metro-release.json`. Set
`EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE=1` on a dev client to test against an API
and database that already support the candidate. Once live, advance the Metro
key and regenerate. Both production EAS commands and the cloud pre-install hook
require the deployed API and its database to verify the exact archived set before
building. Keep the local API production preflight as a separate deploy check.
The legacy full-publication SQL retains its separate immutable snapshot key for
the existing publication/rollback RPC. Its key includes the Adventure treasure
category policy. Routine updates use scoped migrations.

Missing/unknown hashes use the frozen legacy capability list. Shop offers and new Adventure
treasure candidates are filtered by supported IDs. Since repair 262, retired
products are not supplemented into the active catalog or offered for placement,
including owned products. Historical inventory/receipts remain untouched; old
equipped art falls back to the current default. Normal authoring is updates and
new additions, not retirement. A binary update is
still required to see replaced image bytes. Existing gift-notification readiness
checks continue to withhold any gift whose art is absent from that bundle.

Migration 348 makes Vases eligible for new Adventure chests and excludes
Flowers. Outfits, Wallpapers, Plushies, Games and Surprises remain excluded.
An eligible item must be active, paid, non-Plus, non-starter, supported by
the requesting bundle and available to that player. The 50/100-coin tickets
and the 100-coin fallback still apply. Migration 348 preserves all existing
chest and friend reservations. The legacy full-publication RPC separately
retains its rule of refreshing only unstarted chest reservations.

## Purchase checkout (262)

Room edits journal only changed slots and their approved quotes. The scoped
`purchase_room_changes_v1` transaction purchases missing items and updates those
slots atomically, retaining the partner's latest other slots. Obsolete hidden
default slots never enter the financial payload. Old full-room commands remain
supported, with invisible legacy slots removed at the API boundary.

Self purchases and gifts use an independent durable debit queue and scoped
receipt. Local acceptance reserves coins, projects self ownership and displays
the acknowledgement immediately. Background retries reuse the exact intent/key;
they never invent confirmed currency or delivery. Definitive rejection clears
only the corresponding projection. A dependent equip waits for its purchase or
gift receipt; it cannot silently buy an unconfirmed item with a zero quote.
Receipt replay cannot equip an obsolete design, change recipient, or debit twice.
Wallet `spends` keys reconcile pending reservations after lost responses.

Regression entry points: `tools/test-shop-checkout262-api.cjs`,
`tools/test-room-edit-store.cjs`, `tools/test-room-edit-queue.cjs`, and isolated
`tools/test-shop-checkout262-database.mjs` (`BURROW_PGLITE_PATH` required).

## Failure recovery and verification

Malformed publication raises an error and rolls back the entire statement.
Exact replays are idempotent. To restore a saved server catalog, call
`rollback_burrow_shop_catalog_v1(previous_release_hash)` as service role. It
restores presentation/status, retires newer IDs without deleting ownership,
keeps current Admin prices and never rerolls a bound chest. Client image bytes
are bundled: reverting those needs a matching App build, not a server toggle.

Run `pnpm test:shop-catalog`, mobile type checking, API/Admin production builds,
asset-reference checks and an iOS export. `pnpm test:shop-catalog:db` requires
`BURROW_PGLITE_PATH` pointing to an isolated PGlite runtime. Tests never connect
to production.

The initial import retains 31 historical retired rows whose previously removed
legacy art is explicitly grandfathered in the ledger. In addition, the 28
user-approved test-era removals above are individually recorded. Both sets stay
retired; neither permits removing other current/future historical artwork.
