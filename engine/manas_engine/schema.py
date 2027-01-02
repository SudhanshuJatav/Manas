"""Pydantic schemas for Manas v4: CC0 MakeHuman hair/clothes/shoes, universal texture slots, face photo overlay, effortless custom mesh import, smart filtered randomizer, finger IK, and Mixamo import."""

from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


StyleMode = Literal["stylized_lowpoly", "semi_realistic_midpoly", "high_detail"]
ShadingMode = Literal["smooth", "stylized_crisp", "flat_faceted"]
RigType = Literal["godot_humanoid", "mixamo", "game_engine"]
ExportMode = Literal["baked_single", "modular_parts", "both"]
MaterialMode = Literal["orm_atlas", "multi_material"]
AnimationExportMode = Literal["embedded", "separate_library", "both"]
KeyframeInterpolation = Literal["smooth", "linear", "step"]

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
    "parted_swept",
    "oiled_slick",
    "curly_wavy",
    "receding",
    "medium_bob",
    "blunt_bob",
    "stylized_bob",
    "long_straight",
    "long_wavy",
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

HairBangsStyle = Literal["none", "side_swept", "curtain", "blunt", "wispy"]
HairBackStyle = Literal["none", "low_bun", "high_bun", "ponytail", "long_braid", "twin_braids"]
HairAccessoryStyle = Literal["none", "gajra", "ribbon", "headband", "hairpin"]
FabricPhysicsPreset = Literal["cotton", "khadi", "silk", "denim", "wool", "linen"]

TopStyle = Literal[
    "none",
    "kurta_long",
    "kurta_short",
    "tshirt",
    "mh_tshirt",
    "mh_polo",
    "mh_sweater",
    "mh_bodice",
    "collared_shirt",
    "nehru_jacket",
    "choli_blouse",
    "sherwani",
    "saree_blouse",
    "sewn_kurta",
    "sewn_shirt",
    "sewn_tshirt",
    "sewn_hoodie",
    "sewn_apron",
    "sewn_vest",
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
    "mh_trousers",
    "mh_long_skirt",
    "pajama",
    "salwar",
    "churidar",
    "dhoti",
    "lungi",
    "saree_skirt",
    "shorts",
    "sewn_trousers",
    "sewn_skirt",
    "sewn_dhoti_wrap",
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
    "sewn_dupatta",
    "sewn_shawl",
    "sewn_gamcha",
    "sewn_apron_over",
]

FootwearStyle = Literal[
    "barefoot",
    "chappal",
    "mojari",
    "sneakers",
    "formal_shoes",
    "boots",
    "sandals",
    "cloth_shoes",
]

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
    # v5.0 Granular Anatomical Region & Proportion Blendshapes
    stylized_proportions: float = Field(0.0, ge=-0.5, le=1.0)
    posture_slouch: float = Field(0.0, ge=-1.0, le=1.0)
    neck_length: float = Field(0.0, ge=-1.0, le=1.0)
    neck_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    shoulder_slope: float = Field(0.0, ge=-1.0, le=1.0)
    chest_depth: float = Field(0.0, ge=-1.0, le=1.0)
    upper_back_width: float = Field(0.0, ge=-1.0, le=1.0)
    arm_length: float = Field(0.0, ge=-1.0, le=1.0)
    forearm_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    hand_size: float = Field(0.0, ge=-1.0, le=1.0)
    torso_length: float = Field(0.0, ge=-1.0, le=1.0)
    waist_depth: float = Field(0.0, ge=-1.0, le=1.0)
    belly_sag: float = Field(0.0, ge=0.0, le=1.0)
    glutes: float = Field(0.0, ge=-1.0, le=1.0)
    pelvis_width: float = Field(0.0, ge=-1.0, le=1.0)
    leg_length: float = Field(0.0, ge=-1.0, le=1.0)
    thigh_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    calf_thickness: float = Field(0.0, ge=-1.0, le=1.0)
    foot_size: float = Field(0.0, ge=-1.0, le=1.0)


