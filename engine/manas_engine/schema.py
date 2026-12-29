"""Pydantic schemas for Manas v2: neutral diversity, deep clothing/saree controls, shaded beards, and custom keyframe animations."""

from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


StyleMode = Literal["stylized_lowpoly", "semi_realistic_midpoly", "high_detail"]
ShadingMode = Literal["smooth", "stylized_crisp", "flat_faceted"]
RigType = Literal["godot_humanoid", "mixamo", "game_engine"]
ExportMode = Literal["baked_single", "modular_parts", "both"]
MaterialMode = Literal["orm_atlas", "multi_material"]
AnimationExportMode = Literal["embedded", "separate_library", "both"]

BindiStyle = Literal[
    "none",
    "round_red",
    "round_maroon",
    "round_black",
    "long_red",
    "tilak_saffron",
    "vibhuti",
]

GlassesStyle = Literal["none", "round", "rectangular", "aviator"]
HairRenderMode = Literal["stylized_solid", "layered_strands"]

HairStyle = Literal[
    "bald",
    "short_crop",
    "side_part",
    "oiled_slick",
    "curly_wavy",
    "receding",
    "medium_bob",
    "long_straight",
    "braid_plait",
    "juda_bun",
    "juda_gajra",
]

FacialHairStyle = Literal[
    "none",
    "stubble",
    "mustache_neat",
    "mustache_thick",
    "goatee",
    "short_beard",
    "full_beard",
    "sikh_beard",
]

HeadwearStyle = Literal[
    "none",
    "sikh_pagdi",
    "rajasthani_pagdi",
    "gandhi_topi",
    "baseball_cap",
]

TopStyle = Literal[
    "none",
    "kurta_long",
    "kurta_short",
    "tshirt",
    "collared_shirt",
    "nehru_jacket",
    "choli_blouse",
    "sherwani",
    "saree_blouse",
]

NecklineStyle = Literal[
    "round",
    "v_neck",
    "mandarin_collar",
    "collared_open",
    "boat_neck",
    "scoop",
]

BottomStyle = Literal[
    "none",
    "jeans",
    "trousers",
    "pajama",
    "salwar",
    "churidar",
    "dhoti",
    "lungi",
    "saree_skirt",
    "shorts",
]

DrapeStyle = Literal[
    "none",
    "saree_pallu_pleated",
    "saree_pallu_flowing",
    "saree_pallu_front",
    "dupatta_shoulder",
    "dupatta_neck",
    "gamcha_shoulder",
    "shawl",
]

FootwearStyle = Literal["barefoot", "chappal", "mojari", "sneakers", "formal_shoes"]

TextilePattern = Literal[
    "solid_cotton",
    "silk_sheen",
    "zari_border",
    "madras_checks",
    "stripes",
    "block_print",
    "bandhani_dots",
    "denim",
]

AnimationClipName = Literal[
    "idle",
    "walk",
    "run",
    "sit_chair",
    "sit_crosslegged",
    "squat",
    "namaste",
    "head_wobble",
    "talk_gesture",
    "wave",
    "celebrate",
]


class BodyParams(BaseModel):
    gender: float = Field(0.5, ge=0.0, le=1.0, description="0.0 = Feminine, 1.0 = Masculine")
    age: float = Field(0.42, ge=0.0, le=1.0, description="0.0 = Youth, 0.45 = Adult, 1.0 = Elder")
    weight: float = Field(0.5, ge=0.0, le=1.0)
    muscle: float = Field(0.45, ge=0.0, le=1.0)
    height: float = Field(0.5, ge=0.0, le=1.0)
    shoulders: float = Field(0.0, ge=-1.0, le=1.0)
    waist: float = Field(0.0, ge=-1.0, le=1.0)
    hips: float = Field(0.0, ge=-1.0, le=1.0)
    belly: float = Field(0.0, ge=0.0, le=1.0)
    chest_bust: float = Field(0.0, ge=-1.0, le=1.0)
    arm_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    leg_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    stylized_head_scale: float = Field(0.0, ge=-0.25, le=0.45)


