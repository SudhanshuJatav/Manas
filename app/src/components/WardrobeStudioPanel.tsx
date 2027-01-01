import React, { useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FolderOpen,
  Scissors,
  Shirt,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AssetsCatalog,
  BottomStyle,
  CharacterSpec,
  CustomMeshAdjust,
  DrapeStyle,
  FabricPhysicsPreset,
  FootwearStyle,
  GarmentTextile,
  NecklineStyle,
  SavedWardrobeItem,
  TopStyle,
} from '../types';
import { ColorRow, PillGroup, Section, SelectRow, SliderRow } from './Controls';
import { TextileDecalStudio } from './TextileDecalStudio';
import { UVPatternCanvas } from './UVPatternCanvas';
import { EffortlessAssetImporter, SimpleTextureSlot } from './DesignStudioPanels';

interface WardrobeStudioPanelProps {
  spec: CharacterSpec;
  catalog: AssetsCatalog | null;
  savedWardrobe: SavedWardrobeItem[];
  onChangeClothing: (patch: Partial<CharacterSpec['clothing']>) => void;
  onChangeHair?: (patch: Partial<CharacterSpec['hair']>) => void;
  onChangeSkin?: (patch: Partial<CharacterSpec['skin']>) => void;
  onSaveToLibrary: (name: string, slot: SavedWardrobeItem['slot']) => void;
  onEquipSavedItem: (item: SavedWardrobeItem) => void;
  onDeleteSavedItem: (name: string) => void;
  onImportSavedJson: (item: SavedWardrobeItem) => void;
  onCustomAssetEquipped: (cat: string, aid: string, lbl: string, kind: string, tris: number) => void;
  onUpdateCustomAdjust: (slot: 'top' | 'bottom' | 'footwear', patch: Partial<CustomMeshAdjust>) => void;
  onError?: (msg: string) => void;
}

const FABRIC_PRESETS: {
  id: FabricPhysicsPreset;
  label: string;
  desc: string;
  gravity: number;
  stiffness: number;
  pattern: GarmentTextile['pattern'];
}[] = [
  { id: 'cotton', label: 'Cotton', desc: 'Balanced crisp drape', gravity: 1.0, stiffness: 0.55, pattern: 'solid_cotton' },
  { id: 'khadi', label: 'Khadi', desc: 'Handloom textured', gravity: 1.05, stiffness: 0.68, pattern: 'solid_cotton' },
  { id: 'silk', label: 'Silk', desc: 'Fluid flowing folds', gravity: 1.25, stiffness: 0.25, pattern: 'silk_sheen' },
  { id: 'linen', label: 'Linen', desc: 'Breezy soft drape', gravity: 1.0, stiffness: 0.48, pattern: 'stripes' },
  { id: 'denim', label: 'Denim', desc: 'Structured heavy', gravity: 0.9, stiffness: 0.85, pattern: 'denim' },
  { id: 'wool', label: 'Wool', desc: 'Warm thick knit', gravity: 1.15, stiffness: 0.72, pattern: 'solid_cotton' },
];

const SEWN_TOP_OPTIONS: { value: TopStyle; label: string }[] = [
  { value: 'sewn_kurta', label: 'Sewn Kurta (XPBD Physics Drape)' },
  { value: 'sewn_shirt', label: 'Sewn Collared Shirt (XPBD Physics)' },
  { value: 'sewn_tshirt', label: 'Sewn T-Shirt (XPBD Physics)' },
  { value: 'sewn_hoodie', label: 'Sewn Pullover Hoodie (XPBD Physics)' },
  { value: 'sewn_vest', label: 'Sewn Nehru Vest / Jacket (XPBD Physics)' },
  { value: 'sewn_apron', label: 'Sewn Chai-Wala Apron Top (XPBD Physics)' },
  { value: 'kurta_long', label: 'Classic Long Kurta' },
  { value: 'kurta_short', label: 'Classic Short Kurta' },
  { value: 'sherwani', label: 'Classic Sherwani Coat' },
  { value: 'nehru_jacket', label: 'Classic Nehru Jacket' },
  { value: 'saree_blouse', label: 'Saree Blouse' },
  { value: 'choli_blouse', label: 'Choli Blouse' },
  { value: 'tshirt', label: 'MakeHuman CC0 T-Shirt' },
  { value: 'mh_polo', label: 'MakeHuman CC0 Polo' },
  { value: 'mh_sweater', label: 'MakeHuman CC0 Sweater' },
  { value: 'none', label: 'None (Bare Torso)' },
];

