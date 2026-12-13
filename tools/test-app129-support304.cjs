const {test}=require('node:test'),assert=require('node:assert/strict');
const {assertHistoricalShopCapability}=require('./historical-shop-capability-test-utils.cjs');
test('App 1.0.29 appends only the identical approved support set; product data, prior versions and native modules remain intact',()=>{
 assertHistoricalShopCapability('1.0.29','20261102000304_app129_shop_capability.sql');
 for(const module of ['coin-haptics','monster-audio']){
  const config=require('../apps/mobile/modules/'+module+'/expo-module.config.json');assert.ok(config.apple.modules.length);assert.ok(config.android.modules.length);
 }
 const eas=require('../apps/mobile/eas.json');assert.equal(eas.cli.appVersionSource,'remote');assert.equal(eas.build.production.autoIncrement,true);assert.equal(eas.build.production.android.buildType,'app-bundle');
});
