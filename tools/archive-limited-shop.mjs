// Content-addressed objects are immutable. Verify stored bytes before declaring artwork recoverable.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../apps/admin/package.json',import.meta.url));
createRequire(require.resolve('next/package.json'))('@next/env').loadEnvConfig(path.resolve('apps/admin'),false,{info(){},error(){}});
const {S3Client,GetObjectCommand,PutObjectCommand}=require('@aws-sdk/client-s3');
const config=process.env;
const Bucket=config.R2_BUCKET_NAME;
assert.ok(Bucket && config.R2_ACCOUNT_ID && config.R2_SECRET_ACCESS_KEY && config.R2_ACCESS_KEY_ID,'R2 settings required');
const client=new S3Client({region:'auto',endpoint:'https://'+config.R2_ACCOUNT_ID+'.r2.cloudflarestorage.com',forcePathStyle:true,
  credentials:{accessKeyId:config.R2_ACCESS_KEY_ID,secretAccessKey:config.R2_SECRET_ACCESS_KEY}});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const [manifest='catalog/holiday-limited-2026-red-gold-gingerbread.json',directory='apps/mobile/assets/burrow-webp/holiday-limited-shop']=process.argv.slice(2);
const rows=JSON.parse(fs.readFileSync(manifest,'utf8'));
const artwork=rows.flatMap(row=>row.skinMask?[row,{...row.skinMask,title:row.title+' skin mask'}]:[row]);
for(const row of artwork){
  const Key='burrow/limited-shop/'+row.sha256+'.webp';
  const bytes=fs.readFileSync(path.join(directory,row.file));
  assert.equal(hash(bytes),row.sha256);
  try {await client.send(new PutObjectCommand({Bucket,Key,Body:bytes,IfNoneMatch:'*',ContentType:'image/webp',CacheControl:'public,max-age=31536000,immutable'}));}
  catch(error){if(error.$metadata?.httpStatusCode!==412)throw error;}
  const stored=await client.send(new GetObjectCommand({Bucket,Key}));
  assert.equal(hash(await stored.Body.transformToByteArray()),row.sha256);
  console.log(row.title+' verified');
}
