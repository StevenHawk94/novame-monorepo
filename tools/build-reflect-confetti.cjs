/** Build once, not in the mobile render path. node tools/build-reflect-confetti.cjs --check */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'apps/mobile/assets/animations/reflect.json');
const outputPath = path.join(root, 'apps/mobile/assets/animations/reflect-dense.json');

function shiftKeyframes(value, delay) {
  if (!value || typeof value !== 'object') return;
  if (value.a === 1 && Array.isArray(value.k)) {
    for (const key of value.k) if (typeof key.t === 'number') key.t += delay;
  }
  for (const child of Object.values(value)) shiftKeyframes(child, delay);
}
function buildDenseConfetti(source) {
  const result = structuredClone(source);
  result.nm = 'Reflect celebration — double density';
  for (const asset of result.assets) {
    if (!asset.layers?.every((layer) => layer.ty === 4)) continue;
    const original = asset.layers;
    let nextIndex = Math.max(...original.map((layer) => layer.ind)) + 1;
    const extras = original.map((layer, index) => {
      const copy = structuredClone(layer);
      copy.ind = nextIndex++;
      copy.nm = `${layer.nm} extra`;
      // Offset trajectories, not shape-local coordinates: spinning particles
      // remain independent rather than orbiting a coincident original.
      const dx = (index % 2 ? -1 : 1) * (24 + (index * 13) % 35);
      const dy = (index % 3 - 1) * 18;
      const position = copy.ks.p;
      const offset = (point) => { point[0] += dx; point[1] += dy; };
      if (position.a === 1) {
        for (const key of position.k) {
          if (key.s) offset(key.s);
          if (key.e) offset(key.e);
        }
      } else offset(position.k);
      const delay = 3 + index % 7;
      shiftKeyframes(copy, delay);
      copy.ip += delay;
      copy.op = Math.min(copy.op + delay, result.op);
      return copy;
    });
    asset.layers = original.flatMap((layer, index) => [layer, extras[index]]);
  }
  // Keep the original 5s timeline, paths, colours and four emitter placements.
  return result;
}

// Key by original RGB so streamers (strokes) and solid pieces use the same palette.
const palettes = {
  'gift-sent': { 'ff4333': 'ef464b', 'ff1f90': 'ffcb38', '1fd7ff': '368af4', '008545': '995be5' },
  'date-result': { 'ff4333': 'ff842e', 'ff1f90': 'ffcf38', '1fd7ff': '438fea', '008545': '39ac68' },
};

function recolor(dense, palette) {
  const copy = structuredClone(dense);
  function visit(shape) {
    if (shape.it) shape.it.forEach(visit);
    if (shape.ty !== 'fl' && shape.ty !== 'st') return;
    const color = shape.c.k;
    const rgb = color.slice(0, 3).map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');
    const hex = palette[rgb];
    if (!hex) throw new Error('Missing confetti color for ' + rgb);
    for (let i = 0; i < 3; i++) color[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255;
  }
  for (const asset of copy.assets) for (const layer of asset.layers) layer.shapes?.forEach(visit);
  return copy;
}

if (require.main === module) {
  const dense = buildDenseConfetti(JSON.parse(fs.readFileSync(sourcePath, 'utf8')));
  const themes = Object.entries(palettes).map(([name, palette]) =>
    [path.join(path.dirname(outputPath), name + '-confetti.json'), recolor(dense, palette)]);
  for (const [file, composition] of [[outputPath, dense], ...themes]) {
    const generated = JSON.stringify(composition);
    if (process.argv.includes('--check')) {
      if (fs.readFileSync(file, 'utf8').trim() !== generated) throw new Error(`Rebuild ${path.basename(file)}`);
      console.log(`${path.basename(file)} is up to date.`);
    } else if (process.argv.includes('--write')) {
      fs.writeFileSync(file, generated + '\n');
      console.log(`Generated ${path.basename(file)}`);
    } else if (file === outputPath) process.stdout.write(generated + '\n');
  }
}
module.exports = { buildDenseConfetti };