class StructureParams(BaseModel):
    """Neutral cranial & skeletal basis blend (no regional stereotypes)."""

    basis_a: float = Field(0.46, ge=0.0, le=1.0)
    basis_b: float = Field(0.36, ge=0.0, le=1.0)
    basis_c: float = Field(0.18, ge=0.0, le=1.0)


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
    # v5.0 Cranial detail controls
    jaw_width: float = Field(0.0, ge=-1.0, le=1.0)
    ear_size: float = Field(0.0, ge=-1.0, le=1.0)
    brow_prominence: float = Field(0.0, ge=-1.0, le=1.0)


class FaceTextureOverlay(BaseModel):
    """User-uploaded face photo or painted face texture projected onto the MakeHuman face UV."""

    image_b64: Optional[str] = None
    offset_x: float = Field(0.0, ge=-0.45, le=0.45)
    offset_y: float = Field(0.0, ge=-0.45, le=0.45)
    scale_x: float = Field(1.0, ge=0.35, le=2.2)
    scale_y: float = Field(1.0, ge=0.35, le=2.2)
    rotation_deg: float = Field(0.0, ge=-45.0, le=45.0)
    blend: float = Field(0.92, ge=0.0, le=1.0)
    feather: float = Field(0.28, ge=0.02, le=0.75)
    match_skin_tone: bool = True


class BodyDecal(BaseModel):
    """Custom PNG or preset decal (tattoos, body hair, scars, mehndi) placed anywhere on the 3D body UV."""

    id: str = "bdecal_1"
    name: str = "Body Decal"
    preset: str = "custom"  # custom | chest_hair | arm_hair | scar_slash | tattoo_om | tattoo_mandala | tattoo_mehndi | tattoo_tribal
    image_b64: Optional[str] = None
    u: float = Field(0.50, ge=0.0, le=1.0)
    v: float = Field(0.50, ge=0.0, le=1.0)
    scale: float = Field(0.14, ge=0.02, le=0.85)
    rotation_deg: float = Field(0.0, ge=-180.0, le=180.0)
    opacity: float = Field(0.88, ge=0.05, le=1.0)
    tint_color: str = "#1a1412"


class SkinParams(BaseModel):
    melanin: float = Field(0.55, ge=0.0, le=1.0)
    undertone: float = Field(0.25, ge=-1.0, le=1.0)
    roughness: float = Field(0.62, ge=0.25, le=0.95)
    eye_color: str = "#2a1a10"
    bindi: BindiStyle = "none"
    face_aging: float = Field(0.1, ge=0.0, le=1.0)
    glasses: GlassesStyle = "none"
    glasses_color: str = "#1c1c20"
    # Universal texture slots for Skin, Eyes & Face Photo Projection!
    custom_skin_texture_b64: Optional[str] = None
    custom_skin_blend: float = Field(0.9, ge=0.0, le=1.0)
    custom_eye_texture_b64: Optional[str] = None
    face_overlay: FaceTextureOverlay = Field(default_factory=FaceTextureOverlay)
    body_decals: List[BodyDecal] = Field(default_factory=list)
    skin_weathering: float = Field(0.0, ge=0.0, le=1.0)
    sweat_sheen: float = Field(0.0, ge=0.0, le=1.0)


