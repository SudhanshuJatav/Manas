"""Neutral archetype presets (role/wardrobe-based, zero regional labels) and expressive full-face/body randomizer."""

from __future__ import annotations

from typing import Dict
import numpy as np

from .schema import (
    BodyParams,
    CharacterSpec,
    ClothingParams,
    FaceParams,
    GarmentTextile,
    HairParams,
    SkinParams,
    StructureParams,
)

EVERYDAY_TOP_COLORS = [
    "#d97724", "#c94c38", "#2d5a7b", "#3f6e58", "#8f3b4a",
    "#d4a84f", "#5e4b7a", "#e8e0d0", "#4f6d8a", "#a85632",
    "#2e4057", "#6b705c", "#b56576", "#355070", "#7c3aed",
]
FESTIVE_COLORS = [
    "#b81d33", "#d97706", "#0f766e", "#6d28d9", "#c2410c",
    "#9d174d", "#1d4ed8", "#15803d", "#b45309", "#881337",
]
BOTTOM_COLORS = [
    "#ebe4d5", "#2b3a4a", "#3a3f47", "#4b3832", "#c8b89a",
    "#1f2937", "#5c4d3c", "#f3efe6", "#2c4257", "#6e2639",
]
GOLD_ACCENTS = ["#f2c94c", "#e5b84b", "#d99b26", "#f5d77f", "#c97a3a", "#e8d5b7"]
HAIR_COLORS = ["#120f0e", "#1a1412", "#221814", "#171311"]


