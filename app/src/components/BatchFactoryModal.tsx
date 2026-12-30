import React, { useState } from 'react';
import { X, Users, Download, FolderOutput, Loader2, CheckCircle2 } from 'lucide-react';
import type { BatchSpec, CharacterSpec } from '../types';
import { downloadBatchExport, exportBatchDisk } from '../api';
import { PillGroup, SelectRow, SliderRow, ToggleRow } from './Controls';

interface BatchFactoryModalProps {
  open: boolean;
  baseSpec: CharacterSpec;
  onClose: () => void;
}

export const BatchFactoryModal: React.FC<BatchFactoryModalProps> = ({ open, baseSpec, onClose }) => {
  const [count, setCount] = useState(12);
  const [baseSeed, setBaseSeed] = useState(1001);
  const [styleMode, setStyleMode] = useState(baseSpec.style_mode);
  const [shadingMode] = useState(baseSpec.shading_mode);
  const [genderRatio, setGenderRatio] = useState(0.5);
  const [ageMin, setAgeMin] = useState(0.22);
  const [ageMax, setAgeMax] = useState(0.82);
  const [wardrobeTheme, setWardrobeTheme] = useState<BatchSpec['wardrobe_theme']>('mixed');
  const [shareAnimLib, setShareAnimLib] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  const buildBatchPayload = (outputDir?: string): BatchSpec => ({
    count,
    base_seed: baseSeed,
    style_mode: styleMode,
    shading_mode: shadingMode,
    gender_ratio_male: genderRatio,
    age_min: Math.min(ageMin, ageMax),
    age_max: Math.max(ageMin, ageMax),
    wardrobe_theme: wardrobeTheme,
    export: {
      ...baseSpec.export,
      animation_export_mode: shareAnimLib ? 'separate_library' : 'embedded',
    },
    output_dir: outputDir ?? null,
  });

  const handleDownloadZip = async () => {
    setBusy(true);
    setStatus(`Generating ${count} unique characters...`);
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
    setStatus(`Generating ${count} characters into ${dir}...`);
    try {
      const res = await exportBatchDisk(buildBatchPayload(dir));
      setStatus(`Exported ${res.count} characters + manifest to ${res.output_dir}`);
      await window.manasDesktop.openFolder(res.output_dir);
    } catch (e: any) {
      setStatus(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded border border-[#4a4a4a] bg-[#282828] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3d3d3d] bg-[#303030] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#e87a24]" />
            <h2 className="text-xs font-semibold text-white">Batch Character Crowd Factory</h2>
          </div>
          <button onClick={onClose} className="rounded p-1 text-[#aaa] hover:bg-[#3d3d3d] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] text-[#ccc]">Character Count (1–200)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                className="w-full rounded border border-[#444] bg-[#1e1e1e] px-2 py-1 text-xs text-white outline-none focus:border-[#4772b3]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#ccc]">Base Seed</label>
              <input
                type="number"
                value={baseSeed}
                onChange={(e) => setBaseSeed(Number(e.target.value) || 1)}
                className="w-full rounded border border-[#444] bg-[#1e1e1e] px-2 py-1 text-xs text-white outline-none focus:border-[#4772b3]"
              />
            </div>
          </div>

          <PillGroup
            label="Mesh Style"
            value={styleMode}
            onChange={setStyleMode}
            options={[
              { value: 'stylized_lowpoly', label: 'Stylized Low-Poly' },
              { value: 'semi_realistic_midpoly', label: 'Semi-Realistic Mid-Poly' },
            ]}
          />

          <SelectRow
            label="Wardrobe Theme"
            value={wardrobeTheme}
            onChange={setWardrobeTheme}
            options={[
              { value: 'mixed', label: 'Mixed Everyday + Traditional' },
              { value: 'saved_library', label: 'My Saved Wardrobe Library (Custom Outfits)' },
              { value: 'urban_modern', label: 'Urban Modern' },
              { value: 'traditional_everyday', label: 'Traditional Everyday' },
              { value: 'festive', label: 'Festive / Formal Ethnic' },
              { value: 'casual_rural', label: 'Casual / Traditional Rural' },
            ]}
          />

          <div className="grid grid-cols-3 gap-3">
            <SliderRow label="Gender Mix" value={genderRatio} leftHint="Fem" rightHint="Masc" onChange={setGenderRatio} />
            <SliderRow label="Min Age" value={ageMin} onChange={setAgeMin} />
            <SliderRow label="Max Age" value={ageMax} onChange={setAgeMax} />
          </div>

          <ToggleRow
            label="Shared Godot AnimationLibrary Mode"
            hint="Exports 1 shared Manas_Shared_AnimationLibrary.glb + lightweight rigged NPCs"
            checked={shareAnimLib}
            onChange={setShareAnimLib}
          />

          {status && (
            <div className="flex items-center gap-2 rounded border border-[#4a4a4a] bg-[#1e1e1e] px-3 py-2 text-[11px] text-[#e6c896]">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e87a24]" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
              <span>{status}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#3d3d3d] bg-[#2c2c2c] px-4 py-2.5">
          <button onClick={onClose} className="rounded border border-[#4a4a4a] px-3 py-1.5 text-xs text-[#ccc] hover:bg-[#3a3a3a]">
            Close
          </button>
          {window.manasDesktop?.isElectron && (
            <button
              disabled={busy}
              onClick={handleExportFolder}
              className="flex items-center gap-1.5 rounded bg-[#4772b3] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5b86c7] disabled:opacity-50"
            >
              <FolderOutput className="h-3.5 w-3.5" /> Export to Godot Folder
            </button>
          )}
          <button
            disabled={busy}
            onClick={handleDownloadZip}
            className="flex items-center gap-1.5 rounded bg-[#e87a24] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#f2964b] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Generate & Download ZIP
          </button>
        </div>
      </div>
    </div>
  );
};
