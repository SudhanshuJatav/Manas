import React, { useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FolderOpen,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CharacterSpec,
  FacialHairStyle,
  HairAccessoryStyle,
  HairBackStyle,
  HairBangsStyle,
  HairStyle,
  HeadwearStyle,
  SavedHairstyleItem,
} from '../types';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow } from './Controls';
import { SimpleTextureSlot } from './DesignStudioPanels';
import { HairLoomPanel } from './HairLoomPanel';
import type {
  HairBrushTool,
  HairLoomLayer,
  HairLoomProject,
  HairPinStyle,
} from '../utils/hairLoomEngine';

interface HairStudioPanelProps {
  spec: CharacterSpec;
  savedHairstyles: SavedHairstyleItem[];
  onChangeHair: (patch: Partial<CharacterSpec['hair']>) => void;
  onSaveHairToLibrary: (name: string) => void;
  onEquipSavedHair: (item: SavedHairstyleItem) => void;
  onDeleteSavedHair: (name: string) => void;
  onImportSavedHairJson: (item: SavedHairstyleItem) => void;
  onError?: (msg: string) => void;
  // Hair Loom 3D Manual Sculptor Props
  hairLoomProject: HairLoomProject;
  hairLoomActive: boolean;
  hairBrushTool: HairBrushTool;
  hairBrushRadius: number;
  hairBrushStrength: number;
  hairPinStyle: HairPinStyle;
  hairCanUndo: boolean;
  hairBaking: boolean;
  exportingModular: boolean;
  hairLiveStats: {
    hairTris: number;
    beardTris: number;
    eyebrowsTris?: number;
    hairStrands: number;
    beardStrands: number;
    eyebrowsStrands?: number;
  };
  onToggleHairLoom: (active: boolean) => void;
  onChangeHairLoomProject: (next: HairLoomProject, pushHistory?: boolean) => void;
  onChangeHairBrushTool: (tool: HairBrushTool) => void;
  onChangeHairBrushRadius: (r: number) => void;
  onChangeHairBrushStrength: (s: number) => void;
  onChangeHairPinStyle: (style: HairPinStyle) => void;
  onHairUndo: () => void;
  onGrowFromMask: (opts: { layer: HairLoomLayer; length: number; density: number; width: number }) => void;
  onSimulateHairFall: (layer: HairLoomLayer, gravityStrength: number) => void;
  onBakeHairLoomLayer: (layer: HairLoomLayer, name: string) => Promise<void>;
  onExportModularGlb: (
    kind: 'hair' | 'beard' | 'eyebrows' | 'hair_and_beard',
    attachMode: 'head_attachment' | 'skinned',
    filename: string
  ) => Promise<void>;
  onFocusHead?: () => void;
}

const BASE_HAIR_STYLES: { value: HairStyle; label: string }[] = [
  { value: 'side_part', label: 'Classic Side Part (CC0)' },
  { value: 'short_crop', label: 'Short Textured Crop (CC0)' },
  { value: 'parted_swept', label: 'Parted Swept (CC0)' },
  { value: 'oiled_slick', label: 'Slick Back Volume (CC0)' },
  { value: 'curly_wavy', label: 'Curly Volume (CC0)' },
  { value: 'medium_bob', label: 'Layered Medium Bob (CC0)' },
  { value: 'blunt_bob', label: 'Clean Blunt Bob (CC0)' },
  { value: 'stylized_bob', label: 'Stylized Bob Cut (CC0)' },
  { value: 'long_straight', label: 'Long Flowing Straight (CC0)' },
  { value: 'long_wavy', label: 'Long Layered Waves (CC0)' },
  { value: 'braid_plait', label: 'Long Braid / Plait (CC0)' },
  { value: 'juda_bun', label: 'Sculpted Juda Bun (CC0)' },
  { value: 'juda_gajra', label: 'Juda Bun + Jasmine Gajra' },
  { value: 'receding', label: 'Receding Hairline' },
  { value: 'bald', label: 'Bald / Clean Shaven' },
];

const BANGS_OPTIONS: { value: HairBangsStyle; label: string }[] = [
  { value: 'none', label: 'None (Base Only)' },
  { value: 'side_swept', label: 'Side-Swept Fringe' },
  { value: 'curtain', label: 'Curtain Bangs (Split)' },
  { value: 'blunt', label: 'Blunt Forehead Fringe' },
  { value: 'wispy', label: 'Soft Wispy Bangs' },
];