const SEWN_BOTTOM_OPTIONS: { value: BottomStyle; label: string }[] = [
  { value: 'sewn_trousers', label: 'Sewn Trousers / Pajama (XPBD Physics)' },
  { value: 'sewn_skirt', label: 'Sewn Pleated Skirt / Lehenga (XPBD Physics)' },
  { value: 'sewn_dhoti_wrap', label: 'Sewn Dhoti / Lungi Wrap (XPBD Physics)' },
  { value: 'trousers', label: 'MakeHuman CC0 Trousers' },
  { value: 'salwar', label: 'MakeHuman CC0 Salwar' },
  { value: 'mh_long_skirt', label: 'MakeHuman CC0 Long Skirt' },
  { value: 'shorts', label: 'MakeHuman CC0 Shorts' },
  { value: 'pajama', label: 'Classic Kurta Pajama' },
  { value: 'churidar', label: 'Classic Churidar' },
  { value: 'jeans', label: 'Classic Jeans' },
  { value: 'dhoti', label: 'Classic Dhoti' },
  { value: 'lungi', label: 'Classic Lungi' },
  { value: 'saree_skirt', label: 'Classic Saree Skirt' },
  { value: 'none', label: 'None' },
];

const SEWN_DRAPE_OPTIONS: { value: DrapeStyle; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'sewn_apron_over', label: 'Sewn Chai-Wala Over-Apron (XPBD Physics)' },
  { value: 'sewn_dupatta', label: 'Sewn Dupatta Scarf (XPBD Physics)' },
  { value: 'sewn_shawl', label: 'Sewn Shawl / Stole (XPBD Physics)' },
  { value: 'sewn_gamcha', label: 'Sewn Gamcha Towel (XPBD Physics)' },
  { value: 'saree_pallu_pleated', label: 'Saree Pallu (Pinned Pleated)' },
  { value: 'saree_pallu_flowing', label: 'Saree Pallu (Open Flowing)' },
  { value: 'saree_pallu_front', label: 'Saree Pallu (Front / Seedha)' },
  { value: 'dupatta_shoulder', label: 'Classic Dupatta (Shoulder)' },
  { value: 'dupatta_neck', label: 'Classic Dupatta (Neck Loop)' },
  { value: 'gamcha_shoulder', label: 'Classic Gamcha' },
  { value: 'shawl', label: 'Classic Shawl' },
];

const FOOTWEAR_OPTIONS: { value: FootwearStyle; label: string }[] = [
  { value: 'barefoot', label: 'Barefoot (Anatomical Feet)' },
  { value: 'chappal', label: 'Kolhapuri Chappal' },
  { value: 'mojari', label: 'Mojari / Jutti Flats (CC0)' },
  { value: 'sneakers', label: 'Sneakers (CC0)' },
  { value: 'formal_shoes', label: 'Formal Oxfords (CC0)' },
  { value: 'boots', label: 'Ankle Boots (CC0)' },
  { value: 'sandals', label: 'T-Bar Sandals (CC0)' },
  { value: 'cloth_shoes', label: 'Strap Cloth Shoes (CC0)' },
];

