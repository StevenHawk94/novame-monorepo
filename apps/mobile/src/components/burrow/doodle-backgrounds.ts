import {
  BlendMode, BlurStyle, ClipOp, ImageFormat, PaintStyle, Skia, StrokeCap, TileMode, VertexMode,
  type SkCanvas, type SkColor, type SkPaint, type SkPicture, type SkPoint,
} from '@shopify/react-native-skia';
import { yieldToUi } from '@/lib/ui-idle';

export const DEFAULT_DOODLE_TEMPLATE = 'pink';
export const doodleBackgrounds = [
  { id: DEFAULT_DOODLE_TEMPLATE, label: 'Pink gradient' },
  { id: 'violet', label: 'Violet gradient' },
  { id: 'glow', label: 'Glowing hearts' },
  { id: 'rainbow', label: 'Rainbow hearts' },
] as const;

export type DoodleBackground = typeof doodleBackgrounds[number]['id'];
export const doodleBackgroundBase: Record<DoodleBackground, string> = {
  pink: '#ff9dbf', violet: '#8847ce', glow: '#000000', rainbow: '#bdf9dd',
};

const artWidth = 900;
const artHeight = 1950;
export const DOODLE_TEMPLATE_ASPECT = artWidth / artHeight;
type Heart = readonly [x: number, y: number, width: number, rotation: number];
const glowHearts = [
  [785, 274, 330, 23, .8],
  [140, 413, 106, -24, .38],
  [453, 821, 598, 0, 1],
  [221, 1342, 334, 22, 1],
  [710, 1263, 102, 10, .29],
  [603, 1666, 358, -27, 1],
  [181, 1682, 79, 0, .40],
] as const;
const glassHearts: readonly Heart[] = [
  [120, 302, 296, 162], [536, 252, 233, 25], [703, 562, 455, -28],
  [286, 488, 123, 0], [134, 579, 95, -77], [-24, 779, 155, -30],
  [248, 744, 221, -49], [550, 921, 235, 154], [192, 1105, 299, 150],
  [818, 1092, 383, -34], [454, 1247, 164, -25], [869, 1401, 193, -34],
  [171, 1469, 126, 7], [490, 1593, 478, -25], [3, 1688, 290, 26],
  [796, 1651, 119, -10],
];

const pictureCache = new Map<DoodleBackground, SkPicture>();

export function coverDoodleBackground(width: number, height: number) {
  const scale = Math.max(width / artWidth, height / artHeight);
  return { scale, x: (width - artWidth * scale) / 2, y: (height - artHeight * scale) / 2 };
}

function gradient(paint: SkPaint, start: SkPoint, end: SkPoint, colors: string[], stops?: number[]) {
  const shader = Skia.Shader.MakeLinearGradient(start, end, colors.map(Skia.Color), stops ?? null, TileMode.Clamp);
  paint.setShader(shader);
  shader.dispose();
}

function radial(paint: SkPaint, x: number, y: number, radius: number, colors: string[], stops: number[]) {
  const shader = Skia.Shader.MakeRadialGradient({ x, y }, radius, colors.map(Skia.Color), stops, TileMode.Clamp);
  paint.setShader(shader);
  shader.dispose();
}

function drawGlowHearts(canvas: SkCanvas, paint: SkPaint) {
  const heart = Skia.Path.MakeFromSVGString(
    'M0 -.41 C-.31 -.85 -.98 -.86 -1 -.24 C-1 .21 -.54 .57 0 .94 C.54 .57 1 .21 1 -.24 C.98 -.86 .31 -.85 0 -.41Z',
  )!;
  canvas.drawColor(Skia.Color('#000000'));
  paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, .20, true));
  radial(paint, 0, .22, 1.03, ['#ffbabb', '#fdbada', '#db93bc'], [0, .61, 1]);
  for (const [x, y, width, rotation, opacity] of glowHearts) {
    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(rotation, 0, 0);
    canvas.scale(width / 2, width / 2);
    paint.setAlphaf(opacity);
    canvas.drawPath(heart, paint);
    canvas.restore();
  }
  heart.dispose();
}

