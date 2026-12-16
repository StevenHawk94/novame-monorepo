import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as files from 'expo-file-system/legacy';
import { randomUUID } from 'expo-crypto';
import tones from './plushie-skin-tones.json';
import type { BurrowArtAsset } from './burrow-art-assets';
import { PLUSHIE_DEFAULT_LAYER_TONE, type PlushieSkinMask } from './generated/plushie-skin-masks';
import { normalizeMetroAssetUri } from './metro-asset-uri';
import { yieldToUi } from './ui-idle';
type CostumeMask = Omit<PlushieSkinMask, 'source'> & {source:number|string};

// Bump when the drawing algorithm or common palette changes.
const directory = `${files.cacheDirectory}burrow-plushie-costume-v2/`;
const costumeName = (mask: CostumeMask, tone: number) => `${mask.revision}-${tone}.png`;
const loading = new Map<string, Promise<string>>();
/** One metadata lookup per mounted selection. No PNG is read on the JS thread. */
export function cachedPlushieCostume(mask: CostumeMask, tone: number): string | undefined {
  try {
    if (!files.cacheDirectory) return undefined;
    const file = new File(directory + costumeName(mask, tone));
    return file.size > 0 ? file.uri : undefined;
  } catch {
    return undefined;
  }
}

const effectSource = `
uniform shader base;
uniform shader mask;
uniform float3 toneDelta;
uniform float2 origin;
half4 main(float2 at) {
  float4 art = base.eval(at);
  // The imported weight is skin alpha * grey shading * (1 - costume alpha).
  // Replace the default skin contribution in premultiplied RGB. Garments
  // remain in front and neither the portrait opening nor the outline moves.
  float skin = mask.eval(at - origin).a;
  return half4(clamp(art.rgb + skin * toneDelta, 0.0, art.a), art.a);
}
`;

const renderers = new Map<string, ReturnType<typeof createRenderer>>();
let effect: ReturnType<typeof import('@shopify/react-native-skia').Skia.RuntimeEffect.Make> | undefined;

async function createRenderer(asset: BurrowArtAsset, mask: CostumeMask) {
  const { Skia, TileMode, FilterMode, MipmapMode, BlendMode } = await import('@shopify/react-native-skia');
  effect ??= Skia.RuntimeEffect.Make(effectSource);
  if (!effect) throw Error('costume_filter_unavailable');
  const costumeUri = async (moduleId: number | string) => {
    if (typeof moduleId === 'string' && moduleId.startsWith('https://media.novameapp.com/burrow/limited-shop/')) {
      const { ensureLimitedShopFile } = await import('./limited-shop-file-cache');
      return ensureLimitedShopFile(moduleId);
    }
    const bundled = Asset.fromModule(moduleId);
    // Read the corrected Metro URL directly before Expo Asset can download
    // the invalid path. Embedded modules still use Expo's local resolution.
    const normalized = normalizeMetroAssetUri(bundled.uri);
    return normalized === bundled.uri
      ? (await bundled.downloadAsync()).localUri ?? bundled.uri
      : normalized;
  };
  const shaderFor = async (source: number | string, tile: typeof TileMode.Clamp | typeof TileMode.Decal) => {
    const uri = await costumeUri(source);
    const data = await Skia.Data.fromURI(uri);
    try {
      const image = Skia.Image.MakeImageFromEncoded(data);
      if (!image) throw Error('costume_asset_unavailable');
      try {
        return {
          shader: image.makeShaderOptions(tile, tile, FilterMode.Nearest, MipmapMode.None),
          width: image.width(),
          height: image.height(),
        };
      } finally {
        image.dispose();
      }
    } finally {
      data.dispose();
    }
  };
  const source = typeof asset.source === 'number' ? asset.source : asset.source?.uri;
  if (source == null || !asset.photoBounds) throw Error('costume_source_unavailable');
  const runtime = effect;
  const [art, skin] = await Promise.all([shaderFor(source, TileMode.Clamp), shaderFor(mask.source, TileMode.Decal)]);
  const { width, height } = asset;
  const bodyRect = Skia.XYWHRect(0, 0, width, height);
  const skinRect = Skia.XYWHRect(mask.origin[0], mask.origin[1], skin.width, skin.height);
  return (color: string) => {
    const surface = Skia.Surface.Make(width, height);
    if (!surface) throw Error('costume_surface_unavailable');
    const paint = Skia.Paint();
    const toneDelta = PLUSHIE_DEFAULT_LAYER_TONE.map((base, channel) =>
      (parseInt(color.slice(1 + channel * 2, 3 + channel * 2), 16) - base) / 255);
    const shader = runtime.makeShaderWithChildren([...toneDelta, ...mask.origin], [art.shader, skin.shader]);
    try {
      const canvas = surface.getCanvas();
      // Only evaluate the tone shader over the cropped mask. Its output already
      // contains the base pixels, so replace them even at translucent edges.
      paint.setBlendMode(BlendMode.Src);
      paint.setShader(art.shader);
      canvas.drawRect(bodyRect, paint);
      paint.setShader(shader);
      canvas.drawRect(skinRect, paint);
      return surface.makeImageSnapshot();
    } finally {
      shader.dispose();
      paint.dispose();
      surface.dispose();
    }
  };
}

export function plushieCostumeRenderer(asset: BurrowArtAsset, mask: CostumeMask) {
  let renderer = renderers.get(mask.revision);
  if (!renderer) {
    renderer = createRenderer(asset, mask).catch(error => {
      if (renderers.get(mask.revision) === renderer) renderers.delete(mask.revision);
      throw error;
    });
  }
  renderers.delete(mask.revision);
  renderers.set(mask.revision, renderer);
  if (renderers.size > 2) renderers.delete(renderers.keys().next().value!);
  return renderer;
}

export function preparePlushieCostume(asset: BurrowArtAsset, mask: CostumeMask, tone: number): Promise<string> {
  const color = tones[tone];
  if (!color) return Promise.reject(Error('invalid_costume_tone'));
  const name = costumeName(mask, tone);
  const active = loading.get(name);
  if (active) return active;

  const work = (async () => {
    if (!files.cacheDirectory) throw Error('costume_cache_unavailable');
    const destination = directory + name;
    const existing = await files.getInfoAsync(destination);
    if (existing.exists && !existing.isDirectory && existing.size > 0) return destination;

    const render = await plushieCostumeRenderer(asset, mask);
    await files.makeDirectoryAsync(directory, { intermediates: true });
    await yieldToUi(0);
    const image = render(color);
    let encoded: string;
    try { encoded = image.encodeToBase64(); } finally { image.dispose(); }
    if (!encoded) throw Error('costume_encode_failed');
    const temporary = `${files.cacheDirectory}plushie-costume-${randomUUID()}.png`;
    try {
      await files.writeAsStringAsync(temporary, encoded, { encoding: files.EncodingType.Base64 });
      if (existing.exists) await files.deleteAsync(destination, { idempotent: true });
      await files.moveAsync({ from: temporary, to: destination });
      return destination;
    } finally {
      await files.deleteAsync(temporary, { idempotent: true }).catch(() => {});
    }
  })().finally(() => loading.delete(name));
  loading.set(name, work);
  return work;
}
