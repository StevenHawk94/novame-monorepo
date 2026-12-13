const {test}=require('node:test');
const {assertHistoricalShopCapability}=require('./historical-shop-capability-test-utils.cjs');
test('App 1.0.26 changes only approved capability identity, preserves all products/art and appends the exact supported set',()=>{
 assertHistoricalShopCapability('1.0.26','20261030000296_app126_shop_capability.sql');
});
