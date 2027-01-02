import React, { useEffect, useState } from 'react';
import {
  Box,
  Download,
  FileBox,
  FolderOutput,
  Layers,
  Loader2,
  ShieldCheck,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import type { CharacterSpec, ExportProfile } from '../types';

interface ExportGlbModalProps {
  open: boolean;
  spec: CharacterSpec;
  busy: boolean;
  blenderInstalled?: boolean;
  hasUnbakedDrafts?: boolean;
  onClose: () => void;
  onChangeExportProfile?: (profile: ExportProfile) => void;
  onDownloadGlb: (customFilename: string) => void;
  onSaveAsElectron?: (customFilename: string) => void;
  onExportBlender?: (customFilename: string) => void;
  onExportModularClothing?: (slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headwear', customFilename: string) => void;
  onDownloadCapsulesJson?: (customFilename: string) => void;
}

const ENGINE_PROFILES: {
  id: ExportProfile;
  label: string;
  desc: string;
}[] = [
  { id: 'godot4', label: 'Godot 4', desc: '53-bone Humanoid · 1-Call ORM · 18 Shape Keys' },
  { id: 'blender', label: 'Blender', desc: 'Un-culled Modular Meshes · Multi-PBR · Add-on' },
  { id: 'unreal5', label: 'Unreal 5', desc: 'Mannequin-Ready Rig · Multi-PBR · Root Motion' },
  { id: 'unity', label: 'Unity', desc: 'Humanoid Avatar · 1-Call ORM · BlendShapes' },
];

export const ExportGlbModal: React.FC<ExportGlbModalProps> = ({
  open,
  spec,
  busy,
  blenderInstalled = false,
  hasUnbakedDrafts = false,
  onClose,
  onChangeExportProfile,
  onDownloadGlb,
  onSaveAsElectron,
  onExportBlender,
  onExportModularClothing,
  onDownloadCapsulesJson,
}) => {
  const [filename, setFilename] = useState(spec.name || 'Manas_Character');
  const activeProfile: ExportProfile = spec.export.export_profile || 'godot4';

  useEffect(() => {
    if (open) {
      setFilename(spec.name || 'Manas_Character');
    }
  }, [open, spec.name]);

  if (!open) return null;

  const trimmed = filename.trim().replace(/\.(glb|zip|blend)$/i, '') || 'Manas_Character';
  const willZip =
    spec.export.export_mode === 'both' ||
    spec.export.generate_lods ||
    spec.export.animation_export_mode !== 'embedded';
  const ext = willZip ? '_godot_pack.zip' : '.glb';
  const previewName = `${trimmed}${ext}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (activeProfile === 'blender' && onExportBlender) {
      onExportBlender(trimmed);
      return;
    }
    if (window.manasDesktop?.isElectron && onSaveAsElectron) {
      onSaveAsElectron(trimmed);
    } else {
      onDownloadGlb(trimmed);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.14] bg-[#121215] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-black">
              <FileBox className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-white">
                Export Character &amp; Modular Assets (v7.0)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Godot 4, Blender (.blend / Pack), Unreal 5, Unity, Modular Clothing &amp; Physics Capsules
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[82vh] space-y-4 overflow-y-auto p-5">
          {hasUnbakedDrafts && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span>
                Active live Hair Loom / Cloth Pattern drafts detected — Manas will{' '}
                <strong>auto-bake them cleanly</strong> into your export!
              </span>
            </div>
          )}

          {/* 1. Target Engine Export Profile */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-300">Target Engine Profile</div>
            <div className="grid grid-cols-4 gap-1.5">
              {ENGINE_PROFILES.map((prof) => {
                const active = activeProfile === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onChangeExportProfile?.(prof.id)}
                    className={`rounded-xl border p-2 text-left transition ${
                      active
                        ? 'border-white bg-white text-black'
                        : 'border-white/[0.10] bg-[#09090b] text-zinc-200 hover:border-white/30'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{prof.label}</div>
                    <div className={`mt-0.5 text-[9px] leading-tight ${active ? 'text-zinc-700' : 'text-zinc-400'}`}>
                      {prof.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Output File Name */}
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-zinc-300">File Name</label>
            <div className="flex items-center overflow-hidden rounded-xl border border-white/[0.14] bg-[#09090b] focus-within:border-white/50">
              <input
                type="text"
                autoFocus
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="e.g. Chai_Vendor_Hero"
                className="min-w-0 flex-1 bg-transparent px-3.5 py-2 text-[13px] font-medium text-white outline-none placeholder:text-zinc-600"
              />
              <span className="shrink-0 border-l border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-[11px] text-zinc-300">
                {activeProfile === 'blender' ? (blenderInstalled ? '.blend' : '_Blender_Pack.zip') : ext}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
              <span>Output file:</span>
              <span className="font-mono text-zinc-200">
                {activeProfile === 'blender'
                  ? `${trimmed}${blenderInstalled ? '.blend' : '_Blender_Pack.zip'}`
                  : previewName}
              </span>
            </div>
          </div>

          {/* 3. Summary Bar */}
          <div className="grid grid-cols-4 gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-2.5 text-center">
            <div>
              <div className="text-[9.5px] text-zinc-500">Rig Profile</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.rig_type === 'godot_humanoid' ? 'Godot 4' : spec.export.rig_type}
              </div>
            </div>
            <div className="border-x border-white/[0.08]">
              <div className="text-[9.5px] text-zinc-500">Shape Keys</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.include_blendshapes ? '25 (18 Face)' : 'Off'}
              </div>
            </div>
            <div className="border-r border-white/[0.08]">
              <div className="text-[9.5px] text-zinc-500">Materials</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.material_mode === 'orm_atlas' ? '1-Call ORM' : 'Multi-PBR'}
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-zinc-500">Animations</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.animations.length + spec.export.custom_animations.length} clips
              </div>
            </div>
          </div>

          {/* 4. Dedicated 1-Click Blender Export & Physics Capsules */}
          <div className="grid grid-cols-2 gap-2">
            {onExportBlender && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onExportBlender(trimmed)}
                data-testid="export-blender-btn"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                <Box className="h-3.5 w-3.5" />
                {blenderInstalled ? '1-Click Native .blend' : 'Blender Pack (.zip + Add-on)'}
              </button>
            )}
            {onDownloadCapsulesJson && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onDownloadCapsulesJson(trimmed)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Godot Ragdoll Capsules (.json)
              </button>
            )}
          </div>

          {/* 5. Modular Standalone Rigged Clothing Export (Swappable Wardrobe for Games!) */}
          {onExportModularClothing && (
            <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-[#0d0d10] p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-zinc-200">
                  <Shirt className="h-3.5 w-3.5 text-zinc-400" />
                  Export Standalone Rigged Clothing (.GLB)
                </span>
                <span className="text-[9.5px] text-zinc-500">Shares 53-bone Skeleton3D</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    ['top', 'Top'],
                    ['bottom', 'Bottom'],
                    ['drape', 'Drape'],
                    ['footwear', 'Shoes'],
                    ['headwear', 'Headgear'],
                  ] as const
                ).map(([slotId, lbl]) => (
                  <button
                    key={slotId}
                    type="button"
                    disabled={busy}
                    onClick={() => onExportModularClothing(slotId, `${trimmed}_${slotId}`)}
                    className="flex items-center justify-center gap-1 rounded-lg border border-white/[0.10] bg-[#141417] py-1.5 text-[10px] font-medium text-zinc-200 transition hover:border-white hover:bg-white hover:text-black disabled:opacity-40"
                  >
                    <Layers className="h-2.5 w-2.5" /> {lbl}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.12] bg-transparent px-4 py-2 text-[12px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              Cancel
            </button>
            {window.manasDesktop?.isElectron && onSaveAsElectron && activeProfile !== 'blender' ? (
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[12px] font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderOutput className="h-3.5 w-3.5" />}
                Choose Folder &amp; Save .GLB
              </button>
            ) : (
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[12px] font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                {busy
                  ? 'Exporting…'
                  : activeProfile === 'blender'
                    ? blenderInstalled
                      ? 'Export Native .blend'
                      : 'Download Blender Pack'
                    : `Download ${ext}`}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
