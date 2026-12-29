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
  Bone,
  RotateCcw,
  FlipHorizontal2,
} from 'lucide-react';
import type {
  AnimationClipName,
  BonePose,
  CharacterSpec,
  CharacterStats,
  CustomAnimationClip,
  GarmentTextile,
  TextilePattern,
} from './types';
import {
  downloadCharacterExport,
  exportToDisk,
  fetchPresets,
  fetchPreviewGlb,
  randomizeCharacter,
} from './api';
import { POSEABLE_BONES, Viewport3D, sampleCustomClipPose } from './components/Viewport3D';
import { AnimationTimeline } from './components/AnimationTimeline';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './components/Controls';
import { BatchFactoryModal } from './components/BatchFactoryModal';

type PropTab = 'presets' | 'body' | 'face' | 'hair' | 'clothing' | 'pose' | 'export';

const TEXTILE_PATTERNS: { value: TextilePattern; label: string }[] = [
  { value: 'solid_cotton', label: 'Cotton / Khadi' },
  { value: 'silk_sheen', label: 'Silk Sheen' },
  { value: 'zari_border', label: 'Zari Woven Border' },
  { value: 'madras_checks', label: 'Madras Checks' },
  { value: 'stripes', label: 'Handloom Stripes' },
  { value: 'block_print', label: 'Block Print' },
  { value: 'bandhani_dots', label: 'Bandhani Dots' },
  { value: 'denim', label: 'Denim Twill' },
];

const FABRIC_SWATCHES = [
  '#d97724', '#a3162b', '#0f5c52', '#1d3557', '#d64560',
  '#f2c14e', '#f4efe4', '#3b3c40', '#6d28d9', '#5a7d9a',
];
const ACCENT_SWATCHES = ['#f2c94c', '#e5b84b', '#f5efe6', '#b81d33', '#d97724', '#1d3557'];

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
    top_textile: { primary_color: '#d97724', accent_color: '#f2c94c', pattern: 'zari_border', pattern_scale: 1, border_width: 0.15, roughness_bias: 0, wear: 0.08 },
    bottom: 'pajama', bottom_waist_rise: 0.55, bottom_length: 0.95, bottom_ease: 0.45,
    bottom_pleat_count: 7, bottom_pleat_depth: 0.55,
    bottom_textile: { primary_color: '#f0eadc', accent_color: '#d9c6a3', pattern: 'solid_cotton', pattern_scale: 1, border_width: 0.15, roughness_bias: 0, wear: 0.08 },
    drape: 'none', drape_width: 0.55, drape_length: 0.68,
    drape_textile: { primary_color: '#a3162b', accent_color: '#f2c94c', pattern: 'zari_border', pattern_scale: 1, border_width: 0.18, roughness_bias: 0, wear: 0.06 },
    footwear: 'mojari', footwear_color: '#6b3e26', cull_hidden_body: true,
  },
  export: {
    rig_type: 'godot_humanoid', include_spring_bones: true, export_mode: 'baked_single',
    material_mode: 'orm_atlas', include_blendshapes: true,
    animations: ['idle', 'walk', 'run', 'namaste', 'head_wobble', 'sit_crosslegged'],
    custom_animations: [], animation_export_mode: 'embedded',
    generate_lods: false, texture_size: 1024, target_tris: null,
  },
};

