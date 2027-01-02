import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  User,
  Smile,
  Scissors,
  Shirt,
  Download,
  FolderOutput,
  Users,
  Shuffle,
  CheckCircle2,
  Loader2,
  Gamepad2,
  Palette,
  Clapperboard,
  Save,
  FolderOpen,
  Undo2,
  Redo2,
  HelpCircle,
  Eye,
  EyeOff,
  Layers,
  Mouse,
  PanelRight,
  ShieldCheck,
  Box,
} from 'lucide-react';
import type {
  AnimationClipName,
  AssetsCatalog,
  BonePose,
  CharacterSpec,
  CharacterStats,
  CustomAnimationClip,
  ExportProfile,
  FaceTextureOverlay,
  GarmentTextile,
  KeyframeInterpolation,
  RandomizeFilters,
  SavedCharacterProject,
  SavedHairstyleItem,
  SavedWardrobeItem,
} from './types';
import {
  bakeCustomClothPattern,
  bakeHairLoomAsset,
  deleteAnimationFromLibrary,
  deleteCharacterProject,
  deleteHairFromLibrary,
  deleteWardrobeFromLibrary,
  downloadBlenderExport,
  downloadCharacterExport,
  downloadModularAssetGlb,
  downloadModularClothingGlb,
  downloadSharedAnimationLibraryGlb,
  exportToDisk,
  fetchAssetsCatalog,
  fetchCollisionCapsules,
  fetchEngineHealth,
  fetchPresets,
  fetchPreviewGlb,
  fetchSavedAnimationLibrary,
  fetchSavedHairLibrary,
  fetchSavedWardrobeLibrary,
  listSavedCharacters,
  randomizeFilteredCharacter,
  saveAnimationToLibrary,
  saveCharacterProject,
  saveHairToLibrary,
  saveWardrobeToLibrary,
} from './api';
import {
  Viewport3D,
  sampleCustomClipPose,
  type ClothBakePayload,
  type HairBakePayload,
  type IKHandleId,
  type PreviewPropKind,
  type PropSocketId,
  type RagdollCapsuleSpec,
} from './components/Viewport3D';
import { AnimationTimeline } from './components/AnimationTimeline';
import { AnimationStudioPanel } from './components/AnimationStudioPanel';
import { WardrobeStudioPanel } from './components/WardrobeStudioPanel';
import { ClothDesignerPanel, type ClothGizmoMode, type ClothSlotId } from './components/ClothDesignerPanel';
import { HairStudioPanel } from './components/HairStudioPanel';
import { BodyProportionsPanel } from './components/BodyProportionsPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import {
  createStarterPatternProject,
  type ArrangementZone,
  type ClothPatternProject,
} from './utils/patternMesher';
import {
  createInitialHairLoomProject,
  DEFAULT_EYEBROWS_MODIFIERS,
  type HairBrushTool,
  type HairLoomLayer,
  type HairLoomProject,
  type HairPinStyle,
} from './utils/hairLoomEngine';
import { TextileDecalStudio } from './components/TextileDecalStudio';
import {
  CharacterLibraryPanel,
  EffortlessAssetImporter,
  FacePhotoOverlayPanel,
  PortraitRendererPanel,
  SimpleTextureSlot,
  SmartRandomizerPanel,
} from './components/DesignStudioPanels';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './components/Controls';
import { BatchFactoryModal } from './components/BatchFactoryModal';
import { ExportGlbModal } from './components/ExportGlbModal';
import { mirrorFullPose } from './utils/ikSolver';

type WorkspaceMode = 'design' | 'wardrobe' | 'hair' | 'animation';
type DesignTab = 'presets' | 'body' | 'face' | 'hair' | 'clothing' | 'export';
type ClothSubTab = 'garments' | 'textures' | 'import';
type GarmentCategoryTab = 'top' | 'bottom' | 'drape' | 'accessories';

const HAIR_LOOM_STORAGE_KEY = 'manas_hair_loom_draft_v6';

const ALL_ANIMATIONS: { id: AnimationClipName; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'namaste', label: 'Namaste' },
  { id: 'head_wobble', label: 'Head Wobble' },
  { id: 'sit_crosslegged', label: 'Floor Cross-Legged' },
  { id: 'squat', label: 'Resting Squat' },
  { id: 'sit_chair', label: 'Sit (Chair)' },
  { id: 'talk_gesture', label: 'Talk Gesture' },
  { id: 'wave', label: 'Wave' },
  { id: 'celebrate', label: 'Celebrate' },
];

const DEFAULT_FACE_OVERLAY: FaceTextureOverlay = {
  image_b64: null,
  offset_x: 0,
  offset_y: 0,
  scale_x: 1.0,
  scale_y: 1.0,
  rotation_deg: 0,
  blend: 0.92,
  feather: 0.28,
  match_skin_tone: true,
};

const DEFAULT_RANDOMIZE_FILTERS: RandomizeFilters = {
  seed: 1001,
  gender_mode: 'any',
  age_min: 0.22,
  age_max: 0.72,
  melanin_min: 0.22,
  melanin_max: 0.85,
  randomize_body: true,
  randomize_face: true,
  randomize_skin: true,
  randomize_hair: true,
  facial_hair_mode: 'auto',
  headwear_mode: 'exclude',
  glasses_mode: 'allow',
  randomize_clothing: true,
  clothing_source: 'saved_only',
  saved_wardrobe_names: [],
  wardrobe_theme: 'mixed',
  randomize_footwear: false,
};

const DEFAULT_SPEC: CharacterSpec = {
  name: 'Manas_Character',
  seed: 101,
  style_mode: 'semi_realistic_midpoly',
  shading_mode: 'smooth',
  body: {
    gender: 0.95, age: 0.36, weight: 0.48, muscle: 0.54, height: 0.56,
    shoulders: 0.14, waist: 0, hips: 0, belly: 0, chest_bust: 0,
    arm_thickness: 0, leg_thickness: 0, stylized_head_scale: 0,
    stylized_proportions: 0, posture_slouch: 0, neck_length: 0, neck_thickness: 0,
    shoulder_slope: 0, chest_depth: 0, upper_back_width: 0, arm_length: 0,
    forearm_thickness: 0, hand_size: 0, torso_length: 0, waist_depth: 0,
    belly_sag: 0, glutes: 0, pelvis_width: 0, leg_length: 0,
    thigh_thickness: 0, calf_thickness: 0, foot_size: 0,
  },
  structure: { basis_a: 0.50, basis_b: 0.35, basis_c: 0.15 },
  face: {
    face_width: 0, face_height: 0, face_roundness: 0, face_diamond: 0, face_fat: 0,
    cheekbones: 0.15, cheek_fullness: 0, chin_width: 0, chin_height: 0, chin_prominence: 0.22,
    forehead_height: 0, nose_width: 0, nose_length: 0, nose_depth: 0.28, nose_bridge_curve: 0.2,
    nose_hump: 0, nose_tip_angle: 0, eye_size: 0, eye_epicanthus: 0, eye_tilt: 0, eye_bags: 0,
    mouth_width: 0, lip_fullness: 0, smile: 0.15, jaw_width: 0, ear_size: 0, brow_prominence: 0,
  },
  skin: {
    melanin: 0.48, undertone: 0.30, roughness: 0.62, eye_color: '#2a1a10',
    bindi: 'none', face_aging: 0.08, glasses: 'none', glasses_color: '#1c1c20',
    face_overlay: DEFAULT_FACE_OVERLAY,
    body_decals: [],
  },
  hair: {
    render_mode: 'stylized_solid', style: 'side_part', length: 0.42, volume: 0.58,
    color: '#15110f', graying: 0, facial_hair: 'stubble', facial_hair_density: 0.55,
    facial_hair_3d_volume: false, headwear: 'none', headwear_color: '#d95b26', headwear_accent: '#1d2b44',
    beard_cheek_height: 0.5, beard_neck_trim: 0.5, beard_fade_softness: 0.45, beard_sideburn_length: 0.55,
    eyebrows_custom_mhclo: null,
  },
  clothing: {
    top: 'none', top_neckline: 'mandarin_collar', top_neck_depth: 0.35,
    top_hem_length: 0.72, top_sleeve_length: 0.92, top_ease: 0.45, top_flare: 0.35,
    top_textile: {
      primary_color: '#d97724', accent_color: '#f2c94c', pattern: 'zari_border',
      pattern_scale: 1, border_width: 0.15, roughness_bias: 0, wear: 0.08, decals: [],
    },
    bottom: 'none', bottom_waist_rise: 0.55, bottom_length: 0.95, bottom_ease: 0.45,
    bottom_pleat_count: 7, bottom_pleat_depth: 0.55,
    bottom_textile: {
      primary_color: '#f0eadc', accent_color: '#d9c6a3', pattern: 'solid_cotton',
      pattern_scale: 1, border_width: 0.15, roughness_bias: 0, wear: 0.08, decals: [],
    },
    drape: 'none', drape_width: 0.55, drape_length: 0.68,
    drape_textile: {
      primary_color: '#a3162b', accent_color: '#f2c94c', pattern: 'zari_border',
      pattern_scale: 1, border_width: 0.18, roughness_bias: 0, wear: 0.06, decals: [],
    },
    footwear: 'barefoot', footwear_color: '#383430', footwear_accent: '#e8e4dc',
    modesty_underwear: true, cull_hidden_body: true,
  },
  export: {
    rig_type: 'godot_humanoid', include_spring_bones: true, include_ik_helpers: true,
    export_mode: 'baked_single', material_mode: 'orm_atlas', include_blendshapes: true,
    animations: ['idle', 'walk', 'run', 'namaste', 'head_wobble', 'sit_crosslegged'],
    custom_animations: [], animation_export_mode: 'embedded',
    generate_lods: false, texture_size: 1024, target_tris: null,
  },
};