def get_presets() -> Dict[str, CharacterSpec]:
    """Wardrobe & archetype presets with zero regionalistic naming."""
    return {
        "festive_kurta": CharacterSpec(
            name="Festive_Kurta",
            seed=101,
            body=BodyParams(gender=0.95, age=0.40, weight=0.50, muscle=0.58, height=0.58, shoulders=0.25),
            structure=StructureParams(basis_a=0.52, basis_b=0.34, basis_c=0.14),
            face=FaceParams(nose_depth=0.35, nose_bridge_curve=0.25, chin_prominence=0.3, cheekbones=0.2, smile=0.2),
            skin=SkinParams(melanin=0.48, undertone=0.32, bindi="none"),
            hair=HairParams(style="side_part", length=0.42, volume=0.60, color="#15110f", facial_hair="short_beard"),
            clothing=ClothingParams(
                top="kurta_long",
                top_neckline="mandarin_collar",
                top_hem_length=0.72,
                top_sleeve_length=0.92,
                top_ease=0.45,
                top_flare=0.35,
                top_textile=GarmentTextile(primary_color="#d97724", accent_color="#f2c94c", pattern="zari_border", border_width=0.15),
                bottom="pajama",
                bottom_ease=0.45,
                bottom_textile=GarmentTextile(primary_color="#f0eadc", accent_color="#d9c6a3", pattern="solid_cotton"),
                drape="none",
                footwear="mojari",
                footwear_color="#6b3e26",
            ),
        ),
        "classic_saree": CharacterSpec(
            name="Classic_Saree",
            seed=202,
            body=BodyParams(gender=0.04, age=0.38, weight=0.48, muscle=0.35, height=0.46, hips=0.25, waist=-0.2),
            structure=StructureParams(basis_a=0.40, basis_b=0.38, basis_c=0.22),
            face=FaceParams(eye_size=0.35, lip_fullness=0.35, cheekbones=0.3, face_roundness=0.15, smile=0.3),
            skin=SkinParams(melanin=0.64, undertone=0.30, bindi="round_maroon"),
            hair=HairParams(style="juda_gajra", length=0.75, volume=0.62, color="#120e0d", facial_hair="none"),
            clothing=ClothingParams(
                top="saree_blouse",
                top_neckline="scoop",
                top_neck_depth=0.55,
                top_hem_length=0.18,
                top_sleeve_length=0.36,
                top_ease=0.18,
                top_textile=GarmentTextile(primary_color="#0f5c52", accent_color="#f2c94c", pattern="zari_border", border_width=0.18),
                bottom="saree_skirt",
                bottom_waist_rise=0.55,
                bottom_length=0.98,
                bottom_ease=0.40,
                bottom_pleat_count=8,
                bottom_pleat_depth=0.65,
                bottom_textile=GarmentTextile(primary_color="#a3162b", accent_color="#f2c94c", pattern="zari_border", border_width=0.18),
                drape="saree_pallu_pleated",
                drape_width=0.58,
                drape_length=0.72,
                drape_textile=GarmentTextile(primary_color="#a3162b", accent_color="#f2c94c", pattern="zari_border", border_width=0.20),
                footwear="chappal",
                footwear_color="#5c3620",
            ),
        ),
        "office_everyday": CharacterSpec(
            name="Office_Everyday",
            seed=303,
            body=BodyParams(gender=0.95, age=0.68, weight=0.70, muscle=0.38, height=0.50, belly=0.62, waist=0.42),
            structure=StructureParams(basis_a=0.45, basis_b=0.38, basis_c=0.17),
            face=FaceParams(face_roundness=0.55, face_fat=0.50, nose_width=0.35, eye_bags=0.45, smile=0.15),
            skin=SkinParams(melanin=0.54, undertone=0.24, face_aging=0.60, glasses="rectangular", glasses_color="#2a2420"),
            hair=HairParams(style="receding", length=0.28, volume=0.45, color="#1c1918", graying=0.48, facial_hair="mustache_neat"),
            clothing=ClothingParams(
                top="collared_shirt",
                top_neckline="collared_open",
                top_hem_length=0.42,
                top_sleeve_length=0.42,
                top_ease=0.48,
                top_textile=GarmentTextile(primary_color="#5a7d9a", accent_color="#dbe7f0", pattern="stripes"),
                bottom="trousers",
                bottom_ease=0.45,
                bottom_textile=GarmentTextile(primary_color="#35383f", accent_color="#2c2d30", pattern="solid_cotton"),
                drape="none",
                footwear="formal_shoes",
                footwear_color="#2e2018",
            ),
        ),
        "turban_kurta": CharacterSpec(
            name="Turban_Kurta",
            seed=404,
            body=BodyParams(gender=0.98, age=0.44, weight=0.58, muscle=0.72, height=0.72, shoulders=0.42, chest_bust=0.3),
            structure=StructureParams(basis_a=0.58, basis_b=0.30, basis_c=0.12),
            face=FaceParams(nose_depth=0.45, nose_bridge_curve=0.35, chin_width=0.35, cheekbones=0.25, smile=0.25),
            skin=SkinParams(melanin=0.40, undertone=0.34),
            hair=HairParams(
                style="short_crop",
                color="#14100e",
                graying=0.06,
                facial_hair="sikh_beard",
                facial_hair_density=0.90,
                facial_hair_3d_volume=False,
                headwear="sikh_pagdi",
                headwear_color="#d9531e",
                headwear_accent="#1d2b44",
            ),
            clothing=ClothingParams(
                top="kurta_long",
                top_neckline="mandarin_collar",
                top_hem_length=0.70,
                top_sleeve_length=0.95,
                top_ease=0.48,
                top_textile=GarmentTextile(primary_color="#1d3557", accent_color="#e5b84b", pattern="solid_cotton"),
                bottom="pajama",
                bottom_ease=0.42,
                bottom_textile=GarmentTextile(primary_color="#f2ede4", accent_color="#d4c5a9", pattern="solid_cotton"),
                drape="none",
                footwear="mojari",
                footwear_color="#5c3317",
            ),
        ),
        "salwar_dupatta": CharacterSpec(
            name="Salwar_Dupatta",
            seed=505,
            body=BodyParams(gender=0.05, age=0.30, weight=0.42, muscle=0.38, height=0.50, hips=0.18),
            structure=StructureParams(basis_a=0.46, basis_b=0.40, basis_c=0.14),
            face=FaceParams(eye_size=0.30, cheekbones=0.35, face_diamond=0.35, lip_fullness=0.2, smile=0.35),
            skin=SkinParams(melanin=0.46, undertone=0.28, bindi="round_black"),
            hair=HairParams(style="braid_plait", length=0.72, volume=0.58, color="#15100e", facial_hair="none"),
            clothing=ClothingParams(
                top="kurta_long",
                top_neckline="v_neck",
                top_neck_depth=0.45,
                top_hem_length=0.74,
                top_sleeve_length=0.68,
                top_ease=0.40,
                top_flare=0.42,
                top_textile=GarmentTextile(primary_color="#d64560", accent_color="#f7d774", pattern="bandhani_dots"),
                bottom="salwar",
                bottom_ease=0.72,
                bottom_textile=GarmentTextile(primary_color="#f2c14e", accent_color="#d64560", pattern="solid_cotton"),
                drape="dupatta_shoulder",
                drape_width=0.50,
                drape_length=0.70,
                drape_textile=GarmentTextile(primary_color="#f2c14e", accent_color="#d64560", pattern="zari_border"),
                footwear="mojari",
                footwear_color="#8a3324",
            ),
        ),
        "traditional_lungi": CharacterSpec(
            name="Traditional_Lungi",
            seed=606,
            body=BodyParams(gender=0.95, age=0.50, weight=0.54, muscle=0.62, height=0.56, shoulders=0.22),
            structure=StructureParams(basis_a=0.34, basis_b=0.38, basis_c=0.28),
            face=FaceParams(nose_width=0.35, lip_fullness=0.30, chin_width=0.30, cheekbones=0.25, smile=0.1),
            skin=SkinParams(melanin=0.76, undertone=0.24, bindi="vibhuti"),
            hair=HairParams(style="curly_wavy", length=0.40, volume=0.68, color="#110e0d", graying=0.15, facial_hair="mustache_thick"),
            clothing=ClothingParams(
                top="collared_shirt",
                top_neckline="collared_open",
                top_hem_length=0.42,
                top_sleeve_length=0.40,
                top_ease=0.48,
                top_textile=GarmentTextile(primary_color="#f2eee4", accent_color="#d6cfc0", pattern="solid_cotton", wear=0.16),
                bottom="lungi",
                bottom_ease=0.55,
                bottom_textile=GarmentTextile(primary_color="#1d5c63", accent_color="#d97724", pattern="madras_checks", wear=0.12),
                drape="gamcha_shoulder",
                drape_textile=GarmentTextile(primary_color="#b83227", accent_color="#f5ecd7", pattern="madras_checks"),
                footwear="chappal",
                footwear_color="#382214",
            ),
        ),
        "urban_casual": CharacterSpec(
            name="Urban_Casual",
            seed=707,
            body=BodyParams(gender=0.12, age=0.26, weight=0.40, muscle=0.44, height=0.48),
            structure=StructureParams(basis_a=0.22, basis_b=0.70, basis_c=0.08),
            face=FaceParams(cheekbones=0.55, eye_epicanthus=0.65, eye_tilt=0.35, nose_width=0.15, nose_depth=-0.2, smile=0.3),
            skin=SkinParams(melanin=0.32, undertone=0.36),
            hair=HairParams(render_mode="layered_strands", style="medium_bob", length=0.58, volume=0.56, color="#141110"),
            clothing=ClothingParams(
                top="tshirt",
                top_neckline="round",
                top_hem_length=0.38,
                top_sleeve_length=0.38,
                top_ease=0.42,
                top_textile=GarmentTextile(primary_color="#2a5c55", accent_color="#e9c46a", pattern="block_print"),
                bottom="jeans",
                bottom_ease=0.30,
                bottom_textile=GarmentTextile(primary_color="#2b4263", accent_color="#5c7aa3", pattern="denim", wear=0.18),
                drape="none",
                footwear="sneakers",
                footwear_color="#e8e4dc",
            ),
        ),
        "elder_saree": CharacterSpec(
            name="Elder_Saree",
            seed=808,
            body=BodyParams(gender=0.05, age=0.84, weight=0.56, muscle=0.26, height=0.38, belly=0.30),
            structure=StructureParams(basis_a=0.40, basis_b=0.44, basis_c=0.16),
            face=FaceParams(face_roundness=0.45, eye_bags=0.65, nose_length=0.25, smile=0.35),
            skin=SkinParams(melanin=0.54, undertone=0.20, bindi="round_red", face_aging=0.85, glasses="round", glasses_color="#6b4f35"),
            hair=HairParams(style="juda_bun", length=0.62, volume=0.50, color="#262424", graying=0.82),
            clothing=ClothingParams(
                top="saree_blouse",
                top_neckline="boat_neck",
                top_hem_length=0.22,
                top_sleeve_length=0.52,
                top_ease=0.30,
                top_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                bottom="saree_skirt",
                bottom_ease=0.45,
                bottom_pleat_count=7,
                bottom_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                drape="saree_pallu_flowing",
                drape_width=0.68,
                drape_length=0.72,
                drape_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                footwear="chappal",
                footwear_color="#5c3a21",
            ),
        ),
        "festive_dhoti": CharacterSpec(
            name="Festive_Dhoti",
            seed=909,
            body=BodyParams(gender=0.95, age=0.54, weight=0.52, muscle=0.56, height=0.62, shoulders=0.30),
            structure=StructureParams(basis_a=0.50, basis_b=0.34, basis_c=0.16),
            face=FaceParams(nose_depth=0.40, nose_hump=0.35, cheekbones=0.40, chin_prominence=0.35),
            skin=SkinParams(melanin=0.58, undertone=0.42, bindi="tilak_saffron", face_aging=0.35),
            hair=HairParams(
                style="short_crop",
                color="#171210",
                graying=0.2,
                facial_hair="mustache_thick",
                facial_hair_density=0.92,
                headwear="rajasthani_pagdi",
                headwear_color="#e04f16",
                headwear_accent="#f5c542",
            ),
            clothing=ClothingParams(
                top="kurta_short",
                top_neckline="mandarin_collar",
                top_hem_length=0.50,
                top_sleeve_length=0.90,
                top_ease=0.50,
                top_textile=GarmentTextile(primary_color="#f4efe4", accent_color="#d97724", pattern="block_print"),
                bottom="dhoti",
                bottom_ease=0.60,
                bottom_pleat_count=6,
                bottom_textile=GarmentTextile(primary_color="#f5f0e6", accent_color="#e04f16", pattern="zari_border"),
                drape="shawl",
                drape_textile=GarmentTextile(primary_color="#9e1b32", accent_color="#f2c94c", pattern="bandhani_dots"),
                footwear="mojari",
                footwear_color="#80341a",
            ),
        ),
    }


