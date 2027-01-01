import React, { useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Download,
  Eraser,
  FlipHorizontal2,
  Layers,
  Minimize2,
  Pin,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  Waves,
  Wind,
} from 'lucide-react';
import type { CharacterSpec, FacialHairStyle } from '../types';
import {
  BEARD_LOOM_STARTERS,
  HAIR_LOOM_STARTERS,
  type HairBrushTool,
  type HairGeometryMode,
  type HairLoomLayer,
  type HairLoomModifiers,
  type HairLoomProject,
  type HairPinStyle,
} from '../utils/hairLoomEngine';
import { bakeHairLoomAtlas } from '../utils/hairAtlasBaker';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './Controls';

interface HairLoomPanelProps {
  spec: CharacterSpec;
  project: HairLoomProject;
  active: boolean;
  brushTool: HairBrushTool;
  brushRadius: number;
  brushStrength: number;
  pinStyle: HairPinStyle;
  canUndo: boolean;
  baking: boolean;
  exportingModular: boolean;
  liveStats: { hairTris: number; beardTris: number; hairStrands: number; beardStrands: number };
  onToggleActive: (active: boolean) => void;
  onChangeProject: (next: HairLoomProject, pushHistory?: boolean) => void;
  onChangeBrushTool: (tool: HairBrushTool) => void;
  onChangeBrushRadius: (r: number) => void;
  onChangeBrushStrength: (s: number) => void;
  onChangePinStyle: (style: HairPinStyle) => void;
  onUndo: () => void;
  onBakeLayer: (layer: HairLoomLayer, name: string) => Promise<void>;
  onExportModularGlb: (
    kind: 'hair' | 'beard' | 'hair_and_beard',
    attachMode: 'head_attachment' | 'skinned',
    filename: string
  ) => Promise<void>;
  onChangeHairSpec: (patch: Partial<CharacterSpec['hair']>) => void;
  onFocusHead?: () => void;
}

const BRUSH_BUTTONS: {
  id: HairBrushTool;
  label: string;
  hint: string;
  icon: React.ReactNode;
}[] = [
  { id: 'orbit', label: 'Orbit', hint: 'Rotate & zoom camera safely', icon: <Compass className="h-3.5 w-3.5" /> },
  { id: 'add', label: 'Add', hint: 'Draw new hair or beard locks directly on 3D head/jaw', icon: <Plus className="h-3.5 w-3.5" /> },
  { id: 'comb', label: 'Comb', hint: 'Sweep & direct strands cleanly', icon: <Wind className="h-3.5 w-3.5" /> },
  { id: 'cut', label: 'Cut', hint: 'Swipe across strands to trim or remove', icon: <Scissors className="h-3.5 w-3.5" /> },
  { id: 'puff', label: 'Puff', hint: 'Inflate roots & add bouncy volume', icon: <Waves className="h-3.5 w-3.5" /> },
  { id: 'pinch', label: 'Pinch', hint: 'Taper tips into sharp locks or mustache curls', icon: <Minimize2 className="h-3.5 w-3.5" /> },
  { id: 'smooth', label: 'Smooth', hint: 'Relax kinks & tidy overlapping locks', icon: <Wand2 className="h-3.5 w-3.5" /> },
  { id: 'tie_pin', label: 'Tie Pin', hint: 'Click head to gather into Ponytail, Bun or Braid', icon: <Pin className="h-3.5 w-3.5" /> },
];

const SWATCHES = ['#110e0d', '#1f1611', '#38251a', '#593924', '#855834', '#5c606a', '#c9cdd4'];

const FACIAL_FADE_STYLES: { value: FacialHairStyle; label: string }[] = [
  { value: 'none', label: 'None (Clean Skin)' },
  { value: 'stubble', label: 'Light Barber Stubble' },
  { value: 'mustache_neat', label: 'Neat Mustache Shade' },
  { value: 'goatee', label: 'Goatee Under-Shade' },
  { value: 'short_beard', label: 'Short Beard Fade' },
  { value: 'full_beard', label: 'Full Beard Fade' },
  { value: 'sikh_beard', label: 'Full Traditional Shade' },
];

