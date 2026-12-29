import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Upload,
} from 'lucide-react';
import type {
  AnimationClipName,
  AssetsCatalog,
  BonePose,
  CharacterSpec,
  CharacterStats,
  CustomAnimationClip,
  GarmentTextile,
  KeyframeInterpolation,
} from './types';
import {
  deleteAnimationFromLibrary,
  downloadCharacterExport,
  downloadSharedAnimationLibraryGlb,
  exportToDisk,
  fetchAssetsCatalog,
  fetchPresets,
  fetchPreviewGlb,
  fetchSavedAnimationLibrary,
  randomizeCharacter,
  saveAnimationToLibrary,
  uploadMhcloAsset,
} from './api';
import { POSEABLE_BONES, Viewport3D, sampleCustomClipPose, type IKHandleId } from './components/Viewport3D';
import { AnimationTimeline } from './components/AnimationTimeline';
import { AnimationStudioPanel } from './components/AnimationStudioPanel';
import { TextileDecalStudio } from './components/TextileDecalStudio';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './components/Controls';
import { BatchFactoryModal } from './components/BatchFactoryModal';
import { mirrorFullPose } from './utils/ikSolver';

type WorkspaceMode = 'design' | 'animation';
type DesignTab = 'presets' | 'body' | 'face' | 'hair' | 'clothing' | 'export';
type ClothSubTab = 'garments' | 'textures' | 'mhclo';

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