class StructureParams(BaseModel):
    """Neutral cranial & skeletal basis blend (no regional stereotypes)."""

    basis_a: float = Field(0.46, ge=0.0, le=1.0, description="Cranial structure basis A")
    basis_b: float = Field(0.36, ge=0.0, le=1.0, description="Cranial structure basis B")
    basis_c: float = Field(0.18, ge=0.0, le=1.0, description="Cranial structure basis C")


class FaceParams(BaseModel):
    face_width: float = Field(0.0, ge=-1.0, le=1.0)
    face_height: float = Field(0.0, ge=-1.0, le=1.0)
    face_roundness: float = Field(0.0, ge=-1.0, le=1.0)
    face_diamond: float = Field(0.0, ge=0.0, le=1.0)
    face_fat: float = Field(0.0, ge=-1.0, le=1.0)
    cheekbones: float = Field(0.0, ge=-1.0, le=1.0)
    cheek_fullness: float = Field(0.0, ge=-1.0, le=1.0)
    chin_width: float = Field(0.0, ge=-1.0, le=1.0)
    chin_height: float = Field(0.0, ge=-1.0, le=1.0)
    chin_prominence: float = Field(0.0, ge=-1.0, le=1.0)
    forehead_height: float = Field(0.0, ge=-1.0, le=1.0)
    nose_width: float = Field(0.0, ge=-1.0, le=1.0)
    nose_length: float = Field(0.0, ge=-1.0, le=1.0)
    nose_depth: float = Field(0.0, ge=-1.0, le=1.0)
    nose_bridge_curve: float = Field(0.0, ge=-1.0, le=1.0)
    nose_hump: float = Field(0.0, ge=0.0, le=1.0)
    nose_tip_angle: float = Field(0.0, ge=-1.0, le=1.0)
    eye_size: float = Field(0.0, ge=-1.0, le=1.0)
    eye_epicanthus: float = Field(0.0, ge=0.0, le=1.0)
    eye_tilt: float = Field(0.0, ge=-1.0, le=1.0)
    eye_bags: float = Field(0.0, ge=0.0, le=1.0)
    mouth_width: float = Field(0.0, ge=-1.0, le=1.0)
    lip_fullness: float = Field(0.0, ge=-1.0, le=1.0)
    smile: float = Field(0.15, ge=-1.0, le=1.0)


class SkinParams(BaseModel):
    melanin: float = Field(0.55, ge=0.0, le=1.0)
    undertone: float = Field(0.25, ge=-1.0, le=1.0)
    roughness: float = Field(0.62, ge=0.25, le=0.95)
    eye_color: str = "#2a1a10"
    bindi: BindiStyle = "none"
    face_aging: float = Field(0.1, ge=0.0, le=1.0)
    glasses: GlassesStyle = "none"
    glasses_color: str = "#1c1c20"


class HairParams(BaseModel):
    render_mode: HairRenderMode = "stylized_solid"
    style: HairStyle = "side_part"
    length: float = Field(0.45, ge=0.0, le=1.0)
    volume: float = Field(0.55, ge=0.0, le=1.0)
    color: str = "#161210"
    graying: float = Field(0.0, ge=0.0, le=1.0)
    facial_hair: FacialHairStyle = "none"
    facial_hair_density: float = Field(0.75, ge=0.0, le=1.0)
    facial_hair_3d_volume: bool = False  # Default False: crisp natural texture shade on skin!
    headwear: HeadwearStyle = "none"
    headwear_color: str = "#d95b26"
    headwear_accent: str = "#f2c14e"


class GarmentTextile(BaseModel):
    primary_color: str = "#d97724"
    accent_color: str = "#f2c94c"
    pattern: TextilePattern = "solid_cotton"
    pattern_scale: float = Field(1.0, ge=0.25, le=4.0)
    border_width: float = Field(0.16, ge=0.02, le=0.40)
    roughness_bias: float = Field(0.0, ge=-0.4, le=0.4)
    wear: float = Field(0.08, ge=0.0, le=1.0)


