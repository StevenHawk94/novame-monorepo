import { decodeRoomPhoto, photoUUID } from './burrow-photo.mjs'
// Edge/Node codec counterpart of domain/surprise-animation; parity is tested.
export const isSurpriseAnimationId=value=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=62
export const surpriseDigestInput=(frame,duration,photo,audio,animationId)=>JSON.stringify(animationId===undefined
  ?[frame,duration,photo,audio]:[animationId>=10?'surprise-head-v2':'surprise-animation-v1',frame,duration,photo,audio,animationId])
export const SURPRISE_BUCKET = 'burrow-surprises'
/** New content binds each permanent animation to its own quoted product. */
export const isHeadSurprise=(frame,id)=>id>=10&&typeof frame==='string'&&frame.startsWith('head_')&&SURPRISE_FRAMES.indexOf(frame)===id-10
export function decodeSurpriseHead(base64){
  if(typeof base64!=='string'||base64.length>1398104||base64.length%4||/[^A-Za-z0-9+/]/.test(base64.replace(/={1,2}$/, '')))throw Error('invalid_request')
  const b=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),v=new DataView(b.buffer),tag=at=>String.fromCharCode(...b.slice(at,at+4))
  if(b.length<30||b.length>1048576||tag(0)!=='RIFF'||tag(8)!=='WEBP'||v.getUint32(4,true)+8!==b.length)throw Error('invalid_request')
  let width=0,height=0,alpha=false,pixels=false,at=12,alphaChunk=false
  const seen=new Set()
  for(;at+8<=b.length;){const name=tag(at),length=v.getUint32(at+4,true),p=at+8;if(p+length+(length%2)>b.length||seen.has(name))throw Error('invalid_request');seen.add(name)
    if(name==='VP8X'){if(length!==10)throw Error('invalid_request');width=1+b[p+4]+b[p+5]*256+b[p+6]*65536;height=1+b[p+7]+b[p+8]*256+b[p+9]*65536;alpha=!!(b[p]&16);if(b[p]&2)throw Error('invalid_request')}
    if(name==='ALPH')alphaChunk=true
    if(name==='VP8L'){if(pixels||length<5||b[p]!==47)throw Error('invalid_request');const n=v.getUint32(p+1,true),w=(n&16383)+1,h=((n>>>14)&16383)+1;if(width&&width!==w||height&&height!==h)throw Error('invalid_request');width=w;height=h;alpha=!!(n&0x10000000);alphaChunk=alpha;pixels=true}
    if(name==='VP8 '){if(pixels||length<10||b[p+3]!==157||b[p+4]!==1||b[p+5]!==42)throw Error('invalid_request');const w=v.getUint16(p+6,true)&16383,h=v.getUint16(p+8,true)&16383;if(width&&width!==w||height&&height!==h)throw Error('invalid_request');width=w;height=h;pixels=true}
    if(name==='ANIM'||name==='ANMF')throw Error('invalid_request');at=p+length+(length%2)
  }
  if(at!==b.length||!pixels||!alpha||!alphaChunk||Math.min(width,height)<64||Math.max(width,height)>1024)throw Error('invalid_request')
  return b
}
const LEGACY_SURPRISE_FRAMES = ["pumpkin", "santa", "birthday", "ghost", "good_night", "witch_cauldron", "bat", "spicy_mood", "christmas_ornament", "snow_globe", "christmas_elf", "christmas_stocking", "christmas_wreath", "snowman", "gingerbread_man", "champagne", "nightcap", "alarm_clock", "four_leaf_clover", "heart", "ice_cream", "coffee_mug", "gold_trophy", "easter", "popcorn", "pizza", "game_controller", "lollipop", "love_polaroid", "fried_egg", "wrapped_gift", "party_hat", "birthday_balloons", "olive_branch", "white_flag", "rainbow"];
export const SURPRISE_FRAMES = ["head_bedazzled","head_holo_crush","head_disco_bae","head_charm_drop","head_starfall","head_gem_reveal","head_gloss_pass","head_pov_you_miss_me","head_reaction_stack","head_cuteness_overload","head_side_quest","head_photo_booth_fail","head_heart_catch","head_pillow_peek","head_peace_offering","head_good_morning","head_santa_side_quest","head_tree_topper","head_sleigh_mode","head_roll_model","head_gratitude_receipt","head_cake_jump_scare","head_brain_full_of_you","head_win_a_clingy_me","head_you_on_every_channel","head_default_setting_is_you","head_nyan_rainbow_ride","head_rainbow_spin","head_this_is_fine","head_i_love_you_all_day","head_love_is_chasing_you","head_stealing_my_heart","head_i_heart_you","head_looking_for_love","head_missing_you_forecast","head_you_recharge_me","head_love_receipt","head_i_like_you_this_much","head_deeply_in_love_with_you","head_open_for_a_kiss","head_little_love_delivery","head_goodnight_kiss","head_all_my_love_for_you","head_falling_for_you","head_merry_christmas","head_under_the_tree","head_all_i_want_for_christmas","head_most_thankful_for_you","head_all_the_thanks","head_find_my_love","head_inside_and_out","head_you_are_my_universe","head_sorry"]
/** Inspect container duration and audio-only tracks, not the client stopwatch. */
export function surpriseAudioDuration(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const word = at => String.fromCharCode(...bytes.slice(at,at+4))
  let duration = 0, audio = false, invalidTrack = false
  function boxes(start,end,depth=0) {
    if(depth>5)throw Error('invalid_request')
    for(let at=start;at<end;) {
      if(at+8>end)throw Error('invalid_request')
      let size=view.getUint32(at), header=8
      if(size===1){if(at+16>end||view.getUint32(at+8)!==0)throw Error('invalid_request');size=view.getUint32(at+12);header=16}
      if(size===0)size=end-at
      if(size<header||at+size>end)throw Error('invalid_request')
      const type=word(at+4), p=at+header
      if(type==='mvhd') {
        const version=bytes[p], offset=version===1?20:12
        if(![0,1].includes(version)||p+offset+(version===1?12:8)>at+size)throw Error('invalid_request')
        const scale=view.getUint32(p+offset)
        const ticks=version===1?view.getUint32(p+offset+4)*4294967296+view.getUint32(p+offset+8):view.getUint32(p+offset+4)
        if(!scale)throw Error('invalid_request')
        duration=ticks/scale*1000
      }else if(type==='hdlr') {
        if(p+12>at+size)throw Error('invalid_request')
        const handler=word(p+8); if(handler==='soun')audio=true;else if(handler==='vide')invalidTrack=true
      }else if(['moov','trak','mdia'].includes(type))boxes(p,at+size,depth+1)
      at+=size
    }
  }
  boxes(0,bytes.length)
  if(!audio||invalidTrack||!Number.isFinite(duration)||duration<1000||duration>60500){
    const error=Error('invalid_request');error.reason=duration>0&&duration<1000?'audio_too_short':duration>60500?'audio_too_long':'audio_invalid';throw error
  }
  return Math.min(60000,Math.round(duration))
}
export async function readSurpriseBody(request) {
  const limit = 3_500_000
  if (Number(request.headers.get('content-length')) > limit) throw Error('invalid_request')
  const reader = request.body?.getReader()
  if (!reader) throw Error('invalid_request')
  let count = 0, text = ''; const decoder = new TextDecoder()
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break
      count += value.length
      if (count > limit) { await reader.cancel(); throw Error('invalid_request') }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } catch { throw Error('invalid_request') } finally { reader.releaseLock() }
}
export function decodeSurprise(body) {
  if(typeof body.frame==='string'&&body.frame.startsWith('head_')&&!isHeadSurprise(body.frame,body.animationId))throw Error('invalid_request')
  if (!photoUUID(body.key) || !photoUUID(body.partnerId) || !/^[a-f0-9]{32}$/.test(body.pairVersion ?? '')
      || !SURPRISE_FRAMES.includes(body.frame)&&!LEGACY_SURPRISE_FRAMES.includes(body.frame) || !Number.isInteger(body.durationMs) || body.durationMs < (isHeadSurprise(body.frame,body.animationId)?10000:1000) || body.durationMs > 60000)
    throw Error('invalid_request')
  const head=isHeadSurprise(body.frame,body.animationId)
  let photo;try{photo=head?decodeSurpriseHead(body.photo):decodeRoomPhoto(body.photo,'surprise')}catch{const error=Error('invalid_request');error.reason='photo_invalid';throw error}
  if (typeof body.audio !== 'string' || body.audio.length > 2_097_152 || body.audio.length % 4
      || /[^A-Za-z0-9+/]/.test(body.audio.replace(/={1,2}$/, ''))) throw Error('invalid_request')
  const audio = Uint8Array.from(atob(body.audio), c => c.charCodeAt(0))
  // Native recording is AAC in an ISO-BMFF .m4a, never arbitrary uploads.
  if (audio.length < 32 || audio.length > 1_572_864 || String.fromCharCode(...audio.slice(4,8)) !== 'ftyp') throw Error('invalid_request')
  let durationMs;try{durationMs=surpriseAudioDuration(audio)}catch(error){error.reason??='audio_invalid';throw error}
  if(head&&durationMs<10000){const error=Error('invalid_request');error.reason='audio_too_short';throw error}
  // The encoded audio's bounded, audio-only duration is authoritative. A JS
  // stopwatch/status mismatch cannot extend it, and must not reject a valid
  // second recording after a native interruption or stale recorder tick.
  return { photo, audio, durationMs }
}
