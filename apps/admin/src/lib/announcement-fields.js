const platforms = ['ios', 'android'];

function version(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!/^\d+\.\d+\.\d+$/.test(clean) || !clean.split('.').map(Number).every(Number.isSafeInteger)) {
    throw Error('请输入有效版本号，例如 1.0.35');
  }
  return clean;
}

function httpsLink(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value)) {
    throw Error('跳转链接须为有效的 HTTPS 地址');
  }
  const url = new URL(value);
  if (!url.hostname || url.username || url.password) throw Error('跳转链接须为有效的 HTTPS 地址');
  return value;
}

export function announcementTargeting(value) {
  if (value === null) return null;
  if (value?.mode === 'optional_update') {
    const targetVersions = Object.fromEntries(platforms.flatMap(platform => {
      const input = value.targetVersions?.[platform];
      return input === undefined ? [] : [[platform, version(input)]];
    }));
    if (!Object.keys(targetVersions).length) throw Error('请为至少一个平台设置目标版本');
    return { mode: 'optional_update', targetVersions };
  }

  if (value?.mode !== 'announcement' || !['all', ...platforms].includes(value.platform)) throw Error('公告平台无效');
  const urls = Object.fromEntries(platforms.flatMap(platform => {
    const link = value.urls?.[platform];
    if (link === undefined) return [];
    if (value.platform !== 'all' && value.platform !== platform) throw Error('跳转链接与公告投放平台不符');
    return [[platform, httpsLink(link)]];
  }));
  const rule = value.version;
  if (rule !== undefined && !['lt', 'lte', 'gt', 'gte'].includes(rule?.operator)) throw Error('版本筛选条件无效');
  return {
    mode: 'announcement',
    platform: value.platform,
    ...(rule === undefined ? {} : { version: { operator: rule.operator, value: version(rule.value) } }),
    ...(Object.keys(urls).length ? { urls } : {}),
  };
}

/** Admin is the sole content writer. Never permit executable/device URL schemes. */
export function announcementFields(body,partial=false){
 const out={};
 const targeting=body.targeting===undefined?undefined:announcementTargeting(body.targeting);
 if(targeting!==undefined)out.targeting=targeting;
 if(targeting?.mode==='optional_update')body={...body,type:'update',button_text:'Update now',action_url:null};
 const text=(key,max,fallback)=>{
  if(partial&&body[key]===undefined)return;
  const value=typeof body[key]==='string'?body[key].trim():fallback;
  if(!value||value.length>max)throw Error(`Invalid ${key}`);out[key]=value;
 };
 text('title',120);text('content',2000);text('image_url',2048);text('button_text',60,'Continue');
 for(const key of ['image_url','action_url']){
  if(key==='action_url'&&(!partial||body[key]!==undefined))out[key]=body[key]?.trim()||null;
  if(out[key])httpsLink(out[key]);
 }
 for(const [key,values,fallback] of [['type',['info','update','promotion','warning'],'info'],['target_users',['all','free','paid'],'all']]){
  if(partial&&body[key]===undefined)continue;
  const value=body[key]??fallback;if(!values.includes(value))throw Error(`Invalid ${key}`);out[key]=value;
 }
 if(!partial||body.end_at!==undefined){
  const date=body.end_at?new Date(body.end_at):null;
  if(date&&Number.isNaN(date.getTime()))throw Error('Invalid end_at');out.end_at=date?date.toISOString():null;
 }
 if(partial&&body.is_active!==undefined){if(typeof body.is_active!=='boolean')throw Error('Invalid is_active');out.is_active=body.is_active;}
 return out;
}
