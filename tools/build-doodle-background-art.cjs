// Run with node tools/build-doodle-background-art.cjs after changing the template artwork.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { sharp } = require('../apps/mobile/plugins/branding-assets.cjs');

const mobile = path.resolve(__dirname, '../apps/mobile');
const skiaRoot = path.join(mobile, 'node_modules/@shopify/react-native-skia/lib/commonjs/skia');
const skiaWeb = require.resolve(path.join(skiaRoot, 'web/JsiSkia'));
const initCanvasKit = require(require.resolve('canvaskit-wasm', { paths: [path.dirname(skiaWeb)] }));

async function buildBackgrounds() {
  // Execute the native export's picture definitions against Skia's CPU surface.
  const skia = { ...require(path.join(skiaRoot, 'types')), Skia: require(skiaWeb).JsiSkApi(await initCanvasKit()) };
  const file = path.join(mobile, 'src/components/burrow/doodle-backgrounds.ts');
  const templates = new Module(file);
  templates.require = name => {
    if (name === '@shopify/react-native-skia') return skia;
    if (name === '@/lib/ui-idle') return {};
    throw Error('Unsupported template import: ' + name);
  };
  templates._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, file);

  const directory = path.join(mobile, 'assets/burrow-webp/doodle-backgrounds');
  fs.mkdirSync(directory, { recursive: true });
  for (const { id } of templates.exports.doodleBackgrounds) {
    const surface = skia.Skia.Surface.Make(900, 1950);
    let snapshot;
    try {
      surface.getCanvas().drawPicture(templates.exports.doodleBackgroundPicture(id));
      surface.flush();
      snapshot = surface.makeImageSnapshot();
      const pixels = Buffer.from(snapshot.encodeToBytes());
      for (const [suffix, width] of [['', 900], ['-thumb', 180]]) {
        await sharp(pixels).resize(width).webp({ lossless: true, effort: 6 })
          .toFile(path.join(directory, id + suffix + '.webp'));
      }
    } finally {
      snapshot?.dispose();
      surface.dispose();
    }
  }
}

buildBackgrounds().catch(error => { console.error(error); process.exitCode = 1; });
