const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('new native config registers no iOS widget target or Android app-widget provider',()=>{
 const app=JSON.parse(fs.readFileSync('apps/mobile/app.json','utf8')).expo;
 assert.ok(!app.plugins.some(p=>(Array.isArray(p)?p[0]:p)==='@bacons/apple-targets'));
 assert.equal(app.extra?.eas?.build?.experimental?.ios?.appExtensions?.length??0,0);
 const manifest=fs.readFileSync('apps/mobile/modules/widget-sync/android/src/main/AndroidManifest.xml','utf8').replace(/<!--[\s\S]*?-->/g,'');
 assert.doesNotMatch(manifest,/<receiver|APPWIDGET_UPDATE|android\.appwidget\.provider/);
 assert.ok(fs.existsSync('apps/mobile/modules/widget-sync/ios/WidgetSyncModule.swift'),'compatibility module remains linkable');
});
