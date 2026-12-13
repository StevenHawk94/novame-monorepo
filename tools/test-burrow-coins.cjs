const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {load:baseLoad,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const load=(file,imports={},globals={})=>baseLoad(file,{
  './coin-store-prices':{CARROT_PRODUCTS:['burrow.coin.200','burrow.coin.400','burrow.coin.1000']},...imports,
  './coin-reward-store':{syncCoinWallet:wallet=>walletReceipts.push({...wallet})},
  '@/lib/burrow-reward-wallet.mjs':{readRewardWallet:async()=>null},
  ...(imports['./burrow-store']?{'./burrow-store':{
    burrowClock:()=>10000,refreshBurrowAfterCurrent:async options=>{
      assert.equal(options.silent,true);assert.equal(options.after,10000);
      await imports['./burrow-store'].refreshBurrow();
    },...imports['./burrow-store'],
  }}:{}),
},globals);
const walletReceipts=[];
const a='00000000-0000-0000-0000-000000000001',b='00000000-0000-0000-0000-000000000002';
const tx={productId:'burrow.coin.200',type:'Consumable',bundleId:'com.novame.app',appAccountToken:a,quantity:1,transactionId:'1000000001',signedDate:Date.now(),environment:'Sandbox'};
function server(extra={}) {
 const globals={process:{env:{BURROW_IAP_ENVIRONMENT:'sandbox',GOOGLE_PLAY_SA_EMAIL:'service',GOOGLE_PLAY_SA_PRIVATE_KEY:'key'}},AbortSignal,...extra};
 const {requireSandboxStoreEnvironment}=load('apps/api/src/lib/apple-store-state.mjs',{'@apple/app-store-server-library':{AppStoreServerAPIClient:class{}}},globals);
 return load('apps/api/src/lib/burrow-coins.mjs',{'node:crypto':crypto,'./apple-store-state.mjs':{verifyAppleTransaction:async()=>tx,currentAppleTransaction:async v=>v,requireSandboxStoreEnvironment},'google-auth-library':{GoogleAuth:class{async getAccessToken(){return 'access';}}}},globals);
}
const google=()=>({productLineItem:[{productId:'burrow.coin.200',productOfferDetails:{quantity:2,refundableQuantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}],purchaseStateContext:{purchaseState:'PURCHASED'},obfuscatedExternalProfileId:a,obfuscatedExternalAccountId:crypto.createHash('sha256').update(`novame:${a}`).digest('hex'),testPurchaseContext:{fopType:'TEST'}});
test('Apple trusts verified quantity/product/account/environment, never caller amounts',()=>{
  const m=server();const args=m.appleCoin(tx,a);assert.equal(args.p_quantity,1);assert.equal(args.p_refunded,0);
  for(const patch of [{appAccountToken:b},{appAccountToken:undefined},{bundleId:'other'},{type:'Auto-Renewable Subscription'},{environment:'Unknown'},{quantity:0},{quantity:101},{productId:'toString'},{signedDate:undefined}])assert.throws(()=>m.appleCoin({...tx,...patch},a));
});
test('Apple refund and reversal use verified notification ordering',()=>{
  const m=server(),signedDate=tx.signedDate+2000;
  assert.equal(m.appleCoin(tx,a,{notificationType:'REFUND',signedDate}).p_refunded,1);
  const result=m.appleCoin({...tx,revocationDate:signedDate-1000},a,{notificationType:'REFUND_REVERSED',signedDate});
  assert.equal(result.p_refunded,0);assert.equal(result.p_signed_at,new Date(signedDate).toISOString());
});
test('Google verifies account hash, item and quantities, pending is not credited',()=>{
  const m=server(),data=google(),args=m.googleCoin(data,'secret',a,'burrow.coin.200');
  assert.equal(args.p_refunded,1);assert.equal(args.p_quantity,2);assert.notEqual(args.p_credential,'secret');
  for(const patch of [{obfuscatedExternalProfileId:b},{obfuscatedExternalAccountId:'wrong'},{purchaseStateContext:{purchaseState:'PENDING'}},{productLineItem:[]},{productLineItem:[...data.productLineItem,...data.productLineItem]}])assert.throws(()=>m.googleCoin({...data,...patch},'token',a));
  data.productLineItem[0].productOfferDetails.refundableQuantity=3;assert.throws(()=>m.googleCoin(data,'token',a));
});
test('receipt environment is store-authoritative; unknown environments fail closed',()=>{
  const m=server({process:{env:{}}});assert.equal(m.appleCoin(tx,a).p_environment,'sandbox');
  assert.equal(m.appleCoin({...tx,environment:'Production'},a).p_environment,'production');
  assert.throws(()=>m.appleCoin({...tx,environment:'Unknown'},a),/store_environment_mismatch/);
});
test('sandbox-only QA credits store-verified test coins without allowing production coins or consume jobs',async()=>{
  const m=server({process:{env:{BURROW_STORE_SANDBOX_ONLY:'true'}}});
  const calls=[];
  const db={rpc:async(name,args)=>{calls.push([name,args]);return{data:{delta:200}};}};
  const purchase=m.googleCoin(google(),'token',a,'burrow.coin.200');
  await assert.rejects(m.applyCoin(db,{...purchase,p_environment:'production'},false,{token:'token',consume:true}),/store_environment_mismatch/);
  assert.equal(calls.length,0);
  assert.equal((await m.applyCoin(db,purchase,false,{token:'token',consume:true})).delta,200);
  assert.equal(calls[0][1].p_args.p_environment,'sandbox');
});
test('verified sandbox admission always uses the protected database domain, without a tester allowlist',async()=>{
  const enabled=server();
  const calls=[];
  await enabled.verifyAppleCoin({rpc:async(name,args)=>{calls.push({name,args});return{data:{wallet:'room'}};}},'signed',a,'burrow.coin.200');
  assert.equal(calls[0].name,'apply_burrow_coin_purchase_v2');assert.equal(calls[0].args.p_allow_sandbox_room,true);
  assert.equal(calls[0].args.p_environment,'sandbox');assert.equal(calls[0].args.p_user_id,a);
  await assert.rejects(enabled.verifyAppleCoin({rpc:async()=>({data:{error:'production_account_conflict'}})},'signed',a,'burrow.coin.200'),/production_account_conflict/);
});
test('Google grants BEFORE consuming, repeats safely, never consumes when credit fails',async()=>{
  const order=[];
  const m=server({fetch:async(url)=>{if(url.endsWith(':consume')){order.push('consume');return {ok:true};}order.push('verify');return {ok:true,json:async()=>google()};}});
  const db={rpc:async()=>{order.push('credit');return {data:{delta:200}};}};
  assert.equal((await m.verifyGoogleCoin(db,'token',a,'burrow.coin.200')).acknowledgementPending,true);assert.deepEqual(order,['verify','credit']);order.length=0;
  await assert.rejects(m.verifyGoogleCoin({rpc:async()=>({error:'offline'})},'token',a,'burrow.coin.200'),/purchase_credit_unavailable/);assert.deepEqual(order,['verify']);
});
test('Google finish is queued after durable credit and cannot downgrade the successful receipt',async()=>{
  const m=server({fetch:async url=>url.endsWith(':consume')?{ok:false}:{ok:true,json:async()=>google()}});
  const calls=[];const result=await m.verifyGoogleCoin({rpc:async(name,args)=>{calls.push([name,args]);return{data:{delta:200}};}},'token',a);
  assert.equal(result.delta,200);assert.equal(result.acknowledgementPending,true);
  assert.equal(calls[0][0],'credit_google_coin_v3');assert.equal(calls[0][1].p_consume,true);
});
test('verified Google pending webhook is acknowledged without credit',async()=>{
  const data=google();data.purchaseStateContext.purchaseState='PENDING';let calls=0;
  const m=server({fetch:async()=>({ok:true,json:async()=>data})});
  const result=await m.verifyGoogleCoin({rpc:async()=>{calls++;}},'token',null,null,true);assert.equal(result.pending,true);assert.equal(calls,0);
});
test('verify endpoint authenticates, validates product and ignores client amount',async()=>{
  let user=null,args=null;
  const route=load('apps/api/src/app/api/vnext/coins/verify/route.js',{'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status??200})}},'@/lib/app-major-update':{authenticatedUserId:async()=>user,appMajorUpdateServiceClient:()=>({})},'@/lib/burrow-coins.mjs':{coinProduct:id=>id==='burrow.coin.200',verifyAppleCoin:async(...x)=>{args=x;return {delta:200};}}});
  const request=body=>new Request('https://test.invalid',{method:'POST',body:JSON.stringify(body)});
  assert.equal((await route.POST(request({}))).status,401);user=a;
  assert.equal((await route.POST(request({productId:'bad'}))).status,400);
  assert.equal((await route.POST(request({productId:'burrow.coin.200',platform:'ios',purchaseToken:'signed',amount:999999,userId:b}))).body.delta,200);
  assert.equal(args[2],a);assert.equal(args.length,4);
});
function mobile(platform='ios',extra={}){
  const time=clock(),calls=[],readinessCalls=[],signals=[],gate=deferred();let auth=extra.withoutSession?null:a,identity,epoch=0;
  const m=load('apps/mobile/src/lib/carrot-iap.ts',{'./coin-storekit':{iosCoinStore:extra.nativeStore??null},'./storefront-state':{storeFront:{read:()=>extra.storefront}},'react':{useSyncExternalStore:(_,get)=>get()},'react-native':{Platform:{OS:platform}},'expo-crypto':{CryptoDigestAlgorithm:{SHA256:'sha256'},digestStringAsync:async(_,v)=>crypto.createHash('sha256').update(v).digest('hex')},'expo-iap':{ErrorCode:{UserCancelled:'cancelled'},requestPurchase:async body=>{calls.push(['request',body]);if(extra.requestError)throw extra.requestError;return extra.purchaseResult;},fetchProducts:async()=>[],finishTransaction:async()=>{calls.push(['finish']);if(extra.finishError)throw extra.finishError;}},'./async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},time.globals),'./api':{apiClient:{get:async(path,{signal})=>{assert.match(path,/mode=sale/);readinessCalls.push(epoch);signals.push(signal);return extra.readiness?extra.readiness():{available:!extra.disabled,environment:extra.environment};},post:async()=>{calls.push(['verify']);if(extra.verifyError)throw extra.verifyError;return extra.pending?gate.promise:{success:!extra.fail,environment:extra.environment,balance:extra.balance};}}},'./burrow-store':{refreshBurrow:async()=>calls.push(['refresh'])},'./session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=>auth,subscribeSessionIdentity:fn=>{identity=fn;}}},time.globals);
  const warm = async () => { m.prewarmCarrotPurchase(); await flush(); };
  const buy = async (...args) => { await warm(); return m.purchaseCarrots(...args); };
  return {m,calls,readinessCalls,signals,gate,time,warm,buy,switchUser:()=>{auth=b;epoch++;identity();}};
}
test('mobile consumable finishes only after successful server credit',async()=>{
  const h=mobile();await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'jws',purchaseState:'purchased'});
  assert.deepEqual(h.calls.map(x=>x[0]),['verify','refresh','finish']);
  const failed=mobile('ios',{fail:true});assert.equal(await failed.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'jws'}),false);assert.equal(failed.calls.some(x=>x[0]==='finish'),false);
});
test('sandbox checkout explains test-only currency and reports isolated balance without refreshing real coins',async()=>{
  const h=mobile('ios',{environment:'sandbox',balance:400});
  await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'jws',purchaseState:'purchased'});
  assert.deepEqual(h.calls.map(x=>x[0]),['verify','finish']);
  assert.match(h.m.useCarrotPurchase().message,/400 coins.*Room balance unchanged/);
});
test('approved sandbox tester refreshes spendable Home coins after verified credit',async()=>{
  const h=mobile('ios',{pending:true,environment:'sandbox'});
  const result=h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'jws',purchaseState:'purchased'});
  h.gate.resolve({success:true,environment:'sandbox',wallet:'room',balance:200});await result;
  assert.deepEqual(h.calls.map(x=>x[0]),['verify','refresh','finish']);
  assert.match(h.m.useCarrotPurchase().message,/Coins added/);
});
test('verified purchase immediately updates versioned Home wallet without waiting for a bootstrap',async()=>{
  const h=mobile('ios',{pending:true,environment:'sandbox'});
  const result=h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'instant',purchaseState:'purchased'});
  h.gate.resolve({success:true,environment:'sandbox',wallet:'room',roomWallet:{balance:200,version:5}});
  await result;assert.deepEqual(walletReceipts.at(-1),{balance:200,version:5});
  assert.match(h.m.useCarrotPurchase().message,/Coins added/);
  const before=walletReceipts.length;
  const isolated=mobile('ios',{pending:true,environment:'sandbox'});
  const other=isolated.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'isolated'});
  isolated.gate.resolve({success:true,environment:'sandbox',wallet:'sandbox',balance:400});await other;
  assert.equal(walletReceipts.length,before);
});
test('same consumable can open another checkout after the previous transaction completes',async()=>{
  const h=mobile();
  for(const token of ['first','second']){
    await h.buy('burrow.coin.200');
    await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:token,purchaseState:'purchased'});
    assert.equal(h.m.coinPurchaseBusy(),false);
  }
  assert.equal(h.calls.filter(x=>x[0]==='request').length,2);
  assert.equal(h.calls.filter(x=>x[0]==='finish').length,2);
});
test('readiness requires store configuration and platform, not a global live-or-test switch',async()=>{
  let table,broken=false,scope='production';
  const env={BURROW_COIN_PURCHASES_ENABLED:'true',BURROW_COIN_PURCHASE_PLATFORMS:'ios',APPLE_APP_ID:'1',APPLE_IAP_PRIVATE_KEY:'key',APPLE_IAP_KEY_ID:'id',APPLE_IAP_ISSUER_ID:'issuer'};
  const db={rpc:async()=>({data:scope,error:broken?'missing':null}),from:name=>{
    table=name;return {select:()=>({limit:async()=>({error:broken?'missing':null})})};}};
  const route=load('apps/api/src/app/api/vnext/coins/verify/route.js',{
    'next/server':{NextResponse:{json:body=>body}},
    '@/lib/app-major-update':{authenticatedUserId:async()=>a,appMajorUpdateServiceClient:()=>db,majorUpdateEnabled:async()=>true},
    '@/lib/burrow-coins.mjs':{sandboxCoinRoomEnabled:()=>{
      if(env.BURROW_SANDBOX_COIN_MODE==='room'&&env.BURROW_IAP_ENVIRONMENT!=='sandbox')throw Error('store_not_configured');
      return env.BURROW_SANDBOX_COIN_MODE==='room';
    }},
  },{process:{env},URL});
  assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).available,true);
  assert.equal(table,'burrow_coin_transactions');
  assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).wallet,'room');
  scope='sandbox';assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).environment,'sandbox');
  assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).available,true);
  assert.equal((await route.GET(new Request('https://test.invalid?platform=android'))).available,false);
  broken=true;assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).available,false);
  env.APPLE_IAP_KEY_ID='';broken=false;
  assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).available,false);
  env.APPLE_IAP_KEY_ID='id';
  Object.assign(env,{BURROW_COIN_PURCHASE_PLATFORMS:'ios,android',GOOGLE_PUBSUB_REQUIRE_AUTH:'true',
    GOOGLE_PUBSUB_PUSH_AUDIENCE:'audience',GOOGLE_PUBSUB_PUSH_SERVICE_ACCOUNT_EMAIL:'service',GOOGLE_PLAY_SERVICE_ACCOUNT_KEY:'configured'});
  for(const platform of ['ios','android'])assert.equal((await route.GET(new Request('https://test.invalid?platform='+platform))).available,true);
  assert.equal((await route.GET(new Request('https://test.invalid?platform=web'))).available,false);
  for(const key of ['GOOGLE_PUBSUB_REQUIRE_AUTH','GOOGLE_PUBSUB_PUSH_AUDIENCE','GOOGLE_PUBSUB_PUSH_SERVICE_ACCOUNT_EMAIL','GOOGLE_PLAY_SERVICE_ACCOUNT_KEY']){
    const value=env[key];env[key]='';
    assert.equal((await route.GET(new Request('https://test.invalid?platform=android'))).available,false,'platform admission never bypasses '+key);
    assert.equal((await route.GET(new Request('https://test.invalid?platform=ios'))).available,true,'Android configuration does not block Apple');
    env[key]=value;
  }
});
test('readiness reads run in parallel after admission and still require the database switch', async () => {
  const limiter = deferred(), switchRead = deferred(), schemaRead = deferred(), domainRead = deferred();
  const started = [];
  const db = {
    from: () => ({ select: () => ({ limit: () => { started.push('schema'); return schemaRead.promise; } }) }),
    rpc: () => { started.push('domain'); return domainRead.promise; },
  };
  const route = load('apps/api/src/app/api/vnext/coins/verify/route.js', {
    'next/server': { NextResponse: { json: body => body } },
    '@/lib/app-major-update': {
      authenticatedUserId: async () => a, appMajorUpdateServiceClient: () => db,
      majorUpdateEnabled: () => { started.push('switch'); return switchRead.promise; },
    },
    '@/lib/security-boundary': { securityRateLimit: () => limiter.promise },
    '@/lib/burrow-coins.mjs': {},
  }, { process: { env: { BURROW_COIN_PURCHASES_ENABLED: 'true', APPLE_APP_ID: '1',
    APPLE_IAP_PRIVATE_KEY: 'key', APPLE_IAP_KEY_ID: 'id', APPLE_IAP_ISSUER_ID: 'issuer' } }, URL });
  const response = route.GET(new Request('https://test.invalid?platform=ios'));
  await flush(); assert.deepEqual(started, []);
  limiter.resolve(); await flush();
  assert.deepEqual(started, ['switch', 'schema', 'domain']);
  domainRead.resolve({ data: 'production' }); schemaRead.resolve({ error: null }); switchRead.resolve(false);
  assert.equal((await response).available, false);
});
test('mobile pending transactions never grant or finish, Google does not double consume',async()=>{
  const h=mobile('android');await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'t',purchaseState:'pending'});assert.equal(h.calls.length,0);
  assert.equal(h.m.useCarrotPurchase().message,'Payment is pending approval. Coins will arrive after the store confirms it.');
  assert.equal(h.m.useCarrotPurchase().status,'pending');assert.equal(h.m.coinPurchaseBusy(),false);
  await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'t',purchaseState:'purchased'});assert.deepEqual(h.calls.map(x=>x[0]),['verify','refresh']);
});
test('duplicate listeners share one verification and one finish operation',async()=>{
  const h=mobile('ios',{pending:true}),p={productId:'burrow.coin.200',purchaseToken:'same'};
  const one=h.m.handleCarrotPurchase(p),two=h.m.handleCarrotPurchase(p);h.gate.resolve({success:true});await Promise.all([one,two]);
  assert.equal(h.calls.filter(x=>x[0]==='verify').length,1);assert.equal(h.calls.filter(x=>x[0]==='finish').length,1);
});
test('request binds both stores to signed-in identity and cancellation clears busy state',async()=>{
  const h=mobile();await h.buy('burrow.coin.200');const request=h.calls[0][1];
  assert.equal(request.type,'in-app');assert.equal(request.request.apple.appAccountToken,a);
  const android=mobile('android');await android.buy('burrow.coin.200');
  const google=android.calls[0][1].request.google;
  assert.equal(google.obfuscatedProfileId,a);
  assert.equal(google.obfuscatedAccountId,crypto.createHash('sha256').update('novame:'+a).digest('hex'));
  assert.equal(h.m.coinPurchaseBusy(),true);h.m.handleCarrotError({code:'cancelled',productId:'burrow.coin.200'});assert.equal(h.m.coinPurchaseBusy(),false);
  assert.equal(h.m.useCarrotPurchase().message,null);assert.equal(h.m.useCarrotPurchase().status,'idle');
});
test('direct native cancellation is silent, releases checkout and allows another purchase',async()=>{
 const h=mobile('ios',{requestError:{code:'cancelled'}});
 await h.buy('burrow.coin.200');assert.equal(h.m.coinPurchaseBusy(),false);
 assert.equal(h.m.useCarrotPurchase().message,null);assert.equal(h.m.useCarrotPurchase().status,'idle');
 await h.buy('burrow.coin.400');assert.equal(h.calls.filter(x=>x[0]==='request').length,2);
});
test('an unknown store handoff error is unconfirmed, not an unpaid failure; late errors cannot downgrade committed success',async()=>{
 const h=mobile('ios',{requestError:Error('connection closed')});
 await h.buy('burrow.coin.200');
 assert.equal(h.m.useCarrotPurchase().status,'unconfirmed');assert.equal(h.m.coinPurchaseBusy(),false);
 await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'confirmed'});
 assert.equal(h.m.useCarrotPurchase().status,'success');
 h.m.handleCarrotError({productId:'burrow.coin.200',code:'failed'});
 assert.equal(h.m.useCarrotPurchase().status,'success');
});
test('committed credit remains success when native finishing fails; replay uses the same credential',async()=>{
 const h=mobile('ios',{finishError:Error('store offline')}),purchase={productId:'burrow.coin.200',purchaseToken:'credited'};
 assert.equal(await h.m.handleCarrotPurchase(purchase),true);
 assert.equal(h.m.useCarrotPurchase().status,'success');assert.equal(h.m.useCarrotPurchase().message,'Coins added to your balance.');
 assert.equal(h.m.coinPurchaseBusy(),false);
 assert.equal(await h.m.handleCarrotPurchase(purchase),true);
 assert.equal(h.m.useCarrotPurchase().status,'success');
});
test('disabled sales and missing identities fail before StoreKit',async()=>{
  const denied=mobile('ios',{disabled:true});
  await denied.warm();
  await assert.rejects(denied.m.purchaseCarrots('burrow.coin.200'),/temporarily unavailable/);
  assert.equal(denied.calls.length,0);
  const guest=mobile('ios',{withoutSession:true});
  await assert.rejects(guest.m.purchaseCarrots('burrow.coin.200'),/reconnect to your account/);
  assert.equal(guest.calls.length,0);
});
test('rapid double tap opens only one checkout',async()=>{
  const h=mobile();await h.warm();
  await Promise.allSettled([h.m.purchaseCarrots('burrow.coin.200'),h.m.purchaseCarrots('burrow.coin.200')]);
  assert.equal(h.calls.filter(x=>x[0]==='request').length,1);
  h.time.advance(120000);assert.equal(h.m.coinPurchaseBusy(),false);
});
test('a cold tap shares the background check, unlocks at four seconds and never opens later',async()=>{
  const ready=deferred(),h=mobile('ios',{readiness:()=>ready.promise});
  h.m.prewarmCarrotPurchase();h.m.prewarmCarrotPurchase();
  assert.equal(h.readinessCalls.length,1);
  const wait = assert.rejects(h.m.purchaseCarrots('burrow.coin.200'),/taking longer than expected/);
  h.time.advance(3999); await flush();
  assert.equal(h.m.coinPurchaseBusy(),true);
  h.time.advance(1); await wait;
  assert.equal(h.m.coinPurchaseBusy(),false);
  assert.equal(h.calls.length,0);
  ready.resolve({available:true});await flush();
  assert.equal(h.calls.length,0);
  await h.m.purchaseCarrots('burrow.coin.200');
  h.m.handleCarrotError({code:'cancelled',productId:'burrow.coin.200'});
  await h.m.purchaseCarrots('burrow.coin.400');
  assert.equal(h.readinessCalls.length,1);
  assert.deepEqual(h.calls.map(([step])=>step),['request','request']);
});
test('sales, quote and native product share one four-second deadline; late product only helps a new tap',async()=>{
  const sales=deferred(), quote=deferred(), native=deferred(), opens=[];
  const storefront={id:'USA'};
  const h=mobile('ios',{readiness:()=>sales.promise,storefront,nativeStore:{
    prepare:()=>native.promise,
    purchase:async id=>{opens.push(id);return {state:'cancelled'};},
  }});
  const id='burrow.coin.1000';
  const prepare=()=>quote.promise;
  const first=assert.rejects(h.m.purchaseCarrots(id,()=>true,prepare),/taking longer than expected/);
  h.time.advance(1800);sales.resolve({available:true});await flush();
  h.time.advance(1900);quote.resolve({storefront,isCurrent:()=>true});await flush();
  h.time.advance(300);await first;
  assert.equal(h.m.coinPurchaseBusy(),false);
  native.resolve({[id]:'$9.99'});await flush();
  assert.deepEqual(opens,[]);
  await h.m.purchaseCarrots(id,()=>true,prepare);
  assert.deepEqual(opens,[id]);
  assert.equal(h.readinessCalls.length,1);
});
test('every pack hands off once when cold preparation completes within budget',async()=>{
  for(const platform of ['ios','android'])for(const amount of [200,400,1000]){
    const sales=deferred(), quote=deferred();
    const storefront={id:'USA'},id='burrow.coin.'+amount;
    const h=mobile(platform,{readiness:()=>sales.promise,storefront,requestError:{code:'cancelled'}});
    const first=h.m.purchaseCarrots(id,()=>true,()=>quote.promise);
    h.time.advance(2500);quote.resolve({storefront,isCurrent:()=>true});await flush();
    assert.equal(h.calls.length,0);
    h.time.advance(1200);sales.resolve({available:true});await first;
    const request=h.calls[0][1].request;
    assert.equal(request.apple?.sku??request.google.skus[0],id);
    assert.equal(h.m.useCarrotPurchase().status,'idle');
    assert.equal(h.calls.length,1);
  }
});
test('a changed storefront or quote before native handoff prevents checkout',async()=>{
  for(const changed of ['storefront','quote']){
    const native=deferred(), opens=[];
    const storefront={id:'USA'}, id='burrow.coin.400';
    const options={storefront,nativeStore:{prepare:()=>native.promise,purchase:()=>opens.push(id)}};
    const h=mobile('ios',options);
    let current=true;
    const buying=assert.rejects(h.m.purchaseCarrots(id,()=>true,async()=>({storefront,isCurrent:()=>current})),/price changed/);
    await flush();
    if(changed==='storefront')options.storefront={id:'GBR'};
    else current=false;
    native.resolve({[id]:'$4.99'});await buying;
    assert.deepEqual(opens,[]);
  }
});
test('an in-flight sales refresh leaves the valid sale usable and a subsequent denial stops purchases', async () => {
  const refreshing=deferred();let calls=0;
  const h=mobile('ios',{readiness:()=>++calls===1?{available:true}:refreshing.promise});
  await h.warm();h.time.advance(20_000);h.m.prewarmCarrotPurchase();
  assert.equal(h.readinessCalls.length,2);
  await h.m.purchaseCarrots('burrow.coin.1000');
  h.m.handleCarrotError({code:'cancelled',productId:'burrow.coin.1000'});
  refreshing.resolve({available:false});await flush();
  await assert.rejects(h.m.purchaseCarrots('burrow.coin.200'),/temporarily unavailable/);
  assert.equal(h.calls.length,1);
});
test('a stalled background check is aborted and an expired or previous account result cannot authorize checkout', async () => {
  const slow=deferred();let calls=0;
  const h=mobile('ios',{readiness:()=>++calls===1?slow.promise:{available:true},requestError:{code:'cancelled'}});
  h.m.prewarmCarrotPurchase();h.time.advance(10_000);await flush();
  assert.equal(h.signals[0].aborted,true);
  slow.resolve({available:true});await flush();
  assert.equal(h.m.coinSalesStatus(),'preparing');
  assert.equal(h.calls.length,0);
  await h.m.purchaseCarrots('burrow.coin.1000');
  assert.equal(h.m.coinSalesStatus(),'ready');
  h.time.advance(30_000);
  assert.equal(h.m.coinSalesStatus(),'preparing');
  h.switchUser();assert.equal(h.m.coinSalesStatus(),'preparing');
  await flush();assert.equal(h.m.coinSalesStatus(),'preparing');
  await h.buy('burrow.coin.1000');
  assert.equal(h.calls.length,2);
});
test('an empty manual lookup clears only the same unresolved checkout', async () => {
  const h=mobile('ios',{requestError:Error('connection closed')});
  await h.buy('burrow.coin.200');
  const unresolved=h.m.useCarrotPurchase();
  h.m.clearMissingCoinPurchase(unresolved);
  assert.equal(h.m.useCarrotPurchase().status,'idle');
  await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'late-paid'});
  h.m.clearMissingCoinPurchase(unresolved);
  assert.equal(h.m.useCarrotPurchase().status,'success');
});
test('closing or a competing subscription during native preparation cannot open a late payment window', async () => {
  for(const exit of ['close','identity','subscription']){
    const native=deferred(), requests=[];
    const h=mobile('ios',{storefront:{id:'USA'},nativeStore:{prepare:()=>native.promise,purchase:()=>requests.push('open')}});
    await h.warm();let open=true,busy=false;
    h.m.setSubscriptionPurchaseGuard(()=>busy);
    const purchase=h.m.purchaseCarrots('burrow.coin.400',()=>open);
    const result=exit==='close'?purchase:assert.rejects(purchase,exit==='identity'?/account changed/:/subscription purchase first/);
    if(exit==='close')open=false;
    else if(exit==='identity')h.switchUser();
    else busy=true;
    native.resolve({'burrow.coin.400':'$4.99'});
    await result;
    assert.deepEqual(requests,[]);assert.equal(h.m.coinPurchaseBusy(),false);
  }
});
test('late verification failure from old identity cannot clear a new account checkout',async()=>{
  const h=mobile('ios',{pending:true});
  const old=h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'old'});
  await flush();assert.ok(h.calls.some(x=>x[0]==='verify'));h.switchUser();await h.buy('burrow.coin.400');
  h.gate.reject(Error('old request failed'));await old;
  assert.equal(h.m.coinPurchaseBusy(),true);assert.equal(h.m.useCarrotPurchase().message,'Waiting for the store…');
});
test('late same-account verification cannot clear a newer checkout; subscription errors are not swallowed',async()=>{
  const h=mobile('ios',{pending:true});
  const old=h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'old'});
  await flush();assert.ok(h.calls.some(x=>x[0]==='verify'));await h.buy('burrow.coin.400');
  assert.equal(h.m.handleCarrotError({productId:'novame.plus.monthly',code:'failed'}),false);
  h.gate.resolve({success:true});await old;
  assert.equal(h.m.coinPurchaseBusy(),true);assert.equal(h.m.useCarrotPurchase().message,'Waiting for the store…');
});
test('Google coin RTDN rejects unauthenticated configuration before verification',async()=>{
  let calls=0;
  const route=load('apps/api/src/app/api/webhooks/google/route.js',{'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status??200})}},'@supabase/supabase-js':{},'google-auth-library':{OAuth2Client:class{}},'@/lib/google-store-state.mjs':{},'@/lib/burrow-coins.mjs':{verifyGoogleCoin:async()=>calls++}},{process:{env:{}},atob,Response});
  const data=Buffer.from(JSON.stringify({packageName:'com.burrow.app',oneTimeProductNotification:{purchaseToken:'token',sku:'burrow.coin.200'}})).toString('base64');
  const result=await route.POST(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({message:{data}})}));
  assert.equal(result.status,503);assert.equal(calls,0);
});
test('Apple coin webhook verifies inner transaction before credit',async()=>{
  const calls=[];
  const route=load('apps/api/src/app/api/webhooks/apple/route.js',{'@supabase/supabase-js':{createClient:()=>({})},'@/lib/store-subscription-state.mjs':{},'@/lib/apple-store-state.mjs':{verifyAppleNotification:async()=>{calls.push('outer');return {notificationType:'REFUND',signedDate:tx.signedDate,data:{bundleId:'com.novame.app',signedTransactionInfo:'inner'}};},verifyAppleTransaction:async()=>{calls.push('inner');return tx;}},'@/lib/burrow-coins.mjs':{coinProduct:id=>id==='burrow.coin.200',appleCoin:()=>({}),applyCoin:async()=>calls.push('credit')}},{process:{env:{}},Buffer,Response});
  const result=await route.POST(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({signedPayload:'outer'})}));
  assert.equal(result.status,200);assert.deepEqual(calls,['outer','inner','credit']);
});

