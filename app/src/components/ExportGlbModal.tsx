import React, { useEffect, useState } from 'react';
import { Download, FileBox, FolderOutput, Loader2, X } from 'lucide-react';
import type { CharacterSpec } from '../types';

interface ExportGlbModalProps {
  open: boolean;
  spec: CharacterSpec;
  busy: boolean;
  onClose: () => void;
  onDownloadGlb: (customFilename: string) => void;
  onSaveAsElectron?: (customFilename: string) => void;
}

export const ExportGlbModal: React.FC<ExportGlbModalProps> = ({
  open,
  spec,
  busy,
  onClose,
  onDownloadGlb,
  onSaveAsElectron,
}) => {
  const [filename, setFilename] = useState(spec.name || 'Manas_Character');

  useEffect(() => {
    if (open) {
      setFilename(spec.name || 'Manas_Character');
    }
  }, [open, spec.name]);

  if (!open) return null;

  const trimmed = filename.trim().replace(/\.(glb|zip)$/i, '') || 'Manas_Character';
  const willZip =
    spec.export.export_mode === 'both' ||
    spec.export.generate_lods ||
    spec.export.animation_export_mode !== 'embedded';
  const ext = willZip ? '_godot_pack.zip' : '.glb';
  const previewName = `${trimmed}${ext}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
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
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.14] bg-[#121215] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-black">
              <FileBox className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-white">Save Character (.GLB)</h2>
              <p className="text-[11px] text-zinc-400">Choose the exact filename for your Godot 4 export</p>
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-zinc-300">File Name</label>
            <div className="flex items-center overflow-hidden rounded-xl border border-white/[0.14] bg-[#09090b] focus-within:border-white/50">
              <input
                type="text"
                autoFocus
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="e.g. Chai_Vendor_Hero"
                className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[13px] font-medium text-white outline-none placeholder:text-zinc-600"
              />
              <span className="shrink-0 border-l border-white/[0.08] bg-white/[0.04] px-3 py-2.5 font-mono text-[11px] text-zinc-300">
                {ext}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
              <span>Output file:</span>
              <span className="font-mono text-zinc-200">{previewName}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3 text-center">
            <div>
              <div className="text-[10px] text-zinc-500">Rig Profile</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.rig_type === 'godot_humanoid' ? 'Godot 4' : spec.export.rig_type}
              </div>
            </div>
            <div className="border-x border-white/[0.08]">
              <div className="text-[10px] text-zinc-500">Materials</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.material_mode === 'orm_atlas' ? '1-Call ORM' : 'Multi-PBR'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500">Animations</div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {spec.export.animations.length + spec.export.custom_animations.length} clips
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.12] bg-transparent px-4 py-2 text-[12px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              Cancel
            </button>
            {window.manasDesktop?.isElectron && onSaveAsElectron ? (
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
                {busy ? 'Exporting…' : `Download ${ext}`}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
