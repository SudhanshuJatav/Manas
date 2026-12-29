"""Curated Indian character presets and demographically authentic procedural character randomizer."""

from __future__ import annotations

from typing import Dict, List
import numpy as np

from .schema import (
    BodyParams,
    CharacterSpec,
    ClothingParams,
    EthnicityParams,
    FaceParams,
    GarmentTextile,
    HairParams,
    RegionPreset,
    SkinParams,
)

# Authentic curated Indian color palettes (everyday muted vs vibrant festive)
EVERYDAY_TOP_COLORS = [
    "#d97724", "#c94c38", "#2d5a7b", "#3f6e58", "#8f3b4a",
    "#d4a84f", "#5e4b7a", "#e8e0d0", "#4f6d8a", "#a85632",
    "#2e4057", "#6b705c", "#b56576", "#355070",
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
    """Curated culturally rich Indian presets spanning regions, ages, builds, and wardrobes."""
    return {
        "arjun_kurta": CharacterSpec(
            name="Arjun_Kurta",
            seed=101,
            body=BodyParams(gender=0.95, age=0.42, weight=0.52, muscle=0.58, height=0.62, shoulders=0.25),
            ethnicity=EthnicityParams(region="north_indian"),
            face=FaceParams(nose_depth=0.25, nose_bridge_curve=0.2, chin_prominence=0.2, smile=0.2),
            skin=SkinParams(melanin=0.46, undertone=0.35, bindi="none"),
            hair=HairParams(style="side_part", length=0.35, volume=0.55, color="#16110e", facial_hair="trimmed_beard"),
            clothing=ClothingParams(
                top="kurta_long",
                top_sleeve_length=0.92,
                top_ease=0.5,
                top_textile=GarmentTextile(primary_color="#d97724", accent_color="#f2c94c", pattern="zari_border"),
                bottom="pajama",
                bottom_ease=0.55,
                bottom_textile=GarmentTextile(primary_color="#f0eadc", accent_color="#d9c6a3", pattern="solid_cotton"),
                drape="none",
                footwear="mojari",
                footwear_color="#6b3e26",
            ),
        ),
        "meera_saree": CharacterSpec(
            name="Meera_Saree",
            seed=202,
            body=BodyParams(gender=0.05, age=0.38, weight=0.48, muscle=0.35, height=0.45, hips=0.25, waist=-0.2),
            ethnicity=EthnicityParams(region="south_indian"),
            face=FaceParams(eye_size=0.25, lip_fullness=0.25, cheekbones=0.2, smile=0.3),
            skin=SkinParams(melanin=0.68, undertone=0.30, bindi="round_maroon"),
            hair=HairParams(style="juda_gajra", length=0.75, volume=0.6, color="#120e0d", facial_hair="none"),
            clothing=ClothingParams(
                top="saree_blouse",
                top_sleeve_length=0.38,
                top_ease=0.2,
                top_textile=GarmentTextile(primary_color="#0f5c52", accent_color="#f2c94c", pattern="zari_border"),
                bottom="saree_skirt",
                bottom_ease=0.45,
                bottom_textile=GarmentTextile(primary_color="#a3162b", accent_color="#f2c94c", pattern="zari_border"),
                drape="saree_pallu",
                drape_textile=GarmentTextile(primary_color="#a3162b", accent_color="#f2c94c", pattern="zari_border"),
                footwear="chappal",
                footwear_color="#5c3620",
            ),
        ),
        "sharma_uncle": CharacterSpec(
            name="Sharma_Uncle",
            seed=303,
            body=BodyParams(gender=0.95, age=0.74, weight=0.72, muscle=0.35, height=0.48, belly=0.68, waist=0.45),
            ethnicity=EthnicityParams(region="central_indian"),
            face=FaceParams(face_roundness=0.45, face_fat=0.45, nose_width=0.2, eye_bags=0.45, smile=0.15),
            skin=SkinParams(melanin=0.52, undertone=0.25, face_aging=0.65, glasses="rectangular", glasses_color="#2a2420"),
            hair=HairParams(style="receding_uncle", length=0.25, volume=0.35, color="#1c1918", graying=0.55, facial_hair="chevron_mustache"),
            clothing=ClothingParams(
                top="collared_shirt",
                top_sleeve_length=0.42,
                top_ease=0.55,
                top_textile=GarmentTextile(primary_color="#5a7d9a", accent_color="#dbe7f0", pattern="stripes"),
                bottom="trousers",
                bottom_ease=0.5,
                bottom_textile=GarmentTextile(primary_color="#3b3c40", accent_color="#2c2d30", pattern="solid_cotton"),
                drape="none",
                footwear="chappal",
                footwear_color="#3d2516",
            ),
        ),
        "harpreet_sardar": CharacterSpec(
            name="Harpreet_Sardar",
            seed=404,
            body=BodyParams(gender=0.98, age=0.46, weight=0.62, muscle=0.72, height=0.76, shoulders=0.45, chest_bust=0.3),
            ethnicity=EthnicityParams(region="north_indian"),
            face=FaceParams(nose_depth=0.35, nose_bridge_curve=0.3, chin_width=0.25, smile=0.25),
            skin=SkinParams(melanin=0.38, undertone=0.35),
            hair=HairParams(
                style="short_crop",
                color="#14100e",
                graying=0.08,
                facial_hair="sikh_beard",
                facial_hair_density=0.9,
                headwear="sikh_pagdi",
                headwear_color="#d9531e",
                headwear_accent="#f2c94c",
            ),
            clothing=ClothingParams(
                top="kurta_long",
                top_sleeve_length=0.95,
                top_ease=0.5,
                top_textile=GarmentTextile(primary_color="#1d3557", accent_color="#e5b84b", pattern="solid_cotton"),
                bottom="pajama",
                bottom_ease=0.45,
                bottom_textile=GarmentTextile(primary_color="#f2ede4", accent_color="#d4c5a9", pattern="solid_cotton"),
                drape="none",
                footwear="mojari",
                footwear_color="#5c3317",
            ),
        ),
        "ananya_salwar": CharacterSpec(
            name="Ananya_Salwar",
            seed=505,
            body=BodyParams(gender=0.05, age=0.32, weight=0.42, muscle=0.38, height=0.50, hips=0.15),
            ethnicity=EthnicityParams(region="west_indian"),
            face=FaceParams(eye_size=0.2, cheekbones=0.15, smile=0.35),
            skin=SkinParams(melanin=0.48, undertone=0.30, bindi="round_black"),
            hair=HairParams(style="braid_plait", length=0.72, volume=0.55, color="#15100e", facial_hair="none"),
            clothing=ClothingParams(
                top="kurta_long",
                top_sleeve_length=0.68,
                top_ease=0.4,
                top_textile=GarmentTextile(primary_color="#d64560", accent_color="#f7d774", pattern="bandhani_dots"),
                bottom="salwar",
                bottom_ease=0.75,
                bottom_textile=GarmentTextile(primary_color="#f2c14e", accent_color="#d64560", pattern="solid_cotton"),
                drape="dupatta_shoulder",
                drape_textile=GarmentTextile(primary_color="#f2c14e", accent_color="#d64560", pattern="zari_border"),
                footwear="mojari",
                footwear_color="#8a3324",
            ),
        ),
        "karthik_lungi": CharacterSpec(
            name="Karthik_Lungi",
            seed=606,
            body=BodyParams(gender=0.95, age=0.52, weight=0.55, muscle=0.62, height=0.56, shoulders=0.2),
            ethnicity=EthnicityParams(region="south_indian"),
            face=FaceParams(nose_width=0.25, lip_fullness=0.2, jaw_width=0.0, chin_width=0.2, smile=0.1),
            skin=SkinParams(melanin=0.78, undertone=0.25, bindi="vibhuti"),
            hair=HairParams(style="curly_wavy", length=0.38, volume=0.65, color="#110e0d", graying=0.15, facial_hair="handlebar_mustache"),
            clothing=ClothingParams(
                top="collared_shirt",
                top_sleeve_length=0.40,
                top_ease=0.5,
                top_textile=GarmentTextile(primary_color="#f2eee4", accent_color="#d6cfc0", pattern="solid_cotton", wear=0.2),
                bottom="lungi",
                bottom_ease=0.6,
                bottom_textile=GarmentTextile(primary_color="#1d5c63", accent_color="#d97724", pattern="madras_checks", wear=0.15),
                drape="gamcha_shoulder",
                drape_textile=GarmentTextile(primary_color="#b83227", accent_color="#f5ecd7", pattern="madras_checks"),
                footwear="chappal",
                footwear_color="#382214",
            ),
        ),
        "tashi_northeast": CharacterSpec(
            name="Tashi_Northeast",
            seed=707,
            body=BodyParams(gender=0.15, age=0.28, weight=0.40, muscle=0.45, height=0.48),
            ethnicity=EthnicityParams(region="northeast_indian"),
            face=FaceParams(cheekbones=0.45, eye_epicanthus=0.65, eye_tilt=0.25, nose_width=0.1, nose_depth=-0.15, smile=0.3),
            skin=SkinParams(melanin=0.30, undertone=0.40),
            hair=HairParams(render_mode="layered_strands", style="medium_bob", length=0.55, volume=0.5, color="#141110"),
            clothing=ClothingParams(
                top="tshirt",
                top_sleeve_length=0.40,
                top_ease=0.45,
                top_textile=GarmentTextile(primary_color="#2a5c55", accent_color="#e9c46a", pattern="block_print"),
                bottom="jeans",
                bottom_ease=0.35,
                bottom_textile=GarmentTextile(primary_color="#2b4263", accent_color="#5c7aa3", pattern="denim", wear=0.2),
                drape="none",
                footwear="sneakers",
                footwear_color="#e8e4dc",
            ),
        ),
        "devika_elder": CharacterSpec(
            name="Devika_Dadi",
            seed=808,
            body=BodyParams(gender=0.05, age=0.86, weight=0.58, muscle=0.25, height=0.34, belly=0.32),
            ethnicity=EthnicityParams(region="east_indian"),
            face=FaceParams(face_roundness=0.35, eye_bags=0.65, smile=0.35),
            skin=SkinParams(melanin=0.54, undertone=0.20, bindi="round_red", face_aging=0.85, glasses="round", glasses_color="#6b4f35"),
            hair=HairParams(style="juda_bun", length=0.6, volume=0.42, color="#262424", graying=0.82),
            clothing=ClothingParams(
                top="saree_blouse",
                top_sleeve_length=0.50,
                top_ease=0.35,
                top_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                bottom="saree_skirt",
                bottom_ease=0.5,
                bottom_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                drape="saree_pallu",
                drape_textile=GarmentTextile(primary_color="#f5efe6", accent_color="#b81d33", pattern="zari_border"),
                footwear="chappal",
                footwear_color="#5c3a21",
            ),
        ),
        "vikram_rajasthani": CharacterSpec(
            name="Vikram_Rajasthani",
            seed=909,
            body=BodyParams(gender=0.95, age=0.56, weight=0.52, muscle=0.58, height=0.64, shoulders=0.3),
            ethnicity=EthnicityParams(region="west_indian"),
            face=FaceParams(nose_depth=0.3, nose_bridge_curve=0.35, cheekbones=0.3, chin_prominence=0.25),
            skin=SkinParams(melanin=0.58, undertone=0.45, bindi="tilak_saffron", face_aging=0.35),
            hair=HairParams(
                style="short_crop",
                color="#171210",
                graying=0.2,
                facial_hair="handlebar_mustache",
                facial_hair_density=0.95,
                headwear="rajasthani_pagdi",
                headwear_color="#e04f16",
                headwear_accent="#f5c542",
            ),
            clothing=ClothingParams(
                top="kurta_short",
                top_sleeve_length=0.90,
                top_ease=0.55,
                top_textile=GarmentTextile(primary_color="#f4efe4", accent_color="#d97724", pattern="block_print"),
                bottom="dhoti",
                bottom_ease=0.65,
                bottom_textile=GarmentTextile(primary_color="#f5f0e6", accent_color="#e04f16", pattern="zari_border"),
                drape="shawl",
                drape_textile=GarmentTextile(primary_color="#9e1b32", accent_color="#f2c94c", pattern="bandhani_dots"),
                footwear="mojari",
                footwear_color="#80341a",
            ),
        ),
    }


def randomize_indian_character(
    seed: int,
    style_mode: str = "semi_realistic_midpoly",
    shading_mode: str = "smooth",
    gender_ratio_male: float = 0.5,
    age_min: float = 0.22,
    age_max: float = 0.85,
    wardrobe_theme: str = "mixed_indian",
    regions: List[RegionPreset] | None = None,
    name_prefix: str = "Manas_NPC",
) -> CharacterSpec:
    """Procedurally generate a coherent, authentic Indian character from a deterministic seed."""
    rng = np.random.default_rng(seed)
    reg_pool: List[RegionPreset] = regions or [
        "north_indian", "south_indian", "east_indian",
        "west_indian", "northeast_indian", "central_indian",
    ]
    region: RegionPreset = str(rng.choice(reg_pool))  # type: ignore

    is_male = bool(rng.random() < gender_ratio_male)
    gender = float(rng.uniform(0.82, 1.0) if is_male else rng.uniform(0.0, 0.18))
    age = float(rng.uniform(age_min, age_max))
    weight = float(np.clip(rng.normal(0.52 + 0.12 * max(0.0, age - 0.45), 0.16), 0.12, 0.92))
    muscle = float(np.clip(rng.normal(0.55 if is_male else 0.36, 0.16), 0.10, 0.90))
    height = float(np.clip(rng.normal(0.58 if is_male else 0.44, 0.14), 0.15, 0.92))
    belly = float(np.clip(rng.normal(0.28 * max(0.0, age - 0.35) + 0.3 * max(0.0, weight - 0.5), 0.15), 0.0, 0.85))

    # Regionally authentic melanin distribution (wide realistic overlap across India)
    mel_centers = {
        "north_indian": 0.40,
        "west_indian": 0.50,
        "central_indian": 0.55,
        "east_indian": 0.54,
        "south_indian": 0.72,
        "northeast_indian": 0.32,
        "custom": 0.55,
    }
    melanin = float(np.clip(rng.normal(mel_centers[region], 0.14), 0.14, 0.95))
    undertone = float(np.clip(rng.normal(0.28, 0.25), -0.45, 0.85))

    # Facial traits modulated by region
    epicanthus = float(rng.uniform(0.4, 0.85) if region == "northeast_indian" else rng.uniform(0.0, 0.15))
    face = FaceParams(
        face_width=float(rng.uniform(-0.35, 0.35)),
        face_roundness=float(rng.uniform(-0.35, 0.45)),
        face_fat=float(np.clip((weight - 0.5) * 0.9 + rng.uniform(-0.15, 0.15), -0.6, 0.7)),
        cheekbones=float(rng.uniform(0.1, 0.55) if region == "northeast_indian" else rng.uniform(-0.25, 0.35)),
        chin_width=float(rng.uniform(-0.3, 0.35)),
        chin_prominence=float(rng.uniform(-0.25, 0.3)),
        forehead_height=float(rng.uniform(-0.25, 0.25)),
        nose_width=float(rng.uniform(-0.25, 0.40)),
        nose_length=float(rng.uniform(-0.25, 0.30)),
        nose_depth=float(rng.uniform(-0.2, 0.38)),
        nose_bridge_curve=float(rng.uniform(-0.25, 0.35)),
        nose_tip_angle=float(rng.uniform(-0.25, 0.25)),
        eye_size=float(rng.uniform(-0.2, 0.35)),
        eye_epicanthus=epicanthus,
        eye_tilt=float(rng.uniform(-0.15, 0.30)),
        eye_bags=float(np.clip((age - 0.45) * 1.1, 0.0, 0.75)),
        mouth_width=float(rng.uniform(-0.25, 0.25)),
        lip_fullness=float(rng.uniform(-0.15, 0.40)),
        smile=float(rng.uniform(-0.1, 0.4)),
    )

    graying = float(np.clip((age - 0.52) * 1.7 + rng.uniform(-0.1, 0.15), 0.0, 0.95))
    hair_color = str(rng.choice(HAIR_COLORS))
    hair_render = "stylized_solid" if style_mode == "stylized_lowpoly" else str(rng.choice(["stylized_solid", "layered_strands"]))

    # Hair, facial hair, headwear, bindi, glasses
    headwear = "none"
    if is_male:
        if age > 0.58 and rng.random() < 0.45:
            h_style = str(rng.choice(["receding_uncle", "short_crop", "bald"]))
        else:
            h_style = str(rng.choice(["short_crop", "side_part", "oiled_slick", "curly_wavy"]))
        fh_pool = ["none", "stubble", "chevron_mustache", "trimmed_beard", "full_beard", "handlebar_mustache"]
        facial_hair = str(rng.choice(fh_pool, p=[0.22, 0.22, 0.22, 0.16, 0.10, 0.08]))
        if region == "north_indian" and rng.random() < 0.22:
            headwear = "sikh_pagdi"
            facial_hair = "sikh_beard"
        elif region == "west_indian" and wardrobe_theme in ("traditional_everyday", "festive", "rural_village") and rng.random() < 0.25:
            headwear = "rajasthani_pagdi"
        elif wardrobe_theme == "rural_village" and age > 0.55 and rng.random() < 0.22:
            headwear = "gandhi_topi"
        elif wardrobe_theme == "urban_modern" and age < 0.45 and rng.random() < 0.15:
            headwear = "baseball_cap"
        bindi = str(rng.choice(["none", "none", "none", "tilak_saffron", "vibhuti"])) if region != "northeast_indian" else "none"
    else:
        h_pool = ["braid_plait", "juda_bun", "juda_gajra", "long_straight", "medium_bob", "curly_wavy"]
        if age > 0.60:
            h_style = str(rng.choice(["juda_bun", "juda_gajra", "braid_plait"]))
        else:
            h_style = str(rng.choice(h_pool))
        facial_hair = "none"
        bindi = str(rng.choice(["none", "round_red", "round_maroon", "round_black", "long_red"], p=[0.30, 0.25, 0.20, 0.15, 0.10]))

    glasses = str(rng.choice(["none", "round", "rectangular", "aviator"], p=[0.74, 0.09, 0.12, 0.05]))

    # Coherent Wardrobe Selection
    palette = FESTIVE_COLORS if wardrobe_theme == "festive" else EVERYDAY_TOP_COLORS
    c_top = str(rng.choice(palette))
    c_acc = str(rng.choice(GOLD_ACCENTS))
    c_bot = str(rng.choice(BOTTOM_COLORS))

    theme = wardrobe_theme
    if theme == "mixed_indian":
        theme = str(rng.choice(["urban_modern", "traditional_everyday", "festive", "rural_village"], p=[0.35, 0.35, 0.15, 0.15]))

    drape = "none"
    drape_tex = GarmentTextile(primary_color=c_top, accent_color=c_acc, pattern="zari_border")

    if is_male:
        if theme == "urban_modern":
            top = str(rng.choice(["tshirt", "collared_shirt"]))
            bottom = str(rng.choice(["jeans", "trousers"]))
            top_pat = str(rng.choice(["solid_cotton", "stripes"]))
            bot_pat = "denim" if bottom == "jeans" else "solid_cotton"
            fw = str(rng.choice(["sneakers", "formal_shoes", "chappal"]))
        elif theme == "festive":
            top = str(rng.choice(["kurta_long", "sherwani", "nehru_jacket"]))
            bottom = str(rng.choice(["pajama", "churidar", "dhoti"]))
            top_pat = str(rng.choice(["zari_border", "silk_sheen", "block_print"]))
            bot_pat = "solid_cotton" if bottom != "dhoti" else "zari_border"
            if rng.random() < 0.35:
                drape = "shawl"
            fw = "mojari"
        elif theme == "rural_village":
            top = str(rng.choice(["kurta_short", "collared_shirt", "tshirt"]))
            bottom = str(rng.choice(["dhoti", "lungi", "pajama"]))
            top_pat = str(rng.choice(["solid_cotton", "stripes"]))
            bot_pat = "madras_checks" if bottom == "lungi" else "solid_cotton"
            if rng.random() < 0.5:
                drape = "gamcha_shoulder"
                drape_tex = GarmentTextile(primary_color=str(rng.choice(["#b83227", "#d97724", "#1d5c63"])), accent_color="#f5ecd7", pattern="madras_checks")
            fw = str(rng.choice(["chappal", "barefoot"]))
        else:  # traditional_everyday
            top = str(rng.choice(["kurta_long", "kurta_short", "collared_shirt"]))
            bottom = str(rng.choice(["pajama", "trousers", "dhoti"]))
            top_pat = str(rng.choice(["solid_cotton", "block_print", "stripes"]))
            bot_pat = "solid_cotton"
            fw = str(rng.choice(["chappal", "mojari"]))
    else:
        if theme == "urban_modern":
            top = str(rng.choice(["tshirt", "kurta_short", "collared_shirt"]))
            bottom = str(rng.choice(["jeans", "trousers", "churidar"]))
            top_pat = str(rng.choice(["solid_cotton", "block_print", "bandhani_dots"]))
            bot_pat = "denim" if bottom == "jeans" else "solid_cotton"
            fw = str(rng.choice(["sneakers", "chappal"]))
        elif theme in ("festive", "traditional_everyday", "rural_village"):
            if rng.random() < (0.65 if age > 0.42 else 0.42):
                # Saree ensemble!
                top = "saree_blouse"
                bottom = "saree_skirt"
                drape = "saree_pallu"
                saree_pat = str(rng.choice(["zari_border", "silk_sheen", "bandhani_dots", "block_print"]))
                top_pat = "zari_border"
                bot_pat = saree_pat
                c_bot = c_top
                c_top = str(rng.choice(FESTIVE_COLORS))
                drape_tex = GarmentTextile(primary_color=c_bot, accent_color=c_acc, pattern=saree_pat)
                fw = "chappal" if theme != "festive" else "mojari"
            else:
                # Salwar Kameez + Dupatta!
                top = "kurta_long"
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
            shoulders=float(rng.uniform(-0.25, 0.30)),
            waist=float(rng.uniform(-0.25, 0.35)),
            hips=float(rng.uniform(-0.20, 0.35)),
            belly=belly,
            chest_bust=float(rng.uniform(-0.2, 0.3)),
            arm_thickness=float(rng.uniform(-0.2, 0.25)),
            leg_thickness=float(rng.uniform(-0.2, 0.25)),
        ),
        ethnicity=EthnicityParams(region=region),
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
            length=float(rng.uniform(0.3, 0.85)),
            volume=float(rng.uniform(0.35, 0.75)),
            color=hair_color,
            graying=graying,
            facial_hair=facial_hair,  # type: ignore
            headwear=headwear,  # type: ignore
            headwear_color=str(rng.choice(FESTIVE_COLORS)),
            headwear_accent=c_acc,
        ),
        clothing=ClothingParams(
            top=top,  # type: ignore
            top_sleeve_length=float(rng.uniform(0.35, 0.95)),
            top_ease=float(rng.uniform(0.3, 0.7)),
            top_textile=GarmentTextile(primary_color=c_top, accent_color=c_acc, pattern=top_pat, wear=0.18 if theme == "rural_village" else 0.08),  # type: ignore
            bottom=bottom,  # type: ignore
            bottom_ease=float(rng.uniform(0.35, 0.7)),
            bottom_textile=GarmentTextile(primary_color=c_bot, accent_color=c_acc, pattern=bot_pat, wear=0.18 if theme == "rural_village" else 0.08),  # type: ignore
            drape=drape,  # type: ignore
            drape_textile=drape_tex,
            footwear=fw,  # type: ignore
            footwear_color=str(rng.choice(["#4a2e1b", "#29221e", "#6b3e26", "#dedad2"])),
        ),
    )