export function App() {
  const [spec, setSpec] = useState<CharacterSpec>(DEFAULT_SPEC);
  const [presets, setPresets] = useState<Record<string, CharacterSpec>>({});
  const [activeTab, setActiveTab] = useState<PropTab>('presets');
  const [glbBuffer, setGlbBuffer] = useState<ArrayBuffer | null>(null);
  const [stats, setStats] = useState<CharacterStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [randTheme, setRandTheme] = useState('mixed');

  // Blender-style Pose & Animation Editor State
  const [poseMode, setPoseMode] = useState(false);
  const [selectedBone, setSelectedBone] = useState('LeftUpperArm');
  const [bonePoses, setBonePoses] = useState<Record<string, BonePose>>({});
  const [builtInClips, setBuiltInClips] = useState<string[]>(['Idle', 'Walk', 'Run', 'Namaste', 'HeadWobble']);
  const [activeClip, setActiveClip] = useState('Idle');
  const [playing, setPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0.0);
  const [clipDuration, setClipDuration] = useState(2.6);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  const captureRequestRef = useRef<(() => Record<string, BonePose>) | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetchPresets()
      .then((p) => {
        setPresets(p);
        if (p.festive_kurta) setSpec(p.festive_kurta);
      })
      .catch((e) => setError(`Engine unreachable: ${e.message}`));
  }, []);

  // Debounced live 3D GLB rebuild whenever spec changes (NOT triggered by 60 FPS Pose Mode bone sliders!)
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

  // Keyboard shortcut 'I' in Pose Mode to insert keyframe just like Blender!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'i' || e.key === 'I') {
        handleInsertKeyframe(scrubTime ?? currentTime);
      } else if (e.key === ' ') {
        e.preventDefault();
        setScrubTime(null);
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

  // --- Custom Animation / Pose Mode Actions ---
  const curBonePose: BonePose = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };

  const setSelectedBonePose = (patch: Partial<BonePose>) => {
    setPoseMode(true);
    setPlaying(false);
    setBonePoses((prev) => ({
      ...prev,
      [selectedBone]: { ...(prev[selectedBone] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 }), ...patch },
    }));
  };

  const handleMirrorBone = () => {
    let mirror = selectedBone;
    if (selectedBone.startsWith('Left')) mirror = selectedBone.replace('Left', 'Right');
    else if (selectedBone.startsWith('Right')) mirror = selectedBone.replace('Right', 'Left');
    else return;
    const p = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0 };
    setBonePoses((prev) => ({
      ...prev,
      [mirror]: { rx: p.rx, ry: -p.ry, rz: -p.rz },
    }));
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
    setActiveTab('pose');
  };

  const handleDeleteCustomClip = (name: string) => {
    updateSection('export', {
      custom_animations: spec.export.custom_animations.filter((c) => c.name !== name),
    });
    if (activeClip === name) setActiveClip('Idle');
  };

  const handleUpdateClipDuration = (name: string, dur: number) => {
    updateSection('export', {
      custom_animations: spec.export.custom_animations.map((c) =>
        c.name === name ? { ...c, duration: dur } : c
      ),
    });
    setClipDuration(dur);
  };

  const handleCaptureFrameToPose = () => {
    if (!captureRequestRef.current) return;
    const captured = captureRequestRef.current();
    setBonePoses(captured);
    setPoseMode(true);
    setPlaying(false);
    setActiveTab('pose');
  };

  const handleInsertKeyframe = (time: number) => {
    let targetClip = spec.export.custom_animations.find((c) => c.name === activeClip);
    let clips = [...spec.export.custom_animations];
    if (!targetClip) {
      // Auto-create a custom clip if user presses Insert Keyframe while on a built-in clip!
      const autoName = `Custom_${activeClip}_${clips.length + 1}`;
      targetClip = { name: autoName, duration: 2.0, tracks: [] };
      clips.push(targetClip);
      setActiveClip(autoName);
      setClipDuration(2.0);
    }

    const tRounded = Math.round(time * 20) / 20;
    const posesToKey = Object.keys(bonePoses).length > 0 ? bonePoses : { [selectedBone]: curBonePose };
    const updatedTracks = [...targetClip.tracks];

    for (const [bname, pose] of Object.entries(posesToKey)) {
      const idx = updatedTracks.findIndex((tr) => tr.bone_name === bname);
      const kf = {
        time: tRounded,
        rx: pose.rx,
        ry: pose.ry,
        rz: pose.rz,
        tx: bname === 'Hips' ? (pose.tx ?? 0) : null,
        ty: bname === 'Hips' ? (pose.ty ?? 0) : null,
        tz: bname === 'Hips' ? (pose.tz ?? 0) : null,
      };
      if (idx >= 0) {
        const filtered = updatedTracks[idx].keyframes.filter((k) => Math.abs(k.time - tRounded) > 0.02);
        updatedTracks[idx] = {
          ...updatedTracks[idx],
          keyframes: [...filtered, kf].sort((a, b) => a.time - b.time),
        };
      } else {
        updatedTracks.push({ bone_name: bname, keyframes: [kf] });
      }
    }

    const finalClips = clips.map((c) =>
      c.name === targetClip!.name ? { ...c, tracks: updatedTracks } : c
    );
    updateSection('export', { custom_animations: finalClips });
    setExportToast(`Inserted keyframe @ ${tRounded.toFixed(2)}s into "${targetClip.name}"`);
  };

  const handleDeleteKeyframe = (boneName: string, time: number) => {
    const finalClips = spec.export.custom_animations.map((c) => {
      if (c.name !== activeClip) return c;
      return {
        ...c,
        tracks: c.tracks
          .map((tr) =>
            tr.bone_name === boneName
              ? { ...tr, keyframes: tr.keyframes.filter((k) => Math.abs(k.time - time) > 0.02) }
              : tr
          )
          .filter((tr) => tr.keyframes.length > 0),
      };
    });
    updateSection('export', { custom_animations: finalClips });
  };

  const handleScrub = (t: number | null) => {
    setScrubTime(t);
    if (t !== null) {
      setPlaying(false);
      setCurrentTime(t);
      const activeCustom = spec.export.custom_animations.find((c) => c.name === activeClip);
      if (activeCustom) {
        setBonePoses(sampleCustomClipPose(activeCustom, t));
      }
    }
  };

  const handleExportDownload = async () => {
    setExporting(true);
    setExportToast(null);
    try {
      const fname = await downloadCharacterExport(spec);
      setExportToast(`Exported ${fname} for Godot 4!`);
    } catch (e: any) {
      setExportToast(`Export error: ${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleExportFolder = async () => {
    if (!window.manasDesktop?.pickDirectory) return handleExportDownload();
    const dir = await window.manasDesktop.pickDirectory('Export Manas Character to Godot Project');
    if (!dir) return;
    setExporting(true);
    try {
      const res = await exportToDisk(spec, dir);
      setExportToast(`Saved ${res.files.length} files to ${res.output_dir}`);
      await window.manasDesktop.openFolder(res.output_dir);
    } catch (e: any) {
      setExportToast(`Export error: ${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const toggleAnim = (clip: AnimationClipName) => {
    const cur = spec.export.animations;
    const next = cur.includes(clip) ? cur.filter((x) => x !== clip) : [...cur, clip];
    updateSection('export', { animations: next });
  };

  // Blender-like Workspace Presets along the top bar
  const workspaces: { id: string; label: string; tab: PropTab; pose?: boolean }[] = [
    { id: 'layout', label: 'Layout', tab: 'presets', pose: false },
    { id: 'sculpt', label: 'Body & Face', tab: 'face', pose: false },
    { id: 'wardrobe', label: 'Wardrobe & Saree', tab: 'clothing', pose: false },
    { id: 'groom', label: 'Hair & Beard', tab: 'hair', pose: false },
    { id: 'animation', label: 'Animation & Pose', tab: 'pose', pose: true },
    { id: 'godot', label: 'Godot Export', tab: 'export', pose: false },
  ];

  const propTabs: { id: PropTab; title: string; icon: React.ReactNode }[] = [
    { id: 'presets', title: 'Presets & Randomizer', icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'body', title: 'Body Proportions', icon: <User className="h-3.5 w-3.5" /> },
    { id: 'face', title: 'Face & Skin', icon: <Smile className="h-3.5 w-3.5" /> },
    { id: 'hair', title: 'Hair, Beard & Turban', icon: <Scissors className="h-3.5 w-3.5" /> },
    { id: 'clothing', title: 'Clothing & Saree', icon: <Shirt className="h-3.5 w-3.5" /> },
    { id: 'pose', title: 'Bone Pose & Animation', icon: <Bone className="h-3.5 w-3.5" /> },
    { id: 'export', title: 'Godot 4 Export', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-screen w-screen flex-col bg-[#1d1d1d] text-[#e2e2e2]">
      {/* Classic Blender Top Bar (36px) */}
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-[#111] bg-[#181818] px-2.5 text-[11px]">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 pr-2">
            <div className="flex h-5 w-5 items-center justify-center rounded bg-[#e87a24] text-[11px] font-bold text-[#141414]">
              M
            </div>
            <span className="font-bold tracking-wider text-[#f0f0f0]">MANAS</span>
          </div>

          {/* Blender Workspace Tabs */}
          <div className="flex items-center gap-0.5">
            {workspaces.map((ws) => {
              const active = activeTab === ws.tab || (ws.id === 'sculpt' && (activeTab === 'body' || activeTab === 'face'));
              return (
                <button
                  key={ws.id}
                  onClick={() => {
                    setActiveTab(ws.tab);
                    if (ws.pose !== undefined) setPoseMode(ws.pose);
                  }}
                  className={`rounded-t px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'bg-[#2a2a2a] text-white'
                      : 'text-[#9e9e9e] hover:bg-[#232323] hover:text-[#e2e2e2]'
                  }`}
                >
                  {ws.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Quick Actions */}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={spec.name}
            onChange={(e) => setSpec((prev) => ({ ...prev, name: e.target.value }))}
            className="w-36 rounded border border-[#3a3a3a] bg-[#222] px-2 py-0.5 text-[11px] text-[#eee] outline-none focus:border-[#4772b3]"
            placeholder="Character Name"
          />
          <button
            onClick={handleRandomize}
            className="flex items-center gap-1 rounded border border-[#444] bg-[#2d2d2d] px-2.5 py-1 text-[11px] text-[#e6e6e6] hover:border-[#e87a24] hover:bg-[#383838]"
          >
            <Shuffle className="h-3 w-3 text-[#e87a24]" /> Randomize
          </button>
          <button
            onClick={() => setBatchOpen(true)}
            className="flex items-center gap-1 rounded border border-[#444] bg-[#2d2d2d] px-2.5 py-1 text-[11px] text-[#e6e6e6] hover:border-[#4772b3] hover:bg-[#383838]"
          >
            <Users className="h-3 w-3 text-[#7ab3ff]" /> Batch Crowd
          </button>
          <button
            disabled={exporting}
            onClick={handleExportFolder}
            className="flex items-center gap-1 rounded bg-[#4772b3] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#5a86c8] disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : window.manasDesktop?.isElectron ? (
              <FolderOutput className="h-3 w-3" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            Export .GLB
          </button>
        </div>
      </header>

      {/* Main Blender Split Body */}
      <div className="flex min-h-0 flex-1">
        {/* Left/Center Column: 3D Viewport (Top) + Dope Sheet Timeline (Bottom) */}
        <div className="flex min-w-0 flex-1 flex-col">
          <Viewport3D
            glbBuffer={glbBuffer}
            stats={stats}
            loading={loading}
            styleMode={spec.style_mode}
            shadingMode={spec.shading_mode}
            poseMode={poseMode}
            onPoseModeChange={(v) => {
              setPoseMode(v);
              if (v) setActiveTab('pose');
            }}
            bonePoses={bonePoses}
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
            onStyleModeChange={(m) => setSpec((p) => ({ ...p, style_mode: m }))}
            onShadingModeChange={(s) => setSpec((p) => ({ ...p, shading_mode: s }))}
          />

          <AnimationTimeline
            builtInClips={builtInClips}
            customClips={spec.export.custom_animations}
            activeClip={activeClip}
            onSelectClip={(name) => {
              setActiveClip(name);
              setPoseMode(false);
              setScrubTime(null);
              const cc = spec.export.custom_animations.find((c) => c.name === name);
              if (cc) setClipDuration(cc.duration);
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
            selectedBone={selectedBone}
            onSelectBone={(b) => {
              setSelectedBone(b);
              setPoseMode(true);
              setActiveTab('pose');
            }}
            onCreateCustomClip={handleCreateCustomClip}
            onDeleteCustomClip={handleDeleteCustomClip}
            onInsertKeyframe={handleInsertKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onCaptureFrameToPose={handleCaptureFrameToPose}
            onUpdateClipDuration={handleUpdateClipDuration}
            bonePoses={bonePoses}
          />
        </div>

        {/* Right Column: Classic Blender Outliner (Top) + Properties Editor (Bottom) */}
        <aside className="flex w-[370px] shrink-0 flex-col border-l border-[#3d3d3d] bg-[#282828]">
          {/* Compact Blender Outliner */}
          <div className="flex h-36 shrink-0 flex-col border-b border-[#3d3d3d] bg-[#232323]">
            <div className="flex items-center justify-between border-b border-[#343434] bg-[#2c2c2c] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#b5b5b5]">
              <span>Outliner — {poseMode ? 'Rig Bones' : 'Scene Collection'}</span>
              <span className="font-mono text-[#7ab3ff]">{spec.name}</span>
            </div>
            <div className="flex-1 overflow-y-auto px-2 py-1 text-[11px]">
              {poseMode ? (
                <div className="grid grid-cols-2 gap-1">
                  {POSEABLE_BONES.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        setSelectedBone(b.id);
                        setActiveTab('pose');
                      }}
                      className={`truncate rounded px-1.5 py-0.5 text-left text-[10px] ${
                        selectedBone === b.id
                          ? 'bg-[#e87a24] font-semibold text-black'
                          : bonePoses[b.id]
                          ? 'bg-[#363d49] text-[#a9c8f5]'
                          : 'text-[#c4c4c4] hover:bg-[#323232]'
                      }`}
                    >
                      • {b.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-0.5 text-[11px] text-[#c8c8c8]">
                  <button onClick={() => setActiveTab('pose')} className="block w-full rounded px-1.5 py-0.5 text-left hover:bg-[#323232]">
                    🦴 Armature ({stats?.bones ?? 53} bones)
                  </button>
                  <button onClick={() => setActiveTab('body')} className="block w-full rounded px-1.5 py-0.5 text-left hover:bg-[#323232]">
                    🧍 Body Mesh ({spec.style_mode.replace(/_/g, ' ')})
                  </button>
                  <button onClick={() => setActiveTab('hair')} className="block w-full rounded px-1.5 py-0.5 text-left hover:bg-[#323232]">
                    💇 Hair: {spec.hair.style} / Beard: {spec.hair.facial_hair}
                  </button>
                  <button onClick={() => setActiveTab('clothing')} className="block w-full rounded px-1.5 py-0.5 text-left hover:bg-[#323232]">
                    👕 Top: {spec.clothing.top} • Bottom: {spec.clothing.bottom}
                  </button>
                  {spec.clothing.drape !== 'none' && (
                    <button onClick={() => setActiveTab('clothing')} className="block w-full rounded px-1.5 py-0.5 text-left hover:bg-[#323232]">
                      🧣 Drape: {spec.clothing.drape}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Blender Properties Editor: Vertical Icon Rail + Scrollable Drawers */}
          <div className="flex min-h-0 flex-1">
            {/* Vertical Blender Properties Icon Strip */}
            <div className="flex w-9 shrink-0 flex-col items-center gap-1 border-r border-[#383838] bg-[#202020] py-2">
              {propTabs.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    title={t.title}
                    onClick={() => setActiveTab(t.id)}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${
                      active
                        ? 'bg-[#4772b3] text-white'
                        : 'text-[#9e9e9e] hover:bg-[#303030] hover:text-white'
                    }`}
                  >
                    {t.icon}
                  </button>
                );
              })}
            </div>

            {/* Active Property Panels */}
            <div className="flex-1 overflow-y-auto p-2">
              {error && (
                <div className="mb-2 rounded border border-rose-500/60 bg-rose-950/60 p-2 text-[11px] text-rose-200">
                  {error}
                </div>
              )}
              {exportToast && (
                <div className="mb-2 flex items-center gap-1.5 rounded border border-emerald-500/50 bg-emerald-950/50 p-2 text-[11px] text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="break-all">{exportToast}</span>
                </div>
              )}

              {/* TAB: PRESETS & RANDOMIZER */}
              {activeTab === 'presets' && (
                <>
                  <Section title="Wardrobe & Style Presets" badge="9 archetypes">
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.entries(presets).map(([key, p]) => (
                        <button
                          key={key}
                          onClick={() =>
                            setSpec({
                              ...p,
                              style_mode: spec.style_mode,
                              shading_mode: spec.shading_mode,
                              export: { ...spec.export },
                            })
                          }
                          className={`rounded border px-2 py-1.5 text-left transition ${
                            spec.name === p.name
                              ? 'border-[#e87a24] bg-[#3b3024]'
                              : 'border-[#404040] bg-[#252525] hover:border-[#666]'
                          }`}
                        >
                          <div className="truncate text-[11px] font-medium text-[#eee]">
                            {p.name.replace(/_/g, ' ')}
                          </div>
                          <div className="truncate text-[9px] text-[#9a9a9a]">
                            {p.clothing.top.replace(/_/g, ' ')} + {p.clothing.bottom.replace(/_/g, ' ')}
                          </div>
                        </button>
                      ))}
                    </div>
                  </Section>

                  <Section title="Procedural Randomizer" badge="Full Face + Body">
                    <SelectRow
                      label="Wardrobe Style"
                      value={randTheme}
                      onChange={setRandTheme}
                      options={[
                        { value: 'mixed', label: 'Mixed Everyday + Traditional' },
                        { value: 'urban_modern', label: 'Urban Modern' },
                        { value: 'traditional_everyday', label: 'Traditional Everyday' },
                        { value: 'festive', label: 'Festive / Formal Ethnic' },
                        { value: 'casual_rural', label: 'Casual / Traditional Rural' },
                      ]}
                    />
                    <button
                      onClick={handleRandomize}
                      className="flex w-full items-center justify-center gap-1.5 rounded bg-[#e87a24] py-1.5 text-[11px] font-semibold text-black hover:bg-[#f2964b]"
                    >
                      <Shuffle className="h-3.5 w-3.5" /> Randomize Face, Body & Outfit
                    </button>
                  </Section>
                </>
              )}

              {/* TAB: BODY */}
              {activeTab === 'body' && (
                <>
                  <Section title="Body Macro Proportions">
                    <SliderRow label="Gender" value={spec.body.gender} leftHint="Fem" rightHint="Masc" onChange={(v) => updateSection('body', { gender: v })} />
                    <SliderRow label="Age" value={spec.body.age} leftHint="Youth" rightHint="Elder" onChange={(v) => updateSection('body', { age: v })} />
                    <SliderRow label="Height" value={spec.body.height} leftHint="Short" rightHint="Tall" onChange={(v) => updateSection('body', { height: v })} />
                    <SliderRow label="Weight" value={spec.body.weight} leftHint="Lean" rightHint="Heavy" onChange={(v) => updateSection('body', { weight: v })} />
                    <SliderRow label="Muscle" value={spec.body.muscle} leftHint="Soft" rightHint="Athletic" onChange={(v) => updateSection('body', { muscle: v })} />
                    <SliderRow label="Belly / Midsection" value={spec.body.belly} onChange={(v) => updateSection('body', { belly: v })} />
                  </Section>
                  <Section title="Silhouette Fine-Tuning">
                    <SliderRow label="Shoulders" value={spec.body.shoulders} min={-1} max={1} onChange={(v) => updateSection('body', { shoulders: v })} />
                    <SliderRow label="Waist" value={spec.body.waist} min={-1} max={1} onChange={(v) => updateSection('body', { waist: v })} />
                    <SliderRow label="Hips" value={spec.body.hips} min={-1} max={1} onChange={(v) => updateSection('body', { hips: v })} />
                    <SliderRow label="Chest / Bust" value={spec.body.chest_bust} min={-1} max={1} onChange={(v) => updateSection('body', { chest_bust: v })} />
                    <SliderRow label="Arm Thickness" value={spec.body.arm_thickness} min={-1} max={1} onChange={(v) => updateSection('body', { arm_thickness: v })} />
                    <SliderRow label="Leg Thickness" value={spec.body.leg_thickness} min={-1} max={1} onChange={(v) => updateSection('body', { leg_thickness: v })} />
                    <SliderRow label="Stylized Head Scale" value={spec.body.stylized_head_scale} min={-0.2} max={0.45} onChange={(v) => updateSection('body', { stylized_head_scale: v })} />
                  </Section>
                </>
              )}

              {/* TAB: FACE & SKIN */}
              {activeTab === 'face' && (
                <>
                  <Section title="Skin Tone & Details">
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-[#ccc]">Skin Melanin</span>
                        <span className="font-mono text-[10px]">{spec.skin.melanin.toFixed(2)}</span>
                      </div>
                      <div
                        className="mb-1 h-2 w-full rounded-sm"
                        style={{
                          background: 'linear-gradient(90deg, #eec8ac 0%, #d6a680 28%, #b07b56 56%, #805236 80%, #503020 100%)',
                        }}
                      />
                      <input type="range" min={0} max={1} step={0.01} value={spec.skin.melanin} onChange={(e) => updateSection('skin', { melanin: parseFloat(e.target.value) })} className="w-full" />
                    </div>
                    <SliderRow label="Undertone" value={spec.skin.undertone} min={-1} max={1} leftHint="Cool/Olive" rightHint="Warm Golden" onChange={(v) => updateSection('skin', { undertone: v })} />
                    <SliderRow label="Skin Roughness" value={spec.skin.roughness} min={0.3} max={0.92} onChange={(v) => updateSection('skin', { roughness: v })} />
                    <SliderRow label="Face Aging" value={spec.skin.face_aging} onChange={(v) => updateSection('skin', { face_aging: v })} />
                    <SelectRow
                      label="Forehead Mark"
                      value={spec.skin.bindi}
                      onChange={(v) => updateSection('skin', { bindi: v })}
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'round_red', label: 'Round Red Bindi' },
                        { value: 'round_maroon', label: 'Round Maroon Bindi' },
                        { value: 'round_black', label: 'Round Black Bindi' },
                        { value: 'long_red', label: 'Long Red Bindi' },
                        { value: 'tilak_saffron', label: 'Saffron Tilak' },
                        { value: 'vibhuti', label: 'Vibhuti Stripes' },
                      ]}
                    />
                    <SelectRow
                      label="Glasses"
                      value={spec.skin.glasses}
                      onChange={(v) => updateSection('skin', { glasses: v })}
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'round', label: 'Round Frames' },
                        { value: 'rectangular', label: 'Rectangular Frames' },
                        { value: 'aviator', label: 'Aviator Frames' },
                      ]}
                    />
                  </Section>

                  <Section title="Cranial Structure Blend" defaultOpen={false}>
                    <SliderRow label="Structure Basis A" value={spec.structure.basis_a} onChange={(v) => updateSection('structure', { basis_a: v })} />
                    <SliderRow label="Structure Basis B" value={spec.structure.basis_b} onChange={(v) => updateSection('structure', { basis_b: v })} />
                    <SliderRow label="Structure Basis C" value={spec.structure.basis_c} onChange={(v) => updateSection('structure', { basis_c: v })} />
                  </Section>

                  <Section title="Facial Sculpting">
                    <SliderRow label="Face Width" value={spec.face.face_width} min={-1} max={1} onChange={(v) => updateSection('face', { face_width: v })} />
                    <SliderRow label="Face Height" value={spec.face.face_height} min={-1} max={1} onChange={(v) => updateSection('face', { face_height: v })} />
                    <SliderRow label="Round vs Square" value={spec.face.face_roundness} min={-1} max={1} onChange={(v) => updateSection('face', { face_roundness: v })} />
                    <SliderRow label="Diamond Jaw" value={spec.face.face_diamond} min={0} max={1} onChange={(v) => updateSection('face', { face_diamond: v })} />
                    <SliderRow label="Cheekbones" value={spec.face.cheekbones} min={-1} max={1} onChange={(v) => updateSection('face', { cheekbones: v })} />
                    <SliderRow label="Cheek Fullness" value={spec.face.cheek_fullness} min={-1} max={1} onChange={(v) => updateSection('face', { cheek_fullness: v })} />
                    <SliderRow label="Nose Width" value={spec.face.nose_width} min={-1} max={1} onChange={(v) => updateSection('face', { nose_width: v })} />
                    <SliderRow label="Nose Length" value={spec.face.nose_length} min={-1} max={1} onChange={(v) => updateSection('face', { nose_length: v })} />
                    <SliderRow label="Nose Depth" value={spec.face.nose_depth} min={-1} max={1} onChange={(v) => updateSection('face', { nose_depth: v })} />
                    <SliderRow label="Nose Bridge Curve" value={spec.face.nose_bridge_curve} min={-1} max={1} onChange={(v) => updateSection('face', { nose_bridge_curve: v })} />
                    <SliderRow label="Nose Hump" value={spec.face.nose_hump} min={0} max={1} onChange={(v) => updateSection('face', { nose_hump: v })} />
                    <SliderRow label="Nose Tip Angle" value={spec.face.nose_tip_angle} min={-1} max={1} onChange={(v) => updateSection('face', { nose_tip_angle: v })} />
                    <SliderRow label="Eye Size" value={spec.face.eye_size} min={-1} max={1} onChange={(v) => updateSection('face', { eye_size: v })} />
                    <SliderRow label="Eyelid Fold" value={spec.face.eye_epicanthus} min={0} max={1} onChange={(v) => updateSection('face', { eye_epicanthus: v })} />
                    <SliderRow label="Eye Tilt" value={spec.face.eye_tilt} min={-1} max={1} onChange={(v) => updateSection('face', { eye_tilt: v })} />
                    <SliderRow label="Lip Fullness" value={spec.face.lip_fullness} min={-1} max={1} onChange={(v) => updateSection('face', { lip_fullness: v })} />
                    <SliderRow label="Mouth Width" value={spec.face.mouth_width} min={-1} max={1} onChange={(v) => updateSection('face', { mouth_width: v })} />
                    <SliderRow label="Chin Width" value={spec.face.chin_width} min={-1} max={1} onChange={(v) => updateSection('face', { chin_width: v })} />
                    <SliderRow label="Chin Prominence" value={spec.face.chin_prominence} min={-1} max={1} onChange={(v) => updateSection('face', { chin_prominence: v })} />
                    <SliderRow label="Smile" value={spec.face.smile} min={-1} max={1} onChange={(v) => updateSection('face', { smile: v })} />
                  </Section>
                </>
              )}

              {/* TAB: HAIR, SHADED BEARD & HEADWEAR */}
              {activeTab === 'hair' && (
                <>
                  <Section title="Scalp-Fitted Hair" badge="True Mesh">
                    <PillGroup
                      label="Hair Mesh Mode"
                      value={spec.hair.render_mode}
                      onChange={(v) => updateSection('hair', { render_mode: v })}
                      options={[
                        { value: 'stylized_solid', label: 'Solid Sculpted' },
                        { value: 'layered_strands', label: 'Layered Strands' },
                      ]}
                    />
                    <SelectRow
                      label="Hair Style"
                      value={spec.hair.style}
                      onChange={(v) => updateSection('hair', { style: v })}
                      options={[
                        { value: 'side_part', label: 'Side Part' },
                        { value: 'short_crop', label: 'Short Crop' },
                        { value: 'oiled_slick', label: 'Slick Back' },
                        { value: 'curly_wavy', label: 'Curly / Wavy' },
                        { value: 'receding', label: 'Receding Hairline' },
                        { value: 'medium_bob', label: 'Medium Bob' },
                        { value: 'long_straight', label: 'Long Straight' },
                        { value: 'braid_plait', label: 'Braid / Plait (+Spring)' },
                        { value: 'juda_bun', label: 'Juda Bun' },
                        { value: 'juda_gajra', label: 'Juda + Jasmine Gajra' },
                        { value: 'bald', label: 'Bald' },
                      ]}
                    />
                    <SliderRow label="Length" value={spec.hair.length} onChange={(v) => updateSection('hair', { length: v })} />
                    <SliderRow label="Volume" value={spec.hair.volume} onChange={(v) => updateSection('hair', { volume: v })} />
                    <ColorRow label="Hair Color" value={spec.hair.color} swatches={['#120f0e', '#1e1612', '#3a271d', '#5c3c28', '#8a8685']} onChange={(v) => updateSection('hair', { color: v })} />
                    <SliderRow label="Graying" value={spec.hair.graying} onChange={(v) => updateSection('hair', { graying: v })} />
                  </Section>

                  <Section title="Shaded Facial Hair" badge="Clean Texture">
                    <SelectRow
                      label="Style"
                      value={spec.hair.facial_hair}
                      onChange={(v) => updateSection('hair', { facial_hair: v })}
                      options={[
                        { value: 'none', label: 'Clean Shaven' },
                        { value: 'stubble', label: 'Stubble Shade' },
                        { value: 'mustache_neat', label: 'Neat Mustache' },
                        { value: 'mustache_thick', label: 'Thick Mustache' },
                        { value: 'goatee', label: 'Goatee' },
                        { value: 'short_beard', label: 'Short Shaded Beard' },
                        { value: 'full_beard', label: 'Full Shaded Beard' },
                        { value: 'sikh_beard', label: 'Full Dense Beard' },
                      ]}
                    />
                    {spec.hair.facial_hair !== 'none' && (
                      <SliderRow label="Shade Density" value={spec.hair.facial_hair_density} onChange={(v) => updateSection('hair', { facial_hair_density: v })} />
                    )}
                  </Section>

                  <Section title="Layered Turbans & Headwear">
                    <SelectRow
                      label="Headwear"
                      value={spec.hair.headwear}
                      onChange={(v) => updateSection('hair', { headwear: v })}
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'sikh_pagdi', label: 'Sikh Dastar / Pagdi (Layered)' },
                        { value: 'rajasthani_pagdi', label: 'Rajasthani Safa / Pagdi' },
                        { value: 'gandhi_topi', label: 'Folded Cotton Topi' },
                        { value: 'baseball_cap', label: 'Baseball Cap' },
                      ]}
                    />
                    {spec.hair.headwear !== 'none' && (
                      <>
                        <ColorRow label="Main Cloth" value={spec.hair.headwear_color} swatches={FABRIC_SWATCHES} onChange={(v) => updateSection('hair', { headwear_color: v })} />
                        <ColorRow label="Inner Fifty / Trim" value={spec.hair.headwear_accent} swatches={ACCENT_SWATCHES} onChange={(v) => updateSection('hair', { headwear_accent: v })} />
                      </>
                    )}
                  </Section>
                </>
              )}

              {/* TAB: CLOTHING & SAREE STUDIO */}
              {activeTab === 'clothing' && (
                <>
                  <Section title="Upper Garment (Top)" badge="Geometry + Cloth">
                    <SelectRow
                      label="Top Style"
                      value={spec.clothing.top}
                      onChange={(v) => updateSection('clothing', { top: v })}
                      options={[
                        { value: 'kurta_long', label: 'Long Kurta' },
                        { value: 'kurta_short', label: 'Short Kurta' },
                        { value: 'sherwani', label: 'Sherwani' },
                        { value: 'nehru_jacket', label: 'Nehru Jacket' },
                        { value: 'saree_blouse', label: 'Saree Blouse' },
                        { value: 'choli_blouse', label: 'Choli Blouse' },
                        { value: 'collared_shirt', label: 'Collared Shirt' },
                        { value: 'tshirt', label: 'T-Shirt' },
                        { value: 'none', label: 'None' },
                      ]}
                    />
                    {spec.clothing.top !== 'none' && (
                      <>
                        <SelectRow
                          label="Neckline"
                          value={spec.clothing.top_neckline}
                          onChange={(v) => updateSection('clothing', { top_neckline: v })}
                          options={[
                            { value: 'mandarin_collar', label: 'Mandarin / Band Collar' },
                            { value: 'round', label: 'Round Neck' },
                            { value: 'v_neck', label: 'V-Neck' },
                            { value: 'scoop', label: 'Scoop / Blouse Neck' },
                            { value: 'boat_neck', label: 'Boat Neck' },
                            { value: 'collared_open', label: 'Open Collar Shirt' },
                          ]}
                        />
                        <SliderRow label="Neckline Depth" value={spec.clothing.top_neck_depth} onChange={(v) => updateSection('clothing', { top_neck_depth: v })} />
                        <SliderRow label="Hem Length" value={spec.clothing.top_hem_length} leftHint="Crop" rightHint="Knee" onChange={(v) => updateSection('clothing', { top_hem_length: v })} />
                        <SliderRow label="Sleeve Length" value={spec.clothing.top_sleeve_length} leftHint="Sleeveless" rightHint="Full" onChange={(v) => updateSection('clothing', { top_sleeve_length: v })} />
                        <SliderRow label="Fit / Ease" value={spec.clothing.top_ease} onChange={(v) => updateSection('clothing', { top_ease: v })} />
                        <SliderRow label="Hem Flare" value={spec.clothing.top_flare} onChange={(v) => updateSection('clothing', { top_flare: v })} />
                        <SelectRow label="Pattern" value={spec.clothing.top_textile.pattern} onChange={(v) => updateTextile('top_textile', { pattern: v })} options={TEXTILE_PATTERNS} />
                        <SliderRow label="Border Width" value={spec.clothing.top_textile.border_width} min={0.02} max={0.38} onChange={(v) => updateTextile('top_textile', { border_width: v })} />
                        <ColorRow label="Main Color" value={spec.clothing.top_textile.primary_color} swatches={FABRIC_SWATCHES} onChange={(v) => updateTextile('top_textile', { primary_color: v })} />
                        <ColorRow label="Accent / Zari" value={spec.clothing.top_textile.accent_color} swatches={ACCENT_SWATCHES} onChange={(v) => updateTextile('top_textile', { accent_color: v })} />
                      </>
                    )}
                  </Section>

                  <Section title="Lower Garment / Saree Skirt" badge="Subdivided">
                    <SelectRow
                      label="Bottom Style"
                      value={spec.clothing.bottom}
                      onChange={(v) => updateSection('clothing', { bottom: v })}
                      options={[
                        { value: 'saree_skirt', label: 'Saree Pleated Wrap' },
                        { value: 'pajama', label: 'Kurta Pajama' },
                        { value: 'salwar', label: 'Pleated Salwar' },
                        { value: 'churidar', label: 'Churidar' },
                        { value: 'dhoti', label: 'Traditional Dhoti' },
                        { value: 'lungi', label: 'Lungi / Veshti' },
                        { value: 'trousers', label: 'Trousers' },
                        { value: 'jeans', label: 'Jeans' },
                        { value: 'shorts', label: 'Shorts' },
                        { value: 'none', label: 'None' },
                      ]}
                    />
                    {spec.clothing.bottom !== 'none' && (
                      <>
                        <SliderRow label="Waist Rise" value={spec.clothing.bottom_waist_rise} leftHint="Low" rightHint="High" onChange={(v) => updateSection('clothing', { bottom_waist_rise: v })} />
                        <SliderRow label="Length" value={spec.clothing.bottom_length} min={0.2} max={1.0} leftHint="Short" rightHint="Floor" onChange={(v) => updateSection('clothing', { bottom_length: v })} />
                        <SliderRow label="Ease / Flare" value={spec.clothing.bottom_ease} onChange={(v) => updateSection('clothing', { bottom_ease: v })} />
                        {['saree_skirt', 'dhoti'].includes(spec.clothing.bottom) && (
                          <>
                            <SliderRow label="Pleat Count" value={spec.clothing.bottom_pleat_count} min={0} max={16} step={1} onChange={(v) => updateSection('clothing', { bottom_pleat_count: Math.round(v) })} />
                            <SliderRow label="Pleat Depth" value={spec.clothing.bottom_pleat_depth} onChange={(v) => updateSection('clothing', { bottom_pleat_depth: v })} />
                          </>
                        )}
                        <SelectRow label="Pattern" value={spec.clothing.bottom_textile.pattern} onChange={(v) => updateTextile('bottom_textile', { pattern: v })} options={TEXTILE_PATTERNS} />
                        <SliderRow label="Border Width" value={spec.clothing.bottom_textile.border_width} min={0.02} max={0.38} onChange={(v) => updateTextile('bottom_textile', { border_width: v })} />
                        <ColorRow label="Main Color" value={spec.clothing.bottom_textile.primary_color} swatches={FABRIC_SWATCHES} onChange={(v) => updateTextile('bottom_textile', { primary_color: v })} />
                        <ColorRow label="Border / Accent" value={spec.clothing.bottom_textile.accent_color} swatches={ACCENT_SWATCHES} onChange={(v) => updateTextile('bottom_textile', { accent_color: v })} />
                      </>
                    )}
                  </Section>

                  <Section title="Saree Pallu / Dupatta / Drape" badge="3 Saree Styles">
                    <SelectRow
                      label="Drape Style"
                      value={spec.clothing.drape}
                      onChange={(v) => updateSection('clothing', { drape: v })}
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'saree_pallu_pleated', label: 'Saree Pallu (Pinned Pleated)' },
                        { value: 'saree_pallu_flowing', label: 'Saree Pallu (Open Flowing)' },
                        { value: 'saree_pallu_front', label: 'Saree Pallu (Seedha / Front)' },
                        { value: 'dupatta_shoulder', label: 'Dupatta (Over Shoulder)' },
                        { value: 'dupatta_neck', label: 'Dupatta (Across Chest)' },
                        { value: 'gamcha_shoulder', label: 'Gamcha (Over Shoulder)' },
                        { value: 'shawl', label: 'Shawl' },
                      ]}
                    />
                    {spec.clothing.drape !== 'none' && (
                      <>
                        <SliderRow label="Drape Width" value={spec.clothing.drape_width} min={0.2} max={1.0} onChange={(v) => updateSection('clothing', { drape_width: v })} />
                        <SliderRow label="Pallu Drop Length" value={spec.clothing.drape_length} min={0.2} max={1.0} onChange={(v) => updateSection('clothing', { drape_length: v })} />
                        <SelectRow label="Pattern" value={spec.clothing.drape_textile.pattern} onChange={(v) => updateTextile('drape_textile', { pattern: v })} options={TEXTILE_PATTERNS} />
                        <SliderRow label="Border Width" value={spec.clothing.drape_textile.border_width} min={0.02} max={0.38} onChange={(v) => updateTextile('drape_textile', { border_width: v })} />
                        <ColorRow label="Drape Color" value={spec.clothing.drape_textile.primary_color} swatches={FABRIC_SWATCHES} onChange={(v) => updateTextile('drape_textile', { primary_color: v })} />
                        <ColorRow label="Zari / Border" value={spec.clothing.drape_textile.accent_color} swatches={ACCENT_SWATCHES} onChange={(v) => updateTextile('drape_textile', { accent_color: v })} />
                      </>
                    )}
                  </Section>

                  <Section title="Footwear & Culling" defaultOpen={false}>
                    <SelectRow
                      label="Footwear"
                      value={spec.clothing.footwear}
                      onChange={(v) => updateSection('clothing', { footwear: v })}
                      options={[
                        { value: 'chappal', label: 'Sandals / Chappal' },
                        { value: 'mojari', label: 'Mojari / Jutti' },
                        { value: 'sneakers', label: 'Sneakers' },
                        { value: 'formal_shoes', label: 'Formal Shoes' },
                        { value: 'barefoot', label: 'Barefoot' },
                      ]}
                    />
                    {spec.clothing.footwear !== 'barefoot' && (
                      <ColorRow label="Color" value={spec.clothing.footwear_color} swatches={['#4a2e1b', '#6b3e26', '#211d1c', '#dedad2']} onChange={(v) => updateSection('clothing', { footwear_color: v })} />
                    )}
                    <ToggleRow label="Auto-Cull Covered Body" hint="Saves polygons under clothes (preserves fingers & ankles)" checked={spec.clothing.cull_hidden_body} onChange={(v) => updateSection('clothing', { cull_hidden_body: v })} />
                  </Section>
                </>
              )}

              {/* TAB: BONE POSE & CUSTOM ANIMATION INSPECTOR */}
              {activeTab === 'pose' && (
                <>
                  <Section title="Bone Transform (Live 60 FPS)" badge={selectedBone}>
                    <SelectRow
                      label="Active Bone"
                      value={selectedBone}
                      onChange={(v) => {
                        setSelectedBone(v);
                        setPoseMode(true);
                      }}
                      options={POSEABLE_BONES.map((b) => ({ value: b.id, label: `${b.group}: ${b.label}` }))}
                    />
                    <SliderRow label="Rotation X (Pitch)" value={curBonePose.rx} min={-160} max={160} step={1} unit="°" onChange={(v) => setSelectedBonePose({ rx: v })} />
                    <SliderRow label="Rotation Y (Yaw)" value={curBonePose.ry} min={-160} max={160} step={1} unit="°" onChange={(v) => setSelectedBonePose({ ry: v })} />
                    <SliderRow label="Rotation Z (Roll)" value={curBonePose.rz} min={-160} max={160} step={1} unit="°" onChange={(v) => setSelectedBonePose({ rz: v })} />

                    {selectedBone === 'Hips' && (
                      <div className="border-t border-[#3d3d3d] pt-2">
                        <SliderRow label="Hips Offset X" value={curBonePose.tx ?? 0} min={-0.6} max={0.6} step={0.01} unit="m" onChange={(v) => setSelectedBonePose({ tx: v })} />
                        <SliderRow label="Hips Height Y" value={curBonePose.ty ?? 0} min={-0.8} max={0.5} step={0.01} unit="m" onChange={(v) => setSelectedBonePose({ ty: v })} />
                        <SliderRow label="Hips Offset Z" value={curBonePose.tz ?? 0} min={-0.6} max={0.6} step={0.01} unit="m" onChange={(v) => setSelectedBonePose({ tz: v })} />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        onClick={handleMirrorBone}
                        className="flex items-center justify-center gap-1 rounded border border-[#4a4a4a] bg-[#242424] py-1 text-[10px] text-[#ddd] hover:bg-[#383838]"
                      >
                        <FlipHorizontal2 className="h-3 w-3" /> Mirror L ↔ R
                      </button>
                      <button
                        onClick={() => setSelectedBonePose({ rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 })}
                        className="flex items-center justify-center gap-1 rounded border border-[#4a4a4a] bg-[#242424] py-1 text-[10px] text-[#ddd] hover:bg-[#383838]"
                      >
                        <RotateCcw className="h-3 w-3" /> Reset Bone
                      </button>
                    </div>
                    <button
                      onClick={() => setBonePoses({})}
                      className="w-full rounded border border-[#4a4a4a] bg-[#242424] py-1 text-[10px] text-[#bbb] hover:bg-[#3a2525] hover:text-rose-200"
                    >
                      Clear All Pose Transforms
                    </button>
                  </Section>

                  <Section title="Quick Animation Workflow">
                    <p className="text-[10px] leading-relaxed text-[#aaaaaa]">
                      1. Click <strong className="text-white">+ New Clip</strong> in the bottom Dope Sheet (or <strong className="text-[#7ab3ff]">Freeze to Pose</strong> to edit an existing animation).<br />
                      2. Pick bones in the Outliner above and rotate them in real time.<br />
                      3. Scrub the timeline and press <strong className="text-[#e87a24]">I</strong> (or click <em>Insert Keyframe</em>).<br />
                      4. All custom clips export automatically inside your Godot <code>.glb</code>!
                    </p>
                  </Section>
                </>
              )}

              {/* TAB: GODOT 4 EXPORT */}
              {activeTab === 'export' && (
                <>
                  <Section title="Godot 4 Rig & Retargeting">
                    <SelectRow
                      label="Rig Naming"
                      value={spec.export.rig_type}
                      onChange={(v) => updateSection('export', { rig_type: v })}
                      options={[
                        { value: 'godot_humanoid', label: 'Godot 4 SkeletonProfileHumanoid' },
                        { value: 'mixamo', label: 'Mixamo (mixamorig:*)' },
                        { value: 'game_engine', label: 'MakeHuman Game Engine' },
                      ]}
                    />
                    <ToggleRow label="Auto Spring-Bone Chains" hint="Drape & Braid bones for SpringBoneSimulator3D" checked={spec.export.include_spring_bones} onChange={(v) => updateSection('export', { include_spring_bones: v })} />
                    <ToggleRow label="Runtime BlendShapes" hint="Smile, Frown, Heavier, Muscular, Older" checked={spec.export.include_blendshapes} onChange={(v) => updateSection('export', { include_blendshapes: v })} />
                  </Section>

                  <Section title="Packaging & Materials">
                    <SelectRow
                      label="Mesh Mode"
                      value={spec.export.export_mode}
                      onChange={(v) => updateSection('export', { export_mode: v })}
                      options={[
                        { value: 'baked_single', label: 'Baked Single Mesh' },
                        { value: 'modular_parts', label: 'Modular Parts' },
                        { value: 'both', label: 'Export BOTH' },
                      ]}
                    />
                    <PillGroup
                      label="Material Packing"
                      value={spec.export.material_mode}
                      onChange={(v) => updateSection('export', { material_mode: v })}
                      options={[
                        { value: 'orm_atlas', label: 'Single ORM Atlas' },
                        { value: 'multi_material', label: 'Multi-Material' },
                      ]}
                    />
                    <SelectRow
                      label="Texture Size"
                      value={String(spec.export.texture_size)}
                      onChange={(v) => updateSection('export', { texture_size: Number(v) as 512 | 1024 | 2048 })}
                      options={[
                        { value: '512', label: '512 × 512' },
                        { value: '1024', label: '1024 × 1024' },
                        { value: '2048', label: '2048 × 2048' },
                      ]}
                    />
                    <ToggleRow label="Generate LOD0 / LOD1 / LOD2" checked={spec.export.generate_lods} onChange={(v) => updateSection('export', { generate_lods: v })} />
                  </Section>

                  <Section title="Exported Animations" badge={`${spec.export.animations.length + spec.export.custom_animations.length}`}>
                    <SelectRow
                      label="Anim Mode"
                      value={spec.export.animation_export_mode}
                      onChange={(v) => updateSection('export', { animation_export_mode: v })}
                      options={[
                        { value: 'embedded', label: 'Embedded in .glb' },
                        { value: 'separate_library', label: 'Separate AnimationLibrary.glb' },
                        { value: 'both', label: 'Export BOTH' },
                      ]}
                    />
                    <div className="grid grid-cols-2 gap-1 pt-1">
                      {ALL_ANIMATIONS.map((a) => {
                        const on = spec.export.animations.includes(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleAnim(a.id)}
                            className={`rounded border px-2 py-1 text-left text-[10px] ${
                              on ? 'border-[#4772b3] bg-[#314769] text-white' : 'border-[#3d3d3d] bg-[#222] text-[#999]'
                            }`}
                          >
                            {on ? '✓ ' : ''}
                            {a.label}
                          </button>
                        );
                      })}
                    </div>
                  </Section>

                  <div className="space-y-1.5 pt-1">
                    {window.manasDesktop?.isElectron && (
                      <button disabled={exporting} onClick={handleExportFolder} className="flex w-full items-center justify-center gap-1.5 rounded bg-[#4772b3] py-2 text-xs font-semibold text-white hover:bg-[#5b86c7]">
                        <FolderOutput className="h-3.5 w-3.5" /> Export to Godot Folder
                      </button>
                    )}
                    <button disabled={exporting} onClick={handleExportDownload} className="flex w-full items-center justify-center gap-1.5 rounded bg-[#e87a24] py-2 text-xs font-semibold text-black hover:bg-[#f2964b]">
                      <Download className="h-3.5 w-3.5" /> Download Godot Package (.glb/.zip)
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </aside>
      </div>

      <BatchFactoryModal open={batchOpen} baseSpec={spec} onClose={() => setBatchOpen(false)} />
    </div>
  );
}

export default App;
