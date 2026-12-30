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
    setStatus(`Generating ${count} unique characters…`);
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
    setStatus(`Generating ${count} characters into ${dir}…`);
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/[0.14] bg-[#121215] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-black">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold text-white">Batch Character Crowd Factory</h2>
              <p className="text-[10.5px] text-zinc-400">Generate procedural NPC crowds for Godot 4</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-300">Character Count (1–200)</label>
              <input
                type="number"
                min={1}
                max={200}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-3 py-2 text-xs text-white outline-none focus:border-white/50"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-300">Base Seed</label>
              <input
                type="number"
                value={baseSeed}
                onChange={(e) => setBaseSeed(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-3 py-2 text-xs text-white outline-none focus:border-white/50"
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

          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-white/[0.08] bg-[#16161a] p-3.5">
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
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#09090b] px-3.5 py-2.5 text-[11px] text-zinc-200">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-white" /> : <CheckCircle2 className="h-3.5 w-3.5 text-white" />}
              <span>{status}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5">
          <button
            onClick={onClose}
            className="rounded-xl border border-white/[0.12] px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white"
          >
            Close
          </button>
          {window.manasDesktop?.isElectron && (
            <button
              disabled={busy}
              onClick={handleExportFolder}
              className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            >
              <FolderOutput className="h-3.5 w-3.5" /> Export to Godot Folder
            </button>
          )}
          <button
            disabled={busy}
            onClick={handleDownloadZip}
            className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Generate &amp; Download ZIP
          </button>
        </div>
      </div>
    </div>
  );
};
