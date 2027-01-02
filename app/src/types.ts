export type StyleMode = 'stylized_lowpoly' | 'semi_realistic_midpoly' | 'high_detail';
export type ShadingMode = 'smooth' | 'stylized_crisp' | 'flat_faceted';
export type RigType = 'godot_humanoid' | 'mixamo' | 'game_engine';
export type ExportMode = 'baked_single' | 'modular_parts' | 'both';
export type MaterialMode = 'orm_atlas' | 'multi_material';
export type AnimationExportMode = 'embedded' | 'separate_library' | 'both';
export type KeyframeInterpolation = 'smooth' | 'linear' | 'step';
export type ExportProfile = 'godot4' | 'blender' | 'unreal5' | 'unity';

export type BindiStyle =
  | 'none'
  | 'round_red'
  | 'round_maroon'
  | 'round_black'
  | 'long_red'
  | 'tilak_saffron'
  | 'vibhuti';

export type GlassesStyle = 'none' | 'round' | 'rectangular' | 'aviator';
export type HairRenderMode = 'stylized_solid' | 'layered_strands';

export type HairStyle =
  | 'bald'
  | 'short_crop'
  | 'side_part'
  | 'parted_swept'
  | 'oiled_slick'
  | 'curly_wavy'
  | 'receding'
  | 'medium_bob'
  | 'blunt_bob'
  | 'stylized_bob'
  | 'long_straight'
  | 'long_wavy'
  | 'braid_plait'
  | 'juda_bun'
  | 'juda_gajra';

export type FacialHairStyle =
  | 'none'
  | 'stubble'
  | 'mustache_neat'
  | 'mustache_thick'
  | 'goatee'
  | 'short_beard'
  | 'full_beard'
  | 'sikh_beard';

export type HeadwearStyle =
  | 'none'
  | 'sikh_pagdi'
  | 'rajasthani_pagdi'
  | 'gandhi_topi'
  | 'baseball_cap';

export type HairBangsStyle = 'none' | 'side_swept' | 'curtain' | 'blunt' | 'wispy';
export type HairBackStyle = 'none' | 'low_bun' | 'high_bun' | 'ponytail' | 'long_braid' | 'twin_braids';
export type HairAccessoryStyle = 'none' | 'gajra' | 'ribbon' | 'headband' | 'hairpin';
export type FabricPhysicsPreset = 'cotton' | 'khadi' | 'silk' | 'denim' | 'wool' | 'linen';

export type TopStyle =
  | 'none'
  | 'kurta_long'
  | 'kurta_short'
  | 'tshirt'
  | 'mh_tshirt'
  | 'mh_polo'
  | 'mh_sweater'
  | 'mh_bodice'
  | 'collared_shirt'
  | 'nehru_jacket'
  | 'choli_blouse'
  | 'sherwani'
  | 'saree_blouse'
  | 'sewn_kurta'
  | 'sewn_shirt'
  | 'sewn_tshirt'
  | 'sewn_hoodie'
  | 'sewn_apron'
  | 'sewn_vest';

export type NecklineStyle =
  | 'round'
  | 'v_neck'
  | 'mandarin_collar'
  | 'collared_open'
  | 'boat_neck'
  | 'scoop';

export type BottomStyle =
  | 'none'
  | 'jeans'
  | 'trousers'
  | 'mh_trousers'
  | 'mh_long_skirt'
  | 'pajama'
  | 'salwar'
  | 'churidar'
  | 'dhoti'
  | 'lungi'
  | 'saree_skirt'
  | 'shorts'
  | 'sewn_trousers'
  | 'sewn_skirt'
  | 'sewn_dhoti_wrap';

export type DrapeStyle =
  | 'none'
  | 'saree_pallu_pleated'
  | 'saree_pallu_flowing'
  | 'saree_pallu_front'
  | 'dupatta_shoulder'
  | 'dupatta_neck'
  | 'gamcha_shoulder'
  | 'shawl'
  | 'sewn_dupatta'
  | 'sewn_shawl'
  | 'sewn_gamcha'
  | 'sewn_apron_over';

