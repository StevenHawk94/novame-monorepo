const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { load } = require('./lifecycle-test-utils.cjs');

function analytics(platform) {
  const calls = [];
  const storage = new Map();
  const api = load('apps/mobile/src/lib/meta-analytics.ts', {
    'react-native': { Platform: { OS: platform } },
    'react-native-fbsdk-next': {
      Settings: {
        initializeSDK: () => calls.push('initialize'),
        setAutoLogAppEventsEnabled: (enabled) => calls.push(['auto', enabled]),
        setAdvertiserIDCollectionEnabled: (enabled) => calls.push(['ad ID', enabled]),
        setAdvertiserTrackingEnabled: (enabled) => calls.push(['ATT', enabled]),
      },
      AppEventsLogger: {
        setFlushBehavior: () => {},
        logEvent: (name) => calls.push(name),
        flush: () => {},
      },
    },
    '@/shared/storage/keys': { kMetaFirstLaunchLogged: { name: 'firstLaunch' } },
    './storage': { storage: { getBoolean: (key) => storage.get(key), set: (key, value) => storage.set(key, value) } },
  }, { __DEV__: false });
  return { api, calls };
}

test('Android enables attribution before native initialization, once per runtime', () => {
  const { api, calls } = analytics('android');
  api.disableMetaAnalytics();
  assert.deepEqual(calls, []);
  api.initializeMetaAnalytics();
  api.initializeMetaAnalytics();
  assert.deepEqual(calls, [
    ['ad ID', true], ['auto', true], 'initialize', 'burrow_first_launch',
    ['ad ID', true], ['auto', true],
  ]);
  api.disableMetaAnalytics();
  assert.deepEqual(calls.slice(-2), [['auto', false], ['ad ID', false]]);
});

test('iOS keeps its existing measurement order and disables advertiser tracking', () => {
  const { api, calls } = analytics('ios');
  api.initializeMetaAnalytics();
  assert.deepEqual(calls, [
    ['auto', true], ['ad ID', false], ['ATT', false], 'initialize', 'burrow_first_launch',
  ]);
});

test('the Android patch uses the standard SDK install path after the logging gate', () => {
  const file = 'patches/react-native-fbsdk-next@13.4.3.patch';
  const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
  const patch = read(file);
  assert.equal(JSON.parse(read('package.json')).pnpm.patchedDependencies['react-native-fbsdk-next@13.4.3'], file);
  assert.match(read('pnpm-lock.yaml'), /react-native-fbsdk-next@13\.4\.3:\n    hash: \w+\n    path: patches\/react-native-fbsdk-next@13\.4\.3\.patch/);
  assert.equal([...patch.matchAll(/^diff --git.*$/gm)].length, 1);
  assert.match(patch, /fullyInitialize\(\);\n\+ +if \(FacebookSdk\.getAutoLogAppEventsEnabled\(\)\) \{\n\+ +\/\/[^\n]*\n\+ +AppEventsLogger\.activateApp\(/);
  assert.doesNotMatch(patch, /publishInstallAsync|MOBILE_APP_INSTALL/);
});
