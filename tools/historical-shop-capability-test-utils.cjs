const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const original = require('../catalog/approvals/shop-art-refresh-2026-10-30.json');
const approvals = [
  require('../catalog/approvals/app126-version-capability-2026-10-30.json'),
  require('../catalog/approvals/app127-version-capability-2026-10-31.json'),
  require('../catalog/approvals/app128-version-capability-2026-11-01.json'),
  require('../catalog/approvals/app129-version-capability-2026-11-02.json'),
  require('../catalog/approvals/app130-version-capability-2026-11-03.json'),
  require('../catalog/approvals/app131-version-capability-2026-11-04.json'),
];
// All six migrations changed only the capability key and share the same
// frozen product manifest/index. Reconstruct each release's keys explicitly.
const {clients} = require('./fixtures/plushie-refresh-before-index.json');
const products = require('./fixtures/surprise-head-before-index.json');
const live = require('../packages/domain/src/generated/shop-catalog-release.json');
const sha = (value, algorithm = 'sha256') => createHash(algorithm).update(value).digest('hex');

function assertHistoricalShopCapability(version, migration) {
  const index = approvals.findIndex(approval => approval.version === version);
  assert.ok(index >= 0, version);
  const current = approvals[index];
  const prior = approvals[index - 1] ?? original;
  assert.equal(current.previousRelease, prior.release);
  const keys = [...Object.keys(original.oldClients), original.release, ...approvals.slice(0, index + 1).map(approval => approval.release)];
  assert.equal(new Set(keys).size, current.clientVersions);
  for (const key of keys) {
    assert.ok(clients[key], key);
    assert.deepEqual(live.clients[key], clients[key], 'Current API must keep historical support for ' + key);
  }
  for (const [key, ids] of Object.entries(original.oldClients)) assert.deepEqual(clients[key], ids);

  const manifest = readFileSync('tools/fixtures/surprise-head-before-catalog.json');
  assert.equal(sha(manifest), current.manifestSha256);
  assert.equal(sha(JSON.stringify(products)), current.productIndexSha256);
  if (index > 0) {
    assert.equal(current.manifestSha256, prior.manifestSha256);
    assert.equal(current.productIndexSha256, prior.productIndexSha256);
  }
  const supported = clients[current.release];
  assert.equal(supported.length, current.supportedItems);
  assert.deepEqual(supported, clients[prior.release]);
  const sorted = [...supported].sort();
  assert.equal(sha(JSON.stringify(sorted)), current.supportedSetSha256);

  const sql = readFileSync('supabase/migrations/' + migration, 'utf8');
  assert.ok(sql.includes('App ' + version), migration);
  assert.doesNotMatch(sql, /publish_burrow_shop_catalog_v1|update\s+|delete\s+from|insert\s+into\s+(?!public\.burrow_shop_release_support)/i);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.ok(sql.includes(sha(sorted.join('\n'), 'md5')), 'SQL must guard the approved support set');
  const insert = sql.match(/insert into public\.burrow_shop_release_support\(release,product_id\)\s+select '([a-f0-9]+)',product_id\s+from public\.burrow_shop_release_support where release='([a-f0-9]+)'/i);
  assert.deepEqual(insert?.slice(1), [current.release, prior.release]);
}

module.exports = {assertHistoricalShopCapability};
