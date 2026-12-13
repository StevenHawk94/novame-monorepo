"""Build one cropped tint mask for each active Plushie (Pillow, NumPy, SciPy).
The reviewed points and color regions in plushie-skin-regions.json are in
canonical source pixels. Source art and the separate portrait stencil stay intact.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / 'apps/mobile'
MASKS = MOBILE / 'assets/plushie-skin-masks'
REGIONS = json.loads(Path(__file__).with_name('plushie-skin-regions.json').read_text())
STRUCTURE = np.ones((3, 3))
NEIGHBORS = sorted((dx * dx + dy * dy, dx, dy)
                   for dx in range(-5, 6) for dy in range(-5, 6)
                   if 0 < dx * dx + dy * dy <= 25)


def skin_core(pixels, recipe):
    r, g, b, alpha = pixels.transpose(2, 0, 1)
    peach = ((alpha >= 100) & (r >= 210) & (g >= 144) & (b >= 100)
             & (r - g >= 17) & (r - g <= 91) & (g - b >= 10) & (g - b <= 62))
    labels, _ = ndimage.label(peach, STRUCTURE)
    selected = [labels[y, x] for x, y in recipe['seeds']]
    assert all(selected), 'Skin seed moved outside its source color component'
    core = np.isin(labels, selected)
    for x, y, left, top, right, bottom, radius in recipe.get('zones', []):
        zone = pixels[top:bottom, left:right]
        difference = zone[..., :3].astype(np.int32) - pixels[y, x, :3]
        near_sample = (np.sum(difference ** 2, axis=-1) <= radius ** 2) & (zone[..., 3] > 0)
        local, _ = ndimage.label(near_sample, STRUCTURE)
        selected = local[y - top, x - left]
        assert selected, 'Skin zone seed must be inside the costume'
        core[top:bottom, left:right] |= local == selected
    if recipe.get('fillShaded'):
        # Shirtless Heart Boxers has darker drawn chest shading inside the
        # skin component. Restrict filled gaps to warm, non-transparent ink.
        core |= ndimage.binary_fill_holes(core) & (r >= 160) & (r - g >= 24) & (g - b >= 14) & (alpha > 0)
    return core


def build_mask(pixels, core, cleanup_neck=False):
    height, width = core.shape
    if not core.any():
        return np.zeros((1, 1, 4), np.uint8), [0, 0], 200
    rgb = pixels[..., :3].astype(np.float32)
    reference = np.median(rgb[core], axis=0)
    shade = round(float(reference @ [.21, .72, .07]), 2)
    distance, nearest = ndimage.distance_transform_edt(~core, return_indices=True)
    y, x = np.nonzero((distance > 0) & (distance <= 3.3) & (pixels[..., 3] > 0))
    dy, dx = nearest[:, y, x] - [y, x]
    skin = rgb[y + dy, x + dx]
    target = rgb[y, x]
    best = np.full(len(x), np.inf)
    weight = np.zeros(len(x))
    backing = np.zeros((len(x), 3))
    for length, ox, oy in NEIGHBORS:
        bx, by = (x + ox).clip(0, width - 1), (y + oy).clip(0, height - 1)
        other = rgb[by, bx]
        segment = skin - other
        contrast = np.sum(segment ** 2, axis=-1)
        t = (np.sum((target - other) * segment, axis=-1) / np.maximum(contrast, 1)).clip(0, 1)
        error = np.sum((target - (other + t[:, None] * segment)) ** 2, axis=-1) + 24 * length
        valid = ((dx * ox + dy * oy <= 0) & (pixels[by, bx, 3] >= 225)
                 & (distance[by, bx] >= 2) & (contrast > 3200) & (error < best))
        best[valid], weight[valid], backing[valid] = error[valid], t[valid], other[valid]

    pale = ((target[:, 0] >= reference[0] - 34) & (target[:, 1] >= reference[1] - 31)
            & (target[:, 2] >= reference[2] - 29) & (target[:, 0] - target[:, 1] >= 23))
    rings = ((best > 2300) & (pale | (np.sum((target - skin) ** 2, axis=-1) <= 1450)))
    if cleanup_neck:
        # Gym Bro's old WebP contains pale, cool codec halos at the lower
        # inside edge of the blue collar. Only this collar can use blue as a
        # definitive backing. Keep the two separate white jersey stripes.
        collar = ((x >= 222) & (x <= 291) & (y >= 498) & (y <= 520)
                  & (target[:, 0] >= 115) & (target[:, 1] >= 115)
                  & (target[:, 0] > target[:, 1] + 7) & (distance[y, x] <= 2.5))
        backing[collar] = [35, 67, 143]
        weight[collar] = np.maximum(weight[collar], .32)
        best[collar] = 0

    mask = np.zeros((height, width, 4), np.uint8)
    mask[core, 3] = 255
    mixed = (best <= 2300) & (weight >= .075) & ~rings
    mask[y[mixed], x[mixed], :3] = backing[mixed].round().astype(np.uint8)
    mask[y[mixed], x[mixed], 3] = (weight[mixed] * 255).round().astype(np.uint8)
    mask[y[rings], x[rings], 3] = 255
    row, column = np.nonzero(mask[..., 3])
    return mask[row.min():row.max()+1, column.min():column.max()+1], [int(column.min()), int(row.min())], shade


def preview(pixels, mask, origin, shade):
    left, top = origin
    size = mask.shape[:2]
    cropped = pixels[top:top+size[0], left:left+size[1]]
    result = pixels.copy()
    rgb = cropped[..., :3].astype(np.float32)
    coverage = mask[..., 3] / 255
    core = np.clip((coverage - .88) / .12, 0, 1)
    core = core ** 2 * (3 - 2 * core)
    brightness = (rgb @ [.21, .72, .07] - shade) * core
    tint = np.array([91, 49, 23])[None, None, :] * (1 + brightness[..., None] * .004)
    t = (coverage + core * (1 - coverage))[..., None]
    color = np.where(coverage[..., None] > 0, tint * t + mask[..., :3] * (1 - t), rgb)
    result[top:top+size[0], left:left+size[1], :3] = np.clip(color, 0, 255).round()
    return Image.fromarray(result.astype(np.uint8))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--review-dir', type=Path)
    args = parser.parse_args()
    products = json.loads((ROOT / 'catalog/burrow-shop-products.json').read_text())['products']
    dolls = [p for p in products if p['category'] == 'couple_dolls' and (p['status'] == 'active' or p['id'] == 'placeholder_couple_dolls_01')]
    if any(Path(p['art']['file']).parent.name == 'hd' for p in dolls):
        parser.error('HD Plushies use tools/import-plushie-hd-layers.py')
    assert {p['id'] for p in dolls} == REGIONS.keys(), 'Review skin regions for catalog changes'
    MASKS.mkdir(parents=True, exist_ok=True)
    if args.review_dir:
        args.review_dir.mkdir(parents=True, exist_ok=True)
    manifest = []
    for index, p in enumerate(dolls):
        item_id, art = p['id'], p['art']
        source = MOBILE / 'assets' / art['file']
        pixels = np.asarray(Image.open(source).convert('RGBA'), dtype=np.int16)
        assert pixels.shape == (768, 512, 4), item_id
        mask, origin, shade = build_mask(pixels, skin_core(pixels, REGIONS[item_id]), p['title'] == 'Gym Bro')
        file = MASKS / source.name
        Image.fromarray(mask).save(file, lossless=True, method=6, exact=True)
        assert file.stat().st_size < 50_000, file
        revision = hashlib.sha256(source.read_bytes() + file.read_bytes()).hexdigest()[:14]
        manifest.append(
            f'  {json.dumps(item_id)}: {{source:require({json.dumps("../../../assets/plushie-skin-masks/" + file.name)}),'
            f' origin:{json.dumps(origin)}, shade:{shade}, revision:"{revision}", exposed:{str(bool(mask[...,3].any())).lower()}}},')
        if args.review_dir:
            panel = Image.new('RGBA', (365, 265), '#f7efdf')
            x0, y0, x1, y1 = art['bounds']
            for i, image in enumerate([Image.fromarray(pixels.astype(np.uint8)), preview(pixels, mask, origin, shade)]):
                visible = image.crop((x0-4, y0-4, x1+4, y1+4))
                visible.thumbnail((175, 235))
                panel.alpha_composite(visible, (i*180+(180-visible.width)//2, 21))
            ImageDraw.Draw(panel).text((8, 4), f"{index:02} {p['title']}", fill='#42291e')
            panel.convert('RGB').save(args.review_dir/f'{index:02}.png')
    generated = MOBILE / 'src/lib/generated/plushie-skin-masks.ts'
    generated.write_text('// Generated by tools/build-plushie-skin-masks.py\n'
        'export type PlushieSkinMask = { source:number; origin:readonly [number,number]; shade:number; revision:string; exposed:boolean };\n'
        'export const PLUSHIE_SKIN_MASKS: Record<string, PlushieSkinMask> = {\n'+'\n'.join(manifest)+'\n};\n')


if __name__ == '__main__':
    main()
