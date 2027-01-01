import React, { useState } from 'react';
import { Upload, Shuffle, ImagePlus, SlidersHorizontal, Sparkles, Camera, Trash2 } from 'lucide-react';
import type { CharacterSpec, FaceTextureOverlay, RandomizeFilters, SavedWardrobeItem } from '../types';
import { uploadCustomMeshFile } from '../api';
import { PillGroup, Section, SelectRow, SliderRow, ToggleRow } from './Controls';

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// =========================================================================
// 1. Smart Filtered Character Randomizer Panel (User-Made Wardrobe Only by Default!)
// =========================================================================
interface SmartRandomizerPanelProps {
  filters: RandomizeFilters;
  savedWardrobe?: SavedWardrobeItem[];
  onChange: (patch: Partial<RandomizeFilters>) => void;
  onRun: () => void;
  busy?: boolean;
}

export const SmartRandomizerPanel: React.FC<SmartRandomizerPanelProps> = ({
  filters,
  savedWardrobe = [],
  onChange,
  onRun,
  busy,
}) => {
  const clothingSource = filters.clothing_source ?? 'saved_only';
  const selectedNames = filters.saved_wardrobe_names || [];

  const toggleSavedName = (name: string) => {
    const next = selectedNames.includes(name)
      ? selectedNames.filter((n) => n !== name)
      : [...selectedNames, name];
    onChange({ saved_wardrobe_names: next });
  };

  return (
    <Section title="Smart Filtered Randomizer" badge="Custom Clothes Only" defaultOpen>
      <p className="text-[10px] leading-relaxed text-[#9ea4ae]">
        Check what to randomize and uncheck what to <strong>lock/keep</strong>. By default, Randomize{' '}
        <strong>never adds procedural clothing</strong> — only outfits you created &amp; saved in your Wardrobe Library!
      </p>

      <PillGroup
        label="Gender Filter"
        value={filters.gender_mode}
        options={[
          { value: 'any', label: 'Any' },
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
          { value: 'keep', label: 'Keep' },
        ]}
        onChange={(v) => onChange({ gender_mode: v as any })}
      />

      <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[10px]">
        {[
          { k: 'randomize_body', label: 'Body Shape' },
          { k: 'randomize_face', label: 'Face Geometry' },
          { k: 'randomize_skin', label: 'Skin & Eyes' },
          { k: 'randomize_hair', label: 'Hairstyle' },
          { k: 'randomize_clothing', label: 'Clothing' },
          { k: 'randomize_footwear', label: 'Footwear' },
        ].map((item) => (
          <label
            key={item.k}
            className="flex cursor-pointer items-center gap-1.5 rounded border border-white/[0.10] bg-[#09090b] px-2 py-1 text-[#dce0e8] hover:border-white/[0.12]"
          >
            <input
              type="checkbox"
              checked={Boolean((filters as any)[item.k])}
              onChange={(e) => onChange({ [item.k]: e.target.checked } as any)}
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-1.5 pt-0.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-[9px] text-[#9ea4ae]">Beard</span>
          <select
            value={filters.facial_hair_mode}
            onChange={(e) => onChange({ facial_hair_mode: e.target.value as any })}
            className="w-full rounded border border-white/[0.10] bg-[#09090b] px-1.5 py-1 text-[10px] text-[#e8eaed]"
          >
            <option value="auto">Auto</option>
            <option value="exclude">Exclude</option>
            <option value="keep">Keep</option>
          </select>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[9px] text-[#9ea4ae]">Headwear</span>
          <select
            value={filters.headwear_mode}
            onChange={(e) => onChange({ headwear_mode: e.target.value as any })}
            className="w-full rounded border border-white/[0.10] bg-[#09090b] px-1.5 py-1 text-[10px] text-[#e8eaed]"
          >
            <option value="exclude">Exclude</option>
            <option value="allow">Allow</option>
            <option value="keep">Keep</option>
          </select>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[9px] text-[#9ea4ae]">Glasses</span>
          <select
            value={filters.glasses_mode}
            onChange={(e) => onChange({ glasses_mode: e.target.value as any })}
            className="w-full rounded border border-white/[0.10] bg-[#09090b] px-1.5 py-1 text-[10px] text-[#e8eaed]"
          >
            <option value="allow">Allow</option>
            <option value="exclude">Exclude</option>
            <option value="keep">Keep</option>
          </select>
        </div>
      </div>

      <SliderRow label="Min Age" value={filters.age_min} min={0.1} max={0.95} step={0.02} onChange={(v) => onChange({ age_min: v })} />
      <SliderRow label="Max Age" value={filters.age_max} min={0.15} max={1.0} step={0.02} onChange={(v) => onChange({ age_max: v })} />
      <SliderRow label="Skin Tone Min" value={filters.melanin_min} min={0} max={1} step={0.02} onChange={(v) => onChange({ melanin_min: v })} />
      <SliderRow label="Skin Tone Max" value={filters.melanin_max} min={0} max={1} step={0.02} onChange={(v) => onChange({ melanin_max: v })} />

      {filters.randomize_clothing && (
        <div className="space-y-1.5 rounded-xl border border-white/[0.09] bg-[#141417] p-2.5">
          <SelectRow
            label="Clothing Source"
            value={clothingSource}
            options={[
              { value: 'saved_only', label: `My Saved Wardrobe Only (${savedWardrobe.length})` },
              { value: 'keep', label: 'Keep Current Outfit (No Changes)' },
              { value: 'procedural', label: 'Built-In Procedural Outfits' },
            ]}
            onChange={(v) => onChange({ clothing_source: v as any })}
          />
          {clothingSource === 'saved_only' && (
            savedWardrobe.length === 0 ? (
              <p className="text-[9.5px] leading-snug text-zinc-400">
                No saved outfits yet — randomizing keeps characters undressed (with modesty cover) instead of adding procedural clothes. Save your custom designs in <strong>Wardrobe Studio → Library</strong>!
              </p>
            ) : (
              <div className="space-y-1">
                <div className="text-[9px] text-zinc-400">
                  Pick specific saved outfits (leave all unchecked to pick from all {savedWardrobe.length}):
                </div>
                <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                  {savedWardrobe.map((item) => {
                    const active = selectedNames.includes(item.name);
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => toggleSavedName(item.name)}
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${
                          active
                            ? 'bg-white font-semibold text-black'
                            : 'border border-white/[0.12] bg-[#09090b] text-zinc-300 hover:border-white/30'
                        }`}
                      >
                        {item.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          )}
          {clothingSource === 'procedural' && (
            <SelectRow
              label="Procedural Theme"
              value={filters.wardrobe_theme}
              options={[
                { value: 'mixed', label: 'Mixed Styles' },
                { value: 'urban_modern', label: 'Modern Everyday' },
                { value: 'traditional_everyday', label: 'Traditional Daily' },
                { value: 'festive', label: 'Festive / Formal' },
                { value: 'casual_rural', label: 'Relaxed Casual' },
              ]}
              onChange={(v) => onChange({ wardrobe_theme: v as any })}
            />
          )}
        </div>
      )}

      <button
        onClick={onRun}
        disabled={busy}
        className="flex w-full items-center justify-center gap-1.5 rounded bg-white py-2 text-[11px] font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
      >
        <Shuffle className="h-3.5 w-3.5" />
        Randomize With Filters
      </button>
    </Section>
  );
};

// =========================================================================
// 2. Face Photo / Face Texture Alignment Studio (Requirement #8)
// =========================================================================
interface FacePhotoOverlayPanelProps {
  overlay: FaceTextureOverlay;
  onChange: (patch: Partial<FaceTextureOverlay>) => void;
  onZoomFace: () => void;
}

export const FacePhotoOverlayPanel: React.FC<FacePhotoOverlayPanelProps> = ({
  overlay,
  onChange,
  onZoomFace,
}) => {
  const handleUploadFace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const b64 = await fileToDataUrl(file);
    onChange({ image_b64: b64, blend: 0.92 });
    onZoomFace();
    e.target.value = '';
  };

  return (
    <Section title="Import Face Photo / Face Texture" defaultOpen>
      <p className="text-[10px] leading-relaxed text-[#9ea4ae]">
        Upload any front-facing portrait photo or painted face texture. Manas projects it directly onto the 3D face UV with feathered skin blending!
      </p>
      <div className="flex gap-1.5">
        <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-white/[0.12] bg-[#09090b] py-2 text-[11px] text-[#dce2ec] hover:border-white hover:text-white">
          <Upload className="h-3.5 w-3.5 text-white" />
          {overlay.image_b64 ? 'Replace Face Image' : 'Upload Face Photo (PNG/JPG)'}
          <input type="file" accept="image/*" onChange={handleUploadFace} className="hidden" />
        </label>
        <button
          onClick={onZoomFace}
          title="Zoom Camera to Face"
          className="rounded border border-white/[0.12] bg-[#2a2c31] px-2.5 text-[#ddd] hover:bg-[#27272a]"
        >
          <Camera className="h-3.5 w-3.5" />
        </button>
        {overlay.image_b64 && (
          <button
            onClick={() => onChange({ image_b64: null })}
            title="Remove Face Photo"
            className="rounded border border-white/[0.12] bg-[#2a2c31] px-2 text-rose-400 hover:bg-rose-950/60"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {overlay.image_b64 && (
        <div className="space-y-1.5 pt-1">
          <SliderRow label="Horizontal Shift (X)" value={overlay.offset_x} min={-0.4} max={0.4} step={0.01} onChange={(v) => onChange({ offset_x: v })} />
          <SliderRow label="Vertical Shift (Y)" value={overlay.offset_y} min={-0.4} max={0.4} step={0.01} onChange={(v) => onChange({ offset_y: v })} />
          <SliderRow label="Width Scale" value={overlay.scale_x} min={0.4} max={2.0} step={0.02} onChange={(v) => onChange({ scale_x: v })} />
          <SliderRow label="Height Scale" value={overlay.scale_y} min={0.4} max={2.0} step={0.02} onChange={(v) => onChange({ scale_y: v })} />
          <SliderRow label="Rotation (°)" value={overlay.rotation_deg} min={-35} max={35} step={1} onChange={(v) => onChange({ rotation_deg: v })} />
          <SliderRow label="Opacity / Blend" value={overlay.blend} min={0} max={1} step={0.02} onChange={(v) => onChange({ blend: v })} />
          <SliderRow label="Edge Feather" value={overlay.feather} min={0.05} max={0.7} step={0.02} onChange={(v) => onChange({ feather: v })} />
          <ToggleRow label="Auto-Match Surrounding Skin Tone" checked={overlay.match_skin_tone} onChange={(v) => onChange({ match_skin_tone: v })} />
        </div>
      )}
    </Section>
  );
};

// =========================================================================
// 3. Universal Simple Texture Slot Uploader (Skin, Eyes, Hair, Headwear, Footwear)
// =========================================================================
interface SimpleTextureSlotProps {
  title: string;
  imageB64?: string | null;
  blend?: number;
  scale?: number;
  showScale?: boolean;
  onUpload: (b64: string) => void;
  onClear: () => void;
  onBlendChange?: (v: number) => void;
  onScaleChange?: (v: number) => void;
}

export const SimpleTextureSlot: React.FC<SimpleTextureSlotProps> = ({
  title,
  imageB64,
  blend = 0.9,
  scale = 1.0,
  showScale = false,
  onUpload,
  onClear,
  onBlendChange,
  onScaleChange,
}) => {
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    onUpload(await fileToDataUrl(f));
    e.target.value = '';
  };

  return (
    <div className="space-y-1.5 rounded border border-white/[0.10] bg-[#212328] p-2">
      <div className="flex items-center justify-between text-[10px]">
        <span className="flex items-center gap-1 font-medium text-[#cfd5df]">
          <ImagePlus className="h-3 w-3 text-sky-400" /> {title}
        </span>
        {imageB64 && (
          <button onClick={onClear} className="text-[10px] text-rose-400 hover:text-rose-300">
            Clear
          </button>
        )}
      </div>
      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-white/[0.12] bg-[#09090b] py-1.5 text-[10px] text-[#c5ccd6] hover:border-sky-400 hover:text-white">
        <Upload className="h-3 w-3 text-sky-400" />
        {imageB64 ? 'Replace Texture (PNG/JPG)' : 'Upload Custom Texture (PNG/JPG)'}
        <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
      </label>
      {imageB64 && onBlendChange && (
        <SliderRow label="Texture Blend" value={blend} min={0} max={1} step={0.02} onChange={onBlendChange} />
      )}
      {imageB64 && showScale && onScaleChange && (
        <SliderRow label="Tile Scale" value={scale} min={0.25} max={6} step={0.1} onChange={onScaleChange} />
      )}
    </div>
  );
};

// =========================================================================
// 4. Effortless 1-File Custom Clothes, Shoes, Hair & Hat Importer (Requirement #5)
// =========================================================================
interface EffortlessAssetImporterProps {
  spec: CharacterSpec;
  onEquipped: (category: string, assetId: string, label: string, kind: string, tris: number) => void;
  onUpdateAdjust: (category: 'top' | 'bottom' | 'footwear', patch: { scale?: number; offset_y?: number; offset_z?: number; auto_conform?: boolean }) => void;
  onError: (msg: string) => void;
}

export const EffortlessAssetImporter: React.FC<EffortlessAssetImporterProps> = ({
  spec,
  onEquipped,
  onUpdateAdjust,
  onError,
}) => {
  const [slot, setSlot] = useState<'top' | 'bottom' | 'footwear' | 'headwear' | 'hair'>('top');
  const [label, setLabel] = useState('');
  const [uploading, setUploading] = useState(false);

  const handleFileDrop = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const cleanLabel = label.trim() || file.name.replace(/\.[^.]+$/, '');
      const res = await uploadCustomMeshFile(file, slot, cleanLabel);
      onEquipped(slot, res.asset_id, res.label, res.kind, res.tris);
      setLabel('');
    } catch (err: any) {
      onError(err.message || 'Import failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const activeCustomId =
    slot === 'top'
      ? spec.clothing.top_custom_mhclo
      : slot === 'bottom'
      ? spec.clothing.bottom_custom_mhclo
      : slot === 'footwear'
      ? spec.clothing.footwear_custom_mhclo
      : null;

  const activeAdj =
    slot === 'top'
      ? spec.clothing.top_custom_adjust || { scale: 1, offset_y: 0, offset_z: 0, auto_conform: true }
      : slot === 'bottom'
      ? spec.clothing.bottom_custom_adjust || { scale: 1, offset_y: 0, offset_z: 0, auto_conform: true }
      : spec.clothing.footwear_custom_adjust || { scale: 1, offset_y: 0, offset_z: 0, auto_conform: false };

  return (
    <Section title="Effortless 1-Click Custom 3D Importer" defaultOpen>
      <p className="text-[10px] leading-relaxed text-[#9ea4ae]">
        Drop <strong>ANY single `.obj`, `.glb`, `.gltf`</strong> (modeled in Blender or downloaded anywhere) OR a{' '}
        <strong>MakeHuman `.zip`</strong>. Manas auto-scales, auto-aligns, and <strong>auto-rigs</strong> it to your character!
      </p>

      <SelectRow
        label="Equip Slot"
        value={slot}
        options={[
          { value: 'top', label: 'Top (Shirt / Jacket / Dress)' },
          { value: 'bottom', label: 'Bottom (Pants / Skirt)' },
          { value: 'footwear', label: 'Footwear (Shoes / Boots)' },
          { value: 'headwear', label: 'Headwear (Hat / Helmet)' },
          { value: 'hair', label: 'Hairstyle' },
        ]}
        onChange={(v) => setSlot(v as any)}
      />

      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Optional Name (e.g. Leather Jacket)"
        className="w-full rounded border border-white/[0.12] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
      />

      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded border-2 border-dashed border-emerald-500/60 bg-[#182620] px-3 py-4 text-center text-[11px] text-emerald-200 hover:border-emerald-400 hover:bg-[#1e3129]">
        <Sparkles className="h-5 w-5 text-white" />
        <span className="font-semibold">
          {uploading ? 'Auto-Fitting & Auto-Rigging...' : 'Choose .OBJ / .GLB / .GLTF / MakeHuman .ZIP'}
        </span>
        <span className="text-[9px] text-zinc-200/75">
          Single file — no manual rigging or .mhclo required!
        </span>
        <input type="file" accept=".obj,.glb,.gltf,.zip" onChange={handleFileDrop} className="hidden" />
      </label>

      {activeCustomId && (slot === 'top' || slot === 'bottom' || slot === 'footwear') && (
        <div className="space-y-1.5 rounded border border-white/[0.10] bg-[#1d1f24] p-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-zinc-200">
            <SlidersHorizontal className="h-3 w-3" /> Fine-Tune Fitted Custom {slot.toUpperCase()}
          </div>
          <SliderRow
            label="Scale"
            value={activeAdj.scale}
            min={0.4}
            max={2.2}
            step={0.02}
            onChange={(v) => onUpdateAdjust(slot, { scale: v })}
          />
          <SliderRow
            label="Height Offset (Y)"
            value={activeAdj.offset_y}
            min={-0.35}
            max={0.35}
            step={0.01}
            onChange={(v) => onUpdateAdjust(slot, { offset_y: v })}
          />
          <SliderRow
            label="Depth Offset (Z)"
            value={activeAdj.offset_z}
            min={-0.2}
            max={0.2}
            step={0.01}
            onChange={(v) => onUpdateAdjust(slot, { offset_z: v })}
          />
          <ToggleRow
            label="Auto-Conform Outside Skin"
            checked={activeAdj.auto_conform}
            onChange={(v) => onUpdateAdjust(slot, { auto_conform: v })}
          />
        </div>
      )}
    </Section>
  );
};
