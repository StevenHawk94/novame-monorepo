#!/usr/bin/env python3
"""Import the user-supplied Plushie skin and costume layers.

Run from the repository root with the layer directory and a staging directory.
The PNG masters share a coordinate system. Source-over is resolved at HD before
resampling, so the coat edge and the skin behind it remain registered.
"""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


MOBILE = Path("apps/mobile")
MANIFEST = Path("catalog/burrow-shop-products.json")
CANVAS = (512, 768)
DEFAULT_TONE_RGB = (246, 190, 144)
DEFAULT_TONE = np.array(DEFAULT_TONE_RGB, dtype=np.float32) / 255
CROP_LIMIT = 50_000
STRUCTURE = np.ones((3, 3), dtype=bool)


def image_bytes(rgba):
    output = BytesIO()
    Image.fromarray(rgba).save(output, "WEBP", lossless=True, method=6)
    return output.getvalue()


def quantize(channel):
    return np.rint(np.clip(channel, 0, 1) * 255).astype(np.uint8)


def rgba(premultiplied, alpha):
    rgb = np.divide(
        premultiplied, alpha[..., None], out=np.zeros_like(premultiplied),
        where=alpha[..., None] > 0,
    )
    return quantize(np.dstack((rgb, alpha)))


def dimensions(alpha, cutoff):
    y, x = np.where(alpha >= cutoff)
    return [int(x.min()), int(y.min()), int(x.max() + 1), int(y.max() + 1)]


def seat(alpha):
    # Same centre strip and alpha threshold as refresh-plushie-art.cjs.
    width = alpha.shape[1]
    y = np.where((alpha[:, int(width * .49):int(width * .51)] >= 128).any(axis=1))[0]
    return int(y.max() + 1)


