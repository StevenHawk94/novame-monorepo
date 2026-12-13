import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS, runOnUI, useFrameCallback, useReducedMotion, useSharedValue, type FrameInfo,type SharedValue } from 'react-native-reanimated';
import { haptics } from './haptics';
import { LEFT_EDGE_BACK_WIDTH } from './page-edge-gesture';
import { advanceToyMotion, beginToyTouch, cancelToyTouches, createToyMotion, endToyTouch, hitToy, moveToyTouch,
  feedback as toyFeedback,type ToyGeometry, type ToyHit,type ToyMotion } from './squishy-toy-motion';
import {TOUCH_RULES,type TouchEvent,type TouchVersion} from '@novame/domain';
import {beginPlushieGesture,createPlushieGesture,endPlushieGesture,movePlushieGesture} from './plushie-heart-gestures';
import {createPlushieHearts,plushieHeartEvent,type HeartSequence} from './plushie-heart-effects';
import {createTouchHaptics,touchHapticEvent,advanceTouchHaptics,type TouchImpact} from './touch-note-haptics';
import {createLiveTouchHaptics} from './touch-note-runtime';

export type ToyMotionHandle={hit:(kind:ToyHit)=>void};
export function useSquishyToy({geometry,left,top,disabled=false,onInteract,onControllerReady,action,interactionScope='toy',onInput,inputStart,inputOffset,inputDuration=60000,onFrame,frameEnabled,readOnly=false,heartMode,heartResume,inputVersion=TOUCH_RULES.version,customTouchHaptics=false}:{
  geometry:ToyGeometry;left:number;top:number;disabled?:boolean;onInteract?:()=>void;
  onControllerReady?:(handle:ToyMotionHandle|null)=>void;action?:{kind:ToyHit;token:number};
  interactionScope?:string;
  onInput?:(batch:TouchEvent[],requestedAt?:number)=>void;inputStart?:SharedValue<number>;
  inputOffset?:SharedValue<number>;
  inputDuration?:number;
  onFrame?:(motion:ToyMotion,frame:FrameInfo)=>void|boolean;readOnly?:boolean;
  inputVersion?:TouchVersion;customTouchHaptics?:boolean;frameEnabled?:SharedValue<boolean>;heartMode?:'daily'|'touch';heartResume?:SharedValue<(HeartSequence&{revision:number})|null>;
}) {
  const reduced=useReducedMotion();
  const focused=useIsFocused();
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const active=focused&&foreground&&!disabled;
  const dailyHaptics=heartMode==='daily'&&!readOnly&&!onInput;
  const tactile=useMemo(()=>dailyHaptics?createLiveTouchHaptics():null,[dailyHaptics,interactionScope]);
  const state=useSharedValue(createToyMotion(geometry,reduced));
  const motionGeometry=useRef(geometry);
  const clock=useSharedValue(0);
  const hearts=useSharedValue(createPlushieHearts(heartMode==='daily'||inputVersion>=5)),heartClock=useSharedValue(0),body=useSharedValue(createPlushieGesture()),heartRevision=useSharedValue(-1);
  const holdAt=useSharedValue(-1);
  const touchHaptics=useSharedValue(createTouchHaptics());
  const clockReady=useSharedValue(false);
  // This flag is deliberately NOT a Canvas dependency. Stopping a controller
  // must not notify a shader mapper after Fabric has detached its native view.
  const running=useSharedValue(false);
  const inputBuffer=useSharedValue<TouchEvent[]>([]),lastFlush=useSharedValue(0);
  const inputGeneration=useRef(0),inputGenerationUI=useSharedValue(0);
  const dailyGestureGeneration=useSharedValue(-1);
  const inputObserver=useRef(onInput);inputObserver.current=onInput;
  const scope=useRef({key:interactionScope,revision:1});
  if(scope.current.key!==interactionScope)scope.current={key:interactionScope,revision:scope.current.revision+1};
  const revision=scope.current.revision,identity=useSharedValue(revision);
  const mounted=useRef(true),accepting=useRef(active),interact=useRef(onInteract),ready=useRef(onControllerReady);
  interact.current=onInteract;ready.current=onControllerReady;
  const touchFeedback=useCallback((effect:TouchImpact,eventRevision:number,generation:number,requestedAt:number)=>{
    if(mounted.current&&accepting.current&&scope.current.revision===eventRevision&&inputGeneration.current===generation&&Date.now()-requestedAt<=180)
      void haptics.touchImpact(effect);
  },[]);
  const playDailyAction=useCallback((kind:number,eventRevision:number,generation:number,requestedAt:number)=>{
    if(!tactile||!mounted.current||!accepting.current||AppState.currentState!=='active'
      ||scope.current.revision!==eventRevision||inputGeneration.current!==generation||Date.now()-requestedAt>180)return;
    switch(kind){
      case 0: tactile.playAction(0,0,true,requestedAt); break;
      case 7: tactile.playAction(1,0,true,requestedAt); break;
      case 4: tactile.playAction(2,0,true,requestedAt); break;
      case 5: tactile.playAction(3,0,true,requestedAt); break;
    }
  },[tactile]);
  const record=useCallback((eventRevision:number)=>{if(mounted.current&&accepting.current&&scope.current.revision===eventRevision)interact.current?.();},[]);
  const deliverInput=useCallback((batch:TouchEvent[],eventRevision:number,generation:number,requestedAt?:number)=>{if(mounted.current&&accepting.current&&scope.current.revision===eventRevision&&inputGeneration.current===generation)inputObserver.current?.(batch,requestedAt);},[]);
  const flushInput=useCallback(()=>{'worklet';if(!inputBuffer.value.length)return;const batch=inputBuffer.value;inputBuffer.value=[];lastFlush.value=clock.value;runOnJS(deliverInput)(batch,identity.value,inputGenerationUI.value,customTouchHaptics?Date.now():undefined);},[inputBuffer,lastFlush,clock,deliverInput,identity,inputGenerationUI,customTouchHaptics]);
  const beforeEnd=useCallback(()=>{
    'worklet';
    return !inputStart||inputStart.value<0||Math.round(clock.value-inputStart.value)+(inputOffset?.value??0)<inputDuration;
  },[inputStart,clock,inputOffset,inputDuration]);
  const gestureTime=useCallback(()=>{
    'worklet';
    // Rub intervals and wire events must use the SAME rounded origin. Rounding
    // absolute frame timestamps separately can manufacture an extra millisecond.
    return inputStart&&inputStart.value>=0?Math.max(0,Math.round(clock.value-inputStart.value))+(inputOffset?.value??0):Math.round(clock.value);
  },[inputStart,inputOffset,clock]);
  const showHeart=useCallback((kind:number,x?:number,y?:number)=>{
    'worklet';if(!heartMode||!beforeEnd())return;
    const b=geometry.bounds,at=clock.value;
    heartClock.value=at;
    hearts.modify(s=>{
      const saved=heartResume?.value;
      if(saved&&heartRevision.value!==saved.revision){
        s.bonks=saved.bonks;s.bonkAt=saved.bonkAt;s.squeezes=saved.squeezes;s.taps=saved.taps??0;s.tapCombo=saved.tapCombo??0;s.tapAt=saved.tapAt??-10000;s.bonkTotal=saved.bonkTotal??0;s.rubReleases=saved.rubReleases??[0,0,0];
        heartRevision.value=saved.revision;
      }
      const logicalTime=inputStart&&inputStart.value>=0?Math.round(at-inputStart.value)+(inputOffset?.value??0):at;
      plushieHeartEvent(s,kind,at,heartMode==='touch',reduced,
       x===undefined?undefined:(x-b[0])/(b[2]-b[0]),y===undefined?undefined:(y-b[1])/(b[3]-b[1]),0,logicalTime);
      return s;
    },true);
  },[heartMode,beforeEnd,geometry,clock,heartClock,hearts,reduced,heartResume,heartRevision,inputStart,inputOffset]);
  const emitInput=useCallback((kind:number,id:number,x:number,y:number)=>{
    'worklet';if(!running.value)return;
    if(dailyHaptics){
      const currentGesture=dailyGestureGeneration.value===inputGenerationUI.value;
      if(kind===0||kind===4||kind===5||(currentGesture&&kind===7))
        runOnJS(playDailyAction)(kind,identity.value,inputGenerationUI.value,Date.now());
      return;
    }
    if(!onInput||!clockReady.value)return;
    if(inputStart&&inputStart.value<0){if(![0,4,5].includes(kind))return;inputStart.value=clock.value;}
    const elapsed=inputStart?Math.max(0,Math.round(clock.value-inputStart.value))+(inputOffset?.value??0):0;
    if(inputStart&&(elapsed>inputDuration||elapsed===inputDuration&&(kind===0||kind>=4)))return;
    if(!customTouchHaptics)touchHaptics.modify(s=>{const effect=touchHapticEvent(s,kind,id,clock.value,clock.value);
      // Button activation already emits Soft once, before its recorded end.
      if(effect&&kind<4)runOnJS(touchFeedback)(effect,identity.value,inputGenerationUI.value,Date.now());return s;},true);
    const b=geometry.bounds,lo=kind===0?0:-1000,hi=kind===0?1000:2000,
      nx=kind===7?x:kind===4||kind===5?0:Math.round(Math.max(lo,Math.min(hi,1000*(x-b[0])/Math.max(1,b[2]-b[0])))),
      ny=kind===7||kind===4||kind===5?0:Math.round(Math.max(lo,Math.min(hi,1000*(y-b[1])/Math.max(1,b[3]-b[1]))));
    inputBuffer.value=[...inputBuffer.value,[inputOffset?elapsed:Math.round(clock.value),kind,id,nx,ny]];
    if(kind!==1&&kind!==6||inputBuffer.value.length>=16&&kind===1)flushInput();
  },[onInput,running,clockReady,inputStart,inputOffset,inputDuration,clock,geometry,inputBuffer,flushInput,touchHaptics,touchFeedback,identity,inputGenerationUI,customTouchHaptics,dailyHaptics,dailyGestureGeneration,playDailyAction]);
  const performRecord=useCallback((eventRevision?:number,kind?:ToyHit)=>{
    'worklet';if(running.value&&(eventRevision===undefined||eventRevision===identity.value)){if(kind){
      const k=kind==='squeeze'?4:5,b=geometry.bounds;
      emitInput(k,0,0,0);showHeart(k,geometry.headX??geometry.baseX,k===5?b[1]:b[1]+(b[3]-b[1])*.43);
    }runOnJS(record)(eventRevision??identity.value);}
  },[identity,record,running,emitInput,showHeart,geometry]);
  const feedback=useCallback((heavy=false)=>{if(!inputObserver.current&&mounted.current&&accepting.current)void (heavy?haptics.medium():haptics.light());},[]);
  const buttonFeedback=useCallback((eventRevision:number,generation:number,requestedAt:number)=>{
    if(mounted.current&&accepting.current&&scope.current.revision===eventRevision&&inputGeneration.current===generation&&Date.now()-requestedAt<=180){
      if(inputObserver.current)void haptics.touchImpact('soft');else void haptics.soft();
    }
  },[]);
  useEffect(()=>{const subscription=AppState.addEventListener('change',status=>{
    // Invalidate queued JS deliveries synchronously, before React may batch
    // inactive/active into one render. They cannot reopen a paused pointer.
    const generation=++inputGeneration.current;
    if(status!=='active')tactile?.stop();
    runOnUI(()=>{'worklet';inputGenerationUI.value=generation;inputBuffer.value=[];clockReady.value=false;})();
    setForeground(status==='active');
  });return()=>subscription.remove();},[inputGenerationUI,inputBuffer,clockReady,tactile]);
  useEffect(()=>{
    runOnUI(()=>{'worklet';inputBuffer.value=[];identity.value=revision;body.value=createPlushieGesture();hearts.value=createPlushieHearts(heartMode==='daily'||inputVersion>=5);if(running.value)state.modify(value=>{cancelToyTouches(value);return value;},true);})();
  },[revision,identity,state,running,inputBuffer,body,hearts,heartMode,inputVersion]);
  const frameCallback=useCallback((frame:FrameInfo)=>{
    'worklet';
    if(!running.value)return;
    if(frameEnabled&&!frameEnabled.value)return; // A paused replay must not notify mesh/shader mappers.
    clock.value=frame.timestamp;
    clockReady.value=true;
    if(onInput&&clock.value-lastFlush.value>=100)flushInput();
    if(onInput&&!readOnly&&!customTouchHaptics){touchHaptics.modify(s=>{
      if(inputStart&&inputStart.value>=0&&clock.value-inputStart.value+(inputOffset?.value??0)>=inputDuration){s.pointers=[];s.next=-1;return s;}
      const effect=advanceTouchHaptics(s,clock.value);if(effect)runOnJS(touchFeedback)(effect,identity.value,inputGenerationUI.value,Date.now());return s;
    },true);}
    // Only Touch Note recordings generate held Tap beats.
    // A Rub takes ownership until release; skipped frames never replay old beats.
    if(onInput&&!readOnly&&heartMode==='touch'&&inputVersion>=5&&beforeEnd()&&body.value.id!==-1&&!body.value.strokes){
      const at=gestureTime();
      const tick=Math.floor((at-body.value.downAt)/200);
      if(tick>body.value.holdTick){
        const g=body.value,x=(g.x-left)/geometry.scale,y=(g.y-top)/geometry.scale;
        body.modify(v=>{v.holdTick=tick;v.taps++;v.movingMs=0;v.at=at;return v;},true);
        emitInput(8,g.id,x,y);
        showHeart(8,x,y);
      }
    }
    // Only legacy capture repeats its original 500ms heart bursts.
    if(onInput&&!readOnly&&!heartMode&&state.value.touches.length){
      if(holdAt.value<0)holdAt.value=clock.value;
      else if(clock.value-holdAt.value>=500){holdAt.value=clock.value;let notify=false;state.modify(v=>{const t=v.touches[0];v.clock=clock.value;notify=toyFeedback(v,t.x,t.y);return v;},true);if(notify)runOnJS(feedback)();}
    }else holdAt.value=-1;
    if(heartMode&&(hearts.value.strokes||heartClock.value<hearts.value.until))heartClock.value=clock.value;
    if(onInput&&inputStart&&inputStart.value>=0&&!beforeEnd()){
      flushInput();
      if(heartMode&&body.value.id!==-1){body.value=createPlushieGesture();hearts.modify(s=>{s.strokes=0;return s;},true);}
    }
    if(onFrame){state.modify(value=>{const advance=onFrame(value,frame);if(advance!==false&&value.active)advanceToyMotion(value,frame.timeSincePreviousFrame??0);return value;},true);return;}
    if(!state.value.active)return; // No Canvas updates while idle.
    state.modify(value=>{advanceToyMotion(value,frame.timeSincePreviousFrame??0);return value;},true);
  },[clock,clockReady,state,running,onFrame,frameEnabled,onInput,lastFlush,flushInput,readOnly,holdAt,feedback,touchHaptics,touchFeedback,identity,inputGenerationUI,customTouchHaptics,inputStart,inputOffset,inputDuration,heartMode,hearts,heartClock,body,beforeEnd,inputVersion,gestureTime,emitInput,showHeart,left,top,geometry]);
  const frameDriver=useFrameCallback(frameCallback,false);
  useLayoutEffect(()=>{
    accepting.current=active;
    const generation=++inputGeneration.current;
    const geometryChanged=motionGeometry.current!==geometry;motionGeometry.current=geometry;
    runOnUI((enabled:boolean)=>{
      'worklet';inputGenerationUI.value=generation;running.value=enabled;clockReady.value=false;touchHaptics.value=createTouchHaptics();
      // Replay owns its pause/resume cursor and held pose. Only a geometry
      // change resets it; ordinary user gestures still reset on foreground.
      if(enabled&&(!readOnly||geometryChanged)){
        state.value=createToyMotion(geometry,reduced);body.value=createPlushieGesture();heartRevision.value=-1;
        if(heartMode)hearts.value=createPlushieHearts(heartMode==='daily'||inputVersion>=5);
      }
    })(active);
    frameDriver.setActive(active);
    if(active)tactile?.prepare();
    return()=>{
      accepting.current=false;
      inputGeneration.current++;
      if(active)tactile?.stop();
      frameDriver.setActive(false);
      // Never modify motion/shader uniforms in teardown. A queued final frame
      // or gesture can still run, but only reads this independent stop flag.
      runOnUI(()=>{'worklet';running.value=false;})();
    };
  },[active,frameDriver,geometry,reduced,state,running,clockReady,inputGenerationUI,readOnly,touchHaptics,body,hearts,heartMode,heartRevision,inputVersion,tactile]);
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;accepting.current=false;};},[]);
  const performHit=useCallback((kind:ToyHit)=>{
    'worklet';
    if(disabled||!running.value||!beforeEnd())return;
    let notify=false;
    state.modify(value=>{value.clock=clock.value;notify=hitToy(value,kind,!heartMode);return value;},true);
    if(notify&&!customTouchHaptics&&!dailyHaptics){if(onInput)touchHaptics.modify(s=>{s.last=clock.value;return s;},true);runOnJS(buttonFeedback)(identity.value,inputGenerationUI.value,Date.now());}
  },[state,clock,disabled,buttonFeedback,running,onInput,touchHaptics,identity,inputGenerationUI,heartMode,beforeEnd,customTouchHaptics,dailyHaptics]);
  const handle=useMemo<ToyMotionHandle>(()=>({hit:kind=>{if(mounted.current&&accepting.current)runOnUI(performHit)(kind);}}),[performHit]);
  useEffect(()=>{
    ready.current?.(handle);
    return()=>{ready.current?.(null);};
  },[handle]);
  useEffect(()=>{if(action?.token)handle.hit(action.kind);},[action?.token,handle]);
  const gesture=useMemo(()=>Gesture.Manual().enabled(!disabled&&!readOnly).shouldCancelWhenOutside(false)
    .onTouchesDown((event,manager)=>{
      'worklet';
      if(!running.value||!beforeEnd()){manager.fail();return;}
      // Native page-back owns the physical left edge, even inside the toy.
      if(event.allTouches.length===event.changedTouches.length&&event.changedTouches[0]?.absoluteX<=LEFT_EDGE_BACK_WIDTH){manager.fail();return;}
      const wasIdle=state.value.touches.length===0;
      let notify=false,accepted=false;
      state.modify(value=>{
        value.clock=clock.value;
        for(const t of event.changedTouches) {
          const result=beginToyTouch(value,t.id,(t.x-left)/geometry.scale,(t.y-top)/geometry.scale,!heartMode);
          if(result.accepted){
            emitInput(0,t.id,(t.x-left)/geometry.scale,(t.y-top)/geometry.scale);
            if(heartMode&&beforeEnd())body.modify(s=>{
              if(dailyHaptics&&s.id===-1)dailyGestureGeneration.value=inputGenerationUI.value;
              beginPlushieGesture(s,t.id,t.x,t.y,gestureTime());
              return s;
            },true);
          }
          notify=notify||result.feedback;accepted=accepted||result.accepted;
        }
        return value;
      },true);
      if(accepted&&wasIdle){manager.begin();manager.activate();}
      else if(state.value.touches.length===0)manager.fail();
      if(notify&&!dailyHaptics)runOnJS(feedback)();
    })
    .onTouchesMove(event=>{
      'worklet';
      if(!running.value)return;
      state.modify(value=>{
        for(const t of event.changedTouches){
          const held=value.touches.some(v=>v.id===t.id),x=(t.x-left)/geometry.scale,y=(t.y-top)/geometry.scale;
          moveToyTouch(value,t.id,x,y);
          if(!held)continue;
          emitInput(1,t.id,x,y);
          if(heartMode&&beforeEnd()&&body.value.id===t.id){
            let ms=0;body.modify(s=>{ms=movePlushieGesture(s,t.id,t.x,t.y,gestureTime());return s;},true);
            if(ms){emitInput(7,t.id,ms,0);showHeart(7);}
          }
        }
        return value;
      },true);
    })
    .onTouchesUp((event,manager)=>{
      'worklet';
      if(!running.value)return;
      let completed=0;
      state.modify(value=>{
        for(const t of event.changedTouches)if(endToyTouch(value,t.id)){
          const x=(t.x-left)/geometry.scale,y=(t.y-top)/geometry.scale;
          completed++;
          if(heartMode&&body.value.id===t.id){
            let kind=0,heartX=x,heartY=y;
            body.modify(s=>{
              kind=endPlushieGesture(s,t.id,t.x,t.y,gestureTime(),false);
              // Tap hearts keep touch-down; the Up event retains the release position.
              if(kind===6){heartX=(s.x-left)/geometry.scale;heartY=(s.y-top)/geometry.scale;}
              return s;
            },true);
            if(kind===6)emitInput(6,t.id,heartX,heartY);
            if(kind)showHeart(kind,heartX,heartY);
          }
          emitInput(2,t.id,x,y);
        }
        return value;
      },true);
      for(let i=0;i<completed;i++)performRecord();
      if(state.value.touches.length===0)manager.end();
    })
    .onTouchesCancelled((_event,manager)=>{
      'worklet';if(!running.value)return;state.modify(value=>{for(const t of value.touches)emitInput(3,t.id,t.x,t.y);if(heartMode){body.value=createPlushieGesture();showHeart(3);}cancelToyTouches(value);return value;},true);manager.fail();
    })
    .onFinalize(()=>{
      'worklet';if(running.value&&state.value.touches.length)state.modify(value=>{for(const t of value.touches)emitInput(3,t.id,t.x,t.y);if(heartMode){body.value=createPlushieGesture();showHeart(3);}cancelToyTouches(value);return value;},true);
    }),[state,clock,geometry,left,top,disabled,readOnly,feedback,performRecord,running,emitInput,heartMode,beforeEnd,body,showHeart,gestureTime,dailyHaptics,dailyGestureGeneration,inputGenerationUI]);
  return {state,gesture,handle,performHit,record:performRecord,identity,hearts,heartClock,reduced};
}
