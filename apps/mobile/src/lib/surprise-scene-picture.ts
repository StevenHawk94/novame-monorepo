import { matchFont, Skia, type SkImage } from '@shopify/react-native-skia';
import { Platform } from 'react-native';
import { SURPRISE_LOVE_FIRST_ID, SURPRISE_SEASONAL_FIRST_ID } from '@novame/domain';
import { surpriseCanvasContext } from './surprise-canvas-context';
import { SURPRISE_COLLECTION_COLORS } from './surprise-collection-colors';
import { drawSurpriseCollection } from './surprise-collection-draw';
import { drawSurpriseLoveCollection, fitSurpriseLoveScene, surpriseLoveSceneOpeningColor } from './surprise-love-collection-draw';
import { surpriseLoveContext } from './surprise-love-context';
import { prepareSurpriseLovePaths } from './surprise-love-paths';
import { seasonalPaths } from './surprise-seasonal-data';
import { seasonArtworkPaths } from './surprise-seasonal-vectors';
import { drawSurpriseSeasonalScene, SURPRISE_SEASONAL_COLORS } from './surprise-seasonal-draw';

export const SURPRISE_PLAYBACK_BACKGROUND = '#342044';
const originalSceneColors = ['#342044','#39274f','#26172c','#45243a','#232d58','#282547','#3d2b4e','#39273f','#33283e','#272f45','#303d3b','#3e2c44','#4f3b59','#37314b','#4e3c52','#765667','#37334e','#34554e','#30455f','#764e43','#59494f','#745683'];

export function surpriseSceneOpeningColor(animationId = 10) {
  if (animationId >= SURPRISE_SEASONAL_FIRST_ID) return SURPRISE_SEASONAL_COLORS[animationId - SURPRISE_SEASONAL_FIRST_ID] ?? SURPRISE_PLAYBACK_BACKGROUND;
  if (animationId >= SURPRISE_LOVE_FIRST_ID) return surpriseLoveSceneOpeningColor(animationId - SURPRISE_LOVE_FIRST_ID);
  return originalSceneColors[animationId - 10] ?? SURPRISE_PLAYBACK_BACKGROUND;
}

export function createSurpriseSceneResources(animationId: number) {
  const love = animationId - SURPRISE_LOVE_FIRST_ID;
  const seasonal = animationId - SURPRISE_SEASONAL_FIRST_ID;
  const weights = love >= 0 ? ['400', '500', '600', '700', '800', '900'] as const : ['600', '700', '800'] as const;
  const fontFamily = Platform.OS === 'ios' ? 'Helvetica' : 'sans-serif';
  return {
    recorder: Skia.PictureRecorder(),
    fonts: Object.fromEntries(weights.map(fontWeight => [fontWeight, matchFont({fontFamily, fontWeight, fontSize:18})])),
    colors: Object.fromEntries(SURPRISE_COLLECTION_COLORS.map(color => [color, Skia.Color(color)])),
    glow: Skia.ImageFilter.MakeDropShadow(0, 0, 2.5, 2.5, Skia.Color(love >= 0 ? '#ffffff' : '#fff6e9'), null),
    paths: seasonal >= 0
      ? Object.fromEntries([...seasonalPaths.entries(), ...(seasonArtworkPaths[seasonal] ?? [])].flatMap(([i, d]) => {
        const path = Skia.Path.MakeFromSVGString(d);
        return path ? [[i, path]] : [];
      }))
      : love >= 0 ? prepareSurpriseLovePaths(love) : {},
  };
}

export function recordSurpriseScenePicture(
  resources: ReturnType<typeof createSurpriseSceneResources>,
  animationId: number, image: SkImage | null, art: readonly SkImage[] | null,
  width: number, height: number, seconds: number, reduce: boolean, background?: string,
) {
  'worklet';
  const bounds = Skia.XYWHRect(0, 0, width, height);
  const canvas = resources.recorder.beginRecording(bounds);
  if (background) {
    const paint = Skia.Paint();
    paint.setColor(Skia.Color(background));
    canvas.drawRect(bounds, paint);
  }
  if (image && art) {
    const love = animationId - SURPRISE_LOVE_FIRST_ID;
    const seasonal = animationId - SURPRISE_SEASONAL_FIRST_ID;
    if (love >= 0) {
      const viewport = fitSurpriseLoveScene(width, height, seasonal >= 0 ? -1 : love);
      canvas.translate(viewport.insetX * viewport.scale, viewport.insetY * viewport.scale);
      canvas.scale(viewport.scale, viewport.scale);
      const context = surpriseLoveContext(canvas, resources.fonts, resources.glow, resources.paths, resources.colors, seasonal < 0 && love === 4);
      if (seasonal >= 0) drawSurpriseSeasonalScene(context, image, art, seasonal, seconds, reduce, viewport);
      else drawSurpriseLoveCollection(context, image, seconds, love, reduce, viewport);
    } else {
      const scale = Math.min(width / 390, height / 780);
      canvas.translate((width - 390 * scale) / 2, (height - 780 * scale) / 2);
      canvas.scale(scale, scale);
      const context = surpriseCanvasContext(canvas, resources.fonts, resources.colors, resources.glow!);
      drawSurpriseCollection(context, image, reduce ? 5.5 : seconds, Math.max(0, Math.min(21, animationId - 10)));
    }
  }
  return resources.recorder.finishRecordingAsPicture();
}