test('the iOS direct result can recover a missing listener event for every coin SKU without crediting twice', async () => {
 for(const amount of [200,400,1000]){
  const productId='burrow.coin.'+amount;
  const purchase={id:'coin-'+amount,productId,purchaseToken:'signed-'+amount,purchaseState:'purchased'};
  const h=mobile('ios',{purchaseResult:purchase,pending:true});
  await h.buy(productId);
  const listener=h.m.handleCarrotPurchase(purchase);
  h.gate.resolve({success:true});
  assert.equal(await listener,true);
  assert.equal(h.calls.filter(x=>x[0]==='verify').length,1);
  assert.equal(h.calls.filter(x=>x[0]==='finish').length,1);
  assert.equal(h.m.useCarrotPurchase().status,'success');
 }
});

test('an explicit account or store-environment rejection exits the pending state without finishing the receipt', async () => {
 for(const code of ['purchase_account_conflict','sandbox_account_conflict','production_account_conflict']){
  const h=mobile('ios',{verifyError:{status:409,body:{error:code}}});
  await h.buy('burrow.coin.200');
  assert.equal(await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'unclaimed'}),false);
  assert.equal(h.m.useCarrotPurchase().status,'failed');
  assert.equal(h.m.coinPurchaseBusy(),false);
  assert.equal(h.calls.some(([step])=>step==='finish'),false);
 }
});
test('an iOS receipt explicitly belonging to another account cannot interrupt new checkout or reach verification', async () => {
 const h=mobile();
 await h.buy('burrow.coin.200');
 assert.equal(await h.m.handleCarrotPurchase({productId:'burrow.coin.200',purchaseToken:'old',appAccountToken:'other'}),false);
 assert.equal(h.m.coinPurchaseBusy(),true);
 assert.equal(h.calls.some(([step])=>step==='verify'||step==='finish'),false);
});