def randomize_character(
    seed: int,
    style_mode: str = "semi_realistic_midpoly",
    shading_mode: str = "smooth",
    gender_ratio_male: float = 0.5,
    age_min: float = 0.22,
    age_max: float = 0.85,
    wardrobe_theme: str = "mixed",
    name_prefix: str = "Manas_Char",
) -> CharacterSpec:
    """
    Procedurally generate a diverse, authentic human character with STRONG facial variety
    and zero regional labels or stereotypes!
    """
    rng = np.random.default_rng(seed)

    is_male = bool(rng.random() < gender_ratio_male)
    gender = float(rng.uniform(0.82, 1.0) if is_male else rng.uniform(0.0, 0.18))
    age = float(rng.uniform(age_min, age_max))
    weight = float(np.clip(rng.normal(0.52 + 0.12 * max(0.0, age - 0.45), 0.18), 0.10, 0.94))
    muscle = float(np.clip(rng.normal(0.55 if is_male else 0.36, 0.18), 0.10, 0.92))
    height = float(np.clip(rng.normal(0.58 if is_male else 0.44, 0.16), 0.12, 0.94))
    belly = float(np.clip(rng.normal(0.28 * max(0.0, age - 0.35) + 0.32 * max(0.0, weight - 0.5), 0.16), 0.0, 0.88))

    # Smooth continuous Dirichlet sample across cranial structures — no regional buckets!
    raw_struct = rng.dirichlet([1.8, 1.8, 1.2])
    structure = StructureParams(
        basis_a=float(raw_struct[0]),
        basis_b=float(raw_struct[1]),
        basis_c=float(raw_struct[2]),
    )

    # Full continuous skin melanin & undertone spectrum
    melanin = float(np.clip(rng.uniform(0.18, 0.92), 0.12, 0.96))
    undertone = float(np.clip(rng.normal(0.25, 0.32), -0.60, 0.88))

    # STRONG facial diversity: every randomized character gets a genuinely distinct face!
    face_archetype = int(rng.integers(0, 5))
    face_round = float(rng.uniform(-0.85, 0.85))
    face_diam = float(rng.uniform(0.0, 0.75) if face_archetype in (2, 4) else rng.uniform(0.0, 0.2))
    face = FaceParams(
        face_width=float(rng.uniform(-0.75, 0.75)),
        face_height=float(rng.uniform(-0.65, 0.65)),
        face_roundness=face_round,
        face_diamond=face_diam,
        face_fat=float(np.clip((weight - 0.5) * 1.1 + rng.uniform(-0.35, 0.35), -0.8, 0.85)),
        cheekbones=float(rng.uniform(-0.70, 0.85)),
        cheek_fullness=float(rng.uniform(-0.4, 0.75)),
        chin_width=float(rng.uniform(-0.75, 0.75)),
        chin_height=float(rng.uniform(-0.65, 0.65)),
        chin_prominence=float(rng.uniform(-0.70, 0.75)),
        forehead_height=float(rng.uniform(-0.65, 0.65)),
        nose_width=float(rng.uniform(-0.75, 0.85)),
        nose_length=float(rng.uniform(-0.65, 0.75)),
        nose_depth=float(rng.uniform(-0.65, 0.80)),
        nose_bridge_curve=float(rng.uniform(-0.75, 0.80)),
        nose_hump=float(rng.uniform(0.0, 0.75) if rng.random() < 0.35 else 0.0),
        nose_tip_angle=float(rng.uniform(-0.70, 0.70)),
        eye_size=float(rng.uniform(-0.65, 0.75)),
        eye_epicanthus=float(rng.uniform(0.0, 0.85) if rng.random() < 0.28 else rng.uniform(0.0, 0.15)),
        eye_tilt=float(rng.uniform(-0.55, 0.65)),
        eye_bags=float(np.clip((age - 0.42) * 1.2 + rng.uniform(0.0, 0.2), 0.0, 0.85)),
        mouth_width=float(rng.uniform(-0.70, 0.70)),
        lip_fullness=float(rng.uniform(-0.65, 0.85)),
        smile=float(rng.uniform(-0.25, 0.55)),
    )

    graying = float(np.clip((age - 0.52) * 1.7 + rng.uniform(-0.1, 0.15), 0.0, 0.95))
    hair_color = str(rng.choice(HAIR_COLORS))
    hair_render = "stylized_solid" if style_mode == "stylized_lowpoly" else str(rng.choice(["stylized_solid", "layered_strands"]))

    headwear = "none"
    if is_male:
        if age > 0.62 and rng.random() < 0.38:
            h_style = str(rng.choice(["receding", "short_crop", "bald"], p=[0.55, 0.35, 0.10]))
        else:
            h_style = str(rng.choice(["short_crop", "side_part", "oiled_slick", "curly_wavy"]))
        fh_pool = ["none", "stubble", "mustache_neat", "mustache_thick", "goatee", "short_beard", "full_beard"]
        facial_hair = str(rng.choice(fh_pool, p=[0.20, 0.22, 0.16, 0.10, 0.08, 0.14, 0.10]))
        hw_roll = rng.random()
        if hw_roll < 0.10:
            headwear = "sikh_pagdi"
            facial_hair = "sikh_beard"
        elif hw_roll < 0.16 and wardrobe_theme in ("traditional_everyday", "festive", "casual_rural"):
            headwear = "rajasthani_pagdi"
        elif hw_roll < 0.22 and wardrobe_theme == "urban_modern" and age < 0.45:
            headwear = "baseball_cap"
        bindi = str(rng.choice(["none", "none", "none", "none", "tilak_saffron", "vibhuti"]))
    else:
        h_pool = ["braid_plait", "juda_bun", "juda_gajra", "long_straight", "medium_bob", "curly_wavy"]
        h_style = str(rng.choice(["juda_bun", "juda_gajra", "braid_plait"] if age > 0.60 else h_pool))
        facial_hair = "none"
        bindi = str(rng.choice(["none", "round_red", "round_maroon", "round_black", "long_red"], p=[0.30, 0.25, 0.20, 0.15, 0.10]))

    glasses = str(rng.choice(["none", "round", "rectangular", "aviator"], p=[0.74, 0.09, 0.12, 0.05]))

    # Coherent Wardrobe Selection
    palette = FESTIVE_COLORS if wardrobe_theme == "festive" else EVERYDAY_TOP_COLORS
    c_top = str(rng.choice(palette))
    c_acc = str(rng.choice(GOLD_ACCENTS))
    c_bot = str(rng.choice(BOTTOM_COLORS))

    theme = wardrobe_theme
    if theme == "mixed":
        theme = str(rng.choice(["urban_modern", "traditional_everyday", "festive", "casual_rural"], p=[0.35, 0.35, 0.15, 0.15]))

    drape = "none"
    drape_tex = GarmentTextile(primary_color=c_top, accent_color=c_acc, pattern="zari_border")
    top_neck = "round"
    top_hem = 0.68

    if is_male:
        if theme == "urban_modern":
            top = str(rng.choice(["tshirt", "collared_shirt"]))
            top_neck = "collared_open" if top == "collared_shirt" else str(rng.choice(["round", "v_neck"]))
            top_hem = 0.42
            bottom = str(rng.choice(["jeans", "trousers"]))
            top_pat = str(rng.choice(["solid_cotton", "stripes"]))
            bot_pat = "denim" if bottom == "jeans" else "solid_cotton"
            fw = str(rng.choice(["sneakers", "formal_shoes", "chappal"]))
        elif theme == "festive":
            top = str(rng.choice(["kurta_long", "sherwani", "nehru_jacket"]))
            top_neck = "mandarin_collar"
            top_hem = float(rng.uniform(0.65, 0.85))
            bottom = str(rng.choice(["pajama", "churidar", "dhoti"]))
            top_pat = str(rng.choice(["zari_border", "silk_sheen", "block_print"]))
            bot_pat = "solid_cotton" if bottom != "dhoti" else "zari_border"
            if rng.random() < 0.30:
                drape = "shawl"
            fw = "mojari"
        elif theme == "casual_rural":
            top = str(rng.choice(["kurta_short", "collared_shirt", "tshirt"]))
            top_neck = "collared_open" if top == "collared_shirt" else "mandarin_collar"
            top_hem = 0.48
            bottom = str(rng.choice(["dhoti", "lungi", "pajama"]))
            top_pat = str(rng.choice(["solid_cotton", "stripes"]))
            bot_pat = "madras_checks" if bottom == "lungi" else "solid_cotton"
            if rng.random() < 0.45:
                drape = "gamcha_shoulder"
                drape_tex = GarmentTextile(primary_color=str(rng.choice(["#b83227", "#d97724", "#1d5c63"])), accent_color="#f5ecd7", pattern="madras_checks")
            fw = str(rng.choice(["chappal", "barefoot"]))
        else:
            top = str(rng.choice(["kurta_long", "kurta_short", "collared_shirt"]))
            top_neck = "mandarin_collar" if "kurta" in top else "collared_open"
            top_hem = 0.70 if top == "kurta_long" else 0.46
            bottom = str(rng.choice(["pajama", "trousers", "dhoti"]))
            top_pat = str(rng.choice(["solid_cotton", "block_print", "stripes"]))
            bot_pat = "solid_cotton"
            fw = str(rng.choice(["chappal", "mojari"]))
    else:
        if theme == "urban_modern":
            top = str(rng.choice(["tshirt", "kurta_short", "collared_shirt"]))
            top_neck = str(rng.choice(["round", "v_neck", "boat_neck"]))
            top_hem = 0.45
            bottom = str(rng.choice(["jeans", "trousers", "churidar"]))
            top_pat = str(rng.choice(["solid_cotton", "block_print", "bandhani_dots"]))
            bot_pat = "denim" if bottom == "jeans" else "solid_cotton"
            fw = str(rng.choice(["sneakers", "chappal"]))
        else:
            if rng.random() < (0.62 if age > 0.42 else 0.42):
                top = "saree_blouse"
                top_neck = str(rng.choice(["scoop", "boat_neck", "round"]))
                top_hem = 0.20
                bottom = "saree_skirt"
                drape = str(rng.choice(["saree_pallu_pleated", "saree_pallu_flowing", "saree_pallu_front"]))
                saree_pat = str(rng.choice(["zari_border", "silk_sheen", "bandhani_dots", "block_print"]))
                top_pat = "zari_border"
                bot_pat = saree_pat
                c_bot = c_top
                c_top = str(rng.choice(FESTIVE_COLORS))
                drape_tex = GarmentTextile(primary_color=c_bot, accent_color=c_acc, pattern=saree_pat)
                fw = "chappal" if theme != "festive" else "mojari"
            else:
                top = "kurta_long"
                top_neck = str(rng.choice(["v_neck", "round", "mandarin_collar"]))
                top_hem = float(rng.uniform(0.66, 0.84))
                bottom = str(rng.choice(["salwar", "churidar", "pajama"]))
                drape = str(rng.choice(["dupatta_shoulder", "dupatta_neck"]))
                top_pat = str(rng.choice(["block_print", "bandhani_dots", "zari_border", "solid_cotton"]))
                bot_pat = "solid_cotton"
                drape_tex = GarmentTextile(primary_color=c_acc, accent_color=c_top, pattern="zari_border")
                fw = str(rng.choice(["chappal", "mojari"]))

    return CharacterSpec(
        name=f"{name_prefix}_{seed}",
        seed=seed,
        style_mode=style_mode,  # type: ignore
        shading_mode=shading_mode,  # type: ignore
        body=BodyParams(
            gender=gender,
            age=age,
            weight=weight,
            muscle=muscle,
            height=height,
            shoulders=float(rng.uniform(-0.30, 0.35)),
            waist=float(rng.uniform(-0.30, 0.35)),
            hips=float(rng.uniform(-0.25, 0.40)),
            belly=belly,
            chest_bust=float(rng.uniform(-0.25, 0.35)),
            arm_thickness=float(rng.uniform(-0.25, 0.30)),
            leg_thickness=float(rng.uniform(-0.25, 0.30)),
        ),
        structure=structure,
        face=face,
        skin=SkinParams(
            melanin=melanin,
            undertone=undertone,
            bindi=bindi,  # type: ignore
            face_aging=float(np.clip((age - 0.35) * 1.25, 0.0, 0.95)),
            glasses=glasses,  # type: ignore
        ),
        hair=HairParams(
            render_mode=hair_render,  # type: ignore
            style=h_style,  # type: ignore
            length=float(rng.uniform(0.32, 0.85)),
            volume=float(rng.uniform(0.42, 0.78)),
            color=hair_color,
            graying=graying,
            facial_hair=facial_hair,  # type: ignore
            facial_hair_density=float(rng.uniform(0.55, 0.95)),
            facial_hair_3d_volume=False,
            headwear=headwear,  # type: ignore
            headwear_color=str(rng.choice(FESTIVE_COLORS)),
            headwear_accent=c_acc,
        ),
        clothing=ClothingParams(
            top=top,  # type: ignore
            top_neckline=top_neck,  # type: ignore
            top_hem_length=top_hem,
            top_sleeve_length=float(rng.uniform(0.35, 0.95)),
            top_ease=float(rng.uniform(0.30, 0.65)),
            top_flare=float(rng.uniform(0.20, 0.55)),
            top_textile=GarmentTextile(primary_color=c_top, accent_color=c_acc, pattern=top_pat, wear=0.14 if theme == "casual_rural" else 0.07),  # type: ignore
            bottom=bottom,  # type: ignore
            bottom_ease=float(rng.uniform(0.35, 0.68)),
            bottom_pleat_count=int(rng.integers(5, 11)),
            bottom_textile=GarmentTextile(primary_color=c_bot, accent_color=c_acc, pattern=bot_pat, wear=0.14 if theme == "casual_rural" else 0.07),  # type: ignore
            drape=drape,  # type: ignore
            drape_textile=drape_tex,
            footwear=fw,  # type: ignore
            footwear_color=str(rng.choice(["#4a2e1b", "#29221e", "#6b3e26", "#dedad2"])),
        ),
    )