export type FootwearStyle =
  | 'barefoot'
  | 'chappal'
  | 'mojari'
  | 'sneakers'
  | 'formal_shoes'
  | 'boots'
  | 'sandals'
  | 'cloth_shoes';

export type TextilePattern =
  | 'solid_cotton'
  | 'silk_sheen'
  | 'zari_border'
  | 'madras_checks'
  | 'stripes'
  | 'block_print'
  | 'bandhani_dots'
  | 'denim';

export type AnimationClipName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sit_chair'
  | 'sit_crosslegged'
  | 'squat'
  | 'namaste'
  | 'head_wobble'
  | 'talk_gesture'
  | 'wave'
  | 'celebrate';

export interface FaceTextureOverlay {
  image_b64?: string | null;
  offset_x: number;
  offset_y: number;
  scale_x: number;
  scale_y: number;
  rotation_deg: number;
  blend: number;
  feather: number;
  match_skin_tone: boolean;
}

export interface CustomMeshAdjust {
  scale: number;
  offset_y: number;
  offset_z: number;
  auto_conform: boolean;
}

export interface GarmentDecal {
  id: string;
  clipart: string;
  custom_image_b64?: string | null;
  x: number;
  y: number;
  scale: number;
  rotation_deg: number;
  opacity: number;
  tint_color: string;
  tile: boolean;
}

export interface GarmentTextile {
  primary_color: string;
  accent_color: string;
  pattern: TextilePattern;
  fabric_preset?: FabricPhysicsPreset;
  pattern_scale: number;
  border_width: number;
  roughness_bias: number;
  wear: number;
  hem_dirt?: number;
  custom_texture_b64?: string | null;
  custom_texture_scale?: number;
  custom_texture_blend?: number;
  uv_offset_x?: number;
  uv_offset_y?: number;
  uv_rotation_deg?: number;
  uv_mirror_x?: boolean;
  uv_paint_b64?: string | null;
  pattern_trim_b64?: string | null;
  pattern_normal_b64?: string | null;
  decals?: GarmentDecal[];
}

