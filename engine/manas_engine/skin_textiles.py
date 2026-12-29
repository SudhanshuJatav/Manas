"""Procedural Indian skin/face texture generator, Indian textile baker, and Godot ORM atlas packer."""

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


def compute_indian_skin_rgb(melanin: float, undertone: float) -> np.ndarray:
    """
    Physically inspired Indian skin tone curve (Fitzpatrick III -> VI).
    melanin: 0.0 (fair North/Kashmiri) -> 0.55 (wheatish/warm brown) -> 1.0 (deep rich brown)
    undertone: -1.0 (cool/olive) -> 0.0 (neutral) -> +1.0 (warm golden/terracotta)
    """
    m = float(np.clip(melanin, 0.0, 1.0))
    u = float(np.clip(undertone, -1.0, 1.0))

    # Multi-stop realistic South Asian skin ramp (RGB 0..255)
    stops = np.array([0.0, 0.28, 0.55, 0.78, 1.0], dtype=np.float32)
    colors = np.array(
        [
            [236, 198, 170],  # Fair warm ivory
            [212, 164, 126],  # Light wheatish
            [176, 123, 86],   # Medium Indian brown / wheatish-golden
            [128, 82, 54],    # Deep warm brown
            [82, 50, 34],     # Rich deep espresso brown
        ],
        dtype=np.float32,
    )
    rgb = np.array([np.interp(m, stops, colors[:, c]) for c in range(3)], dtype=np.float32)

    # Undertone shift: +u adds golden/warm ochre, -u adds olive/cool neutrality
    if u >= 0:
        rgb += np.array([10.0 * u, 6.0 * u, -8.0 * u], dtype=np.float32)
    else:
        rgb += np.array([4.0 * u, -2.0 * u, -6.0 * u], dtype=np.float32)

    return np.clip(rgb, 25, 248)


