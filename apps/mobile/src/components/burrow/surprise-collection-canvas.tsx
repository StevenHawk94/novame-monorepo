import { memo, useCallback, useEffect, useId, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Picture, Skia, type SkImage } from '@shopify/react-native-skia';
import { runOnJS, useAnimatedReaction, useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { SURPRISE_SEASONAL_FIRST_ID } from '@novame/domain';
import { usePreparedSurpriseBitmap } from '@/lib/prepared-surprise-bitmap';
import { useSurpriseSeasonalArt } from '@/lib/surprise-seasonal-assets';
import { createSurpriseSceneResources, recordSurpriseScenePicture } from '@/lib/surprise-scene-picture';
import type { SurpriseCatalogFirstFrame } from '@/lib/surprise-catalog-first-frame';

type Props = {
  width: number; height: number; playing: boolean; animationId: number;
  replay?: number; onReady?: () => void; reduce?: boolean;
};
type RendererProps = Props & {
  image: SkImage | null; art: readonly SkImage[] | null; readyKey: string;
  openingFrame?: SurpriseCatalogFirstFrame;
  primeFirstDraw?: boolean;
};

function SurpriseSceneCanvas({image, art, readyKey, width, height, playing, animationId, onReady, reduce = false, openingFrame, primeFirstDraw}: RendererProps) {
  const clock = useSharedValue(0), last = useSharedValue(-1), prepared = useSharedValue('');
  const resources = useMemo(() => openingFrame?.resources ?? createSurpriseSceneResources(animationId), [animationId, openingFrame]);
  const reportReady = useCallback(() => onReady?.(), [onReady]);
  // First-open transitions must warm the actual UI-thread drawing path before revealing it.
  const seed = primeFirstDraw ? undefined : openingFrame?.picture;
  const seedMatches = openingFrame?.width === width && openingFrame.height === height && openingFrame.reduce === reduce;
  const background = openingFrame?.background;
  const frames = useFrameCallback(frame => {
    if (last.value >= 0) clock.value += Math.max(0, Math.min(50, frame.timestamp - last.value));
    last.value = frame.timestamp;
  }, false);
  useEffect(() => {
    last.value = -1;
    frames.setActive(!!image && !!art && playing && !reduce);
    return () => frames.setActive(false);
  }, [image, art, playing, reduce, frames, last]);

  const picture = useDerivedValue(() => {
    // Replay starts at zero on the same UI turn that draws the replay.
    if (prepared.value !== readyKey) {
      clock.value = 0;
      last.value = -1;
    }
    // Each scene owns its ending. Its clock keeps advancing for ambient motion.
    const seconds = clock.value / 1000;
    const result = seed && seedMatches && clock.value === 0 ? seed
      : recordSurpriseScenePicture(resources, animationId, image, art, width, height, seconds, reduce, background);
    if (image && art && prepared.value !== readyKey) prepared.value = readyKey;
    return result;
  }, [image, art, width, height, animationId, reduce, resources, readyKey, seed, seedMatches, background]);

  // Send/receive readiness still depends on the selected scene's first picture.
  useAnimatedReaction(() => prepared.value, (ready, previous) => {
    if (ready && ready !== previous) runOnJS(reportReady)();
  }, [reportReady]);
  return <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}><Picture picture={picture}/></Canvas>;
}

/** One renderer for real playback. Replay replaces its clock and keeps its decoded head. */
export const SurpriseCollectionCanvas = memo(function SurpriseCollectionCanvas({uri, replay = 0, ...props}: Props & {uri: string}) {
  const image = usePreparedSurpriseBitmap(uri);
  const art = useSurpriseSeasonalArt(props.animationId - SURPRISE_SEASONAL_FIRST_ID);
  return <SurpriseSceneCanvas {...props} image={image} art={art} readyKey={uri + '|' + props.animationId + '|' + replay}/>;
});

/** The catalog hands the native renderer a complete scene and its original decoded art. */
export function SurpriseCatalogCanvas({frame, width, height, playing, reduce, onReady, primeFirstDraw}: {
  frame: SurpriseCatalogFirstFrame; primeFirstDraw?:boolean; width: number; height: number; playing: boolean; reduce: boolean; onReady?:()=>void;
}) {
  const instance = useId();
  return <SurpriseSceneCanvas openingFrame={frame} primeFirstDraw={primeFirstDraw} image={frame.image} art={frame.art}
    width={width} height={height} playing={playing} reduce={reduce}
    onReady={onReady}
    animationId={frame.animationId} readyKey={(frame.uri.startsWith('data:') ? instance : frame.uri) + '|' + frame.animationId}/>;
}
