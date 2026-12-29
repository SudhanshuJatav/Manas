export type StyleMode = 'stylized_lowpoly' | 'semi_realistic_midpoly' | 'high_detail';
export type ShadingMode = 'smooth' | 'stylized_crisp' | 'flat_faceted';
export type RigType = 'godot_humanoid' | 'mixamo' | 'game_engine';
export type ExportMode = 'baked_single' | 'modular_parts' | 'both';
export type MaterialMode = 'orm_atlas' | 'multi_material';
export type AnimationExportMode = 'embedded' | 'separate_library' | 'both';

export type RegionPreset =
  | 'north_indian'
  | 'south_indian'
  | 'east_indian'
  | 'west_indian'
  | 'northeast_indian'
  | 'central_indian'
  | 'custom';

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
  | 'oiled_slick'
  | 'curly_wavy'
  | 'receding_uncle'
  | 'medium_bob'
  | 'long_straight'
  | 'braid_plait'
  | 'juda_bun'
  | 'juda_gajra';

export type FacialHairStyle =
  | 'none'
  | 'stubble'
  | 'chevron_mustache'
  | 'handlebar_mustache'
  | 'trimmed_beard'
  | 'full_beard'
  | 'sikh_beard';

export type HeadwearStyle =
  | 'none'
  | 'sikh_pagdi'
  | 'rajasthani_pagdi'
  | 'gandhi_topi'
  | 'baseball_cap';

export type TopStyle =
  | 'none'
  | 'kurta_long'
  | 'kurta_short'
  | 'tshirt'
  | 'collared_shirt'
  | 'nehru_jacket'
  | 'choli_blouse'
  | 'sherwani'
  | 'saree_blouse';

export type BottomStyle =
  | 'none'
  | 'jeans'
  | 'trousers'
  | 'pajama'
  | 'salwar'
  | 'churidar'
  | 'dhoti'
  | 'lungi'
  | 'saree_skirt'
  | 'shorts';

export type DrapeStyle =
  | 'none'
  | 'saree_pallu'
  | 'dupatta_shoulder'
  | 'dupatta_neck'
  | 'gamcha_shoulder'
  | 'shawl';

export type FootwearStyle = 'barefoot' | 'chappal' | 'mojari' | 'sneakers' | 'formal_shoes';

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

export interface GarmentTextile {
  primary_color: string;
  accent_color: string;
  pattern: TextilePattern;
  pattern_scale: number;
  wear: number;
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
  };
  ethnicity: {
    region: RegionPreset;
    caucasian_mix: number;
    asian_mix: number;
    african_mix: number;
  };
  face: {
    face_width: number;
    face_roundness: number;
    face_fat: number;
    cheekbones: number;
    chin_width: number;
    chin_prominence: number;
    forehead_height: number;
    nose_width: number;
    nose_length: number;
    nose_depth: number;
    nose_bridge_curve: number;
    nose_tip_angle: number;
    eye_size: number;
    eye_epicanthus: number;
    eye_tilt: number;
    eye_bags: number;
    mouth_width: number;
    lip_fullness: number;
    smile: number;
  };
  skin: {
    melanin: number;
    undertone: number;
    roughness: number;
    eye_color: string;
    bindi: BindiStyle;
    face_aging: number;
    glasses: GlassesStyle;
    glasses_color: string;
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
    headwear: HeadwearStyle;
    headwear_color: string;
    headwear_accent: string;
  };
  clothing: {
    top: TopStyle;
    top_sleeve_length: number;
    top_ease: number;
    top_textile: GarmentTextile;
    bottom: BottomStyle;
    bottom_ease: number;
    bottom_textile: GarmentTextile;
    drape: DrapeStyle;
    drape_textile: GarmentTextile;
    footwear: FootwearStyle;
    footwear_color: string;
    cull_hidden_body: boolean;
  };
  export: {
    rig_type: RigType;
    include_spring_bones: boolean;
    export_mode: ExportMode;
    material_mode: MaterialMode;
    include_blendshapes: boolean;
    animations: AnimationClipName[];
    animation_export_mode: AnimationExportMode;
    generate_lods: boolean;
    texture_size: 512 | 1024 | 2048;
    target_tris: number | null;
  };
}

export interface CharacterStats {
  triangles: number;
  vertices: number;
  draw_calls: number;
  materials: number;
  bones: number;
  spring_bones: number;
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
  wardrobe_theme: 'mixed_indian' | 'urban_modern' | 'traditional_everyday' | 'festive' | 'rural_village';
  regions: RegionPreset[];
  export: CharacterSpec['export'];
  output_dir?: string | null;
}

declare global {
  interface Window {
    manasDesktop?: {
      isElectron: boolean;
      getEngineUrl: () => Promise<string>;
      pickDirectory: (title?: string) => Promise<string | null>;
      openFolder: (folderPath: string) => Promise<void>;
    };
  }
}