export const WardrobeStudioPanel: React.FC<WardrobeStudioPanelProps> = ({
  spec,
  catalog,
  savedWardrobe,
  onChangeClothing,
  onChangeHair,
  onChangeSkin,
  onSaveToLibrary,
  onEquipSavedItem,
  onDeleteSavedItem,
  onImportSavedJson,
  onCustomAssetEquipped,
  onUpdateCustomAdjust,
  onError,
}) => {
  const [activeSlot, setActiveSlot] = useState<'top' | 'bottom' | 'drape' | 'footwear' | 'library'>('top');
  const [saveName, setSaveName] = useState('');
  const [saveMode, setSaveMode] = useState<SavedWardrobeItem['slot']>('full_outfit');

  const c = spec.clothing;
  const isSewnTop = c.top.startsWith('sewn_');
  const isSewnBottom = c.bottom.startsWith('sewn_');
  const isSewnDrape = c.drape.startsWith('sewn_');

  const activeTextileKey: 'top_textile' | 'bottom_textile' | 'drape_textile' =
    activeSlot === 'bottom' ? 'bottom_textile' : activeSlot === 'drape' ? 'drape_textile' : 'top_textile';
  const activeTextile = c[activeTextileKey];
  const activeGarmentStyle =
    activeSlot === 'bottom' ? c.bottom : activeSlot === 'drape' ? c.drape : c.top;

  const updateActiveTextile = (patch: Partial<GarmentTextile>) => {
    onChangeClothing({
      [activeTextileKey]: { ...activeTextile, ...patch },
    });
  };

  const applyFabricPreset = (presetId: FabricPhysicsPreset) => {
    const p = FABRIC_PRESETS.find((f) => f.id === presetId);
    if (!p) return;
    onChangeClothing({
      cloth_gravity: p.gravity,
      cloth_stiffness: p.stiffness,
      [activeTextileKey]: { ...activeTextile, fabric_preset: presetId, pattern: p.pattern },
    });
  };

  const handleSaveSubmit = () => {
    const cleaned =
      saveName.trim() ||
      `${c.top.replace('sewn_', '')}_${saveMode === 'full_outfit' ? 'Outfit' : saveMode}`;
    onSaveToLibrary(cleaned, saveMode);
    setSaveName('');
  };

  const handleExportItemJson = (item: SavedWardrobeItem) => {
    const blob = new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.name.replace(/\s+/g, '_')}.manas_wardrobe.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as SavedWardrobeItem;
      if (parsed && parsed.name && parsed.clothing) {
        onImportSavedJson(parsed);
      }
    } catch (err: any) {
      onError?.(`Invalid wardrobe JSON: ${err.message}`);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* Clear Dedicated Space: Top | Bottom | Drape | Accessories | Library */}
      <div className="grid grid-cols-5 gap-1 rounded-2xl border border-white/[0.10] bg-[#141417] p-1 text-[10px]">
        {(
          [
            { id: 'top', label: 'Top' },
            { id: 'bottom', label: 'Bottom' },
            { id: 'drape', label: 'Drape' },
            { id: 'footwear', label: 'Accessories' },
            { id: 'library', label: `Lib (${savedWardrobe.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSlot(tab.id)}
            className={`rounded-xl py-1.5 font-medium transition ${
              activeSlot === tab.id
                ? 'bg-white font-semibold text-black shadow-sm'
                : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SAVED WARDROBE LIBRARY TAB */}
      {activeSlot === 'library' && (
        <div className="space-y-2.5">
          <Section title="Save Current Design to Wardrobe Library" badge="Reusable" defaultOpen>
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="e.g. Chai-Wala Khadi Apron Outfit..."
              className="w-full rounded border border-white/[0.12] bg-[#09090b] px-2 py-1.5 text-[11px] text-white outline-none focus:border-white"
            />
            <PillGroup
              label="What to Save"
              value={saveMode}
              onChange={setSaveMode}
              options={[
                { value: 'full_outfit', label: 'Full Outfit' },
                { value: 'top', label: 'Top' },
                { value: 'bottom', label: 'Bottom' },
                { value: 'drape', label: 'Drape' },
              ]}
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleSaveSubmit}
                className="flex flex-1 items-center justify-center gap-1.5 rounded bg-white text-black py-1.5 text-[11px] font-semibold  hover:bg-zinc-200"
              >
                <BookmarkPlus className="h-3.5 w-3.5" /> Save with 3D Snapshot
              </button>
              <label className="flex cursor-pointer items-center gap-1 rounded border border-white/[0.12] bg-[#16161a] px-2.5 py-1.5 text-[10px] text-[#dce2ee] hover:border-white/[0.12]">
                <Upload className="h-3 w-3" /> Import
                <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
              </label>
            </div>
            <p className="text-[9px] text-[#98a1b2]">
              Saved outfits persist automatically and can dress whole NPC crowds inside <strong>Batch Crowd Factory</strong> (&ldquo;My Saved Wardrobe Library&rdquo;)!
            </p>
          </Section>

          <Section title={`Saved Outfits & Garments (${savedWardrobe.length})`} defaultOpen>
            {savedWardrobe.length === 0 ? (
              <div className="rounded border border-dashed border-white/[0.12] py-6 text-center text-[11px] text-[#8d95a5]">
                <FolderOpen className="mx-auto mb-1.5 h-5 w-5 opacity-50" />
                No saved garments yet. Design a physics-sewn outfit and click <strong>Save</strong> above!
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {savedWardrobe.map((item) => (
                  <div
                    key={item.name}
                    className="flex flex-col overflow-hidden rounded border border-white/[0.10] bg-[#141417]"
                  >
                    <div className="relative aspect-square w-full bg-[#141417]">
                      {item.thumbnail_b64 ? (
                        <img src={item.thumbnail_b64} alt={item.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[#555b66]">
                          <Shirt className="h-8 w-8" />
                        </div>
                      )}
                      <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[8px] font-semibold uppercase text-zinc-200">
                        {item.slot.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="space-y-1.5 p-1.5">
                      <div className="truncate text-[11px] font-medium text-[#eef1f6]" title={item.name}>
                        {item.name}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEquipSavedItem(item)}
                          className="flex-1 rounded bg-white text-black py-1 text-[10px] font-semibold  hover:bg-zinc-200"
                        >
                          Equip
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportItemJson(item)}
                          title="Export JSON"
                          className="rounded border border-white/[0.12] bg-[#18181b] p-1 text-[#bbb] hover:text-white"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedItem(item.name)}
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
        </div>
      )}

      {/* TOP / BOTTOM / DRAPE STUDIO */}
      {(activeSlot === 'top' || activeSlot === 'bottom' || activeSlot === 'drape') && (
        <>
          <Section
            title={
              activeSlot === 'top'
                ? 'Top Pattern & Physics Sewing'
                : activeSlot === 'bottom'
                  ? 'Bottom Pattern & Physics Sewing'
                  : 'Drape / Over-Apron Sewing'
            }
            badge={
              (activeSlot === 'top' && isSewnTop) ||
              (activeSlot === 'bottom' && isSewnBottom) ||
              (activeSlot === 'drape' && isSewnDrape)
                ? 'XPBD Cloth Sim'
                : 'Classic'
            }
            defaultOpen
          >
            {activeSlot === 'top' && c.top_custom_mhclo?.startsWith('pattern_') && (
              <div className="mb-1.5 flex items-center justify-between rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1.5 text-[10px] text-emerald-200">
                <span>
                  Baked 2D Sewn Top: <b className="text-white">{c.top_custom_mhclo.replace(/^pattern_/, '').replace(/_\d+$/, '')}</b>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeClothing({
                      top_custom_mhclo: null,
                      top_textile: { ...c.top_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                    })
                  }
                  className="rounded border border-emerald-500/40 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-900/60"
                >
                  Clear
                </button>
              </div>
            )}
            {activeSlot === 'bottom' && c.bottom_custom_mhclo?.startsWith('pattern_') && (
              <div className="mb-1.5 flex items-center justify-between rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1.5 text-[10px] text-emerald-200">
                <span>
                  Baked 2D Sewn Bottom: <b className="text-white">{c.bottom_custom_mhclo.replace(/^pattern_/, '').replace(/_\d+$/, '')}</b>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeClothing({
                      bottom_custom_mhclo: null,
                      bottom_textile: { ...c.bottom_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                    })
                  }
                  className="rounded border border-emerald-500/40 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-900/60"
                >
                  Clear
                </button>
              </div>
            )}
            {activeSlot === 'drape' && c.drape_custom_mhclo?.startsWith('pattern_') && (
              <div className="mb-1.5 flex items-center justify-between rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1.5 text-[10px] text-emerald-200">
                <span>
                  Baked 2D Sewn Drape: <b className="text-white">{c.drape_custom_mhclo.replace(/^pattern_/, '').replace(/_\d+$/, '')}</b>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeClothing({
                      drape_custom_mhclo: null,
                      drape_textile: { ...c.drape_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                    })
                  }
                  className="rounded border border-emerald-500/40 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-900/60"
                >
                  Clear
                </button>
              </div>
            )}

            {activeSlot === 'top' && (
              <SelectRow
                label="Top Pattern"
                value={c.top}
                options={SEWN_TOP_OPTIONS}
                onChange={(v) =>
                  onChangeClothing({
                    top: v,
                    top_custom_mhclo: null,
                    top_textile: { ...c.top_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                  })
                }
              />
            )}

            {activeSlot === 'bottom' && (
              <SelectRow
                label="Bottom Pattern"
                value={c.bottom}
                options={SEWN_BOTTOM_OPTIONS}
                onChange={(v) =>
                  onChangeClothing({
                    bottom: v,
                    bottom_custom_mhclo: null,
                    bottom_textile: { ...c.bottom_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                  })
                }
              />
            )}

            {activeSlot === 'drape' && (
              <SelectRow
                label="Drape Pattern"
                value={c.drape}
                options={SEWN_DRAPE_OPTIONS}
                onChange={(v) =>
                  onChangeClothing({
                    drape: v,
                    drape_custom_mhclo: null,
                    drape_textile: { ...c.drape_textile, pattern_trim_b64: null, pattern_normal_b64: null },
                  })
                }
              />
            )}

            <button
              type="button"
              onClick={() => setActiveSlot('library')}
              className="flex w-full items-center justify-center gap-1 rounded border border-emerald-500/50 bg-emerald-950/40 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/50"
            >
              <BookmarkPlus className="h-3 w-3" /> Save to Wardrobe Library ({savedWardrobe.length})
            </button>
          </Section>

          {/* Fabric Physics Sewing Controls */}
          <Section title="Physics Cloth Sewing & Fabric Drape" badge="Auto k-NN Weights" defaultOpen>
            <div className="grid grid-cols-3 gap-1">
              {FABRIC_PRESETS.map((fp) => {
                const active = (activeTextile.fabric_preset || 'cotton') === fp.id;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => applyFabricPreset(fp.id)}
                    className={`rounded border px-1.5 py-1 text-left transition ${
                      active
                        ? 'border-white bg-white/20 text-white'
                        : 'border-white/[0.10] bg-[#22242a] text-[#c2c8d4] hover:border-[#636a78]'
                    }`}
                  >
                    <div className="text-[10px] font-semibold">{fp.label}</div>
                    <div className="truncate text-[8px] text-[#8d95a5]">{fp.desc}</div>
                  </button>
                );
              })}
            </div>

            <SliderRow
              label="Gravity Drape Pull"
              value={c.cloth_gravity ?? 1.0}
              min={0.3}
              max={2.0}
              step={0.05}
              onChange={(v) => onChangeClothing({ cloth_gravity: v })}
            />
            <SliderRow
              label="Fabric Stiffness"
              value={c.cloth_stiffness ?? 0.55}
              min={0.1}
              max={0.95}
              step={0.05}
              leftHint="Silky"
              rightHint="Crisp"
              onChange={(v) => onChangeClothing({ cloth_stiffness: v })}
            />
            <SliderRow
              label="Sewing Sim Steps"
              value={c.cloth_sim_steps ?? 34}
              min={16}
              max={64}
              step={2}
              onChange={(v) => onChangeClothing({ cloth_sim_steps: v })}
            />

            {/* Pattern Tailoring Cut Sliders */}
            <div className="space-y-2 border-t border-white/[0.10] pt-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-[#d2d8e3]">
                <Scissors className="h-3 w-3 text-white" /> Pattern Tailoring & Fit
              </div>
              {activeSlot === 'top' && (
                <>
                  <SelectRow
                    label="Neckline"
                    value={c.top_neckline}
                    options={[
                      { value: 'mandarin_collar', label: 'Mandarin Collar' },
                      { value: 'round', label: 'Round Neck' },
                      { value: 'v_neck', label: 'V-Neck' },
                      { value: 'scoop', label: 'Scoop Neck' },
                      { value: 'boat_neck', label: 'Boat Neck' },
                      { value: 'collared_open', label: 'Open Collar' },
                    ] as { value: NecklineStyle; label: string }[]}
                    onChange={(v) => onChangeClothing({ top_neckline: v })}
                  />
                  <SliderRow label="Hem Length" value={c.top_hem_length} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ top_hem_length: v })} />
                  <SliderRow label="Sleeve Length" value={c.top_sleeve_length} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ top_sleeve_length: v })} />
                  <SliderRow label="Ease / Looseness" value={c.top_ease} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ top_ease: v })} />
                  <SliderRow label="Waist Cinch" value={c.top_waist_cinch ?? 0.15} min={-0.3} max={0.6} step={0.02} onChange={(v) => onChangeClothing({ top_waist_cinch: v })} />
                  <SliderRow label="Side Slit Height" value={c.top_side_slit ?? 0.25} min={0.0} max={0.75} step={0.02} onChange={(v) => onChangeClothing({ top_side_slit: v })} />
                  <SliderRow label="Hem Flare" value={c.top_flare} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ top_flare: v })} />
                  <SliderRow label="Cuff Flare" value={c.top_cuff_flare ?? 0.08} min={0.0} max={0.5} step={0.02} onChange={(v) => onChangeClothing({ top_cuff_flare: v })} />
                  <SliderRow label="Neckline Depth" value={c.top_neck_depth} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ top_neck_depth: v })} />
                </>
              )}
              {activeSlot === 'bottom' && (
                <>
                  <SliderRow label="Bottom Length" value={c.bottom_length} min={0.2} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ bottom_length: v })} />
                  <SliderRow label="Leg Ease / Volume" value={c.bottom_ease} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ bottom_ease: v })} />
                  <SliderRow label="Waist Rise" value={c.bottom_waist_rise} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ bottom_waist_rise: v })} />
                  <SliderRow label="Pleat Depth" value={c.bottom_pleat_depth} min={0.0} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ bottom_pleat_depth: v })} />
                </>
              )}
              {activeSlot === 'drape' && (
                <>
                  <SliderRow label="Drape Width" value={c.drape_width} min={0.2} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ drape_width: v })} />
                  <SliderRow label="Drop Length" value={c.drape_length} min={0.2} max={1.0} step={0.02} onChange={(v) => onChangeClothing({ drape_length: v })} />
                </>
              )}
            </div>
          </Section>

          {/* 2D UV Unwrap & Paint Canvas */}
          <Section title="2D UV Unwrap, Paint & Decal Placer" badge="Interactive" defaultOpen>
            <UVPatternCanvas
              slot={activeSlot}
              garmentStyle={activeGarmentStyle}
              textile={activeTextile}
              onChange={updateActiveTextile}
            />
          </Section>

          {/* Full Textile, Pattern, Custom Texture & Clip-Art Studio */}
          <Section title="Fabric Pattern, Custom Texture & Decals" defaultOpen>
            <TextileDecalStudio
              label={activeSlot === 'top' ? 'Top' : activeSlot === 'bottom' ? 'Bottom' : 'Drape'}
              textile={activeTextile}
              catalog={catalog}
              onChange={updateActiveTextile}
            />
          </Section>
        </>
      )}

      {/* UNIFIED ACCESSORIES TAB (Footwear, Headwear, Eyewear, Bindi, Hair Accessories & Custom 3D Importer) */}
      {activeSlot === 'footwear' && (
        <div className="space-y-3.5">
          <Section title="Footwear & Shoes" badge="Feet" defaultOpen>
            {c.footwear_custom_mhclo?.startsWith('pattern_') && (
              <div className="mb-1.5 flex items-center justify-between rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1.5 text-[10px] text-emerald-200">
                <span>
                  Baked 2D Pattern Footwear: <b className="text-white">{c.footwear_custom_mhclo.replace(/^pattern_/, '').replace(/_\d+$/, '')}</b>
                </span>
                <button
                  type="button"
                  onClick={() => onChangeClothing({ footwear_custom_mhclo: null })}
                  className="rounded border border-emerald-500/40 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-900/60"
                >
                  Clear
                </button>
              </div>
            )}
            <SelectRow
              label="Footwear"
              value={c.footwear}
              options={FOOTWEAR_OPTIONS}
              onChange={(v) => onChangeClothing({ footwear: v, footwear_custom_mhclo: null })}
            />
            {c.footwear !== 'barefoot' && (
              <>
                <ColorRow
                  label="Shoe Color"
                  value={c.footwear_color}
                  swatches={['#4a3222', '#1d1d20', '#8b4513', '#c48f4a', '#d9d9d9', '#7f1d1d']}
                  onChange={(v) => onChangeClothing({ footwear_color: v })}
                />
                <ColorRow
                  label="Sole / Trim"
                  value={c.footwear_accent || '#e8e4dc'}
                  swatches={['#f0ece2', '#e8c45e', '#1c1c1e', '#8b5a2b', '#d94832']}
                  onChange={(v) => onChangeClothing({ footwear_accent: v })}
                />
                <SimpleTextureSlot
                  title="Custom Footwear Texture"
                  imageB64={c.footwear_custom_texture_b64}
                  blend={c.footwear_custom_texture_blend ?? 0.92}
                  scale={c.footwear_custom_texture_scale ?? 1.0}
                  showScale
                  onUpload={(b64) => onChangeClothing({ footwear_custom_texture_b64: b64 })}
                  onClear={() => onChangeClothing({ footwear_custom_texture_b64: null })}
                  onBlendChange={(v) => onChangeClothing({ footwear_custom_texture_blend: v })}
                  onScaleChange={(v) => onChangeClothing({ footwear_custom_texture_scale: v })}
                />
              </>
            )}
          </Section>

          {onChangeHair && (
            <Section title="Headwear & Hair Accessories" badge="Head" defaultOpen>
              {spec.hair.headwear_custom_mhclo?.startsWith('pattern_') && (
                <div className="mb-1.5 flex items-center justify-between rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1.5 text-[10px] text-emerald-200">
                  <span>
                    Baked 2D Pattern Headgear: <b className="text-white">{spec.hair.headwear_custom_mhclo.replace(/^pattern_/, '').replace(/_\d+$/, '')}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeHair({ headwear_custom_mhclo: null })}
                    className="rounded border border-emerald-500/40 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-900/60"
                  >
                    Clear
                  </button>
                </div>
              )}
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
                onChange={(v) => onChangeHair({ headwear: v as any, headwear_custom_mhclo: null })}
              />
              {spec.hair.headwear !== 'none' && (
                <>
                  <ColorRow label="Main Fabric" value={spec.hair.headwear_color} swatches={['#d95b26', '#1d3557', '#a3162b', '#f2c14e', '#f4efe4', '#161618']} onChange={(v) => onChangeHair({ headwear_color: v })} />
                  <ColorRow label="Inner Trim" value={spec.hair.headwear_accent} swatches={['#f2c94c', '#1d2b44', '#f4efe4', '#a3162b', '#141414']} onChange={(v) => onChangeHair({ headwear_accent: v })} />
                </>
              )}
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
                onChange={(v) => onChangeHair({ accessory: v as any })}
              />
            </Section>
          )}

          {onChangeSkin && (
            <Section title="Eyewear & Forehead Marks" badge="Face" defaultOpen>
              <SelectRow
                label="Glasses / Eyewear"
                value={spec.skin.glasses}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'round', label: 'Round Frames' },
                  { value: 'rectangular', label: 'Rectangular Frames' },
                  { value: 'aviator', label: 'Aviator Frames' },
                ]}
                onChange={(v) => onChangeSkin({ glasses: v as any })}
              />
              {spec.skin.glasses !== 'none' && (
                <ColorRow
                  label="Frame Color"
                  value={spec.skin.glasses_color}
                  swatches={['#1c1c20', '#5c3a21', '#b59445', '#9ca3af', '#7f1d1d']}
                  onChange={(v) => onChangeSkin({ glasses_color: v })}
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
                onChange={(v) => onChangeSkin({ bindi: v as any })}
              />
            </Section>
          )}

          <EffortlessAssetImporter
            spec={spec}
            onEquipped={onCustomAssetEquipped}
            onUpdateAdjust={onUpdateCustomAdjust}
            onError={(m) => onError?.(m)}
          />
        </div>
      )}
    </div>
  );
};