function drawGlassHearts(canvas: SkCanvas, paint: SkPaint) {
  gradient(paint, { x: 0, y: 0 }, { x: 0, y: artHeight },
    ['#ff99ba', '#ffa7b2', '#febdb6', '#f3ffb3', '#bdf9dd', '#8ef6ff', '#a8cde9', '#b9b0dd', '#dcc0de', '#dcc0de'],
    [0, .072, .134, .248, .38, .50, .60, .747, .845, 1]);
  canvas.drawRect(Skia.XYWHRect(0, 0, artWidth, artHeight), paint);

  const heart = Skia.Path.MakeFromSVGString(
    'M0 -.41 C-.18 -.38 -.30 -.81 -.61 -.82 C-.94 -.83 -1 -.53 -1 -.26 C-.99 .17 -.61 .55 -.12 .87 Q0 .96 .13 .84 C.55 .53 .96 .16 1 -.23 C1.05 -.58 .84 -.79 .62 -.77 C.34 -.76 .15 -.44 0 -.41Z',
  )!;
  const sheen = Skia.Path.MakeFromSVGString(
    'M-.91 -.31 C-.90 -.58 -.80 -.72 -.65 -.74 C-.49 -.77 -.39 -.65 -.29 -.53 M.43 -.67 Q.66 -.81 .83 -.65 M.15 .79 Q.51 .58 .78 .25',
  )!;
  const rimBlur = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, .023, true);
  const sheenBlur = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, .009, true);
  for (const [x, y, width, rotation] of glassHearts) {
    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(rotation, 0, 0);
    canvas.scale(width / 2, width / 2);
    paint.setStyle(PaintStyle.Fill);
    gradient(paint, { x: -.57, y: -.83 }, { x: .50, y: .84 },
      ['#60347843', '#884e7443', '#799a932f', '#647e963f', '#454a7b58'], [0, .24, .54, .75, 1]);
    canvas.drawPath(heart, paint);

    paint.setStyle(PaintStyle.Stroke);
    canvas.save();
    canvas.clipPath(heart, ClipOp.Intersect, true);
    paint.setStrokeWidth(.090);
    gradient(paint, { x: -.72, y: -.66 }, { x: .65, y: .60 },
      ['#925ba375', '#fcf9da95', '#867b9f70', '#c7f0ee80', '#6461a890'], [0, .22, .48, .73, 1]);
    paint.setMaskFilter(rimBlur);
    canvas.drawPath(heart, paint);
    canvas.restore();
    paint.setMaskFilter(null);

    paint.setStrokeWidth(.017);
    gradient(paint, { x: -.80, y: -.79 }, { x: .74, y: .69 },
      ['#95759bb0', '#fff8cda0', '#b3869380', '#75aab990', '#6e61a7a5'], [0, .27, .47, .69, 1]);
    canvas.drawPath(heart, paint);

    paint.setStrokeWidth(.031);
    gradient(paint, { x: -1, y: -.7 }, { x: 1, y: .65 },
      ['#fffdec20', '#ffffed9b', '#ffffff38', '#e0f3ff79'], [0, .26, .67, 1]);
    paint.setMaskFilter(sheenBlur);
    canvas.drawPath(sheen, paint);
    paint.setMaskFilter(null);
    canvas.restore();
  }
  sheen.dispose();
  heart.dispose();
}

// Color stops for the diagonal pink band and the soft lower-left highlight.
const pinkStops = [
  'ff498c ff4a8d ff4f90 ff5a98 ff6da4 ff87b4 ffa8c8 ffbfd7',
  'ff5594 fe5191 ff5292 ff5a98 fe69a1 ff7faf fe9cc2 ffb1ce',
  'ff78aa ff68a1 ff5d99 fe5896 ff5c99 ff6ba3 ff84b2 ff95bd',
  'ffacca ff95bd ff7dad ff68a1 ff5b98 ff5f9b ff6fa6 ff7faf',
  'ffd9e8 fed2e3 ffc8dd feaecb ff8cb7 ff77a9 fe74a7 ff7aac',
  'ffe1eb ffeef4 fffdfe fff7fa fedee9 febdd5 ffa4c5 ff9bc1',
  'fecbde ffdbe9 fee9f0 ffeef4 ffe8f0 ffd4e5 ffbfd7 feb2ce',
  'ffafcc ffbfd7 ffcee1 ffd6e7 ffd6e6 ffccdf ffbbd4 ffafcc',
  'ff9fc2 ffb3cf fec3d9 ffccdf ffcce0 ffc5db ffb7d2 ffacca',
].map(row => row.split(' ').map(hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)));

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + .5 * t * ((c - a) + t * ((2 * a - 5 * b + 4 * c - d) + t * (3 * (b - c) + d - a)));
}

