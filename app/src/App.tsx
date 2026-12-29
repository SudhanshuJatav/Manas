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
} from 'lucide-react';
import type {
  AnimationClipName,
  CharacterSpec,
  CharacterStats,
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
import { Viewport3D } from './components/Viewport3D';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './components/Controls';
import { BatchFactoryModal } from './components/BatchFactoryModal';

type TabId = 'presets' | 'body' | 'face' | 'hair' | 'clothing' | 'export';

const TEXTILE_PATTERNS: { value: TextilePattern; label: string }[] = [
  { value: 'solid_cotton', label: 'Khadi / Solid Cotton' },
  { value: 'silk_sheen', label: 'Kanjeevaram / Silk Sheen' },
  { value: 'zari_border', label: 'Zari Woven Hem Border' },
  { value: 'madras_checks', label: 'Madras Checks (Lungi / Gamcha)' },
  { value: 'stripes', label: 'Handloom Stripes' },
  { value: 'block_print', label: 'Jaipuri Block Print' },
  { value: 'bandhani_dots', label: 'Bandhani Tie-Dye Dots' },
  { value: 'denim', label: 'Denim Twill' },
];

const INDIAN_SWATCHES = [
  '#d97724', '#a3162b', '#0f5c52', '#1d3557', '#d64560',
  '#f2c14e', '#f4efe4', '#3b3c40', '#6d28d9', '#5a7d9a',
];

const ACCENT_SWATCHES = ['#f2c94c', '#e5b84b', '#f5efe6', '#b81d33', '#d97724', '#1d3557'];

const ALL_ANIMATIONS: { id: AnimationClipName; label: string; tag?: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'namaste', label: 'Namaste', tag: 'Indian' },
  { id: 'head_wobble', label: 'Head Wobble', tag: 'Indian' },
  { id: 'sit_crosslegged', label: 'Floor Cross-Legged', tag: 'Indian' },
  { id: 'squat', label: 'Resting Squat', tag: 'Indian' },
  { id: 'sit_chair', label: 'Sit (Chair)' },
  { id: 'talk_gesture', label: 'Talk Gesture' },
  { id: 'wave', label: 'Wave' },
  { id: 'celebrate', label: 'Celebrate' },
];

const DEFAULT_SPEC: CharacterSpec = {
  name: 'Arjun_Kurta',
  seed: 101,
  style_mode: 'semi_realistic_midpoly',
  shading_mode: 'smooth',
  body: {
    gender: 0.95,
    age: 0.42,
    weight: 0.52,
    muscle: 0.58,
    height: 0.62,
    shoulders: 0.25,
    waist: 0.0,
    hips: 0.0,
    belly: 0.0,
    chest_bust: 0.0,
    arm_thickness: 0.0,
    leg_thickness: 0.0,
    stylized_head_scale: 0.0,
  },
  ethnicity: {
    region: 'north_indian',
    caucasian_mix: 0.62,
    asian_mix: 0.3,
    african_mix: 0.08,
  },
  face: {
    face_width: 0,
    face_roundness: 0,
    face_fat: 0,
    cheekbones: 0,
    chin_width: 0,
    chin_prominence: 0.2,
    forehead_height: 0,
    nose_width: 0,
    nose_length: 0,
    nose_depth: 0.25,
    nose_bridge_curve: 0.2,
    nose_tip_angle: 0,
    eye_size: 0,
    eye_epicanthus: 0,
    eye_tilt: 0,
    eye_bags: 0,
    mouth_width: 0,
    lip_fullness: 0,
    smile: 0.2,
  },
  skin: {
    melanin: 0.46,
    undertone: 0.35,
    roughness: 0.62,
    eye_color: '#2a1a10',
    bindi: 'none',
    face_aging: 0.1,
    glasses: 'none',
    glasses_color: '#1c1c20',
  },
  hair: {
    render_mode: 'stylized_solid',
    style: 'side_part',
    length: 0.35,
    volume: 0.55,
    color: '#16110e',
    graying: 0.0,
    facial_hair: 'trimmed_beard',
    facial_hair_density: 0.75,
    headwear: 'none',
    headwear_color: '#d95b26',
    headwear_accent: '#f2c14e',
  },
  clothing: {
    top: 'kurta_long',
    top_sleeve_length: 0.92,
    top_ease: 0.5,
    top_textile: {
      primary_color: '#d97724',
      accent_color: '#f2c94c',
      pattern: 'zari_border',
      pattern_scale: 1.0,
      wear: 0.08,
    },
    bottom: 'pajama',
    bottom_ease: 0.55,
    bottom_textile: {
      primary_color: '#f0eadc',
      accent_color: '#d9c6a3',
      pattern: 'solid_cotton',
      pattern_scale: 1.0,
      wear: 0.08,
    },
    drape: 'none',
    drape_textile: {
      primary_color: '#a3162b',
      accent_color: '#f2c94c',
      pattern: 'zari_border',
      pattern_scale: 1.0,
      wear: 0.06,
    },
    footwear: 'mojari',
    footwear_color: '#6b3e26',
    cull_hidden_body: true,
  },
  export: {
    rig_type: 'godot_humanoid',
    include_spring_bones: true,
    export_mode: 'baked_single',
    material_mode: 'orm_atlas',
    include_blendshapes: true,
    animations: ['idle', 'walk', 'run', 'namaste', 'head_wobble', 'sit_crosslegged'],
    animation_export_mode: 'embedded',
    generate_lods: false,
    texture_size: 1024,
    target_tris: null,
  },
};

