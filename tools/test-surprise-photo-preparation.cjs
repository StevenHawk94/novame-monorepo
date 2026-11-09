const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const r=createRequire(require.resolve('babel-preset-expo',{paths:[path.resolve('apps/mobile')]}));
const file=path.resolve('apps/mobile/src/lib/surprise-photo-preparation.ts');
const {code}=r('@babel/core').transformSync(fs.readFileSync(file,'utf8'),{filename:file,configFile:false,babelrc:false,plugins:[r.resolve('@babel/plugin-transform-typescript'),r.resolve('@babel/plugin-transform-modules-commonjs')]});
const mod={exports:{}};vm.runInNewContext(code,{module:mod,exports:mod.exports,require:()=>({}),Error,Promise});
const create=mod.exports.createSurprisePhotoPreparation;
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};}
test('deduplicates preparation and transfers ownership only after enqueue',async()=>{
 const d=deferred(),released=[];let calls=0;const c=create(()=>{calls++;return d.promise},u=>released.push(u));
 const a=c.prepare('a.png'),b=c.prepare('a.png');assert.equal(a,b);assert.equal(calls,1);
 d.resolve('a.webp');assert.equal(await a,'a.webp');assert.equal(await c.prepare('a.png'),'a.webp');
 c.adopt('a.webp');c.reset();assert.deepEqual(released,[]);
});
test('retake disposes stale encoding without touching replacement',async()=>{
 const a=deferred(),b=deferred(),released=[];const c=create(u=>u==='a.png'?a.promise:b.promise,u=>released.push(u));
 const first=c.prepare('a.png');const rejected=assert.rejects(first,/cancelled/);const next=c.prepare('b.png');
 a.resolve('a.webp');await rejected;b.resolve('b.webp');assert.equal(await next,'b.webp');
 assert.deepEqual(released,['a.webp']);c.reset();assert.deepEqual(released,['a.webp','b.webp']);
});
test('failure retries same PNG; existing WebP bypasses conversion',async()=>{
 let calls=0;const c=create(async()=>{if(++calls===1)throw Error('encode');return 'a.webp'},()=>{});
 await assert.rejects(c.prepare('a.png'),/encode/);assert.equal(await c.prepare('a.png'),'a.webp');
 assert.equal(await c.prepare('existing.webp'),'existing.webp');assert.equal(calls,2);
});
test('unmount disposes a late completion',async()=>{
 const d=deferred(),released=[];const c=create(()=>d.promise,u=>released.push(u));const p=c.prepare('a.png');
 const rejected=assert.rejects(p,/cancelled/);c.reset();d.resolve('late.webp');await rejected;assert.deepEqual(released,['late.webp']);
});
test('default encoder preserves 512px / 0.9 WebP contract and deletes only its temporary output',async()=>{
 const calls=[],deleted=[],kept=[];
 const mocks={
  'expo-image-manipulator':{SaveFormat:{WEBP:'webp'},manipulateAsync:async(...args)=>{calls.push(args);return {uri:'cache/encoded.webp'};}},
  'expo-file-system/legacy':{deleteAsync:async uri=>deleted.push(uri)},
  'react-native':{Image:{getSize:async()=>({width:400,height:800})}},
  './surprise-api':{keepSurpriseFile:async(uri,kind)=>{kept.push([uri,kind]);return 'documents/head.webp';},releaseSurpriseFile:()=>{}}
 };
 const module={exports:{}};vm.runInNewContext(code,{module,exports:module.exports,require:name=>mocks[name],Error,Promise});
 const c=module.exports.createSurprisePhotoPreparation();assert.equal(await c.prepare('documents/head.png'),'documents/head.webp');
 assert.equal(JSON.stringify(calls),JSON.stringify([['documents/head.png',[{resize:{height:512}}],{compress:.9,format:'webp'}]]));
 assert.deepEqual(kept,[['cache/encoded.webp','photo']]);assert.deepEqual(deleted,['cache/encoded.webp']);
});