function drawPinkGradient(canvas: SkCanvas, paint: SkPaint) {
  const columns = 28, rows = 48;
  const positions: SkPoint[] = [];
  const colors: SkColor[] = [];
  const indices: number[] = [];
  const lastRow = pinkStops.length - 1, lastColumn = pinkStops[0].length - 1;

  for (let row = 0; row <= rows; row++) {
    const v = row / rows * lastRow, i = Math.floor(v);
    const neighbors = [Math.max(0, i - 1), i, Math.min(lastRow, i + 1), Math.min(lastRow, i + 2)];
    for (let column = 0; column <= columns; column++) {
      const x = column / columns;
      const u = x <= .90 ? x / .15 : 6 + (x - .90) / .10;
      const j = Math.min(lastColumn, Math.floor(u));
      const channels = [0, 1, 2].map(channel => {
        const a = neighbors.map(k => {
          const stops = pinkStops[k];
          return cubic(stops[Math.max(0, j - 1)][channel], stops[j][channel],
            stops[Math.min(lastColumn, j + 1)][channel], stops[Math.min(lastColumn, j + 2)][channel], u - j);
        });
        return Math.max(0, Math.min(1, cubic(a[0], a[1], a[2], a[3], v - i)));
      });
      positions.push({ x: x * artWidth, y: row / rows * artHeight });
      colors.push(new Float32Array([...channels, 1]));
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column, b = a + columns + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const mesh = Skia.MakeVertices(VertexMode.Triangles, positions, null, colors, indices, false);
  canvas.drawVertices(mesh, BlendMode.Dst, paint);
  mesh.dispose();
}

export function doodleBackgroundPicture(id: DoodleBackground) {
  const cached = pictureCache.get(id);
  if (cached) return cached;

  const recorder = Skia.PictureRecorder(), paint = Skia.Paint();
  const bounds = Skia.XYWHRect(0, 0, artWidth, artHeight);
  const canvas = recorder.beginRecording(bounds);
  paint.setAntiAlias(true);
  paint.setStrokeCap(StrokeCap.Round);
  switch (id) {
    case 'glow':
      drawGlowHearts(canvas, paint);
      break;
    case 'rainbow':
      drawGlassHearts(canvas, paint);
      break;
    case 'pink':
      drawPinkGradient(canvas, paint);
      break;
    case 'violet':
      radial(paint, 450, 978, 1074,
        ['#302dd0', '#5337ce', '#8244cd', '#ad50ca', '#d158c8', '#ed61c5', '#fe66c4'],
        [0, .19, .419, .632, .79, .91, 1]);
      canvas.drawRect(bounds, paint);
      break;
  }
  const picture = recorder.finishRecordingAsPicture();
  paint.dispose();
  recorder.dispose();
  pictureCache.set(id, picture);
  return picture;
}

export function doodleBackgroundOutputSize(aspect: number) {
  return aspect >= 1000
    ? { width: 720, height: Math.round(720_000 / aspect) }
    : { width: Math.round(.72 * aspect), height: 720 };
}

export async function prepareDoodleBackground(id: DoodleBackground, aspect: number) {
  await yieldToUi();
  // Render the same picture as the editor. Protocol 2 readers already understand this JPEG.
  const { width, height } = doodleBackgroundOutputSize(aspect);
  const surface = Skia.Surface.Make(width, height);
  if (!surface) throw Error('invalid_photo');
  let snapshot;
  try {
    const canvas = surface.getCanvas();
    const { x, y, scale } = coverDoodleBackground(width, height);
    canvas.translate(x, y);
    canvas.scale(scale, scale);
    canvas.drawPicture(doodleBackgroundPicture(id));
    surface.flush();
    snapshot = surface.makeImageSnapshot();
    const bytes = snapshot.encodeToBase64(ImageFormat.JPEG, 85);
    if (!bytes || bytes.length > 400_000) throw Error('invalid_photo');
    return bytes;
  } finally {
    snapshot?.dispose();
    surface.dispose();
  }
}