export const HairLoomPanel: React.FC<HairLoomPanelProps> = ({
  spec,
  project,
  active,
  brushTool,
  brushRadius,
  brushStrength,
  pinStyle,
  canUndo,
  baking,
  exportingModular,
  liveStats,
  onToggleActive,
  onChangeProject,
  onChangeBrushTool,
  onChangeBrushRadius,
  onChangeBrushStrength,
  onChangePinStyle,
  onUndo,
  onBakeLayer,
  onExportModularGlb,
  onChangeHairSpec,
  onFocusHead,
}) => {
  const [bakeName, setBakeName] = useState(project.name || 'Custom_Hair');
  const [modularAttach, setModularAttach] = useState<'head_attachment' | 'skinned'>('head_attachment');
  const [modularName, setModularName] = useState('');

  const layer = project.activeLayer;
  const mods: HairLoomModifiers = layer === 'beard' ? project.beardModifiers : project.modifiers;
  const starters = layer === 'beard' ? BEARD_LOOM_STARTERS : HAIR_LOOM_STARTERS;

  const updateMods = (patch: Partial<HairLoomModifiers>) => {
    if (layer === 'beard') {
      onChangeProject({ ...project, beardModifiers: { ...project.beardModifiers, ...patch } }, false);
    } else {
      onChangeProject({ ...project, modifiers: { ...project.modifiers, ...patch } }, false);
    }
  };

  const applyStarter = (starterId: string) => {
    const found = starters.find((s) => s.id === starterId);
    if (!found) return;
    const built = found.build();
    const otherLayerStrands = project.strands.filter((s) => s.layer !== layer);
    const nextStrands = [...otherLayerStrands, ...built.strands];
    const nextPins = layer === 'hair' ? built.pins : project.pins;
    const nextMods =
      layer === 'beard'
        ? { ...project.beardModifiers, ...(built.modifiersPatch || {}) }
        : { ...project.modifiers, ...(built.modifiersPatch || {}) };

    if (!active) onToggleActive(true);
    setBakeName(found.label);
    onChangeProject(
      {
        ...project,
        name: found.label,
        strands: nextStrands,
        pins: nextPins,
        ...(layer === 'beard' ? { beardModifiers: nextMods } : { modifiers: nextMods }),
      },
      true
    );
  };

  const clearLayer = () => {
    const remaining = project.strands.filter((s) => s.layer !== layer);
    onChangeProject(
      {
        ...project,
        strands: remaining,
        pins: layer === 'hair' ? [] : project.pins,
      },
      true
    );
  };

  // Live lightweight 128px preview of the procedural Strand Atlas
  const atlasPreviewUrl = useMemo(() => {
    const baked = bakeHairLoomAtlas(
      {
        rootColor: mods.rootColor,
        midColor: mods.midColor,
        tipColor: mods.tipColor,
        graying: mods.graying,
        oiledSheen: mods.oiledSheen,
        geometryMode: project.geometryMode,
      },
      128
    );
    return baked.albedoDataUrl;
  }, [mods.rootColor, mods.midColor, mods.tipColor, mods.graying, mods.oiledSheen, project.geometryMode]);

  const activePin = project.pins[0] ?? null;
  const activeTris = layer === 'beard' ? liveStats.beardTris : liveStats.hairTris;
  const activeStrands = layer === 'beard' ? liveStats.beardStrands : liveStats.hairStrands;

  return (
    <div className="space-y-3">
      {/* 1. Hair Loom Live Toggle & Mode Card */}
      <div className="rounded-2xl border border-white/[0.10] bg-[#111114] p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5 text-white" />
              <span>Manas Hair Loom 3D</span>
            </div>
            <p className="mt-0.5 text-[10px] text-zinc-400">
              Sculpt hair &amp; beards directly on the 3D head — zero nodes, 1-click game bake.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !active;
              onToggleActive(next);
              if (next) onFocusHead?.();
            }}
            data-testid="hair-loom-toggle"
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-[10.5px] font-semibold transition ${
              active
                ? 'border-white bg-white text-black shadow-sm'
                : 'border-white/[0.15] bg-[#09090b] text-white hover:bg-white/[0.08]'
            }`}
          >
            {active ? 'Live Editing' : 'Open Sculptor'}
          </button>
        </div>

        {/* Layer Switch (Hair vs Beard) + Geometry Mode (Stylized Locks vs Alpha Hair Cards) */}
        <div className="mt-3 space-y-2">
          <PillGroup<HairLoomLayer>
            label="Sculpt Layer"
            value={layer}
            onChange={(v) => {
              onChangeProject({ ...project, activeLayer: v }, false);
              if (!active) onToggleActive(true);
            }}
            options={[
              { value: 'hair', label: `Hair (${liveStats.hairStrands})` },
              { value: 'beard', label: `Beard & Mustache (${liveStats.beardStrands})` },
            ]}
          />
          <PillGroup<HairGeometryMode>
            label="Geometry Style"
            value={project.geometryMode}
            onChange={(v) => onChangeProject({ ...project, geometryMode: v }, false)}
            options={[
              { value: 'stylized_locks', label: 'Stylized 3D Locks' },
              { value: 'alpha_cards', label: 'Alpha Hair Cards' },
            ]}
          />
          <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#09090b] px-2.5 py-1.5 text-[10px] text-zinc-400">
            <span>
              {activeStrands} guides · <strong className="text-white">{activeTris.toLocaleString()}</strong> tris
            </span>
            <button
              type="button"
              onClick={() => onFocusHead?.()}
              className="font-medium text-zinc-300 underline-offset-2 hover:text-white hover:underline"
            >
              Focus Head
            </button>
          </div>
        </div>
      </div>

      {/* 2. Editable Starter Guides (1-Click Jumpstart!) */}
      <Section title={layer === 'beard' ? 'Editable Beard & Mustache Starters' : 'Editable Hair Starter Guides'} defaultOpen>
        <div className="grid grid-cols-2 gap-1.5">
          {starters.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => applyStarter(st.id)}
              title={st.description}
              className={`rounded-xl border px-2.5 py-2 text-left transition ${
                project.name === st.label
                  ? 'border-white bg-white text-black'
                  : 'border-white/[0.08] bg-[#09090b] text-zinc-200 hover:border-white/25 hover:bg-white/[0.05]'
              }`}
            >
              <div className="truncate text-[10.5px] font-semibold">{st.label}</div>
            </button>
          ))}
        </div>
      </Section>

      {/* 3. Blender-Inspired 3D Groom Brushes */}
      <Section title="3D Groom Brushes" defaultOpen>
        <div className="grid grid-cols-4 gap-1.5">
          {BRUSH_BUTTONS.filter((b) => layer === 'hair' || b.id !== 'tie_pin').map((b) => (
            <button
              key={b.id}
              type="button"
              title={b.hint}
              data-testid={`hair-brush-${b.id}`}
              onClick={() => {
                if (!active) onToggleActive(true);
                onChangeBrushTool(b.id);
              }}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[10px] font-medium transition ${
                brushTool === b.id
                  ? 'border-white bg-white text-black shadow-sm'
                  : 'border-white/[0.08] bg-[#09090b] text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {b.icon}
              <span>{b.label}</span>
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#09090b] px-2.5 py-1.5 text-[10px] text-zinc-400">
          {brushTool === 'orbit'
            ? 'Orbit mode active: Left-Drag rotates camera. Pick Add, Comb, Cut, Puff, or Pinch to sculpt.'
            : 'Left-Drag on 3D head to groom · Right-Drag or Alt+Drag orbits camera · Esc returns to Orbit.'}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeProject({ ...project, mirrorX: !project.mirrorX }, false)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[10.5px] font-medium transition ${
              project.mirrorX
                ? 'border-white bg-white text-black'
                : 'border-white/[0.09] bg-[#09090b] text-zinc-300 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            Mirror X {project.mirrorX ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-[#09090b] px-2.5 py-1.5 text-[10.5px] font-medium text-zinc-300 transition hover:text-white disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={clearLayer}
            title={`Clear all ${layer} guides`}
            className="flex items-center gap-1 rounded-xl border border-white/[0.09] bg-[#09090b] px-2.5 py-1.5 text-[10.5px] font-medium text-zinc-400 transition hover:border-red-400/40 hover:text-red-300"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>

        {brushTool !== 'orbit' && (
          <div className="space-y-1 pt-0.5">
            <SliderRow label="Brush Size" value={brushRadius} min={0.18} max={1.1} step={0.02} onChange={onChangeBrushRadius} />
            <SliderRow label="Brush Strength" value={brushStrength} min={0.15} max={1.0} step={0.05} onChange={onChangeBrushStrength} />
          </div>
        )}

        {/* Tie Pin Options (when Tie Pin tool selected or Pin placed) */}
        {layer === 'hair' && (brushTool === 'tie_pin' || activePin) && (
          <div className="space-y-2 rounded-xl border border-white/[0.10] bg-[#09090b] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold text-white">Tie Anchor (Ponytail / Bun / Braid)</span>
              {activePin && (
                <button
                  type="button"
                  onClick={() => onChangeProject({ ...project, pins: [] }, true)}
                  className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" /> Remove
                </button>
              )}
            </div>
            <PillGroup<HairPinStyle>
              label="Tie Style"
              value={activePin?.style ?? pinStyle}
              onChange={(st) => {
                onChangePinStyle(st);
                if (activePin) {
                  onChangeProject(
                    {
                      ...project,
                      pins: [{ ...activePin, style: st }],
                    },
                    true
                  );
                }
              }}
              options={[
                { value: 'ponytail', label: 'Ponytail' },
                { value: 'bun', label: 'Juda Bun' },
                { value: 'braid', label: 'Choti Braid' },
              ]}
            />
            {activePin && (
              <>
                <SliderRow
                  label="Tail / Braid Length"
                  value={activePin.length}
                  min={1.0}
                  max={4.6}
                  step={0.1}
                  onChange={(v) => onChangeProject({ ...project, pins: [{ ...activePin, length: v }] }, false)}
                />
                <SliderRow
                  label="Volume / Thickness"
                  value={activePin.volume}
                  min={0.5}
                  max={1.7}
                  step={0.05}
                  onChange={(v) => onChangeProject({ ...project, pins: [{ ...activePin, volume: v }] }, false)}
                />
                <SliderRow
                  label="Braid / Coil Twist"
                  value={activePin.twist}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onChangeProject({ ...project, pins: [{ ...activePin, twist: v }] }, false)}
                />
              </>
            )}
          </div>
        )}
      </Section>

      {/* 4. Non-Destructive Hair Modifiers (Replaces Complex Node Graphs!) */}
      <Section title="Strand Modifiers (Auto-Fill & Style)" defaultOpen>
        <SliderRow
          label="Auto-Fill Children"
          value={mods.childDensity}
          min={0}
          max={4}
          step={1}
          onChange={(v) => updateMods({ childDensity: Math.round(v) })}
        />
        <SliderRow label="Clump Tightness" value={mods.clumpStrength} min={0} max={1} onChange={(v) => updateMods({ clumpStrength: v })} />
        <SliderRow label="Curl / Wave" value={mods.curlAmp} min={0} max={1} onChange={(v) => updateMods({ curlAmp: v })} />
        <SliderRow label="Wave Frequency" value={mods.curlFreq} min={0.5} max={5} step={0.1} onChange={(v) => updateMods({ curlFreq: v })} />
        <SliderRow label="Frizz / Flyaways" value={mods.frizz} min={0} max={1} onChange={(v) => updateMods({ frizz: v })} />
        <SliderRow label="Lock Width" value={mods.widthScale} min={0.4} max={2.0} step={0.05} onChange={(v) => updateMods({ widthScale: v })} />
        <SliderRow label="Tip Taper" value={mods.tipTaper} min={0.1} max={1.0} step={0.05} onChange={(v) => updateMods({ tipTaper: v })} />
        <SliderRow label="Gravity Drape" value={mods.gravity} min={0} max={1} onChange={(v) => updateMods({ gravity: v })} />
        {layer === 'hair' && (
          <ToggleRow
            label="Scalp Under-Cap"
            hint="Prevents any bald skin gaps between layered cards"
            checked={mods.includeScalpCap}
            onChange={(v) => updateMods({ includeScalpCap: v })}
          />
        )}
      </Section>

      {/* 5. Barber Skin Under-Shade (Hybrid Layer for Natural Beard Fades!) */}
      {layer === 'beard' && (
        <Section title="Barber Skin Under-Shade (Fade Layer)" defaultOpen>
          <SelectRow
            label="Under-Shade Base"
            value={spec.hair.facial_hair}
            options={FACIAL_FADE_STYLES}
            onChange={(v) => onChangeHairSpec({ facial_hair: v })}
          />
          {spec.hair.facial_hair !== 'none' && (
            <>
              <SliderRow
                label="Stubble Density"
                value={spec.hair.facial_hair_density}
                min={0.1}
                max={1}
                onChange={(v) => onChangeHairSpec({ facial_hair_density: v })}
              />
              <SliderRow
                label="Cheek Line Height"
                value={spec.hair.beard_cheek_height ?? 0.5}
                min={0}
                max={1}
                onChange={(v) => onChangeHairSpec({ beard_cheek_height: v })}
              />
              <SliderRow
                label="Neckline Trim"
                value={spec.hair.beard_neck_trim ?? 0.5}
                min={0}
                max={1}
                onChange={(v) => onChangeHairSpec({ beard_neck_trim: v })}
              />
              <SliderRow
                label="Fade Softness"
                value={spec.hair.beard_fade_softness ?? 0.45}
                min={0.05}
                max={1}
                onChange={(v) => onChangeHairSpec({ beard_fade_softness: v })}
              />
              <SliderRow
                label="Sideburn Length"
                value={spec.hair.beard_sideburn_length ?? 0.55}
                min={0}
                max={1}
                onChange={(v) => onChangeHairSpec({ beard_sideburn_length: v })}
              />
            </>
          )}
        </Section>
      )}

      {/* 6. Color, Root-to-Tip Gradient & Live Strand Atlas Preview */}
      <Section title="Color, Sheen & Strand Atlas" defaultOpen={false}>
        <ColorRow
          label="Root Color"
          value={mods.rootColor}
          swatches={SWATCHES}
          onChange={(c) => {
            updateMods({ rootColor: c });
            onChangeHairSpec({ color: c });
          }}
        />
        <ColorRow label="Mid Color" value={mods.midColor} swatches={SWATCHES} onChange={(c) => updateMods({ midColor: c })} />
        <ColorRow label="Tip Color" value={mods.tipColor} swatches={SWATCHES} onChange={(c) => updateMods({ tipColor: c })} />
        <SliderRow label="Salt & Pepper Gray" value={mods.graying} min={0} max={1} onChange={(v) => updateMods({ graying: v })} />
        <SliderRow label="Oiled Sheen / Gloss" value={mods.oiledSheen} min={0} max={1} onChange={(v) => updateMods({ oiledSheen: v })} />

        <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-2">
          <img
            src={atlasPreviewUrl}
            alt="Live procedural hair strand atlas"
            className="h-14 w-14 shrink-0 rounded-lg border border-white/[0.12] bg-zinc-900 object-cover"
          />
          <div className="text-[10px] leading-relaxed text-zinc-400">
            <div className="font-semibold text-white">
              {project.geometryMode === 'alpha_cards' ? '4-Lane Alpha Card Atlas' : 'Sculpted Lock Shader Atlas'}
            </div>
            Auto-baked with Albedo + Alpha + Anisotropic Normal Map on Bake.
          </div>
        </div>
      </Section>

      {/* 7. 1-Click Game-Ready Bake & Modular Standalone .GLB Export */}
      <Section title="Bake & Modular Godot .GLB Export" defaultOpen>
        <div className="space-y-2">
          <input
            type="text"
            value={bakeName}
            onChange={(e) => setBakeName(e.target.value)}
            placeholder={layer === 'beard' ? 'e.g. Royal_Handlebar_Beard' : 'e.g. Hero_SidePart_Hair'}
            className="w-full rounded-xl border border-white/[0.10] bg-[#09090b] px-3 py-2 text-[11px] text-white outline-none placeholder:text-zinc-500 focus:border-white/40"
          />
          <button
            type="button"
            disabled={baking || activeStrands === 0}
            data-testid="hair-loom-bake-btn"
            onClick={() => onBakeLayer(layer, bakeName.trim() || (layer === 'beard' ? 'Custom_Beard' : 'Custom_Hair'))}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5 text-[11px] font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            {baking
              ? 'Baking UV Atlas & Rigging...'
              : layer === 'beard'
                ? 'Bake 3D Beard to Character (Jaw-Synced)'
                : 'Bake 3D Hair to Character & Library'}
          </button>

          {(spec.hair.hair_custom_mhclo || spec.hair.beard_custom_mhclo) && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {spec.hair.hair_custom_mhclo && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#09090b] px-2 py-1 text-zinc-200">
                  <Layers className="h-3 w-3" /> Baked Hair Active
                  <button
                    type="button"
                    onClick={() => onChangeHairSpec({ hair_custom_mhclo: null })}
                    className="ml-1 text-zinc-400 hover:text-white"
                    title="Clear baked hair"
                  >
                    ×
                  </button>
                </span>
              )}
              {spec.hair.beard_custom_mhclo && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#09090b] px-2 py-1 text-zinc-200">
                  <Layers className="h-3 w-3" /> Baked Beard Active
                  <button
                    type="button"
                    onClick={() => onChangeHairSpec({ beard_custom_mhclo: null })}
                    className="ml-1 text-zinc-400 hover:text-white"
                    title="Clear baked beard"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Standalone Modular Hair / Beard .GLB Exporter */}
        <div className="mt-2 space-y-2 rounded-xl border border-white/[0.08] bg-[#09090b] p-2.5">
          <div className="text-[10.5px] font-semibold text-white">Standalone Modular Asset Export (Godot 4)</div>
          <p className="text-[9.5px] text-zinc-400">
            Export Hair or Beard as its own separate <code className="text-zinc-200">.glb</code> to swap across any NPC in Godot.
          </p>
          <PillGroup<'head_attachment' | 'skinned'>
            label="Godot Attach Mode"
            value={modularAttach}
            onChange={setModularAttach}
            options={[
              { value: 'head_attachment', label: 'Head BoneAttachment' },
              { value: 'skinned', label: 'Skinned (53 Bones)' },
            ]}
          />
          <input
            type="text"
            value={modularName}
            onChange={(e) => setModularName(e.target.value)}
            placeholder="Optional .glb filename (auto-named if blank)"
            className="w-full rounded-lg border border-white/[0.09] bg-[#111114] px-2.5 py-1.5 text-[10.5px] text-white outline-none placeholder:text-zinc-500 focus:border-white/35"
          />
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={exportingModular}
              data-testid="export-modular-hair-btn"
              onClick={() => onExportModularGlb('hair', modularAttach, modularName.trim() || `${bakeName || 'Manas'}_Hair`)}
              className="flex items-center justify-center gap-1 rounded-xl border border-white/[0.14] bg-white/[0.05] px-2 py-2 text-[10px] font-semibold text-white transition hover:bg-white hover:text-black disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> Hair .GLB
            </button>
            <button
              type="button"
              disabled={exportingModular}
              data-testid="export-modular-beard-btn"
              onClick={() => onExportModularGlb('beard', modularAttach, modularName.trim() || `${bakeName || 'Manas'}_Beard`)}
              className="flex items-center justify-center gap-1 rounded-xl border border-white/[0.14] bg-white/[0.05] px-2 py-2 text-[10px] font-semibold text-white transition hover:bg-white hover:text-black disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> Beard .GLB
            </button>
            <button
              type="button"
              disabled={exportingModular}
              onClick={() => onExportModularGlb('hair_and_beard', modularAttach, modularName.trim() || `${bakeName || 'Manas'}_HairBeard`)}
              className="flex items-center justify-center gap-1 rounded-xl border border-white/[0.14] bg-white/[0.05] px-2 py-2 text-[10px] font-semibold text-white transition hover:bg-white hover:text-black disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> Both .GLB
            </button>
          </div>
        </div>
      </Section>
    </div>
  );
};
