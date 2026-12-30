import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sliders,
  Upload,
} from 'lucide-react';
import {
  createStarterPatternProject,
  FABRIC_SIM_PRESETS,
  type ClothFabricId,
  type ClothPatternProject,
} from '../utils/patternMesher';
import { PatternEditor2D } from './PatternEditor2D';
import { SliderRow } from './Controls';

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
  onError?: (msg: string) => void;
}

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
  onError,
}) => {
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(project.pieces[0]?.id ?? null);
  const [showPhysics, setShowPhysics] = useState(false);

  const loadTemplate = (tpl: 'blank' | 'kurta' | 'tshirt' | 'skirt' | 'apron' | 'cape') => {
    const next = createStarterPatternProject(tpl);
    onChangeProject(next);
    setSelectedPieceId(next.pieces[0]?.id ?? null);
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
      }
    } catch (err: any) {
      onError?.(`Invalid pattern file: ${err.message}`);
    }
    e.target.value = '';
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#1b1d23]">
      {/* Live 3D Sewing & Simulation Transport Bar (Marvelous Designer-style!) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#343844] bg-[#242832] px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSim}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-[11px] font-bold shadow transition ${
              simRunning
                ? 'bg-amber-500 text-black hover:bg-amber-400'
                : 'bg-emerald-500 text-black hover:bg-emerald-400'
            }`}
          >
            {simRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {simRunning ? 'Pause Sim' : 'Simulate & Sew'}
          </button>

          <button
            type="button"
            onClick={onResetSim}
            title="Reset Cloth Back to Floating 2D Arrangement"
            className="flex items-center gap-1 rounded border border-[#454a58] bg-[#2c303c] px-2 py-1.5 text-[10px] font-medium text-[#dce2ee] hover:border-[#e87a24] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset 2D
          </button>

          <button
            type="button"
            onClick={onToggleThreads}
            title="Show/Hide 3D Colored Sewing Thread Lines"
            className={`flex items-center gap-1 rounded border px-2 py-1.5 text-[10px] ${
              showThreads
                ? 'border-sky-500/60 bg-sky-950/50 text-sky-200'
                : 'border-[#454a58] bg-[#2c303c] text-[#99a2b3]'
            }`}
          >
            {showThreads ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            3D Threads
          </button>
        </div>

        <button
          type="button"
          onClick={onBakeAndRig}
          disabled={baking || project.pieces.length === 0}
          className="flex items-center gap-1.5 rounded bg-[#4772b3] px-3 py-1.5 text-[11px] font-semibold text-white shadow hover:bg-[#5a87cb] disabled:opacity-50"
        >
          {baking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {baking ? 'Auto-Rigging...' : 'Bake & Auto-Rig to Character'}
        </button>
      </div>

      {/* Pattern Starting Blocks, Garment Slot & Fabric Properties Bar */}
      <div className="space-y-1.5 border-b border-[#343844] bg-[#1e2129] px-2.5 py-2 text-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <span className="flex items-center gap-1 font-semibold text-[#aab3c4]">
              <Scissors className="h-3 w-3 text-[#e87a24]" /> Start Block:
            </span>
            {(
              [
                ['blank', 'Blank Board'],
                ['kurta', 'Kurta'],
                ['tshirt', 'T-Shirt'],
                ['skirt', 'Skirt'],
                ['apron', 'Apron'],
                ['cape', 'Shawl'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => loadTemplate(id)}
                className="rounded border border-[#3d4250] bg-[#262a34] px-1.5 py-0.5 text-[10px] text-[#d5dce8] hover:border-[#e87a24] hover:text-white"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleExportPatternJson}
              title="Export Editable 2D Pattern (.manas_pattern.json)"
              className="rounded border border-[#424756] bg-[#282c36] p-1 text-[#c7d0df] hover:text-white"
            >
              <Download className="h-3 w-3" />
            </button>
            <label
              title="Import Editable 2D Pattern (.manas_pattern.json)"
              className="cursor-pointer rounded border border-[#424756] bg-[#282c36] p-1 text-[#c7d0df] hover:text-white"
            >
              <Upload className="h-3 w-3" />
              <input type="file" accept=".json" onChange={handleImportPatternJson} className="hidden" />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={project.name}
            onChange={(e) => onChangeProject({ ...project, name: e.target.value })}
            className="w-36 rounded border border-[#424756] bg-[#14161b] px-2 py-1 text-[10px] font-medium text-white outline-none focus:border-[#e87a24]"
            placeholder="Garment Name"
          />

          <select
            value={project.slot}
            onChange={(e) => onChangeProject({ ...project, slot: e.target.value as ClothPatternProject['slot'] })}
            className="rounded border border-[#424756] bg-[#14161b] px-1.5 py-1 text-[10px] text-white outline-none"
          >
            <option value="top">Slot: Top</option>
            <option value="bottom">Slot: Bottom</option>
            <option value="drape">Slot: Drape / Apron</option>
          </select>

          <select
            value={project.fabric}
            onChange={(e) => onChangeProject({ ...project, fabric: e.target.value as ClothFabricId })}
            className="flex-1 rounded border border-[#424756] bg-[#14161b] px-1.5 py-1 text-[10px] text-white outline-none"
          >
            {Object.values(FABRIC_SIM_PRESETS).map((f) => (
              <option key={f.id} value={f.id}>
                Fabric: {f.label} ({f.desc})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowPhysics((v) => !v)}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium ${
              showPhysics
                ? 'border-[#e87a24] bg-[#e87a24]/20 text-amber-200'
                : 'border-[#424756] bg-[#262a34] text-[#cdd5e3] hover:text-white'
            }`}
          >
            <Sliders className="h-3 w-3" /> Physics
          </button>
        </div>

        {/* Collapsible Live Physics Properties (MD Particle Distance, Shrinkage, Gravity, Pressure, Bend!) */}
        {showPhysics && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded border border-[#343844] bg-[#15171d] p-2">
            <SliderRow
              label="Particle Distance (mm)"
              value={project.particleDistanceMm}
              min={16}
              max={34}
              step={1}
              unit="mm"
              leftHint="Fine Folds"
              rightHint="Fast"
              onChange={(v) => onChangeProject({ ...project, particleDistanceMm: v })}
            />
            <SliderRow
              label="Shrinkage (Fit)"
              value={project.shrinkage}
              min={0.86}
              max={1.14}
              step={0.01}
              leftHint="Tight"
              rightHint="Loose"
              onChange={(v) => onChangeProject({ ...project, shrinkage: v })}
            />
            <SliderRow
              label="Gravity"
              value={project.gravity}
              min={0.2}
              max={2.0}
              step={0.05}
              onChange={(v) => onChangeProject({ ...project, gravity: v })}
            />
            <SliderRow
              label="Bend Stiffness"
              value={project.bendMultiplier}
              min={0.2}
              max={2.0}
              step={0.05}
              onChange={(v) => onChangeProject({ ...project, bendMultiplier: v })}
            />
            <div className="col-span-2">
              <SliderRow
                label="Internal Pressure / Puffiness"
                value={project.pressure}
                min={-0.3}
                max={1.2}
                step={0.05}
                onChange={(v) => onChangeProject({ ...project, pressure: v })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Interactive 2D CAD Pattern Drafting & Sewing Board */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <PatternEditor2D
          project={project}
          onChange={onChangeProject}
          selectedPieceId={selectedPieceId}
          onSelectPiece={setSelectedPieceId}
        />
      </div>
    </div>
  );
};
