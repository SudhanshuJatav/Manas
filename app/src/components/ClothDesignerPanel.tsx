import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Loader2,
  Maximize2,
  Move,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Upload,
} from 'lucide-react';
import {
  createStarterPatternProject,
  type ArrangementZone,
  type ClothPatternProject,
} from '../utils/patternMesher';
import { PatternEditor2D } from './PatternEditor2D';

export type ClothGizmoMode = 'translate' | 'rotate' | 'scale' | 'off';

type StarterTemplateId =
  | 'blank'
  | 'kurta'
  | 'tshirt'
  | 'skirt'
  | 'trousers'
  | 'apron'
  | 'cape'
  | 'shoe_pair'
  | 'mojari_pair'
  | 'cap_topi'
  | 'turban_band';

export type ClothSlotId = 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear';

interface ClothDesignerPanelProps {
  project: ClothPatternProject;
  onChangeProject: (next: ClothPatternProject) => void;
  activeSlot?: ClothSlotId;
  onSwitchSlot?: (slot: ClothSlotId) => void;
  slotPieceCounts?: Record<ClothSlotId, number>;
  selectedPieceId?: string | null;
  onSelectPiece?: (id: string | null) => void;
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
  pickBodyZone3D?: boolean;
  onTogglePickBodyZone3D?: () => void;
  lastPickedZone3D?: { zone: ArrangementZone; nonce: number } | null;
  clothGizmoMode?: ClothGizmoMode;
  onChangeClothGizmoMode?: (mode: ClothGizmoMode) => void;
}

const SLOT_TABS: { id: ClothSlotId; label: string; hint: string }[] = [
  { id: 'top', label: 'Top', hint: 'Shirts, Kurtas, Jackets (auto-layers over Bottoms)' },
  { id: 'bottom', label: 'Bottom', hint: 'Jeans, Trousers, Skirts, Dhotis' },
  { id: 'drape', label: 'Drape', hint: 'Shawls, Dupattas, Aprons (layers over Top & Bottom)' },
  { id: 'footwear', label: 'Shoes', hint: 'Sneakers, Mojaris, Boots' },
  { id: 'headgear', label: 'Headgear', hint: 'Caps, Topis, Turbans' },
];

const TEMPLATE_CARDS: {
  id: StarterTemplateId;
  slot: ClothSlotId | 'any';
  title: string;
  subtitle: string;
  dot: string;
}[] = [
  { id: 'blank', slot: 'any', title: 'Blank Canvas', subtitle: 'Plot custom points from scratch', dot: '#ffffff' },
  { id: 'kurta', slot: 'top', title: 'Kurta', subtitle: 'Placket, 3 brass buttons & zari trim', dot: '#d4d4d8' },
  { id: 'tshirt', slot: 'top', title: 'T-Shirt', subtitle: 'Classic 2-piece crew tee', dot: '#a1a1aa' },
  { id: 'trousers', slot: 'bottom', title: 'Trousers / Pajama', subtitle: '4-panel leg trousers with waist elastic', dot: '#93c5fd' },
  { id: 'skirt', slot: 'bottom', title: 'Pleated Skirt', subtitle: 'Elastic waist & gold hem binding', dot: '#e4e4e7' },
  { id: 'apron', slot: 'drape', title: 'Chai-Wala Apron', subtitle: 'Patch pocket & brass rivets', dot: '#d4d4d8' },
  { id: 'cape', slot: 'drape', title: 'Draped Shawl', subtitle: 'Single curved flowing drape', dot: '#fafafa' },
  { id: 'shoe_pair', slot: 'footwear', title: 'Shoes / Sneakers', subtitle: 'Left & Right contoured uppers', dot: '#fca5a5' },
  { id: 'mojari_pair', slot: 'footwear', title: 'Mojari / Jutti', subtitle: 'Curved ethnic slip-on footwear', dot: '#fcd34d' },
  { id: 'cap_topi', slot: 'headgear', title: 'Cap / Topi', subtitle: 'Crown dome + stitched band', dot: '#86efac' },
  { id: 'turban_band', slot: 'headgear', title: 'Turban / Headband', subtitle: 'Wrapped headband / pagdi strip', dot: '#c4b5fd' },
];