def randomize_filtered(filters) -> CharacterSpec:
    """
    Smart Filtered Randomizer: lets users lock/include/exclude any attribute!
    E.g., randomize ONLY female faces & hairstyles while keeping the exact outfit & footwear!
    """
    base = filters.current_spec.model_copy(deep=True) if filters.current_spec is not None else CharacterSpec()

    # Determine gender target
    if filters.gender_mode == "female":
        g_ratio = 0.0
    elif filters.gender_mode == "male":
        g_ratio = 1.0
    elif filters.gender_mode == "keep":
        g_ratio = 1.0 if base.body.gender >= 0.5 else 0.0
    else:
        g_ratio = 0.5

    candidate = randomize_character(
        seed=filters.seed,
        style_mode=base.style_mode,
        shading_mode=base.shading_mode,
        gender_ratio_male=g_ratio,
        age_min=min(filters.age_min, filters.age_max),
        age_max=max(filters.age_min, filters.age_max),
        wardrobe_theme=filters.wardrobe_theme,
    )

    out = base.model_copy(deep=True)
    out.seed = filters.seed

    # Apply gender strictly if not keeping current
    if filters.gender_mode == "female":
        out.body.gender = float(np.clip(candidate.body.gender, 0.0, 0.12))
    elif filters.gender_mode == "male":
        out.body.gender = float(np.clip(candidate.body.gender, 0.88, 1.0))
    elif filters.gender_mode == "any":
        out.body.gender = candidate.body.gender

    if filters.randomize_body:
        keep_gender = out.body.gender
        out.body = candidate.body.model_copy(deep=True)
        out.body.gender = keep_gender
        out.structure = candidate.structure.model_copy(deep=True)
    else:
        out.body.age = float(np.clip(candidate.body.age, min(filters.age_min, filters.age_max), max(filters.age_min, filters.age_max)))

    if filters.randomize_face:
        out.face = candidate.face.model_copy(deep=True)

    if filters.randomize_skin:
        m_lo = min(filters.melanin_min, filters.melanin_max)
        m_hi = max(filters.melanin_min, filters.melanin_max)
        rng = np.random.default_rng(filters.seed + 707)
        out.skin.melanin = float(rng.uniform(m_lo, m_hi))
        out.skin.undertone = candidate.skin.undertone
        out.skin.eye_color = candidate.skin.eye_color
        out.skin.bindi = candidate.skin.bindi if out.body.gender < 0.5 else "none"
        out.skin.face_aging = float(np.clip((out.body.age - 0.35) * 1.25, 0.0, 0.95))

    if filters.glasses_mode == "exclude":
        out.skin.glasses = "none"
    elif filters.glasses_mode == "allow":
        out.skin.glasses = candidate.skin.glasses

    if filters.randomize_hair:
        rng_h = np.random.default_rng(filters.seed + 808)
        fem_hairs = ["medium_bob", "blunt_bob", "stylized_bob", "long_straight", "long_wavy", "braid_plait", "juda_bun", "juda_gajra"]
        masc_hairs = ["short_crop", "side_part", "parted_swept", "oiled_slick", "curly_wavy", "receding"]
        out.hair.style = str(rng_h.choice(masc_hairs if out.body.gender >= 0.5 else fem_hairs))  # type: ignore
        out.hair.length = candidate.hair.length
        out.hair.volume = candidate.hair.volume
        out.hair.color = candidate.hair.color
        out.hair.graying = candidate.hair.graying
        out.hair.hair_custom_mhclo = None

    if filters.facial_hair_mode == "exclude":
        out.hair.facial_hair = "none"
    elif filters.facial_hair_mode == "auto":
        out.hair.facial_hair = candidate.hair.facial_hair if out.body.gender >= 0.5 else "none"

    if filters.headwear_mode == "exclude":
        out.hair.headwear = "none"
    elif filters.headwear_mode == "allow":
        out.hair.headwear = candidate.hair.headwear
        out.hair.headwear_color = candidate.hair.headwear_color
        out.hair.headwear_accent = candidate.hair.headwear_accent

    c_src = getattr(filters, "clothing_source", "saved_only")
    if filters.randomize_clothing and c_src == "saved_only":
        # User-made clothing ONLY: pick strictly from the user's Saved Wardrobe Library (or stay undressed with modesty cover)!
        from .server import load_saved_wardrobe_items

        saved_pool = load_saved_wardrobe_items()
        allowed_names = set(getattr(filters, "saved_wardrobe_names", []) or [])
        if allowed_names:
            saved_pool = [it for it in saved_pool if it.get("name") in allowed_names]
        if saved_pool:
            rng_w = np.random.default_rng(filters.seed + 909)
            picked = saved_pool[int(rng_w.integers(0, len(saved_pool)))]
            picked_cloth = ClothingParams.model_validate(picked.get("clothing", {}))
            slot = picked.get("slot", "full_outfit")
            if slot == "full_outfit":
                out.clothing = picked_cloth
            elif slot == "top":
                out.clothing.top = picked_cloth.top
                out.clothing.top_custom_mhclo = picked_cloth.top_custom_mhclo
                out.clothing.top_textile = picked_cloth.top_textile
            elif slot == "bottom":
                out.clothing.bottom = picked_cloth.bottom
                out.clothing.bottom_custom_mhclo = picked_cloth.bottom_custom_mhclo
                out.clothing.bottom_textile = picked_cloth.bottom_textile
            elif slot == "drape":
                out.clothing.drape = picked_cloth.drape
                out.clothing.drape_custom_mhclo = picked_cloth.drape_custom_mhclo
                out.clothing.drape_textile = picked_cloth.drape_textile
            elif slot == "footwear":
                out.clothing.footwear = picked_cloth.footwear
                out.clothing.footwear_custom_mhclo = picked_cloth.footwear_custom_mhclo
                out.clothing.footwear_color = picked_cloth.footwear_color
        # If no user-made garments exist, keep current clean/undressed outfit (NEVER inject procedural clothing!)
    elif filters.randomize_clothing and c_src == "procedural":
        keep_fw = (out.clothing.footwear, out.clothing.footwear_color, out.clothing.footwear_accent, out.clothing.footwear_custom_mhclo)
        out.clothing = candidate.clothing.model_copy(deep=True)
        if not filters.randomize_footwear:
            (
                out.clothing.footwear,
                out.clothing.footwear_color,
                out.clothing.footwear_accent,
                out.clothing.footwear_custom_mhclo,
            ) = keep_fw
    elif filters.randomize_footwear and c_src == "procedural":
        out.clothing.footwear = candidate.clothing.footwear
        out.clothing.footwear_color = candidate.clothing.footwear_color
        out.clothing.footwear_custom_mhclo = None

    # Keep user's export settings & custom animations intact!
    out.export = base.export.model_copy(deep=True)
    out.name = f"Manas_{'F' if out.body.gender < 0.5 else 'M'}_{filters.seed}"
    return out


# Backward-compat alias
randomize_indian_character = randomize_character
