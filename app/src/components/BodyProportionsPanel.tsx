import React, { useState } from 'react';
import { Copy, Crosshair, Hand, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import type { BodyDecal, CharacterSpec } from '../types';
import { ColorRow, Section, SliderRow, ToggleRow } from './Controls';

type BodyRegion = 'overview' | 'head_neck' | 'shoulders_chest' | 'arms_hands' | 'torso_belly' | 'hips_glutes' | 'legs_feet';

interface BodyProportionsPanelProps {
  spec: CharacterSpec;
  onPatchBody: (patch: Partial<CharacterSpec['body']>) => void;
  onPatchFace: (patch: Partial<CharacterSpec['face']>) => void;
  onPatchSkin: (patch: Partial<CharacterSpec['skin']>) => void;
  onToggleModesty: (enabled: boolean) => void;
  bodySculptActive: boolean;
  onToggleBodySculpt: (active: boolean) => void;
  activeDecalId: string | null;
  onSelectDecalId: (id: string | null) => void;
  decalPlaceMode: boolean;
  onToggleDecalPlaceMode: (active: boolean) => void;
}

const DECAL_PRESETS: { id: BodyDecal['preset']; label: string; defaultU: number; defaultV: number; defaultScale: number; color: string }[] = [
  { id: 'chest_hair', label: 'Chest Hair', defaultU: 0.38, defaultV: 0.34, defaultScale: 0.16, color: '#1a1310' },
  { id: 'arm_hair', label: 'Arm Hair', defaultU: 0.24, defaultV: 0.56, defaultScale: 0.14, color: '#1a1310' },
  { id: 'scar_slash', label: 'Body Scar', defaultU: 0.40, defaultV: 0.32, defaultScale: 0.09, color: '#9c4c44' },
  { id: 'tattoo_mandala', label: 'Mandala Tattoo', defaultU: 0.38, defaultV: 0.35, defaultScale: 0.13, color: '#161b22' },
  { id: 'tattoo_mehndi', label: 'Mehndi Art', defaultU: 0.22, defaultV: 0.48, defaultScale: 0.12, color: '#5c1f14' },
  { id: 'tattoo_om', label: 'Sunburst / Om', defaultU: 0.38, defaultV: 0.30, defaultScale: 0.11, color: '#161b22' },
  { id: 'tattoo_tribal', label: 'Tribal Band', defaultU: 0.28, defaultV: 0.42, defaultScale: 0.13, color: '#14171c' },
];

const REGION_TABS: { id: BodyRegion; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'head_neck', label: 'Head & Neck' },
  { id: 'shoulders_chest', label: 'Chest' },
  { id: 'arms_hands', label: 'Arms' },
  { id: 'torso_belly', label: 'Torso' },
  { id: 'hips_glutes', label: 'Hips' },
  { id: 'legs_feet', label: 'Legs' },
];

