const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {load} = require('./lifecycle-test-utils.cjs');
const admin = require('../apps/admin/src/generated/shop-art.json');
const removed = require('../catalog/approvals/retired-art-2026-12-02.json');
const ids = Object.keys(removed).filter(id => id.startsWith('surprise:'));

test('retired Surprise frames have no selectable mobile or Admin preview', () => {
  const file = 'apps/mobile/src/lib/surprise-frame-assets.ts';
  const {SURPRISE_FRAME_OPTIONS} = load(file, {}, {require: f => path.resolve(path.dirname(file), f)});
  assert.equal(SURPRISE_FRAME_OPTIONS.length, 0);
  assert.equal(ids.length, 53);
  const {shopPreview} = load('apps/admin/src/lib/burrow-shop-pricing.js', {'../generated/shop-art.json': admin});
  for (const id of ids) {
    assert.equal(shopPreview({category: 'surprises', stable_id: id, metadata: {artOrdinal: 1}}), null, id);
  }
});

test('the API retains immutable frame identities for historical Surprise messages', async () => {
  const {SURPRISE_FRAMES} = await import('../apps/api/src/lib/burrow-surprise.mjs');
  assert.deepEqual(SURPRISE_FRAMES.map(frame => 'surprise:' + frame).sort(), ids.sort());
});