test('the native iOS presenter starts all three warmed packs immediately, without a second StoreKit request', async () => {
 for(const amount of [200,400,1000]){
  const sku='burrow.coin.'+amount, sheet=deferred(), calls=[];
  const h=mobile('ios',{storefront:{id:'USA'},nativeStore:{
   prepare:async region=>{assert.equal(region,'USA');return {[sku]:'$2.99'};},
   purchase:(id,user,region)=>{calls.push({id,user,region});return sheet.promise;},
  }});
  h.m.prewarmCarrotPurchase();await flush();
  const purchase=h.m.purchaseCarrots(sku);await flush();
  assert.deepEqual(calls,[{id:sku,user:a,region:'USA'}]);
  assert.equal(h.readinessCalls.length,1);
  assert.equal(h.calls.some(([step])=>step==='request'),false);
  h.time.advance(3000);
  assert.equal(h.m.useCarrotPurchase().waitingForStore,true);
  assert.equal(h.m.coinPurchaseBusy(),true,'waiting for the system does not authorize a second purchase');
  await assert.rejects(h.m.purchaseCarrots(sku),/already in progress/);
  sheet.resolve({state:'cancelled'});await purchase;
  assert.equal(h.m.useCarrotPurchase().status,'idle');
  assert.equal(h.m.useCarrotPurchase().waitingForStore,false);
 }
});
test('the active native StoreKit receipt still uses the signed, idempotent server settlement',async()=>{
 const sku='burrow.coin.1000';
 const h=mobile('ios',{storefront:{id:'USA'},nativeStore:{
  prepare:async()=>({[sku]:'$9.99'}),
  purchase:async()=>({state:'purchased',purchase:{productId:sku,purchaseToken:'apple-signed',appAccountToken:a}}),
 }});
 await h.buy(sku);await flush();
 assert.deepEqual(h.calls.map(([step])=>step),['verify','refresh','finish']);
 assert.equal(h.m.useCarrotPurchase().status,'success');
});

