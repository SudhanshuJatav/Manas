import React, { useState } from 'react';
import { X, Users, Download, FolderOutput, Loader2, CheckCircle2 } from 'lucide-react';
import type { BatchSpec, CharacterSpec, RegionPreset } from '../types';
import { downloadBatchExport, exportBatchDisk } from '../api';
import { PillGroup, SelectRow, SliderRow, ToggleRow } from './Controls';

interface BatchFactoryModalProps {
  open: boolean;
  baseSpec: CharacterSpec;
  onClose: () => void;
}

const ALL_REGIONS: { id: RegionPreset; label: string }[] = [
  { id: 'north_indian', label: 'North Indian' },
  { id: 'south_indian', label: 'South Indian' },
  { id: 'west_indian', label: 'West Indian' },
  { id: 'east_indian', label: 'East Indian' },
  { id: 'central_indian', label: 'Central Indian' },
  { id: 'northeast_indian', label: 'Northeast Indian' },
];

export const BatchFactoryModal: React.FC<BatchFactoryModalProps> = ({ open, baseSpec, onClose }) => {
  const [count, setCount] = useState(12);
  const [baseSeed, setBaseSeed] = useState(1001);
  const [styleMode, setStyleMode] = useState(baseSpec.style_mode);
  const [shadingMode, setShadingMode] = useState(baseSpec.shading_mode);
  const [genderRatio, setGenderRatio] = useState(0.5);
  const [ageMin, setAgeMin] = useState(0.22);
  const [ageMax, setAgeMax] = useState(0.82);
  const [wardrobeTheme, setWardrobeTheme] = useState<BatchSpec['wardrobe_theme']>('mixed_indian');
  const [regions, setRegions] = useState<RegionPreset[]>(ALL_REGIONS.map((r) => r.id));
  const [shareAnimLib, setShareAnimLib] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  const toggleRegion = (r: RegionPreset) => {
    setRegions((prev) => {
      if (prev.includes(r)) {
        return prev.length > 1 ? prev.filter((x) => x !== r) : prev;
      }
      return [...prev, r];
    });
  };

  const buildBatchPayload = (outputDir?: string): BatchSpec => ({
    count,
    base_seed: baseSeed,
    style_mode: styleMode,
    shading_mode: shadingMode,
    gender_ratio_male: genderRatio,
    age_min: Math.min(ageMin, ageMax),
    age_max: Math.max(ageMin, ageMax),
    wardrobe_theme: wardrobeTheme,
    regions,
    export: {
      ...baseSpec.export,
      animation_export_mode: shareAnimLib ? 'separate_library' : 'embedded',
    },
    output_dir: outputDir ?? null,
  });

  const handleDownloadZip = async () => {
    setBusy(true);
    setStatus(`Generating ${count} unique Indian NPCs...`);
    try {
      const fname = await downloadBatchExport(buildBatchPayload());
      setStatus(`Downloaded ${fname} successfully!`);
    } catch (e: any) {
      setStatus(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportFolder = async () => {
    if (!window.manasDesktop?.pickDirectory) return;
    const dir = await window.manasDesktop.pickDirectory('Select Godot Crowd Output Folder');
    if (!dir) return;
    setBusy(true);
    setStatus(`Generating ${count} unique Indian NPCs into ${dir}...`);
    try {
      const res = await exportBatchDisk(buildBatchPayload(dir));
      setStatus(`Exported ${res.count} NPCs + manifest to ${res.output_dir}`);
      await window.manasDesktop.openFolder(res.output_dir);
    } catch (e: any) {
      setStatus(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#121620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Batch Indian NPC Crowd Factory</h2>
              <p className="text-[11px] text-slate-400">
                Generate deterministic Godot-ready `.glb` crowds + shared `AnimationLibrary` + manifest
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-300">NPC Count (1–200)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                className="w-full rounded-lg border border-slate-700 bg-[#0d1017] px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Base Seed</label>
              <input
                type="number"
                value={baseSeed}
                onChange={(e) => setBaseSeed(Number(e.target.value) || 1)}
                className="w-full rounded-lg border border-slate-700 bg-[#0d1017] px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <PillGroup
            label="Mesh Detail Style"
            value={styleMode}
            onChange={setStyleMode}
            options={[
              { value: 'stylized_lowpoly', label: 'Stylized Low-Poly (~3.5k)' },
              { value: 'semi_realistic_midpoly', label: 'Mid-Poly (~9.5k)' },
            ]}
          />

          <SelectRow
            label="Wardrobe Theme"
            value={wardrobeTheme}
            onChange={setWardrobeTheme}
            options={[
              { value: 'mixed_indian', label: 'Mixed Everyday + Ethnic Indian Crowd' },
              { value: 'urban_modern', label: 'Urban Modern (Shirts, Tees, Kurtis, Jeans)' },
              { value: 'traditional_everyday', label: 'Traditional Everyday (Kurtas, Sarees, Salwar, Dhotis)' },
              { value: 'festive', label: 'Festive / Wedding (Silk, Zari, Sherwani, Bandhani)' },
              { value: 'rural_village', label: 'Rural / Village (Dhoti, Lungi, Gamcha, Cotton Sarees)' },
            ]}
          />

          <div className="grid grid-cols-3 gap-3">
            <SliderRow
              label="Male Ratio"
              value={genderRatio}
              leftHint="Female"
              rightHint="Male"
              onChange={setGenderRatio}
            />
            <SliderRow label="Min Age" value={ageMin} onChange={setAgeMin} />
            <SliderRow label="Max Age" value={ageMax} onChange={setAgeMax} />
          </div>

          <div>
            <div className="mb-1.5 text-xs text-slate-300">Included Indian Regional Diversity</div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_REGIONS.map((r) => {
                const on = regions.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRegion(r.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] transition ${
                      on
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-[#0d1017] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <ToggleRow
            label="Shared Godot AnimationLibrary Mode"
            hint="Exports 1 shared Manas_Shared_AnimationLibrary.glb + lightweight mesh-only NPCs (recommended for crowds!)"
            checked={shareAnimLib}
            onChange={setShareAnimLib}
          />

          {status && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0d1017] px-3 py-2 text-xs text-amber-200">
              {busy ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>{status}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3.5">
          <button
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Close
          </button>
          {window.manasDesktop?.isElectron && (
            <button
              disabled={busy}
              onClick={handleExportFolder}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <FolderOutput className="h-3.5 w-3.5" />
              Export to Godot Folder
            </button>
          )}
          <button
            disabled={busy}
            onClick={handleDownloadZip}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Generate & Download ZIP
          </button>
        </div>
      </div>
    </div>
  );
};