export function App() {
  const [spec, setSpec] = useState<CharacterSpec>(DEFAULT_SPEC);
  const [presets, setPresets] = useState<Record<string, CharacterSpec>>({});
  const [activeTab, setActiveTab] = useState<TabId>('presets');
  const [glbBuffer, setGlbBuffer] = useState<ArrayBuffer | null>(null);
  const [stats, setStats] = useState<CharacterStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [randTheme, setRandTheme] = useState('mixed_indian');
  const [randRegion, setRandRegion] = useState('any');

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetchPresets()
      .then((p) => {
        setPresets(p);
        if (p.arjun_kurta) setSpec(p.arjun_kurta);
      })
      .catch((e) => setError(`Could not reach Manas Engine: ${e.message}`));
  }, []);

  // Debounced live 3D GLB rebuild whenever spec changes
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
        region: randRegion,
      });
      setSpec({ ...next, export: spec.export });
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleExportDownload = async () => {
    setExporting(true);
    setExportToast(null);
    try {
      const fname = await downloadCharacterExport(spec);
      setExportToast(`Exported ${fname} — ready to drop into Godot 4!`);
    } catch (e: any) {
      setExportToast(`Export error: ${e.message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleExportFolder = async () => {
    if (!window.manasDesktop?.pickDirectory) {
      return handleExportDownload();
    }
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

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'presets', label: 'Presets', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'body', label: 'Body', icon: <User className="h-4 w-4" /> },
    { id: 'face', label: 'Face', icon: <Smile className="h-4 w-4" /> },
    { id: 'hair', label: 'Hair', icon: <Scissors className="h-4 w-4" /> },
    { id: 'clothing', label: 'Clothes', icon: <Shirt className="h-4 w-4" /> },
    { id: 'export', label: 'Godot', icon: <Gamepad2 className="h-4 w-4" /> },
  ];

  return (
    <div className="flex h-screen w-screen flex-col bg-[#0c0e13] text-slate-100">
      {/* Top Studio Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-slate-800/90 bg-[#11141c] px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 font-bold text-slate-950 shadow-lg shadow-amber-500/20">
              म
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-wide text-white">MANAS</span>
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  GODOT 4 STUDIO
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                Procedural Indian & Indie 3D Character Generator
              </p>
            </div>
          </div>

          <div className="mx-2 h-6 w-px bg-slate-800" />

          <input
            type="text"
            value={spec.name}
            onChange={(e) => setSpec((prev) => ({ ...prev, name: e.target.value }))}
            className="w-44 rounded-lg border border-slate-700/80 bg-[#0b0e14] px-2.5 py-1 text-xs font-medium text-slate-100 outline-none focus:border-amber-500"
            placeholder="Character Name"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRandomize}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181d29] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-500/60 hover:text-amber-200"
          >
            <Shuffle className="h-3.5 w-3.5 text-amber-400" />
            Random Indian NPC
          </button>

          <button
            onClick={() => setBatchOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#181d29] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/60 hover:text-sky-200"
          >
            <Users className="h-3.5 w-3.5 text-sky-400" />
            Batch Crowd Factory
          </button>

          <button
            disabled={exporting}
            onClick={handleExportFolder}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : window.manasDesktop?.isElectron ? (
              <FolderOutput className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Export for Godot
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Far-Left Vertical Icon Rail */}
        <nav className="flex w-16 shrink-0 flex-col items-center gap-1.5 border-r border-slate-800/90 bg-[#0e1118] py-3">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex w-12 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Left Studio Inspector Panel */}
        <aside className="w-[340px] shrink-0 overflow-y-auto border-r border-slate-800/90 bg-[#0f131b] p-3.5">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-950/50 p-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {exportToast && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="break-all">{exportToast}</span>
            </div>
          )}

          {/* TAB: PRESETS & RANDOMIZER */}
          {activeTab === 'presets' && (
            <>
              <Section title="Curated Indian Presets" badge="9 archetypes">
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(presets).map(([key, p]) => (
                    <button
                      key={key}
                      onClick={() =>
                        setSpec({
                          ...p,
                          style_mode: spec.style_mode,
                          shading_mode: spec.shading_mode,
                          export: spec.export,
                        })
                      }
                      className={`rounded-xl border p-2.5 text-left transition ${
                        spec.name === p.name
                          ? 'border-amber-500 bg-amber-500/15'
                          : 'border-slate-800 bg-[#0c0f16] hover:border-slate-600'
                      }`}
                    >
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {p.name.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-0.5 text-[10px] capitalize text-slate-400">
                        {p.ethnicity.region.replace('_', ' ')} • {p.clothing.top.replace('_', ' ')}
                      </div>
                    </button>
                  ))}
                </div>
              </Section>

              <Section title="Procedural Indian Generator" badge="Seeded">
                <SelectRow
                  label="Wardrobe Theme"
                  value={randTheme}
                  onChange={setRandTheme}
                  options={[
                    { value: 'mixed_indian', label: 'Mixed Indian Everyday + Ethnic' },
                    { value: 'urban_modern', label: 'Urban Modern' },
                    { value: 'traditional_everyday', label: 'Traditional Everyday' },
                    { value: 'festive', label: 'Festive / Wedding' },
                    { value: 'rural_village', label: 'Rural / Village' },
                  ]}
                />
                <SelectRow
                  label="Region Filter"
                  value={randRegion}
                  onChange={setRandRegion}
                  options={[
                    { value: 'any', label: 'All Indian Regions' },
                    { value: 'north_indian', label: 'North Indian' },
                    { value: 'south_indian', label: 'South Indian' },
                    { value: 'west_indian', label: 'West Indian' },
                    { value: 'east_indian', label: 'East Indian' },
                    { value: 'central_indian', label: 'Central Indian' },
                    { value: 'northeast_indian', label: 'Northeast Indian' },
                  ]}
                />
                <button
                  onClick={handleRandomize}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500/20 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/50 transition hover:bg-amber-500/30"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Generate New Random Indian Character
                </button>
              </Section>
            </>
          )}

          {/* TAB: BODY & PROPORTIONS */}
          {activeTab === 'body' && (
            <>
              <Section title="Geometry Style & Shading" badge="Both Modes">
                <SelectRow
                  label="Polygon Budget Mode"
                  value={spec.style_mode}
                  onChange={(v) => setSpec((p) => ({ ...p, style_mode: v }))}
                  options={[
                    { value: 'stylized_lowpoly', label: 'Stylized Low-Poly (~3.5k tris)' },
                    { value: 'semi_realistic_midpoly', label: 'Semi-Realistic Mid-Poly (~9.5k tris)' },
                    { value: 'high_detail', label: 'High Detail (~20k+ tris)' },
                  ]}
                />
                <PillGroup
                  label="Surface Normals"
                  value={spec.shading_mode}
                  onChange={(v) => setSpec((p) => ({ ...p, shading_mode: v }))}
                  options={[
                    { value: 'smooth', label: 'Smooth Mid-Poly' },
                    { value: 'flat_faceted', label: 'Flat Faceted Low-Poly' },
                  ]}
                />
              </Section>

              <Section title="Regional Anatomy Preset">
                <SelectRow
                  label="Indian Region Baseline"
                  value={spec.ethnicity.region}
                  onChange={(v) => updateSection('ethnicity', { region: v })}
                  options={[
                    { value: 'north_indian', label: 'North Indian' },
                    { value: 'south_indian', label: 'South Indian' },
                    { value: 'west_indian', label: 'West Indian' },
                    { value: 'east_indian', label: 'East Indian' },
                    { value: 'central_indian', label: 'Central Indian' },
                    { value: 'northeast_indian', label: 'Northeast Indian' },
                    { value: 'custom', label: 'Custom Phenotype Mix' },
                  ]}
                />
                {spec.ethnicity.region === 'custom' && (
                  <>
                    <SliderRow
                      label="Indo-Aryan / Caucasian Basis"
                      value={spec.ethnicity.caucasian_mix}
                      onChange={(v) => updateSection('ethnicity', { caucasian_mix: v })}
                    />
                    <SliderRow
                      label="East / Tibeto-Burman Asian Basis"
                      value={spec.ethnicity.asian_mix}
                      onChange={(v) => updateSection('ethnicity', { asian_mix: v })}
                    />
                    <SliderRow
                      label="Dravidian / Deep Basis"
                      value={spec.ethnicity.african_mix}
                      onChange={(v) => updateSection('ethnicity', { african_mix: v })}
                    />
                  </>
                )}
              </Section>

              <Section title="Body Macro Sliders">
                <SliderRow
                  label="Gender"
                  value={spec.body.gender}
                  leftHint="Female"
                  rightHint="Male"
                  onChange={(v) => updateSection('body', { gender: v })}
                />
                <SliderRow
                  label="Age"
                  value={spec.body.age}
                  leftHint="Youth"
                  rightHint="Elder"
                  onChange={(v) => updateSection('body', { age: v })}
                />
                <SliderRow
                  label="Height"
                  value={spec.body.height}
                  leftHint="Short"
                  rightHint="Tall"
                  onChange={(v) => updateSection('body', { height: v })}
                />
                <SliderRow
                  label="Weight"
                  value={spec.body.weight}
                  leftHint="Lean"
                  rightHint="Heavy"
                  onChange={(v) => updateSection('body', { weight: v })}
                />
                <SliderRow
                  label="Muscle"
                  value={spec.body.muscle}
                  leftHint="Soft"
                  rightHint="Athletic"
                  onChange={(v) => updateSection('body', { muscle: v })}
                />
                <SliderRow
                  label="Belly / Midsection"
                  value={spec.body.belly}
                  leftHint="Flat"
                  rightHint="Pot Belly"
                  onChange={(v) => updateSection('body', { belly: v })}
                />
              </Section>

              <Section title="Proportions & Silhouette">
                <SliderRow
                  label="Shoulders"
                  value={spec.body.shoulders}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { shoulders: v })}
                />
                <SliderRow
                  label="Waist"
                  value={spec.body.waist}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { waist: v })}
                />
                <SliderRow
                  label="Hips"
                  value={spec.body.hips}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { hips: v })}
                />
                <SliderRow
                  label="Chest / Bust"
                  value={spec.body.chest_bust}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { chest_bust: v })}
                />
                <SliderRow
                  label="Arm Thickness"
                  value={spec.body.arm_thickness}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { arm_thickness: v })}
                />
                <SliderRow
                  label="Leg Thickness"
                  value={spec.body.leg_thickness}
                  min={-1}
                  max={1}
                  onChange={(v) => updateSection('body', { leg_thickness: v })}
                />
                <SliderRow
                  label="Stylized Head Scale"
                  value={spec.body.stylized_head_scale}
                  min={-0.2}
                  max={0.45}
                  onChange={(v) => updateSection('body', { stylized_head_scale: v })}
                />
              </Section>
            </>
          )}

          {/* TAB: FACE & SKIN */}
          {activeTab === 'face' && (
            <>
              <Section title="Indian Skin & Cultural Details">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-300">Melanin (Skin Tone)</span>
                    <span className="font-mono text-[11px] text-amber-400">
                      {spec.skin.melanin.toFixed(2)}
                    </span>
                  </div>
                  <div
                    className="mb-1.5 h-2.5 w-full rounded-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #ecc6aa 0%, #d4a47e 30%, #b07b56 58%, #805236 80%, #523222 100%)',
                    }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={spec.skin.melanin}
                    onChange={(e) => updateSection('skin', { melanin: parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
                <SliderRow
                  label="Undertone"
                  value={spec.skin.undertone}
                  min={-1}
                  max={1}
                  leftHint="Cool / Olive"
                  rightHint="Warm Golden"
                  onChange={(v) => updateSection('skin', { undertone: v })}
                />
                <SliderRow
                  label="Skin Roughness"
                  value={spec.skin.roughness}
                  min={0.3}
                  max={0.92}
                  onChange={(v) => updateSection('skin', { roughness: v })}
                />
                <SliderRow
                  label="Face Aging"
                  value={spec.skin.face_aging}
                  onChange={(v) => updateSection('skin', { face_aging: v })}
                />
                <SelectRow
                  label="Bindi / Tilak / Vibhuti"
                  value={spec.skin.bindi}
                  onChange={(v) => updateSection('skin', { bindi: v })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'round_red', label: 'Round Red Bindi' },
                    { value: 'round_maroon', label: 'Round Maroon Bindi' },
                    { value: 'round_black', label: 'Round Black Bindi' },
                    { value: 'long_red', label: 'Long Red Bindi' },
                    { value: 'tilak_saffron', label: 'Saffron Tilak' },
                    { value: 'vibhuti', label: 'Vibhuti (3 Ash Stripes)' },
                  ]}
                />
                <SelectRow
                  label="Eyewear / Glasses"
                  value={spec.skin.glasses}
                  onChange={(v) => updateSection('skin', { glasses: v })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'round', label: 'Round Frames' },
                    { value: 'rectangular', label: 'Rectangular Frames' },
                    { value: 'aviator', label: 'Aviator Frames' },
                  ]}
                />
                {spec.skin.glasses !== 'none' && (
                  <ColorRow
                    label="Frame Color"
                    value={spec.skin.glasses_color}
                    swatches={['#1c1c20', '#6b4f35', '#c9a23f', '#2b3a4a']}
                    onChange={(v) => updateSection('skin', { glasses_color: v })}
                  />
                )}
              </Section>

              <Section title="Facial Sculpting">
                <SliderRow label="Face Width" value={spec.face.face_width} min={-1} max={1} onChange={(v) => updateSection('face', { face_width: v })} />
                <SliderRow label="Round vs Square" value={spec.face.face_roundness} min={-1} max={1} onChange={(v) => updateSection('face', { face_roundness: v })} />
                <SliderRow label="Cheekbones" value={spec.face.cheekbones} min={-1} max={1} onChange={(v) => updateSection('face', { cheekbones: v })} />
                <SliderRow label="Nose Width" value={spec.face.nose_width} min={-1} max={1} onChange={(v) => updateSection('face', { nose_width: v })} />
                <SliderRow label="Nose Depth" value={spec.face.nose_depth} min={-1} max={1} onChange={(v) => updateSection('face', { nose_depth: v })} />
                <SliderRow label="Nose Bridge Curve" value={spec.face.nose_bridge_curve} min={-1} max={1} onChange={(v) => updateSection('face', { nose_bridge_curve: v })} />
                <SliderRow label="Eye Size" value={spec.face.eye_size} min={-1} max={1} onChange={(v) => updateSection('face', { eye_size: v })} />
                <SliderRow label="Epicanthic Fold" value={spec.face.eye_epicanthus} min={0} max={1} onChange={(v) => updateSection('face', { eye_epicanthus: v })} />
                <SliderRow label="Lip Fullness" value={spec.face.lip_fullness} min={-1} max={1} onChange={(v) => updateSection('face', { lip_fullness: v })} />
                <SliderRow label="Chin Width" value={spec.face.chin_width} min={-1} max={1} onChange={(v) => updateSection('face', { chin_width: v })} />
                <SliderRow label="Smile Expression" value={spec.face.smile} min={-1} max={1} onChange={(v) => updateSection('face', { smile: v })} />
              </Section>
            </>
          )}

          {/* TAB: HAIR, BEARD & HEADWEAR */}
          {activeTab === 'hair' && (
            <>
              <Section title="Game-Ready Hair System" badge="Zero Alpha Bugs">
                <PillGroup
                  label="Hair Mesh Mode"
                  value={spec.hair.render_mode}
                  onChange={(v) => updateSection('hair', { render_mode: v })}
                  options={[
                    { value: 'stylized_solid', label: 'Stylized Solid Volume' },
                    { value: 'layered_strands', label: 'Layered Tapered Strands' },
                  ]}
                />
                <SelectRow
                  label="Hair Style"
                  value={spec.hair.style}
                  onChange={(v) => updateSection('hair', { style: v })}
                  options={[
                    { value: 'side_part', label: 'Classic Side Part' },
                    { value: 'short_crop', label: 'Short Crop' },
                    { value: 'oiled_slick', label: 'Oiled Slick Back' },
                    { value: 'curly_wavy', label: 'Curly / Wavy Thick' },
                    { value: 'receding_uncle', label: 'Receding Hairline (Uncle)' },
                    { value: 'medium_bob', label: 'Medium Layered Bob' },
                    { value: 'long_straight', label: 'Long Straight Hair' },
                    { value: 'braid_plait', label: 'Indian Braid / Plait (+Spring Bones)' },
                    { value: 'juda_bun', label: 'Juda Bun' },
                    { value: 'juda_gajra', label: 'Juda Bun + Jasmine Gajra' },
                    { value: 'bald', label: 'Bald' },
                  ]}
                />
                <SliderRow label="Hair Length" value={spec.hair.length} onChange={(v) => updateSection('hair', { length: v })} />
                <SliderRow label="Hair Volume" value={spec.hair.volume} onChange={(v) => updateSection('hair', { volume: v })} />
                <ColorRow
                  label="Hair Color"
                  value={spec.hair.color}
                  swatches={['#120f0e', '#1e1612', '#3a271d', '#5c3c28', '#8a8685']}
                  onChange={(v) => updateSection('hair', { color: v })}
                />
                <SliderRow
                  label="Salt & Pepper Graying"
                  value={spec.hair.graying}
                  onChange={(v) => updateSection('hair', { graying: v })}
                />
              </Section>

              <Section title="Jaw-Conformed Facial Hair">
                <SelectRow
                  label="Mustache / Beard Style"
                  value={spec.hair.facial_hair}
                  onChange={(v) => updateSection('hair', { facial_hair: v })}
                  options={[
                    { value: 'none', label: 'Clean Shaven' },
                    { value: 'stubble', label: '5-o-Clock Stubble' },
                    { value: 'chevron_mustache', label: 'Classic Chevron Mustache' },
                    { value: 'handlebar_mustache', label: 'Handlebar / Rajasthani Mustache' },
                    { value: 'trimmed_beard', label: 'Trimmed Beard' },
                    { value: 'full_beard', label: 'Full Beard' },
                    { value: 'sikh_beard', label: 'Full Sikh Beard' },
                  ]}
                />
                {spec.hair.facial_hair !== 'none' && (
                  <SliderRow
                    label="Density / Thickness"
                    value={spec.hair.facial_hair_density}
                    onChange={(v) => updateSection('hair', { facial_hair_density: v })}
                  />
                )}
              </Section>

              <Section title="Indian Headwear & Turbans">
                <SelectRow
                  label="Headwear"
                  value={spec.hair.headwear}
                  onChange={(v) => updateSection('hair', { headwear: v })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'sikh_pagdi', label: 'Sikh Pagdi / Dastar' },
                    { value: 'rajasthani_pagdi', label: 'Rajasthani Safa / Pagdi' },
                    { value: 'gandhi_topi', label: 'Gandhi / Nehru Topi' },
                    { value: 'baseball_cap', label: 'Baseball Cap' },
                  ]}
                />
                {spec.hair.headwear !== 'none' && (
                  <>
                    <ColorRow
                      label="Headwear Fabric Color"
                      value={spec.hair.headwear_color}
                      swatches={INDIAN_SWATCHES}
                      onChange={(v) => updateSection('hair', { headwear_color: v })}
                    />
                    <ColorRow
                      label="Accent / Trim Color"
                      value={spec.hair.headwear_accent}
                      swatches={ACCENT_SWATCHES}
                      onChange={(v) => updateSection('hair', { headwear_accent: v })}
                    />
                  </>
                )}
              </Section>
            </>
          )}

          {/* TAB: CLOTHING & INDIAN TEXTILES */}
          {activeTab === 'clothing' && (
            <>
              <Section title="Upper Garment (Top)">
                <SelectRow
                  label="Top Silhouette"
                  value={spec.clothing.top}
                  onChange={(v) => updateSection('clothing', { top: v })}
                  options={[
                    { value: 'kurta_long', label: 'Long Kurta (Knee-Length)' },
                    { value: 'kurta_short', label: 'Short Kurta' },
                    { value: 'sherwani', label: 'Royal Sherwani' },
                    { value: 'nehru_jacket', label: 'Nehru Jacket (Sleeveless)' },
                    { value: 'saree_blouse', label: 'Saree Blouse' },
                    { value: 'choli_blouse', label: 'Choli Blouse' },
                    { value: 'collared_shirt', label: 'Collared Shirt' },
                    { value: 'tshirt', label: 'T-Shirt' },
                    { value: 'none', label: 'None' },
                  ]}
                />
                {spec.clothing.top !== 'none' && (
                  <>
                    <SliderRow
                      label="Sleeve Length"
                      value={spec.clothing.top_sleeve_length}
                      leftHint="Sleeveless"
                      rightHint="Full"
                      onChange={(v) => updateSection('clothing', { top_sleeve_length: v })}
                    />
                    <SliderRow
                      label="Fit / Looseness"
                      value={spec.clothing.top_ease}
                      leftHint="Fitted"
                      rightHint="Flowy"
                      onChange={(v) => updateSection('clothing', { top_ease: v })}
                    />
                    <SelectRow
                      label="Indian Textile Pattern"
                      value={spec.clothing.top_textile.pattern}
                      onChange={(v) => updateTextile('top_textile', { pattern: v })}
                      options={TEXTILE_PATTERNS}
                    />
                    <ColorRow
                      label="Primary Color"
                      value={spec.clothing.top_textile.primary_color}
                      swatches={INDIAN_SWATCHES}
                      onChange={(v) => updateTextile('top_textile', { primary_color: v })}
                    />
                    <ColorRow
                      label="Border / Pattern Accent"
                      value={spec.clothing.top_textile.accent_color}
                      swatches={ACCENT_SWATCHES}
                      onChange={(v) => updateTextile('top_textile', { accent_color: v })}
                    />
                  </>
                )}
              </Section>

              <Section title="Lower Garment (Bottom)">
                <SelectRow
                  label="Bottom Silhouette"
                  value={spec.clothing.bottom}
                  onChange={(v) => updateSection('clothing', { bottom: v })}
                  options={[
                    { value: 'pajama', label: 'Kurta Pajama' },
                    { value: 'salwar', label: 'Pleated Salwar' },
                    { value: 'churidar', label: 'Churidar (Ankle Gathered)' },
                    { value: 'saree_skirt', label: 'Saree Lower Pleated Wrap' },
                    { value: 'dhoti', label: 'Traditional Dhoti' },
                    { value: 'lungi', label: 'Lungi / Veshti' },
                    { value: 'trousers', label: 'Formal Trousers' },
                    { value: 'jeans', label: 'Jeans' },
                    { value: 'shorts', label: 'Shorts' },
                    { value: 'none', label: 'None' },
                  ]}
                />
                {spec.clothing.bottom !== 'none' && (
                  <>
                    <SliderRow
                      label="Looseness / Pleat Volume"
                      value={spec.clothing.bottom_ease}
                      onChange={(v) => updateSection('clothing', { bottom_ease: v })}
                    />
                    <SelectRow
                      label="Textile Pattern"
                      value={spec.clothing.bottom_textile.pattern}
                      onChange={(v) => updateTextile('bottom_textile', { pattern: v })}
                      options={TEXTILE_PATTERNS}
                    />
                    <ColorRow
                      label="Primary Color"
                      value={spec.clothing.bottom_textile.primary_color}
                      swatches={INDIAN_SWATCHES}
                      onChange={(v) => updateTextile('bottom_textile', { primary_color: v })}
                    />
                    <ColorRow
                      label="Border / Check Accent"
                      value={spec.clothing.bottom_textile.accent_color}
                      swatches={ACCENT_SWATCHES}
                      onChange={(v) => updateTextile('bottom_textile', { accent_color: v })}
                    />
                  </>
                )}
              </Section>

              <Section title="Draped Layer (Saree / Dupatta / Gamcha)" badge="Spring Bones">
                <SelectRow
                  label="Drape Style"
                  value={spec.clothing.drape}
                  onChange={(v) => updateSection('clothing', { drape: v })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'saree_pallu', label: 'Saree Pallu (Diagonal + Back Trail)' },
                    { value: 'dupatta_shoulder', label: 'Dupatta (Over Left Shoulder)' },
                    { value: 'dupatta_neck', label: 'Dupatta (U-Drape Across Chest)' },
                    { value: 'gamcha_shoulder', label: 'Gamcha (Over Shoulder)' },
                    { value: 'shawl', label: 'Winter / Festive Shawl' },
                  ]}
                />
                {spec.clothing.drape !== 'none' && (
                  <>
                    <SelectRow
                      label="Drape Textile Pattern"
                      value={spec.clothing.drape_textile.pattern}
                      onChange={(v) => updateTextile('drape_textile', { pattern: v })}
                      options={TEXTILE_PATTERNS}
                    />
                    <ColorRow
                      label="Drape Color"
                      value={spec.clothing.drape_textile.primary_color}
                      swatches={INDIAN_SWATCHES}
                      onChange={(v) => updateTextile('drape_textile', { primary_color: v })}
                    />
                    <ColorRow
                      label="Zari / Border Color"
                      value={spec.clothing.drape_textile.accent_color}
                      swatches={ACCENT_SWATCHES}
                      onChange={(v) => updateTextile('drape_textile', { accent_color: v })}
                    />
                  </>
                )}
              </Section>

              <Section title="Footwear & Mesh Culling">
                <SelectRow
                  label="Footwear"
                  value={spec.clothing.footwear}
                  onChange={(v) => updateSection('clothing', { footwear: v })}
                  options={[
                    { value: 'chappal', label: 'Kolhapuri / Leather Chappals' },
                    { value: 'mojari', label: 'Traditional Mojari / Jutti' },
                    { value: 'sneakers', label: 'Sneakers' },
                    { value: 'formal_shoes', label: 'Formal Shoes' },
                    { value: 'barefoot', label: 'Barefoot' },
                  ]}
                />
                {spec.clothing.footwear !== 'barefoot' && (
                  <ColorRow
                    label="Footwear Color"
                    value={spec.clothing.footwear_color}
                    swatches={['#4a2e1b', '#6b3e26', '#211d1c', '#dedad2', '#8a3324']}
                    onChange={(v) => updateSection('clothing', { footwear_color: v })}
                  />
                )}
                <ToggleRow
                  label="Auto-Cull Hidden Body Faces"
                  hint="Deletes covered skin triangles to prevent clipping & cut poly count"
                  checked={spec.clothing.cull_hidden_body}
                  onChange={(v) => updateSection('clothing', { cull_hidden_body: v })}
                />
              </Section>
            </>
          )}

          {/* TAB: GODOT 4 EXPORT & ANIMATION PIPELINE */}
          {activeTab === 'export' && (
            <>
              <Section title="Godot 4 Rig & Retargeting" badge="Zero-Config">
                <SelectRow
                  label="Skeleton Naming Convention"
                  value={spec.export.rig_type}
                  onChange={(v) => updateSection('export', { rig_type: v })}
                  options={[
                    { value: 'godot_humanoid', label: 'Godot 4 SkeletonProfileHumanoid (Recommended)' },
                    { value: 'mixamo', label: 'Mixamo (mixamorig:*)' },
                    { value: 'game_engine', label: 'MakeHuman Game Engine (Unreal / Standard)' },
                  ]}
                />
                <ToggleRow
                  label="Auto Spring-Bone Chains"
                  hint="Adds Drape_Spring & Braid_Spring bones for Godot SpringBoneSimulator3D"
                  checked={spec.export.include_spring_bones}
                  onChange={(v) => updateSection('export', { include_spring_bones: v })}
                />
                <ToggleRow
                  label="Export Runtime BlendShapes"
                  hint="Includes Smile, Frown, Heavier, Muscular, Older morph targets in GLB"
                  checked={spec.export.include_blendshapes}
                  onChange={(v) => updateSection('export', { include_blendshapes: v })}
                />
              </Section>

              <Section title="Mesh, Atlas & LOD Packaging">
                <SelectRow
                  label="Mesh Packaging Mode"
                  value={spec.export.export_mode}
                  onChange={(v) => updateSection('export', { export_mode: v })}
                  options={[
                    { value: 'baked_single', label: 'Baked Single Mesh (Minimal Draw Calls)' },
                    { value: 'modular_parts', label: 'Modular Parts (Swap Clothes in Godot)' },
                    { value: 'both', label: 'Export BOTH (Baked + Modular Kit)' },
                  ]}
                />
                <PillGroup
                  label="Material Packing"
                  value={spec.export.material_mode}
                  onChange={(v) => updateSection('export', { material_mode: v })}
                  options={[
                    { value: 'orm_atlas', label: 'Single ORM Atlas (1 Draw Call)' },
                    { value: 'multi_material', label: 'Multi-Material' },
                  ]}
                />
                <SelectRow
                  label="Texture Resolution"
                  value={String(spec.export.texture_size)}
                  onChange={(v) => updateSection('export', { texture_size: Number(v) as 512 | 1024 | 2048 })}
                  options={[
                    { value: '512', label: '512 × 512 (Mobile / Crowd)' },
                    { value: '1024', label: '1024 × 1024 (Indie Standard)' },
                    { value: '2048', label: '2048 × 2048 (Hero Character)' },
                  ]}
                />
                <ToggleRow
                  label="Generate LOD0 + LOD1 + LOD2"
                  hint="Exports 100%, 55%, and 28% triangle LOD meshes"
                  checked={spec.export.generate_lods}
                  onChange={(v) => updateSection('export', { generate_lods: v })}
                />
              </Section>

              <Section title="Included Animations" badge={`${spec.export.animations.length} clips`}>
                <SelectRow
                  label="Animation Export Mode"
                  value={spec.export.animation_export_mode}
                  onChange={(v) => updateSection('export', { animation_export_mode: v })}
                  options={[
                    { value: 'embedded', label: 'Embedded Inside Character .glb' },
                    { value: 'separate_library', label: 'Separate Shared AnimationLibrary.glb' },
                    { value: 'both', label: 'BOTH (Embedded + Separate Library)' },
                  ]}
                />
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {ALL_ANIMATIONS.map((a) => {
                    const active = spec.export.animations.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => toggleAnim(a.id)}
                        className={`flex items-center justify-between rounded-lg border px-2 py-1.5 text-[11px] transition ${
                          active
                            ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                            : 'border-slate-800 bg-[#0c0f16] text-slate-400 hover:border-slate-600'
                        }`}
                      >
                        <span className="truncate">{a.label}</span>
                        {a.tag && (
                          <span className="ml-1 rounded bg-orange-500/20 px-1 text-[9px] text-orange-300">
                            IN
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </Section>

              <div className="space-y-2 pb-4">
                {window.manasDesktop?.isElectron && (
                  <button
                    disabled={exporting}
                    onClick={handleExportFolder}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <FolderOutput className="h-4 w-4" />
                    Export Directly to Godot Project Folder
                  </button>
                )}
                <button
                  disabled={exporting}
                  onClick={handleExportDownload}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  Export & Download Godot Package
                </button>
              </div>
            </>
          )}
        </aside>

        {/* Center 3D Studio Viewport */}
        <Viewport3D
          glbBuffer={glbBuffer}
          stats={stats}
          loading={loading}
          styleMode={spec.style_mode}
          shadingMode={spec.shading_mode}
          onStyleModeChange={(m) => setSpec((p) => ({ ...p, style_mode: m }))}
          onShadingModeChange={(s) => setSpec((p) => ({ ...p, shading_mode: s }))}
        />
      </div>

      {/* Batch Indian NPC Factory Modal */}
      <BatchFactoryModal open={batchOpen} baseSpec={spec} onClose={() => setBatchOpen(false)} />
    </div>
  );
}

export default App;