def generate_skin_textures(spec: CharacterSpec, size: int = 512) -> PBRMaterialTextures:
    """
    Generate MakeHuman-UV-aligned Indian skin albedo + ORM texture with:
    - Melanin + undertone base + subtle organic grain
    - Accurate eyebrows, lip color, subtle eye lash/socket shading
    - Optional bindi / tilak / vibhuti on forehead (u=0.815, v=0.517)
    - Optional stubble & aging accents
    """
    rng = np.random.default_rng(spec.seed + 101)
    base_rgb = compute_indian_skin_rgb(spec.skin.melanin, spec.skin.undertone)

    # Subtle micro-skin variation (keep stylized cleaner, mid-poly slightly richer)
    noise_amp = 3.0 if spec.style_mode == "stylized_lowpoly" else 6.0
    noise = rng.normal(0.0, noise_amp, (size, size, 1)).astype(np.float32)
    arr = np.clip(base_rgb[None, None, :] + noise, 15, 252).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    img = img.filter(ImageFilter.GaussianBlur(radius=1.0))

    draw = ImageDraw.Draw(img, "RGBA")

    def uv_px(u: float, v: float) -> Tuple[int, int]:
        return int(u * size), int(v * size)

    # Face UV notes (verified against MakeHuman hm08):
    # U runs forehead (0.78) -> chin (0.95); V runs left-to-right around center V=0.5168
    cx_face_v = 0.5168

    # 1. Subtle warm cheek & nose flush
    cheek_r = int(0.022 * size)
    flush_col = (
        int(min(255, base_rgb[0] * 1.05 + 14)),
        int(max(0, base_rgb[1] * 0.88)),
        int(max(0, base_rgb[2] * 0.84)),
        48,
    )
    for cv in (0.462, 0.572):
        px, py = uv_px(0.875, cv)
        draw.ellipse([px - cheek_r, py - cheek_r, px + cheek_r, py + cheek_r], fill=flush_col)

    # 2. Natural Indian lip tint around (u=0.898, v=0.517)
    lip_col = (
        int(np.clip(base_rgb[0] * 0.78 + 26, 40, 220)),
        int(np.clip(base_rgb[1] * 0.58 + 8, 25, 160)),
        int(np.clip(base_rgb[2] * 0.58 + 10, 25, 160)),
        175 if spec.body.gender < 0.45 else 115,
    )
    lx, ly = uv_px(0.898, cx_face_v)
    lrx, lry = int(0.0085 * size), int(0.022 * size)
    draw.ellipse([lx - lrx, ly - lry, lx + lrx, ly + lry], fill=lip_col)

    # 3. Expressive dark Indian eyebrows around (u=0.820, v=0.483 & 0.551)
    hair_rgb = hex_to_rgb(spec.hair.color)
    gray = float(spec.hair.graying)
    brow_rgb = (
        int(hair_rgb[0] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[1] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        int(hair_rgb[2] * (1 - 0.5 * gray) + 150 * 0.5 * gray),
        215,
    )
    brow_thickness = max(2, int((0.0055 if spec.body.gender > 0.5 else 0.0038) * size))
    # Left eyebrow
    p1 = uv_px(0.823, 0.502)
    p2 = uv_px(0.817, 0.484)
    p3 = uv_px(0.823, 0.464)
    draw.line([p1, p2, p3], fill=brow_rgb, width=brow_thickness, joint="curve")
    # Right eyebrow
    q1 = uv_px(0.823, 0.532)
    q2 = uv_px(0.817, 0.550)
    q3 = uv_px(0.823, 0.570)
    draw.line([q1, q2, q3], fill=brow_rgb, width=brow_thickness, joint="curve")

    # 4. Subtle eye lash / kajal accent around eye sockets (u=0.840, v=0.485 & 0.549)
    lash_alpha = 155 if spec.body.gender < 0.5 else 95
    lash_col = (24, 18, 16, lash_alpha)
    erx, ery = int(0.0065 * size), int(0.015 * size)
    for ev in (0.486, 0.548):
        ex, ey = uv_px(0.841, ev)
        draw.ellipse([ex - erx, ey - ery, ex + erx, ey + ery], outline=lash_col, width=max(1, int(0.0025 * size)))

    # 5. Stubble shadow if facial_hair == stubble or beard present
    if spec.hair.facial_hair in ("stubble", "trimmed_beard", "full_beard", "sikh_beard"):
        st_alpha = 70 if spec.hair.facial_hair == "stubble" else 48
        st_col = (hair_rgb[0], hair_rgb[1], hair_rgb[2], int(st_alpha * spec.hair.facial_hair_density))
        sx0, sy0 = uv_px(0.882, 0.452)
        sx1, sy1 = uv_px(0.955, 0.582)
        draw.ellipse([sx0, sy0, sx1, sy1], fill=st_col)

    # 6. Aging lines (under-eye & nasolabial)
    if spec.skin.face_aging > 0.3:
        age_a = int(np.clip((spec.skin.face_aging - 0.3) * 120, 0, 85))
        age_col = (int(base_rgb[0] * 0.65), int(base_rgb[1] * 0.60), int(base_rgb[2] * 0.58), age_a)
        for ev in (0.486, 0.548):
            ex, ey = uv_px(0.854, ev)
            draw.arc([ex - int(0.005 * size), ey - int(0.013 * size), ex + int(0.005 * size), ey + int(0.013 * size)], 0, 360, fill=age_col, width=max(1, size // 256))

    # Soften painted features slightly before crisp cultural decals
    img = img.filter(ImageFilter.GaussianBlur(radius=max(0.6, size / 700.0)))
    draw = ImageDraw.Draw(img, "RGBA")

    # 7. Crisp Bindi / Tilak / Vibhuti decal at forehead center (u=0.8154, v=0.5168)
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
        # Three horizontal sacred ash stripes across forehead (in MakeHuman UV, horizontal = along V!)
        half_len = max(4, int(0.016 * size))
        w_line = max(1, int(0.0022 * size))
        for du in (-0.0055, 0.0, 0.0055):
            ux, uy = uv_px(0.812 + du, cx_face_v)
            draw.line([(ux, uy - half_len), (ux, uy + half_len)], fill=(236, 232, 222, 220), width=w_line)

    # ORM map: R=AO (235), G=Roughness, B=Metallic (0)
    r_val = int(np.clip(spec.skin.roughness * 255, 70, 245))
    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = 240  # AO
    orm_arr[:, :, 1] = r_val  # Roughness
    orm_arr[:, :, 2] = 0  # Metallic
    orm_img = Image.fromarray(orm_arr, mode="RGB")

    return PBRMaterialTextures(name="Skin", albedo=img, orm=orm_img)


def generate_eye_textures(spec: CharacterSpec, size: int = 128) -> PBRMaterialTextures:
    """Clean expressive eye texture with sclera, iris, and pupil."""
    img = Image.new("RGB", (size, size), (242, 236, 228))
    draw = ImageDraw.Draw(img)
    iris_rgb = hex_to_rgb(spec.skin.eye_color)
    cx, cy = size // 2, size // 2
    r_iris = int(size * 0.24)
    r_pupil = int(size * 0.11)
    # Dark limbal ring
    draw.ellipse([cx - r_iris - 2, cy - r_iris - 2, cx + r_iris + 2, cy + r_iris + 2], fill=(28, 22, 18))
    draw.ellipse([cx - r_iris, cy - r_iris, cx + r_iris, cy + r_iris], fill=iris_rgb)
    draw.ellipse([cx - r_pupil, cy - r_pupil, cx + r_pupil, cy + r_pupil], fill=(12, 10, 10))
    # Subtle catchlight
    hl = max(2, size // 28)
    draw.ellipse([cx + r_pupil // 2, cy - r_pupil, cx + r_pupil // 2 + hl, cy - r_pupil + hl], fill=(250, 250, 255))

    orm = Image.new("RGB", (size, size), (255, 38, 0))  # glossy cornea
    return PBRMaterialTextures(name="Eyes", albedo=img, orm=orm)


def generate_hair_textures(spec: CharacterSpec, size: int = 256) -> PBRMaterialTextures:
    """Root-to-tip shaded hair texture with subtle strand striations & graying."""
    rng = np.random.default_rng(spec.seed + 303)
    base = np.array(hex_to_rgb(spec.hair.color), dtype=np.float32)
    gray = float(np.clip(spec.hair.graying, 0.0, 1.0))

    u = np.linspace(0, 1, size, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, dtype=np.float32)[:, None]

    # Strand streaks along V
    stripes = (
        0.55 * np.sin(u * 2.0 * np.pi * 24.0)
        + 0.30 * np.sin(u * 2.0 * np.pi * 57.0 + 1.3)
        + 0.15 * rng.normal(0.0, 1.0, (1, size))
    )
    # Root darkening -> mid sheen -> slight tip softness
    root_ao = 0.72 + 0.35 * np.clip(v * 1.4, 0.0, 1.0)
    # Salt-and-pepper graying strands
    gray_mask = (rng.random((1, size)) < gray * 0.85).astype(np.float32)
    gray_rgb = np.array([188.0, 188.0, 192.0], dtype=np.float32)

    col = base[None, None, :] * (1.0 - gray_mask[:, :, None] * 0.85) + gray_rgb[None, None, :] * (gray_mask[:, :, None] * 0.85)
    col = col * root_ao[:, :, None] + stripes[:, :, None] * 10.0
    albedo = Image.fromarray(np.clip(col, 8, 245).astype(np.uint8), mode="RGB")

    orm_arr = np.zeros((size, size, 3), dtype=np.uint8)
    orm_arr[:, :, 0] = np.clip(root_ao * 245, 130, 255).astype(np.uint8)
    orm_arr[:, :, 1] = 148  # natural oiled/healthy hair roughness
    orm_arr[:, :, 2] = 0
    return PBRMaterialTextures(name="Hair", albedo=albedo, orm=Image.fromarray(orm_arr, mode="RGB"))


def generate_textile_textures(
    mat_name: str,
    textile: GarmentTextile,
    seed: int = 42,
    size: int = 512,
    double_sided: bool = False,
) -> PBRMaterialTextures:
    """
    Procedural Indian Textile PBR Baker:
    Generates Albedo + ORM (with metallic gold zari borders, silk sheen, cotton weave,
    Madras checks, stripes, Jaipuri block prints, Bandhani dots, or denim twill).
    """
    rng = np.random.default_rng(seed)
    c1 = np.array(hex_to_rgb(textile.primary_color), dtype=np.float32)
    c2 = np.array(hex_to_rgb(textile.accent_color), dtype=np.float32)
    scale = float(textile.pattern_scale)

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    # Woven fabric micro-grain
    weave = (
        np.sin(xx * size * 1.45) * 0.5 + np.sin(yy * size * 1.45) * 0.5
    ) * 4.5

    albedo = np.broadcast_to(c1[None, None, :], (size, size, 3)).copy()
    roughness = np.full((size, size), 205.0, dtype=np.float32)  # cotton default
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
        # Woven silk/cotton body + ornate metallic zari border near bottom hem (yy > 0.80) and top edge (yy < 0.08)
        albedo += weave[:, :, None] * 0.7
        roughness[:] = 160.0
        border_band = (yy > 0.82) | (yy < 0.07)
        thin_stripe = ((yy > 0.78) & (yy < 0.805)) | ((yy > 0.08) & (yy < 0.095))
        # Diamond temple motif inside border band
        u_rep = (xx * 18.0 * scale) % 1.0
        v_rep = ((yy - 0.82) / 0.18) % 1.0
        diamond = (np.abs(u_rep - 0.5) + np.abs(v_rep - 0.5)) < 0.34
        zari_mask = thin_stripe | (border_band & diamond)
        border_bg = border_band & (~diamond)

        albedo[border_bg] = c1 * 0.65 + c2 * 0.35
        albedo[zari_mask] = c2
        roughness[zari_mask] = 72.0
        metallic[zari_mask] = 195.0

    elif pat == "madras_checks":
        # Classic South Indian lungi / gamcha multi-scale plaid checks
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
        # Rajasthani / Jaipuri floral diamond block print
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
        # Gujarati/Rajasthani Bandhani tie-dye dotted diamond grid
        u_rep = (xx * 12.0 * scale) % 1.0 - 0.5
        v_rep = (yy * 12.0 * scale) % 1.0 - 0.5
        r = np.sqrt(u_rep**2 + v_rep**2)
        ring = (r > 0.08) & (r < 0.16)
        dot = r <= 0.05
        albedo[ring] = c2
        albedo[dot] = np.array([245.0, 240.0, 225.0], dtype=np.float32)
        albedo += weave[:, :, None] * 0.6

    elif pat == "denim":
        twill = np.sin((xx * 1.0 + yy * 1.0) * size * 1.8) * 9.0
        fade = 1.0 + 0.12 * np.exp(-((xx - 0.5) ** 2) / 0.08)
        albedo = albedo * fade[:, :, None] + twill[:, :, None]
        roughness[:] = 222.0

    # Procedural fabric wear / subtle vertical folds & edge softening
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
    """
    Pack all character material textures into a single Godot-ready PBR Albedo + ORM atlas.
    Returns (atlas_material, uv_rects) where uv_rects[mat_name] = (u0, v0, u_scale, v_scale).
    """
    names = list(materials.keys())
    n = len(names)
    grid = 2 if n <= 4 else 3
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
        # Fill full tile first (bleed padding to prevent mipmap seam bleeding!)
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
