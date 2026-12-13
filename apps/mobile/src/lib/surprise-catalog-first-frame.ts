import { AppState } from 'react-native';
import { SURPRISE_SEASONAL_FIRST_ID } from '@novame/domain';
import type { SkImage, SkPicture } from '@shopify/react-native-skia';
import { prepareSurpriseBitmap } from './prepared-surprise-bitmap';
import { prepareSurpriseSeasonalArt } from './surprise-seasonal-assets';
import { sessionEpoch, subscribeSessionIdentity } from './session-lifecycle';
import { createSurpriseSceneResources, recordSurpriseScenePicture, surpriseSceneOpeningColor } from './surprise-scene-picture';

export type SurpriseCatalogPreview = { animationId: number; uri: string; width: number; height: number; reduce: boolean };
export type SurpriseCatalogFirstFrame = SurpriseCatalogPreview & {
  picture: SkPicture; image: SkImage; art: readonly SkImage[]; background: string;
  resources: ReturnType<typeof createSurpriseSceneResources>;
};

const MAX_FRAMES = 3;
const ready = new Map<string, SurpriseCatalogFirstFrame>();
const pending = new Map<string, Promise<SurpriseCatalogFirstFrame>>();
let generation = 0;
const keyOf = ({animationId, uri, width, height, reduce}: SurpriseCatalogPreview) =>
  JSON.stringify([animationId, uri, width, height, reduce]);

export function getSurpriseCatalogFirstFrame(scene: SurpriseCatalogPreview) {
  const key = keyOf(scene);
  const cached = ready.get(key);
  if (cached) {
    ready.delete(key);
    ready.set(key, cached);
  }
  return cached;
}

export function prepareSurpriseCatalogFirstFrame(scene: SurpriseCatalogPreview): Promise<SurpriseCatalogFirstFrame> {
  const existing = getSurpriseCatalogFirstFrame(scene);
  if (existing) return Promise.resolve(existing);
  const key = keyOf(scene);
  const flight = pending.get(key);
  if (flight) return flight;
  const epoch = sessionEpoch(), revision = generation;
  const task = Promise.all([
    prepareSurpriseBitmap(scene.uri),
    prepareSurpriseSeasonalArt(scene.animationId - SURPRISE_SEASONAL_FIRST_ID),
  ]).then(([image, art]) => {
    if (epoch !== sessionEpoch() || revision !== generation) throw Error('preview_scope_changed');
    const background = surpriseSceneOpeningColor(scene.animationId);
    const resources = createSurpriseSceneResources(scene.animationId);
    const picture = recordSurpriseScenePicture(resources, scene.animationId, image, art, scene.width, scene.height, 0, scene.reduce, background);
    const frame = {...scene, picture, image, art, background, resources};
    ready.set(key, frame);
    // A visible Canvas may still hold the picture. Release only the cache reference.
    if (ready.size > MAX_FRAMES) ready.delete(ready.keys().next().value!);
    return frame;
  }).finally(() => {
    if (pending.get(key) === task) pending.delete(key);
  });
  pending.set(key, task);
  return task;
}

function clearFirstFrames() {
  generation++;
  pending.clear();
  ready.clear();
}

subscribeSessionIdentity(clearFirstFrames);
AppState.addEventListener('memoryWarning', clearFirstFrames);