def photo_bounds(alpha, before):
    labels, _ = ndimage.label(alpha < 16)
    x0, y0, x1, y1 = before
    face = labels[(y0 + y1) // 2, (x0 + x1) // 2]
    assert face and face not in np.unique(np.r_[labels[0], labels[-1], labels[:, 0], labels[:, -1]])
    region = labels == face
    assert region.sum() > 1_000
    return dimensions(region, True), region


def read_layer(folder, name):
    raw = np.array(Image.open(folder / f"{name}.png").convert("RGBA"))
    packed = np.array(Image.open(folder / f"{name}.webp").convert("RGBA"))
    assert raw.shape == packed.shape == (1536, 1024, 4), folder
    visible = raw[..., 3] != 0
    assert np.array_equal(raw[..., 3], packed[..., 3]) and np.array_equal(raw[visible], packed[visible]), folder
    return raw


def junctions(paint, weight, skin_alpha, costume_alpha, alpha):
    # An approved seam can have a subpixel transparency pinhole in both
    # exports. Repair only isolated internal gaps where the two layers meet.
    # Keep the exterior, portrait opening, and real dress/hair gaps.
    labels, _ = ndimage.label(alpha < .5)
    counts = np.bincount(labels.ravel())
    near_opening = ndimage.binary_dilation((labels != 0) & (counts[labels] > 15), iterations=2)
    near_skin = ndimage.binary_dilation(skin_alpha > .2, iterations=2)
    near_costume = ndimage.binary_dilation(costume_alpha > .2, iterations=2)
    repair = near_skin & near_costume & ~near_opening & (alpha < .96)
    if repair.any():
        nearest = ndimage.distance_transform_edt(alpha < .999, return_distances=False, return_indices=True)
        empty = repair & (alpha < .2)
        pi, pj = nearest[:, empty]
        paint[empty], weight[empty], alpha[empty] = paint[pi, pj], weight[pi, pj], alpha[pi, pj]
        paint[repair] /= alpha[repair, None]
        weight[repair] /= alpha[repair]
        alpha[repair] = 1
    return int(repair.sum())


def author_product(folder, original, before_face):
    skin = read_layer(folder, "01_skin_tint")
    costume = read_layer(folder, "02_costume")
    skin_alpha = skin[..., 3].astype(np.float32) / 255
    costume_alpha = costume[..., 3].astype(np.float32) / 255
    assert np.array_equal(skin[..., 0][skin_alpha > 0], skin[..., 1][skin_alpha > 0]), folder
    assert np.array_equal(skin[..., 0][skin_alpha > 0], skin[..., 2][skin_alpha > 0]), folder

    # Drop isolated 1–4 pixel skin flecks only where cloth is already opaque.
    # Exported skin has its own coverage, so this never selects by art color.
    visible = (skin_alpha * (1 - costume_alpha)) > 1 / 255
    labels, _ = ndimage.label(visible, STRUCTURE)
    sizes = np.bincount(labels.ravel())
    flecks = (labels != 0) & (sizes[labels] <= 4) & (costume_alpha >= .96)
    skin_alpha[flecks] = 0

    skin_coverage = skin_alpha * (1 - costume_alpha)
    weight = skin_coverage * (skin[..., 0].astype(np.float32) / 255)
    paint = (costume[..., :3].astype(np.float32) / 255) * costume_alpha[..., None]
    alpha = costume_alpha + skin_coverage
    repaired = junctions(paint, weight, skin_alpha, costume_alpha, alpha)

    hd_alpha = quantize(alpha)
    old_alpha = np.asarray(Image.open(original).convert("RGBA"))[..., 3]
    old_top = dimensions(old_alpha, 128)[1]
    hd_top = dimensions(hd_alpha, 128)[1]
    hd_seat = seat(hd_alpha)
    # Preserve the style's old visible height above the cabinet seat. Both
    # layers take the same uniform transform about the shared centre axis.
    scale = 2 * (672 - old_top) / (hd_seat - hd_top)
    left = 512 - 512 * scale
    top = 1344 - hd_seat * scale
    transform = (1 / scale, 0, -left / scale, 0, 1 / scale, -top / scale)

    def fit(values):
        return np.asarray(
            Image.fromarray(values).transform(
                (1024, 1536), Image.Transform.AFFINE, transform, Image.Resampling.BILINEAR,
            ).resize(CANVAS, Image.Resampling.BOX)
        )

    paint = np.stack([fit(paint[..., c]) for c in range(3)], axis=-1)
    alpha = fit(alpha)
    weight = fit(weight)
    art = rgba(paint + weight[..., None] * DEFAULT_TONE, alpha)
    bounds = dimensions(art[..., 3], 12)
    assert 0 < bounds[0] and bounds[2] < 512 and 0 < bounds[1] and bounds[3] < 768, (folder, bounds)
    assert abs(seat(art[..., 3]) - 672) <= 4, folder
    assert abs(dimensions(art[..., 3], 128)[1] - old_top) <= 2, folder
    face, opening = photo_bounds(art[..., 3], before_face)
    # A zero-alpha padding pixel in either file stays transparent at every tone.
    # Store the *premultiplied* visible grey skin weight in alpha of a white
    # patch, allowing the shader to recover it without colour-space drift.
    patch_channel = quantize(weight)
    patch_channel[art[..., 3] == 0] = 0
    assert not np.any(patch_channel[ndimage.binary_erosion(opening, iterations=2)]), folder
    exposed = patch_channel.any()
    if exposed:
        x0, y0, x1, y1 = dimensions(patch_channel, 1)
        patch = np.full((y1-y0, x1-x0, 4), 255, dtype=np.uint8)
        patch[..., 3] = patch_channel[y0:y1, x0:x1]
    else:
        x0, y0 = 0, 0
        patch = np.zeros((1, 1, 4), dtype=np.uint8)
    art_bytes, patch_bytes = image_bytes(art), image_bytes(patch)
    assert len(patch_bytes) < CROP_LIMIT, (folder, len(patch_bytes))

    stats = {"repairedPixels": repaired, "removedSkinFlecks": int(flecks.sum()),
             "sourceSeat": hd_seat, "finishedSeat": seat(art[..., 3]),
             "beforeFace": before_face, "afterFace": face, "artBytes": len(art_bytes),
             "patchBytes": len(patch_bytes)}
    return art_bytes, patch_bytes, [x0, y0], bool(exposed), bounds, face, stats, (art, paint, alpha, weight, patch_channel)


def hex_color(value):
    return np.array([int(value[k:k+2], 16) for k in (1, 3, 5)], dtype=np.float32) / 255


def verify_tones(channels, palette, out):
    art, paint, alpha, weight, patch = channels
    premult = (art[..., :3].astype(np.float32) / 255) * (art[..., 3:4].astype(np.float32) / 255)
    quantized_alpha = art[..., 3].astype(np.float32) / 255
    unchanged = patch == 0
    errors = []
    for i, hex_value in enumerate(palette):
        tone = hex_color(hex_value)
        expected = rgba(paint + weight[..., None] * tone, alpha)
        recolored = rgba(premult + (patch[..., None].astype(np.float32) / 255) * (tone - DEFAULT_TONE), quantized_alpha)
        # The packed implementation and direct layer composite should agree
        # within rounding, including on white trim and translucent contours.
        assert np.array_equal(recolored[..., 3], art[..., 3])
        assert np.array_equal(recolored[..., :3][unchanged & (art[..., 3] > 0)], art[..., :3][unchanged & (art[..., 3] > 0)])
        rgb_visible = art[..., 3:4].astype(np.float32) / 255
        error = float(np.max(np.abs(recolored[..., :3].astype(np.float32) - expected[..., :3]) * rgb_visible))
        assert error <= 3, (out, i, error)
        errors.append(round(error, 2))
        if out is not None:
            out.mkdir(parents=True, exist_ok=True)
            Image.fromarray(recolored).save(out / f"{i}.png")
    return max(errors)


def stage(layer_dir, output, previews):
    source_rows = json.loads((layer_dir / "manifest.json").read_text())
    source_names = {row["directory"] for row in source_rows}
    portraits = json.loads(Path("catalog/approvals/plushie-portrait-2026-11-08.json").read_text())
    original_by_id = {row["id"]: row for row in portraits["rows"]}
    catalog = json.loads(MANIFEST.read_text())
    tones = json.loads((MOBILE / "src/lib/plushie-skin-tones.json").read_text())
    masks, report, used = {}, [], set()
    for product in catalog["products"]:
        if (product["category"], product["status"]) != ("couple_dolls", "active"):
            continue
        portrait = original_by_id[product["id"]]
        legacy = Path(portrait["file"])
        original = Path("apps/admin/public/shop-art") / (portrait["sha256"][:24] + ".webp")
        assert sha256(original.read_bytes()).hexdigest() == portrait["sha256"], original
        source_name = legacy.stem.replace(" ", "_")
        assert source_name in source_names and source_name not in used, product["id"]
        used.add(source_name)
        art, patch, origin, exposed, bounds, face, stats, channels = author_product(
            layer_dir / source_name, original, portrait["afterArt"]["photoBounds"]
        )
        assert exposed == (source_name != "03_Retro_Racer")
        art_path, mask_path = legacy.parent / "hd" / legacy.name, Path("plushie-skin-masks") / legacy.name
        for path, data in ((art_path, art), (mask_path, patch)):
            destination = output / "assets" / path
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(data)
        masks[product["id"]] = (str(mask_path), origin, sha256(art + patch).hexdigest()[:14], exposed)
        product["art"].update(file=str(art_path), bounds=bounds, photoBounds=face)
        stats["contentSha256"] = sha256(art + patch).hexdigest()
        stats["maxPremulError"] = verify_tones(channels, tones, output / "previews" / source_name if previews else None)
        report.append({"name": product["title"], "source": source_name, **stats})
    assert used == source_names and len(used) == 45
    (output / MANIFEST.name).write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
    rows = ["// Generated by tools/import-plushie-hd-layers.py",
            f"export const PLUSHIE_DEFAULT_LAYER_TONE = {list(DEFAULT_TONE_RGB)} as const;",
            "export type PlushieSkinMask = { source:number; origin:readonly [number,number]; revision:string; exposed:boolean };",
            "export const PLUSHIE_SKIN_MASKS: Record<string, PlushieSkinMask> = {"]
    for key, (mask_path, origin, revision, exposed) in masks.items():
        rows.append(f'  {json.dumps(key)}: {{source:require({json.dumps("../../../assets/" + mask_path)}), '
                    f'origin:{origin}, revision:"{revision}", exposed:{str(exposed).lower()}}},')
    (output / "plushie-skin-masks.ts").write_text("\n".join(rows + ["}", ""]))
    (output / "audit.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"{len(report)} styles · {len(tones)} tones · {sum(row['patchBytes'] for row in report):,} mask bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("layers", type=Path)
    parser.add_argument("staging", type=Path)
    parser.add_argument("--previews", action="store_true")
    args = parser.parse_args()
    stage(args.layers, args.staging, args.previews)
