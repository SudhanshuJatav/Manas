"""Procedural skin & UV-painted facial hair shader, Indian textile PBR baker, and Godot ORM atlas packer."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .schema import CharacterSpec, GarmentTextile


@dataclass
class PBRMaterialTextures:
    name: str
    albedo: Image.Image  # RGB
    orm: Image.Image  # RGB: R=AO, G=Roughness, B=Metallic (Godot 4 & glTF 2.0 native!)
    base_color_factor: Tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0)
    roughness_factor: float = 1.0
    metallic_factor: float = 1.0
    double_sided: bool = False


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
        cheek_high = 0.880 if fh in ("full_beard", "sikh_beard") else 0.894
        side_v_out = 0.095 if fh == "sikh_beard" else 0.088
        u_neck = 0.972 if fh in ("full_beard", "sikh_beard") else 0.962

        for sign in (-1.0, 1.0):
            jaw_pts = [
                (0.850, vc + sign * 0.082),             # top of sideburn near ear
                (0.854, vc + sign * (side_v_out)),      # outer sideburn
                (0.916, vc + sign * 0.080),             # outer jaw angle
                (u_neck, vc + sign * 0.048),            # under-jaw toward neck
                (u_neck, vc),                           # under chin center
                (0.912, vc),                            # below lower lip
                (0.908, vc + sign * 0.026),             # beside mouth
                (cheek_high, vc + sign * 0.056),        # cheek line
                (0.870, vc + sign * 0.072),             # front sideburn
            ]
            poly(jaw_pts, j_val)

    # Keep the lips cleanly un-bearded!
    lx, ly = px(0.898, vc)
    lrx, lry = int(0.0095 * size), int(0.021 * size)
    md.ellipse([lx - lrx, ly - lry, lx + lrx, ly + lry], fill=0)

    # Soft feathered edge + fine natural hair-follicle grain so it looks like real facial hair shade!
    blur_r = max(1.4, size / 240.0) if fh != "mustache_neat" else max(0.8, size / 420.0)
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

    # 3. Expressive eyebrows around (u=0.820, v=0.483 & 0.551)
    hair_rgb = hex_to_rgb(spec.hair.color)
    gray = float(spec.hair.graying)
    brow_rgb = (
        int(hair_rgb[0] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[1] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[2] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        220,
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

    r_val = int(np.clip(spec.skin.roughness * 255, 70, 245))
    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = 240
    orm_arr[:, :, 1] = r_val
    orm_arr[:, :, 2] = 0
    return PBRMaterialTextures(name="Skin", albedo=img, orm=Image.fromarray(orm_arr, mode="RGB"))


def generate_eye_textures(spec: CharacterSpec, size: int = 128) -> PBRMaterialTextures:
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
    base = np.array(hex_to_rgb(spec.hair.color), dtype=np.float32)
    gray = float(np.clip(spec.hair.graying, 0.0, 1.0))

    u = np.linspace(0, 1, size, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, dtype=np.float32)[:, None]

    stripes = (
        0.55 * np.sin(u * 2.0 * np.pi * 24.0)
        + 0.30 * np.sin(u * 2.0 * np.pi * 57.0 + 1.3)
        + 0.15 * rng.normal(0.0, 1.0, (1, size))
    )
    root_ao = 0.78 + 0.28 * np.clip(v * 1.4, 0.0, 1.0)
    gray_mask = (rng.random((1, size)) < gray * 0.85).astype(np.float32)
    gray_rgb = np.array([192.0, 192.0, 196.0], dtype=np.float32)

    col = base[None, None, :] * (1.0 - gray_mask[:, :, None] * 0.85) + gray_rgb[None, None, :] * (gray_mask[:, :, None] * 0.85)
    col = col * root_ao[:, :, None] + stripes[:, :, None] * 10.0
    albedo = Image.fromarray(np.clip(col, 10, 245).astype(np.uint8), mode="RGB")

    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = np.clip(root_ao * 245, 140, 255).astype(np.uint8)
    orm_arr[:, :, 1] = 148
    orm_arr[:, :, 2] = 0
    return PBRMaterialTextures(name="Hair", albedo=albedo, orm=Image.fromarray(orm_arr, mode="RGB"))


def generate_textile_textures(
    mat_name: str,
    textile: GarmentTextile,
    seed: int = 42,
    size: int = 512,
    double_sided: bool = False,
) -> PBRMaterialTextures:
    """Procedural Indian Textile PBR Baker with customizable border width, pattern scale, and sheen."""
    rng = np.random.default_rng(seed)
    c1 = np.array(hex_to_rgb(textile.primary_color), dtype=np.float32)
    c2 = np.array(hex_to_rgb(textile.accent_color), dtype=np.float32)
    scale = float(textile.pattern_scale)
    bw = float(np.clip(textile.border_width, 0.02, 0.40))

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    weave = (np.sin(xx * size * 1.45) * 0.5 + np.sin(yy * size * 1.45) * 0.5) * 4.5

    albedo = np.broadcast_to(c1[None, None, :], (size, size, 3)).copy()
    roughness = np.full((size, size), 205.0, dtype=np.float32)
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
        roughness[:] = 155.0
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

    albedo_img = Image.fromarray(np.clip(albedo, 10, 250).astype(np.uint8), mode="RGB")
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
        double_sided=double_sided,
    )


def generate_solid_material(
    name: str, hex_color: str, roughness: float = 0.65, metallic: float = 0.0, size: int = 64
) -> PBRMaterialTextures:
    rgb = hex_to_rgb(hex_color)
    albedo = Image.new("RGB", (size, size), rgb)
    orm = Image.new("RGB", (size, size), (245, int(np.clip(roughness * 255, 20, 250)), int(np.clip(metallic * 255, 0, 255))))
    return PBRMaterialTextures(name=name, albedo=albedo, orm=orm)


def pack_orm_atlas(
    materials: Dict[str, PBRMaterialTextures], atlas_size: int = 1024
) -> Tuple[PBRMaterialTextures, Dict[str, Tuple[float, float, float, float]]]:
    names = list(materials.keys())
    n = len(names)
    grid = 2 if n <= 4 else (3 if n <= 9 else 4)
    tile = atlas_size // grid
    pad = max(2, tile // 64)
    inner = tile - 2 * pad

    atlas_albedo = Image.new("RGB", (atlas_size, atlas_size), (128, 128, 128))
    atlas_orm = Image.new("RGB", (atlas_size, atlas_size), (240, 200, 0))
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

        u0 = (x0 + pad) / float(atlas_size)
        v0 = (y0 + pad) / float(atlas_size)
        us = inner / float(atlas_size)
        vs = inner / float(atlas_size)
        uv_rects[mname] = (u0, v0, us, vs)

    any_ds = any(m.double_sided for m in materials.values())
    return (
        PBRMaterialTextures(name="Manas_Atlas", albedo=atlas_albedo, orm=atlas_orm, double_sided=any_ds),
        uv_rects,
    )