export interface UVPatternGuide {
  id: string;
  label: string;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export interface BoneKeyframe {
  time: number;
  rx: number;
  ry: number;
  rz: number;
  tx?: number | null;
  ty?: number | null;
  tz?: number | null;
  interpolation?: KeyframeInterpolation;
}

export interface BoneTrack {
  bone_name: string;
  keyframes: BoneKeyframe[];
}

export interface CustomAnimationClip {
  name: string;
  duration: number;
  description?: string;
  tracks: BoneTrack[];
}

export interface BonePose {
  rx: number;
  ry: number;
  rz: number;
  tx?: number;
  ty?: number;
  tz?: number;
}

export interface AssetsCatalog {
  cliparts: { id: string; label: string }[];
  mhclo_assets: { asset_id: string; category: string; label: string; verts: number; tris: number; kind?: string }[];
}

export interface BodyDecal {
  id: string;
  name: string;
  preset: 'custom' | 'chest_hair' | 'arm_hair' | 'scar_slash' | 'tattoo_om' | 'tattoo_mandala' | 'tattoo_mehndi' | 'tattoo_tribal';
  image_b64?: string | null;
  u: number;
  v: number;
  scale: number;
  rotation_deg: number;
  opacity: number;
  tint_color: string;
}

export interface RandomizeFilters {
  seed: number;
  gender_mode: 'any' | 'female' | 'male' | 'keep';
  age_min: number;
  age_max: number;
  melanin_min: number;
  melanin_max: number;
  randomize_body: boolean;
  randomize_face: boolean;
  randomize_skin: boolean;
  randomize_hair: boolean;
  facial_hair_mode: 'auto' | 'exclude' | 'keep';
  headwear_mode: 'allow' | 'exclude' | 'keep';
  glasses_mode: 'allow' | 'exclude' | 'keep';
  randomize_clothing: boolean;
  clothing_source?: 'saved_only' | 'keep' | 'procedural';
  saved_wardrobe_names?: string[];
  wardrobe_theme: 'mixed' | 'urban_modern' | 'traditional_everyday' | 'festive' | 'casual_rural';
  randomize_footwear: boolean;
  current_spec?: CharacterSpec | null;
}

export interface CharacterSpec {
  name: string;
  seed: number;
  style_mode: StyleMode;
  shading_mode: ShadingMode;
  body: {
    gender: number;
    age: number;
    weight: number;
    muscle: number;
    height: number;
    shoulders: number;
    waist: number;
    hips: number;
    belly: number;
    chest_bust: number;
    arm_thickness: number;
    leg_thickness: number;
    stylized_head_scale: number;
    stylized_proportions?: number;
    posture_slouch?: number;
    neck_length?: number;
    neck_thickness?: number;
    shoulder_slope?: number;
    chest_depth?: number;
    upper_back_width?: number;
    arm_length?: number;
    forearm_thickness?: number;
    hand_size?: number;
    torso_length?: number;
    waist_depth?: number;
    belly_sag?: number;
    glutes?: number;
    pelvis_width?: number;
    leg_length?: number;
    thigh_thickness?: number;
    calf_thickness?: number;
    foot_size?: number;
  };
  structure: {
    basis_a: number;
    basis_b: number;
    basis_c: number;
  };
  face: {
    face_width: number;
    face_height: number;
    face_roundness: number;
    face_diamond: number;
    face_fat: number;
    cheekbones: number;
    cheek_fullness: number;
    chin_width: number;
    chin_height: number;
    chin_prominence: number;
    forehead_height: number;
    nose_width: number;
    nose_length: number;
    nose_depth: number;
    nose_bridge_curve: number;
    nose_hump: number;
    nose_tip_angle: number;
    eye_size: number;
    eye_epicanthus: number;
    eye_tilt: number;
    eye_bags: number;
    mouth_width: number;
    lip_fullness: number;
    smile: number;
    jaw_width?: number;
    ear_size?: number;
    brow_prominence?: number;
  };
  skin: {
    melanin: number;
    undertone: number;
    roughness: number;
    eye_color: string;
    bindi: BindiStyle;
    face_aging: number;
    skin_weathering?: number;
    sweat_sheen?: number;
    glasses: GlassesStyle;
    glasses_color: string;
    custom_skin_texture_b64?: string | null;
    custom_skin_blend?: number;
    custom_eye_texture_b64?: string | null;
    face_overlay?: FaceTextureOverlay;
    body_decals?: BodyDecal[];
  };
  hair: {
    render_mode: HairRenderMode;
    style: HairStyle;
    length: number;
    volume: number;
    color: string;
    graying: number;
    facial_hair: FacialHairStyle;
    facial_hair_density: number;
    facial_hair_3d_volume: boolean;
    headwear: HeadwearStyle;
    headwear_color: string;
    headwear_accent: string;
    custom_hair_texture_b64?: string | null;
    custom_hair_blend?: number;
    custom_headwear_texture_b64?: string | null;
    custom_headwear_blend?: number;
    hair_custom_mhclo?: string | null;
    beard_custom_mhclo?: string | null;
    eyebrows_custom_mhclo?: string | null;
    headwear_custom_mhclo?: string | null;
    beard_cheek_height?: number;
    beard_neck_trim?: number;
    beard_fade_softness?: number;
    beard_sideburn_length?: number;
    bangs_style?: HairBangsStyle;
    back_style?: HairBackStyle;
    accessory?: HairAccessoryStyle;
    accessory_color?: string;
    crown_lift?: number;
    side_width?: number;
    hairline_height?: number;
    bangs_length?: number;
    wave_amplitude?: number;
    part_shift?: number;
    ombre_color?: string;
    ombre_blend?: number;
    highlight_color?: string;
    highlight_blend?: number;
    graying_pattern?: 'even' | 'temples' | 'streaks';
    oiled_sheen?: number;
  };
  clothing: {
    top: TopStyle;
    top_neckline: NecklineStyle;
    top_neck_depth: number;
    top_hem_length: number;
    top_sleeve_length: number;
    top_ease: number;
    top_flare: number;
    top_side_slit?: number;
    top_cuff_flare?: number;
    top_waist_cinch?: number;
    top_custom_mhclo?: string | null;
    top_custom_adjust?: CustomMeshAdjust;
    top_textile: GarmentTextile;
    bottom: BottomStyle;
    bottom_waist_rise: number;
    bottom_length: number;
    bottom_ease: number;
    bottom_pleat_count: number;
    bottom_pleat_depth: number;
    bottom_custom_mhclo?: string | null;
    bottom_custom_adjust?: CustomMeshAdjust;
    bottom_textile: GarmentTextile;
    drape: DrapeStyle;
    drape_width: number;
    drape_length: number;
    drape_custom_mhclo?: string | null;
    drape_custom_adjust?: CustomMeshAdjust;
    drape_textile: GarmentTextile;
    footwear: FootwearStyle;
    footwear_color: string;
    footwear_accent?: string;
    footwear_custom_mhclo?: string | null;
    footwear_custom_adjust?: CustomMeshAdjust;
    footwear_custom_texture_b64?: string | null;
    footwear_custom_texture_scale?: number;
    footwear_custom_texture_blend?: number;
    modesty_underwear?: boolean;
    cloth_gravity?: number;
    cloth_stiffness?: number;
    cloth_sim_steps?: number;
    cull_hidden_body: boolean;
  };
  export: {
    rig_type: RigType;
    export_profile?: ExportProfile;
    root_motion?: boolean;
    include_spring_bones: boolean;
    include_ik_helpers?: boolean;
    export_mode: ExportMode;
    material_mode: MaterialMode;
    include_blendshapes: boolean;
    animations: AnimationClipName[];
    custom_animations: CustomAnimationClip[];
    animation_export_mode: AnimationExportMode;
    generate_lods: boolean;
    texture_size: 512 | 1024 | 2048;
    target_tris: number | null;
  };
}

export interface SavedCharacterProject {
  id: string;
  name: string;
  tags?: string[];
  notes?: string;
  thumbnail_b64?: string | null;
  updated_at?: string;
  spec: CharacterSpec;
  cloth_slots?: Record<string, any> | null;
  hair_loom?: any | null;
}

export interface SavedWardrobeItem {
  name: string;
  slot: 'full_outfit' | 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear';
  description?: string;
  thumbnail_b64?: string | null;
  clothing: CharacterSpec['clothing'];
  pattern_project?: any | null;
}

export interface SavedHairstyleItem {
  name: string;
  kind?: 'hair' | 'beard' | 'eyebrows' | 'hair_and_beard';
  description?: string;
  thumbnail_b64?: string | null;
  hair: CharacterSpec['hair'];
  loom_project?: any | null;
  baked_asset_id?: string | null;
}

export interface CharacterStats {
  triangles: number;
  vertices: number;
  draw_calls: number;
  materials: number;
  bones: number;
  spring_bones: number;
  ik_helper_bones?: number;
  animations: string[];
  height_m: number;
  hidden_body_tris_culled: number;
  style_mode: string;
  rig_type: string;
}

export interface BatchSpec {
  count: number;
  base_seed: number;
  style_mode: StyleMode;
  shading_mode: ShadingMode;
  gender_ratio_male: number;
  age_min: number;
  age_max: number;
  wardrobe_theme: 'mixed' | 'urban_modern' | 'traditional_everyday' | 'festive' | 'casual_rural' | 'saved_library';
  saved_wardrobe_names?: string[];
  export: CharacterSpec['export'];
  output_dir?: string | null;
}

declare global {
  interface Window {
    manasDesktop?: {
      isElectron: boolean;
      getEngineUrl: () => Promise<string>;
      pickDirectory: (title?: string) => Promise<string | null>;
      pickSaveFile?: (
        defaultFilename?: string,
        title?: string
      ) => Promise<{ filePath: string; dir: string; baseName: string } | null>;
      openFolder: (folderPath: string) => Promise<void>;
    };
  }
}