class HairParams(BaseModel):
    render_mode: HairRenderMode = "stylized_solid"
    style: HairStyle = "side_part"
    length: float = Field(0.45, ge=0.0, le=1.0)
    volume: float = Field(0.55, ge=0.0, le=1.0)
    color: str = "#161210"
    graying: float = Field(0.0, ge=0.0, le=1.0)
    facial_hair: FacialHairStyle = "none"
    facial_hair_density: float = Field(0.75, ge=0.0, le=1.0)
    facial_hair_3d_volume: bool = False
    headwear: HeadwearStyle = "none"
    headwear_color: str = "#d95b26"
    headwear_accent: str = "#f2c14e"
    # Universal texture slots & custom hair/headwear/beard/eyebrows mesh support
    custom_hair_texture_b64: Optional[str] = None
    custom_hair_blend: float = Field(0.85, ge=0.0, le=1.0)
    custom_headwear_texture_b64: Optional[str] = None
    custom_headwear_blend: float = Field(0.9, ge=0.0, le=1.0)
    hair_custom_mhclo: Optional[str] = None
    beard_custom_mhclo: Optional[str] = None
    eyebrows_custom_mhclo: Optional[str] = None
    headwear_custom_mhclo: Optional[str] = None
    # Hair Loom Barber Under-Shade Fade parameters
    beard_cheek_height: float = Field(0.5, ge=0.0, le=1.0)
    beard_neck_trim: float = Field(0.5, ge=0.0, le=1.0)
    beard_fade_softness: float = Field(0.45, ge=0.05, le=1.0)
    beard_sideburn_length: float = Field(0.55, ge=0.0, le=1.0)
    # Modular Hair Studio sculpting & color grading
    bangs_style: HairBangsStyle = "none"
    back_style: HairBackStyle = "none"
    accessory: HairAccessoryStyle = "none"
    accessory_color: str = "#e84a5f"
    crown_lift: float = Field(0.0, ge=-0.4, le=0.8)
    side_width: float = Field(0.0, ge=-0.35, le=0.6)
    hairline_height: float = Field(0.0, ge=-0.4, le=0.5)
    bangs_length: float = Field(0.45, ge=0.0, le=1.0)
    wave_amplitude: float = Field(0.0, ge=0.0, le=1.0)
    part_shift: float = Field(0.0, ge=-1.0, le=1.0)
    ombre_color: str = "#6b3e26"
    ombre_blend: float = Field(0.0, ge=0.0, le=1.0)
    highlight_color: str = "#a6754b"
    highlight_blend: float = Field(0.0, ge=0.0, le=1.0)
    graying_pattern: Literal["even", "temples", "streaks"] = "even"
    oiled_sheen: float = Field(0.25, ge=0.0, le=1.0)


class GarmentDecal(BaseModel):
    id: str = "decal_1"
    clipart: str = "mandala"
    custom_image_b64: Optional[str] = None
    x: float = Field(0.5, ge=0.0, le=1.0)
    y: float = Field(0.36, ge=0.0, le=1.0)
    scale: float = Field(0.24, ge=0.05, le=1.0)
    rotation_deg: float = Field(0.0, ge=-180.0, le=180.0)
    opacity: float = Field(0.92, ge=0.05, le=1.0)
    tint_color: str = "#f2c94c"
    tile: bool = False


class GarmentTextile(BaseModel):
    primary_color: str = "#d97724"
    accent_color: str = "#f2c94c"
    pattern: TextilePattern = "solid_cotton"
    fabric_preset: FabricPhysicsPreset = "cotton"
    pattern_scale: float = Field(1.0, ge=0.25, le=4.0)
    border_width: float = Field(0.16, ge=0.02, le=0.40)
    roughness_bias: float = Field(0.0, ge=-0.4, le=0.4)
    wear: float = Field(0.08, ge=0.0, le=1.0)
    hem_dirt: float = Field(0.0, ge=0.0, le=1.0)
    custom_texture_b64: Optional[str] = None
    custom_texture_scale: float = Field(1.0, ge=0.25, le=6.0)
    custom_texture_blend: float = Field(1.0, ge=0.0, le=1.0)
    uv_offset_x: float = Field(0.0, ge=-1.0, le=1.0)
    uv_offset_y: float = Field(0.0, ge=-1.0, le=1.0)
    uv_rotation_deg: float = Field(0.0, ge=-180.0, le=180.0)
    uv_mirror_x: bool = False
    uv_paint_b64: Optional[str] = None
    pattern_trim_b64: Optional[str] = None
    pattern_normal_b64: Optional[str] = None
    decals: List[GarmentDecal] = Field(default_factory=list)