test('lightweight sales status uses only authenticated platform config and the global switch', async () => {
  const calls = [];
  const env = {BURROW_COIN_PURCHASES_ENABLED:'true', BURROW_COIN_PURCHASE_PLATFORMS:'ios',
    APPLE_APP_ID:'1', APPLE_IAP_PRIVATE_KEY:'key', APPLE_IAP_KEY_ID:'id', APPLE_IAP_ISSUER_ID:'issuer'};
  let user = a, switchEnabled = true;
  const route = load('apps/api/src/app/api/vnext/coins/verify/route.js', {
    'next/server':{NextResponse:{json:(body,options)=>({body,...options})}},
    '@/lib/app-major-update':{
      authenticatedUserId:async()=>user,
      appMajorUpdateServiceClient:()=>({
        from(){assert.fail('sales status must not query the ledger');},
        rpc(){assert.fail('sales status must not read the economic domain');},
      }),
      majorUpdateEnabled:async()=>{calls.push('switch');return switchEnabled;},
    },
    '@/lib/security-boundary':{securityRateLimit(){assert.fail('sales status must not run account/IP rate-limit RPCs');}},
    '@/lib/burrow-coins.mjs':{},
  }, {process:{env},URL});
  const read = platform => route.GET(new Request('https://test.invalid?mode=sale&platform='+platform));
  assert.equal((await read('ios')).body.available,true);
  assert.equal((await read('android')).body.available,false);
  assert.deepEqual(calls,['switch']);
  switchEnabled=false;
  assert.equal((await read('ios')).body.available,false);
  user=null;
  assert.equal((await read('ios')).status,401);
});