const DEFAULT_SPEC: CharacterSpec = {
  name: 'Festive_Kurta',
  seed: 101,
  style_mode: 'semi_realistic_midpoly',
  shading_mode: 'smooth',
  body: {
    gender: 0.95, age: 0.4, weight: 0.5, muscle: 0.58, height: 0.58,
    shoulders: 0.25, waist: 0, hips: 0, belly: 0, chest_bust: 0,
    arm_thickness: 0, leg_thickness: 0, stylized_head_scale: 0,
  },
  structure: { basis_a: 0.52, basis_b: 0.34, basis_c: 0.14 },
  face: {
    face_width: 0, face_height: 0, face_roundness: 0, face_diamond: 0, face_fat: 0,
    cheekbones: 0.2, cheek_fullness: 0, chin_width: 0, chin_height: 0, chin_prominence: 0.3,
    forehead_height: 0, nose_width: 0, nose_length: 0, nose_depth: 0.35, nose_bridge_curve: 0.25,
    nose_hump: 0, nose_tip_angle: 0, eye_size: 0, eye_epicanthus: 0, eye_tilt: 0, eye_bags: 0,
    mouth_width: 0, lip_fullness: 0, smile: 0.2,
  },
  skin: {
    melanin: 0.48, undertone: 0.32, roughness: 0.62, eye_color: '#2a1a10',
    bindi: 'none', face_aging: 0.1, glasses: 'none', glasses_color: '#1c1c20',
  },
  hair: {
    render_mode: 'stylized_solid', style: 'side_part', length: 0.42, volume: 0.6,
    color: '#15110f', graying: 0, facial_hair: 'short_beard', facial_hair_density: 0.75,
    facial_hair_3d_volume: false, headwear: 'none', headwear_color: '#d95b26', headwear_accent: '#1d2b44',
  },
  clothing: {
    top: 'kurta_long', top_neckline: 'mandarin_collar', top_neck_depth: 0.35,
    top_hem_length: 0.72, top_sleeve_length: 0.92, top_ease: 0.45, top_flare: 0.35,
    top_textile: {
      primary_color: '#d97724', accent_color: '#f2c94c', pattern: 'zari_border',
      pattern_scale: 1, border_width: 0.15, roughness_bias: 0, wear: 0.08, decals: [],
    },
    bottom: 'pajama', bottom_waist_rise: 0.55, bottom_length: 0.95, bottom_ease: 0.45,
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
    footwear: 'mojari', footwear_color: '#6b3e26', footwear_accent: '#e8d089', cull_hidden_body: true,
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
  // Top-level separated Workspace Mode: Design Studio vs Animation Studio!
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('design');
  const [activeTab, setActiveTab] = useState<DesignTab>('presets');
  const [clothSubTab, setClothSubTab] = useState<ClothSubTab>('garments');
  const [texTarget, setTexTarget] = useState<'top_textile' | 'bottom_textile' | 'drape_textile'>('top_textile');

  const [spec, setSpec] = useState<CharacterSpec>(DEFAULT_SPEC);
  const [presets, setPresets] = useState<Record<string, CharacterSpec>>({});
  const [catalog, setCatalog] = useState<AssetsCatalog | null>(null);
  const [glbBuffer, setGlbBuffer] = useState<ArrayBuffer | null>(null);
  const [stats, setStats] = useState<CharacterStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [randTheme, setRandTheme] = useState('mixed');

  // Custom .mhclo Upload Form State
  const [mhCategory, setMhCategory] = useState<'top' | 'bottom' | 'footwear'>('top');
  const [mhLabel, setMhLabel] = useState('My Custom Garment');
  const [mhcloText, setMhcloText] = useState<string>('');
  const [mhObjText, setMhObjText] = useState<string>('');

  // Animation Studio State
  const [poseMode, setPoseMode] = useState(false);
  const [selectedBone, setSelectedBone] = useState('RightUpperArm');
  const [selectedIKHandle, setSelectedIKHandle] = useState<IKHandleId | null>('IK_Hand_R');
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const [bonePoses, setBonePoses] = useState<Record<string, BonePose>>({});
  const [copiedPose, setCopiedPose] = useState<Record<string, BonePose> | null>(null);
  const [autoKey, setAutoKey] = useState(false);
  const [interpolation, setInterpolation] = useState<KeyframeInterpolation>('smooth');

  const [builtInClips, setBuiltInClips] = useState<string[]>(['Idle', 'Walk', 'Run', 'Namaste', 'HeadWobble']);
  const [savedLibrary, setSavedLibrary] = useState<CustomAnimationClip[]>([]);
  const [activeClip, setActiveClip] = useState('Idle');
  const [playing, setPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0.0);
  const [clipDuration, setClipDuration] = useState(2.6);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  const captureRequestRef = useRef<(() => Record<string, BonePose>) | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  };

  useEffect(() => {
    fetchPresets()
      .then((p) => {
        setPresets(p);
        if (p.festive_kurta) setSpec((prev) => ({ ...p.festive_kurta, export: { ...prev.export, ...p.festive_kurta.export, include_ik_helpers: true } }));
      })
      .catch((e) => setError(`Engine unreachable: ${e.message}`));
    fetchAssetsCatalog().then(setCatalog).catch(() => {});
    fetchSavedAnimationLibrary().then(setSavedLibrary).catch(() => {});
  }, []);

  // Debounced live 3D GLB rebuild whenever CharacterSpec changes
  useEffect(() => {
    const timer = setTimeout(() => {
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError(null);
      fetchPreviewGlb(spec, ctrl.signal)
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
    }, 180);
    return () => clearTimeout(timer);
  }, [spec]);

  // Blender-style hotkeys inside Animation Studio (I = Keyframe, G = IK Move, R = FK Rotate, Space = Play/Pause)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (workspaceMode === 'animation') {
        if (e.key === 'i' || e.key === 'I') {
          handleInsertKeyframe(scrubTime ?? currentTime);
        } else if (e.key === 'g' || e.key === 'G') {
          setPoseMode(true);
          setGizmoMode('translate');
          if (!selectedIKHandle) setSelectedIKHandle('IK_Hand_R');
        } else if (e.key === 'r' || e.key === 'R') {
          setPoseMode(true);
          setSelectedIKHandle(null);
          setGizmoMode('rotate');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          const t = Math.min(clipDuration, Math.round(((scrubTime ?? currentTime) + 0.05) * 20) / 20);
          handleScrub(t);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const t = Math.max(0, Math.round(((scrubTime ?? currentTime) - 0.05) * 20) / 20);
          handleScrub(t);
        }
      }
      if (e.key === ' ') {
        e.preventDefault();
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
      setSpec((prev) => ({
        ...prev,
        [section]: { ...(prev[section] as object), ...(patch as object) },
      }));
    },
    []
  );

  const updateTextile = (
    which: 'top_textile' | 'bottom_textile' | 'drape_textile',
    patch: Partial<GarmentTextile>
  ) => {
    setSpec((prev) => ({
      ...prev,
      clothing: {
        ...prev.clothing,
        [which]: { ...prev.clothing[which], ...patch },
      },
    }));
  };

  const handleSwitchWorkspace = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    if (mode === 'design') {
      setPoseMode(false);
    } else {
      setPoseMode(true);
      setPlaying(false);
    }
  };

  const handleRandomize = async () => {
    const nextSeed = Math.floor(Math.random() * 90000) + 1000;
    try {
      const next = await randomizeCharacter({
        seed: nextSeed,
        style_mode: spec.style_mode,
        shading_mode: spec.shading_mode,
        gender_ratio_male: 0.5,
        wardrobe_theme: randTheme,
      });
      setSpec({ ...next, export: spec.export });
    } catch (e: any) {
      setError(e.message);
    }
  };

  // --- Animation Studio Actions ---
  const handleBatchBonePoseChange = useCallback((patch: Record<string, BonePose>) => {
    setPoseMode(true);
    setPlaying(false);
    setBonePoses((prev) => {
      const next = { ...prev };
      for (const [b, val] of Object.entries(patch)) {
        next[b] = { ...(prev[b] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 }), ...val };
      }
      return next;
    });
  }, []);

  const handleUpdateSingleBonePose = (boneId: string, patch: Partial<BonePose>) => {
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
    const p = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0 };
    setBonePoses((prev) => ({ ...prev, [mirror]: { rx: p.rx, ry: -p.ry, rz: -p.rz } }));
  };

  const handleCreateCustomClip = (name: string, dur: number) => {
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
    updateSection('export', {
      custom_animations: spec.export.custom_animations.filter((c) => c.name !== name),
    });
    if (activeClip === name) setActiveClip('Idle');
  };

  const handleUpdateClipDuration = (name: string, dur: number) => {
    updateSection('export', {
      custom_animations: spec.export.custom_animations.map((c) => (c.name === name ? { ...c, duration: dur } : c)),
    });
    setClipDuration(dur);
  };

  const handleInsertKeyframe = (timeSec: number, posesOverride?: Record<string, BonePose>) => {
    const t = Math.round(timeSec * 20) / 20;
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

    const clip = { ...list[clipIdx], tracks: list[clipIdx].tracks.map((tr) => ({ ...tr, keyframes: [...tr.keyframes] })) };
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
      const existingIdx = tr.keyframes.findIndex((k) => Math.abs(k.time - t) < 0.03);
      if (existingIdx >= 0) tr.keyframes[existingIdx] = kf;
      else tr.keyframes.push(kf);
      tr.keyframes.sort((a, b) => a.time - b.time);
    }

    list[clipIdx] = clip;
    updateSection('export', { custom_animations: list });
    flashToast(`Keyed ${bonesToKey.length} bone(s) @ ${t.toFixed(2)}s (${interpolation})`);
  };

  const handleDeleteKeyframe = (boneName: string, timeSec: number) => {
    const list = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks
          .map((tr) =>
            tr.bone_name === boneName
              ? { ...tr, keyframes: tr.keyframes.filter((k) => Math.abs(k.time - timeSec) > 0.02) }
              : tr
          )
          .filter((tr) => tr.keyframes.length > 0),
      };
    });
    updateSection('export', { custom_animations: list });
  };

  const handleCaptureFrameToPose = () => {
    if (!captureRequestRef.current) return;
    const snap = captureRequestRef.current();
    setBonePoses(snap);
    setPoseMode(true);
    setPlaying(false);
    flashToast('Captured live animation frame into Pose Mode!');
  };

  const handleScrub = (t: number | null) => {
    setScrubTime(t);
    if (t !== null) {
      setCurrentTime(t);
      setPlaying(false);
      const custom = spec.export.custom_animations.find((c) => c.name === activeClip);
      if (custom) {
        setBonePoses(sampleCustomClipPose(custom, t));
      }
    }
  };

  // --- Persistent Reusable Animation Library Actions ---
  const handleSaveClipToLibrary = async (clip: CustomAnimationClip) => {
    const updated = await saveAnimationToLibrary(clip);
    setSavedLibrary(updated);
    flashToast(`Saved "${clip.name}" to Library — reusable on ANY character!`);
  };

  const handleLoadSavedClipOntoCharacter = (clip: CustomAnimationClip) => {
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

  const handleUploadCustomMhclo = async () => {
    if (!mhcloText || !mhObjText) {
      setError('Please pick BOTH a .mhclo file and its matching .obj file!');
      return;
    }
    try {
      const res = await uploadMhcloAsset({
        asset_id: mhLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        category: mhCategory,
        label: mhLabel,
        mhclo_text: mhcloText,
        obj_text: mhObjText,
      });
      const updatedCat = await fetchAssetsCatalog();
      setCatalog(updatedCat);
      if (mhCategory === 'top') updateSection('clothing', { top_custom_mhclo: res.asset_id, top: 'mh_tshirt' });
      else if (mhCategory === 'bottom') updateSection('clothing', { bottom_custom_mhclo: res.asset_id, bottom: 'mh_trousers' });
      else updateSection('clothing', { footwear_custom_mhclo: res.asset_id, footwear: 'sneakers' });
      flashToast(`Equipped MakeHuman .mhclo "${res.label}" (${res.tris} tris)!`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleExportDownload = async () => {
    setExporting(true);
    try {
      const fn = await downloadCharacterExport(spec);
      flashToast(`Exported ${fn}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportToGodotFolder = async () => {
    if (!window.manasDesktop?.pickDirectory) return handleExportDownload();
    const dir = await window.manasDesktop.pickDirectory('Choose Godot Project Folder');
    if (!dir) return;
    setExporting(true);
    try {
      const res = await exportToDisk(spec, dir);
      flashToast(`Exported ${res.files.length} file(s) to ${dir}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  const activeCustomClip = spec.export.custom_animations.find((c) => c.name === activeClip) || null;

  const DESIGN_TABS: { id: DesignTab; label: string; icon: React.ReactNode }[] = [
    { id: 'presets', label: 'Presets', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'body', label: 'Body', icon: <User className="h-3.5 w-3.5" /> },
    { id: 'face', label: 'Face', icon: <Smile className="h-3.5 w-3.5" /> },
    { id: 'hair', label: 'Hair', icon: <Scissors className="h-3.5 w-3.5" /> },
    { id: 'clothing', label: 'Clothes', icon: <Shirt className="h-3.5 w-3.5" /> },
    { id: 'export', label: 'Export', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
  ];

  const isParametricTop = ['kurta_long', 'kurta_short', 'sherwani', 'nehru_jacket', 'saree_blouse', 'choli_blouse'].includes(spec.clothing.top) && !spec.clothing.top_custom_mhclo;
  const isParametricBottom = ['jeans', 'pajama', 'churidar', 'dhoti', 'lungi', 'saree_skirt'].includes(spec.clothing.bottom) && !spec.clothing.bottom_custom_mhclo;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#1e1f22] text-[#e0e0e0]">
      {/* Blender-Style Top Menu & Workspace Switcher Bar */}
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-[#3a3a3a] bg-[#25272b] px-3 text-[11px]">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="flex h-6 w-6 items-center justify-center rounded bg-[#e87a24] font-bold text-black">
              M
            </div>
            <span className="font-semibold tracking-tight text-white">Manas Studio</span>
            <span className="rounded bg-[#34373e] px-1.5 py-0.5 text-[9px] text-[#a5abb6]">v3.0</span>
          </div>

          {/* Dedicated Top-Level Separated Workspace Tabs! */}
          <div className="flex rounded-md border border-[#444852] bg-[#1a1b1f] p-0.5">
            <button
              onClick={() => handleSwitchWorkspace('design')}
              className={`flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-semibold transition ${
                workspaceMode === 'design'
                  ? 'bg-[#e87a24] text-black shadow-sm'
                  : 'text-[#b5bac4] hover:text-white'
              }`}
            >
              <Palette className="h-3.5 w-3.5" /> Design Studio
            </button>
            <button
              onClick={() => handleSwitchWorkspace('animation')}
              className={`flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-semibold transition ${
                workspaceMode === 'animation'
                  ? 'bg-[#4772b3] text-white shadow-sm'
                  : 'text-[#b5bac4] hover:text-white'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" /> Animation Studio
            </button>
          </div>

          <input
            type="text"
            value={spec.name}
            onChange={(e) => setSpec((prev) => ({ ...prev, name: e.target.value }))}
            className="w-36 rounded border border-[#444] bg-[#1a1b1f] px-2 py-0.5 text-[11px] text-white outline-none focus:border-[#4772b3]"
            title="Character Export Name"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={randTheme}
            onChange={(e) => setRandTheme(e.target.value)}
            className="rounded border border-[#444] bg-[#1a1b1f] px-2 py-1 text-[10px] text-[#d6d6d6] outline-none"
            title="Wardrobe Theme for Randomizer"
          >
            <option value="mixed">Wardrobe: Mixed</option>
            <option value="urban_modern">Modern Everyday</option>
            <option value="traditional_everyday">Traditional Daily</option>
            <option value="festive">Festive / Formal</option>
            <option value="casual_rural">Relaxed Casual</option>
          </select>

          <button
            onClick={handleRandomize}
            className="flex items-center gap-1 rounded border border-[#4a4a4a] bg-[#33363c] px-2.5 py-1 text-[11px] font-medium text-white hover:border-[#e87a24] hover:bg-[#3d4149]"
          >
            <Shuffle className="h-3.5 w-3.5 text-[#e87a24]" /> Randomize
          </button>

          <button
            onClick={() => setBatchOpen(true)}
            className="flex items-center gap-1 rounded border border-[#4a4a4a] bg-[#33363c] px-2.5 py-1 text-[11px] text-[#ddd] hover:bg-[#3d4149]"
          >
            <Users className="h-3.5 w-3.5 text-[#7ab3ff]" /> Crowd Batch
          </button>

          <button
            onClick={window.manasDesktop?.isElectron ? handleExportToGodotFolder : handleExportDownload}
            disabled={exporting}
            className="flex items-center gap-1.5 rounded bg-[#4772b3] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#5986c9] disabled:opacity-60"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : window.manasDesktop?.isElectron ? <FolderOutput className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            Export Godot .GLB
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: 3D Viewport + (Conditional Bottom Bar: Compact Preview in Design vs Full Dope Sheet in Animation!) */}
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
              if (v) setPlaying(false);
            }}
            selectedBone={selectedBone}
            onSelectBone={setSelectedBone}
            selectedIKHandle={selectedIKHandle}
            onSelectIKHandle={setSelectedIKHandle}
            gizmoMode={gizmoMode}
            onGizmoModeChange={setGizmoMode}
            bonePoses={bonePoses}
            onBatchBonePoseChange={handleBatchBonePoseChange}
            onPoseDragEnd={() => {
              if (autoKey && workspaceMode === 'animation') {
                handleInsertKeyframe(scrubTime ?? currentTime);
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
            onStyleModeChange={(m) => setSpec((prev) => ({ ...prev, style_mode: m }))}
            onShadingModeChange={(s) => setSpec((prev) => ({ ...prev, shading_mode: s }))}
          />

          {workspaceMode === 'design' ? (
            /* Clean Compact Pose Strip in Design Studio (ZERO timeline clutter!) */
            <div className="flex h-8 shrink-0 items-center justify-between border-t border-[#383838] bg-[#24262a] px-3 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="text-[#8e95a0]">Preview Motion:</span>
                {['BindPose', 'Idle', 'Walk', 'Run', 'Namaste'].map((clipName) => (
                  <button
                    key={clipName}
                    onClick={() => {
                      setPoseMode(false);
                      setScrubTime(null);
                      setActiveClip(clipName);
                      setPlaying(clipName !== 'BindPose');
                    }}
                    className={`rounded px-2 py-0.5 transition ${
                      activeClip === clipName && !poseMode
                        ? 'bg-[#4772b3] font-semibold text-white'
                        : 'bg-[#1d1f23] text-[#aeb5c0] hover:text-white'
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
                    className={`rounded px-2 py-0.5 transition ${
                      activeClip === c.name && !poseMode
                        ? 'bg-emerald-600 font-semibold text-white'
                        : 'bg-[#1d1f23] text-emerald-300 hover:text-white'
                    }`}
                  >
                    ★ {c.name}
                  </button>
                ))}
              </div>
              <button
                onClick={() => handleSwitchWorkspace('animation')}
                className="flex items-center gap-1 rounded border border-[#4772b3]/60 bg-[#233248] px-2.5 py-0.5 text-[10px] font-medium text-[#b9d4ff] hover:bg-[#2d415e]"
              >
                <Clapperboard className="h-3 w-3" /> Open Animation Studio →
              </button>
            </div>
          ) : (
            /* Full Dedicated Blender Dope Sheet Timeline ONLY in Animation Studio! */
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
              onCaptureFrameToPose={handleCaptureFrameToPose}
              onUpdateClipDuration={handleUpdateClipDuration}
              onSaveClipToLibrary={handleSaveClipToLibrary}
              bonePoses={bonePoses}
            />
          )}
        </div>

        {/* Right Side Inspector: Design Properties OR Dedicated Animation Studio Panel */}
        <aside className="flex w-[370px] shrink-0 border-l border-[#3a3a3a] bg-[#25272b]">
          {workspaceMode === 'design' ? (
            <>
              {/* Vertical Blender-Style Icon Strip (Design Tabs ONLY!) */}
              <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-[#36383e] bg-[#1e2024] py-2">
                {DESIGN_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    title={t.label}
                    className={`flex w-10 flex-col items-center gap-0.5 rounded py-1.5 text-[9px] transition ${
                      activeTab === t.id
                        ? 'bg-[#4772b3] font-medium text-white'
                        : 'text-[#9ea4ae] hover:bg-[#2d3036] hover:text-white'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* Active Design Panel */}
              <div className="flex-1 overflow-y-auto p-2.5">
                {activeTab === 'presets' && (
                  <div className="space-y-2.5">
                    <Section title="Starter Character Archetypes" defaultOpen>
                      <div className="grid grid-cols-1 gap-1.5">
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
                            className={`flex items-center justify-between rounded border px-2.5 py-2 text-left transition ${
                              spec.name === p.name
                                ? 'border-[#e87a24] bg-[#362c24] text-white'
                                : 'border-[#3a3c42] bg-[#2b2d32] text-[#d6d9df] hover:border-[#555]'
                            }`}
                          >
                            <div>
                              <div className="text-[11px] font-medium">{p.name.replace(/_/g, ' ')}</div>
                              <div className="text-[9px] text-[#9aa0a8]">
                                {p.clothing.top} · {p.clothing.bottom} · {p.clothing.footwear}
                              </div>
                            </div>
                            <span className="rounded bg-[#1e2024] px-1.5 py-0.5 text-[9px] text-[#a5abb6]">
                              {p.body.gender > 0.5 ? 'Masc' : 'Fem'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </Section>
                  </div>
                )}

                {activeTab === 'body' && (
                  <div className="space-y-2.5">
                    <Section title="Core Proportions" defaultOpen>
                      <SliderRow label="Gender Expression" value={spec.body.gender} min={0} max={1} step={0.02} onChange={(v) => updateSection('body', { gender: v })} />
                      <SliderRow label="Age" value={spec.body.age} min={0} max={1} step={0.02} onChange={(v) => updateSection('body', { age: v })} />
                      <SliderRow label="Height" value={spec.body.height} min={0} max={1} step={0.02} onChange={(v) => updateSection('body', { height: v })} />
                      <SliderRow label="Weight" value={spec.body.weight} min={0} max={1} step={0.02} onChange={(v) => updateSection('body', { weight: v })} />
                      <SliderRow label="Muscle" value={spec.body.muscle} min={0} max={1} step={0.02} onChange={(v) => updateSection('body', { muscle: v })} />
                    </Section>
                    <Section title="Body Sculpting" defaultOpen>
                      <SliderRow label="Shoulders" value={spec.body.shoulders} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { shoulders: v })} />
                      <SliderRow label="Waist" value={spec.body.waist} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { waist: v })} />
                      <SliderRow label="Hips" value={spec.body.hips} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { hips: v })} />
                      <SliderRow label="Belly" value={spec.body.belly} min={0} max={1} step={0.05} onChange={(v) => updateSection('body', { belly: v })} />
                      <SliderRow label="Chest / Bust" value={spec.body.chest_bust} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { chest_bust: v })} />
                      <SliderRow label="Arm Thickness" value={spec.body.arm_thickness} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { arm_thickness: v })} />
                      <SliderRow label="Leg Thickness" value={spec.body.leg_thickness} min={-1} max={1} step={0.05} onChange={(v) => updateSection('body', { leg_thickness: v })} />
                      <SliderRow label="Stylized Head Scale" value={spec.body.stylized_head_scale} min={-0.25} max={0.45} step={0.02} onChange={(v) => updateSection('body', { stylized_head_scale: v })} />
                    </Section>
                  </div>
                )}

                {activeTab === 'face' && (
                  <div className="space-y-2.5">
                    <Section title="Skin Tone & Details" defaultOpen>
                      <SliderRow label="Skin Melanin" value={spec.skin.melanin} min={0} max={1} step={0.02} onChange={(v) => updateSection('skin', { melanin: v })} />
                      <SliderRow label="Undertone (Cool ↔ Warm)" value={spec.skin.undertone} min={-1} max={1} step={0.05} onChange={(v) => updateSection('skin', { undertone: v })} />
                      <SliderRow label="Skin Roughness" value={spec.skin.roughness} min={0.25} max={0.95} step={0.02} onChange={(v) => updateSection('skin', { roughness: v })} />
                      <SliderRow label="Face Aging" value={spec.skin.face_aging} min={0} max={1} step={0.05} onChange={(v) => updateSection('skin', { face_aging: v })} />
                      <ColorRow label="Eye Iris Color" value={spec.skin.eye_color} swatches={['#2a1a10', '#3d2817', '#5a3a1e', '#4c5b3e', '#2d4459']} onChange={(v) => updateSection('skin', { eye_color: v })} />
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
                    <Section title="Facial Geometry" defaultOpen>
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
                    <Section title="Cranial Structure Basis">
                      <SliderRow label="Structure Basis A" value={spec.structure.basis_a} min={0} max={1} step={0.02} onChange={(v) => updateSection('structure', { basis_a: v })} />
                      <SliderRow label="Structure Basis B" value={spec.structure.basis_b} min={0} max={1} step={0.02} onChange={(v) => updateSection('structure', { basis_b: v })} />
                      <SliderRow label="Structure Basis C" value={spec.structure.basis_c} min={0} max={1} step={0.02} onChange={(v) => updateSection('structure', { basis_c: v })} />
                    </Section>
                  </div>
                )}

                {activeTab === 'hair' && (
                  <div className="space-y-2.5">
                    <Section title="Hairstyle" defaultOpen>
                      <SelectRow
                        label="Style"
                        value={spec.hair.style}
                        options={[
                          { value: 'bald', label: 'Bald / Shaved' },
                          { value: 'short_crop', label: 'Short Crop' },
                          { value: 'side_part', label: 'Classic Side Part' },
                          { value: 'oiled_slick', label: 'Slick Back' },
                          { value: 'curly_wavy', label: 'Curly / Wavy Volume' },
                          { value: 'receding', label: 'Receding Hairline' },
                          { value: 'medium_bob', label: 'Medium Bob' },
                          { value: 'long_straight', label: 'Long Straight' },
                          { value: 'braid_plait', label: 'Long Braid / Plait' },
                          { value: 'juda_bun', label: 'Low Juda Bun' },
                          { value: 'juda_gajra', label: 'Juda Bun + Jasmine Gajra' },
                        ]}
                        onChange={(v) => updateSection('hair', { style: v as any })}
                      />
                      <SliderRow label="Hair Length" value={spec.hair.length} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { length: v })} />
                      <SliderRow label="Hair Volume" value={spec.hair.volume} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { volume: v })} />
                      <ColorRow label="Hair Color" value={spec.hair.color} swatches={['#14110f', '#261b14', '#422c1f', '#6b4d35', '#9aa0a8']} onChange={(v) => updateSection('hair', { color: v })} />
                      <SliderRow label="Salt & Pepper Graying" value={spec.hair.graying} min={0} max={1} step={0.02} onChange={(v) => updateSection('hair', { graying: v })} />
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
                    <Section title="Headwear" defaultOpen>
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
                        onChange={(v) => updateSection('hair', { headwear: v as any })}
                      />
                      {spec.hair.headwear !== 'none' && (
                        <>
                          <ColorRow label="Main Fabric" value={spec.hair.headwear_color} swatches={['#d95b26', '#1d3557', '#a3162b', '#f2c14e', '#f4efe4', '#161618']} onChange={(v) => updateSection('hair', { headwear_color: v })} />
                          <ColorRow label="Inner Fifty / Trim" value={spec.hair.headwear_accent} swatches={['#f2c94c', '#1d2b44', '#f4efe4', '#a3162b', '#141414']} onChange={(v) => updateSection('hair', { headwear_accent: v })} />
                        </>
                      )}
                    </Section>
                  </div>
                )}

                {activeTab === 'clothing' && (
                  <div className="space-y-2.5">
                    {/* Sub-tabs inside Clothing: Garments & Shoes | Textures & Clip Art | Import .mhclo */}
                    <div className="grid grid-cols-3 gap-1 rounded border border-[#3e4148] bg-[#1b1d21] p-0.5 text-[10px]">
                      <button
                        onClick={() => setClothSubTab('garments')}
                        className={`rounded py-1 font-medium ${clothSubTab === 'garments' ? 'bg-[#4772b3] text-white' : 'text-[#9ea4ae] hover:text-white'}`}
                      >
                        Garments & Shoes
                      </button>
                      <button
                        onClick={() => setClothSubTab('textures')}
                        className={`rounded py-1 font-medium ${clothSubTab === 'textures' ? 'bg-[#e87a24] text-black' : 'text-[#9ea4ae] hover:text-white'}`}
                      >
                        Textures & Art
                      </button>
                      <button
                        onClick={() => setClothSubTab('mhclo')}
                        className={`rounded py-1 font-medium ${clothSubTab === 'mhclo' ? 'bg-emerald-600 text-white' : 'text-[#9ea4ae] hover:text-white'}`}
                      >
                        Import .mhclo
                      </button>
                    </div>

                    {clothSubTab === 'garments' && (
                      <>
                        <Section title="Top Garment" defaultOpen>
                          <div className="space-y-1">
                            <label className="text-[10px] text-[#a5abb6]">Style (Indian Tailored + MakeHuman CC0)</label>
                            <select
                              value={spec.clothing.top}
                              onChange={(e) => updateSection('clothing', { top: e.target.value as any, top_custom_mhclo: null })}
                              className="w-full rounded border border-[#4a4d55] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
                            >
                              <option value="none">None (Bare Upper)</option>
                              <optgroup label="MakeHuman CC0 Tailored Garments">
                                <option value="tshirt">Relaxed T-Shirt (MakeHuman CC0)</option>
                                <option value="mh_tshirt">Fitted T-Shirt (MakeHuman CC0)</option>
                                <option value="mh_polo">Collared Polo Shirt (MakeHuman CC0)</option>
                                <option value="mh_sweater">Long-Sleeve Pullover (MakeHuman CC0)</option>
                                <option value="mh_bodice">Fitted Blouse / Bodice (MakeHuman CC0)</option>
                              </optgroup>
                              <optgroup label="Parametric Indian Tops (Straight Tailored Hems)">
                                <option value="kurta_long">Long Kurta</option>
                                <option value="kurta_short">Short Kurta / Tunic</option>
                                <option value="sherwani">Sherwani Coat</option>
                                <option value="nehru_jacket">Nehru Jacket (Sleeveless)</option>
                                <option value="saree_blouse">Saree Blouse</option>
                                <option value="choli_blouse">Choli Blouse</option>
                              </optgroup>
                            </select>
                          </div>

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
                                  <SliderRow label="Hem Length (Crop → Knee)" value={spec.clothing.top_hem_length} min={0} max={1} step={0.02} onChange={(v) => updateSection('clothing', { top_hem_length: v })} />
                                  <SliderRow label="Sleeve Length" value={spec.clothing.top_sleeve_length} min={0} max={1} step={0.02} onChange={(v) => updateSection('clothing', { top_sleeve_length: v })} />
                                  <SliderRow label="Hem A-Line Flare" value={spec.clothing.top_flare} min={0} max={1} step={0.05} onChange={(v) => updateSection('clothing', { top_flare: v })} />
                                </>
                              )}
                            </>
                          )}
                        </Section>

                        <Section title="Bottom Garment" defaultOpen>
                          <div className="space-y-1">
                            <label className="text-[10px] text-[#a5abb6]">Style (Indian Tailored + MakeHuman CC0)</label>
                            <select
                              value={spec.clothing.bottom}
                              onChange={(e) => updateSection('clothing', { bottom: e.target.value as any, bottom_custom_mhclo: null })}
                              className="w-full rounded border border-[#4a4d55] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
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
                          </div>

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
                            </>
                          )}
                        </Section>

                        <Section title="Saree Pallu / Dupatta / Drape">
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
                            </>
                          )}
                        </Section>

                        <Section title="Footwear (Real MakeHuman CC0 Shoes & Chappal)" defaultOpen>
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
                              <ColorRow
                                label="Shoe Color"
                                value={spec.clothing.footwear_color}
                                swatches={['#242428', '#5c3a21', '#8b5a2b', '#1d3557', '#a3162b', '#e8e4dc']}
                                onChange={(v) => updateSection('clothing', { footwear_color: v })}
                              />
                              <ColorRow
                                label="Sole / Embroidery Trim"
                                value={spec.clothing.footwear_accent || '#e8e4dc'}
                                swatches={['#f0ece2', '#e8c45e', '#1c1c1e', '#8b5a2b', '#d94832']}
                                onChange={(v) => updateSection('clothing', { footwear_accent: v })}
                              />
                            </>
                          )}
                        </Section>
                      </>
                    )}

                    {clothSubTab === 'textures' && (
                      <div className="space-y-2.5">
                        <PillGroup
                          label="Customize Garment Layer"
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
                      </div>
                    )}

                    {clothSubTab === 'mhclo' && (
                      <Section title="Import Any MakeHuman Community .mhclo" defaultOpen>
                        <p className="text-[10px] leading-relaxed text-[#9ea4ae]">
                          Download any CC0 garment or shoe from <strong>static.makehumancommunity.org</strong> and drop its{' '}
                          <code>.mhclo</code> + <code>.obj</code> files here to fit it to your character automatically!
                        </p>
                        <SelectRow
                          label="Equip Slot"
                          value={mhCategory}
                          options={[
                            { value: 'top', label: 'Top' },
                            { value: 'bottom', label: 'Bottom' },
                            { value: 'footwear', label: 'Footwear' },
                          ]}
                          onChange={(v) => setMhCategory(v as any)}
                        />
                        <input
                          type="text"
                          value={mhLabel}
                          onChange={(e) => setMhLabel(e.target.value)}
                          placeholder="Asset Label"
                          className="w-full rounded border border-[#444] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
                        />
                        <label className="flex cursor-pointer items-center justify-between rounded border border-dashed border-[#4d5360] bg-[#1d1f23] px-2.5 py-1.5 text-[10px] text-[#cfd5de] hover:border-emerald-400">
                          <span>{mhcloText ? '✓ .mhclo file loaded' : '1. Choose .mhclo file'}</span>
                          <Upload className="h-3.5 w-3.5 text-emerald-400" />
                          <input
                            type="file"
                            accept=".mhclo"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) setMhcloText(await f.text());
                            }}
                          />
                        </label>
                        <label className="flex cursor-pointer items-center justify-between rounded border border-dashed border-[#4d5360] bg-[#1d1f23] px-2.5 py-1.5 text-[10px] text-[#cfd5de] hover:border-emerald-400">
                          <span>{mhObjText ? '✓ .obj file loaded' : '2. Choose matching .obj file'}</span>
                          <Upload className="h-3.5 w-3.5 text-emerald-400" />
                          <input
                            type="file"
                            accept=".obj"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) setMhObjText(await f.text());
                            }}
                          />
                        </label>
                        <button
                          onClick={handleUploadCustomMhclo}
                          className="w-full rounded bg-emerald-600 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Fit & Equip .mhclo Asset
                        </button>
                      </Section>
                    )}
                  </div>
                )}

                {activeTab === 'export' && (
                  <div className="space-y-2.5">
                    <Section title="Godot 4 Rig & IK Helpers" defaultOpen>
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
                        label="Include Rigify IK Helper Bones (CTRL_COG, IK_Hand/Foot, Poles)"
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
                      <div className="grid grid-cols-2 gap-1">
                        {ALL_ANIMATIONS.map((a) => {
                          const checked = spec.export.animations.includes(a.id);
                          return (
                            <label
                              key={a.id}
                              className="flex cursor-pointer items-center gap-1.5 rounded border border-[#3a3c42] bg-[#202226] px-2 py-1 text-[10px]"
                            >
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
          ) : (
            /* Dedicated Animation Studio Side Panel (NO Design Clutter!) */
            <div className="flex-1 overflow-y-auto">
              <AnimationStudioPanel
                poseMode={poseMode}
                onPoseModeChange={(v) => {
                  setPoseMode(v);
                  if (v) setPlaying(false);
                }}
                selectedBone={selectedBone}
                onSelectBone={setSelectedBone}
                selectedIKHandle={selectedIKHandle}
                onSelectIKHandle={setSelectedIKHandle}
                gizmoMode={gizmoMode}
                onGizmoModeChange={setGizmoMode}
                bonePoses={bonePoses}
                onUpdateBonePose={handleUpdateSingleBonePose}
                onReplaceAllPoses={(poses) => {
                  setBonePoses(poses);
                  if (autoKey) handleInsertKeyframe(scrubTime ?? currentTime, poses);
                }}
                onMirrorSelectedBone={handleMirrorSelectedBone}
                onMirrorFullPose={() => {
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
                  setBonePoses({ ...copiedPose });
                  setPoseMode(true);
                  flashToast('Pasted pose from clipboard');
                }}
                hasCopiedPose={copiedPose !== null}
                savedLibrary={savedLibrary}
                activeCustomClip={activeCustomClip}
                onSaveClipToLibrary={handleSaveClipToLibrary}
                onLoadSavedClipOntoCharacter={handleLoadSavedClipOntoCharacter}
                onDeleteSavedClip={handleDeleteSavedClip}
                onImportClipJson={handleImportClipJson}
                onDownloadSharedAnimLibGlb={async () => {
                  try {
                    const fn = await downloadSharedAnimationLibraryGlb(spec);
                    flashToast(`Downloaded ${fn}`);
                  } catch (e: any) {
                    setError(e.message);
                  }
                }}
              />
            </div>
          )}
        </aside>
      </div>

      {/* Status Toasts & Errors */}
      {toast && (
        <div className="fixed bottom-12 left-4 z-50 flex items-center gap-2 rounded border border-emerald-500/60 bg-[#182922] px-3 py-2 text-xs text-emerald-200 shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
      {error && (
        <div className="fixed bottom-12 right-4 z-50 flex items-center gap-2 rounded border border-rose-500/70 bg-[#2d181a] px-3 py-2 text-xs text-rose-200 shadow-lg">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-2 text-rose-300 hover:text-white">✕</button>
        </div>
      )}

      <BatchFactoryModal
        open={batchOpen}
        baseSpec={spec}
        onClose={() => setBatchOpen(false)}
      />
    </div>
  );
}
export default App;
