import {
  BlendMode, ClipOp, FilterMode, MipmapMode, PaintStyle, Skia, StrokeCap, StrokeJoin, TileMode,
  type SkCanvas, type SkColor, type SkFont, type SkImage, type SkImageFilter, type SkPath,
} from '@shopify/react-native-skia';

type RadialGradient = { x: number; y: number; radius: number; colors: string[]; stops: number[] };

export function surpriseLoveContext(
  canvas: SkCanvas,
  fonts: Record<string, SkFont>,
  glow: SkImageFilter | null,
  staticPaths: Record<number, SkPath>,
  colors: Record<string, SkColor>,
  pixel: boolean,
) {
  'worklet';
  const path = Skia.Path.Make();
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const state = {
    fillStyle: '#000000' as string | RadialGradient,
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    screenBlend: false,
    font: '400 10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  const stack: Array<typeof state> = [];
  const color = (value: string) => colors[value] ?? Skia.Color(value);
  const svgPath = (value: string | number) => typeof value === 'number'
    ? staticPaths[value] ?? null
    : value ? Skia.Path.MakeFromSVGString(value) : null;
  const configure = (stroke = false) => {
    const style = stroke ? state.strokeStyle : state.fillStyle;
    const ink = typeof style === 'string' ? color(style) : color('#ffffff');
    paint.setStyle(stroke ? PaintStyle.Stroke : PaintStyle.Fill);
    paint.setStrokeWidth(state.lineWidth);
    paint.setStrokeCap(state.lineCap === 'round' ? StrokeCap.Round : StrokeCap.Butt);
    paint.setStrokeJoin(state.lineJoin === 'round' ? StrokeJoin.Round : StrokeJoin.Miter);
    paint.setColor(ink);
    paint.setAlphaf(Math.max(0, Math.min(1, state.globalAlpha)) * ink[3]);
    paint.setShader(typeof style === 'string' ? null : Skia.Shader.MakeRadialGradient(
      Skia.Point(style.x, style.y), style.radius, style.colors.map(color), style.stops, TileMode.Clamp,
    ));
    paint.setImageFilter(null);
    paint.setBlendMode(state.screenBlend ? BlendMode.Screen : BlendMode.SrcOver);
  };
  function drawText(value: string, x: number, y: number, maxWidth: number | undefined, stroke: boolean) {
    const [, weight = '400', size = '10'] = /^(?:(\d{3})\s+)?([\d.]+)px/.exec(state.font) ?? [];
    const font = fonts[weight] ?? fonts['400'];
    font.setSize(Number(size));
    const width = font.measureText(value).width;
    const scale = maxWidth && width > maxWidth ? maxWidth / width : 1;
    const alignment = state.textAlign === 'center' ? .5 : state.textAlign === 'right' ? 1 : 0;
    const metrics = font.getMetrics();
    const baseline = state.textBaseline === 'middle' ? -(metrics.ascent + metrics.descent) / 2 : 0;
    configure(stroke);
    canvas.save();
    canvas.translate(x, y + baseline);
    canvas.scale(scale, 1);
    canvas.drawText(value, -width * alignment, 0, paint, font);
    canvas.restore();
  }
  const drawPath = (value: string | number | SkPath | null | undefined, stroke: boolean) => {
    const shape = typeof value === 'string' || typeof value === 'number' ? svgPath(value) : value === undefined ? path : value;
    if (!shape) return;
    configure(stroke);
    canvas.drawPath(shape, paint);
  };
  const drawImageRegion = (image: SkImage, source: readonly [number, number, number, number], x: number, y: number, w: number, h: number) => {
    paint.setStyle(PaintStyle.Fill);
    paint.setShader(null);
    paint.setColor(color('#ffffff'));
    paint.setAlphaf(Math.max(0, Math.min(1, state.globalAlpha)));
    paint.setBlendMode(state.screenBlend ? BlendMode.Screen : BlendMode.SrcOver);
    paint.setImageFilter(state.shadowBlur && state.shadowColor ? glow : null);
    canvas.drawImageRectOptions(image, Skia.XYWHRect(...source),
      Skia.XYWHRect(x, y, w, h), pixel ? FilterMode.Nearest : FilterMode.Linear, MipmapMode.None, paint);
  };

  return {
    get fillStyle() { return state.fillStyle; },
    set fillStyle(value) { state.fillStyle = value; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(value) { state.strokeStyle = value; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(value) { state.lineWidth = value; },
    get lineCap() { return state.lineCap; },
    set lineCap(value) { state.lineCap = value; },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(value) { state.lineJoin = value; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(value) { state.globalAlpha = value; },
    get shadowColor() { return state.shadowColor; },
    set shadowColor(value) { state.shadowColor = value; },
    get shadowBlur() { return state.shadowBlur; },
    set shadowBlur(value) { state.shadowBlur = value; },
    set screenBlend(value: boolean) { state.screenBlend = value; },
    get font() { return state.font; },
    set font(value) { state.font = value; },
    get textAlign() { return state.textAlign; },
    set textAlign(value) { state.textAlign = value; },
    get textBaseline() { return state.textBaseline; },
    set textBaseline(value) { state.textBaseline = value; },
    svgPath,
    save() { canvas.save(); stack.push({ ...state }); },
    restore() { const prior = stack.pop(); if (prior) { canvas.restore(); Object.assign(state, prior); } },
    translate(x: number, y: number) { canvas.translate(x, y); },
    rotate(angle: number) { canvas.rotate(angle * 180 / Math.PI, 0, 0); },
    scale(x: number, y: number) { canvas.scale(x, y); },
    transform(a: number, b: number, c: number, d: number, x: number, y: number) {
      canvas.concat([a, c, x, b, d, y, 0, 0, 1]);
    },
    beginPath() { path.reset(); },
    moveTo(x: number, y: number) { path.moveTo(x, y); },
    lineTo(x: number, y: number) { if (path.isEmpty()) path.moveTo(x, y); else path.lineTo(x, y); },
    bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
      path.cubicTo(a, b, c, d, x, y);
    },
    quadraticCurveTo(a: number, b: number, x: number, y: number) { path.quadTo(a, b, x, y); },
    closePath() { path.close(); },
    rect(x: number, y: number, w: number, h: number) { path.addRect(Skia.XYWHRect(x, y, w, h)); },
    roundRect(x: number, y: number, w: number, h: number, radius: number) {
      const r = Math.max(0, Math.min(radius, w / 2, h / 2));
      path.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r));
    },
    arc(x: number, y: number, radius: number, start: number, end: number) {
      if (radius <= 0) return;
      const turn = 2 * Math.PI;
      if (end - start >= turn) { path.addCircle(x, y, radius); return; }
      const sweep = ((end - start) % turn + turn) % turn;
      path.arcToOval(Skia.XYWHRect(x - radius, y - radius, 2 * radius, 2 * radius),
        start * 180 / Math.PI, sweep * 180 / Math.PI, path.isEmpty());
    },
    // The source uses only full, axis-aligned ellipses.
    ellipse(x: number, y: number, rx: number, ry: number, _rotation: number, _start: number, _end: number) {
      path.addOval(Skia.XYWHRect(x - rx, y - ry, 2 * rx, 2 * ry));
    },
    createRadialGradient(_x: number, _y: number, _r: number, x: number, y: number, radius: number) {
      const gradient: RadialGradient = { x, y, radius, colors: [], stops: [] };
      return Object.assign(gradient, {
        addColorStop(stop: number, value: string) { gradient.stops.push(stop); gradient.colors.push(value); },
      });
    },
    fill(value?: string | number | SkPath | null) { drawPath(value, false); },
    stroke(value?: string | number | SkPath | null) { drawPath(value, true); },
    clip(shape: SkPath = path) { canvas.clipPath(shape, ClipOp.Intersect, true); },
    fillRect(x: number, y: number, w: number, h: number) {
      configure();
      canvas.drawRect(Skia.XYWHRect(x, y, w, h), paint);
    },
    fillText(value: string, x: number, y: number, maxWidth?: number) { drawText(value, x, y, maxWidth, false); },
    strokeText(value: string, x: number, y: number) { drawText(value, x, y, undefined, true); },
    drawImageRegion,
    drawImage(image: SkImage, x: number, y: number, w: number, h: number) {
      drawImageRegion(image, [0, 0, image.width(), image.height()], x, y, w, h);
    },
  };
}

export type SurpriseLoveContext = ReturnType<typeof surpriseLoveContext>;