export function App() {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('design');
  const [activeTab, setActiveTab] = useState<DesignTab>('body');
  const [clothSubTab, setClothSubTab] = useState<ClothSubTab>('garments');
  const [garmentCategory, setGarmentCategory] = useState<GarmentCategoryTab>('top');
  const [texTarget, setTexTarget] = useState<'top_textile' | 'bottom_textile' | 'drape_textile'>('top_textile');

  const [spec, setSpec] = useState<CharacterSpec>(DEFAULT_SPEC);
  const [presets, setPresets] = useState<Record<string, CharacterSpec>>({});
  const [catalog, setCatalog] = useState<AssetsCatalog | null>(null);
  const [randFilters, setRandFilters] = useState<RandomizeFilters>(DEFAULT_RANDOMIZE_FILTERS);
  const [randomizing, setRandomizing] = useState(false);

  const [glbBuffer, setGlbBuffer] = useState<ArrayBuffer | null>(null);
  const [stats, setStats] = useState<CharacterStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [selectedClothPieceId, setSelectedClothPieceId] = useState<string | null>(null);
  const [pickBodyZone3D, setPickBodyZone3D] = useState(false);
  const [lastPickedZone3D, setLastPickedZone3D] = useState<{ zone: ArrangementZone; nonce: number } | null>(null);
  const [clothGizmoMode, setClothGizmoMode] = useState<ClothGizmoMode>('translate');
  const [pinFeetRootIK, setPinFeetRootIK] = useState(true);
  const modalTriggerRef = useRef<((mode: 'grab' | 'rotate' | 'scale') => void) | null>(null);
  const modalActiveRef = useRef<boolean>(false);

  // Sims 4-Style Direct 3D Body Sculpt + Body Decals Studio State
  const [bodySculptActive, setBodySculptActive] = useState(true);
  const [activeDecalId, setActiveDecalId] = useState<string | null>(null);
  const [decalPlaceMode, setDecalPlaceMode] = useState(false);

  // Manas Hair Loom 3D Manual Hair, Beard & Eyebrows Sculptor State (auto-persisted across tabs & reloads!)
  const [hairLoomProject, setHairLoomProject] = useState<HairLoomProject>(() => {
    try {
      const raw = localStorage.getItem(HAIR_LOOM_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HairLoomProject>;
        if (parsed && Array.isArray(parsed.strands)) {
          const base = createInitialHairLoomProject();
          return {
            ...base,
            ...parsed,
            eyebrowsModifiers: { ...DEFAULT_EYEBROWS_MODIFIERS, ...(parsed.eyebrowsModifiers || {}) },
            maskPoints: Array.isArray(parsed.maskPoints) ? parsed.maskPoints : [],
          };
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return createInitialHairLoomProject();
  });
  const [hairLoomActive, setHairLoomActive] = useState(false);
  const [hairBrushTool, setHairBrushTool] = useState<HairBrushTool>('orbit');
  const [hairBrushRadius, setHairBrushRadius] = useState(0.42);
  const [hairBrushStrength, setHairBrushStrength] = useState(0.65);
  const [hairPinStyle, setHairPinStyle] = useState<HairPinStyle>('ponytail');
  const [hairUndoStack, setHairUndoStack] = useState<HairLoomProject[]>([]);
  const [hairBaking, setHairBaking] = useState(false);
  const [exportingModular, setExportingModular] = useState(false);
  const [hairLiveStats, setHairLiveStats] = useState({
    hairTris: 0,
    beardTris: 0,
    eyebrowsTris: 0,
    hairStrands: 0,
    beardStrands: 0,
    eyebrowsStrands: 0,
    maskCount: 0,
  });
  const hairBakeRef = useRef<((layer: HairLoomLayer) => HairBakePayload | null) | null>(null);
  const hairGrowFromMaskRef = useRef<((opts: { layer: HairLoomLayer; length: number; density: number; width: number }) => void) | null>(null);
  const hairSimulateFallRef = useRef<((layer: HairLoomLayer, gravity: number) => void) | null>(null);

  // Saved Libraries (Characters, Wardrobe & Hairstyles)
  const [savedCharacters, setSavedCharacters] = useState<SavedCharacterProject[]>([]);
  const [savedWardrobe, setSavedWardrobe] = useState<SavedWardrobeItem[]>([]);
  const [savedHairstyles, setSavedHairstyles] = useState<SavedHairstyleItem[]>([]);

  // v7.0 Blender-Native UX, Outliner, Props, Capsules & Portrait Renderer State
  const [blenderInstalled, setBlenderInstalled] = useState(false);
  const [blenderNavMode, setBlenderNavMode] = useState(true);
  const [orthoMode, setOrthoMode] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [outlinerOpen, setOutlinerOpen] = useState(false);
  const [hiddenParts, setHiddenParts] = useState<Record<string, boolean>>({});
  const [previewProp, setPreviewProp] = useState<PreviewPropKind>('none');
  const [previewPropSocket, setPreviewPropSocket] = useState<PropSocketId>('Socket_Hand_R');
  const [customPropUrl, setCustomPropUrl] = useState<string | null>(null);
  const [showCapsules, setShowCapsules] = useState(false);
  const [capsulesData, setCapsulesData] = useState<RagdollCapsuleSpec[]>([]);
  const [stressTestActive, setStressTestActive] = useState(false);
  const frameSelectedRef = useRef<(() => void) | null>(null);
  const hipsSquatSolveRef = useRef<((hipsPatch: Partial<BonePose>) => Record<string, BonePose>) | null>(null);
  const capturePortraitRef = useRef<
    ((expression?: 'neutral' | 'happy' | 'angry' | 'surprised') => string | null) | null
  >(null);

  // Marvelous Designer-Style 2D Pattern & Live 3D Sewing State — 5 Independent Slot Workspaces!
  const [wardrobeSubMode, setWardrobeSubMode] = useState<'designer' | 'textiles'>('designer');
  const [activeClothSlot, setActiveClothSlot] = useState<ClothSlotId>('top');
  const [clothSlotProjects, setClothSlotProjects] = useState<Record<ClothSlotId, ClothPatternProject>>(() => {
    const mk = (slot: ClothSlotId, label: string): ClothPatternProject => ({
      ...createStarterPatternProject('blank'),
      id: `slot_${slot}`,
      name: `Custom ${label}`,
      slot,
    });
    return {
      top: mk('top', 'Top'),
      bottom: mk('bottom', 'Bottom'),
      drape: mk('drape', 'Drape'),
      footwear: mk('footwear', 'Shoes'),
      headgear: mk('headgear', 'Headgear'),
    };
  });
  const clothPatternProject = clothSlotProjects[activeClothSlot];
  const setClothPatternProject = useCallback(
    (updater: ClothPatternProject | ((prev: ClothPatternProject) => ClothPatternProject)) => {
      setClothSlotProjects((prevMap) => {
        const cur = prevMap[activeClothSlot];
        const next = typeof updater === 'function' ? updater(cur) : updater;
        const targetSlot: ClothSlotId = (next.slot as ClothSlotId) || activeClothSlot;
        return { ...prevMap, [targetSlot]: { ...next, slot: targetSlot } };
      });
    },
    [activeClothSlot]
  );
  const slotPieceCounts: Record<ClothSlotId, number> = {
    top: clothSlotProjects.top.pieces.length,
    bottom: clothSlotProjects.bottom.pieces.length,
    drape: clothSlotProjects.drape.pieces.length,
    footwear: clothSlotProjects.footwear.pieces.length,
    headgear: clothSlotProjects.headgear.pieces.length,
  };
  const [designerSplitPct, setDesignerSplitPct] = useState(50);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const patternUndoRef = useRef<ClothPatternProject[]>([]);
  const patternRedoRef = useRef<ClothPatternProject[]>([]);
  const lastPatternUndoTsRef = useRef(0);
  const latestPatternRef = useRef<ClothPatternProject>(clothPatternProject);
  latestPatternRef.current = clothPatternProject;
  const [patternHistoryCounts, setPatternHistoryCounts] = useState({ undo: 0, redo: 0 });

  const handleSwitchClothSlot = useCallback((slot: ClothSlotId) => {
    setClothSimRunning(false);
    setActiveClothSlot(slot);
    setSelectedClothPieceId(null);
    patternUndoRef.current = [];
    patternRedoRef.current = [];
    setPatternHistoryCounts({ undo: 0, redo: 0 });
  }, []);

  const handleChangeClothPatternProject = useCallback((next: ClothPatternProject) => {
    const now = Date.now();
    if (now - lastPatternUndoTsRef.current > 280) {
      try {
        const snap = JSON.parse(JSON.stringify(latestPatternRef.current)) as ClothPatternProject;
        patternUndoRef.current.push(snap);
        if (patternUndoRef.current.length > 40) patternUndoRef.current.shift();
        patternRedoRef.current = [];
        setPatternHistoryCounts({ undo: patternUndoRef.current.length, redo: 0 });
      } catch {
        // ignore clone errors
      }
    }
    lastPatternUndoTsRef.current = now;
    const targetSlot: ClothSlotId = (next.slot as ClothSlotId) || activeClothSlot;
    if (targetSlot !== activeClothSlot) setActiveClothSlot(targetSlot);
    setClothSlotProjects((prevMap) => ({ ...prevMap, [targetSlot]: { ...next, slot: targetSlot } }));
  }, [activeClothSlot]);

  const handleUndoPattern = useCallback(() => {
    const prev = patternUndoRef.current.pop();
    if (!prev) return;
    try {
      patternRedoRef.current.push(JSON.parse(JSON.stringify(latestPatternRef.current)) as ClothPatternProject);
    } catch {
      // ignore clone errors
    }
    setClothSlotProjects((prevMap) => ({ ...prevMap, [prev.slot]: prev }));
    setPatternHistoryCounts({ undo: patternUndoRef.current.length, redo: patternRedoRef.current.length });
    flashToast('Undo pattern edit');
  }, []);

  const handleRedoPattern = useCallback(() => {
    const next = patternRedoRef.current.pop();
    if (!next) return;
    try {
      patternUndoRef.current.push(JSON.parse(JSON.stringify(latestPatternRef.current)) as ClothPatternProject);
    } catch {
      // ignore clone errors
    }
    setClothPatternProject(next);
    setPatternHistoryCounts({ undo: patternUndoRef.current.length, redo: patternRedoRef.current.length });
    flashToast('Redo pattern edit');
  }, []);

  useEffect(() => {
    if (!isResizingSplit) return;
    const origUserSelect = document.body.style.userSelect;
    const origCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const onMove = (e: PointerEvent) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rightPct = ((rect.right - e.clientX) / Math.max(rect.width, 1)) * 100;
      setDesignerSplitPct(Math.max(26, Math.min(74, rightPct)));
    };
    const onUp = () => setIsResizingSplit(false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      document.body.style.userSelect = origUserSelect;
      document.body.style.cursor = origCursor;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isResizingSplit]);

  const [clothSimRunning, setClothSimRunning] = useState(false);
  const [clothShowThreads, setClothShowThreads] = useState(true);
  const [clothResetToken, setClothResetToken] = useState(0);
  const [bakingPattern, setBakingPattern] = useState(false);
  const clothBakeRef = useRef<(() => ClothBakePayload | null) | null>(null);

  // Animation Studio State
  const [poseMode, setPoseMode] = useState(false);
  const [selectedBone, setSelectedBone] = useState('RightUpperArm');
  const [selectedIKHandle, setSelectedIKHandle] = useState<IKHandleId | null>('IK_Hand_R');
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const [axisLock, setAxisLock] = useState<'XYZ' | 'X' | 'Y' | 'Z'>('XYZ');
  const [expressions, setExpressions] = useState<Record<string, number>>({
    Smile: 0,
    Frown: 0,
    Mouth_Open: 0,
    Mouth_Oh: 0,
    Angry_Brows: 0,
    Blink: 0,
  });
  const [bonePoses, setBonePoses] = useState<Record<string, BonePose>>({});
  const [copiedPose, setCopiedPose] = useState<Record<string, BonePose> | null>(null);
  const [autoKey, setAutoKey] = useState(false);
  const [interpolation, setInterpolation] = useState<KeyframeInterpolation>('smooth');
  const [fps, setFps] = useState(24);

  const [builtInClips, setBuiltInClips] = useState<string[]>(['Idle', 'Walk', 'Run', 'Namaste', 'HeadWobble']);
  const [savedLibrary, setSavedLibrary] = useState<CustomAnimationClip[]>([]);
  const [activeClip, setActiveClip] = useState('Idle');
  const [playing, setPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0.0);
  const [clipDuration, setClipDuration] = useState(2.6);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  // Global 40-Step Undo / Redo History Stack
  const undoStackRef = useRef<{ spec: CharacterSpec; bonePoses: Record<string, BonePose> }[]>([]);
  const redoStackRef = useRef<{ spec: CharacterSpec; bonePoses: Record<string, BonePose> }[]>([]);
  const isRestoringHistoryRef = useRef(false);
  const lastHistoryPushRef = useRef(0);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  const captureRequestRef = useRef<(() => Record<string, BonePose>) | null>(null);
  const captureSnapshotRef = useRef<(() => string | null) | null>(null);
  const cameraPresetRef = useRef<
    ((preset: 'full' | 'face' | 'hands' | 'shoes' | 'side' | 'back' | 'top' | 'wireframe') => void) | null
  >(null);
  const abortRef = useRef<AbortController | null>(null);
  const latestSpecRef = useRef<CharacterSpec>(spec);
  latestSpecRef.current = spec;
  const latestPosesRef = useRef<Record<string, BonePose>>(bonePoses);
  latestPosesRef.current = bonePoses;

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  const pushHistorySnapshot = useCallback((force = false) => {
    if (isRestoringHistoryRef.current) return;
    const now = Date.now();
    if (!force && now - lastHistoryPushRef.current < 450) return;
    lastHistoryPushRef.current = now;
    try {
      const snap = {
        spec: JSON.parse(JSON.stringify(latestSpecRef.current)) as CharacterSpec,
        bonePoses: JSON.parse(JSON.stringify(latestPosesRef.current)) as Record<string, BonePose>,
      };
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > 40) undoStackRef.current.shift();
      redoStackRef.current = [];
      setHistoryCounts({ undo: undoStackRef.current.length, redo: 0 });
    } catch {
      // ignore clone errors
    }
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    isRestoringHistoryRef.current = true;
    try {
      redoStackRef.current.push({
        spec: JSON.parse(JSON.stringify(latestSpecRef.current)),
        bonePoses: JSON.parse(JSON.stringify(latestPosesRef.current)),
      });
      setSpec(prev.spec);
      setBonePoses(prev.bonePoses);
      setHistoryCounts({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
      flashToast('Undo');
    } finally {
      setTimeout(() => {
        isRestoringHistoryRef.current = false;
      }, 60);
    }
  }, []);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    isRestoringHistoryRef.current = true;
    try {
      undoStackRef.current.push({
        spec: JSON.parse(JSON.stringify(latestSpecRef.current)),
        bonePoses: JSON.parse(JSON.stringify(latestPosesRef.current)),
      });
      setSpec(next.spec);
      setBonePoses(next.bonePoses);
      setHistoryCounts({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
      flashToast('Redo');
    } finally {
      setTimeout(() => {
        isRestoringHistoryRef.current = false;
      }, 60);
    }
  }, []);

  useEffect(() => {
    fetchPresets()
      .then((p) => {
        setPresets(p);
      })
      .catch((e) => setError(`Engine unreachable: ${e.message}`));
    fetchAssetsCatalog().then(setCatalog).catch(() => {});
    fetchSavedAnimationLibrary().then(setSavedLibrary).catch(() => {});
    fetchSavedWardrobeLibrary().then(setSavedWardrobe).catch(() => {});
    fetchSavedHairLibrary().then(setSavedHairstyles).catch(() => {});
    listSavedCharacters().then(setSavedCharacters).catch(() => {});
    fetchEngineHealth()
      .then((h) => setBlenderInstalled(Boolean(h.blender_installed)))
      .catch(() => {});
  }, []);

  // Fetch bone-relative Godot 4 Collision / Ragdoll Capsules whenever toggled ON
  useEffect(() => {
    if (!showCapsules) return;
    fetchCollisionCapsules(latestSpecRef.current)
      .then((res) => setCapsulesData(res.capsules || []))
      .catch(() => {});
  }, [showCapsules, stats]);

  const isClothDesignerActive = workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer';

  // CRITICAL ZERO-LAG FIX: Decouple `export.custom_animations` from the 3D Mesh rebuild!
  const meshOnlyKey = useMemo(() => {
    const { export: exp, ...rest } = spec;
    return JSON.stringify({
      ...rest,
      _clothDesignerFullBody: isClothDesignerActive,
      export: {
        rig_type: exp.rig_type,
        include_spring_bones: exp.include_spring_bones,
        include_ik_helpers: exp.include_ik_helpers,
        animations: exp.animations,
      },
    });
  }, [spec, isClothDesignerActive]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);
      const payload = {
        ...latestSpecRef.current,
        clothing: {
          ...latestSpecRef.current.clothing,
          // Keep full intact avatar skin (shoulders/chest/arms) while drafting & sewing 3D cloth!
          cull_hidden_body: isClothDesignerActive ? false : latestSpecRef.current.clothing.cull_hidden_body,
        },
        export: { ...latestSpecRef.current.export, custom_animations: [] },
      };
      fetchPreviewGlb(payload, ctrl.signal)
        .then(({ buffer, stats: s }) => {
          setGlbBuffer(buffer);
          setStats(s);
          setLoading(false);
        })
        .catch((e) => {
          if (e.name !== 'AbortError') {
            setError(e.message);
            setLoading(false);
          }
        });
    }, 380);
    return () => clearTimeout(timer);
  }, [meshOnlyKey, isClothDesignerActive]);

  // Full Blender Keyboard Shortcut Manager
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const lower = e.key.toLowerCase();

      // ? Shortcuts Cheatsheet
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }

      // Global Undo / Redo (dedicated 2D Pattern stack in Cloth Designer mode!)
      if (mod && lower === 'z') {
        e.preventDefault();
        if (workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer') {
          if (e.shiftKey) handleRedoPattern();
          else handleUndoPattern();
        } else {
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }
      if (mod && lower === 'y') {
        e.preventDefault();
        if (workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer') {
          handleRedoPattern();
        } else {
          handleRedo();
        }
        return;
      }

      // Blender Numpad Camera Views & Projection (Numpad 5 = Ortho/Persp, Numpad . / Home = Frame Selected!)
      if (e.code === 'Numpad1') {
        e.preventDefault();
        cameraPresetRef.current?.('full');
        return;
      }
      if (e.code === 'Numpad3') {
        e.preventDefault();
        cameraPresetRef.current?.('side');
        return;
      }
      if (e.code === 'Numpad5') {
        e.preventDefault();
        setOrthoMode((v) => {
          flashToast(!v ? 'Orthographic View (Numpad 5)' : 'Perspective View (Numpad 5)');
          return !v;
        });
        return;
      }
      if (e.code === 'Numpad7') {
        e.preventDefault();
        cameraPresetRef.current?.('top');
        return;
      }
      if (e.code === 'Numpad9') {
        e.preventDefault();
        cameraPresetRef.current?.('back');
        return;
      }
      if (e.code === 'NumpadDecimal' || e.key === 'Home') {
        e.preventDefault();
        frameSelectedRef.current?.();
        return;
      }
      // Blender N = Toggle Right Properties Sidebar
      if (!mod && !e.altKey && !modalActiveRef.current && lower === 'n') {
        e.preventDefault();
        setSidebarVisible((v) => !v);
        return;
      }
      // Blender Alt+H = Unhide All Outliner Meshes; H = Toggle Scene Outliner
      if (!mod && !modalActiveRef.current && lower === 'h') {
        e.preventDefault();
        if (e.altKey) {
          setHiddenParts({});
          flashToast('Unhid all meshes (Alt+H)');
        } else {
          setOutlinerOpen((v) => !v);
        }
        return;
      }

      // Wardrobe Studio Blender 3D Cloth Controls (G = Move, R = Rotate, S = Scale + X/Y/Z Axis Lock!)
      if (
        workspaceMode === 'wardrobe' &&
        wardrobeSubMode === 'designer' &&
        !clothSimRunning &&
        !mod &&
        !e.altKey &&
        !modalActiveRef.current
      ) {
        if (lower === 'g') {
          e.preventDefault();
          setClothGizmoMode('translate');
          modalTriggerRef.current?.('grab');
          return;
        }
        if (lower === 'r') {
          e.preventDefault();
          setClothGizmoMode('rotate');
          modalTriggerRef.current?.('rotate');
          return;
        }
        if (lower === 's') {
          e.preventDefault();
          setClothGizmoMode('scale');
          modalTriggerRef.current?.('scale');
          return;
        }
      }

      // Animation Studio Blender Shortcuts
      if (workspaceMode === 'animation') {
        if (mod && lower === 'c') {
          e.preventDefault();
          setCopiedPose({ ...bonePoses });
          flashToast('Copied full pose (Ctrl+C)');
          return;
        }
        if (mod && lower === 'v') {
          e.preventDefault();
          if (e.shiftKey) {
            pushHistorySnapshot(true);
            const mirrored = mirrorFullPose(bonePoses);
            setBonePoses(mirrored);
            setPoseMode(true);
            flashToast('Mirrored full pose L ↔ R (Ctrl+Shift+V)');
          } else if (copiedPose) {
            pushHistorySnapshot(true);
            setBonePoses({ ...copiedPose });
            setPoseMode(true);
            flashToast('Pasted full pose (Ctrl+V)');
          }
          return;
        }
        if (e.altKey && lower === 'r') {
          e.preventDefault();
          pushHistorySnapshot(true);
          handleUpdateSingleBonePose(selectedBone, { rx: 0, ry: 0, rz: 0 });
          flashToast(`Cleared rotation on ${selectedBone} (Alt+R)`);
          return;
        }
        if (e.altKey && lower === 'g') {
          e.preventDefault();
          pushHistorySnapshot(true);
          handleUpdateSingleBonePose(selectedBone, { tx: 0, ty: 0, tz: 0 });
          flashToast(`Cleared location on ${selectedBone} (Alt+G)`);
          return;
        }
        if (e.shiftKey && lower === 'd') {
          e.preventDefault();
          const curT = scrubTime ?? currentTime;
          const targetT = Math.min(clipDuration, Math.round((curT + 0.25) * 100) / 100);
          handleDuplicateSummaryColumn(curT, targetT);
          return;
        }
        if (lower === 'i' && !mod && !e.altKey) {
          e.preventDefault();
          handleInsertKeyframe(scrubTime ?? currentTime);
          return;
        }
        if (lower === 'g' && !mod && !e.altKey) {
          e.preventDefault();
          setPoseMode(true);
          setGizmoMode('translate');
          setAxisLock('XYZ');
          if (!selectedIKHandle) setSelectedIKHandle(selectedBone === 'Hips' ? 'CTRL_COG' : 'IK_Hand_R');
          modalTriggerRef.current?.('grab');
          return;
        }
        if (lower === 'r' && !mod && !e.altKey) {
          e.preventDefault();
          setPoseMode(true);
          setSelectedIKHandle(null);
          setGizmoMode('rotate');
          setAxisLock('XYZ');
          modalTriggerRef.current?.('rotate');
          return;
        }
        if (!mod && !e.altKey && poseMode && !modalActiveRef.current && (lower === 'x' || lower === 'y' || lower === 'z')) {
          e.preventDefault();
          const ax = lower.toUpperCase() as 'X' | 'Y' | 'Z';
          setAxisLock((prev) => (prev === ax ? 'XYZ' : ax));
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          handleDeleteSummaryColumn(scrubTime ?? currentTime);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const step = 1 / fps;
          const t = Math.min(clipDuration, Math.round(((scrubTime ?? currentTime) + step) * 100) / 100);
          handleScrub(t);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (e.shiftKey) {
            handleScrub(0);
          } else {
            const step = 1 / fps;
            const t = Math.max(0, Math.round(((scrubTime ?? currentTime) - step) * 100) / 100);
            handleScrub(t);
          }
          return;
        }
      }

      // Wireframe toggle (Z outside Pose Mode & Modal Transforms)
      if (!mod && !e.altKey && lower === 'z' && !modalActiveRef.current && !(workspaceMode === 'animation' && poseMode)) {
        e.preventDefault();
        cameraPresetRef.current?.('wireframe');
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        if (workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer') {
          setClothSimRunning((r) => !r);
          return;
        }
        setScrubTime(null);
        setPoseMode(false);
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const updateSection = useCallback(
    <K extends keyof CharacterSpec>(section: K, patch: Partial<CharacterSpec[K]>) => {
      pushHistorySnapshot();
      setSpec((prev) => ({
        ...prev,
        [section]: { ...(prev[section] as object), ...(patch as object) },
      }));
    },
    [pushHistorySnapshot]
  );

  const updateTextile = (
    which: 'top_textile' | 'bottom_textile' | 'drape_textile',
    patch: Partial<GarmentTextile>
  ) => {
    pushHistorySnapshot();
    setSpec((prev) => ({
      ...prev,
      clothing: {
        ...prev.clothing,
        [which]: { ...prev.clothing[which], ...patch },
      },
    }));
  };

  const updateFaceOverlay = (patch: Partial<FaceTextureOverlay>) => {
    pushHistorySnapshot();
    setSpec((prev) => ({
      ...prev,
      skin: {
        ...prev.skin,
        face_overlay: { ...(prev.skin.face_overlay || DEFAULT_FACE_OVERLAY), ...patch },
      },
    }));
  };

  const handleSwitchWorkspace = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    if (mode === 'animation') {
      setPoseMode(true);
      setPlaying(false);
    } else {
      setPoseMode(false);
      if (mode === 'hair') {
        cameraPresetRef.current?.('face');
      } else if (mode === 'wardrobe') {
        cameraPresetRef.current?.('full');
      }
    }
  };

  const handleFilteredRandomize = async () => {
    pushHistorySnapshot(true);
    setRandomizing(true);
    const nextSeed = Math.floor(Math.random() * 90000) + 1000;
    try {
      const next = await randomizeFilteredCharacter({
        ...randFilters,
        seed: nextSeed,
        current_spec: spec,
      });
      setSpec({ ...next, export: spec.export });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRandomizing(false);
    }
  };

  // --- Bake Live 3D Simulated Cloth Pattern & Auto-Rig (Per-Vertex Thickness + 3D Buttons + Normal Map + k-NN Weights!) ---
  const handleBakeClothPattern = async () => {
    const baked = clothBakeRef.current?.();
    if (!baked || baked.positions.length === 0) {
      setError('No 2D pattern geometry to bake! Draft or select a pattern piece first.');
      return;
    }
    setClothSimRunning(false);
    setBakingPattern(true);
    try {
      const res = await bakeCustomClothPattern({
        name: clothPatternProject.name || 'Custom_Sewn_Garment',
        slot: clothPatternProject.slot,
        positions: baked.positions,
        uvs: baked.uvs,
        indices: baked.indices,
        vert_thickness_m: baked.vertThicknessM,
        buttons: baked.buttons,
      });
      await fetchAssetsCatalog().then(setCatalog).catch(() => {});
      pushHistorySnapshot(true);
      const firstPieceColor = clothPatternProject.pieces[0]?.color || '#d97724';
      const texPatch = {
        primary_color: firstPieceColor,
        pattern: 'solid_cotton' as const,
        pattern_trim_b64: baked.trimOverlayB64,
        pattern_normal_b64: baked.normalMapB64,
      };
      if (res.slot === 'top') {
        updateSection('clothing', {
          top: 'sewn_kurta',
          top_custom_mhclo: res.asset_id,
          top_textile: { ...spec.clothing.top_textile, ...texPatch },
        });
      } else if (res.slot === 'bottom') {
        updateSection('clothing', {
          bottom: 'sewn_trousers',
          bottom_custom_mhclo: res.asset_id,
          bottom_textile: { ...spec.clothing.bottom_textile, ...texPatch },
        });
      } else if (res.slot === 'footwear') {
        updateSection('clothing', {
          footwear: 'sneakers',
          footwear_color: firstPieceColor,
          footwear_custom_mhclo: res.asset_id,
        });
      } else if (res.slot === 'headgear') {
        updateSection('hair', {
          headwear: 'baseball_cap',
          headwear_color: firstPieceColor,
          headwear_custom_mhclo: res.asset_id,
        });
      } else {
        updateSection('clothing', {
          drape: 'sewn_apron_over',
          drape_custom_mhclo: res.asset_id,
          drape_textile: { ...spec.clothing.drape_textile, ...texPatch },
        });
      }
      setWardrobeSubMode('textiles');
      const btnNote = (res.buttons || 0) > 0 ? `, ${res.buttons} 3D buttons` : '';
      flashToast(`Baked & auto-rigged "${clothPatternProject.name}" (${res.tris} tris${btnNote}, normal-mapped trims) onto ${spec.name}!`);
    } catch (err: any) {
      setError(err.message || 'Failed to bake cloth pattern');
    } finally {
      setBakingPattern(false);
    }
  };

  // --- Saved Wardrobe & Hair Library Actions ---
  const handleSaveWardrobeToLibrary = async (name: string, slot: SavedWardrobeItem['slot']) => {
    const thumb = captureSnapshotRef.current?.() ?? null;
    const item: SavedWardrobeItem = {
      name,
      slot,
      thumbnail_b64: thumb,
      clothing: JSON.parse(JSON.stringify(spec.clothing)),
      pattern_project: JSON.parse(JSON.stringify(clothPatternProject)),
    };
    const updated = await saveWardrobeToLibrary(item);
    setSavedWardrobe(updated);
    flashToast(`Saved "${name}" + editable 2D pattern to Wardrobe Library!`);
  };

  const handleEquipSavedWardrobe = (item: SavedWardrobeItem) => {
    pushHistorySnapshot(true);
    if (item.pattern_project && Array.isArray(item.pattern_project.pieces)) {
      setClothPatternProject(item.pattern_project as ClothPatternProject);
    }
    const src = item.clothing;
    if (item.slot === 'full_outfit') {
      updateSection('clothing', src);
    } else if (item.slot === 'top') {
      updateSection('clothing', {
        top: src.top,
        top_neckline: src.top_neckline,
        top_neck_depth: src.top_neck_depth,
        top_hem_length: src.top_hem_length,
        top_sleeve_length: src.top_sleeve_length,
        top_ease: src.top_ease,
        top_flare: src.top_flare,
        top_side_slit: src.top_side_slit,
        top_cuff_flare: src.top_cuff_flare,
        top_waist_cinch: src.top_waist_cinch,
        top_custom_mhclo: src.top_custom_mhclo,
        top_textile: src.top_textile,
        cloth_gravity: src.cloth_gravity,
        cloth_stiffness: src.cloth_stiffness,
        cloth_sim_steps: src.cloth_sim_steps,
      });
    } else if (item.slot === 'bottom') {
      updateSection('clothing', {
        bottom: src.bottom,
        bottom_waist_rise: src.bottom_waist_rise,
        bottom_length: src.bottom_length,
        bottom_ease: src.bottom_ease,
        bottom_pleat_count: src.bottom_pleat_count,
        bottom_pleat_depth: src.bottom_pleat_depth,
        bottom_custom_mhclo: src.bottom_custom_mhclo,
        bottom_textile: src.bottom_textile,
      });
    } else if (item.slot === 'drape') {
      updateSection('clothing', {
        drape: src.drape,
        drape_width: src.drape_width,
        drape_length: src.drape_length,
        drape_textile: src.drape_textile,
      });
    } else {
      updateSection('clothing', {
        footwear: src.footwear,
        footwear_color: src.footwear_color,
        footwear_accent: src.footwear_accent,
        footwear_custom_mhclo: src.footwear_custom_mhclo,
        footwear_custom_texture_b64: src.footwear_custom_texture_b64,
      });
    }
    flashToast(`Equipped "${item.name}"!`);
  };

  const handleDeleteSavedWardrobe = async (name: string) => {
    const updated = await deleteWardrobeFromLibrary(name);
    setSavedWardrobe(updated);
    flashToast(`Removed "${name}" from Wardrobe Library`);
  };

  const handleImportSavedWardrobeJson = async (item: SavedWardrobeItem) => {
    const updated = await saveWardrobeToLibrary(item);
    setSavedWardrobe(updated);
    handleEquipSavedWardrobe(item);
  };

  const handleSaveHairToLibrary = async (name: string) => {
    const thumb = captureSnapshotRef.current?.() ?? null;
    const item: SavedHairstyleItem = {
      name,
      thumbnail_b64: thumb,
      hair: JSON.parse(JSON.stringify(spec.hair)),
    };
    const updated = await saveHairToLibrary(item);
    setSavedHairstyles(updated);
    flashToast(`Saved "${name}" to Hair Library!`);
  };

  const handleEquipSavedHair = (item: SavedHairstyleItem) => {
    pushHistorySnapshot(true);
    updateSection('hair', item.hair);
    if (item.loom_project) {
      setHairLoomProject(JSON.parse(JSON.stringify(item.loom_project)));
    }
    setHairLoomActive(false);
    flashToast(`Equipped "${item.name}"!`);
  };

  const handleDeleteSavedHair = async (name: string) => {
    const updated = await deleteHairFromLibrary(name);
    setSavedHairstyles(updated);
    flashToast(`Removed "${name}" from Hair Library`);
  };

  const handleImportSavedHairJson = async (item: SavedHairstyleItem) => {
    const updated = await saveHairToLibrary(item);
    setSavedHairstyles(updated);
    handleEquipSavedHair(item);
  };

  // Auto-persist Hair Loom draft to localStorage so sculpted Hair/Beard/Eyebrows are NEVER lost!
  useEffect(() => {
    try {
      localStorage.setItem(HAIR_LOOM_STORAGE_KEY, JSON.stringify(hairLoomProject));
    } catch {
      // ignore quota errors
    }
  }, [hairLoomProject]);

  // When leaving Hair Studio, pause active sculpting brush to Orbit (NEVER discard/hide Hair Loom draft!)
  useEffect(() => {
    if (workspaceMode !== 'hair' && hairBrushTool !== 'orbit') {
      setHairBrushTool('orbit');
    }
    if (workspaceMode !== 'wardrobe' && pickBodyZone3D) {
      setPickBodyZone3D(false);
    }
    if (workspaceMode !== 'design' && decalPlaceMode) {
      setDecalPlaceMode(false);
    }
  }, [workspaceMode]);

  // Pressing Esc while grooming hair returns immediately to Orbit mode
  useEffect(() => {
    if (!hairLoomActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && hairBrushTool !== 'orbit') {
        setHairBrushTool('orbit');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hairLoomActive, hairBrushTool]);

  const handleChangeHairLoomProject = (next: HairLoomProject, pushHistory = false) => {
    if (pushHistory) {
      setHairUndoStack((prev) => [...prev.slice(-24), JSON.parse(JSON.stringify(hairLoomProject))]);
    }
    setHairLoomProject(next);
  };

  const handleHairUndo = () => {
    setHairUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setHairLoomProject(last);
      return prev.slice(0, -1);
    });
  };

  const handlePlaceBodyDecalUV = useCallback((decalId: string, u: number, v: number) => {
    setSpec((prev) => ({
      ...prev,
      skin: {
        ...prev.skin,
        body_decals: (prev.skin.body_decals || []).map((d) =>
          d.id === decalId
            ? { ...d, u: Math.round(u * 1000) / 1000, v: Math.round(v * 1000) / 1000 }
            : d
        ),
      },
    }));
    flashToast(`Moved body decal to UV (${u.toFixed(2)}, ${v.toFixed(2)})!`);
  }, []);

  const handleBakeHairLoomLayer = async (layer: HairLoomLayer, name: string) => {
    const payload = hairBakeRef.current?.(layer);
    if (!payload) {
      setError(`Draw, mask, or choose a starter ${layer} first before baking.`);
      return;
    }
    setHairBaking(true);
    setError(null);
    try {
      const res = await bakeHairLoomAsset({
        name,
        category: layer,
        geometry_mode: payload.geometryMode,
        positions: payload.positions,
        uvs: payload.uvs,
        indices: payload.indices,
        albedo_b64: payload.albedoB64,
        normal_b64: payload.normalB64,
        head_anchor: payload.headAnchor,
        head_radius: payload.headRadius,
      });

      const nextHair: CharacterSpec['hair'] = {
        ...spec.hair,
        ...(layer === 'beard'
          ? { beard_custom_mhclo: res.asset_id }
          : layer === 'eyebrows'
            ? { eyebrows_custom_mhclo: res.asset_id }
            : { hair_custom_mhclo: res.asset_id, style: 'side_part' }),
      };

      pushHistorySnapshot(true);
      setSpec((prev) => ({ ...prev, hair: nextHair }));
      // Remove only the baked layer's draft strands/masks so the baked rigged mesh displays cleanly without losing other layers!
      setHairLoomProject((prev) => ({
        ...prev,
        strands: prev.strands.filter((s) => s.layer !== layer),
        maskPoints: (prev.maskPoints || []).filter((m) => m.layer !== layer),
        pins: layer === 'hair' ? [] : prev.pins,
      }));
      setHairBrushTool('orbit');

      const thumb = captureSnapshotRef.current?.() ?? null;
      const savedItem: SavedHairstyleItem = {
        name,
        kind: layer,
        description: `Hair Loom 3D (${payload.geometryMode === 'alpha_cards' ? 'Alpha Cards' : 'Stylized Locks'} · ${res.tris} tris)`,
        thumbnail_b64: thumb,
        hair: JSON.parse(JSON.stringify(nextHair)),
        loom_project: JSON.parse(JSON.stringify(hairLoomProject)),
        baked_asset_id: res.asset_id,
      };
      const updatedLib = await saveHairToLibrary(savedItem);
      setSavedHairstyles(updatedLib);
      flashToast(`Baked "${name}" (${res.tris.toLocaleString()} tris) to Character & Library!`);
    } catch (e: any) {
      setError(e.message || 'Hair Loom bake failed');
    } finally {
      setHairBaking(false);
    }
  };

  const handleExportModularGlb = async (
    kind: 'hair' | 'beard' | 'eyebrows' | 'hair_and_beard',
    attachMode: 'head_attachment' | 'skinned',
    filename: string
  ) => {
    setExportingModular(true);
    setError(null);
    try {
      let exportSpec = spec;
      // If user has live unbaked Hair Loom draft for the requested layer, auto-bake it seamlessly first!
      if (hairBakeRef.current) {
        const layersToBake: HairLoomLayer[] =
          kind === 'hair_and_beard' ? ['hair', 'beard'] : [kind];
        const nextHair = { ...exportSpec.hair };
        let bakedAny = false;
        for (const lyr of layersToBake) {
          const p = hairBakeRef.current(lyr);
          if (p) {
            const baked = await bakeHairLoomAsset({
              name: `${filename}_${lyr}`,
              category: lyr,
              geometry_mode: p.geometryMode,
              positions: p.positions,
              uvs: p.uvs,
              indices: p.indices,
              albedo_b64: p.albedoB64,
              normal_b64: p.normalB64,
              head_anchor: p.headAnchor,
              head_radius: p.headRadius,
            });
            if (lyr === 'beard') nextHair.beard_custom_mhclo = baked.asset_id;
            else if (lyr === 'eyebrows') nextHair.eyebrows_custom_mhclo = baked.asset_id;
            else nextHair.hair_custom_mhclo = baked.asset_id;
            bakedAny = true;
          }
        }
        if (bakedAny) {
          exportSpec = { ...exportSpec, hair: nextHair };
          setSpec(exportSpec);
        }
      }

      const downloadedName = await downloadModularAssetGlb(exportSpec, kind, attachMode, filename);
      flashToast(`Exported modular ${downloadedName} for Godot 4!`);
    } catch (e: any) {
      setError(e.message || 'Modular asset export failed');
    } finally {
      setExportingModular(false);
    }
  };

  // Save / Load Full Character Project (.manas.json)
  const handleSaveProjectJson = () => {
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${spec.name || 'Manas_Character'}.manas.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    flashToast(`Saved project ${spec.name}.manas.json`);
  };

  const handleLoadProjectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as CharacterSpec;
      if (parsed && parsed.body && parsed.clothing) {
        pushHistorySnapshot(true);
        setSpec(parsed);
        flashToast(`Loaded project "${parsed.name}"`);
      }
    } catch (err: any) {
      setError(`Invalid project file: ${err.message}`);
    }
    e.target.value = '';
  };

  // --- Animation Studio Actions ---
  const handleBatchBonePoseChange = useCallback((patch: Record<string, BonePose>) => {
    setPoseMode(true);
    setPlaying(false);
    setBonePoses((prev) => {
      const next = { ...prev };
      for (const [b, val] of Object.entries(patch)) {
        next[b] = { ...(prev[b] || { rx: 0, ry: 0, rz: 0 }), ...val };
      }
      return next;
    });
  }, []);

  const handleUpdateSingleBonePose = (boneId: string, patch: Partial<BonePose>) => {
    pushHistorySnapshot();
    setPoseMode(true);
    setPlaying(false);
    setBonePoses((prev) => {
      const merged = { ...(prev[boneId] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 }), ...patch };
      return { ...prev, [boneId]: merged };
    });
  };

  const handleMirrorSelectedBone = () => {
    let mirror = selectedBone;
    if (selectedBone.startsWith('Left')) mirror = selectedBone.replace('Left', 'Right');
    else if (selectedBone.startsWith('Right')) mirror = selectedBone.replace('Right', 'Left');
    else return;
    pushHistorySnapshot(true);
    const p = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0 };
    setBonePoses((prev) => ({ ...prev, [mirror]: { rx: p.rx, ry: -p.ry, rz: -p.rz } }));
  };

  const handleCreateCustomClip = (name: string, dur: number) => {
    pushHistorySnapshot(true);
    const exists = spec.export.custom_animations.some((c) => c.name === name);
    const finalName = exists ? `${name}_${spec.export.custom_animations.length + 1}` : name;
    const newClip: CustomAnimationClip = { name: finalName, duration: dur, tracks: [] };
    updateSection('export', { custom_animations: [...spec.export.custom_animations, newClip] });
    setActiveClip(finalName);
    setClipDuration(dur);
    setCurrentTime(0);
    setScrubTime(0);
    setPoseMode(true);
  };

  const handleDeleteCustomClip = (name: string) => {
    pushHistorySnapshot(true);
    updateSection('export', {
      custom_animations: spec.export.custom_animations.filter((c) => c.name !== name),
    });
    if (activeClip === name) setActiveClip('Idle');
  };

  const handleUpdateClipDuration = (name: string, dur: number) => {
    pushHistorySnapshot(true);
    updateSection('export', {
      custom_animations: spec.export.custom_animations.map((c) => (c.name === name ? { ...c, duration: dur } : c)),
    });
    setClipDuration(dur);
  };

  const handleInsertKeyframe = (timeSec: number, posesOverride?: Record<string, BonePose>) => {
    pushHistorySnapshot(true);
    const t = Math.round(timeSec * 100) / 100;
    const srcPoses = posesOverride ?? bonePoses;
    let targetName = activeClip;
    let list = [...spec.export.custom_animations];
    let clipIdx = list.findIndex((c) => c.name === targetName);

    if (clipIdx < 0) {
      targetName = `Custom_${list.length + 1}`;
      list.push({ name: targetName, duration: 2.0, tracks: [] });
      clipIdx = list.length - 1;
      setActiveClip(targetName);
      setClipDuration(2.0);
    }

    const clip = {
      ...list[clipIdx],
      tracks: list[clipIdx].tracks.map((tr) => ({ ...tr, keyframes: [...tr.keyframes] })),
    };
    const bonesToKey = Object.keys(srcPoses).length > 0 ? Object.keys(srcPoses) : [selectedBone];

    for (const bName of bonesToKey) {
      const p = srcPoses[bName] || { rx: 0, ry: 0, rz: 0 };
      let tr = clip.tracks.find((x) => x.bone_name === bName);
      if (!tr) {
        tr = { bone_name: bName, keyframes: [] };
        clip.tracks.push(tr);
      }
      const kf = {
        time: t,
        rx: p.rx,
        ry: p.ry,
        rz: p.rz,
        tx: bName === 'Hips' ? (p.tx ?? 0) : null,
        ty: bName === 'Hips' ? (p.ty ?? 0) : null,
        tz: bName === 'Hips' ? (p.tz ?? 0) : null,
        interpolation,
      };
      const existingIdx = tr.keyframes.findIndex((k) => Math.abs(k.time - t) < 0.025);
      if (existingIdx >= 0) tr.keyframes[existingIdx] = kf;
      else tr.keyframes.push(kf);
      tr.keyframes.sort((a, b) => a.time - b.time);
    }

    list[clipIdx] = clip;
    updateSection('export', { custom_animations: list });
    flashToast(`Keyed ${bonesToKey.length} bone(s) @ ${t.toFixed(2)}s`);
  };

  const handleDeleteKeyframe = (boneName: string, timeSec: number) => {
    pushHistorySnapshot(true);
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks
          .map((tr) =>
            tr.bone_name === boneName
              ? { ...tr, keyframes: tr.keyframes.filter((k) => Math.abs(k.time - timeSec) > 0.025) }
              : tr
          )
          .filter((tr) => tr.keyframes.length > 0),
      };
    });
    updateSection('export', { custom_animations: list });
  };

  const handleMoveKeyframe = (boneName: string, oldTime: number, newTime: number) => {
    pushHistorySnapshot();
    const clamped = Math.max(0, Math.min(clipDuration, Math.round(newTime * 100) / 100));
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks.map((tr) => {
          if (tr.bone_name !== boneName) return tr;
          const moved = tr.keyframes.find((k) => Math.abs(k.time - oldTime) < 0.025);
          if (!moved) return tr;
          const others = tr.keyframes.filter(
            (k) => Math.abs(k.time - oldTime) >= 0.025 && Math.abs(k.time - clamped) >= 0.02
          );
          return {
            ...tr,
            keyframes: [...others, { ...moved, time: clamped }].sort((a, b) => a.time - b.time),
          };
        }),
      };
    });
    updateSection('export', { custom_animations: list });
  };

  const handleMoveSummaryColumn = (oldTime: number, newTime: number) => {
    pushHistorySnapshot();
    const clamped = Math.max(0, Math.min(clipDuration, Math.round(newTime * 100) / 100));
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks.map((tr) => {
          const moved = tr.keyframes.find((k) => Math.abs(k.time - oldTime) < 0.03);
          if (!moved) return tr;
          const others = tr.keyframes.filter(
            (k) => Math.abs(k.time - oldTime) >= 0.03 && Math.abs(k.time - clamped) >= 0.02
          );
          return {
            ...tr,
            keyframes: [...others, { ...moved, time: clamped }].sort((a, b) => a.time - b.time),
          };
        }),
      };
    });
    updateSection('export', { custom_animations: list });
  };

  const handleDuplicateSummaryColumn = (sourceTime: number, targetTime: number) => {
    pushHistorySnapshot(true);
    const clamped = Math.max(0, Math.min(clipDuration, Math.round(targetTime * 100) / 100));
    let count = 0;
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks.map((tr) => {
          const src = tr.keyframes.find((k) => Math.abs(k.time - sourceTime) < 0.035);
          if (!src) return tr;
          count += 1;
          const others = tr.keyframes.filter((k) => Math.abs(k.time - clamped) >= 0.02);
          return {
            ...tr,
            keyframes: [...others, { ...src, time: clamped }].sort((a, b) => a.time - b.time),
          };
        }),
      };
    });
    if (count > 0) {
      updateSection('export', { custom_animations: list });
      setScrubTime(clamped);
      setCurrentTime(clamped);
      flashToast(`Duplicated pose column (${count} tracks) → ${clamped.toFixed(2)}s`);
    }
  };

  const handleDeleteSummaryColumn = (timeSec: number) => {
    pushHistorySnapshot(true);
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks
          .map((tr) => ({
            ...tr,
            keyframes: tr.keyframes.filter((k) => Math.abs(k.time - timeSec) > 0.03),
          }))
          .filter((tr) => tr.keyframes.length > 0),
      };
    });
    updateSection('export', { custom_animations: list });
    flashToast(`Deleted keyframes @ ${timeSec.toFixed(2)}s`);
  };

  const handleMakeLoopSeamless = () => {
    const target = spec.export.custom_animations.find((c) => c.name === activeClip);
    if (!target || target.tracks.length === 0) return;
    pushHistorySnapshot(true);
    const dur = target.duration;
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks.map((tr) => {
          if (!tr.keyframes.length) return tr;
          const sorted = [...tr.keyframes].sort((a, b) => a.time - b.time);
          const first = sorted[0];
          const withoutEnd = sorted.filter((k) => Math.abs(k.time - dur) >= 0.03);
          return {
            ...tr,
            keyframes: [...withoutEnd, { ...first, time: dur }].sort((a, b) => a.time - b.time),
          };
        }),
      };
    });
    updateSection('export', { custom_animations: list });
    flashToast(`Loop made seamless! Frame 0.00s copied → ${dur.toFixed(2)}s`);
  };

  const handleCaptureFrameToPose = () => {
    if (!captureRequestRef.current) return;
    pushHistorySnapshot(true);
    const snap = captureRequestRef.current();
    setBonePoses(snap);
    setPoseMode(true);
    setPlaying(false);
    flashToast('Captured live frame into Pose Mode!');
  };

  const handleScrub = (t: number | null) => {
    setScrubTime(t);
    if (t !== null) {
      setCurrentTime(t);
      setPlaying(false);
      const custom = spec.export.custom_animations.find((c) => c.name === activeClip);
      if (custom) setBonePoses(sampleCustomClipPose(custom, t));
    }
  };

  const handleSaveClipToLibrary = async (clip: CustomAnimationClip) => {
    const updated = await saveAnimationToLibrary(clip);
    setSavedLibrary(updated);
    flashToast(`Saved "${clip.name}" to Library — reusable on ANY character!`);
  };

  const handleLoadSavedClipOntoCharacter = (clip: CustomAnimationClip) => {
    pushHistorySnapshot(true);
    const others = spec.export.custom_animations.filter((c) => c.name !== clip.name);
    updateSection('export', { custom_animations: [...others, clip] });
    setActiveClip(clip.name);
    setClipDuration(clip.duration);
    setPoseMode(false);
    setScrubTime(null);
    setPlaying(true);
    flashToast(`Applied "${clip.name}" onto ${spec.name}!`);
  };

  const handleDeleteSavedClip = async (clipName: string) => {
    const updated = await deleteAnimationFromLibrary(clipName);
    setSavedLibrary(updated);
    flashToast(`Removed "${clipName}" from Saved Library`);
  };

  const handleImportClipJson = async (clip: CustomAnimationClip) => {
    const updated = await saveAnimationToLibrary(clip);
    setSavedLibrary(updated);
    handleLoadSavedClipOntoCharacter(clip);
  };

  const hasUnbakedDrafts = useMemo(() => {
    const liveCloth =
      workspaceMode === 'wardrobe' &&
      wardrobeSubMode === 'designer' &&
      clothPatternProject.pieces.length > 0;
    const liveHair =
      hairLoomActive &&
      hairLoomProject.strands.length > 0;
    return liveCloth || liveHair;
  }, [workspaceMode, wardrobeSubMode, clothPatternProject.pieces.length, hairLoomActive, hairLoomProject.strands.length]);

  /** Bug #3 Fix: Automatically bake any live unbaked Cloth Pattern or Hair Loom draft before GLB/Blender export! */
  const ensurePendingDraftsBaked = async (baseSpec: CharacterSpec): Promise<CharacterSpec> => {
    let nextSpec: CharacterSpec = JSON.parse(JSON.stringify(baseSpec));

    // 1. Auto-bake live 3D Cloth Pattern if active & non-empty
    if (workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer' && clothPatternProject.pieces.length > 0) {
      const baked = clothBakeRef.current?.();
      if (baked && baked.positions.length > 0) {
        try {
          const res = await bakeCustomClothPattern({
            name: clothPatternProject.name || 'Custom_Sewn_Garment',
            slot: clothPatternProject.slot,
            positions: baked.positions,
            uvs: baked.uvs,
            indices: baked.indices,
            vert_thickness_m: baked.vertThicknessM,
            buttons: baked.buttons,
          });
          const firstColor = clothPatternProject.pieces[0]?.color || '#d97724';
          const texPatch = {
            primary_color: firstColor,
            pattern: 'solid_cotton' as const,
            pattern_trim_b64: baked.trimOverlayB64,
            pattern_normal_b64: baked.normalMapB64,
          };
          if (res.slot === 'top') {
            nextSpec.clothing = {
              ...nextSpec.clothing,
              top: 'sewn_kurta',
              top_custom_mhclo: res.asset_id,
              top_textile: { ...nextSpec.clothing.top_textile, ...texPatch },
            };
          } else if (res.slot === 'bottom') {
            nextSpec.clothing = {
              ...nextSpec.clothing,
              bottom: 'sewn_trousers',
              bottom_custom_mhclo: res.asset_id,
              bottom_textile: { ...nextSpec.clothing.bottom_textile, ...texPatch },
            };
          } else if (res.slot === 'footwear') {
            nextSpec.clothing = {
              ...nextSpec.clothing,
              footwear: 'sneakers',
              footwear_color: firstColor,
              footwear_custom_mhclo: res.asset_id,
            };
          } else if (res.slot === 'headgear') {
            nextSpec.hair = {
              ...nextSpec.hair,
              headwear: 'baseball_cap',
              headwear_color: firstColor,
              headwear_custom_mhclo: res.asset_id,
            };
          } else {
            nextSpec.clothing = {
              ...nextSpec.clothing,
              drape: 'sewn_apron_over',
              drape_custom_mhclo: res.asset_id,
              drape_textile: { ...nextSpec.clothing.drape_textile, ...texPatch },
            };
          }
        } catch {
          // continue with current spec if auto-bake fails
        }
      }
    }

    // 2. Auto-bake live Hair Loom layers if active & has sculpted strands
    if (hairLoomActive && hairLoomProject.strands.length > 0 && hairBakeRef.current) {
      const layers: HairLoomLayer[] = ['hair', 'beard', 'eyebrows'];
      for (const layer of layers) {
        const hasStrands = hairLoomProject.strands.some((s) => (s.layer || 'hair') === layer);
        if (!hasStrands) continue;
        const payload = hairBakeRef.current(layer);
        if (!payload || payload.positions.length === 0) continue;
        try {
          const res = await bakeHairLoomAsset({
            name: `${nextSpec.name}_${layer}`,
            category: layer,
            geometry_mode: payload.geometryMode,
            positions: payload.positions,
            uvs: payload.uvs,
            indices: payload.indices,
            albedo_b64: payload.albedoB64,
            normal_b64: payload.normalB64,
            head_anchor: payload.headAnchor,
            head_radius: payload.headRadius,
          });
          if (layer === 'hair') nextSpec.hair = { ...nextSpec.hair, hair_custom_mhclo: res.asset_id };
          else if (layer === 'beard') nextSpec.hair = { ...nextSpec.hair, beard_custom_mhclo: res.asset_id };
          else nextSpec.hair = { ...nextSpec.hair, eyebrows_custom_mhclo: res.asset_id };
        } catch {
          // ignore
        }
      }
    }

    return nextSpec;
  };

  const handleChangeExportProfile = (profile: ExportProfile) => {
    if (profile === 'blender') {
      updateSection('export', {
        export_profile: 'blender',
        export_mode: 'modular_parts',
        material_mode: 'multi_material',
        include_blendshapes: true,
      });
      updateSection('clothing', { cull_hidden_body: false });
    } else if (profile === 'unreal5') {
      updateSection('export', {
        export_profile: 'unreal5',
        rig_type: 'mixamo',
        export_mode: 'baked_single',
        material_mode: 'multi_material',
        root_motion: true,
      });
    } else if (profile === 'unity') {
      updateSection('export', {
        export_profile: 'unity',
        rig_type: 'godot_humanoid',
        export_mode: 'baked_single',
        material_mode: 'orm_atlas',
      });
    } else {
      updateSection('export', {
        export_profile: 'godot4',
        rig_type: 'godot_humanoid',
        export_mode: 'baked_single',
        material_mode: 'orm_atlas',
        include_blendshapes: true,
      });
      updateSection('clothing', { cull_hidden_body: true });
    }
  };

  const handleExportDownload = async (customFilename?: string) => {
    const cleanStem = (customFilename || spec.name || 'Manas_Character').trim();
    setExporting(true);
    try {
      const readySpec = await ensurePendingDraftsBaked({ ...spec, name: cleanStem });
      const fn = await downloadCharacterExport(readySpec, cleanStem);
      setSpec(readySpec);
      setExportModalOpen(false);
      flashToast(`Exported ${fn}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportBlender = async (customFilename?: string) => {
    const cleanStem = (customFilename || spec.name || 'Manas_Character').trim();
    setExporting(true);
    try {
      const readySpec = await ensurePendingDraftsBaked({ ...spec, name: cleanStem });
      const { filename, format } = await downloadBlenderExport(readySpec, cleanStem, true);
      setSpec(readySpec);
      setExportModalOpen(false);
      flashToast(
        format === 'blend'
          ? `Exported native Blender file ${filename}!`
          : `Exported ${filename} (includes modular .glb + Blender 4.x Add-on + import script)!`
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportModularClothing = async (
    slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headwear',
    customFilename?: string
  ) => {
    setExporting(true);
    try {
      const readySpec = await ensurePendingDraftsBaked(spec);
      const fn = await downloadModularClothingGlb(readySpec, slot, customFilename);
      flashToast(`Exported standalone rigged ${slot}: ${fn}!`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadCapsulesJson = async (customFilename?: string) => {
    const cleanStem = (customFilename || spec.name || 'Manas_Character').trim();
    try {
      const data = await fetchCollisionCapsules(spec);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanStem}_Ragdoll_Capsules.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flashToast(`Downloaded ${data.count} Godot 4 Collision Capsules (.json)!`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleExportSaveAsElectron = async (customFilename?: string) => {
    const cleanStem = (customFilename || spec.name || 'Manas_Character').trim();
    if (window.manasDesktop?.pickSaveFile) {
      const picked = await window.manasDesktop.pickSaveFile(`${cleanStem}.glb`, 'Save Character as .GLB');
      if (!picked) return;
      setExporting(true);
      try {
        const chosenName = picked.baseName || cleanStem;
        const readySpec = await ensurePendingDraftsBaked({ ...spec, name: chosenName });
        const res = await exportToDisk(readySpec, picked.dir, chosenName);
        setSpec(readySpec);
        setExportModalOpen(false);
        flashToast(`Saved ${chosenName}.glb (${res.files.length} file(s)) to ${picked.dir}`);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setExporting(false);
      }
      return;
    }
    if (window.manasDesktop?.pickDirectory) {
      const dir = await window.manasDesktop.pickDirectory('Choose Godot Project Folder');
      if (!dir) return;
      setExporting(true);
      try {
        const readySpec = await ensurePendingDraftsBaked({ ...spec, name: cleanStem });
        const res = await exportToDisk(readySpec, dir, cleanStem);
        setSpec(readySpec);
        setExportModalOpen(false);
        flashToast(`Saved ${cleanStem}.glb (${res.files.length} file(s)) to ${dir}`);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setExporting(false);
      }
      return;
    }
    return handleExportDownload(cleanStem);
  };

  // --- .manas Character Project Library Handlers ---
  const handleSaveCharacterToLibrary = async (name: string, tags: string[]) => {
    const thumb = captureSnapshotRef.current?.() ?? null;
    const item: SavedCharacterProject = {
      id: `char_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
      name,
      tags,
      thumbnail_b64: thumb,
      updated_at: new Date().toISOString(),
      spec: JSON.parse(JSON.stringify({ ...spec, name })),
      cloth_slots: JSON.parse(JSON.stringify(clothSlotProjects)),
      hair_loom: JSON.parse(JSON.stringify(hairLoomProject)),
    };
    const next = await saveCharacterProject(item);
    setSavedCharacters(next);
    flashToast(`Saved "${name}" to Character Library!`);
  };

  const handleLoadCharacterFromLibrary = (proj: SavedCharacterProject) => {
    pushHistorySnapshot(true);
    setSpec(JSON.parse(JSON.stringify(proj.spec)));
    if (proj.cloth_slots) {
      setClothSlotProjects((prev) => ({ ...prev, ...(proj.cloth_slots as any) }));
    }
    if (proj.hair_loom) {
      setHairLoomProject(proj.hair_loom as HairLoomProject);
    }
    flashToast(`Loaded character "${proj.name}"!`);
  };

  const handleDuplicateCharacterFromLibrary = async (proj: SavedCharacterProject) => {
    const copyName = `${proj.name}_Var`;
    const copy: SavedCharacterProject = {
      ...JSON.parse(JSON.stringify(proj)),
      id: `char_${Date.now()}`,
      name: copyName,
      updated_at: new Date().toISOString(),
    };
    copy.spec.name = copyName;
    const next = await saveCharacterProject(copy);
    setSavedCharacters(next);
    flashToast(`Duplicated "${copyName}"!`);
  };

  const handleDeleteCharacterFromLibrary = async (id: string) => {
    const next = await deleteCharacterProject(id);
    setSavedCharacters(next);
    flashToast('Deleted character from library');
  };

  // --- Bug #2 Fix: Route Hips X/Y/Z sliders through Foot-Pinned Squat IK! ---
  const handleHipsSliderWithSquatIK = (patch: Partial<BonePose>) => {
    setPoseMode(true);
    setPlaying(false);
    if (pinFeetRootIK && hipsSquatSolveRef.current) {
      const solved = hipsSquatSolveRef.current(patch);
      handleBatchBonePoseChange(solved);
    } else {
      handleUpdateSingleBonePose('Hips', patch);
    }
  };

  const handleUpdateClothPiece3D = useCallback(
    (
      pieceId: string,
      patch: {
        offsetX?: number;
        offsetY?: number;
        offsetZ?: number;
        rotateX?: number;
        rotateY?: number;
        rotateZ?: number;
        scale?: number;
        flipNormal?: boolean;
      }
    ) => {
      const cur = latestPatternRef.current;
      handleChangeClothPatternProject({
        ...cur,
        pieces: cur.pieces.map((p) => (p.id === pieceId ? { ...p, ...patch } : p)),
      });
    },
    [handleChangeClothPatternProject]
  );

  const activeCustomClip = spec.export.custom_animations.find((c) => c.name === activeClip) || null;

  const DESIGN_TABS: { id: DesignTab; label: string; icon: React.ReactNode }[] = [
    { id: 'presets', label: 'Presets', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'body', label: 'Body', icon: <User className="h-3.5 w-3.5" /> },
    { id: 'face', label: 'Face', icon: <Smile className="h-3.5 w-3.5" /> },
    { id: 'hair', label: 'Hair', icon: <Scissors className="h-3.5 w-3.5" /> },
    { id: 'clothing', label: 'Outfit', icon: <Shirt className="h-3.5 w-3.5" /> },
    { id: 'export', label: 'Export', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
  ];

  const isParametricTop = ['kurta_long', 'kurta_short', 'sherwani', 'nehru_jacket', 'saree_blouse', 'choli_blouse'].includes(spec.clothing.top) && !spec.clothing.top_custom_mhclo;
  const isParametricBottom = ['jeans', 'pajama', 'churidar', 'dhoti', 'lungi', 'saree_skirt'].includes(spec.clothing.bottom) && !spec.clothing.bottom_custom_mhclo;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#09090b] text-zinc-100">
      {/* Blender-Native Spacious Black & White Studio Top Header Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.09] bg-[#0e0e11] px-3 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/20 bg-white font-black tracking-tighter text-black shadow-sm">
              M
            </div>
            <span className="text-[13px] font-semibold tracking-tight text-white">Manas</span>
            <span className="rounded-full border border-white/[0.14] bg-white/[0.06] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-zinc-300">
              v7.0.1
            </span>
          </div>

          {/* Blender Workspace Tabs: Layout | Sculpt | Cloth | Groom | Animate */}
          <div className="flex rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5">
            <button
              onClick={() => {
                handleSwitchWorkspace('design');
                setActiveTab('presets');
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                workspaceMode === 'design' && activeTab === 'presets'
                  ? 'bg-white font-semibold text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Palette className="h-3.5 w-3.5" /> Layout
            </button>
            <button
              onClick={() => {
                handleSwitchWorkspace('design');
                setActiveTab('body');
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                workspaceMode === 'design' && activeTab !== 'presets'
                  ? 'bg-white font-semibold text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5" /> Sculpt
            </button>
            <button
              onClick={() => handleSwitchWorkspace('wardrobe')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                workspaceMode === 'wardrobe'
                  ? 'bg-white font-semibold text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Shirt className="h-3.5 w-3.5" /> Cloth
            </button>
            <button
              onClick={() => handleSwitchWorkspace('hair')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                workspaceMode === 'hair'
                  ? 'bg-white font-semibold text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Scissors className="h-3.5 w-3.5" /> Groom
            </button>
            <button
              onClick={() => handleSwitchWorkspace('animation')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                workspaceMode === 'animation'
                  ? 'bg-white font-semibold text-black shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" /> Animate
            </button>
          </div>

          <input
            type="text"
            value={spec.name}
            onChange={(e) => setSpec((prev) => ({ ...prev, name: e.target.value }))}
            className="hidden w-28 rounded-xl border border-white/[0.10] bg-[#09090b] px-2.5 py-1 text-[11px] font-medium text-white outline-none transition focus:border-white/50 xl:block"
            title="Character Export Name"
          />

          <div className="flex items-center gap-1">
            <button
              onClick={() => setOutlinerOpen((v) => !v)}
              title="Toggle Blender Scene Outliner & Game Budget Meter (H / Alt+H unhide all)"
              data-testid="outliner-toggle-btn"
              className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-medium transition ${
                outlinerOpen
                  ? 'border-white bg-white font-semibold text-black'
                  : 'border-white/[0.10] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">Outliner</span>
            </button>
            <button
              onClick={() => {
                setBlenderNavMode((v) => {
                  flashToast(!v ? 'Blender Keymap (MMB Orbit · Shift+MMB Pan)' : 'Trackpad Mode (LMB Orbit)');
                  return !v;
                });
              }}
              title={
                blenderNavMode
                  ? 'Blender Mouse Keymap ON (MMB Orbit, Shift+MMB Pan). Click for Trackpad Mode.'
                  : 'Trackpad Mode ON (LMB Orbit). Click for Blender Mouse Keymap.'
              }
              className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-medium transition ${
                blenderNavMode
                  ? 'border-white/30 bg-white/[0.08] text-white'
                  : 'border-white/[0.10] bg-white/[0.04] text-zinc-400 hover:text-white'
              }`}
            >
              <Mouse className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">{blenderNavMode ? 'Blender' : 'Trackpad'}</span>
            </button>
            <button
              onClick={handleUndo}
              disabled={historyCounts.undo === 0}
              title="Undo (Ctrl+Z)"
              className="rounded-xl border border-white/[0.10] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyCounts.redo === 0}
              title="Redo (Ctrl+Shift+Z)"
              className="rounded-xl border border-white/[0.10] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button onClick={handleSaveProjectJson} title="Save Character Project (.manas.json)" className="rounded-xl border border-white/[0.10] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white">
              <Save className="h-3.5 w-3.5" />
            </button>
            <label title="Open Character Project (.manas.json)" className="cursor-pointer rounded-xl border border-white/[0.10] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.1] hover:text-white">
              <FolderOpen className="h-3.5 w-3.5" />
              <input type="file" accept=".json" onChange={handleLoadProjectJson} className="hidden" />
            </label>
            <button
              onClick={() => setSidebarVisible((v) => !v)}
              title="Toggle Properties Panel (N)"
              className={`rounded-xl border p-1.5 transition ${
                sidebarVisible
                  ? 'border-white/[0.10] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                  : 'border-white bg-white text-black'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setShortcutsOpen(true)}
              title="Blender Keyboard Shortcuts (?)"
              className="rounded-xl border border-white/[0.10] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white hover:text-black"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            onClick={handleFilteredRandomize}
            disabled={randomizing}
            title="Randomize using your active filters in the Layout tab"
            className="flex items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:border-white/40 hover:bg-white/[0.12]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Randomize</span>
          </button>

          <button
            onClick={() => setBatchOpen(true)}
            title="Crowd Batch Generator"
            className="flex items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/40 hover:bg-white/[0.12] hover:text-white"
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Batch</span>
          </button>

          <button
            onClick={() => handleExportBlender(spec.name)}
            disabled={exporting}
            title={blenderInstalled ? '1-Click Native Blender (.blend) Export' : '1-Click Blender Pack (.zip + Add-on + Un-culled Modular .glb)'}
            className="flex items-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
          >
            <Box className="h-3.5 w-3.5" />
            <span>Blender</span>
          </button>

          <button
            onClick={() => setExportModalOpen(true)}
            disabled={exporting}
            data-testid="top-export-btn"
            className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-[11px] font-semibold text-black shadow-sm transition hover:bg-zinc-200 disabled:opacity-60"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : window.manasDesktop?.isElectron ? <FolderOutput className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            Export
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div ref={splitContainerRef} className="flex min-h-0 flex-1 overflow-hidden">
        {/* Collapsible Blender Scene Outliner + Game Budget Meter + Collision Capsules */}
        {outlinerOpen && (
          <aside className="flex w-52 shrink-0 flex-col border-r border-white/[0.09] bg-[#0e0e11] text-[10.5px]">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3 py-2">
              <span className="font-semibold tracking-tight text-white">Scene Outliner</span>
              <button
                type="button"
                onClick={() => setHiddenParts({})}
                title="Unhide all meshes (Alt+H)"
                className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
              >
                Alt+H
              </button>
            </div>
            <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
              {(
                [
                  'Body',
                  'Modesty',
                  'Top',
                  'Bottom',
                  'Drape',
                  'Shoes',
                  'Headgear',
                  'Hair',
                  'Beard',
                  'Eyebrows',
                  'Armature',
                ] as const
              ).map((part) => {
                const isHidden = Boolean(hiddenParts[part]);
                return (
                  <button
                    key={part}
                    type="button"
                    onClick={() =>
                      setHiddenParts((prev) => ({ ...prev, [part]: !prev[part] }))
                    }
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left transition ${
                      isHidden
                        ? 'bg-transparent text-zinc-500 line-through hover:bg-white/[0.04]'
                        : 'bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <span>{part}</span>
                    {isHidden ? (
                      <EyeOff className="h-3 w-3 text-zinc-500" />
                    ) : (
                      <Eye className="h-3 w-3 text-zinc-300" />
                    )}
                  </button>
                );
              })}

              {/* Collision / Ragdoll Capsules Toggle */}
              <div className="mt-2 border-t border-white/[0.08] pt-2">
                <button
                  type="button"
                  onClick={() => setShowCapsules((v) => !v)}
                  className={`flex w-full items-center justify-between rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
                    showCapsules
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/[0.08] bg-[#09090b] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" /> Capsules
                  </span>
                  <span>{showCapsules ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>

            {/* Live Game-Dev Performance Budget Meter */}
            {stats && (
              <div className="space-y-1.5 border-t border-white/[0.08] bg-[#0b0b0d] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    Game Budget
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[8.5px] font-bold ${
                      stats.triangles <= 15000
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : stats.triangles <= 32000
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {stats.triangles <= 15000 ? 'INDIE OPTIMAL' : stats.triangles <= 32000 ? 'MID-POLY' : 'HEAVY'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-[9.5px]">
                  <div className="rounded-lg bg-white/[0.03] px-2 py-1">
                    <div className="text-zinc-500">Tris</div>
                    <div className="font-mono font-semibold text-white">{stats.triangles.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] px-2 py-1">
                    <div className="text-zinc-500">Bones</div>
                    <div className="font-mono font-semibold text-white">{stats.bones}</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] px-2 py-1">
                    <div className="text-zinc-500">Draw Calls</div>
                    <div className="font-mono font-semibold text-white">{stats.draw_calls}</div>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] px-2 py-1">
                    <div className="text-zinc-500">Height</div>
                    <div className="font-mono font-semibold text-white">{stats.height_m.toFixed(2)}m</div>
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Viewport3D
            glbBuffer={glbBuffer}
            stats={stats}
            loading={loading}
            workspaceMode={workspaceMode}
            styleMode={spec.style_mode}
            shadingMode={spec.shading_mode}
            poseMode={poseMode}
            onPoseModeChange={(v) => {
              setPoseMode(v);
              if (v) {
                setPlaying(false);
                setStressTestActive(false);
              }
            }}
            selectedBone={selectedBone}
            onSelectBone={setSelectedBone}
            selectedIKHandle={selectedIKHandle}
            onSelectIKHandle={setSelectedIKHandle}
            gizmoMode={gizmoMode}
            onGizmoModeChange={setGizmoMode}
            axisLock={axisLock}
            onAxisLockChange={setAxisLock}
            expressions={expressions}
            bonePoses={bonePoses}
            onBatchBonePoseChange={handleBatchBonePoseChange}
            onPoseDragEnd={(finalPatch) => {
              pushHistorySnapshot(true);
              if (autoKey && workspaceMode === 'animation') {
                const merged = finalPatch ? { ...bonePoses, ...finalPatch } : bonePoses;
                handleInsertKeyframe(scrubTime ?? currentTime, merged);
              }
            }}
            activeClip={activeClip}
            customClips={spec.export.custom_animations}
            playing={playing}
            animSpeed={animSpeed}
            scrubTime={scrubTime}
            onTimeUpdate={(t, dur) => {
              setCurrentTime(t);
              setClipDuration(dur);
            }}
            onBuiltInClipsLoaded={setBuiltInClips}
            captureRequestRef={captureRequestRef}
            captureSnapshotRef={captureSnapshotRef}
            cameraPresetRef={cameraPresetRef}
            onStyleModeChange={(m) => {
              pushHistorySnapshot(true);
              setSpec((prev) => ({ ...prev, style_mode: m }));
            }}
            onShadingModeChange={(s) => {
              pushHistorySnapshot(true);
              setSpec((prev) => ({ ...prev, shading_mode: s }));
            }}
            clothSimActive={workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer'}
            clothSimRunning={clothSimRunning}
            clothShowThreads={clothShowThreads}
            clothPatternProject={clothPatternProject}
            clothColor={
              clothPatternProject.slot === 'bottom'
                ? spec.clothing.bottom_textile.primary_color
                : clothPatternProject.slot === 'drape'
                  ? spec.clothing.drape_textile.primary_color
                  : clothPatternProject.slot === 'footwear'
                    ? spec.clothing.footwear_color
                    : clothPatternProject.slot === 'headgear'
                      ? spec.hair.headwear_color
                      : spec.clothing.top_textile.primary_color
            }
            clothResetToken={clothResetToken}
            clothBakeRef={clothBakeRef}
            selectedClothPieceId={selectedClothPieceId}
            onSelectClothPiece={setSelectedClothPieceId}
            clothGizmoMode={clothGizmoMode}
            onClothGizmoModeChange={setClothGizmoMode}
            pickBodyZone3D={pickBodyZone3D}
            onPickedBodyZone3D={(zone) => {
              setLastPickedZone3D({ zone, nonce: Date.now() });
              setPickBodyZone3D(false);
              flashToast(`Assigned 3D Body Zone: ${zone.replace(/_/g, ' ')}`);
            }}
            onUpdateClothPiece3D={handleUpdateClothPiece3D}
            pinFeetRootIK={pinFeetRootIK}
            modalTriggerRef={modalTriggerRef}
            modalActiveRef={modalActiveRef}
            hairLoomActive={workspaceMode === 'hair' && hairLoomActive}
            hairLoomProject={hairLoomProject}
            hairBrushTool={hairBrushTool}
            hairBrushRadius={hairBrushRadius}
            hairBrushStrength={hairBrushStrength}
            hairPinStyle={hairPinStyle}
            onUpdateHairLoomProject={handleChangeHairLoomProject}
            hairBakeRef={hairBakeRef}
            hairGrowFromMaskRef={hairGrowFromMaskRef}
            hairSimulateFallRef={hairSimulateFallRef}
            onHairLoomStats={setHairLiveStats}
            bodySculptActive={bodySculptActive && activeTab === 'body'}
            bodyParams={spec.body}
            faceParams={spec.face}
            onPatchBody={(patch) => updateSection('body', patch)}
            onPatchFace={(patch) => updateSection('face', patch)}
            decalPlaceMode={decalPlaceMode && activeTab === 'body'}
            activeDecalId={activeDecalId}
            onPlaceBodyDecalUV={handlePlaceBodyDecalUV}
            blenderNavMode={blenderNavMode}
            orthoMode={orthoMode}
            onToggleOrtho={() => setOrthoMode((v) => !v)}
            frameSelectedRef={frameSelectedRef}
            hiddenParts={hiddenParts}
            hipsSquatSolveRef={hipsSquatSolveRef}
            previewProp={previewProp}
            previewPropSocket={previewPropSocket}
            customPropUrl={customPropUrl}
            showCapsules={showCapsules}
            capsulesData={capsulesData}
            stressTestActive={stressTestActive}
            capturePortraitRef={capturePortraitRef}
          />

          {workspaceMode !== 'animation' ? (
            <div className="flex h-10 shrink-0 items-center justify-between border-t border-white/[0.09] bg-[#111114] px-3.5 text-[10.5px]">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-zinc-500">Preview:</span>
                {['BindPose', 'Idle', 'Walk', 'Run', 'Namaste'].map((clipName) => (
                  <button
                    key={clipName}
                    onClick={() => {
                      setPoseMode(false);
                      setScrubTime(null);
                      setActiveClip(clipName);
                      setPlaying(clipName !== 'BindPose');
                    }}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      activeClip === clipName && !poseMode
                        ? 'bg-white font-semibold text-black'
                        : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {clipName === 'BindPose' ? 'A-Pose' : clipName}
                  </button>
                ))}
                {spec.export.custom_animations.map((c) => (
                  <button
                    key={c.name}
                    onClick={() => {
                      setPoseMode(false);
                      setScrubTime(null);
                      setActiveClip(c.name);
                      setPlaying(true);
                    }}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      activeClip === c.name && !poseMode
                        ? 'bg-white font-semibold text-black'
                        : 'border border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:text-white'
                    }`}
                  >
                    ★ {c.name}
                  </button>
                ))}
              </div>
              <button
                onClick={() => handleSwitchWorkspace('animation')}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.05] px-3 py-1 text-[10.5px] font-medium text-white transition hover:bg-white hover:text-black"
              >
                <Clapperboard className="h-3 w-3" /> Open Animation Studio →
              </button>
            </div>
          ) : (
            <AnimationTimeline
              builtInClips={builtInClips}
              customClips={spec.export.custom_animations}
              activeClip={activeClip}
              onSelectClip={(name) => {
                setPoseMode(false);
                setActiveClip(name);
                setPlaying(name !== 'BindPose');
              }}
              playing={playing}
              onTogglePlay={() => {
                setPoseMode(false);
                setPlaying((p) => !p);
              }}
              animSpeed={animSpeed}
              onSpeedChange={setAnimSpeed}
              currentTime={currentTime}
              duration={clipDuration}
              onScrub={handleScrub}
              poseMode={poseMode}
              autoKey={autoKey}
              onToggleAutoKey={() => setAutoKey((a) => !a)}
              interpolation={interpolation}
              onInterpolationChange={setInterpolation}
              selectedBone={selectedBone}
              onSelectBone={(b) => {
                setPoseMode(true);
                setSelectedIKHandle(null);
                setSelectedBone(b);
                setGizmoMode('rotate');
              }}
              onCreateCustomClip={handleCreateCustomClip}
              onDeleteCustomClip={handleDeleteCustomClip}
              onInsertKeyframe={handleInsertKeyframe}
              onDeleteKeyframe={handleDeleteKeyframe}
              onMoveKeyframe={handleMoveKeyframe}
              onMoveSummaryColumn={handleMoveSummaryColumn}
              onDuplicateSummaryColumn={handleDuplicateSummaryColumn}
              onDeleteSummaryColumn={handleDeleteSummaryColumn}
              onMakeLoopSeamless={handleMakeLoopSeamless}
              onCaptureFrameToPose={handleCaptureFrameToPose}
              onUpdateClipDuration={handleUpdateClipDuration}
              onSaveClipToLibrary={handleSaveClipToLibrary}
              bonePoses={bonePoses}
              fps={fps}
              onFpsChange={setFps}
            />
          )}
        </div>

        {/* Draggable Split-Screen Divider in Cloth Studio */}
        {workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize 3D viewport and 2D pattern studio"
            title="Drag to resize · Double-click for 50/50"
            onPointerDown={(e) => {
              e.preventDefault();
              setIsResizingSplit(true);
            }}
            onDoubleClick={() => setDesignerSplitPct(50)}
            className="group relative flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-[#0c0c0f] transition-colors hover:bg-white/15"
          >
            <div className="h-12 w-1 rounded-full bg-white/20 transition-colors group-hover:bg-white" />
          </div>
        )}

        {/* Right Side Inspector (Spacious Black & White Cards — Toggleable via Blender 'N' Shortcut) */}
        {sidebarVisible && (
        <aside
          style={
            workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer'
              ? { width: `${designerSplitPct}%`, minWidth: 360 }
              : undefined
          }
          className={`flex shrink-0 border-l border-white/[0.09] bg-[#0c0c0f] ${
            workspaceMode === 'wardrobe' && wardrobeSubMode === 'designer'
              ? isResizingSplit
                ? ''
                : 'transition-[width] duration-150'
              : 'w-[400px]'
          }`}
        >
          {workspaceMode === 'design' ? (
            <>
              <div className="flex w-14 shrink-0 flex-col items-center gap-1.5 border-r border-white/[0.08] bg-[#0e0e11] py-3">
                {DESIGN_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    title={t.label}
                    className={`flex w-11 flex-col items-center gap-1 rounded-xl py-2 text-[9.5px] font-medium transition ${
                      activeTab === t.id
                        ? 'bg-white font-semibold text-black shadow-sm'
                        : 'text-zinc-400 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-3.5">
                {activeTab === 'presets' && (
                  <div className="space-y-3.5">
                    <CharacterLibraryPanel
                      characters={savedCharacters}
                      currentName={spec.name}
                      onSaveCurrent={handleSaveCharacterToLibrary}
                      onLoadProject={handleLoadCharacterFromLibrary}
                      onDuplicateProject={handleDuplicateCharacterFromLibrary}
                      onDeleteProject={handleDeleteCharacterFromLibrary}
                    />
                    <PortraitRendererPanel
                      characterName={spec.name}
                      onCapturePortrait={(expr) => capturePortraitRef.current?.(expr) ?? null}
                    />
                    <SmartRandomizerPanel
                      filters={randFilters}
                      savedWardrobe={savedWardrobe}
                      onChange={(patch) => setRandFilters((prev) => ({ ...prev, ...patch }))}
                      onRun={handleFilteredRandomize}
                      busy={randomizing}
                    />
                    <Section title="Starter Character Archetypes" defaultOpen>
                      <div className="grid grid-cols-1 gap-2">
                        {Object.entries(presets).map(([key, p]) => (
                          <button
                            key={key}
                            onClick={() =>
                              setSpec({
                                ...p,
                                style_mode: spec.style_mode,
                                shading_mode: spec.shading_mode,
                                export: { ...spec.export, animations: p.export.animations },
                              })
                            }
                            className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                              spec.name === p.name
                                ? 'border-white bg-white text-black'
                                : 'border-white/[0.08] bg-[#09090b] text-zinc-200 hover:border-white/30'
                            }`}
                          >
                            <div>
                              <div className="text-[11.5px] font-semibold">{p.name.replace(/_/g, ' ')}</div>
                              <div className={`text-[9.5px] ${spec.name === p.name ? 'text-zinc-700' : 'text-zinc-500'}`}>
                                {p.clothing.top} · {p.clothing.bottom} · {p.clothing.footwear}
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                                spec.name === p.name ? 'bg-black/10 text-black' : 'bg-white/[0.06] text-zinc-400'
                              }`}
                            >
                              {p.body.gender > 0.5 ? 'Masc' : 'Fem'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </Section>
                  </div>
                )}

                {activeTab === 'body' && (
                  <BodyProportionsPanel
                    spec={spec}
                    onPatchBody={(patch) => updateSection('body', patch)}
                    onPatchFace={(patch) => updateSection('face', patch)}
                    onPatchSkin={(patch) => updateSection('skin', patch)}
                    onToggleModesty={(enabled) => updateSection('clothing', { modesty_underwear: enabled })}
                    bodySculptActive={bodySculptActive}
                    onToggleBodySculpt={(v) => {
                      setBodySculptActive(v);
                      if (v) setDecalPlaceMode(false);
                    }}
                    activeDecalId={activeDecalId}
                    onSelectDecalId={setActiveDecalId}
                    decalPlaceMode={decalPlaceMode}
                    onToggleDecalPlaceMode={(v) => {
                      setDecalPlaceMode(v);
                      if (v) setBodySculptActive(false);
                    }}
                  />
                )}

                {activeTab === 'face' && (
                  <div className="space-y-2.5">
                    <FacePhotoOverlayPanel
                      overlay={spec.skin.face_overlay || DEFAULT_FACE_OVERLAY}
                      onChange={updateFaceOverlay}
                      onZoomFace={() => cameraPresetRef.current?.('face')}
                    />
                    <Section title="Skin Tone, Eyes & Texture Slots" defaultOpen>
                      <SliderRow label="Skin Melanin" value={spec.skin.melanin} min={0} max={1} step={0.02} onChange={(v) => updateSection('skin', { melanin: v })} />
                      <SliderRow label="Undertone (Cool ↔ Warm)" value={spec.skin.undertone} min={-1} max={1} step={0.05} onChange={(v) => updateSection('skin', { undertone: v })} />
                      <SliderRow label="Skin Roughness" value={spec.skin.roughness} min={0.25} max={0.95} step={0.02} onChange={(v) => updateSection('skin', { roughness: v })} />
                      <SliderRow label="Face Aging" value={spec.skin.face_aging} min={0} max={1} step={0.05} onChange={(v) => updateSection('skin', { face_aging: v })} />
                      <SliderRow label="Skin Weathering / Sun Tan" value={spec.skin.skin_weathering ?? 0} min={0} max={1} step={0.02} onChange={(v) => updateSection('skin', { skin_weathering: v })} />
                      <SliderRow label="Sweat Sheen (Summer Gloss)" value={spec.skin.sweat_sheen ?? 0} min={0} max={1} step={0.02} onChange={(v) => updateSection('skin', { sweat_sheen: v })} />
                      <ColorRow label="Eye Iris Color" value={spec.skin.eye_color} swatches={['#2a1a10', '#3d2817', '#5a3a1e', '#4c5b3e', '#2d4459']} onChange={(v) => updateSection('skin', { eye_color: v })} />
                      <SimpleTextureSlot
                        title="Custom Full-Body Skin Texture"
                        imageB64={spec.skin.custom_skin_texture_b64}
                        blend={spec.skin.custom_skin_blend ?? 0.9}
                        onUpload={(b64) => updateSection('skin', { custom_skin_texture_b64: b64 })}
                        onClear={() => updateSection('skin', { custom_skin_texture_b64: null })}
                        onBlendChange={(v) => updateSection('skin', { custom_skin_blend: v })}
                      />
                      <SimpleTextureSlot
                        title="Custom Eye Iris Texture"
                        imageB64={spec.skin.custom_eye_texture_b64}
                        onUpload={(b64) => updateSection('skin', { custom_eye_texture_b64: b64 })}
                        onClear={() => updateSection('skin', { custom_eye_texture_b64: null })}
                      />
                      <SelectRow
                        label="Forehead Mark"
                        value={spec.skin.bindi}
                        options={[
                          { value: 'none', label: 'None' },
                          { value: 'round_red', label: 'Round Red Bindi' },
                          { value: 'round_maroon', label: 'Maroon Bindi' },
                          { value: 'round_black', label: 'Black Bindi' },
                          { value: 'long_red', label: 'Long Red Bindi' },
                          { value: 'tilak_saffron', label: 'Saffron Tilak' },
                          { value: 'vibhuti', label: 'Vibhuti Lines' },
                        ]}
                        onChange={(v) => updateSection('skin', { bindi: v as any })}
                      />
                      <SelectRow
                        label="Eyewear"
                        value={spec.skin.glasses}
                        options={[
                          { value: 'none', label: 'None' },
                          { value: 'round', label: 'Round Frames' },
                          { value: 'rectangular', label: 'Rectangular Frames' },
                          { value: 'aviator', label: 'Aviator Frames' },
                        ]}
                        onChange={(v) => updateSection('skin', { glasses: v as any })}
                      />
                    </Section>
                    <Section title="Facial Geometry">
                      <SliderRow label="Face Width" value={spec.face.face_width} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { face_width: v })} />
                      <SliderRow label="Face Roundness" value={spec.face.face_roundness} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { face_roundness: v })} />
                      <SliderRow label="Cheekbones" value={spec.face.cheekbones} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { cheekbones: v })} />
                      <SliderRow label="Chin Prominence" value={spec.face.chin_prominence} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { chin_prominence: v })} />
                      <SliderRow label="Nose Width" value={spec.face.nose_width} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { nose_width: v })} />
                      <SliderRow label="Nose Length" value={spec.face.nose_length} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { nose_length: v })} />
                      <SliderRow label="Nose Bridge Curve" value={spec.face.nose_bridge_curve} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { nose_bridge_curve: v })} />
                      <SliderRow label="Eye Size" value={spec.face.eye_size} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { eye_size: v })} />
                      <SliderRow label="Eye Tilt" value={spec.face.eye_tilt} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { eye_tilt: v })} />
                      <SliderRow label="Mouth Width" value={spec.face.mouth_width} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { mouth_width: v })} />
                      <SliderRow label="Lip Fullness" value={spec.face.lip_fullness} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { lip_fullness: v })} />
                      <SliderRow label="Expression Smile" value={spec.face.smile} min={-1} max={1} step={0.05} onChange={(v) => updateSection('face', { smile: v })} />
                    </Section>
                  </div>
                )}

                {activeTab === 'hair' && (
                  <div className="space-y-2.5">
                    <Section title="Sculpted 3D Hairstyles (MakeHuman CC0)" defaultOpen>
                      <SelectRow
                        label="Style"
                        value={spec.hair.style}
                        options={[
                          { value: 'bald', label: 'Bald / Shaved' },
                          { value: 'short_crop', label: 'Short Crop (CC0 Sculpted)' },
                          { value: 'side_part', label: 'Classic Side Part (CC0 Sculpted)' },
                          { value: 'parted_swept', label: 'Parted Swept (CC0 Sculpted)' },
                          { value: 'oiled_slick', label: 'Slick Back Volume (CC0 Sculpted)' },
                          { value: 'curly_wavy', label: 'Curly Volume (CC0 Sculpted)' },
                          { value: 'receding', label: 'Receding Hairline' },
                          { value: 'medium_bob', label: 'Layered Medium Bob (CC0 Sculpted)' },
                          { value: 'blunt_bob', label: 'Clean Blunt Bob (CC0 Sculpted)' },
                          { value: 'stylized_bob', label: 'Stylized Bob Cut (CC0 Sculpted)' },
                          { value: 'long_straight', label: 'Long Flowing (CC0 Sculpted)' },
                          { value: 'long_wavy', label: 'Long Layered Waves (CC0 Sculpted)' },
                          { value: 'braid_plait', label: 'Long Braid / Plait (CC0 Sculpted)' },
                          { value: 'juda_bun', label: 'Sculpted Juda Bun (CC0 Sculpted)' },
                          { value: 'juda_gajra', label: 'Juda Bun + Jasmine Gajra' },
                        ]}
                        onChange={(v) => updateSection('hair', { style: v as any, hair_custom_mhclo: null })}
                      />
                      <SliderRow label="Hair Length" value={spec.hair.length} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { length: v })} />
                      <SliderRow label="Hair Volume" value={spec.hair.volume} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { volume: v })} />
                      <ColorRow label="Hair Color" value={spec.hair.color} swatches={['#14110f', '#261b14', '#422c1f', '#6b4d35', '#9aa0a8']} onChange={(v) => updateSection('hair', { color: v })} />
                      <SliderRow label="Salt & Pepper Graying" value={spec.hair.graying} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { graying: v })} />
                      <SimpleTextureSlot
                        title="Custom Hair Texture Slot"
                        imageB64={spec.hair.custom_hair_texture_b64}
                        blend={spec.hair.custom_hair_blend ?? 0.85}
                        onUpload={(b64) => updateSection('hair', { custom_hair_texture_b64: b64 })}
                        onClear={() => updateSection('hair', { custom_hair_texture_b64: null })}
                        onBlendChange={(v) => updateSection('hair', { custom_hair_blend: v })}
                      />
                    </Section>
                    <Section title="Shaded Facial Hair (Natural Skin Texture)" defaultOpen>
                      <SelectRow
                        label="Beard / Mustache"
                        value={spec.hair.facial_hair}
                        options={[
                          { value: 'none', label: 'Clean Shaven' },
                          { value: 'stubble', label: 'Light Stubble Shade' },
                          { value: 'mustache_neat', label: 'Neat Mustache' },
                          { value: 'mustache_thick', label: 'Full Mustache' },
                          { value: 'goatee', label: 'Goatee' },
                          { value: 'short_beard', label: 'Trimmed Short Beard' },
                          { value: 'full_beard', label: 'Full Shaded Beard' },
                          { value: 'sikh_beard', label: 'Full Traditional Beard' },
                        ]}
                        onChange={(v) => updateSection('hair', { facial_hair: v as any })}
                      />
                      <SliderRow label="Shade Density" value={spec.hair.facial_hair_density} min={0.1} max={1} step={0.05} onChange={(v) => updateSection('hair', { facial_hair_density: v })} />
                    </Section>
                    <Section title="Headwear & Texture Slot" defaultOpen>
                      <SelectRow
                        label="Headwear Style"
                        value={spec.hair.headwear}
                        options={[
                          { value: 'none', label: 'None' },
                          { value: 'sikh_pagdi', label: 'Layered Dastar / Pagdi' },
                          { value: 'rajasthani_pagdi', label: 'Festive Tied Safa' },
                          { value: 'gandhi_topi', label: 'Folded Topi Cap' },
                          { value: 'baseball_cap', label: 'Baseball Cap' },
                        ]}
                        onChange={(v) => updateSection('hair', { headwear: v as any, headwear_custom_mhclo: null })}
                      />
                      {spec.hair.headwear !== 'none' && (
                        <>
                          <ColorRow label="Main Fabric" value={spec.hair.headwear_color} swatches={['#d95b26', '#1d3557', '#a3162b', '#f2c14e', '#f4efe4', '#161618']} onChange={(v) => updateSection('hair', { headwear_color: v })} />
                          <ColorRow label="Inner Fifty / Trim" value={spec.hair.headwear_accent} swatches={['#f2c94c', '#1d2b44', '#f4efe4', '#a3162b', '#141414']} onChange={(v) => updateSection('hair', { headwear_accent: v })} />
                          <SimpleTextureSlot
                            title="Custom Headwear Fabric Texture"
                            imageB64={spec.hair.custom_headwear_texture_b64}
                            blend={spec.hair.custom_headwear_blend ?? 0.9}
                            onUpload={(b64) => updateSection('hair', { custom_headwear_texture_b64: b64 })}
                            onClear={() => updateSection('hair', { custom_headwear_texture_b64: null })}
                            onBlendChange={(v) => updateSection('hair', { custom_headwear_blend: v })}
                          />
                        </>
                      )}
                    </Section>
                  </div>
                )}

                {activeTab === 'clothing' && (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.10] bg-[#09090b] p-1 text-[10.5px]">
                      <button
                        onClick={() => setClothSubTab('garments')}
                        className={`rounded-lg py-1.5 font-medium transition ${
                          clothSubTab === 'garments' ? 'bg-white font-semibold text-black' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Outfit &amp; Gear
                      </button>
                      <button
                        onClick={() => setClothSubTab('textures')}
                        className={`rounded-lg py-1.5 font-medium transition ${
                          clothSubTab === 'textures' ? 'bg-white font-semibold text-black' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Textures &amp; Art
                      </button>
                      <button
                        onClick={() => setClothSubTab('import')}
                        className={`rounded-lg py-1.5 font-medium transition ${
                          clothSubTab === 'import' ? 'bg-white font-semibold text-black' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Import 3D
                      </button>
                    </div>

                    {clothSubTab === 'garments' && (
                      <div className="space-y-3.5">
                        {/* Clear Dedicated Space for Top, Bottom, Drape & Accessories */}
                        <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/[0.10] bg-[#141417] p-1.5 text-[10.5px]">
                          {(
                            [
                              ['top', 'Top'],
                              ['bottom', 'Bottom'],
                              ['drape', 'Drape'],
                              ['accessories', 'Accessories'],
                            ] as const
                          ).map(([catId, lbl]) => (
                            <button
                              key={catId}
                              type="button"
                              onClick={() => setGarmentCategory(catId)}
                              className={`rounded-xl py-2 font-medium transition ${
                                garmentCategory === catId
                                  ? 'bg-white font-semibold text-black shadow-sm'
                                  : 'bg-[#09090b] text-zinc-400 hover:text-white'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>

                        {garmentCategory === 'top' && (
                          <Section title="Top Garment" badge="Upper Body" defaultOpen>
                            <select
                              value={spec.clothing.top}
                              onChange={(e) => updateSection('clothing', { top: e.target.value as any, top_custom_mhclo: null })}
                              className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-3 py-2 text-[11.5px] text-white outline-none focus:border-white/50"
                            >
                              <option value="none">None (Bare Upper)</option>
                              <optgroup label="MakeHuman CC0 Tailored Garments">
                                <option value="tshirt">Relaxed T-Shirt (MakeHuman CC0)</option>
                                <option value="mh_tshirt">Fitted T-Shirt (MakeHuman CC0)</option>
                                <option value="mh_polo">Collared Polo Shirt (MakeHuman CC0)</option>
                                <option value="mh_sweater">Long-Sleeve Pullover (MakeHuman CC0)</option>
                                <option value="mh_bodice">Fitted Blouse / Bodice (MakeHuman CC0)</option>
                              </optgroup>
                              <optgroup label="Parametric Indian Tops (Straight Hems)">
                                <option value="kurta_long">Long Kurta</option>
                                <option value="kurta_short">Short Kurta / Tunic</option>
                                <option value="sherwani">Sherwani Coat</option>
                                <option value="nehru_jacket">Nehru Jacket</option>
                                <option value="saree_blouse">Saree Blouse</option>
                                <option value="choli_blouse">Choli Blouse</option>
                              </optgroup>
                            </select>
                            {spec.clothing.top !== 'none' && (
                              <>
                                <SliderRow label="Fit / Ease" value={spec.clothing.top_ease} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { top_ease: v })} />
                                {isParametricTop && (
                                  <>
                                    <SelectRow
                                      label="Neckline"
                                      value={spec.clothing.top_neckline}
                                      options={[
                                        { value: 'mandarin_collar', label: 'Mandarin Collar' },
                                        { value: 'round', label: 'Round Neck' },
                                        { value: 'v_neck', label: 'V-Neck' },
                                        { value: 'scoop', label: 'Scoop Neck' },
                                        { value: 'boat_neck', label: 'Boat Neck' },
                                        { value: 'collared_open', label: 'Open Collar' },
                                      ]}
                                      onChange={(v) => updateSection('clothing', { top_neckline: v as any })}
                                    />
                                    <SliderRow label="Hem Length" value={spec.clothing.top_hem_length} min={0} max={1} step={0.02} onChange={(v) => updateSection('clothing', { top_hem_length: v })} />
                                    <SliderRow label="Sleeve Length" value={spec.clothing.top_sleeve_length} min={0} max={1} step={0.02} onChange={(v) => updateSection('clothing', { top_sleeve_length: v })} />
                                    <SliderRow label="Hem Flare" value={spec.clothing.top_flare} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { top_flare: v })} />
                                  </>
                                )}
                                <ColorRow
                                  label="Top Primary Color"
                                  value={spec.clothing.top_textile.primary_color}
                                  swatches={['#d97724', '#1d3557', '#a3162b', '#2b593f', '#f4efe4', '#18181b']}
                                  onChange={(v) => updateTextile('top_textile', { primary_color: v })}
                                />
                              </>
                            )}
                          </Section>
                        )}

                        {garmentCategory === 'bottom' && (
                          <Section title="Bottom Garment" badge="Lower Body" defaultOpen>
                            <select
                              value={spec.clothing.bottom}
                              onChange={(e) => updateSection('clothing', { bottom: e.target.value as any, bottom_custom_mhclo: null })}
                              className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-3 py-2 text-[11.5px] text-white outline-none focus:border-white/50"
                            >
                              <option value="none">None</option>
                              <optgroup label="MakeHuman CC0 Tailored Bottoms">
                                <option value="trousers">Tailored Trousers (MakeHuman CC0)</option>
                                <option value="salwar">Billowing Salwar / Harem (MakeHuman CC0)</option>
                                <option value="mh_long_skirt">Full Pleated Skirt / Lehenga (MakeHuman CC0)</option>
                                <option value="shorts">Tailored Shorts (MakeHuman CC0)</option>
                              </optgroup>
                              <optgroup label="Parametric Indian Bottoms (Straight Hems)">
                                <option value="pajama">Kurta Pajama</option>
                                <option value="churidar">Churidar</option>
                                <option value="jeans">Fitted Jeans</option>
                                <option value="saree_skirt">Pleated Saree Skirt</option>
                                <option value="dhoti">Dhoti Wrap</option>
                                <option value="lungi">Lungi Wrap</option>
                              </optgroup>
                            </select>
                            {spec.clothing.bottom !== 'none' && (
                              <>
                                <SliderRow label="Fit / Ease" value={spec.clothing.bottom_ease} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { bottom_ease: v })} />
                                {isParametricBottom && (
                                  <>
                                    <SliderRow label="Length" value={spec.clothing.bottom_length} min={0.2} max={1} step={0.02} onChange={(v) => updateSection('clothing', { bottom_length: v })} />
                                    <SliderRow label="Waist Rise" value={spec.clothing.bottom_waist_rise} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { bottom_waist_rise: v })} />
                                    {['saree_skirt', 'dhoti'].includes(spec.clothing.bottom) && (
                                      <>
                                        <SliderRow label="Pleat Count" value={spec.clothing.bottom_pleat_count} min={0} max={14} step={1} onChange={(v) => updateSection('clothing', { bottom_pleat_count: Math.round(v) })} />
                                        <SliderRow label="Pleat Depth" value={spec.clothing.bottom_pleat_depth} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { bottom_pleat_depth: v })} />
                                      </>
                                    )}
                                  </>
                                )}
                                <ColorRow
                                  label="Bottom Primary Color"
                                  value={spec.clothing.bottom_textile.primary_color}
                                  swatches={['#f0eadc', '#1f2937', '#2b3d54', '#5c2c2c', '#2c3e2f', '#18181b']}
                                  onChange={(v) => updateTextile('bottom_textile', { primary_color: v })}
                                />
                              </>
                            )}
                          </Section>
                        )}

                        {garmentCategory === 'drape' && (
                          <Section title="Saree Pallu / Dupatta / Drape" badge="Layer" defaultOpen>
                            <SelectRow
                              label="Drape Style"
                              value={spec.clothing.drape}
                              options={[
                                { value: 'none', label: 'None' },
                                { value: 'saree_pallu_pleated', label: 'Saree Pallu (Pinned Pleated)' },
                                { value: 'saree_pallu_flowing', label: 'Saree Pallu (Open Flowing)' },
                                { value: 'saree_pallu_front', label: 'Saree Pallu (Front / Seedha)' },
                                { value: 'dupatta_shoulder', label: 'Dupatta (One Shoulder)' },
                                { value: 'dupatta_neck', label: 'Dupatta (Front Loop)' },
                                { value: 'gamcha_shoulder', label: 'Gamcha (Shoulder)' },
                                { value: 'shawl', label: 'Winter Shawl' },
                              ]}
                              onChange={(v) => updateSection('clothing', { drape: v as any })}
                            />
                            {spec.clothing.drape !== 'none' && (
                              <>
                                <SliderRow label="Drape Width" value={spec.clothing.drape_width} min={0.2} max={1} step={0.05} onChange={(v) => updateSection('clothing', { drape_width: v })} />
                                <SliderRow label="Drop Length" value={spec.clothing.drape_length} min={0.2} max={1} step={0.05} onChange={(v) => updateSection('clothing', { drape_length: v })} />
                                <ColorRow
                                  label="Drape Color"
                                  value={spec.clothing.drape_textile.primary_color}
                                  swatches={['#a3162b', '#d97724', '#1d3557', '#f2c94c', '#f4efe4', '#18181b']}
                                  onChange={(v) => updateTextile('drape_textile', { primary_color: v })}
                                />
                              </>
                            )}
                          </Section>
                        )}

                        {garmentCategory === 'accessories' && (
                          <div className="space-y-3.5">
                            <Section title="Footwear & Shoes" badge="Feet" defaultOpen>
                              <SelectRow
                                label="Shoe Style"
                                value={spec.clothing.footwear}
                                options={[
                                  { value: 'barefoot', label: 'Barefoot' },
                                  { value: 'sneakers', label: 'Sneakers (MakeHuman CC0)' },
                                  { value: 'formal_shoes', label: 'Formal Oxfords (MakeHuman CC0)' },
                                  { value: 'boots', label: 'Ankle Boots (MakeHuman CC0)' },
                                  { value: 'mojari', label: 'Mojari / Jutti Flats (MakeHuman CC0)' },
                                  { value: 'sandals', label: 'T-Bar Sandals (MakeHuman CC0)' },
                                  { value: 'cloth_shoes', label: 'Strap Cloth Shoes (MakeHuman CC0)' },
                                  { value: 'chappal', label: 'Kolhapuri Chappal (Anatomical)' },
                                ]}
                                onChange={(v) => updateSection('clothing', { footwear: v as any, footwear_custom_mhclo: null })}
                              />
                              {spec.clothing.footwear !== 'barefoot' && (
                                <>
                                  <ColorRow label="Shoe Color" value={spec.clothing.footwear_color} swatches={['#242428', '#5c3a21', '#8b5a2b', '#1d3557', '#a3162b', '#e8e4dc']} onChange={(v) => updateSection('clothing', { footwear_color: v })} />
                                  <ColorRow label="Sole / Trim" value={spec.clothing.footwear_accent || '#e8e4dc'} swatches={['#f0ece2', '#e8c45e', '#1c1c1e', '#8b5a2b', '#d94832']} onChange={(v) => updateSection('clothing', { footwear_accent: v })} />
                                  <SimpleTextureSlot
                                    title="Custom Footwear Texture"
                                    imageB64={spec.clothing.footwear_custom_texture_b64}
                                    blend={spec.clothing.footwear_custom_texture_blend ?? 0.92}
                                    scale={spec.clothing.footwear_custom_texture_scale ?? 1.0}
                                    showScale
                                    onUpload={(b64) => updateSection('clothing', { footwear_custom_texture_b64: b64 })}
                                    onClear={() => updateSection('clothing', { footwear_custom_texture_b64: null })}
                                    onBlendChange={(v) => updateSection('clothing', { footwear_custom_texture_blend: v })}
                                    onScaleChange={(v) => updateSection('clothing', { footwear_custom_texture_scale: v })}
                                  />
                                </>
                              )}
                            </Section>

                            <Section title="Headwear & Pagdi" badge="Head" defaultOpen>
                              <SelectRow
                                label="Headwear Style"
                                value={spec.hair.headwear}
                                options={[
                                  { value: 'none', label: 'None' },
                                  { value: 'sikh_pagdi', label: 'Layered Dastar / Pagdi' },
                                  { value: 'rajasthani_pagdi', label: 'Festive Tied Safa' },
                                  { value: 'gandhi_topi', label: 'Folded Topi Cap' },
                                  { value: 'baseball_cap', label: 'Baseball Cap' },
                                ]}
                                onChange={(v) => updateSection('hair', { headwear: v as any, headwear_custom_mhclo: null })}
                              />
                              {spec.hair.headwear !== 'none' && (
                                <>
                                  <ColorRow label="Main Fabric" value={spec.hair.headwear_color} swatches={['#d95b26', '#1d3557', '#a3162b', '#f2c14e', '#f4efe4', '#161618']} onChange={(v) => updateSection('hair', { headwear_color: v })} />
                                  <ColorRow label="Inner Trim" value={spec.hair.headwear_accent} swatches={['#f2c94c', '#1d2b44', '#f4efe4', '#a3162b', '#141414']} onChange={(v) => updateSection('hair', { headwear_accent: v })} />
                                </>
                              )}
                            </Section>

                            <Section title="Eyewear, Bindi & Hair Accessories" badge="Details" defaultOpen>
                              <SelectRow
                                label="Glasses / Eyewear"
                                value={spec.skin.glasses}
                                options={[
                                  { value: 'none', label: 'None' },
                                  { value: 'round', label: 'Round Frames' },
                                  { value: 'rectangular', label: 'Rectangular Frames' },
                                  { value: 'aviator', label: 'Aviator Frames' },
                                ]}
                                onChange={(v) => updateSection('skin', { glasses: v as any })}
                              />
                              {spec.skin.glasses !== 'none' && (
                                <ColorRow
                                  label="Frame Color"
                                  value={spec.skin.glasses_color}
                                  swatches={['#1c1c20', '#5c3a21', '#b59445', '#9ca3af', '#7f1d1d']}
                                  onChange={(v) => updateSection('skin', { glasses_color: v })}
                                />
                              )}
                              <SelectRow
                                label="Forehead Mark (Bindi / Tilak)"
                                value={spec.skin.bindi}
                                options={[
                                  { value: 'none', label: 'None' },
                                  { value: 'round_red', label: 'Round Red Bindi' },
                                  { value: 'round_maroon', label: 'Maroon Bindi' },
                                  { value: 'round_black', label: 'Black Bindi' },
                                  { value: 'long_red', label: 'Long Red Bindi' },
                                  { value: 'tilak_saffron', label: 'Saffron Tilak' },
                                  { value: 'vibhuti', label: 'Vibhuti Lines' },
                                ]}
                                onChange={(v) => updateSection('skin', { bindi: v as any })}
                              />
                              <SelectRow
                                label="Hair Accessory"
                                value={spec.hair.accessory || 'none'}
                                options={[
                                  { value: 'none', label: 'None' },
                                  { value: 'gajra', label: 'Jasmine Gajra Garland' },
                                  { value: 'ribbon', label: 'Ribbon Tie' },
                                  { value: 'headband', label: 'Headband' },
                                  { value: 'hairpin', label: 'Hairpin Accent' },
                                ]}
                                onChange={(v) => updateSection('hair', { accessory: v as any })}
                              />
                            </Section>
                          </div>
                        )}
                      </div>
                    )}

                    {clothSubTab === 'textures' && (
                      <div className="space-y-3.5">
                        <PillGroup
                          label="Garment Texture & Decal Layer"
                          value={texTarget}
                          options={[
                            { value: 'top_textile', label: 'Top' },
                            { value: 'bottom_textile', label: 'Bottom' },
                            { value: 'drape_textile', label: 'Drape' },
                          ]}
                          onChange={(v) => setTexTarget(v as any)}
                        />
                        <TextileDecalStudio
                          label={texTarget === 'top_textile' ? 'Top' : texTarget === 'bottom_textile' ? 'Bottom' : 'Drape'}
                          textile={spec.clothing[texTarget]}
                          catalog={catalog}
                          onChange={(patch) => updateTextile(texTarget, patch)}
                        />
                        <Section title="All Other Material Texture Slots">
                          <SimpleTextureSlot
                            title="Footwear Texture"
                            imageB64={spec.clothing.footwear_custom_texture_b64}
                            blend={spec.clothing.footwear_custom_texture_blend ?? 0.92}
                            scale={spec.clothing.footwear_custom_texture_scale ?? 1.0}
                            showScale
                            onUpload={(b64) => updateSection('clothing', { footwear_custom_texture_b64: b64 })}
                            onClear={() => updateSection('clothing', { footwear_custom_texture_b64: null })}
                            onBlendChange={(v) => updateSection('clothing', { footwear_custom_texture_blend: v })}
                            onScaleChange={(v) => updateSection('clothing', { footwear_custom_texture_scale: v })}
                          />
                          <SimpleTextureSlot
                            title="Skin / Body Texture"
                            imageB64={spec.skin.custom_skin_texture_b64}
                            blend={spec.skin.custom_skin_blend ?? 0.9}
                            onUpload={(b64) => updateSection('skin', { custom_skin_texture_b64: b64 })}
                            onClear={() => updateSection('skin', { custom_skin_texture_b64: null })}
                            onBlendChange={(v) => updateSection('skin', { custom_skin_blend: v })}
                          />
                          <SimpleTextureSlot
                            title="Hair Texture"
                            imageB64={spec.hair.custom_hair_texture_b64}
                            blend={spec.hair.custom_hair_blend ?? 0.85}
                            onUpload={(b64) => updateSection('hair', { custom_hair_texture_b64: b64 })}
                            onClear={() => updateSection('hair', { custom_hair_texture_b64: null })}
                            onBlendChange={(v) => updateSection('hair', { custom_hair_blend: v })}
                          />
                          <SimpleTextureSlot
                            title="Headwear Texture"
                            imageB64={spec.hair.custom_headwear_texture_b64}
                            blend={spec.hair.custom_headwear_blend ?? 0.9}
                            onUpload={(b64) => updateSection('hair', { custom_headwear_texture_b64: b64 })}
                            onClear={() => updateSection('hair', { custom_headwear_texture_b64: null })}
                            onBlendChange={(v) => updateSection('hair', { custom_headwear_blend: v })}
                          />
                          <SimpleTextureSlot
                            title="Eye Iris Texture"
                            imageB64={spec.skin.custom_eye_texture_b64}
                            onUpload={(b64) => updateSection('skin', { custom_eye_texture_b64: b64 })}
                            onClear={() => updateSection('skin', { custom_eye_texture_b64: null })}
                          />
                        </Section>
                      </div>
                    )}

                    {clothSubTab === 'import' && (
                      <EffortlessAssetImporter
                        spec={spec}
                        onEquipped={(cat, aid, lbl, kind, tris) => {
                          fetchAssetsCatalog().then(setCatalog).catch(() => {});
                          if (cat === 'top') updateSection('clothing', { top_custom_mhclo: aid, top: 'mh_tshirt' });
                          else if (cat === 'bottom') updateSection('clothing', { bottom_custom_mhclo: aid, bottom: 'mh_trousers' });
                          else if (cat === 'footwear') updateSection('clothing', { footwear_custom_mhclo: aid, footwear: 'sneakers' });
                          else if (cat === 'hair') updateSection('hair', { hair_custom_mhclo: aid, style: 'short_crop' });
                          else if (cat === 'headwear') updateSection('hair', { headwear_custom_mhclo: aid, headwear: 'baseball_cap' });
                          flashToast(`Auto-rigged & equipped "${lbl}" (${kind}, ${tris} tris)!`);
                        }}
                        onUpdateAdjust={(slot, patch) => {
                          const key = `${slot}_custom_adjust` as 'top_custom_adjust' | 'bottom_custom_adjust' | 'footwear_custom_adjust';
                          const cur = spec.clothing[key] || { scale: 1, offset_y: 0, offset_z: 0, auto_conform: true };
                          updateSection('clothing', { [key]: { ...cur, ...patch } } as any);
                        }}
                        onError={(m) => setError(m)}
                      />
                    )}
                  </div>
                )}

                {activeTab === 'export' && (
                  <div className="space-y-3.5">
                    <Section title="Godot 4 Rig & Rigify IK Helpers" defaultOpen>
                      <SelectRow
                        label="Skeleton Profile"
                        value={spec.export.rig_type}
                        options={[
                          { value: 'godot_humanoid', label: 'Godot 4 SkeletonProfileHumanoid' },
                          { value: 'mixamo', label: 'Mixamo Standard' },
                          { value: 'game_engine', label: 'Game Engine (MakeHuman)' },
                        ]}
                        onChange={(v) => updateSection('export', { rig_type: v as any })}
                      />
                      <ToggleRow
                        label="Include Rigify IK Helpers (Limb + Pole + HandGrip)"
                        checked={spec.export.include_ik_helpers ?? true}
                        onChange={(v) => updateSection('export', { include_ik_helpers: v })}
                      />
                      <ToggleRow
                        label="Include Cloth / Braid Spring Bones"
                        checked={spec.export.include_spring_bones}
                        onChange={(v) => updateSection('export', { include_spring_bones: v })}
                      />
                      <ToggleRow
                        label="Include Runtime BlendShapes (Smile, Heavier)"
                        checked={spec.export.include_blendshapes}
                        onChange={(v) => updateSection('export', { include_blendshapes: v })}
                      />
                    </Section>

                    <Section title="Mesh & Texture Packing" defaultOpen>
                      <SelectRow
                        label="Export Mode"
                        value={spec.export.export_mode}
                        options={[
                          { value: 'baked_single', label: 'Baked Single Mesh (1 Draw Call)' },
                          { value: 'modular_parts', label: 'Modular Separate Parts' },
                          { value: 'both', label: 'Export Both' },
                        ]}
                        onChange={(v) => updateSection('export', { export_mode: v as any })}
                      />
                      <SelectRow
                        label="Material Mode"
                        value={spec.export.material_mode}
                        options={[
                          { value: 'orm_atlas', label: 'Packed ORM Atlas (Best FPS)' },
                          { value: 'multi_material', label: 'Separate PBR Materials' },
                        ]}
                        onChange={(v) => updateSection('export', { material_mode: v as any })}
                      />
                      <SelectRow
                        label="Animation Export"
                        value={spec.export.animation_export_mode}
                        options={[
                          { value: 'embedded', label: 'Embedded in Character .glb' },
                          { value: 'separate_library', label: 'Separate Shared AnimationLibrary .glb' },
                          { value: 'both', label: 'Export Both' },
                        ]}
                        onChange={(v) => updateSection('export', { animation_export_mode: v as any })}
                      />
                      <ToggleRow
                        label="Generate LOD0 / LOD1 / LOD2"
                        checked={spec.export.generate_lods}
                        onChange={(v) => updateSection('export', { generate_lods: v })}
                      />
                    </Section>

                    <Section title="Included Built-In Animations">
                      <div className="grid grid-cols-2 gap-1.5">
                        {ALL_ANIMATIONS.map((a) => {
                          const checked = spec.export.animations.includes(a.id);
                          return (
                            <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] px-2.5 py-1.5 text-[10.5px] text-zinc-200 hover:border-white/25">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...spec.export.animations, a.id]
                                    : spec.export.animations.filter((x) => x !== a.id);
                                  updateSection('export', { animations: next });
                                }}
                              />
                              <span>{a.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </Section>
                  </div>
                )}
              </div>
            </>
          ) : workspaceMode === 'wardrobe' ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#09090b]">
              <div className="flex shrink-0 items-center justify-center border-b border-white/[0.08] bg-[#111114] px-3 py-2">
                <div className="inline-flex w-full max-w-[460px] rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setWardrobeSubMode('designer')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                      wardrobeSubMode === 'designer'
                        ? 'bg-white font-semibold text-black shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Scissors className="h-3.5 w-3.5" /> Pattern Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClothSimRunning(false);
                      setWardrobeSubMode('textiles');
                    }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                      wardrobeSubMode === 'textiles'
                        ? 'bg-white font-semibold text-black shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Palette className="h-3.5 w-3.5" /> Top / Bottom / Accessories ({savedWardrobe.length})
                  </button>
                </div>
              </div>

              {wardrobeSubMode === 'designer' ? (
                <div className="min-h-0 flex-1 overflow-hidden">
                  <ClothDesignerPanel
                    project={clothPatternProject}
                    onChangeProject={handleChangeClothPatternProject}
                    activeSlot={activeClothSlot}
                    onSwitchSlot={handleSwitchClothSlot}
                    slotPieceCounts={slotPieceCounts}
                    selectedPieceId={selectedClothPieceId}
                    onSelectPiece={setSelectedClothPieceId}
                    simRunning={clothSimRunning}
                    onToggleSim={() => setClothSimRunning((r) => !r)}
                    onResetSim={() => {
                      setClothSimRunning(false);
                      setClothResetToken((t) => t + 1);
                    }}
                    showThreads={clothShowThreads}
                    onToggleThreads={() => setClothShowThreads((v) => !v)}
                    baking={bakingPattern}
                    onBakeAndRig={handleBakeClothPattern}
                    canUndo={patternHistoryCounts.undo > 0}
                    canRedo={patternHistoryCounts.redo > 0}
                    onUndo={handleUndoPattern}
                    onRedo={handleRedoPattern}
                    onError={(m) => setError(m)}
                    pickBodyZone3D={pickBodyZone3D}
                    onTogglePickBodyZone3D={() => setPickBodyZone3D((v) => !v)}
                    lastPickedZone3D={lastPickedZone3D}
                    clothGizmoMode={clothGizmoMode}
                    onChangeClothGizmoMode={setClothGizmoMode}
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto">
                  <WardrobeStudioPanel
                    spec={spec}
                    catalog={catalog}
                    savedWardrobe={savedWardrobe}
                    onChangeClothing={(patch) => updateSection('clothing', patch)}
                    onChangeHair={(patch) => updateSection('hair', patch)}
                    onChangeSkin={(patch) => updateSection('skin', patch)}
                    onSaveToLibrary={handleSaveWardrobeToLibrary}
                    onEquipSavedItem={handleEquipSavedWardrobe}
                    onDeleteSavedItem={handleDeleteSavedWardrobe}
                    onImportSavedJson={handleImportSavedWardrobeJson}
                    onCustomAssetEquipped={(cat, aid, lbl, kind, tris) => {
                      fetchAssetsCatalog().then(setCatalog).catch(() => {});
                      if (cat === 'top') updateSection('clothing', { top_custom_mhclo: aid, top: 'mh_tshirt' });
                      else if (cat === 'bottom') updateSection('clothing', { bottom_custom_mhclo: aid, bottom: 'mh_trousers' });
                      else if (cat === 'footwear') updateSection('clothing', { footwear_custom_mhclo: aid, footwear: 'sneakers' });
                      else if (cat === 'hair') updateSection('hair', { hair_custom_mhclo: aid, style: 'short_crop' });
                      else if (cat === 'headwear') updateSection('hair', { headwear_custom_mhclo: aid, headwear: 'baseball_cap' });
                      flashToast(`Auto-rigged & equipped "${lbl}" (${kind}, ${tris} tris)!`);
                    }}
                    onUpdateCustomAdjust={(slot, patch) => {
                      const key = `${slot}_custom_adjust` as 'top_custom_adjust' | 'bottom_custom_adjust' | 'footwear_custom_adjust';
                      const cur = spec.clothing[key] || { scale: 1, offset_y: 0, offset_z: 0, auto_conform: true };
                      updateSection('clothing', { [key]: { ...cur, ...patch } } as any);
                    }}
                    onError={(m) => setError(m)}
                  />
                </div>
              )}
            </div>
          ) : workspaceMode === 'hair' ? (
            <div className="flex-1 overflow-y-auto">
              <HairStudioPanel
                spec={spec}
                savedHairstyles={savedHairstyles}
                onChangeHair={(patch) => updateSection('hair', patch)}
                onSaveHairToLibrary={handleSaveHairToLibrary}
                onEquipSavedHair={handleEquipSavedHair}
                onDeleteSavedHair={handleDeleteSavedHair}
                onImportSavedHairJson={handleImportSavedHairJson}
                onError={(m) => setError(m)}
                hairLoomProject={hairLoomProject}
                hairLoomActive={hairLoomActive}
                hairBrushTool={hairBrushTool}
                hairBrushRadius={hairBrushRadius}
                hairBrushStrength={hairBrushStrength}
                hairPinStyle={hairPinStyle}
                hairCanUndo={hairUndoStack.length > 0}
                hairBaking={hairBaking}
                exportingModular={exportingModular}
                hairLiveStats={hairLiveStats}
                onToggleHairLoom={(on) => {
                  setHairLoomActive(on);
                  if (!on) setHairBrushTool('orbit');
                }}
                onChangeHairLoomProject={handleChangeHairLoomProject}
                onChangeHairBrushTool={setHairBrushTool}
                onChangeHairBrushRadius={setHairBrushRadius}
                onChangeHairBrushStrength={setHairBrushStrength}
                onChangeHairPinStyle={setHairPinStyle}
                onHairUndo={handleHairUndo}
                onGrowFromMask={(opts) => {
                  setHairLoomActive(true);
                  hairGrowFromMaskRef.current?.(opts);
                  setHairBrushTool('comb');
                  flashToast(`Grew ${opts.layer} strands & cleared root mask — click Simulate Fall for smooth natural drape!`);
                }}
                onSimulateHairFall={(layer, gravityStrength) => {
                  hairSimulateFallRef.current?.(layer, gravityStrength);
                  flashToast(`Running smooth GPU hair drop physics on ${layer}…`);
                }}
                onBakeHairLoomLayer={handleBakeHairLoomLayer}
                onExportModularGlb={handleExportModularGlb}
                onFocusHead={() => cameraPresetRef.current?.('face')}
              />
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <AnimationStudioPanel
                poseMode={poseMode}
                onPoseModeChange={(v) => {
                  setPoseMode(v);
                  if (v) {
                    setPlaying(false);
                    setStressTestActive(false);
                  }
                }}
                selectedBone={selectedBone}
                onSelectBone={setSelectedBone}
                selectedIKHandle={selectedIKHandle}
                onSelectIKHandle={setSelectedIKHandle}
                gizmoMode={gizmoMode}
                onGizmoModeChange={setGizmoMode}
                bonePoses={bonePoses}
                onUpdateBonePose={handleUpdateSingleBonePose}
                onHipsSliderChange={handleHipsSliderWithSquatIK}
                onBatchBonePoseChange={handleBatchBonePoseChange}
                onReplaceAllPoses={(poses) => {
                  pushHistorySnapshot(true);
                  setStressTestActive(false);
                  setBonePoses(poses);
                  if (autoKey) handleInsertKeyframe(scrubTime ?? currentTime, poses);
                }}
                onMirrorSelectedBone={handleMirrorSelectedBone}
                onMirrorFullPose={() => {
                  pushHistorySnapshot(true);
                  const mirrored = mirrorFullPose(bonePoses);
                  setBonePoses(mirrored);
                  setPoseMode(true);
                  if (autoKey) handleInsertKeyframe(scrubTime ?? currentTime, mirrored);
                  flashToast('Mirrored full pose Left ↔ Right!');
                }}
                onCopyPose={() => {
                  setCopiedPose({ ...bonePoses });
                  flashToast('Copied full pose to clipboard');
                }}
                onPastePose={() => {
                  if (!copiedPose) return;
                  pushHistorySnapshot(true);
                  setBonePoses({ ...copiedPose });
                  setPoseMode(true);
                  flashToast('Pasted pose from clipboard');
                }}
                hasCopiedPose={copiedPose !== null}
                expressions={expressions}
                onExpressionsChange={setExpressions}
                savedLibrary={savedLibrary}
                activeCustomClip={activeCustomClip}
                onSaveClipToLibrary={handleSaveClipToLibrary}
                onLoadSavedClipOntoCharacter={handleLoadSavedClipOntoCharacter}
                onDeleteSavedClip={handleDeleteSavedClip}
                onImportClipJson={handleImportClipJson}
                onUpdateActiveCustomClip={(updated) => {
                  pushHistorySnapshot(true);
                  updateSection('export', {
                    custom_animations: spec.export.custom_animations.map((c) =>
                      c.name === updated.name ? updated : c
                    ),
                  });
                }}
                onDownloadSharedAnimLibGlb={async () => {
                  try {
                    const fn = await downloadSharedAnimationLibraryGlb(spec);
                    flashToast(`Downloaded ${fn}`);
                  } catch (e: any) {
                    setError(e.message);
                  }
                }}
                pinFeetRootIK={pinFeetRootIK}
                onTogglePinFeetRootIK={() => setPinFeetRootIK((v) => !v)}
                previewProp={previewProp}
                onPreviewPropChange={setPreviewProp}
                previewPropSocket={previewPropSocket}
                onPreviewPropSocketChange={setPreviewPropSocket}
                onUploadCustomProp={setCustomPropUrl}
                stressTestActive={stressTestActive}
                onToggleStressTest={() => {
                  setStressTestActive((v) => {
                    if (!v) {
                      setPoseMode(false);
                      setPlaying(false);
                      flashToast('Calisthenics Stress-Test LIVE (Squat → Arms → Sit → Run)');
                    }
                    return !v;
                  });
                }}
                rootMotion={Boolean(spec.export.root_motion)}
                onRootMotionChange={(v) => updateSection('export', { root_motion: v })}
                onError={(m) => setError(m)}
                onToast={(m) => flashToast(m)}
              />
            </div>
          )}
        </aside>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl border border-white/25 bg-[#141417]/95 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-xl">
          <CheckCircle2 className="h-4 w-4 text-white" />
          {toast}
        </div>
      )}
      {error && (
        <div className="fixed bottom-12 right-4 z-50 flex items-center gap-2 rounded-2xl border border-rose-500/60 bg-[#1a1113]/95 px-4 py-2.5 text-xs text-rose-200 shadow-2xl backdrop-blur-xl">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-2 text-rose-300 hover:text-white">✕</button>
        </div>
      )}

      <ExportGlbModal
        open={exportModalOpen}
        spec={spec}
        busy={exporting}
        blenderInstalled={blenderInstalled}
        hasUnbakedDrafts={hasUnbakedDrafts}
        onClose={() => setExportModalOpen(false)}
        onChangeExportProfile={handleChangeExportProfile}
        onDownloadGlb={handleExportDownload}
        onSaveAsElectron={handleExportSaveAsElectron}
        onExportBlender={handleExportBlender}
        onExportModularClothing={handleExportModularClothing}
        onDownloadCapsulesJson={handleDownloadCapsulesJson}
      />
      <BatchFactoryModal open={batchOpen} baseSpec={spec} onClose={() => setBatchOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
export default App;