const BACK_HAIR_OPTIONS: { value: HairBackStyle; label: string }[] = [
  { value: 'none', label: 'None (Base Only)' },
  { value: 'low_bun', label: 'Low Juda Bun' },
  { value: 'high_bun', label: 'High Topknot Bun' },
  { value: 'ponytail', label: 'Swinging Ponytail' },
  { value: 'long_braid', label: 'Single Long Braid (Choti)' },
  { value: 'twin_braids', label: 'Twin Braids (Do-Choti)' },
];

const ACCESSORY_OPTIONS: { value: HairAccessoryStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'gajra', label: 'Jasmine Gajra Garland' },
  { value: 'headband', label: 'Fabric Headband' },
  { value: 'ribbon', label: 'Hair Ribbon / Scrunchie' },
  { value: 'hairpin', label: 'Decorative Side Hairpin' },
];

const FACIAL_HAIR_OPTIONS: { value: FacialHairStyle; label: string }[] = [
  { value: 'none', label: 'Clean Shaven' },
  { value: 'stubble', label: 'Light Stubble Shade' },
  { value: 'mustache_neat', label: 'Neat Mustache' },
  { value: 'mustache_thick', label: 'Full Mustache' },
  { value: 'goatee', label: 'Goatee' },
  { value: 'short_beard', label: 'Trimmed Short Beard' },
  { value: 'full_beard', label: 'Full Shaded Beard' },
  { value: 'sikh_beard', label: 'Full Traditional Beard' },
];

const HEADWEAR_OPTIONS: { value: HeadwearStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'sikh_pagdi', label: 'Layered Dastar / Pagdi' },
  { value: 'rajasthani_pagdi', label: 'Festive Tied Safa' },
  { value: 'gandhi_topi', label: 'Folded Topi Cap' },
  { value: 'baseball_cap', label: 'Baseball Cap' },
];

const HAIR_SWATCHES = ['#151210', '#241a14', '#3d281c', '#5a3925', '#8a5a36', '#6b6f78', '#c6cad2'];
const ACCENT_SWATCHES = ['#4e2f1e', '#7c4724', '#9e2a2b', '#4c1d95', '#0f766e', '#d97706', '#f4efe6'];