export const ClothDesignerPanel: React.FC<ClothDesignerPanelProps> = ({
  project,
  onChangeProject,
  activeSlot,
  onSwitchSlot,
  slotPieceCounts,
  selectedPieceId: controlledSelectedId,
  onSelectPiece: controlledOnSelect,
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
  pickBodyZone3D = false,
  onTogglePickBodyZone3D,
  lastPickedZone3D = null,
  clothGizmoMode = 'translate',
  onChangeClothGizmoMode,
}) => {
  const currentSlot: ClothSlotId = activeSlot || project.slot;
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(project.pieces[0]?.id ?? null);
  const selectedPieceId = controlledSelectedId !== undefined ? controlledSelectedId : internalSelectedId;
  const setSelectedPieceId = (id: string | null) => {
    setInternalSelectedId(id);
    controlledOnSelect?.(id);
  };

  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [showAllSlotTemplates, setShowAllSlotTemplates] = useState(false);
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

  const loadTemplate = (tpl: StarterTemplateId) => {
    const next = createStarterPatternProject(tpl);
    if (tpl === 'blank') {
      next.slot = currentSlot;
      const slotLabel = SLOT_TABS.find((s) => s.id === currentSlot)?.label || 'Garment';
      next.name = `Custom ${slotLabel}`;
    } else if (onSwitchSlot && next.slot !== currentSlot) {
      onSwitchSlot(next.slot);
    }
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
        if (onSwitchSlot && parsed.slot && parsed.slot !== currentSlot) {
          onSwitchSlot(parsed.slot);
        }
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

  const visibleTemplates = showAllSlotTemplates
    ? TEMPLATE_CARDS
    : TEMPLATE_CARDS.filter((t) => t.slot === 'any' || t.slot === currentSlot);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#09090b]">
      {/* Dedicated Separate Garment Slot Tabs: Top | Bottom | Drape | Shoes | Headgear */}
      <div className="relative z-30 flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0b0b0e] px-3 pt-1.5">
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Garment Slot Workspace">
          {SLOT_TABS.map((tab) => {
            const active = currentSlot === tab.id;
            const count = slotPieceCounts?.[tab.id] ?? (active ? project.pieces.length : 0);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={tab.hint}
                onClick={() => {
                  if (onSwitchSlot) onSwitchSlot(tab.id);
                  else onChangeProject({ ...project, slot: tab.id });
                }}
                className={`relative flex items-center gap-1.5 rounded-t-xl border-x border-t px-3 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'border-white/[0.14] bg-[#111114] text-white'
                    : 'border-transparent bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                      active ? 'bg-white text-black' : 'bg-white/[0.1] text-zinc-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span
          title="Avatar is locked in strict horizontal T-Pose while sewing & draping, and automatically re-bound to Mixamo A-Pose on Bake."
          className="hidden shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-300 sm:inline-flex"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Strict T-Pose
        </span>
      </div>

      {/* Spacious Black & White Pattern Action Bar */}
      <div className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.09] bg-[#111114]/95 px-3.5 py-2 backdrop-blur-xl">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={project.name}
            onChange={(e) => onChangeProject({ ...project, name: e.target.value })}
            aria-label="Garment name"
            className="w-36 rounded-xl border border-white/[0.08] bg-[#09090b] px-2.5 py-1 text-[11.5px] font-semibold tracking-tight text-white outline-none transition hover:border-white/[0.18] focus:border-white/40"
            placeholder="Garment Name"
          />

          {/* Templates Glass Popover (Filtered to active slot by default!) */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setTemplatesOpen((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[10.5px] font-medium transition ${
                templatesOpen
                  ? 'border-white bg-white text-black'
                  : 'border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:border-white/30 hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Templates</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {templatesOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 max-h-[70vh] w-[360px] overflow-y-auto rounded-2xl border border-white/[0.14] bg-[#141417]/98 p-3 shadow-2xl backdrop-blur-2xl">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {showAllSlotTemplates
                      ? 'All Garment Templates'
                      : `${SLOT_TABS.find((s) => s.id === currentSlot)?.label || ''} Templates`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllSlotTemplates((v) => !v)}
                    className="rounded-lg bg-white/[0.06] px-2 py-0.5 text-[9.5px] font-medium text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                  >
                    {showAllSlotTemplates ? 'Filter to Tab' : 'Show All Slots'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {visibleTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => loadTemplate(tpl.id)}
                      className="flex flex-col items-start gap-0.5 rounded-xl border border-white/[0.09] bg-white/[0.03] p-2 text-left transition hover:border-white/40 hover:bg-white/[0.08]"
                    >
                      <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-white">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tpl.dot }}
                        />
                        {tpl.title}
                      </span>
                      <span className="text-[9px] leading-tight text-zinc-400">
                        {tpl.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.09] pt-2.5">
                  <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[10.5px] font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white">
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
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[10.5px] font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
                  >
                    <Download className="h-3 w-3" /> Export JSON
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3D Piece Transform Gizmo Selector */}
          {onChangeClothGizmoMode && (
            <div className="inline-flex items-center rounded-xl border border-white/[0.1] bg-[#09090b] p-0.5 text-[9.5px]" title="Click a cloth piece in 3D viewport to Move, Rotate, or Scale it">
              {(
                [
                  ['translate', 'Move', <Move key="m" className="h-3 w-3" />],
                  ['rotate', 'Rot', <RotateCw key="r" className="h-3 w-3" />],
                  ['scale', 'Scale', <Maximize2 key="s" className="h-3 w-3" />],
                ] as const
              ).map(([m, lbl, icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeClothGizmoMode(clothGizmoMode === m ? 'off' : m)}
                  className={`flex items-center gap-0.5 rounded-lg px-1.5 py-1 font-medium transition ${
                    clothGizmoMode === m
                      ? 'bg-white text-black font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {icon}
                  <span className="hidden 2xl:inline">{lbl}</span>
                </button>
              ))}
            </div>
          )}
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
                ? 'border border-white bg-zinc-900 text-white hover:bg-zinc-800'
                : 'bg-white text-black hover:bg-zinc-200'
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
            className="rounded-full border border-white/[0.12] bg-white/[0.04] p-1.5 text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleThreads}
            title={showThreads ? 'Hide 3D Sewing Threads' : 'Show 3D Sewing Threads'}
            aria-label="Toggle 3D Threads"
            className={`rounded-full border p-1.5 transition ${
              showThreads
                ? 'border-white/40 bg-white/15 text-white'
                : 'border-white/[0.1] bg-white/[0.04] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            {showThreads ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onBakeAndRig}
            disabled={baking || project.pieces.length === 0}
            title="Bake & Auto-Rig onto Character"
            className="flex items-center gap-1.5 rounded-full border border-white/80 bg-white px-3.5 py-1.5 text-[11px] font-semibold text-black shadow-sm transition hover:bg-zinc-200 disabled:opacity-40"
          >
            {baking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {baking ? 'Baking…' : 'Bake'}
          </button>
        </div>
      </div>

      {/* Unified Monochrome 2D CAD Canvas + Floating Tool Dock + Card Inspector */}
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
          pickBodyZone3D={pickBodyZone3D}
          onTogglePickBodyZone3D={onTogglePickBodyZone3D}
          lastPickedZone3D={lastPickedZone3D}
        />
      </div>
    </div>
  );
};
