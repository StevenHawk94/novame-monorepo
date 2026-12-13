const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const capability = require('../src/lib/generated/shop-catalog-capability.json');
const productionOrigin = 'https://api.soulsayit.com';

async function verifyShopCapability(expected, origin, request = fetch) {
  const url = new URL('/api/vnext/shop-capability', origin);
  assert.equal(url.protocol, 'https:', 'Shop capability verification requires HTTPS');
  url.searchParams.set('release', expected.release);
  const response = await request(url, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
  assert.ok(response.ok, `Shop capability ${expected.release} is not ready on ${url.origin} (HTTP ${response.status})`);
  const { release, digest, products } = await response.json();
  assert.deepEqual({ release, digest, products }, expected, 'Deployed Shop capability differs from the mobile bundle');
  return products;
}

async function main() {
  if (process.argv.includes('--eas-hook') && process.env.EAS_BUILD_PROFILE !== 'production') return;
  const { release, digest, products } = capability;
  const versionSource = fs.readFileSync(path.join(__dirname, '../src/lib/generated/shop-catalog-version.ts'), 'utf8');
  assert.ok(versionSource.includes(`export const BUNDLED_SHOP_RELEASE=${JSON.stringify(release)};`), 'Archived mobile catalog key differs from the build capability manifest');
  await verifyShopCapability({ release, digest, products }, productionOrigin);
  // EAS also verifies the exact API bundled into the build if it uses an alias.
  if (process.argv.includes('--eas-hook')) {
    assert.ok(process.env.EXPO_PUBLIC_API_URL, 'EAS production requires EXPO_PUBLIC_API_URL');
    const origin = new URL(process.env.EXPO_PUBLIC_API_URL).origin;
    if (origin !== productionOrigin) await verifyShopCapability({ release, digest, products }, origin);
  }
  console.log(`Verified ${products} Shop products for ${release}`);
}

module.exports = { verifyShopCapability };
if (require.main === module) main().catch(error => {
  console.error(`${error.message}. Confirm the exact capability is registered and the matching API is deployed before building.`);
  process.exitCode = 1;
});