export const HairStudioPanel: React.FC<HairStudioPanelProps> = ({
  spec,
  savedHairstyles,
  onChangeHair,
  onSaveHairToLibrary,
  onEquipSavedHair,
  onDeleteSavedHair,
  onImportSavedHairJson,
  onError,
  hairLoomProject,
  hairLoomActive,
  hairBrushTool,
  hairBrushRadius,
  hairBrushStrength,
  hairPinStyle,
  hairCanUndo,
  hairBaking,
  exportingModular,
  hairLiveStats,
  onToggleHairLoom,
  onChangeHairLoomProject,
  onChangeHairBrushTool,
  onChangeHairBrushRadius,
  onChangeHairBrushStrength,
  onChangeHairPinStyle,
  onHairUndo,
  onGrowFromMask,
  onSimulateHairFall,
  onBakeHairLoomLayer,
  onExportModularGlb,
  onFocusHead,
}) => {
  const [subTab, setSubTab] = useState<'loom' | 'designer' | 'color' | 'library'>('loom');
  const [saveName, setSaveName] = useState('');

  const h = spec.hair;

  const handleSave = () => {
    const cleaned =
      saveName.trim() ||
      `${h.style.replace(/_/g, ' ')}${h.back_style && h.back_style !== 'none' ? ` + ${h.back_style.replace(/_/g, ' ')}` : ''}`;
    onSaveHairToLibrary(cleaned);
    setSaveName('');
  };

  const handleExportJson = (item: SavedHairstyleItem) => {
    const blob = new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.name.replace(/\s+/g, '_')}.manas_hair.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as SavedHairstyleItem;
      if (parsed && parsed.name && parsed.hair) {
        onImportSavedHairJson(parsed);
      }
    } catch (err: any) {
      onError?.(`Invalid hairstyle JSON: ${err.message}`);
    }
    e.target.value = '';
  };

  const resetSculpt = () => {
    onChangeHair({
      crown_lift: 0,
      side_width: 0,
      hairline_height: 0,
      bangs_length: 0.5,
      wave_amplitude: 0,
      part_shift: 0,
      volume: 0.6,
      length: 0.45,
    });
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* Clean 4-Pill Sub-Tabs (Switching tabs NEVER wipes your Hair Loom sculpt!) */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/[0.10] bg-[#111114] p-1 text-[10px]">
        {(
          [
            { id: 'loom', label: 'Hair Loom 3D' },
            { id: 'designer', label: 'Presets' },
            { id: 'color', label: 'Color & Hats' },
            { id: 'library', label: `Library (${savedHairstyles.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              if (tab.id === 'designer' && hairLoomActive) {
                // Only pause live draft if user explicitly switches to CC0 Presets tab, never lose strands!
                onToggleHairLoom(false);
              }
            }}
            className={`rounded-xl py-1.5 font-medium transition ${
              subTab === tab.id
                ? 'bg-white font-semibold text-black'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* HAIR LOOM 3D TAB */}
      {subTab === 'loom' && (
        <HairLoomPanel
          spec={spec}
          project={hairLoomProject}
          active={hairLoomActive}
          brushTool={hairBrushTool}
          brushRadius={hairBrushRadius}
          brushStrength={hairBrushStrength}
          pinStyle={hairPinStyle}
          canUndo={hairCanUndo}
          baking={hairBaking}
          exportingModular={exportingModular}
          liveStats={hairLiveStats}
          onToggleActive={onToggleHairLoom}
          onChangeProject={onChangeHairLoomProject}
          onChangeBrushTool={onChangeHairBrushTool}
          onChangeBrushRadius={onChangeHairBrushRadius}
          onChangeBrushStrength={onChangeHairBrushStrength}
          onChangePinStyle={onChangeHairPinStyle}
          onUndo={onHairUndo}
          onGrowFromMask={onGrowFromMask}
          onSimulateHairFall={onSimulateHairFall}
          onBakeLayer={onBakeHairLoomLayer}
          onExportModularGlb={onExportModularGlb}
          onChangeHairSpec={onChangeHair}
          onFocusHead={onFocusHead}
        />
      )}

      {/* PRESETS DESIGNER TAB */}
      {subTab === 'designer' && (
        <>
          <Section title="Quick CC0 Hair Presets" badge="1-Click" defaultOpen>
            <SelectRow
              label="Base Cap"
              value={h.style}
              options={BASE_HAIR_STYLES}
              onChange={(v) => onChangeHair({ style: v, hair_custom_mhclo: null })}
            />
            <SelectRow
              label="Front Bangs"
              value={h.bangs_style || 'none'}
              options={BANGS_OPTIONS}
              onChange={(v) => onChangeHair({ bangs_style: v })}
            />
            <SelectRow
              label="Back Module"
              value={h.back_style || 'none'}
              options={BACK_HAIR_OPTIONS}
              onChange={(v) => onChangeHair({ back_style: v })}
            />
            <button
              type="button"
              onClick={() => setSubTab('library')}
              className="flex w-full items-center justify-center gap-1 rounded-xl border border-white/[0.14] bg-[#09090b] py-1.5 text-[10.5px] font-medium text-zinc-200 transition hover:bg-white/[0.08] hover:text-white"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Save Hairstyle to Library ({savedHairstyles.length})
            </button>
          </Section>

          <Section title="3D Hair Region Sculpt Sliders" badge="Live Deform" defaultOpen>
            <SliderRow label="Overall Volume" value={h.volume} min={0} max={1} step={0.02} onChange={(v) => onChangeHair({ volume: v })} />
            <SliderRow label="Overall Length" value={h.length} min={0} max={1} step={0.02} onChange={(v) => onChangeHair({ length: v })} />
            <SliderRow label="Crown Lift (Height)" value={h.crown_lift ?? 0} min={-0.35} max={0.55} step={0.02} onChange={(v) => onChangeHair({ crown_lift: v })} />
            <SliderRow label="Side Width / Fullness" value={h.side_width ?? 0} min={-0.35} max={0.45} step={0.02} onChange={(v) => onChangeHair({ side_width: v })} />
            <SliderRow label="Hairline Height" value={h.hairline_height ?? 0} min={-0.35} max={0.35} step={0.02} leftHint="Low" rightHint="High" onChange={(v) => onChangeHair({ hairline_height: v })} />
            <SliderRow label="Bangs Drop Length" value={h.bangs_length ?? 0.5} min={0.15} max={1.0} step={0.02} onChange={(v) => onChangeHair({ bangs_length: v })} />
            <SliderRow label="Wave / Curl Ripple" value={h.wave_amplitude ?? 0} min={0} max={1} step={0.02} onChange={(v) => onChangeHair({ wave_amplitude: v })} />
            <SliderRow label="Parting Shift (L ↔ R)" value={h.part_shift ?? 0} min={-1} max={1} step={0.05} onChange={(v) => onChangeHair({ part_shift: v })} />
            <button
              type="button"
              onClick={resetSculpt}
              className="flex w-full items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#24272d] py-1 text-[10px] text-[#ccc] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" /> Reset Sculpt Deforms
            </button>
          </Section>

          <Section title="Hair Accessories & Headwear" defaultOpen>
            <SelectRow
              label="Accessory"
              value={h.accessory || 'none'}
              options={ACCESSORY_OPTIONS}
              onChange={(v) => onChangeHair({ accessory: v })}
            />
            {h.accessory && h.accessory !== 'none' && (
              <ColorRow
                label="Accessory Color"
                value={h.accessory_color || '#f4efe6'}
                swatches={['#f4efe6', '#d64560', '#f2c14e', '#1d3557', '#0f5c52', '#d97724']}
                onChange={(v) => onChangeHair({ accessory_color: v })}
              />
            )}
            <SelectRow
              label="Headwear"
              value={h.headwear}
              options={HEADWEAR_OPTIONS}
              onChange={(v) => onChangeHair({ headwear: v, headwear_custom_mhclo: null })}
            />
            {h.headwear !== 'none' && (
              <>
                <ColorRow
                  label="Main Fabric"
                  value={h.headwear_color}
                  swatches={['#d95b26', '#1d3557', '#a3162b', '#f2c14e', '#f4efe4', '#161618']}
                  onChange={(v) => onChangeHair({ headwear_color: v })}
                />
                <ColorRow
                  label="Trim / Accent"
                  value={h.headwear_accent}
                  swatches={['#f2c94c', '#1d2b44', '#f4efe4', '#a3162b', '#141414']}
                  onChange={(v) => onChangeHair({ headwear_accent: v })}
                />
              </>
            )}
          </Section>
        </>
      )}

      {/* COLOR, SHADING & FACIAL HAIR TAB */}
      {subTab === 'color' && (
        <>
          <Section title="Hair Color, Ombre & Highlights" badge="PBR Texture" defaultOpen>
            <ColorRow
              label="Base Color"
              value={h.color}
              swatches={HAIR_SWATCHES}
              onChange={(v) => onChangeHair({ color: v })}
            />
            <SliderRow
              label="Oiled Sheen / Gloss"
              value={h.oiled_sheen ?? 0.35}
              min={0}
              max={1}
              step={0.02}
              leftHint="Matte"
              rightHint="Oiled Gloss"
              onChange={(v) => onChangeHair({ oiled_sheen: v })}
            />

            <div className="space-y-2 border-t border-white/[0.10] pt-2">
              <SliderRow
                label="Ombre Tip Blend"
                value={h.ombre_blend ?? 0}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => onChangeHair({ ombre_blend: v })}
              />
              {(h.ombre_blend ?? 0) > 0.02 && (
                <ColorRow
                  label="Ombre Tip Color"
                  value={h.ombre_color || '#6a3e28'}
                  swatches={ACCENT_SWATCHES}
                  onChange={(v) => onChangeHair({ ombre_color: v })}
                />
              )}
            </div>

            <div className="space-y-2 border-t border-white/[0.10] pt-2">
              <SliderRow
                label="Highlight Streaks"
                value={h.highlight_blend ?? 0}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => onChangeHair({ highlight_blend: v })}
              />
              {(h.highlight_blend ?? 0) > 0.02 && (
                <ColorRow
                  label="Highlight Color"
                  value={h.highlight_color || '#8c5a38'}
                  swatches={ACCENT_SWATCHES}
                  onChange={(v) => onChangeHair({ highlight_color: v })}
                />
              )}
            </div>

            <div className="space-y-2 border-t border-white/[0.10] pt-2">
              <SliderRow
                label="Salt & Pepper Graying"
                value={h.graying}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => onChangeHair({ graying: v })}
              />
              <PillGroup
                label="Graying Pattern"
                value={h.graying_pattern || 'even'}
                onChange={(v) => onChangeHair({ graying_pattern: v })}
                options={[
                  { value: 'even', label: 'Salt & Pepper' },
                  { value: 'temples', label: 'Temples First' },
                  { value: 'streaks', label: 'Silver Streaks' },
                ]}
              />
            </div>

            <SimpleTextureSlot
              title="Custom Hair Texture Slot"
              imageB64={h.custom_hair_texture_b64}
              blend={h.custom_hair_blend ?? 0.85}
              onUpload={(b64) => onChangeHair({ custom_hair_texture_b64: b64 })}
              onClear={() => onChangeHair({ custom_hair_texture_b64: null })}
              onBlendChange={(v) => onChangeHair({ custom_hair_blend: v })}
            />
          </Section>

          <Section title="Shaded Facial Hair (Natural Skin Texture)" defaultOpen>
            <SelectRow
              label="Facial Hair"
              value={h.facial_hair}
              options={FACIAL_HAIR_OPTIONS}
              onChange={(v) => onChangeHair({ facial_hair: v })}
            />
            {h.facial_hair !== 'none' && (
              <SliderRow
                label="Shade Density"
                value={h.facial_hair_density}
                min={0.1}
                max={1}
                step={0.05}
                onChange={(v) => onChangeHair({ facial_hair_density: v })}
              />
            )}
          </Section>
        </>
      )}

      {/* SAVED HAIR LIBRARY TAB */}
      {subTab === 'library' && (
        <>
          <Section title="Save Hairstyle to Library" badge="Reusable" defaultOpen>
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="e.g. Festive Gajra Juda + Curtain Bangs..."
              className="w-full rounded border border-white/[0.12] bg-[#09090b] px-2 py-1.5 text-[11px] text-white outline-none focus:border-white"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleSave}
                className="flex flex-1 items-center justify-center gap-1.5 rounded bg-white text-black py-1.5 text-[11px] font-semibold  hover:bg-zinc-200"
              >
                <BookmarkPlus className="h-3.5 w-3.5" /> Save with 3D Snapshot
              </button>
              <label className="flex cursor-pointer items-center gap-1 rounded border border-white/[0.12] bg-[#16161a] px-2.5 py-1.5 text-[10px] text-[#dce2ee] hover:border-white/[0.12]">
                <Upload className="h-3 w-3" /> Import
                <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
              </label>
            </div>
          </Section>

          <Section title={`Saved Hairstyles (${savedHairstyles.length})`} defaultOpen>
            {savedHairstyles.length === 0 ? (
              <div className="rounded border border-dashed border-white/[0.12] py-6 text-center text-[11px] text-[#8d95a5]">
                <FolderOpen className="mx-auto mb-1.5 h-5 w-5 opacity-50" />
                No saved hairstyles yet. Mix bangs, back bun/braid, and highlights, then click <strong>Save</strong>!
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {savedHairstyles.map((item) => (
                  <div
                    key={item.name}
                    className="flex flex-col overflow-hidden rounded border border-white/[0.10] bg-[#141417]"
                  >
                    <div className="relative aspect-square w-full bg-[#141417]">
                      {item.thumbnail_b64 ? (
                        <img src={item.thumbnail_b64} alt={item.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[#555b66]">
                          <Scissors className="h-8 w-8" />
                        </div>
                      )}
                      {item.hair.accessory && item.hair.accessory !== 'none' && (
                        <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded bg-black/70 px-1.5 py-0.5 text-[8px] font-semibold uppercase text-zinc-200">
                          <Sparkles className="h-2.5 w-2.5" /> {item.hair.accessory}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5 p-1.5">
                      <div className="truncate text-[11px] font-medium text-[#eef1f6]" title={item.name}>
                        {item.name}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEquipSavedHair(item)}
                          className="flex-1 rounded bg-white text-black py-1 text-[10px] font-semibold  hover:bg-zinc-200"
                        >
                          Equip
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportJson(item)}
                          title="Export JSON"
                          className="rounded border border-white/[0.12] bg-[#18181b] p-1 text-[#bbb] hover:text-white"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedHair(item.name)}
                          title="Delete"
                          className="rounded border border-white/[0.12] bg-[#18181b] p-1 text-rose-400 hover:bg-rose-950/60"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
};