class CustomMeshAdjust(BaseModel):
    """Simple live offset/scale tweaks for user-imported .obj/.glb custom clothes & shoes."""

    scale: float = Field(1.0, ge=0.25, le=3.0)
    offset_y: float = Field(0.0, ge=-0.5, le=0.5)
    offset_z: float = Field(0.0, ge=-0.3, le=0.3)
    auto_conform: bool = True


class ClothingParams(BaseModel):
    top: TopStyle = "none"
    top_neckline: NecklineStyle = "mandarin_collar"
    top_neck_depth: float = Field(0.35, ge=0.0, le=1.0)
    top_hem_length: float = Field(0.68, ge=0.0, le=1.0)
    top_sleeve_length: float = Field(0.88, ge=0.0, le=1.0)
    top_ease: float = Field(0.45, ge=0.0, le=1.0)
    top_flare: float = Field(0.35, ge=0.0, le=1.0)
    top_side_slit: float = Field(0.35, ge=0.0, le=0.85)
    top_cuff_flare: float = Field(0.25, ge=0.0, le=1.0)
    top_waist_cinch: float = Field(0.0, ge=-0.4, le=0.6)
    top_custom_mhclo: Optional[str] = None
    top_custom_adjust: CustomMeshAdjust = Field(default_factory=CustomMeshAdjust)
    top_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#d97724", accent_color="#f2c94c", pattern="zari_border"
        )
    )
    bottom: BottomStyle = "none"
    bottom_waist_rise: float = Field(0.55, ge=0.0, le=1.0)
    bottom_length: float = Field(0.95, ge=0.15, le=1.0)
    bottom_ease: float = Field(0.45, ge=0.0, le=1.0)
    bottom_pleat_count: int = Field(7, ge=0, le=16)
    bottom_pleat_depth: float = Field(0.55, ge=0.0, le=1.0)
    bottom_custom_mhclo: Optional[str] = None
    bottom_custom_adjust: CustomMeshAdjust = Field(default_factory=CustomMeshAdjust)
    bottom_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#ebe4d5", accent_color="#d4b483", pattern="solid_cotton"
        )
    )
    drape: DrapeStyle = "none"
    drape_width: float = Field(0.55, ge=0.2, le=1.0)
    drape_length: float = Field(0.65, ge=0.2, le=1.0)
    drape_custom_mhclo: Optional[str] = None
    drape_custom_adjust: CustomMeshAdjust = Field(default_factory=CustomMeshAdjust)
    drape_textile: GarmentTextile = Field(
        default_factory=lambda: GarmentTextile(
            primary_color="#9e1b32", accent_color="#f2c94c", pattern="zari_border"
        )
    )
    footwear: FootwearStyle = "barefoot"
    footwear_color: str = "#383430"
    footwear_accent: str = "#e8e4dc"
    footwear_custom_mhclo: Optional[str] = None
    footwear_custom_adjust: CustomMeshAdjust = Field(default_factory=CustomMeshAdjust)
    footwear_custom_texture_b64: Optional[str] = None
    footwear_custom_texture_scale: float = Field(1.0, ge=0.25, le=6.0)
    footwear_custom_texture_blend: float = Field(0.92, ge=0.0, le=1.0)
    # Automatic fitted modesty undergarment when no outerwear bottom/top is equipped
    modesty_underwear: bool = True
    # Physics-Based Cloth Sewing & Draping parameters
    cloth_gravity: float = Field(1.0, ge=0.2, le=2.0)
    cloth_stiffness: float = Field(0.78, ge=0.2, le=1.0)
    cloth_sim_steps: int = Field(44, ge=15, le=90)
    cull_hidden_body: bool = True


class SavedWardrobeItem(BaseModel):
    """Reusable saved garment or full outfit stored in the persistent Manas Wardrobe Library."""

    name: str = "My_Outfit"
    slot: Literal["full_outfit", "top", "bottom", "drape", "footwear"] = "full_outfit"
    description: str = ""
    thumbnail_b64: Optional[str] = None
    clothing: ClothingParams = Field(default_factory=ClothingParams)
    pattern_project: Optional[dict] = None


