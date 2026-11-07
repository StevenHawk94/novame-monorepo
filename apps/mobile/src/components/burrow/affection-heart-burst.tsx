import type {SharedValue} from 'react-native-reanimated';
import {BurstHeartCanvas} from './affection-heart-particles';
import type {HeartPoint} from '@/lib/affection-heart-motion';
export {HEART_BURST_MS as AFFECTION_BURST_DURATION} from '@/lib/affection-heart-motion';
export function AffectionHeartBurst({clock,source,onReady}:{clock:SharedValue<number>;source?:HeartPoint;onReady?:()=>void}){
 return <BurstHeartCanvas clock={clock} source={source} onReady={onReady}/>;
}
