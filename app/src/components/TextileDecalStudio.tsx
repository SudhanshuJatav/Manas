import React, { useState } from 'react';
import { ImagePlus, Sparkles, Trash2, Upload, Sticker } from 'lucide-react';
import type { AssetsCatalog, GarmentDecal, GarmentTextile, TextilePattern } from '../types';
import { ColorRow, SelectRow, SliderRow, ToggleRow } from './Controls';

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

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface TextileDecalStudioProps {
  label: string;
  textile: GarmentTextile;
  catalog: AssetsCatalog | null;
  onChange: (patch: Partial<GarmentTextile>) => void;
}

export const TextileDecalStudio: React.FC<TextileDecalStudioProps> = ({
  label,
  textile,
  catalog,
  onChange,
}) => {
  const [selectedClipart, setSelectedClipart] = useState('mandala');
  const decals = textile.decals || [];
  const cliparts = catalog?.cliparts || [
    { id: 'mandala', label: 'Mandala Medallion' },
    { id: 'lotus', label: 'Lotus (Padma)' },
    { id: 'paisley', label: 'Paisley (Kairi)' },
    { id: 'peacock', label: 'Peacock Feather' },
    { id: 'sunburst', label: 'Surya Sunburst' },
    { id: 'diamond_motif', label: 'Ikat Diamond' },
    { id: 'floral_crest', label: 'Floral Rosette' },
    { id: 'temple_border', label: 'Temple Trim Band' },
    { id: 'pocket_emblem', label: 'Pocket Shield' },
    { id: 'abstract_waves', label: 'Graphic Waves' },
    { id: 'star_compass', label: '8-Point Star' },
    { id: 'lightning_bolt', label: 'Streetwear Bolt' },
  ];

  const handleUploadTexture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const b64 = await fileToDataUrl(file);
    onChange({
      custom_texture_b64: b64,
      custom_texture_scale: textile.custom_texture_scale ?? 1.0,
      custom_texture_blend: 0.92,
    });
    e.target.value = '';
  };

  const handleAddBuiltInClipart = () => {
    const next: GarmentDecal = {
      id: `decal_${Date.now()}`,
      clipart: selectedClipart,
      x: 0.5,
      y: 0.34,
      scale: 0.24,
      rotation_deg: 0,
      opacity: 0.95,
      tint_color: textile.accent_color || '#f2c94c',
      tile: false,
    };
    onChange({ decals: [...decals, next] });
  };

  const handleUploadSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const b64 = await fileToDataUrl(file);
    const next: GarmentDecal = {
      id: `sticker_${Date.now()}`,
      clipart: 'custom',
      custom_image_b64: b64,
      x: 0.5,
      y: 0.34,
      scale: 0.25,
      rotation_deg: 0,
      opacity: 1.0,
      tint_color: '#ffffff',
      tile: false,
    };
    onChange({ decals: [...decals, next] });
    e.target.value = '';
  };

  const updateDecal = (id: string, patch: Partial<GarmentDecal>) => {
    onChange({
      decals: decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });
  };

  const removeDecal = (id: string) => {
    onChange({ decals: decals.filter((d) => d.id !== id) });
  };

  return (
    <div className="space-y-3">
      {/* Procedural Base Pattern & Colors */}
      <div className="space-y-2 rounded border border-white/[0.10] bg-[#24262a] p-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9ea4ae]">
          {label} Base Fabric
        </div>
        <SelectRow
          label="Pattern"
          value={textile.pattern}
          options={TEXTILE_PATTERNS}
          onChange={(v) => onChange({ pattern: v as TextilePattern })}
        />
        <ColorRow
          label="Primary Color"
          value={textile.primary_color}
          swatches={FABRIC_SWATCHES}
          onChange={(v) => onChange({ primary_color: v })}
        />
        <ColorRow
          label="Border / Accent"
          value={textile.accent_color}
          swatches={ACCENT_SWATCHES}
          onChange={(v) => onChange({ accent_color: v })}
        />
        <SliderRow
          label="Pattern Scale"
          value={textile.pattern_scale}
          min={0.25}
          max={4.0}
          step={0.05}
          onChange={(v) => onChange({ pattern_scale: v })}
        />
        {textile.pattern === 'zari_border' && (
          <SliderRow
            label="Zari Border Width"
            value={textile.border_width}
            min={0.03}
            max={0.38}
            step={0.01}
            onChange={(v) => onChange({ border_width: v })}
          />
        )}
        <SliderRow
          label="Fabric Wear / Grain"
          value={textile.wear}
          min={0}
          max={1}
          step={0.02}
          onChange={(v) => onChange({ wear: v })}
        />
        <SliderRow
          label="Hem Dirt / Road Dust"
          value={textile.hem_dirt ?? 0}
          min={0}
          max={1}
          step={0.02}
          onChange={(v) => onChange({ hem_dirt: v })}
        />
      </div>

      {/* Custom Fabric Texture Upload */}
      <div className="space-y-2 rounded border border-white/[0.10] bg-[#24262a] p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9ea4ae]">
            <ImagePlus className="h-3.5 w-3.5 text-sky-400" /> Custom Fabric Texture
          </span>
          {textile.custom_texture_b64 && (
            <button
              onClick={() => onChange({ custom_texture_b64: null })}
              className="rounded px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-950/50"
            >
              Clear
            </button>
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-white/[0.12] bg-[#09090b] py-2 text-[11px] text-[#cfd5de] hover:border-sky-400 hover:text-white">
          <Upload className="h-3.5 w-3.5 text-sky-400" />
          {textile.custom_texture_b64 ? 'Replace Fabric Image (PNG/JPG)' : 'Upload Custom Texture (PNG/JPG)'}
          <input type="file" accept="image/*" onChange={handleUploadTexture} className="hidden" />
        </label>

        {textile.custom_texture_b64 && (
          <>
            <SliderRow
              label="Tile Scale"
              value={textile.custom_texture_scale ?? 1.0}
              min={0.25}
              max={6.0}
              step={0.1}
              onChange={(v) => onChange({ custom_texture_scale: v })}
            />
            <SliderRow
              label="Texture Blend"
              value={textile.custom_texture_blend ?? 1.0}
              min={0.0}
              max={1.0}
              step={0.02}
              onChange={(v) => onChange({ custom_texture_blend: v })}
            />
          </>
        )}
      </div>

      {/* Clip Art & Sticker Decal Layers */}
      <div className="space-y-2 rounded border border-white/[0.10] bg-[#24262a] p-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9ea4ae]">
            <Sticker className="h-3.5 w-3.5 text-white" /> Clip Art & Graphic Decals ({decals.length})
          </span>
        </div>

        <div className="flex gap-1.5">
          <select
            value={selectedClipart}
            onChange={(e) => setSelectedClipart(e.target.value)}
            className="flex-1 rounded border border-white/[0.12] bg-[#1a1c1f] px-2 py-1 text-[11px] text-[#eee] outline-none"
          >
            {cliparts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            onClick={handleAddBuiltInClipart}
            className="flex items-center gap-1 rounded bg-white px-2.5 py-1 text-[10px] font-semibold text-black hover:bg-zinc-200"
          >
            <Sparkles className="h-3 w-3" /> Stamp
          </button>
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-white/[0.12] bg-[#09090b] py-1.5 text-[10px] text-[#cfd5de] hover:border-white hover:text-white">
          <Upload className="h-3 w-3 text-white" /> Upload Custom PNG Logo / Clip Art
          <input type="file" accept="image/*" onChange={handleUploadSticker} className="hidden" />
        </label>

        {decals.map((d, idx) => (
          <div key={d.id} className="space-y-1.5 rounded border border-white/[0.10] bg-[#09090b] p-2">
            <div className="flex items-center justify-between text-[10px] font-medium text-[#e0e4eb]">
              <span>
                #{idx + 1}{' '}
                {d.clipart === 'custom'
                  ? 'Custom PNG Sticker'
                  : cliparts.find((c) => c.id === d.clipart)?.label || d.clipart}
              </span>
              <button
                onClick={() => removeDecal(d.id)}
                className="rounded p-0.5 text-rose-400 hover:bg-rose-950/60"
                title="Remove Decal"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>

            {d.clipart !== 'custom' && (
              <ColorRow
                label="Stamp Color"
                value={d.tint_color}
                swatches={['#f2c94c', '#ffffff', '#141414', '#d94832', '#22c55e', '#38bdf8']}
                onChange={(v) => updateDecal(d.id, { tint_color: v })}
              />
            )}
            <SliderRow
              label="X Pos (0.5 = Center)"
              value={d.x}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => updateDecal(d.id, { x: v })}
            />
            <SliderRow
              label="Y Pos (Top → Hem)"
              value={d.y}
              min={0}
              max={1}
              step={0.01}
              onChange={(v) => updateDecal(d.id, { y: v })}
            />
            <SliderRow
              label="Size"
              value={d.scale}
              min={0.06}
              max={0.85}
              step={0.01}
              onChange={(v) => updateDecal(d.id, { scale: v })}
            />
            <SliderRow
              label="Rotation (°)"
              value={d.rotation_deg}
              min={-180}
              max={180}
              step={2}
              onChange={(v) => updateDecal(d.id, { rotation_deg: v })}
            />
            <SliderRow
              label="Opacity"
              value={d.opacity}
              min={0.1}
              max={1.0}
              step={0.02}
              onChange={(v) => updateDecal(d.id, { opacity: v })}
            />
            <ToggleRow
              label="Tile Across Entire Fabric"
              checked={d.tile}
              onChange={(v) => updateDecal(d.id, { tile: v })}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
