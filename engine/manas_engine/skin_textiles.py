"""Procedural skin & UV-painted facial hair shader, Indian textile PBR baker, and Godot ORM atlas packer."""

from __future__ import annotations

import base64
import io
import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .schema import CharacterSpec, GarmentDecal, GarmentTextile

CLIPART_CATALOG: List[Dict[str, str]] = [
    {"id": "mandala", "label": "Mandala Medallion"},
    {"id": "lotus", "label": "Lotus (Padma)"},
    {"id": "paisley", "label": "Paisley (Kairi)"},
    {"id": "peacock", "label": "Peacock Feather"},
    {"id": "sunburst", "label": "Surya Sunburst"},
    {"id": "diamond_motif", "label": "Ikat Diamond"},
    {"id": "floral_crest", "label": "Floral Rosette"},
    {"id": "temple_border", "label": "Temple Trim Band"},
    {"id": "pocket_emblem", "label": "Pocket Shield"},
    {"id": "abstract_waves", "label": "Graphic Waves"},
    {"id": "star_compass", "label": "8-Point Star"},
    {"id": "lightning_bolt", "label": "Streetwear Bolt"},
]


def _decode_b64_image(b64_str: Optional[str]) -> Optional[Image.Image]:
    if not b64_str:
        return None
    try:
        raw = b64_str.split(",", 1)[1] if "," in b64_str else b64_str
        data = base64.b64decode(raw)
        return Image.open(io.BytesIO(data)).convert("RGBA")
    except Exception:
        return None


def render_clipart_stamp(
    clipart_id: str, tint_rgb: Tuple[int, int, int], stamp_size: int = 256
) -> Image.Image:
    """Render crisp vector-style RGBA clip art stamp for garments & decals."""
    s = stamp_size
    cx, cy = s * 0.5, s * 0.5
    r = s * 0.40
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    col = (*tint_rgb, 255)
    soft = (*tint_rgb, 175)
    dark = (max(0, tint_rgb[0] - 55), max(0, tint_rgb[1] - 55), max(0, tint_rgb[2] - 55), 235)
    light = (min(255, tint_rgb[0] + 65), min(255, tint_rgb[1] + 65), min(255, tint_rgb[2] + 65), 255)
    w = max(2, s // 48)

    if clipart_id == "mandala":
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=w * 2)
        d.ellipse([cx - r * 0.72, cy - r * 0.72, cx + r * 0.72, cy + r * 0.72], outline=col, width=w)
        for k in range(12):
            a = k * (2 * math.pi / 12)
            a1, a2 = a - 0.16, a + 0.16
            pts = [
                (cx + math.cos(a) * r * 0.25, cy + math.sin(a) * r * 0.25),
                (cx + math.cos(a1) * r * 0.65, cy + math.sin(a1) * r * 0.65),
                (cx + math.cos(a) * r * 0.96, cy + math.sin(a) * r * 0.96),
                (cx + math.cos(a2) * r * 0.65, cy + math.sin(a2) * r * 0.65),
            ]
            d.polygon(pts, fill=soft, outline=col)
            dx, dy = cx + math.cos(a + math.pi / 12) * r * 0.82, cy + math.sin(a + math.pi / 12) * r * 0.82
            d.ellipse([dx - w * 1.5, dy - w * 1.5, dx + w * 1.5, dy + w * 1.5], fill=light)
        d.ellipse([cx - r * 0.24, cy - r * 0.24, cx + r * 0.24, cy + r * 0.24], fill=col, outline=light, width=w)

    elif clipart_id == "lotus":
        # Symmetrical blooming lotus petals
        for ang_deg, scale_len, spread in [(-52, 0.78, 0.24), (52, 0.78, 0.24), (-26, 0.92, 0.22), (26, 0.92, 0.22), (0, 1.0, 0.25)]:
            rad = math.radians(ang_deg - 90)
            base_y = cy + r * 0.45
            tip_x = cx + math.cos(rad) * r * 1.15 * scale_len
            tip_y = base_y + math.sin(rad) * r * 1.15 * scale_len
            perp = rad + math.pi * 0.5
            mid_x = 0.5 * (cx + tip_x)
            mid_y = 0.5 * (base_y + tip_y)
            pts = [
                (cx, base_y),
                (mid_x + math.cos(perp) * r * spread, mid_y + math.sin(perp) * r * spread),
                (tip_x, tip_y),
                (mid_x - math.cos(perp) * r * spread, mid_y - math.sin(perp) * r * spread),
            ]
            d.polygon(pts, fill=col if ang_deg == 0 else soft, outline=light)
        d.arc([cx - r * 0.75, cy + r * 0.35, cx + r * 0.75, cy + r * 0.75], 0, 180, fill=col, width=w * 2)

    elif clipart_id == "paisley":
        # Teardrop Kairi paisley body + inner curl & dots
        pts = []
        for i in range(48):
            t = i / 48.0 * 2 * math.pi
            px = cx + r * (0.58 * math.sin(t) + 0.24 * math.sin(2 * t) * (1 - math.cos(t)))
            py = cy + r * (0.78 * math.cos(t) - 0.12 * math.sin(t))
            pts.append((px, py))
        d.polygon(pts, fill=soft, outline=col)
        d.line(pts + [pts[0]], fill=col, width=w * 2)
        d.ellipse([cx - r * 0.28, cy + r * 0.08, cx + r * 0.28, cy + r * 0.64], fill=dark, outline=light, width=w)
        d.ellipse([cx - r * 0.12, cy + r * 0.24, cx + r * 0.12, cy + r * 0.48], fill=light)

    elif clipart_id == "peacock":
        # Stylized peacock feather plume
        d.ellipse([cx - r * 0.52, cy - r * 0.82, cx + r * 0.52, cy + r * 0.42], fill=soft, outline=col, width=w * 2)
        d.ellipse([cx - r * 0.34, cy - r * 0.55, cx + r * 0.34, cy + r * 0.18], fill=light, outline=col, width=w)
        d.ellipse([cx - r * 0.18, cy - r * 0.34, cx + r * 0.18, cy + r * 0.04], fill=dark)
        d.line([(cx, cy + r * 0.15), (cx, cy + r * 0.96)], fill=col, width=w * 2)
        for k in range(-5, 6):
            if k == 0:
                continue
            y0 = cy + r * (0.20 + abs(k) * 0.12)
            d.line([(cx, y0), (cx + math.copysign(r * 0.38, k), y0 - r * 0.18)], fill=col, width=w)

    elif clipart_id == "sunburst":
        for k in range(16):
            a = k * (2 * math.pi / 16)
            r_out = r * (1.0 if k % 2 == 0 else 0.74)
            pts = [
                (cx + math.cos(a - 0.11) * r * 0.36, cy + math.sin(a - 0.11) * r * 0.36),
                (cx + math.cos(a) * r_out, cy + math.sin(a) * r_out),
                (cx + math.cos(a + 0.11) * r * 0.36, cy + math.sin(a + 0.11) * r * 0.36),
            ]
            d.polygon(pts, fill=col)
        d.ellipse([cx - r * 0.40, cy - r * 0.40, cx + r * 0.40, cy + r * 0.40], fill=light, outline=dark, width=w * 2)

    elif clipart_id == "diamond_motif":
        for sc, fcol in [(1.0, col), (0.72, dark), (0.48, light), (0.24, col)]:
            pts = [(cx, cy - r * sc), (cx + r * sc * 0.85, cy), (cx, cy + r * sc), (cx - r * sc * 0.85, cy)]
            d.polygon(pts, fill=fcol)

    elif clipart_id == "floral_crest":
        for k in range(8):
            a = k * (2 * math.pi / 8)
            px = cx + math.cos(a) * r * 0.52
            py = cy + math.sin(a) * r * 0.52
            pr = r * 0.32
            d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=soft, outline=col, width=w)
        d.ellipse([cx - r * 0.28, cy - r * 0.28, cx + r * 0.28, cy + r * 0.28], fill=light, outline=dark, width=w)

    elif clipart_id == "temple_border":
        # Horizontal repeating temple spire trim band
        y_base = cy + r * 0.30
        d.rectangle([0, y_base, s, y_base + r * 0.26], fill=col)
        d.rectangle([0, y_base - r * 0.08, s, y_base - r * 0.02], fill=light)
        n_spires = 6
        step = s / n_spires
        for i in range(n_spires):
            x0 = i * step
            d.polygon([(x0, y_base), (x0 + step * 0.5, cy - r * 0.42), (x0 + step, y_base)], fill=col, outline=light)
            d.ellipse([x0 + step * 0.42, cy - r * 0.52, x0 + step * 0.58, cy - r * 0.36], fill=light)

    elif clipart_id == "pocket_emblem":
        pts = [
            (cx - r * 0.65, cy - r * 0.72),
            (cx + r * 0.65, cy - r * 0.72),
            (cx + r * 0.65, cy + r * 0.10),
            (cx, cy + r * 0.88),
            (cx - r * 0.65, cy + r * 0.10),
        ]
        d.polygon(pts, fill=soft, outline=col)
        d.line(pts + [pts[0]], fill=light, width=w * 2)
        d.line([(cx - r * 0.52, cy - r * 0.20), (cx + r * 0.52, cy - r * 0.20)], fill=light, width=w * 2)
        d.ellipse([cx - r * 0.20, cy - r * 0.05, cx + r * 0.20, cy + r * 0.35], fill=col)

    elif clipart_id == "abstract_waves":
        for row in (-1, 0, 1):
            pts = []
            for i in range(36):
                u = i / 35.0
                px = s * 0.10 + u * s * 0.80
                py = cy + row * r * 0.42 + math.sin(u * math.pi * 4.0) * r * 0.18
                pts.append((px, py))
            d.line(pts, fill=col if row == 0 else light, width=w * 3, joint="curve")

    elif clipart_id == "star_compass":
        pts = []
        for k in range(16):
            a = k * (math.pi / 8) - math.pi / 2
            rad = r * (1.0 if k % 2 == 0 else 0.36)
            pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
        d.polygon(pts, fill=col, outline=light)
        d.ellipse([cx - r * 0.16, cy - r * 0.16, cx + r * 0.16, cy + r * 0.16], fill=dark)

    else:  # lightning_bolt
        pts = [
            (cx + r * 0.12, cy - r * 0.90),
            (cx - r * 0.48, cy + r * 0.06),
            (cx - r * 0.04, cy + r * 0.06),
            (cx - r * 0.20, cy + r * 0.92),
            (cx + r * 0.50, cy - r * 0.10),
            (cx + r * 0.04, cy - r * 0.10),
        ]
        d.polygon(pts, fill=col, outline=light)

    return img