const BODY_ARCHETYPES: {
  id: string;
  label: string;
  patch: Partial<CharacterSpec['body']>;
}[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    patch: {
      weight: 0.48, muscle: 0.50, height: 0.55, shoulders: 0.05, waist: 0.0, hips: 0.0, belly: 0.0,
      chest_bust: 0.0, arm_thickness: 0.0, leg_thickness: 0.0, stylized_proportions: 0.0, posture_slouch: 0.0,
      neck_length: 0.0, neck_thickness: 0.0, shoulder_slope: 0.0, chest_depth: 0.0, upper_back_width: 0.0,
      arm_length: 0.0, forearm_thickness: 0.0, hand_size: 0.0, torso_length: 0.0, waist_depth: 0.0,
      belly_sag: 0.0, glutes: 0.0, pelvis_width: 0.0, leg_length: 0.0, thigh_thickness: 0.0, calf_thickness: 0.0, foot_size: 0.0,
    },
  },
  {
    id: 'slim_lanky',
    label: 'Slim / Lanky',
    patch: {
      weight: 0.24, muscle: 0.34, height: 0.72, shoulders: -0.15, waist: -0.30, hips: -0.18, belly: 0.0,
      arm_thickness: -0.35, forearm_thickness: -0.25, leg_thickness: -0.35, thigh_thickness: -0.28, calf_thickness: -0.22,
      leg_length: 0.32, arm_length: 0.24, neck_length: 0.18, chest_depth: -0.22, belly_sag: 0.0, stylized_proportions: 0.1,
    },
  },
  {
    id: 'athletic_hero',
    label: 'Athletic Hero',
    patch: {
      weight: 0.48, muscle: 0.80, height: 0.68, shoulders: 0.42, upper_back_width: 0.40, chest_bust: 0.35,
      chest_depth: 0.25, waist: -0.28, waist_depth: -0.22, belly: 0.0, belly_sag: 0.0, arm_thickness: 0.45,
      forearm_thickness: 0.32, leg_thickness: 0.38, calf_thickness: 0.30, glutes: 0.25, posture_slouch: -0.28,
      stylized_proportions: 0.25,
    },
  },
  {
    id: 'broad_muscular',
    label: 'Broad / Heavy Muscle',
    patch: {
      weight: 0.68, muscle: 0.92, height: 0.76, shoulders: 0.62, upper_back_width: 0.55, chest_bust: 0.55,
      chest_depth: 0.45, neck_thickness: 0.42, arm_thickness: 0.72, forearm_thickness: 0.55, hand_size: 0.25,
      waist: 0.12, thigh_thickness: 0.55, calf_thickness: 0.45, glutes: 0.35, posture_slouch: -0.2,
    },
  },
  {
    id: 'uncle_build',
    label: 'Broad Uncle',
    patch: {
      age: 0.68, weight: 0.74, muscle: 0.36, height: 0.50, shoulders: 0.18, waist: 0.52, waist_depth: 0.45,
      belly: 0.70, belly_sag: 0.55, chest_depth: 0.28, neck_thickness: 0.30, neck_length: -0.18,
      posture_slouch: 0.28, thigh_thickness: 0.22, glutes: 0.15, stylized_proportions: 0.0,
    },
  },
  {
    id: 'stocky_compact',
    label: 'Stocky / Short',
    patch: {
      weight: 0.64, muscle: 0.58, height: 0.24, leg_length: -0.35, torso_length: -0.15, shoulders: 0.32,
      chest_depth: 0.32, waist: 0.24, arm_thickness: 0.35, calf_thickness: 0.35, neck_length: -0.25, neck_thickness: 0.25,
    },
  },
  {
    id: 'petite',
    label: 'Petite',
    patch: {
      weight: 0.34, muscle: 0.32, height: 0.26, shoulders: -0.28, waist: -0.28, hips: 0.14, pelvis_width: 0.12,
      arm_thickness: -0.28, forearm_thickness: -0.22, thigh_thickness: -0.12, hand_size: -0.22, foot_size: -0.22,
      leg_length: -0.12, neck_length: 0.12, neck_thickness: -0.2,
    },
  },
  {
    id: 'stylized_indie',
    label: 'Stylized Indie',
    patch: {
      weight: 0.45, muscle: 0.56, height: 0.58, stylized_proportions: 0.85, stylized_head_scale: 0.10,
      shoulders: 0.25, waist: -0.25, hand_size: 0.22, foot_size: 0.18, leg_length: 0.22, posture_slouch: -0.12,
    },
  },
];