class SavedHairstyleItem(BaseModel):
    """Reusable custom sculpted hairstyle or beard stored in the persistent Manas Hair Library."""

    name: str = "My_Hairstyle"
    kind: Literal["hair", "beard", "eyebrows", "hair_and_beard"] = "hair"
    description: str = ""
    thumbnail_b64: Optional[str] = None
    hair: HairParams = Field(default_factory=HairParams)
    loom_project: Optional[dict] = None
    baked_asset_id: Optional[str] = None


class BoneKeyframe(BaseModel):
    time: float = Field(0.0, ge=0.0)
    rx: float = 0.0
    ry: float = 0.0
    rz: float = 0.0
    tx: Optional[float] = None
    ty: Optional[float] = None
    tz: Optional[float] = None
    interpolation: KeyframeInterpolation = "smooth"


class BoneTrack(BaseModel):
    bone_name: str
    keyframes: List[BoneKeyframe] = Field(default_factory=list)


class CustomAnimationClip(BaseModel):
    name: str = "Custom_Anim"
    duration: float = Field(2.0, ge=0.1, le=30.0)
    description: str = ""
    tracks: List[BoneTrack] = Field(default_factory=list)


ExportProfile = Literal["godot4", "blender", "unreal5", "unity"]


class ExportOptions(BaseModel):
    rig_type: RigType = "godot_humanoid"
    export_profile: ExportProfile = "godot4"
    root_motion: bool = False
    include_spring_bones: bool = True
    include_ik_helpers: bool = True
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


class SavedCharacterProject(BaseModel):
    """Full reusable .manas Character Project stored in the persistent Character Library."""

    name: str = "My_Character"
    tags: List[str] = Field(default_factory=lambda: ["NPC"])
    notes: str = ""
    thumbnail_b64: Optional[str] = None
    updated_at: Optional[str] = None
    spec: CharacterSpec = Field(default_factory=CharacterSpec)
    hair_loom_project: Optional[dict] = None
    cloth_slot_projects: Optional[dict] = None


class RandomizeFilters(BaseModel):
    """Fine-grained inclusion/exclusion filters for the Smart Randomizer."""

    seed: int = 42
    gender_mode: Literal["any", "female", "male", "keep"] = "any"
    age_min: float = Field(0.22, ge=0.0, le=1.0)
    age_max: float = Field(0.75, ge=0.0, le=1.0)
    melanin_min: float = Field(0.22, ge=0.0, le=1.0)
    melanin_max: float = Field(0.85, ge=0.0, le=1.0)
    randomize_body: bool = True
    randomize_face: bool = True
    randomize_skin: bool = True
    randomize_hair: bool = True
    facial_hair_mode: Literal["auto", "exclude", "keep"] = "auto"
    headwear_mode: Literal["allow", "exclude", "keep"] = "exclude"
    glasses_mode: Literal["allow", "exclude", "keep"] = "allow"
    randomize_clothing: bool = True
    clothing_source: Literal["saved_only", "keep", "procedural"] = "saved_only"
    saved_wardrobe_names: List[str] = Field(default_factory=list)
    wardrobe_theme: Literal["mixed", "urban_modern", "traditional_everyday", "festive", "casual_rural"] = "mixed"
    randomize_footwear: bool = False
    current_spec: Optional[CharacterSpec] = None


class BatchSpec(BaseModel):
    count: int = Field(10, ge=1, le=200)
    base_seed: int = 1001
    style_mode: StyleMode = "semi_realistic_midpoly"
    shading_mode: ShadingMode = "smooth"
    gender_ratio_male: float = Field(0.5, ge=0.0, le=1.0)
    age_min: float = Field(0.2, ge=0.0, le=1.0)
    age_max: float = Field(0.85, ge=0.0, le=1.0)
    wardrobe_theme: Literal["mixed", "urban_modern", "traditional_everyday", "festive", "casual_rural", "saved_library"] = "mixed"
    saved_wardrobe_names: List[str] = Field(default_factory=list)
    export: ExportOptions = Field(default_factory=ExportOptions)
    output_dir: Optional[str] = None