test('direct coin receipt with a different owner exits confirmation without verifying or finishing', async () => {
  const sku = 'burrow.coin.200';
  const h = mobile('ios',{storefront:{id:'USA'},nativeStore:{
    prepare:async()=>({[sku]:'$2.99'}),
    purchase:async()=>({state:'purchased',purchase:{productId:sku,purchaseToken:'signed',appAccountToken:b}}),
  }});
  await h.buy(sku);await flush();
  assert.equal(h.m.coinPurchaseBusy(),false);
  assert.equal(h.m.useCarrotPurchase().status,'failed');
  assert.match(h.m.useCarrotPurchase().message,/different account/);
  assert.deepEqual(h.calls,[]);
});

test('a signed coin receipt with a stalled verifier exposes recovery without cancelling settlement', async () => {
  const sku = 'burrow.coin.400';
  const receipt = {productId:sku,purchaseToken:'signed',appAccountToken:a};
  const h = mobile('ios',{pending:true,storefront:{id:'USA'},nativeStore:{
    prepare:async()=>({[sku]:'$4.99'}),
    purchase:async()=>({state:'purchased',purchase:receipt}),
  }});
  await h.buy(sku);await flush();
  assert.equal(h.m.useCarrotPurchase().message,'Confirming your coin purchase…');
  h.time.advance(15_000);await flush();
  assert.equal(h.m.coinPurchaseBusy(),false);
  assert.equal(h.m.useCarrotPurchase().status,'unconfirmed');
  await assert.rejects(h.m.purchaseCarrots(sku),/check pending purchases/);
  const retry = h.m.handleCarrotPurchase(receipt);
  h.gate.resolve({success:true});assert.equal(await retry,true);
  assert.equal(h.calls.filter(([name])=>name==='verify').length,1);
  assert.equal(h.calls.filter(([name])=>name==='finish').length,1);
  assert.equal(h.m.useCarrotPurchase().status,'success');
});