export const BodyProportionsPanel: React.FC<BodyProportionsPanelProps> = ({
  spec,
  onPatchBody,
  onPatchFace,
  onPatchSkin,
  onToggleModesty,
  bodySculptActive,
  onToggleBodySculpt,
  activeDecalId,
  onSelectDecalId,
  decalPlaceMode,
  onToggleDecalPlaceMode,
}) => {
  const [region, setRegion] = useState<BodyRegion>('overview');
  const b = spec.body;
  const f = spec.face;
  const decals = spec.skin.body_decals || [];
  const activeDecal = decals.find((d) => d.id === activeDecalId) || decals[0] || null;

  const updateDecals = (next: BodyDecal[]) => onPatchSkin({ body_decals: next });

  const patchActiveDecal = (patch: Partial<BodyDecal>) => {
    if (!activeDecal) return;
    updateDecals(decals.map((d) => (d.id === activeDecal.id ? { ...d, ...patch } : d)));
  };

  const addPresetDecal = (p: (typeof DECAL_PRESETS)[number]) => {
    const id = `bdecal_${Date.now()}`;
    const item: BodyDecal = {
      id,
      name: p.label,
      preset: p.id,
      image_b64: null,
      u: p.defaultU,
      v: p.defaultV,
      scale: p.defaultScale,
      rotation_deg: 0,
      opacity: p.id.includes('hair') ? 0.72 : 0.88,
      tint_color: p.color,
    };
    updateDecals([...decals, item]);
    onSelectDecalId(id);
    onToggleBodySculpt(false);
    onToggleDecalPlaceMode(true);
  };

  const handleUploadDecalPng = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const id = `bdecal_${Date.now()}`;
      const item: BodyDecal = {
        id,
        name: file.name.replace(/\.[^.]+$/, '') || 'Custom PNG',
        preset: 'custom',
        image_b64: String(reader.result || ''),
        u: 0.45,
        v: 0.62,
        scale: 0.14,
        rotation_deg: 0,
        opacity: 0.92,
        tint_color: '#1a1412',
      };
      updateDecals([...decals, item]);
      onSelectDecalId(id);
      onToggleBodySculpt(false);
      onToggleDecalPlaceMode(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const activeFill = (r: BodyRegion) =>
    region === r ? '#ffffff' : 'rgba(255,255,255,0.14)';
  const activeStroke = (r: BodyRegion) =>
    region === r ? '#ffffff' : 'rgba(255,255,255,0.34)';

  const resetAllProportions = () => {
    onPatchBody(BODY_ARCHETYPES[0].patch);
    onPatchFace({ jaw_width: 0, ear_size: 0, brow_prominence: 0 });
  };

  return (
    <div className="space-y-3">
      {/* 0. Sims 4-Style Direct 3D Body Sculpting Toggle */}
      <div className="rounded-2xl border border-white/[0.10] bg-[#111114] p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
              <Hand className="h-3.5 w-3.5 text-white" />
              <span>Direct 3D Body Sculpt</span>
            </div>
            <p className="mt-0.5 text-[10px] text-zinc-400">
              Click &amp; drag directly on shoulders, chest, belly, hips, arms, or legs to reshape (Middle / Right / Shift+Drag orbits).
            </p>
          </div>
          <button
            type="button"
            data-testid="direct-body-sculpt-toggle"
            onClick={() => {
              const next = !bodySculptActive;
              onToggleBodySculpt(next);
              if (next) onToggleDecalPlaceMode(false);
            }}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-[10.5px] font-semibold transition ${
              bodySculptActive
                ? 'border-white bg-white text-black shadow-sm'
                : 'border-white/[0.15] bg-[#09090b] text-white hover:bg-white/[0.08]'
            }`}
          >
            {bodySculptActive ? 'Sculpt ON' : 'Sculpt OFF'}
          </button>
        </div>
      </div>

      {/* 1. Interactive Blender-Inspired Anatomical Region Map */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-3">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold text-white">Body Proportions &amp; Blendshapes</div>
            <div className="text-[10px] text-zinc-400">Click any body zone to sculpt its exact proportions</div>
          </div>
          <button
            type="button"
            onClick={resetAllProportions}
            title="Reset all proportions to balanced"
            className="flex items-center gap-1 rounded-xl border border-white/[0.10] bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>

        <div className="flex items-center gap-3">
          {/* Interactive Clickable Human Silhouette Map */}
          <svg
            viewBox="0 0 110 176"
            className="h-40 w-24 shrink-0 rounded-xl border border-white/[0.07] bg-[#09090b] p-1"
            aria-label="Anatomical body region picker"
          >
            {/* Head & Neck */}
            <g onClick={() => setRegion('head_neck')} className="cursor-pointer transition">
              <ellipse cx="55" cy="20" rx="12" ry="14" fill={activeFill('head_neck')} stroke={activeStroke('head_neck')} strokeWidth="1.2" />
              <rect x="49" y="33" width="12" height="9" rx="3" fill={activeFill('head_neck')} stroke={activeStroke('head_neck')} strokeWidth="1.1" />
            </g>
            {/* Shoulders & Chest */}
            <g onClick={() => setRegion('shoulders_chest')} className="cursor-pointer transition">
              <path
                d="M31 44 Q55 39 79 44 L74 69 L36 69 Z"
                fill={activeFill('shoulders_chest')}
                stroke={activeStroke('shoulders_chest')}
                strokeWidth="1.2"
              />
            </g>
            {/* Arms & Hands (L + R) */}
            <g onClick={() => setRegion('arms_hands')} className="cursor-pointer transition">
              <path d="M29 45 L17 95 L25 97 L35 63 Z" fill={activeFill('arms_hands')} stroke={activeStroke('arms_hands')} strokeWidth="1.1" />
              <ellipse cx="19" cy="103" rx="4.5" ry="6" fill={activeFill('arms_hands')} stroke={activeStroke('arms_hands')} strokeWidth="1.1" />
              <path d="M81 45 L93 95 L85 97 L75 63 Z" fill={activeFill('arms_hands')} stroke={activeStroke('arms_hands')} strokeWidth="1.1" />
              <ellipse cx="91" cy="103" rx="4.5" ry="6" fill={activeFill('arms_hands')} stroke={activeStroke('arms_hands')} strokeWidth="1.1" />
            </g>
            {/* Torso & Belly */}
            <g onClick={() => setRegion('torso_belly')} className="cursor-pointer transition">
              <rect x="37" y="70" width="36" height="23" rx="5" fill={activeFill('torso_belly')} stroke={activeStroke('torso_belly')} strokeWidth="1.2" />
            </g>
            {/* Hips & Glutes */}
            <g onClick={() => setRegion('hips_glutes')} className="cursor-pointer transition">
              <path d="M35 94 L75 94 L78 112 L32 112 Z" fill={activeFill('hips_glutes')} stroke={activeStroke('hips_glutes')} strokeWidth="1.2" />
            </g>
            {/* Legs & Feet */}
            <g onClick={() => setRegion('legs_feet')} className="cursor-pointer transition">
              <path d="M33 113 L52 113 L48 163 L36 163 Z" fill={activeFill('legs_feet')} stroke={activeStroke('legs_feet')} strokeWidth="1.1" />
              <path d="M58 113 L77 113 L74 163 L62 163 Z" fill={activeFill('legs_feet')} stroke={activeStroke('legs_feet')} strokeWidth="1.1" />
              <rect x="32" y="164" width="16" height="7" rx="3" fill={activeFill('legs_feet')} stroke={activeStroke('legs_feet')} strokeWidth="1.1" />
              <rect x="62" y="164" width="16" height="7" rx="3" fill={activeFill('legs_feet')} stroke={activeStroke('legs_feet')} strokeWidth="1.1" />
            </g>
          </svg>

          {/* Clean Region Selector Pills */}
          <div className="flex flex-1 flex-wrap gap-1.5">
            {REGION_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRegion(t.id)}
                className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] font-medium transition ${
                  region === t.id
                    ? 'border-white bg-white text-black shadow-sm'
                    : 'border-white/[0.08] bg-[#09090b] text-zinc-300 hover:border-white/[0.2] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. Region-Specific Focused Controls (Never a wall of 40 sliders!) */}
      {region === 'overview' && (
        <>
          <Section title="Core Build & Style" defaultOpen>
            <SliderRow label="Gender (Fem ↔ Masc)" value={b.gender} min={0} max={1} onChange={(v) => onPatchBody({ gender: v })} />
            <SliderRow label="Age (Youth ↔ Elder)" value={b.age} min={0} max={1} onChange={(v) => onPatchBody({ age: v })} />
            <SliderRow label="Height" value={b.height} min={0} max={1} onChange={(v) => onPatchBody({ height: v })} />
            <SliderRow label="Body Weight" value={b.weight} min={0} max={1} onChange={(v) => onPatchBody({ weight: v })} />
            <SliderRow label="Muscle Definition" value={b.muscle} min={0} max={1} onChange={(v) => onPatchBody({ muscle: v })} />
            <SliderRow
              label="Stylized Proportions"
              value={b.stylized_proportions ?? 0}
              min={-0.5}
              max={1.0}
              onChange={(v) => onPatchBody({ stylized_proportions: v })}
            />
            <SliderRow
              label="Posture (Upright ↔ Slouch)"
              value={b.posture_slouch ?? 0}
              min={-1}
              max={1}
              onChange={(v) => onPatchBody({ posture_slouch: v })}
            />
            <div className="pt-1">
              <ToggleRow
                label="Modesty Undergarment"
                hint="Auto-covers crotch cleanly when no bottom is equipped"
                checked={spec.clothing.modesty_underwear !== false}
                onChange={onToggleModesty}
              />
            </div>
          </Section>

          <Section title="1-Click Silhouette Archetypes" defaultOpen>
            <div className="grid grid-cols-2 gap-1.5">
              {BODY_ARCHETYPES.map((arch) => (
                <button
                  key={arch.id}
                  type="button"
                  onClick={() => onPatchBody(arch.patch)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-2.5 py-2 text-left text-[10.5px] font-medium text-zinc-200 transition hover:border-white/30 hover:bg-white/[0.06] hover:text-white"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-zinc-400" />
                  <span className="truncate">{arch.label}</span>
                </button>
              ))}
            </div>
          </Section>
        </>
      )}

      {region === 'head_neck' && (
        <Section title="Head, Neck & Cranial Proportions" defaultOpen>
          <SliderRow
            label="Head Scale (Stylized)"
            value={b.stylized_head_scale}
            min={-0.25}
            max={0.45}
            onChange={(v) => onPatchBody({ stylized_head_scale: v })}
          />
          <SliderRow label="Neck Length" value={b.neck_length ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ neck_length: v })} />
          <SliderRow label="Neck Thickness" value={b.neck_thickness ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ neck_thickness: v })} />
          <SliderRow label="Jawline Width" value={f.jaw_width ?? 0} min={-1} max={1} onChange={(v) => onPatchFace({ jaw_width: v })} />
          <SliderRow label="Brow Ridge Prominence" value={f.brow_prominence ?? 0} min={-1} max={1} onChange={(v) => onPatchFace({ brow_prominence: v })} />
          <SliderRow label="Ear Size" value={f.ear_size ?? 0} min={-1} max={1} onChange={(v) => onPatchFace({ ear_size: v })} />
        </Section>
      )}

      {region === 'shoulders_chest' && (
        <Section title="Shoulders, Chest & Upper Back" defaultOpen>
          <SliderRow label="Shoulder Width" value={b.shoulders} min={-1} max={1} onChange={(v) => onPatchBody({ shoulders: v })} />
          <SliderRow label="Shoulder Slope (Square ↔ Sloped)" value={b.shoulder_slope ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ shoulder_slope: v })} />
          <SliderRow label="Upper Back / V-Taper" value={b.upper_back_width ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ upper_back_width: v })} />
          <SliderRow label="Chest / Bust Volume" value={b.chest_bust} min={-1} max={1} onChange={(v) => onPatchBody({ chest_bust: v })} />
          <SliderRow label="Ribcage / Chest Depth" value={b.chest_depth ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ chest_depth: v })} />
        </Section>
      )}

      {region === 'arms_hands' && (
        <Section title="Arms, Forearms & Hands" defaultOpen>
          <SliderRow label="Arm Length" value={b.arm_length ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ arm_length: v })} />
          <SliderRow label="Upper Arm Thickness" value={b.arm_thickness} min={-1} max={1} onChange={(v) => onPatchBody({ arm_thickness: v })} />
          <SliderRow label="Forearm Thickness" value={b.forearm_thickness ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ forearm_thickness: v })} />
          <SliderRow label="Hand Size" value={b.hand_size ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ hand_size: v })} />
        </Section>
      )}

      {region === 'torso_belly' && (
        <Section title="Torso, Waist & Belly" defaultOpen>
          <SliderRow label="Torso Length" value={b.torso_length ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ torso_length: v })} />
          <SliderRow label="Waist Width" value={b.waist} min={-1} max={1} onChange={(v) => onPatchBody({ waist: v })} />
          <SliderRow label="Waist Depth (Tone ↔ Deep)" value={b.waist_depth ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ waist_depth: v })} />
          <SliderRow label="Belly Fullness" value={b.belly} min={0} max={1} onChange={(v) => onPatchBody({ belly: v })} />
          <SliderRow label="Lower Belly Weight" value={b.belly_sag ?? 0} min={0} max={1} onChange={(v) => onPatchBody({ belly_sag: v })} />
        </Section>
      )}

      {region === 'hips_glutes' && (
        <Section title="Hips, Pelvis & Glutes" defaultOpen>
          <SliderRow label="Hip Circumference" value={b.hips} min={-1} max={1} onChange={(v) => onPatchBody({ hips: v })} />
          <SliderRow label="Pelvis Width" value={b.pelvis_width ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ pelvis_width: v })} />
          <SliderRow label="Glutes / Buttocks Volume" value={b.glutes ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ glutes: v })} />
        </Section>
      )}

      {region === 'legs_feet' && (
        <Section title="Legs, Calves & Feet" defaultOpen>
          <SliderRow label="Leg Length" value={b.leg_length ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ leg_length: v })} />
          <SliderRow label="Upper Leg / Quad Bulk" value={b.leg_thickness} min={-1} max={1} onChange={(v) => onPatchBody({ leg_thickness: v })} />
          <SliderRow label="Thigh Width (Slim ↔ Thick)" value={b.thigh_thickness ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ thigh_thickness: v })} />
          <SliderRow label="Calf Thickness" value={b.calf_thickness ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ calf_thickness: v })} />
          <SliderRow label="Foot Size" value={b.foot_size ?? 0} min={-1} max={1} onChange={(v) => onPatchBody({ foot_size: v })} />
        </Section>
      )}

      {/* Body Decals Studio: PNG Tattoos, Body Hair, Scars & Mehndi Anywhere on Body */}
      <Section title={`Body Decals: Tattoos, Hair & Scars (${decals.length})`} defaultOpen>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[10.5px] font-semibold text-black transition hover:bg-zinc-200">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload PNG Decal</span>
              <input type="file" accept="image/png,image/webp,image/jpeg" onChange={handleUploadDecalPng} className="hidden" />
            </label>
            <button
              type="button"
              disabled={!activeDecal}
              data-testid="decal-place-3d-btn"
              onClick={() => {
                const next = !decalPlaceMode;
                onToggleDecalPlaceMode(next);
                if (next) onToggleBodySculpt(false);
              }}
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 text-[10.5px] font-semibold transition disabled:opacity-35 ${
                decalPlaceMode
                  ? 'border-white bg-white text-black'
                  : 'border-white/[0.14] bg-[#09090b] text-zinc-200 hover:bg-white/[0.08]'
              }`}
              title="Click anywhere on the 3D body to stamp or move the selected decal"
            >
              <Crosshair className="h-3.5 w-3.5" />
              {decalPlaceMode ? 'Click Body...' : 'Place on 3D'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {DECAL_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addPresetDecal(p)}
                className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1.5 text-left text-[10px] font-medium text-zinc-200 transition hover:border-white/30 hover:bg-white/[0.06]"
              >
                <Plus className="h-3 w-3 shrink-0 text-zinc-400" />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </div>

          {decals.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap gap-1">
                {decals.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDecalId(d.id)}
                    className={`rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                      activeDecal?.id === d.id
                        ? 'border-white bg-white text-black'
                        : 'border-white/[0.10] bg-[#09090b] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {d.name}
                  </button>
                ))}
              </div>

              {activeDecal && (
                <div className="space-y-1.5 rounded-xl border border-white/[0.10] bg-[#09090b] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10.5px] font-semibold text-white">{activeDecal.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const dup: BodyDecal = {
                            ...activeDecal,
                            id: `bdecal_${Date.now()}`,
                            name: `${activeDecal.name} Copy`,
                            u: Math.min(0.95, activeDecal.u + 0.04),
                          };
                          updateDecals([...decals, dup]);
                          onSelectDecalId(dup.id);
                        }}
                        title="Duplicate decal"
                        className="rounded-lg border border-white/[0.10] p-1 text-zinc-400 hover:text-white"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = decals.filter((d) => d.id !== activeDecal.id);
                          updateDecals(next);
                          onSelectDecalId(next[0]?.id ?? null);
                        }}
                        title="Delete decal"
                        className="rounded-lg border border-white/[0.10] p-1 text-zinc-400 hover:border-red-400/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[9.5px] text-zinc-400">
                    Click <strong className="text-zinc-200">Place on 3D</strong> then click anywhere on the character to move this decal, or fine-tune below:
                  </p>
                  <SliderRow label="Size" value={activeDecal.scale} min={0.02} max={0.60} step={0.005} onChange={(v) => patchActiveDecal({ scale: v })} />
                  <SliderRow label="Rotate (°)" value={activeDecal.rotation_deg} min={-180} max={180} step={1} onChange={(v) => patchActiveDecal({ rotation_deg: v })} />
                  <SliderRow label="Opacity" value={activeDecal.opacity} min={0.05} max={1.0} step={0.02} onChange={(v) => patchActiveDecal({ opacity: v })} />
                  <SliderRow label="Move U (Horizontal)" value={activeDecal.u} min={0.02} max={0.98} step={0.005} onChange={(v) => patchActiveDecal({ u: v })} />
                  <SliderRow label="Move V (Vertical)" value={activeDecal.v} min={0.02} max={0.98} step={0.005} onChange={(v) => patchActiveDecal({ v: v })} />
                  {!activeDecal.image_b64 && (
                    <ColorRow
                      label="Tint Color"
                      value={activeDecal.tint_color}
                      onChange={(c) => patchActiveDecal({ tint_color: c })}
                      swatches={['#121216', '#1e1410', '#4a1c14', '#9c4c44', '#2c3d4f', '#1c4030']}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Section>
    </div>
  );
};
