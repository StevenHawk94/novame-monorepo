// Build the asset index and photo openings from the supplied SVG masters.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {sharp} = require('../apps/mobile/plugins/branding-assets.cjs');
const assets = path.resolve(__dirname, '../apps/mobile/assets/surprise-studio/frames');
const lib = path.resolve(__dirname, '../apps/mobile/src/lib');

function photoOpening(alpha, width, height) {
  const queue = new Int32Array(alpha.length);
  let largest = [];
  for (let seed = 0; seed < alpha.length; seed++) {
    if (alpha[seed] >= 128) continue;
    let size = 1, exterior = false;
    queue[0] = seed;
    alpha[seed] = 255;
    for (let i = 0; i < size; i++) {
      const p = queue[i], x = p % width, y = Math.floor(p / width);
      if (!x || !y || x === width-1 || y === height-1) exterior = true;
      for (const next of [x > 0 ? p-1 : -1, x < width-1 ? p+1 : -1, y > 0 ? p-width : -1, y < height-1 ? p+width : -1]) {
        if (next < 0 || alpha[next] >= 128) continue;
        alpha[next] = 255;
        queue[size++] = next;
      }
    }
    if (!exterior && size > largest.length) largest = queue.slice(0, size);
  }
  if (largest.length < width*height*.025) throw Error('Missing transparent face opening');
  const rows = new Map();
  for (const p of largest) {
    const x = p % width, y = Math.floor(p / width);
    const span = rows.get(y) ?? [width, -1];
    span[0] = Math.min(span[0], x);
    span[1] = Math.max(span[1], x);
    rows.set(y, span);
  }
  const ys = [...rows.keys()].sort((a,b)=>a-b);
  const xs = [...rows.values()];
  const left = Math.min(...xs.map(r=>r[0])), right = Math.max(...xs.map(r=>r[1]));
  // Extend the photo underneath the antialiased rim. The original SVG draws on top.
  const edge = (y,side) => [(rows.get(y)[side]+(side ? 2 : -1))/4, y/4];
  const minY = ys[0], maxY = ys.at(-1);
  const boundary = [[edge(minY,0)[0],(minY-1)/4], ...ys.map(y=>edge(y,0)),
    [edge(maxY,0)[0],(maxY+2)/4], [edge(maxY,1)[0],(maxY+2)/4],
    ...ys.reverse().map(y=>edge(y,1)), [edge(minY,1)[0],(minY-1)/4]];
  const cx=(left+right+1)/8, cy=(minY+maxY+1)/8;
  const points=boundary.map(([x,y])=>[cx+(x-cx)*1.015,cy+(y-cy)*1.015].map(n=>Math.round(n*100)/100));
  const sampleDiameter=2*(1+Math.max(...points.map(([x,y])=>Math.hypot(x-cx,y-cy))));
  return {sampleDiameter:Math.ceil(sampleDiameter),hole:[(left-1)/4,(minY-1)/4,(right-left+3)/4,(maxY-minY+3)/4], outline:'M'+points.map(p=>p.join(' ')).join('L')+'Z'};
}

// StudioPlayer accepts a base64 WebP. Bake its fixed demo at the same 2x geometry as composeGiftFrame.
async function writeStarterPortrait(frame, frameSvg, outline) {
  const [, , width, height] = frame.box;
  const [x, y, w, h] = frame.hole;
  const d = frame.sampleDiameter;
  const face = await sharp(path.join(assets, '../../burrow-webp/surprise-room/default-face.webp')).png().toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width*2}" height="${height*2}" viewBox="0 0 ${width} ${height}">
    <defs><clipPath id="opening"><path d="${outline}" clip-rule="evenodd"/></clipPath></defs>
    <image x="${x+(w-d)/2}" y="${y+(h-d)/2}" width="${d}" height="${d}" preserveAspectRatio="none" clip-path="url(#opening)" xlink:href="data:image/png;base64,${face.toString('base64')}"/>
    ${frameSvg.replace('<svg ', `<svg width="${width}" height="${height}" `)}
  </svg>`;
  const sample = await sharp(Buffer.from(svg)).webp({quality:90}).toBuffer();
  fs.writeFileSync(path.join(assets, '../starter-iced-coffee.json'), JSON.stringify({webp:sample.toString('base64')})+'\n');
}

async function main() {
  const frames = [], openings = {}, sources = [], art = {};
  const categories = ['HOLIDAY','SNACKS','DRINKS','BOUQUETS'];
  const masters = fs.readdirSync(assets).filter(file => file.endsWith('.svg')).map(file => {
    const match = /^([A-Z]+)-(F-\d+)-(.+)\.svg$/.exec(file);
    if (!match || !categories.includes(match[1])) throw Error('Invalid frame category or filename: '+file);
    const [,category,id,label] = match;
    return {file,category,id,label};
  }).sort((a,b) => a.id.localeCompare(b.id, 'en', {numeric:true}));
  for (const {file,category,id,label} of masters) {
    if (Object.hasOwn(art,id)) throw Error('Duplicate frame ID: '+id);
    const svg = fs.readFileSync(path.join(assets,file));
    const {width,height} = await sharp(svg).metadata();
    const alpha = await sharp(svg).ensureAlpha().extractChannel('alpha').raw().toBuffer();
    const {hole,outline,sampleDiameter} = photoOpening(alpha,width,height);
    frames.push({id,category,name:label.replaceAll('-',' '),box:[0,0,width/4,height/4],hole,sampleDiameter});
    openings[id] = outline;
    let source=file;
    if(/<use |fill="url\(#gingham\)"/.test(svg.toString())){
      const directory=path.join(assets,'compatible');
      fs.mkdirSync(directory,{recursive:true});
      execFileSync('python3',[path.join(__dirname,'normalize-studio-frame-svg.py'),path.join(assets,file),path.join(directory,id+'-'+label+'.svg')]);
      source='compatible/'+id+'-'+label+'.svg';
    }
    art[id]=fs.readFileSync(path.join(assets,source),'utf8');
    sources.push("  '"+id+"':require('../../assets/surprise-studio/frames/"+source+"')");
  }
  const sampleFrame = frames.find(frame => frame.id === 'F-15');
  if (!sampleFrame) throw Error('Missing Iced Coffee starter frame');
  await writeStarterPortrait(sampleFrame, art[sampleFrame.id], openings[sampleFrame.id]);
  fs.writeFileSync(path.join(lib,'studio-frame-art.json'),JSON.stringify(art)+'\n');
  fs.writeFileSync(path.join(lib,'surprise-studio-catalog.ts'),'export const giftFrameCategories = '+JSON.stringify(categories)+' as const;\nexport const giftFrames = [\n'+frames.map(f=>'  '+JSON.stringify(f)).join(',\n')+'\n] as const;\nexport const starterFrames = giftFrames.filter(frame => ["F-08", "F-15", "F-26"].includes(frame.id));\n');
  fs.writeFileSync(path.join(lib,'surprise-frame-sources.ts'),'export const frameSources = {\n'+sources.join(',\n')+'\n} as const;\n');
  fs.writeFileSync(path.join(lib,'studio-frame-openings.json'),JSON.stringify(openings,null,2)+'\n');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