class ClothingParams(BaseModel):
    top: TopStyle = "kurta_long"
    top_neckline: NecklineStyle = "mandarin_collar"
    top_neck_depth: float = Field(0.35, ge=0.0, le=1.0)
    top_hem_length: float = Field(0.68, ge=0.0, le=1.0, description="0=crop, 0.4=hip, 0.7=mid-thigh, 1.0=knee")
    top_sleeve_length: float = Field(0.88, ge=0.0, le=1.0)
    top_ease: float = Field(0.45, ge=0.0, le=1.0)
    top_flare: float = Field(0.35, ge=0.0, le=1.0)
    top_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#d97724", accent_color="#f2c94c", pattern="zari_border"
        )
    )
    bottom: BottomStyle = "pajama"
    bottom_waist_rise: float = Field(0.55, ge=0.0, le=1.0)
    bottom_length: float = Field(0.95, ge=0.15, le=1.0)
    bottom_ease: float = Field(0.45, ge=0.0, le=1.0)
    bottom_pleat_count: int = Field(7, ge=0, le=16)
    bottom_pleat_depth: float = Field(0.55, ge=0.0, le=1.0)
    bottom_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#ebe4d5", accent_color="#d4b483", pattern="solid_cotton"
        )
    )
    drape: DrapeStyle = "none"
    drape_width: float = Field(0.55, ge=0.2, le=1.0)
    drape_length: float = Field(0.65, ge=0.2, le=1.0)
    drape_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#9e1b32", accent_color="#f2c94c", pattern="zari_border"
        )
    )
    footwear: FootwearStyle = "chappal"
    footwear_color: str = "#4a2e1b"
    cull_hidden_body: bool = True


class BoneKeyframe(BaseModel):
    time: float = Field(0.0, ge=0.0)
    rx: float = 0.0  # degrees Euler XYZ
    ry: float = 0.0
    rz: float = 0.0
    tx: Optional[float] = None  # optional local translation delta (meters, e.g. Hips bob)
    ty: Optional[float] = None
    tz: Optional[float] = None


class BoneTrack(BaseModel):
    bone_name: str  # internal or Godot bone name (e.g. 'Hips', 'LeftUpperArm', 'upperarm_l')
    keyframes: List[BoneKeyframe] = Field(default_factory=list)


class CustomAnimationClip(BaseModel):
    name: str = "Custom_Anim"
    duration: float = Field(2.0, ge=0.1, le=30.0)
    tracks: List[BoneTrack] = Field(default_factory=list)


class ExportOptions(BaseModel):
    rig_type: RigType = "godot_humanoid"
    include_spring_bones: bool = True
    export_mode: ExportMode = "baked_single"
    material_mode: MaterialMode = "orm_atlas"
    include_blendshapes: bool = True
    animations: List[AnimationClipName] = Field(
        default_factory=lambda: ["idle", "walk", "run", "namaste", "head_wobble"]
    )
    custom_animations: List[CustomAnimationClip] = Field(default_factory=list)
    animation_export_mode: AnimationExportMode = "embedded"
    generate_lods: bool = False
    texture_size: Literal[512, 1024, 2048] = 1024
    target_tris: Optional[int] = Field(None, ge=2400, le=35000)


class CharacterSpec(BaseModel):
    name: str = "Manas_Character"
    seed: int = 42
    style_mode: StyleMode = "semi_realistic_midpoly"
    shading_mode: ShadingMode = "smooth"
    body: BodyParams = Field(default_factory=BodyParams)
    structure: StructureParams = Field(default_factory=StructureParams)
    face: FaceParams = Field(default_factory=FaceParams)
    skin: SkinParams = Field(default_factory=SkinParams)
    hair: HairParams = Field(default_factory=HairParams)
    clothing: ClothingParams = Field(default_factory=ClothingParams)
    export: ExportOptions = Field(default_factory=ExportOptions)


class BatchSpec(BaseModel):
    count: int = Field(10, ge=1, le=200)
    base_seed: int = 1001
    style_mode: StyleMode = "semi_realistic_midpoly"
    shading_mode: ShadingMode = "smooth"
    gender_ratio_male: float = Field(0.5, ge=0.0, le=1.0)
    age_min: float = Field(0.2, ge=0.0, le=1.0)
    age_max: float = Field(0.85, ge=0.0, le=1.0)
    wardrobe_theme: Literal["mixed", "urban_modern", "traditional_everyday", "festive", "casual_rural"] = "mixed"
    export: ExportOptions = Field(default_factory=ExportOptions)
    output_dir: Optional[str] = None