def _apply_custom_texture_and_decals(
    albedo_img: Image.Image,
    textile: GarmentTextile,
    size: int,
) -> Image.Image:
    """Composite user-uploaded custom fabric texture + built-in/custom clip art decals onto garment albedo."""
    out = albedo_img.convert("RGBA")

    # 1. Optional custom uploaded fabric texture (with scale, offset, rotation, mirror & blend!)
    custom_tex = _decode_b64_image(textile.custom_texture_b64)
    if custom_tex is not None and textile.custom_texture_blend > 0.01:
        if textile.uv_mirror_x:
            custom_tex = custom_tex.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if abs(textile.uv_rotation_deg) > 0.2:
            custom_tex = custom_tex.rotate(-float(textile.uv_rotation_deg), resample=Image.Resampling.BICUBIC, expand=False)
        tile_scale = float(np.clip(textile.custom_texture_scale, 0.25, 6.0))
        tile_px = max(16, int(round(size / tile_scale)))
        resized = custom_tex.resize((tile_px, tile_px), Image.Resampling.BILINEAR)
        tiled = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        ox = int(round(float(textile.uv_offset_x) * size)) % tile_px
        oy = int(round(float(textile.uv_offset_y) * size)) % tile_px
        for ty in range(-tile_px + oy, size + tile_px, tile_px):
            for tx in range(-tile_px + ox, size + tile_px, tile_px):
                tiled.paste(resized, (tx, ty))
        blend = float(np.clip(textile.custom_texture_blend, 0.0, 1.0))
        base_arr = np.asarray(out, dtype=np.float32)
        tex_arr = np.asarray(tiled, dtype=np.float32)
        alpha = (tex_arr[:, :, 3:4] / 255.0) * blend
        blended_rgb = base_arr[:, :, :3] * (1.0 - alpha) + tex_arr[:, :, :3] * alpha
        out = Image.fromarray(np.clip(blended_rgb, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    # 1.5 Optional 2D UV Canvas Hand-Painted Layer (Wardrobe Studio brush painting!)
    if textile.uv_paint_b64:
        paint_im = _decode_b64_image(textile.uv_paint_b64)
        if paint_im is not None:
            paint_im = paint_im.resize((size, size), Image.Resampling.BILINEAR)
            out = Image.alpha_composite(out, paint_im)

    # 2. Layer clip art stamps / uploaded PNG stickers
    for decal in textile.decals:
        if decal.clipart == "custom" and decal.custom_image_b64:
            stamp = _decode_b64_image(decal.custom_image_b64)
            if stamp is None:
                continue
        else:
            stamp = render_clipart_stamp(decal.clipart, hex_to_rgb(decal.tint_color), stamp_size=256)

        target_px = max(12, int(round(size * float(np.clip(decal.scale, 0.05, 1.0)))))
        stamp = stamp.resize((target_px, target_px), Image.Resampling.LANCZOS)
        if abs(decal.rotation_deg) > 0.5:
            stamp = stamp.rotate(-float(decal.rotation_deg), resample=Image.Resampling.BICUBIC, expand=True)

        op = float(np.clip(decal.opacity, 0.05, 1.0))
        if op < 0.99:
            s_arr = np.asarray(stamp, dtype=np.float32)
            s_arr[:, :, 3] *= op
            stamp = Image.fromarray(np.clip(s_arr, 0, 255).astype(np.uint8), mode="RGBA")

        sw, sh = stamp.size
        if decal.tile:
            step = max(sw + 8, int(size / max(2, round(1.0 / max(decal.scale, 0.12)))))
            for ty in range(0, size + step, step):
                for tx in range(0, size + step, step):
                    out.alpha_composite(stamp, (tx - sw // 2, ty - sh // 2))
        else:
            cx = int(round(float(decal.x) * size)) - sw // 2
            cy = int(round(float(decal.y) * size)) - sh // 2
            # Safe paste allowing partial clipping at canvas borders
            layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            layer.paste(stamp, (cx, cy), stamp)
            out = Image.alpha_composite(out, layer)

    return out.convert("RGB")


@dataclass
class PBRMaterialTextures:
    name: str
    albedo: Image.Image  # RGB or RGBA (when alpha_mode != "OPAQUE")
    orm: Image.Image  # RGB: R=AO, G=Roughness, B=Metallic (Godot 4 & glTF 2.0 native!)
    normal: Optional[Image.Image] = None  # Tangent-space RGB normal map
    base_color_factor: Tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0)
    roughness_factor: float = 1.0
    metallic_factor: float = 1.0
    double_sided: bool = False
    alpha_mode: str = "OPAQUE"  # "OPAQUE" | "MASK" | "BLEND"
    alpha_cutoff: float = 0.42


def hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    h = hex_color.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (180, 140, 110)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def compute_skin_rgb(melanin: float, undertone: float) -> np.ndarray:
    """Physically inspired continuous human skin tone ramp (Fitzpatrick II -> VI)."""
    m = float(np.clip(melanin, 0.0, 1.0))
    u = float(np.clip(undertone, -1.0, 1.0))

    stops = np.array([0.0, 0.25, 0.52, 0.78, 1.0], dtype=np.float32)
    colors = np.array(
        [
            [238, 200, 172],
            [214, 166, 128],
            [176, 123, 86],
            [128, 82, 54],
            [80, 48, 32],
        ],
        dtype=np.float32,
    )
    rgb = np.array([np.interp(m, stops, colors[:, c]) for c in range(3)], dtype=np.float32)
    if u >= 0:
        rgb += np.array([10.0 * u, 6.0 * u, -8.0 * u], dtype=np.float32)
    else:
        rgb += np.array([4.0 * u, -2.0 * u, -6.0 * u], dtype=np.float32)
    return np.clip(rgb, 25, 248)


def _paint_shaded_facial_hair(
    img: Image.Image,
    spec: CharacterSpec,
    size: int,
    rng: np.random.Generator,
) -> Image.Image:
    """
    Paint natural, crisp, feathered facial hair shading directly onto the skin texture
    using verified MakeHuman face UV coordinates (zero blocky floating beard meshes!).

    Verified MakeHuman hm08 UV landmarks (U = forehead 0.78 -> under-chin 0.96, V center = 0.5168):
      mustache_center : (u=0.877, v=0.517)
      mustache_corners: (u=0.890, v=0.496 & 0.538)
      lips_center     : (u=0.898, v=0.517)  [kept clean/masked out!]
      chin_front      : (u=0.924, v=0.517)
      under_chin      : (u=0.957, v=0.517)
      jaw_left/right  : (u=0.914, v=0.458 & 0.575)
      sideburns       : (u=0.858, v=0.433 & 0.601)
    """
    fh = spec.hair.facial_hair
    if fh == "none":
        return img

    density = float(np.clip(spec.hair.facial_hair_density, 0.0, 1.0))
    if density < 0.02:
        return img

    hair_rgb = np.array(hex_to_rgb(spec.hair.color), dtype=np.float32)
    gray = float(np.clip(spec.hair.graying, 0.0, 1.0))
    beard_col = hair_rgb * (1.0 - 0.65 * gray) + np.array([180.0, 180.0, 184.0]) * (0.65 * gray)

    # Create high-precision alpha mask in UV space
    mask_img = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask_img)

    def px(u: float, v: float) -> Tuple[int, int]:
        return int(u * size), int(v * size)

    vc = 0.5168

    # Helper to draw symmetric polygon in (u, v) space
    def poly(uv_pts, fill_val: int):
        md.polygon([px(u, v) for u, v in uv_pts], fill=fill_val)

    # 1. Mustache band (upper lip)
    if fh in ("stubble", "mustache_neat", "mustache_thick", "goatee", "short_beard", "full_beard", "sikh_beard"):
        m_val = {
            "stubble": 115,
            "mustache_neat": 225,
            "mustache_thick": 250,
            "goatee": 215,
            "short_beard": 205,
            "full_beard": 235,
            "sikh_beard": 248,
        }[fh]
        m_thick = 0.010 if fh in ("mustache_thick", "full_beard", "sikh_beard") else 0.0075
        m_span = 0.028 if fh in ("mustache_thick", "full_beard", "sikh_beard") else 0.022
        m_pts = [
            (0.878 - m_thick * 0.5, vc),
            (0.880 - m_thick * 0.3, vc - m_span * 0.55),
            (0.892, vc - m_span),
            (0.897, vc - m_span * 0.92),
            (0.888, vc - m_span * 0.45),
            (0.887, vc),
            (0.888, vc + m_span * 0.45),
            (0.897, vc + m_span * 0.92),
            (0.892, vc + m_span),
            (0.880 - m_thick * 0.3, vc + m_span * 0.55),
        ]
        poly(m_pts, m_val)

    # 2. Chin / Goatee
    if fh in ("stubble", "goatee", "short_beard", "full_beard", "sikh_beard"):
        c_val = {
            "stubble": 120,
            "goatee": 220,
            "short_beard": 210,
            "full_beard": 242,
            "sikh_beard": 252,
        }[fh]
        c_span = 0.026 if fh == "goatee" else 0.036
        u_end = 0.952 if fh == "goatee" else 0.968
        poly(
            [
                (0.909, vc - c_span * 0.72),
                (0.909, vc + c_span * 0.72),
                (0.935, vc + c_span),
                (u_end, vc + c_span * 0.75),
                (u_end + 0.006, vc),
                (u_end, vc - c_span * 0.75),
                (0.935, vc - c_span),
            ],
            c_val,
        )
        # Connect corners of mustache to chin for goatee/full beards
        if fh in ("goatee", "short_beard", "full_beard", "sikh_beard"):
            for sign in (-1.0, 1.0):
                v_c = vc + sign * 0.022
                md.line([px(0.892, v_c), px(0.916, v_c)], fill=c_val, width=max(2, int(0.007 * size)))

    # 3. Jawline, Cheeks & Sideburns
    if fh in ("stubble", "short_beard", "full_beard", "sikh_beard"):
        j_val = {
            "stubble": 115,
            "short_beard": 205,
            "full_beard": 238,
            "sikh_beard": 250,
        }[fh]
        cheek_shift = (0.5 - float(spec.hair.beard_cheek_height)) * 0.022
        neck_shift = (float(spec.hair.beard_neck_trim) - 0.5) * 0.018
        sideburn_top = 0.850 + (1.0 - float(spec.hair.beard_sideburn_length)) * 0.028
        cheek_high = (0.880 if fh in ("full_beard", "sikh_beard") else 0.894) + cheek_shift
        side_v_out = 0.095 if fh == "sikh_beard" else 0.088
        u_neck = (0.972 if fh in ("full_beard", "sikh_beard") else 0.962) - neck_shift

        for sign in (-1.0, 1.0):
            jaw_pts = [
                (sideburn_top, vc + sign * 0.082),             # top of sideburn near ear
                (sideburn_top + 0.004, vc + sign * (side_v_out)),  # outer sideburn
                (0.916, vc + sign * 0.080),                    # outer jaw angle
                (u_neck, vc + sign * 0.048),                   # under-jaw toward neck
                (u_neck, vc),                                  # under chin center
                (0.912, vc),                                   # below lower lip
                (0.908, vc + sign * 0.026),                    # beside mouth
                (cheek_high, vc + sign * 0.056),               # adjustable barber cheek line
                (sideburn_top + 0.020, vc + sign * 0.072),     # front sideburn
            ]
            poly(jaw_pts, j_val)

    # Keep the lips cleanly un-bearded!
    lx, ly = px(0.898, vc)
    lrx, lry = int(0.0095 * size), int(0.021 * size)
    md.ellipse([lx - lrx, ly - lry, lx + lrx, ly + lry], fill=0)

    # Soft feathered edge (adjustable barber fade softness!) + fine natural hair-follicle grain
    fade_s = float(np.clip(spec.hair.beard_fade_softness, 0.05, 1.0))
    base_blur = max(1.4, size / 240.0) if fh != "mustache_neat" else max(0.8, size / 420.0)
    blur_r = max(0.5, base_blur * (0.35 + 1.45 * fade_s))
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(radius=blur_r))
    mask_arr = np.asarray(mask_img, dtype=np.float32) / 255.0

    # Add fine follicle stipple/grain
    grain = rng.uniform(0.76, 1.15, (size, size)).astype(np.float32)
    alpha = np.clip(mask_arr * grain * (0.45 + 0.55 * density), 0.0, 0.90)

    # Smooth natural salt-and-pepper graying without harsh 1px white speckles
    gray_mix = np.clip(gray * 0.72, 0.0, 0.75)
    soft_gray = rng.normal(0.0, 0.08, (size, size)).astype(np.float32)
    g_map = np.clip(gray_mix + soft_gray * gray, 0.0, 0.85)
    beard_rgb_map = beard_col[None, None, :] * (1.0 - g_map[:, :, None] * 0.55) + np.array([175.0, 175.0, 180.0])[None, None, :] * (g_map[:, :, None] * 0.55)

    base_arr = np.asarray(img, dtype=np.float32)
    blended = base_arr * (1.0 - alpha[:, :, None]) + beard_rgb_map * alpha[:, :, None]
    return Image.fromarray(np.clip(blended, 10, 252).astype(np.uint8), mode="RGB")


def generate_skin_textures(spec: CharacterSpec, size: int = 512) -> PBRMaterialTextures:
    """Generate MakeHuman-UV-aligned skin albedo + ORM texture with eyebrows, lips, shaded beard, and optional bindi/tilak."""
    rng = np.random.default_rng(spec.seed + 101)
    base_rgb = compute_skin_rgb(spec.skin.melanin, spec.skin.undertone)

    noise_amp = 2.8 if spec.style_mode == "stylized_lowpoly" else 5.5
    noise = rng.normal(0.0, noise_amp, (size, size, 1)).astype(np.float32)
    arr = np.clip(base_rgb[None, None, :] + noise, 15, 252).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB").filter(ImageFilter.GaussianBlur(radius=1.0))

    draw = ImageDraw.Draw(img, "RGBA")

    def uv_px(u: float, v: float) -> Tuple[int, int]:
        return int(u * size), int(v * size)

    cx_face_v = 0.5168

    # 1. Subtle warm cheek depth
    cheek_r = int(0.022 * size)
    flush_col = (
        int(min(255, base_rgb[0] * 1.05 + 14)),
        int(max(0, base_rgb[1] * 0.88)),
        int(max(0, base_rgb[2] * 0.84)),
        46,
    )
    for cv in (0.462, 0.572):
        px, py = uv_px(0.875, cv)
        draw.ellipse([px - cheek_r, py - cheek_r, px + cheek_r, py + cheek_r], fill=flush_col)

    # 2. Natural lip tint around (u=0.898, v=0.517)
    lip_col = (
        int(np.clip(base_rgb[0] * 0.78 + 26, 40, 220)),
        int(np.clip(base_rgb[1] * 0.58 + 8, 25, 160)),
        int(np.clip(base_rgb[2] * 0.58 + 10, 25, 160)),
        175 if spec.body.gender < 0.45 else 115,
    )
    lx, ly = uv_px(0.898, cx_face_v)
    lrx, lry = int(0.0085 * size), int(0.022 * size)
    draw.ellipse([lx - lrx, ly - lry, lx + lrx, ly + lry], fill=lip_col)

    # 2b. Dark inner oral cavity UV island (u in [0.768, 0.925], glTF v in [0.855, 0.992] -> zero hand overlap!)
    # Ensures opening the mouth (Mouth_Open / Viseme_AA / Yell / Surprised) reveals a realistic dark mouth interior!
    ox0, oy0 = uv_px(0.768, 0.855)
    ox1, oy1 = uv_px(0.926, 0.996)
    draw.rectangle([ox0, oy0, ox1, oy1], fill=(54, 19, 21, 245))
    # Deeper throat shadow toward the back of the oral bag
    tx0, ty0 = uv_px(0.790, 0.875)
    tx1, ty1 = uv_px(0.895, 0.960)
    draw.ellipse([tx0, ty0, tx1, ty1], fill=(28, 10, 12, 235))

    # 3. Expressive eyebrows around (u=0.820, v=0.483 & 0.551)
    # Soften flat painted 2D brow into a subtle brow-bone shadow when 3D sculpted eyebrows are equipped!
    hair_rgb = hex_to_rgb(spec.hair.color)
    gray = float(spec.hair.graying)
    has_3d_brows = bool(spec.hair.eyebrows_custom_mhclo)
    brow_alpha = 52 if has_3d_brows else 220
    brow_rgb = (
        int(hair_rgb[0] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[1] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[2] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        brow_alpha,
    )
    brow_thickness = max(2, int((0.0058 if spec.body.gender > 0.5 else 0.0038) * size))
    draw.line([uv_px(0.823, 0.502), uv_px(0.817, 0.484), uv_px(0.823, 0.464)], fill=brow_rgb, width=brow_thickness, joint="curve")
    draw.line([uv_px(0.823, 0.532), uv_px(0.817, 0.550), uv_px(0.823, 0.570)], fill=brow_rgb, width=brow_thickness, joint="curve")

    # 4. Subtle lash line
    lash_alpha = 155 if spec.body.gender < 0.5 else 95
    lash_col = (24, 18, 16, lash_alpha)
    erx, ery = int(0.0065 * size), int(0.015 * size)
    for ev in (0.486, 0.548):
        ex, ey = uv_px(0.841, ev)
        draw.ellipse([ex - erx, ey - ery, ex + erx, ey + ery], outline=lash_col, width=max(1, int(0.0025 * size)))

    # 5. Aging accents
    if spec.skin.face_aging > 0.3:
        age_a = int(np.clip((spec.skin.face_aging - 0.3) * 125, 0, 90))
        age_col = (int(base_rgb[0] * 0.65), int(base_rgb[1] * 0.60), int(base_rgb[2] * 0.58), age_a)
        for ev in (0.486, 0.548):
            ex, ey = uv_px(0.854, ev)
            draw.arc([ex - int(0.005 * size), ey - int(0.013 * size), ex + int(0.005 * size), ey + int(0.013 * size)], 0, 360, fill=age_col, width=max(1, size // 256))

    img = img.filter(ImageFilter.GaussianBlur(radius=max(0.6, size / 700.0)))

    # 5.5 Optional Custom Full-Body Skin Texture Slot
    if spec.skin.custom_skin_texture_b64:
        c_skin = _decode_b64_image(spec.skin.custom_skin_texture_b64)
        if c_skin is not None:
            c_skin = c_skin.resize((size, size), Image.Resampling.BILINEAR)
            b_arr = np.asarray(img, dtype=np.float32)
            s_arr = np.asarray(c_skin, dtype=np.float32)
            al = (s_arr[:, :, 3:4] / 255.0) * float(np.clip(spec.skin.custom_skin_blend, 0.0, 1.0))
            img = Image.fromarray(np.clip(b_arr * (1.0 - al) + s_arr[:, :, :3] * al, 0, 255).astype(np.uint8), mode="RGB")

    # 5.8 Optional Face Photo / Face Texture Projection onto MakeHuman's 90-degree Face UV!
    fo = spec.skin.face_overlay
    if fo and fo.image_b64 and fo.blend > 0.01:
        face_im = _decode_b64_image(fo.image_b64)
        if face_im is not None:
            # MakeHuman face UV has v_min on viewer-right (character's left cheek) and v_max on viewer-left (character's right cheek),
            # so flipping left-right before TRANSPOSE maps an upright portrait 1:1 non-mirrored onto the 3D face!
            face_im = face_im.transpose(Image.Transpose.FLIP_LEFT_RIGHT).transpose(Image.Transpose.TRANSPOSE)

            if abs(fo.rotation_deg) > 0.2:
                face_im = face_im.rotate(float(fo.rotation_deg), resample=Image.Resampling.BICUBIC, expand=False)

            # Optional border skin-tone harmonization so photo blends seamlessly into neck/ears!
            if fo.match_skin_tone:
                f_arr = np.asarray(face_im, dtype=np.float32)
                # Sample inner cheek region mean color to shift gently toward character's skin tone
                h_f, w_f = f_arr.shape[:2]
                patch = f_arr[int(h_f * 0.25):int(h_f * 0.75), int(w_f * 0.25):int(w_f * 0.75), :3]
                if patch.size > 0:
                    mean_f = np.maximum(patch.mean(axis=(0, 1)), 20.0)
                    ratio = np.clip(base_rgb / mean_f, 0.55, 1.75)
                    # Blend 55% toward exact skin color match while preserving natural photo contrast
                    gain = 0.45 + 0.55 * ratio
                    f_arr[:, :, :3] = np.clip(f_arr[:, :, :3] * gain[None, None, :], 0, 255)
                    face_im = Image.fromarray(f_arr.astype(np.uint8), mode="RGBA")

            # Compute target pixel box on the UV canvas
            base_u_span = 0.190 * float(fo.scale_y)  # vertical height of portrait maps to U span!
            base_v_span = 0.195 * float(fo.scale_x)  # horizontal width of portrait maps to V span!
            box_w = max(16, int(round(base_u_span * size)))
            box_h = max(16, int(round(base_v_span * size)))
            face_resized = face_im.resize((box_w, box_h), Image.Resampling.LANCZOS)

            # Soft feathered elliptical mask so the face photo melts invisibly into surrounding skin
            yy_m, xx_m = np.mgrid[0:box_h, 0:box_w].astype(np.float32)
            nx = (xx_m / max(box_w - 1, 1) - 0.5) * 2.0
            ny = (yy_m / max(box_h - 1, 1) - 0.5) * 2.0
            dist = np.sqrt(nx * nx + ny * ny)
            feather = max(0.05, float(fo.feather))
            oval_alpha = np.clip((1.0 - dist) / feather, 0.0, 1.0)
            oval_alpha = oval_alpha * oval_alpha * (3.0 - 2.0 * oval_alpha) * float(fo.blend)

            fr_arr = np.asarray(face_resized, dtype=np.float32)
            fr_arr[:, :, 3] = np.clip((fr_arr[:, :, 3] / 255.0) * oval_alpha * 255.0, 0, 255)
            face_masked = Image.fromarray(fr_arr.astype(np.uint8), mode="RGBA")

            # Center in UV space + user offset_x (left/right -> -V) and offset_y (up/down -> U)
            center_u = 0.865 + float(fo.offset_y) * 0.14
            center_v = cx_face_v - float(fo.offset_x) * 0.14
            px0 = int(round(center_u * size)) - box_w // 2
            py0 = int(round(center_v * size)) - box_h // 2

            layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            layer.paste(face_masked, (px0, py0), face_masked)
            img = Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB")

    # 6. Paint clean shaded facial hair (stubble, mustache, goatee, short/full/sikh beard)
    img = _paint_shaded_facial_hair(img, spec, size, rng)

    # 7. Crisp forehead Bindi / Tilak / Vibhuti
    draw = ImageDraw.Draw(img, "RGBA")
    bx, by = uv_px(0.814, cx_face_v)
    bindi = spec.skin.bindi
    if bindi == "round_red":
        r = max(2, int(0.0042 * size))
        draw.ellipse([bx - r, by - r, bx + r, by + r], fill=(205, 22, 26, 250))
    elif bindi == "round_maroon":
        r = max(2, int(0.0044 * size))
        draw.ellipse([bx - r, by - r, bx + r, by + r], fill=(125, 16, 28, 250))
    elif bindi == "round_black":
        r = max(2, int(0.0038 * size))
        draw.ellipse([bx - r, by - r, bx + r, by + r], fill=(20, 18, 20, 245))
    elif bindi == "long_red":
        rx, ry = max(3, int(0.0075 * size)), max(2, int(0.0024 * size))
        draw.ellipse([bx - rx, by - ry, bx + rx, by + ry], fill=(200, 20, 24, 250))
    elif bindi == "tilak_saffron":
        rx, ry = max(4, int(0.011 * size)), max(2, int(0.0028 * size))
        draw.rounded_rectangle([bx - rx, by - ry, bx + rx, by + ry], radius=2, fill=(235, 108, 18, 245))
    elif bindi == "vibhuti":
        half_len = max(4, int(0.016 * size))
        w_line = max(1, int(0.0022 * size))
        for du in (-0.0055, 0.0, 0.0055):
            ux, uy = uv_px(0.812 + du, cx_face_v)
            draw.line([(ux, uy - half_len), (ux, uy + half_len)], fill=(236, 232, 222, 220), width=w_line)

    # 8. Composite User Body Decals (PNG tattoos, body hair, scars, mehndi) at exact 3D-picked UVs!
    if spec.skin.body_decals:
        img_rgba = img.convert("RGBA")
        for bdec in spec.skin.body_decals:
            stamp: Optional[Image.Image] = None
            if bdec.image_b64:
                stamp = _decode_b64_image(bdec.image_b64)
            else:
                tint_rgb = hex_to_rgb(bdec.tint_color)
                s_px = 256
                if bdec.preset == "chest_hair":
                    stamp = Image.new("RGBA", (s_px, s_px), (0, 0, 0, 0))
                    sd = ImageDraw.Draw(stamp, "RGBA")
                    drng = np.random.default_rng(abs(hash(bdec.id)) % 99999)
                    for _ in range(420):
                        px = float(drng.normal(s_px * 0.5, s_px * 0.19))
                        py = float(drng.normal(s_px * 0.5, s_px * 0.17))
                        ang = float(drng.uniform(-0.7, 0.7))
                        ln = float(drng.uniform(6, 15))
                        a = int(drng.uniform(95, 195))
                        sd.line([(px, py), (px + math.sin(ang) * ln, py + math.cos(ang) * ln)], fill=(*tint_rgb, a), width=2)
                    stamp = stamp.filter(ImageFilter.GaussianBlur(radius=0.6))
                elif bdec.preset == "arm_hair":
                    stamp = Image.new("RGBA", (s_px, s_px), (0, 0, 0, 0))
                    sd = ImageDraw.Draw(stamp, "RGBA")
                    drng = np.random.default_rng(abs(hash(bdec.id)) % 99999 + 7)
                    for _ in range(300):
                        px = float(drng.uniform(s_px * 0.15, s_px * 0.85))
                        py = float(drng.uniform(s_px * 0.15, s_px * 0.85))
                        ang = float(drng.uniform(-0.35, 0.35))
                        ln = float(drng.uniform(8, 16))
                        a = int(drng.uniform(80, 165))
                        sd.line([(px, py), (px + math.sin(ang) * ln, py + math.cos(ang) * ln)], fill=(*tint_rgb, a), width=1)
                elif bdec.preset == "scar_slash":
                    stamp = Image.new("RGBA", (s_px, s_px), (0, 0, 0, 0))
                    sd = ImageDraw.Draw(stamp, "RGBA")
                    sd.line([(s_px * 0.18, s_px * 0.25), (s_px * 0.82, s_px * 0.75)], fill=(145, 76, 68, 195), width=10)
                    sd.line([(s_px * 0.18, s_px * 0.25), (s_px * 0.82, s_px * 0.75)], fill=(215, 168, 152, 225), width=4)
                    for k in range(6):
                        t = 0.28 + k * 0.09
                        mx = s_px * (0.18 + 0.64 * t)
                        my = s_px * (0.25 + 0.50 * t)
                        sd.line([(mx - 8, my + 8), (mx + 8, my - 8)], fill=(165, 102, 92, 160), width=2)
                    stamp = stamp.filter(ImageFilter.GaussianBlur(radius=1.0))
                elif bdec.preset in ("tattoo_mandala", "tattoo_mehndi", "tattoo_tribal", "tattoo_om"):
                    cid = "mandala" if bdec.preset == "tattoo_mandala" else "paisley" if bdec.preset == "tattoo_mehndi" else "sunburst" if bdec.preset == "tattoo_om" else "abstract_waves"
                    stamp = render_clipart_stamp(cid, tint_rgb, stamp_size=s_px)
            if stamp is None:
                continue
            box = max(12, int(round(float(bdec.scale) * size)))
            aspect = stamp.height / max(1, stamp.width)
            st_w = box
            st_h = max(12, int(round(box * aspect)))
            resized = stamp.resize((st_w, st_h), Image.Resampling.LANCZOS)
            if abs(float(bdec.rotation_deg)) > 0.1:
                resized = resized.rotate(-float(bdec.rotation_deg), resample=Image.Resampling.BICUBIC, expand=True)
            if float(bdec.opacity) < 0.999:
                arr = np.asarray(resized, dtype=np.float32)
                arr[:, :, 3] = np.clip(arr[:, :, 3] * float(bdec.opacity), 0, 255)
                resized = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
            # glTF / Three.js hit.uv has v=0 at top when flipY=false or v=1 at top in standard glTF;
            # In MakeHuman Body UV (y = v * size in skin_textiles.py), uv_px maps (u, v) -> (u * size, v * size).
            px = int(round(float(bdec.u) * size)) - resized.width // 2
            py = int(round(float(bdec.v) * size)) - resized.height // 2
            layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            layer.paste(resized, (px, py), resized)
            img_rgba = Image.alpha_composite(img_rgba, layer)
        img = img_rgba.convert("RGB")

    # 9. Procedural Skin Weathering (lived-in blemishes/freckles/dust) & Sweat Sheen (specular roughness!)
    weather = float(getattr(spec.skin, "skin_weathering", 0.0) or 0.0)
    sweat = float(getattr(spec.skin, "sweat_sheen", 0.0) or 0.0)
    if weather > 1e-3:
        wrng = np.random.default_rng(spec.seed + 719)
        arr = np.asarray(img, dtype=np.float32)
        mottle = wrng.normal(0.0, 9.5 * weather, (size // 4, size // 4, 1))
        mottle_img = Image.fromarray(np.clip(128.0 + mottle[:, :, 0], 0, 255).astype(np.uint8), mode="L").resize((size, size), Image.Resampling.BILINEAR)
        m_delta = (np.asarray(mottle_img, dtype=np.float32) - 128.0)[:, :, None]
        arr = np.clip(arr + m_delta * 0.75 - weather * np.array([4.0, 6.0, 8.0]), 8, 252)
        # Subtle fine freckles/sun spots
        n_spots = int(280 * weather)
        img = Image.fromarray(arr.astype(np.uint8), mode="RGB")
        sd = ImageDraw.Draw(img, "RGBA")
        for _ in range(n_spots):
            fx = int(wrng.integers(0, size))
            fy = int(wrng.integers(0, size))
            fr = int(wrng.integers(1, max(2, size // 180)))
            sd.ellipse([fx - fr, fy - fr, fx + fr, fy + fr], fill=(58, 36, 24, int(55 * weather)))

    r_val = float(np.clip(spec.skin.roughness * 255.0, 70.0, 245.0))
    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = int(np.clip(240 - weather * 28, 180, 255))
    if sweat > 1e-3:
        srng = np.random.default_rng(spec.seed + 911)
        sweat_noise = srng.uniform(0.65, 1.0, (size // 8, size // 8)).astype(np.float32)
        sweat_map = np.asarray(
            Image.fromarray((sweat_noise * 255).astype(np.uint8), mode="L").resize((size, size), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        r_map = np.clip(r_val - sweat * 125.0 * sweat_map, 42.0, 245.0)
        orm_arr[:, :, 1] = r_map.astype(np.uint8)
    else:
        orm_arr[:, :, 1] = int(r_val)
    orm_arr[:, :, 2] = 0
    return PBRMaterialTextures(name="Skin", albedo=img, orm=Image.fromarray(orm_arr, mode="RGB"))


def generate_eye_textures(spec: CharacterSpec, size: int = 128) -> PBRMaterialTextures:
    if spec.skin.custom_eye_texture_b64:
        c_eye = _decode_b64_image(spec.skin.custom_eye_texture_b64)
        if c_eye is not None:
            albedo = c_eye.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
            orm = Image.new("RGB", (size, size), (255, 42, 0))
            return PBRMaterialTextures(name="Eyes", albedo=albedo, orm=orm)

    img = Image.new("RGB", (size, size), (248, 244, 238))
    draw = ImageDraw.Draw(img)
    base_iris = hex_to_rgb(spec.skin.eye_color)
    iris_rgb = (min(255, base_iris[0] + 45), min(255, base_iris[1] + 28), min(255, base_iris[2] + 18))
    cx, cy = size // 2, size // 2
    r_iris = int(size * 0.16)
    r_pupil = int(size * 0.075)
    draw.ellipse([cx - r_iris - 2, cy - r_iris - 2, cx + r_iris + 2, cy + r_iris + 2], fill=(32, 22, 16))
    draw.ellipse([cx - r_iris, cy - r_iris, cx + r_iris, cy + r_iris], fill=iris_rgb)
    draw.ellipse([cx - r_pupil, cy - r_pupil, cx + r_pupil, cy + r_pupil], fill=(12, 10, 10))
    hl = max(2, size // 22)
    draw.ellipse([cx + r_pupil // 2, cy - r_pupil - 1, cx + r_pupil // 2 + hl, cy - r_pupil - 1 + hl], fill=(255, 255, 255))
    orm = Image.new("RGB", (size, size), (255, 42, 0))
    return PBRMaterialTextures(name="Eyes", albedo=img, orm=orm)


def generate_hair_textures(spec: CharacterSpec, size: int = 256) -> PBRMaterialTextures:
    rng = np.random.default_rng(spec.seed + 303)
    h = spec.hair
    base = np.array(hex_to_rgb(h.color), dtype=np.float32)
    gray = float(np.clip(h.graying, 0.0, 1.0))

    u = np.linspace(0, 1, size, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, dtype=np.float32)[:, None]

    # Rich multi-frequency anisotropic hair strand shading
    stripes = (
        0.48 * np.sin(u * 2.0 * np.pi * 34.0)
        + 0.32 * np.sin(u * 2.0 * np.pi * 89.0 + 1.3)
        + 0.20 * rng.normal(0.0, 1.0, (1, size))
    )
    sheen_pow = 0.55 + 1.15 * float(np.clip(h.oiled_sheen, 0.0, 1.0))
    sheen_band = np.exp(-(((v - 0.35) / 0.18) ** 2)) * 24.0 * sheen_pow
    root_ao = 0.72 + 0.32 * np.clip(v * 1.35, 0.0, 1.0)

    # Graying patterns (even salt-and-pepper, temples-first, or bold streaks)
    if h.graying_pattern == "temples":
        temple_band = (np.abs(u - 0.25) < 0.12) | (np.abs(u - 0.75) < 0.12)
        gray_mask = (rng.random((1, size)) < gray * 0.95).astype(np.float32) * (0.25 + 0.75 * temple_band.astype(np.float32))
    elif h.graying_pattern == "streaks":
        streak_w = (np.sin(u * np.pi * 10.0) > 0.65).astype(np.float32)
        gray_mask = streak_w * gray * 0.9
    else:
        gray_mask = (rng.random((1, size)) < gray * 0.85).astype(np.float32)
    gray_rgb = np.array([196.0, 196.0, 200.0], dtype=np.float32)

    col = np.broadcast_to(base[None, None, :], (size, size, 3)).copy()

    # Root-to-Tip Ombre / Dyed Tips gradient
    if h.ombre_blend > 0.01:
        ombre_rgb = np.array(hex_to_rgb(h.ombre_color), dtype=np.float32)
        tip_t = np.clip((v - 0.38) / 0.52, 0.0, 1.0) * float(h.ombre_blend)
        col = col * (1.0 - tip_t[:, :, None]) + ombre_rgb[None, None, :] * tip_t[:, :, None]

    # Highlight Streaks
    if h.highlight_blend > 0.01:
        hl_rgb = np.array(hex_to_rgb(h.highlight_color), dtype=np.float32)
        hl_mask = np.clip((np.sin(u * 2.0 * np.pi * 14.0 + 0.7) - 0.45) / 0.55, 0.0, 1.0) * float(h.highlight_blend) * 0.75
        col = col * (1.0 - hl_mask[:, :, None]) + hl_rgb[None, None, :] * hl_mask[:, :, None]

    col = col * (1.0 - gray_mask[:, :, None] * 0.85) + gray_rgb[None, None, :] * (gray_mask[:, :, None] * 0.85)
    col = col * root_ao[:, :, None] + stripes[:, :, None] * 14.0 + sheen_band[:, :, None] * 0.65
    albedo = Image.fromarray(np.clip(col, 10, 248).astype(np.uint8), mode="RGB")

    if h.custom_hair_texture_b64:
        c_hair = _decode_b64_image(h.custom_hair_texture_b64)
        if c_hair is not None:
            c_hair = c_hair.resize((size, size), Image.Resampling.BILINEAR)
            b_arr = np.asarray(albedo, dtype=np.float32)
            h_arr = np.asarray(c_hair, dtype=np.float32)
            al = (h_arr[:, :, 3:4] / 255.0) * float(np.clip(h.custom_hair_blend, 0.0, 1.0))
            albedo = Image.fromarray(np.clip(b_arr * (1.0 - al) + h_arr[:, :, :3] * al, 0, 255).astype(np.uint8), mode="RGB")

    base_rough = 165.0 - float(np.clip(h.oiled_sheen, 0.0, 1.0)) * 88.0
    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = np.clip(root_ao * 245, 130, 255).astype(np.uint8)
    orm_arr[:, :, 1] = np.clip(base_rough - sheen_band * 1.1, 45, 215).astype(np.uint8)
    orm_arr[:, :, 2] = 0
    return PBRMaterialTextures(name="Hair", albedo=albedo, orm=Image.fromarray(orm_arr, mode="RGB"), double_sided=True)


def generate_hair_loom_textures(
    mat_name: str,
    spec: CharacterSpec,
    geometry_mode: str = "stylized_locks",
    albedo_b64: Optional[str] = None,
    normal_b64: Optional[str] = None,
    size: int = 512,
) -> PBRMaterialTextures:
    """Build crisp PBR textures for baked Hair Loom & Beard Loom assets (Stylized Locks OR Alpha Hair Cards)."""
    is_alpha = geometry_mode == "alpha_cards"
    alb_img = _decode_b64_image(albedo_b64) if albedo_b64 else None
    nrm_img = _decode_b64_image(normal_b64) if normal_b64 else None

    if alb_img is not None:
        if alb_img.size[0] > size or alb_img.size[1] > size:
            alb_img = alb_img.resize((size, size), Image.Resampling.LANCZOS)
        albedo = alb_img.convert("RGBA" if is_alpha else "RGB")
    else:
        base_mat = generate_hair_textures(spec, size=min(size, 512))
        albedo = base_mat.albedo.convert("RGBA" if is_alpha else "RGB")

    normal: Optional[Image.Image] = None
    if nrm_img is not None:
        if nrm_img.size[0] > size or nrm_img.size[1] > size:
            nrm_img = nrm_img.resize((size, size), Image.Resampling.BILINEAR)
        normal = nrm_img.convert("RGB")

    w, h_px = albedo.size
    v = np.linspace(0, 1, h_px, dtype=np.float32)[:, None]
    root_ao = 0.70 + 0.30 * np.clip(v * 1.4, 0.0, 1.0)
    sheen_band = np.exp(-(((v - 0.34) / 0.18) ** 2)) * 22.0
    base_rough = 158.0 - float(np.clip(spec.hair.oiled_sheen, 0.0, 1.0)) * 82.0
    orm_arr = np.zeros((h_px, w, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = np.clip(np.broadcast_to(root_ao * 245, (h_px, w)), 120, 255).astype(np.uint8)
    orm_arr[:, :, 1] = np.clip(np.broadcast_to(base_rough - sheen_band, (h_px, w)), 52, 220).astype(np.uint8)
    orm_arr[:, :, 2] = 0

    return PBRMaterialTextures(
        name=mat_name,
        albedo=albedo,
        orm=Image.fromarray(orm_arr, mode="RGB"),
        normal=normal,
        double_sided=True,
        alpha_mode="MASK" if is_alpha else "OPAQUE",
        alpha_cutoff=0.42,
    )


def generate_textile_textures(
    mat_name: str,
    textile: GarmentTextile,
    seed: int = 42,
    size: int = 512,
    double_sided: bool = False,
) -> PBRMaterialTextures:
    """Procedural Indian Textile PBR Baker with fabric physics roughness, UV transforms, 2D paint layer & decals."""
    rng = np.random.default_rng(seed)
    c1 = np.array(hex_to_rgb(textile.primary_color), dtype=np.float32)
    c2 = np.array(hex_to_rgb(textile.accent_color), dtype=np.float32)
    scale = float(textile.pattern_scale)
    bw = float(np.clip(textile.border_width, 0.02, 0.40))

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    weave_amp = {"khadi": 7.5, "wool": 8.0, "denim": 6.5, "linen": 5.5, "silk": 1.8}.get(textile.fabric_preset, 4.5)
    weave = (np.sin(xx * size * 1.45) * 0.5 + np.sin(yy * size * 1.45) * 0.5) * weave_amp

    fabric_rough = {"silk": 92.0, "cotton": 198.0, "linen": 208.0, "denim": 218.0, "khadi": 226.0, "wool": 236.0}.get(
        textile.fabric_preset, 200.0
    )
    albedo = np.broadcast_to(c1[None, None, :], (size, size, 3)).copy()
    roughness = np.full((size, size), fabric_rough, dtype=np.float32)
    metallic = np.zeros((size, size), dtype=np.float32)
    ao = np.full((size, size), 245.0, dtype=np.float32)

    pat = textile.pattern

    if pat == "solid_cotton":
        albedo += weave[:, :, None]

    elif pat == "silk_sheen":
        sheen = 0.5 + 0.5 * np.sin((xx + yy * 0.6) * np.pi * 6.0 * scale)
        albedo = albedo * (0.90 + 0.16 * sheen[:, :, None]) + c2[None, None, :] * (0.08 * sheen[:, :, None])
        roughness[:] = 96.0
        metallic[:] = 28.0

    elif pat == "zari_border":
        albedo += weave[:, :, None] * 0.7
        roughness[:] = min(fabric_rough, 165.0)
        b_start = 1.0 - bw
        border_band = (yy > b_start) | (yy < bw * 0.35)
        thin_stripe = ((yy > b_start - 0.028) & (yy < b_start - 0.008)) | ((yy > bw * 0.38) & (yy < bw * 0.46))
        u_rep = (xx * 18.0 * scale) % 1.0
        v_rep = np.clip((yy - b_start) / max(bw, 0.02), 0.0, 1.0)
        diamond = (np.abs(u_rep - 0.5) + np.abs(v_rep - 0.5)) < 0.34
        zari_mask = thin_stripe | (border_band & diamond)
        border_bg = border_band & (~diamond)

        albedo[border_bg] = c1 * 0.62 + c2 * 0.38
        albedo[zari_mask] = c2
        roughness[zari_mask] = 72.0
        metallic[zari_mask] = 195.0

    elif pat == "madras_checks":
        fx = (xx * 6.0 * scale) % 1.0
        fy = (yy * 6.0 * scale) % 1.0
        wide_x = (fx < 0.22) | ((fx > 0.50) & (fx < 0.62))
        wide_y = (fy < 0.22) | ((fy > 0.50) & (fy < 0.62))
        thin_x = ((fx > 0.32) & (fx < 0.36)) | ((fx > 0.78) & (fx < 0.81))
        thin_y = ((fy > 0.32) & (fy < 0.36)) | ((fy > 0.78) & (fy < 0.81))
        dark_c1 = c1 * 0.58
        cream = np.array([238.0, 232.0, 218.0], dtype=np.float32)
        albedo[wide_x] = albedo[wide_x] * 0.55 + dark_c1 * 0.45
        albedo[wide_y] = albedo[wide_y] * 0.55 + c2 * 0.45
        albedo[thin_x | thin_y] = albedo[thin_x | thin_y] * 0.35 + cream * 0.65
        albedo += weave[:, :, None]

    elif pat == "stripes":
        fx = (xx * 14.0 * scale) % 1.0
        s_mask = (fx < 0.22) | ((fx > 0.30) & (fx < 0.37))
        albedo[s_mask] = c2 * 0.75 + c1 * 0.25
        albedo += weave[:, :, None]

    elif pat == "block_print":
        u_rep = (xx * 10.0 * scale) % 1.0 - 0.5
        v_rep = (yy * 10.0 * scale) % 1.0 - 0.5
        r = np.sqrt(u_rep**2 + v_rep**2)
        theta = np.arctan2(v_rep, u_rep)
        petal = r < (0.24 + 0.10 * np.cos(6.0 * theta))
        center = r < 0.09
        albedo[petal] = c2 * 0.82 + c1 * 0.18
        albedo[center] = np.clip(c1 * 0.6 + 80.0, 0, 255)
        albedo += weave[:, :, None] * 0.8

    elif pat == "bandhani_dots":
        u_rep = (xx * 12.0 * scale) % 1.0 - 0.5
        v_rep = (yy * 12.0 * scale) % 1.0 - 0.5
        r = np.sqrt(u_rep**2 + v_rep**2)
        ring = (r > 0.08) & (r < 0.16)
        dot = r <= 0.05
        albedo[ring] = c2
        albedo[dot] = np.array([245.0, 240.0, 225.0], dtype=np.float32)
        albedo += weave[:, :, None] * 0.6

    elif pat == "denim":
        twill = np.sin((xx + yy) * size * 1.8) * 9.0
        fade = 1.0 + 0.12 * np.exp(-((xx - 0.5) ** 2) / 0.08)
        albedo = albedo * fade[:, :, None] + twill[:, :, None]
        roughness[:] = 222.0

    # Apply roughness bias & procedural fabric wear
    roughness = np.clip(roughness + float(textile.roughness_bias) * 255.0, 35.0, 250.0)
    if textile.wear > 1e-3:
        fold = np.sin(xx * np.pi * 12.0 + rng.uniform(0, 6.28)) * 10.0 * textile.wear
        dust = rng.normal(0.0, 7.0 * textile.wear, (size, size, 1))
        albedo += fold[:, :, None] + dust
        ao -= np.abs(fold) * 1.2

    hem_dirt = float(getattr(textile, "hem_dirt", 0.0) or 0.0)
    if hem_dirt > 1e-3:
        # Organic dusty/muddy weathering gradient rising softly from the bottom hem
        hem_grad = np.clip((yy - 0.62) / 0.38, 0.0, 1.0) ** 1.65
        splatter = np.clip(0.65 + 0.35 * np.sin(xx * np.pi * 19.0) * np.cos(yy * np.pi * 23.0), 0.2, 1.0)
        dirt_mask = (hem_grad * splatter * hem_dirt * 0.72)[:, :, None]
        dirt_rgb = np.array([96.0, 78.0, 58.0], dtype=np.float32)
        albedo = albedo * (1.0 - dirt_mask) + dirt_rgb * dirt_mask
        roughness = np.clip(roughness + dirt_mask[:, :, 0] * 65.0, 35.0, 250.0)
        ao = np.clip(ao - dirt_mask[:, :, 0] * 48.0, 95.0, 255.0)

    albedo_img = Image.fromarray(np.clip(albedo, 10, 250).astype(np.uint8), mode="RGB")
    if textile.pattern_trim_b64:
        trim_im = _decode_b64_image(textile.pattern_trim_b64)
        if trim_im is not None:
            trim_im = trim_im.resize((size, size), Image.Resampling.BILINEAR)
            albedo_img = Image.alpha_composite(albedo_img.convert("RGBA"), trim_im).convert("RGB")
    if textile.custom_texture_b64 or textile.uv_paint_b64 or textile.decals:
        albedo_img = _apply_custom_texture_and_decals(albedo_img, textile, size=size)

    normal_img: Optional[Image.Image] = None
    if textile.pattern_normal_b64:
        nrm_raw = _decode_b64_image(textile.pattern_normal_b64)
        if nrm_raw is not None:
            normal_img = nrm_raw.convert("RGB").resize((size, size), Image.Resampling.BILINEAR)

    orm_arr = np.stack(
        [
            np.clip(ao, 100, 255).astype(np.uint8),
            np.clip(roughness, 35, 250).astype(np.uint8),
            np.clip(metallic, 0, 255).astype(np.uint8),
        ],
        axis=2,
    )
    return PBRMaterialTextures(
        name=mat_name,
        albedo=albedo_img,
        orm=Image.fromarray(orm_arr, mode="RGB"),
        normal=normal_img,
        double_sided=double_sided,
    )


def generate_footwear_textures(
    footwear_style: str,
    primary_hex: str,
    accent_hex: str = "#e8e4dc",
    seed: int = 77,
    size: int = 256,
    custom_texture_b64: Optional[str] = None,
    custom_texture_scale: float = 1.0,
    custom_texture_blend: float = 0.92,
) -> PBRMaterialTextures:
    """Realistic leather/canvas/suede footwear PBR texture with grain, sole trim & custom texture slot."""
    rng = np.random.default_rng(seed)
    c1 = np.array(hex_to_rgb(primary_hex), dtype=np.float32)
    c2 = np.array(hex_to_rgb(accent_hex), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)

    grain = rng.normal(0.0, 5.5, (size, size, 1)).astype(np.float32)
    albedo = np.broadcast_to(c1[None, None, :], (size, size, 3)).copy() + grain
    rough = 128.0 if footwear_style in ("formal_shoes", "boots") else 185.0
    roughness = np.full((size, size), rough, dtype=np.float32)
    metallic = np.zeros((size, size), dtype=np.float32)

    if footwear_style == "mojari":
        trim = (yy > 0.72) & (yy < 0.86)
        motif = ((xx * 16.0) % 1.0 - 0.5) ** 2 + ((yy - 0.79) * 12.0) ** 2 < 0.14
        albedo[trim & motif] = c2
        roughness[trim & motif] = 75.0
        metallic[trim & motif] = 175.0
    elif footwear_style == "sneakers":
        sole_band = yy > 0.82
        albedo[sole_band] = c2 + grain[sole_band] * 0.4
        roughness[sole_band] = 165.0

    albedo_img = Image.fromarray(np.clip(albedo, 10, 250).astype(np.uint8), mode="RGB")
    if custom_texture_b64 and custom_texture_blend > 0.01:
        c_tex = _decode_b64_image(custom_texture_b64)
        if c_tex is not None:
            tile_px = max(16, int(round(size / float(np.clip(custom_texture_scale, 0.25, 6.0)))))
            resized = c_tex.resize((tile_px, tile_px), Image.Resampling.BILINEAR)
            tiled = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            for ty in range(0, size, tile_px):
                for tx in range(0, size, tile_px):
                    tiled.paste(resized, (tx, ty))
            b_arr = np.asarray(albedo_img, dtype=np.float32)
            t_arr = np.asarray(tiled, dtype=np.float32)
            al = (t_arr[:, :, 3:4] / 255.0) * float(np.clip(custom_texture_blend, 0.0, 1.0))
            albedo_img = Image.fromarray(np.clip(b_arr * (1.0 - al) + t_arr[:, :, :3] * al, 0, 255).astype(np.uint8), mode="RGB")

    ao = np.full((size, size), 240.0, dtype=np.float32)
    orm = np.stack([ao, roughness, metallic], axis=2).astype(np.uint8)
    return PBRMaterialTextures(
        name="Footwear",
        albedo=albedo_img,
        orm=Image.fromarray(orm, mode="RGB"),
        double_sided=True,
    )


def generate_solid_material(
    name: str, hex_color: str, roughness: float = 0.65, metallic: float = 0.0, size: int = 64
) -> PBRMaterialTextures:
    rgb = hex_to_rgb(hex_color)
    albedo = Image.new("RGB", (size, size), rgb)
    orm = Image.new("RGB", (size, size), (245, int(np.clip(roughness * 255, 20, 250)), int(np.clip(metallic * 255, 0, 255))))
    return PBRMaterialTextures(name=name, albedo=albedo, orm=orm)


def generate_hardware_palette_material(mat_name: str, buttons: List[dict]) -> PBRMaterialTextures:
    """Build a crisp 256x32 horizontal palette strip with exact per-button color, roughness, and metallic values."""
    w, h = 256, 32
    alb = Image.new("RGB", (w, h), (212, 163, 56))
    orm = Image.new("RGB", (w, h), (245, 62, 220))
    d_alb = ImageDraw.Draw(alb)
    d_orm = ImageDraw.Draw(orm)
    n = max(len(buttons), 1)
    for i, btn in enumerate(buttons):
        x0 = int(round((i / float(n)) * w))
        x1 = int(round(((i + 1) / float(n)) * w)) + 1
        rgb = hex_to_rgb(str(btn.get("color", "#d4a338")))
        style = str(btn.get("style", "brass"))
        rough = {"brass": 62, "stud": 52, "pearl": 46, "wood": 174, "matte": 216}.get(style, 120)
        metal = {"brass": 220, "stud": 236, "pearl": 38, "wood": 0, "matte": 0}.get(style, 0)
        d_alb.rectangle([x0, 0, x1, h], fill=rgb)
        d_orm.rectangle([x0, 0, x1, h], fill=(245, rough, metal))
    return PBRMaterialTextures(name=mat_name, albedo=alb, orm=orm, double_sided=False)


def pack_orm_atlas(
    materials: Dict[str, PBRMaterialTextures], atlas_size: int = 1024
) -> Tuple[PBRMaterialTextures, Dict[str, Tuple[float, float, float, float]]]:
    names = list(materials.keys())
    n = len(names)
    grid = 2 if n <= 4 else (3 if n <= 9 else 4)
    tile = atlas_size // grid
    pad = max(2, tile // 64)
    inner = tile - 2 * pad
    has_normal = any(m.normal is not None for m in materials.values())

    atlas_albedo = Image.new("RGB", (atlas_size, atlas_size), (128, 128, 128))
    atlas_orm = Image.new("RGB", (atlas_size, atlas_size), (240, 200, 0))
    atlas_normal = Image.new("RGB", (atlas_size, atlas_size), (128, 128, 255)) if has_normal else None
    uv_rects: Dict[str, Tuple[float, float, float, float]] = {}

    for idx, mname in enumerate(names):
        if idx >= grid * grid:
            break
        gx = idx % grid
        gy = idx // grid
        x0 = gx * tile
        y0 = gy * tile

        mat = materials[mname]
        full_a = mat.albedo.resize((tile, tile), Image.Resampling.BILINEAR)
        full_o = mat.orm.resize((tile, tile), Image.Resampling.BILINEAR)
        atlas_albedo.paste(full_a, (x0, y0))
        atlas_orm.paste(full_o, (x0, y0))

        inner_a = mat.albedo.resize((inner, inner), Image.Resampling.BILINEAR)
        inner_o = mat.orm.resize((inner, inner), Image.Resampling.BILINEAR)
        atlas_albedo.paste(inner_a, (x0 + pad, y0 + pad))
        atlas_orm.paste(inner_o, (x0 + pad, y0 + pad))

        if atlas_normal is not None and mat.normal is not None:
            full_n = mat.normal.resize((tile, tile), Image.Resampling.BILINEAR)
            inner_n = mat.normal.resize((inner, inner), Image.Resampling.BILINEAR)
            atlas_normal.paste(full_n, (x0, y0))
            atlas_normal.paste(inner_n, (x0 + pad, y0 + pad))

        u0 = (x0 + pad) / float(atlas_size)
        v0 = (y0 + pad) / float(atlas_size)
        us = inner / float(atlas_size)
        vs = inner / float(atlas_size)
        uv_rects[mname] = (u0, v0, us, vs)

    any_ds = any(m.double_sided for m in materials.values())
    return (
        PBRMaterialTextures(name="Manas_Atlas", albedo=atlas_albedo, orm=atlas_orm, normal=atlas_normal, double_sided=any_ds),
        uv_rects,
    )
