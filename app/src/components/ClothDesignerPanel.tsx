import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { createStarterPatternProject, type ClothPatternProject } from '../utils/patternMesher';
import { PatternEditor2D } from './PatternEditor2D';

interface ClothDesignerPanelProps {
  project: ClothPatternProject;
  onChangeProject: (next: ClothPatternProject) => void;
  simRunning: boolean;
  onToggleSim: () => void;
  onResetSim: () => void;
  showThreads: boolean;
  onToggleThreads: () => void;
  baking: boolean;
  onBakeAndRig: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onError?: (msg: string) => void;
}

const TEMPLATE_CARDS: {
  id: 'blank' | 'kurta' | 'tshirt' | 'skirt' | 'apron' | 'cape';
  title: string;
  subtitle: string;
  dot: string;
}[] = [
  { id: 'blank', title: 'Blank Canvas', subtitle: 'Plot custom points from scratch', dot: '#64d2ff' },
  { id: 'kurta', title: 'Kurta', subtitle: 'Placket, 3 brass buttons & zari trim', dot: '#ff9f0a' },
  { id: 'tshirt', title: 'T-Shirt', subtitle: 'Classic 2-piece crew tee', dot: '#0a84ff' },
  { id: 'skirt', title: 'Pleated Skirt', subtitle: 'Elastic waist & gold hem binding', dot: '#ff375f' },
  { id: 'apron', title: 'Chai-Wala Apron', subtitle: 'Patch pocket & brass rivets', dot: '#d97724' },
  { id: 'cape', title: 'Draped Shawl', subtitle: 'Single curved flowing drape', dot: '#30d158' },
];

export const ClothDesignerPanel: React.FC<ClothDesignerPanelProps> = ({
  project,
  onChangeProject,
  simRunning,
  onToggleSim,
  onResetSim,
  showThreads,
  onToggleThreads,
  baking,
  onBakeAndRig,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onError,
}) => {
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(project.pieces[0]?.id ?? null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!templatesOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [templatesOpen]);

  const loadTemplate = (tpl: 'blank' | 'kurta' | 'tshirt' | 'skirt' | 'apron' | 'cape') => {
    const next = createStarterPatternProject(tpl);
    onChangeProject(next);
    setSelectedPieceId(next.pieces[0]?.id ?? null);
    setTemplatesOpen(false);
    onResetSim();
  };

  const handleExportPatternJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '_')}.manas_pattern.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setTemplatesOpen(false);
  };

  const handleImportPatternJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ClothPatternProject;
      if (parsed && Array.isArray(parsed.pieces) && Array.isArray(parsed.seams)) {
        onChangeProject(parsed);
        setSelectedPieceId(parsed.pieces[0]?.id ?? null);
        onResetSim();
        setTemplatesOpen(false);
      }
    } catch (err: any) {
      onError?.(`Invalid pattern file: ${err.message}`);
    }
    e.target.value = '';
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#14161b]">
      {/* Calm Apple-Inspired Single Top Bar */}
      <div className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#1a1c22]/95 px-3 py-2 backdrop-blur-xl">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input
            type="text"
            value={project.name}
            onChange={(e) => onChangeProject({ ...project, name: e.target.value })}
            aria-label="Garment name"
            className="w-36 rounded-lg bg-transparent px-2 py-1 text-[12px] font-semibold tracking-tight text-white outline-none transition hover:bg-white/[0.06] focus:bg-[#101217] focus:ring-1 focus:ring-[#0a84ff]"
            placeholder="Garment Name"
          />

          {/* Compact Slot Segmented Control */}
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#111216] p-0.5 text-[10px]">
            {(
              [
                ['top', 'Top'],
                ['bottom', 'Bottom'],
                ['drape', 'Drape'],
              ] as const
            ).map(([slotId, label]) => (
              <button
                key={slotId}
                type="button"
                onClick={() => onChangeProject({ ...project, slot: slotId })}
                className={`rounded-[6px] px-2 py-0.5 font-medium transition ${
                  project.slot === slotId
                    ? 'bg-white/[0.14] text-white'
                    : 'text-[#8e96a6] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Templates Glass Popover */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setTemplatesOpen((v) => !v)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                templatesOpen
                  ? 'border-[#0a84ff]/60 bg-[#0a84ff]/15 text-white'
                  : 'border-white/[0.09] bg-white/[0.05] text-[#d6dce8] hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#64d2ff]" />
              <span>Templates</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {templatesOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-[310px] rounded-2xl border border-white/[0.12] bg-[#1c1e26]/96 p-2.5 shadow-2xl backdrop-blur-2xl">
                <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#8e96a6]">
                  Starter Patterns
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TEMPLATE_CARDS.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => loadTemplate(tpl.id)}
                      className="flex flex-col items-start gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.04] p-2.5 text-left transition hover:border-[#0a84ff]/50 hover:bg-white/[0.09]"
                    >
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tpl.dot }}
                        />
                        {tpl.title}
                      </span>
                      <span className="text-[9.5px] leading-tight text-[#8e96a6]">
                        {tpl.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-white/[0.08] pt-2">
                  <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-[#d6dce8] transition hover:bg-white/[0.1] hover:text-white">
                    <Upload className="h-3 w-3" /> Import JSON
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleImportPatternJson}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleExportPatternJson}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2 py-1.5 text-[10px] font-medium text-[#d6dce8] transition hover:bg-white/[0.1] hover:text-white"
                  >
                    <Download className="h-3 w-3" /> Export JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Primary Transport Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSim}
            disabled={project.pieces.length === 0}
            title="Start or Pause Live 3D Cloth Sewing (Space)"
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold shadow-sm transition disabled:opacity-40 ${
              simRunning
                ? 'bg-[#ff9f0a] text-black hover:bg-[#ffb340]'
                : 'bg-[#30d158] text-black hover:bg-[#49dc6e]'
            }`}
          >
            {simRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {simRunning ? 'Pause' : 'Simulate'}
          </button>

          <button
            type="button"
            onClick={onResetSim}
            title="Reset Cloth Back to 2D Arrangement"
            aria-label="Reset 2D"
            className="rounded-full bg-white/[0.06] p-1.5 text-[#c7d0df] transition hover:bg-white/[0.12] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleThreads}
            title={showThreads ? 'Hide 3D Sewing Threads' : 'Show 3D Sewing Threads'}
            aria-label="Toggle 3D Threads"
            className={`rounded-full p-1.5 transition ${
              showThreads
                ? 'bg-[#0a84ff]/20 text-[#64d2ff] hover:bg-[#0a84ff]/30'
                : 'bg-white/[0.06] text-[#8e96a6] hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            {showThreads ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onBakeAndRig}
            disabled={baking || project.pieces.length === 0}
            title="Bake & Auto-Rig onto Character"
            className="flex items-center gap-1.5 rounded-full bg-[#0a84ff] px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-[#3395ff] disabled:opacity-40"
          >
            {baking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {baking ? 'Baking...' : 'Bake'}
          </button>
        </div>
      </div>

      {/* Unified Apple-Style 2D CAD Canvas + Floating Tool Dock + Card Inspector */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <PatternEditor2D
          project={project}
          onChange={onChangeProject}
          selectedPieceId={selectedPieceId}
          onSelectPiece={setSelectedPieceId}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          onOpenTemplates={() => setTemplatesOpen(true)}
        />
      </div>
    </div>
  );
};
