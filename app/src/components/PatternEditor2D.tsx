import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  FlipHorizontal2,
  Link2,
  Maximize2,
  MousePointer2,
  PenTool,
  Pin,
  Plus,
  Scissors,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  evalPatternEdge,
  measurePatternEdgeCm,
  type ArrangementZone,
  type ClothPatternProject,
  type PatternPiece2D,
  type PatternPoint2D,
  type SeamLink,
} from '../utils/patternMesher';
import { SliderRow } from './Controls';

export type PatternTool = 'edit' | 'draw' | 'sew' | 'pin';

interface PatternEditor2DProps {
  project: ClothPatternProject;
  onChange: (next: ClothPatternProject) => void;
  selectedPieceId: string | null;
  onSelectPiece: (id: string | null) => void;
}

const SEAM_PALETTE = ['#38bdf8', '#f59e0b', '#22c55e', '#f43f5e', '#c084fc', '#2dd4bf', '#fb7185'];
const PIECE_PALETTE = ['#d97724', '#3b82f6', '#0f766e', '#a3162b', '#7c3aed', '#b45309', '#2563eb'];

const ARRANGEMENT_OPTIONS: { value: ArrangementZone; label: string }[] = [
  { value: 'front_torso', label: 'Front Torso' },
  { value: 'back_torso', label: 'Back Torso' },
  { value: 'left_sleeve_front', label: 'Left Sleeve (Front Half)' },
  { value: 'left_sleeve_back', label: 'Left Sleeve (Back Half)' },
  { value: 'right_sleeve_front', label: 'Right Sleeve (Front Half)' },
  { value: 'right_sleeve_back', label: 'Right Sleeve (Back Half)' },
  { value: 'front_skirt', label: 'Front Skirt / Waist' },
  { value: 'back_skirt', label: 'Back Skirt / Waist' },
  { value: 'left_leg_front', label: 'Left Leg (Front)' },
  { value: 'left_leg_back', label: 'Left Leg (Back)' },
  { value: 'right_leg_front', label: 'Right Leg (Front)' },
  { value: 'right_leg_back', label: 'Right Leg (Back)' },
  { value: 'left_shoulder', label: 'Left Shoulder Drape' },
  { value: 'right_shoulder', label: 'Right Shoulder Drape' },
  { value: 'custom', label: 'Custom Free Position' },
];

function buildSvgPath(points: PatternPoint2D[]): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a.cx !== undefined && a.cy !== undefined) {
      d += ` Q ${a.cx.toFixed(2)} ${a.cy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
    } else {
      d += ` L ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
    }
  }
  return d + ' Z';
}

function buildEdgePath(points: PatternPoint2D[], edgeIdx: number): string {
  const a = points[edgeIdx];
  const b = points[(edgeIdx + 1) % points.length];
  if (a.cx !== undefined && a.cy !== undefined) {
    return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${a.cx.toFixed(2)} ${a.cy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  }
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} L ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export const PatternEditor2D: React.FC<PatternEditor2DProps> = ({
  project,
  onChange,
  selectedPieceId,
  onSelectPiece,
}) => {
  const [tool, setTool] = useState<PatternTool>('edit');
  const [viewBox, setViewBox] = useState({ x: -12, y: -4, w: 170, h: 112 });
  const [selectedVert, setSelectedVert] = useState<{ pieceId: string; vertIdx: number } | null>(null);
  const [sewPending, setSewPending] = useState<{ pieceId: string; edgeIdx: number } | null>(null);
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [cursorBoard, setCursorBoard] = useState<{ x: number; y: number } | null>(null);
  const [showDimensions, setShowDimensions] = useState(true);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<
    | null
    | { kind: 'vertex'; pieceId: string; vertIdx: number }
    | { kind: 'curve'; pieceId: string; edgeIdx: number }
    | { kind: 'piece'; pieceId: string; startX: number; startY: number; origPts: PatternPoint2D[] }
    | { kind: 'pan'; startClientX: number; startClientY: number; origVB: typeof viewBox }
  >(null);

  const selectedPiece = useMemo(
    () => project.pieces.find((p) => p.id === selectedPieceId) || project.pieces[0] || null,
    [project.pieces, selectedPieceId]
  );

  const clientToBoard = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(rect.width, 1);
    const ny = (clientY - rect.top) / Math.max(rect.height, 1);
    return {
      x: Math.round((viewBox.x + nx * viewBox.w) * 2) / 2,
      y: Math.round((viewBox.y + ny * viewBox.h) * 2) / 2,
    };
  };

  const fitView = () => {
    if (project.pieces.length === 0) {
      setViewBox({ x: -12, y: -4, w: 170, h: 112 });
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of project.pieces) {
      for (const pt of p.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const pad = 16;
    const w = Math.max(80, maxX - minX + pad * 2);
    const h = Math.max(70, maxY - minY + pad * 2);
    setViewBox({ x: minX - pad, y: minY - pad, w, h });
  };

  const zoom = (factor: number) => {
    setViewBox((vb) => {
      const nw = Math.max(35, Math.min(420, vb.w * factor));
      const nh = Math.max(25, Math.min(320, vb.h * factor));
      return {
        x: vb.x + (vb.w - nw) * 0.5,
        y: vb.y + (vb.h - nh) * 0.5,
        w: nw,
        h: nh,
      };
    });
  };

  const updatePiece = (pieceId: string, updater: (p: PatternPiece2D) => PatternPiece2D) => {
    onChange({
      ...project,
      pieces: project.pieces.map((p) => (p.id === pieceId ? updater(p) : p)),
    });
  };

  const addQuickPiece = (kind: 'rect' | 'sleeve' | 'skirt') => {
    const idx = project.pieces.length;
    const ox = 15 + (idx % 3) * 58;
    const oy = 14 + Math.floor(idx / 3) * 60;
    const id = `piece_${Date.now()}`;
    const color = PIECE_PALETTE[idx % PIECE_PALETTE.length];

    let points: PatternPoint2D[];
    let name = `Panel ${idx + 1}`;
    let arrangement: ArrangementZone = 'front_torso';
    let wrapCurvature = 0.55;

    if (kind === 'sleeve') {
      name = idx % 2 === 0 ? 'Left Sleeve Panel' : 'Right Sleeve Panel';
      arrangement = idx % 2 === 0 ? 'left_sleeve_front' : 'right_sleeve_front';
      wrapCurvature = 0.85;
      points = [
        { id: `${id}_0`, x: ox, y: oy + 6, cx: ox + 14, cy: oy - 4 }, // curved sleeve cap
        { id: `${id}_1`, x: ox + 28, y: oy + 6 },
        { id: `${id}_2`, x: ox + 24, y: oy + 46 },
        { id: `${id}_3`, x: ox + 4, y: oy + 46 },
      ];
    } else if (kind === 'skirt') {
      name = `Flared Panel ${idx + 1}`;
      arrangement = idx % 2 === 0 ? 'front_skirt' : 'back_skirt';
      wrapCurvature = 0.75;
      points = [
        { id: `${id}_0`, x: ox + 6, y: oy },
        { id: `${id}_1`, x: ox + 42, y: oy },
        { id: `${id}_2`, x: ox + 54, y: oy + 66 },
        { id: `${id}_3`, x: ox - 6, y: oy + 66 },
      ];
    } else {
      name = `Custom Panel ${idx + 1}`;
      points = [
        { id: `${id}_0`, x: ox, y: oy },
        { id: `${id}_1`, x: ox + 36, y: oy },
        { id: `${id}_2`, x: ox + 36, y: oy + 52 },
        { id: `${id}_3`, x: ox, y: oy + 52 },
      ];
    }

    const newPiece: PatternPiece2D = {
      id,
      name,
      color,
      points,
      pinnedEdges: kind === 'skirt' ? [0] : [],
      arrangement,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.0,
      wrapCurvature,
      rotateY: 0,
    };
    onChange({ ...project, pieces: [...project.pieces, newPiece] });
    onSelectPiece(id);
  };

  const handleMirrorPiece = () => {
    if (!selectedPiece) return;
    let maxX = -Infinity;
    for (const pt of selectedPiece.points) if (pt.x > maxX) maxX = pt.x;
    const axisX = maxX + 8;
    const newId = `piece_mir_${Date.now()}`;

    // Flip X around axisX and reverse winding so edge orientation stays clean
    const mirroredPts: PatternPoint2D[] = selectedPiece.points.map((pt, i) => ({
      id: `${newId}_${i}`,
      x: Math.round((2 * axisX - pt.x) * 2) / 2,
      y: pt.y,
      cx: pt.cx !== undefined ? Math.round((2 * axisX - pt.cx) * 2) / 2 : undefined,
      cy: pt.cy,
    }));

    // Smartly mirror arrangement zone (Front <-> Back, Left <-> Right)
    const mirrorZone: Record<ArrangementZone, ArrangementZone> = {
      front_torso: 'back_torso',
      back_torso: 'front_torso',
      left_sleeve_front: 'right_sleeve_front',
      right_sleeve_front: 'left_sleeve_front',
      left_sleeve_back: 'right_sleeve_back',
      right_sleeve_back: 'left_sleeve_back',
      front_skirt: 'back_skirt',
      back_skirt: 'front_skirt',
      left_leg_front: 'right_leg_front',
      right_leg_front: 'left_leg_front',
      left_leg_back: 'right_leg_back',
      right_leg_back: 'left_leg_back',
      left_shoulder: 'right_shoulder',
      right_shoulder: 'left_shoulder',
      custom: 'custom',
    };

    const copy: PatternPiece2D = {
      ...selectedPiece,
      id: newId,
      name: `${selectedPiece.name} (Mirror)`,
      arrangement: mirrorZone[selectedPiece.arrangement] || 'back_torso',
      points: mirroredPts,
    };
    onChange({ ...project, pieces: [...project.pieces, copy] });
    onSelectPiece(newId);
  };

  const handleDeletePiece = (pieceId: string) => {
    const remaining = project.pieces.filter((p) => p.id !== pieceId);
    const remainingSeams = project.seams.filter((s) => s.pieceA !== pieceId && s.pieceB !== pieceId);
    onChange({ ...project, pieces: remaining, seams: remainingSeams });
    onSelectPiece(remaining[0]?.id ?? null);
  };

  const handleInsertPointOnEdge = (pieceId: string, edgeIdx: number) => {
    updatePiece(pieceId, (p) => {
      const mid = evalPatternEdge(p.points, edgeIdx, 0.5);
      const nextPts = [...p.points];
      // Reset curve on split edge so user gets two crisp editable segments
      nextPts[edgeIdx] = { ...nextPts[edgeIdx], cx: undefined, cy: undefined };
      nextPts.splice(edgeIdx + 1, 0, {
        id: `pt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        x: Math.round(mid[0] * 2) / 2,
        y: Math.round(mid[1] * 2) / 2,
      });
      return { ...p, points: nextPts };
    });
  };

  const handleDeleteSelectedVertex = () => {
    if (!selectedVert) return;
    const target = project.pieces.find((p) => p.id === selectedVert.pieceId);
    if (!target || target.points.length <= 3) return;
    updatePiece(selectedVert.pieceId, (p) => ({
      ...p,
      points: p.points.filter((_, i) => i !== selectedVert.vertIdx),
    }));
    setSelectedVert(null);
  };

  const handleEdgeClick = (e: React.MouseEvent, pieceId: string, edgeIdx: number) => {
    e.stopPropagation();
    onSelectPiece(pieceId);

    if (tool === 'pin') {
      updatePiece(pieceId, (p) => {
        const exists = p.pinnedEdges.includes(edgeIdx);
        return {
          ...p,
          pinnedEdges: exists ? p.pinnedEdges.filter((x) => x !== edgeIdx) : [...p.pinnedEdges, edgeIdx],
        };
      });
      return;
    }

    if (tool === 'sew') {
      if (!sewPending) {
        setSewPending({ pieceId, edgeIdx });
      } else {
        if (sewPending.pieceId === pieceId && sewPending.edgeIdx === edgeIdx) {
          setSewPending(null);
          return;
        }
        const newSeam: SeamLink = {
          id: `seam_${Date.now()}`,
          pieceA: sewPending.pieceId,
          edgeA: sewPending.edgeIdx,
          pieceB: pieceId,
          edgeB: edgeIdx,
          reversed: true,
          color: SEAM_PALETTE[project.seams.length % SEAM_PALETTE.length],
        };
        onChange({ ...project, seams: [...project.seams, newSeam] });
        setSewPending(null);
      }
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Middle-click or Alt+drag pans the 2D drafting board
    if (e.button === 1 || e.altKey) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { kind: 'pan', startClientX: e.clientX, startClientY: e.clientY, origVB: { ...viewBox } };
      return;
    }

    if (tool === 'draw') {
      const pt = clientToBoard(e.clientX, e.clientY);
      // Close polygon if clicking near first point and >= 3 points
      if (draftPoints.length >= 3) {
        const d0 = Math.hypot(pt.x - draftPoints[0].x, pt.y - draftPoints[0].y);
        if (d0 < 4.5) {
          finishDraftPolygon();
          return;
        }
      }
      setDraftPoints((prev) => [...prev, pt]);
    }
  };

  const finishDraftPolygon = () => {
    if (draftPoints.length < 3) {
      setDraftPoints([]);
      return;
    }
    const id = `cut_${Date.now()}`;
    const newPiece: PatternPiece2D = {
      id,
      name: `Drafted Piece ${project.pieces.length + 1}`,
      color: PIECE_PALETTE[project.pieces.length % PIECE_PALETTE.length],
      points: draftPoints.map((pt, i) => ({ id: `${id}_${i}`, x: pt.x, y: pt.y })),
      pinnedEdges: [],
      arrangement: 'front_torso',
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.0,
      wrapCurvature: 0.55,
      rotateY: 0,
    };
    onChange({ ...project, pieces: [...project.pieces, newPiece] });
    onSelectPiece(id);
    setDraftPoints([]);
    setTool('edit');
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToBoard(e.clientX, e.clientY);
    setCursorBoard(pt);

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = ((e.clientX - drag.startClientX) / Math.max(rect.width, 1)) * drag.origVB.w;
      const dy = ((e.clientY - drag.startClientY) / Math.max(rect.height, 1)) * drag.origVB.h;
      setViewBox({ ...drag.origVB, x: drag.origVB.x - dx, y: drag.origVB.y - dy });
      return;
    }

    if (drag.kind === 'vertex') {
      updatePiece(drag.pieceId, (p) => ({
        ...p,
        points: p.points.map((v, i) => (i === drag.vertIdx ? { ...v, x: pt.x, y: pt.y } : v)),
      }));
      return;
    }

    if (drag.kind === 'curve') {
      updatePiece(drag.pieceId, (p) => ({
        ...p,
        points: p.points.map((v, i) => (i === drag.edgeIdx ? { ...v, cx: pt.x, cy: pt.y } : v)),
      }));
      return;
    }

    if (drag.kind === 'piece') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      updatePiece(drag.pieceId, (p) => ({
        ...p,
        points: drag.origPts.map((v) => ({
          ...v,
          x: Math.round((v.x + dx) * 2) / 2,
          y: Math.round((v.y + dy) * 2) / 2,
          cx: v.cx !== undefined ? Math.round((v.cx + dx) * 2) / 2 : undefined,
          cy: v.cy !== undefined ? Math.round((v.cy + dy) * 2) / 2 : undefined,
        })),
      }));
    }
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  // Precompute seam connector lines for visual clarity on the 2D board
  const seamVisuals = useMemo(() => {
    const out: {
      seam: SeamLink;
      ax: number;
      ay: number;
      bx: number;
      by: number;
      ticks: { x1: number; y1: number; x2: number; y2: number }[];
    }[] = [];
    const pMap = new Map(project.pieces.map((p) => [p.id, p]));
    for (const s of project.seams) {
      const pa = pMap.get(s.pieceA);
      const pb = pMap.get(s.pieceB);
      if (!pa || !pb || !pa.points[s.edgeA] || !pb.points[s.edgeB]) continue;
      const midA = evalPatternEdge(pa.points, s.edgeA, 0.5);
      const midB = evalPatternEdge(pb.points, s.edgeB, 0.5);
      const ticks: { x1: number; y1: number; x2: number; y2: number }[] = [];
      for (const t of [0.22, 0.5, 0.78]) {
        const p1 = evalPatternEdge(pa.points, s.edgeA, t);
        const p2 = evalPatternEdge(pb.points, s.edgeB, s.reversed ? 1 - t : t);
        ticks.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] });
      }
      out.push({ seam: s, ax: midA[0], ay: midA[1], bx: midB[0], by: midB[1], ticks });
    }
    return out;
  }, [project]);

  return (
    <div className="flex h-full flex-col bg-[#181a1f] text-[#e2e6ef]">
      {/* 2D CAD Drafting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#343844] bg-[#22252d] px-2.5 py-1.5 text-[10px]">
        <div className="flex items-center gap-1">
          <div className="flex rounded border border-[#424756] bg-[#16181d] p-0.5">
            <button
              type="button"
              onClick={() => {
                setTool('edit');
                setSewPending(null);
                setDraftPoints([]);
              }}
              title="Edit Pattern: Drag vertices, drag blue midpoint handles to curve edges, double-click edge to split"
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
                tool === 'edit' ? 'bg-[#e87a24] font-semibold text-black' : 'text-[#bfc6d4] hover:text-white'
              }`}
            >
              <MousePointer2 className="h-3 w-3" /> Edit Points
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('draw');
                setSewPending(null);
                setDraftPoints([]);
              }}
              title="Draw Custom Polygon Pattern Piece (Click points, click start or Finish to close)"
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
                tool === 'draw' ? 'bg-emerald-500 font-semibold text-black' : 'text-[#bfc6d4] hover:text-white'
              }`}
            >
              <PenTool className="h-3 w-3" /> Cut Polygon
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('sew');
                setDraftPoints([]);
              }}
              title="Segment Sewing Tool: Click Edge A, then click Edge B to sew them together in 3D!"
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
                tool === 'sew' ? 'bg-sky-500 font-semibold text-black' : 'text-[#bfc6d4] hover:text-white'
              }`}
            >
              <Link2 className="h-3 w-3" /> Sew Edges
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('pin');
                setSewPending(null);
                setDraftPoints([]);
              }}
              title="Pin / Tack Tool: Click any edge to pin/anchor it to the 3D avatar"
              className={`flex items-center gap-1 rounded px-2 py-1 font-medium ${
                tool === 'pin' ? 'bg-rose-500 font-semibold text-white' : 'text-[#bfc6d4] hover:text-white'
              }`}
            >
              <Pin className="h-3 w-3" /> Pin Edge
            </button>
          </div>

          {tool === 'draw' && draftPoints.length >= 3 && (
            <button
              type="button"
              onClick={finishDraftPolygon}
              className="rounded bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-500"
            >
              ✓ Finish Piece ({draftPoints.length} pts)
            </button>
          )}
          {tool === 'sew' && sewPending && (
            <span className="rounded bg-sky-900/70 px-2 py-1 text-sky-200">
              Click 2nd edge to stitch...
            </span>
          )}
        </div>

        {/* Add Shape / Mirror / Zoom Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => addQuickPiece('rect')}
            title="Add Blank Rectangle Pattern"
            className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[#dce2ee] hover:border-[#e87a24]"
          >
            <Square className="h-3 w-3" /> +Rect
          </button>
          <button
            type="button"
            onClick={() => addQuickPiece('sleeve')}
            title="Add Curved Sleeve Pattern"
            className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[#dce2ee] hover:border-[#e87a24]"
          >
            <Plus className="h-3 w-3" /> Sleeve
          </button>
          <button
            type="button"
            onClick={() => addQuickPiece('skirt')}
            title="Add Flared Skirt Panel"
            className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[#dce2ee] hover:border-[#e87a24]"
          >
            <Scissors className="h-3 w-3" /> Skirt
          </button>
          <button
            type="button"
            onClick={handleMirrorPiece}
            disabled={!selectedPiece}
            title="Duplicate & Mirror Selected Piece (Auto-pairs Front↔Back / Left↔Right)"
            className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[#dce2ee] hover:border-sky-400 disabled:opacity-40"
          >
            <FlipHorizontal2 className="h-3 w-3" /> Mirror
          </button>
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            title="Toggle cm Edge Lengths"
            className={`rounded border px-1.5 py-1 ${showDimensions ? 'border-amber-500/60 bg-amber-950/40 text-amber-200' : 'border-[#424756] bg-[#2a2e38] text-[#999]'}`}
          >
            cm
          </button>
          <button type="button" onClick={() => zoom(0.82)} title="Zoom In" className="rounded border border-[#424756] bg-[#2a2e38] p-1 hover:text-white">
            <ZoomIn className="h-3 w-3" />
          </button>
          <button type="button" onClick={() => zoom(1.22)} title="Zoom Out" className="rounded border border-[#424756] bg-[#2a2e38] p-1 hover:text-white">
            <ZoomOut className="h-3 w-3" />
          </button>
          <button type="button" onClick={fitView} title="Fit All Patterns" className="rounded border border-[#424756] bg-[#2a2e38] p-1 hover:text-white">
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive 2D CAD SVG Drafting Canvas */}
      <div className="relative min-h-[260px] flex-1 overflow-hidden bg-[#14161b]">
        <svg
          ref={svgRef}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          onWheel={(e) => {
            e.preventDefault();
            zoom(e.deltaY > 0 ? 1.1 : 0.91);
          }}
          className={`h-full w-full select-none touch-none ${
            tool === 'draw' ? 'cursor-crosshair' : tool === 'sew' ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          {/* CM Drafting Grid */}
          <defs>
            <pattern id="minorGrid" width="2" height="2" patternUnits="userSpaceOnUse">
              <path d="M 2 0 L 0 0 0 2" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="0.18" />
            </pattern>
            <pattern id="majorGrid" width="10" height="10" patternUnits="userSpaceOnUse">
              <rect width="10" height="10" fill="url(#minorGrid)" />
              <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(148,163,184,0.14)" strokeWidth="0.3" />
            </pattern>
          </defs>
          <rect
            x={viewBox.x - 200}
            y={viewBox.y - 200}
            width={viewBox.w + 400}
            height={viewBox.h + 400}
            fill="url(#majorGrid)"
          />

          {/* Sewing Thread Links between Sewn Edges */}
          {seamVisuals.map(({ seam, ticks }) => (
            <g key={seam.id} opacity={0.85}>
              {ticks.map((tk, i) => (
                <line
                  key={i}
                  x1={tk.x1}
                  y1={tk.y1}
                  x2={tk.x2}
                  y2={tk.y2}
                  stroke={seam.color}
                  strokeWidth={i === 1 ? 0.65 : 0.38}
                  strokeDasharray={i === 1 ? '1.6 1.0' : '0.8 1.2'}
                />
              ))}
            </g>
          ))}

          {/* Pattern Pieces */}
          {project.pieces.map((piece) => {
            const isSel = selectedPiece?.id === piece.id;
            const pathD = buildSvgPath(piece.points);
            const cx = piece.points.reduce((s, p) => s + p.x, 0) / Math.max(piece.points.length, 1);
            const cy = piece.points.reduce((s, p) => s + p.y, 0) / Math.max(piece.points.length, 1);

            return (
              <g key={piece.id}>
                {/* Filled Pattern Cloth Body */}
                <path
                  d={pathD}
                  fill={piece.color}
                  fillOpacity={isSel ? 0.34 : 0.22}
                  stroke={isSel ? '#f8fafc' : '#94a3b8'}
                  strokeWidth={isSel ? 0.7 : 0.45}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectPiece(piece.id);
                    if (tool === 'edit') {
                      const pt = clientToBoard(e.clientX, e.clientY);
                      svgRef.current?.setPointerCapture(e.pointerId);
                      dragRef.current = {
                        kind: 'piece',
                        pieceId: piece.id,
                        startX: pt.x,
                        startY: pt.y,
                        origPts: piece.points.map((v) => ({ ...v })),
                      };
                    }
                  }}
                />

                {/* Piece Title & 3D Arrangement Label */}
                <text
                  x={cx}
                  y={cy - 1}
                  textAnchor="middle"
                  fill="#f1f5f9"
                  fontSize="3.2"
                  fontWeight="700"
                  pointerEvents="none"
                >
                  {piece.name}
                </text>
                <text
                  x={cx}
                  y={cy + 3.2}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="2.2"
                  pointerEvents="none"
                >
                  {piece.arrangement.replace(/_/g, ' ')}
                </text>

                {/* Individual Edges (Clickable for Sew / Pin / Double-Click to Split!) */}
                {piece.points.map((pt, eIdx) => {
                  const edgeD = buildEdgePath(piece.points, eIdx);
                  const isPinned = piece.pinnedEdges.includes(eIdx);
                  const seamHit = project.seams.find(
                    (s) => (s.pieceA === piece.id && s.edgeA === eIdx) || (s.pieceB === piece.id && s.edgeB === eIdx)
                  );
                  const isPending = sewPending?.pieceId === piece.id && sewPending.edgeIdx === eIdx;
                  const mid = evalPatternEdge(piece.points, eIdx, 0.5);
                  const lenCm = showDimensions && isSel ? measurePatternEdgeCm(piece.points, eIdx) : 0;

                  const strokeCol = isPending
                    ? '#facc15'
                    : isPinned
                      ? '#f43f5e'
                      : seamHit
                        ? seamHit.color
                        : isSel
                          ? '#e2e8f0'
                          : 'transparent';

                  return (
                    <g key={`${piece.id}_e_${eIdx}`}>
                      {/* Visible colored edge highlight (seam / pin / pending) */}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke={strokeCol}
                        strokeWidth={isPending ? 1.5 : seamHit || isPinned ? 1.05 : 0.6}
                        strokeLinecap="round"
                      />
                      {/* Generous invisible hit area for clicking/double-clicking edges */}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={3.6}
                        onClick={(e) => handleEdgeClick(e, piece.id, eIdx)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (tool === 'edit') handleInsertPointOnEdge(piece.id, eIdx);
                        }}
                      />

                      {/* Blue Curve Control Handle on Selected Piece (Drag to bend edge into smooth Bezier curve!) */}
                      {tool === 'edit' && isSel && (
                        <circle
                          cx={pt.cx ?? mid[0]}
                          cy={pt.cy ?? mid[1]}
                          r={pt.cx !== undefined ? 1.25 : 0.95}
                          fill={pt.cx !== undefined ? '#38bdf8' : '#1e293b'}
                          stroke="#38bdf8"
                          strokeWidth={0.45}
                          className="cursor-move"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            svgRef.current?.setPointerCapture(e.pointerId);
                            dragRef.current = { kind: 'curve', pieceId: piece.id, edgeIdx: eIdx };
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            // Double-click curve handle straightens the edge back!
                            updatePiece(piece.id, (pp) => ({
                              ...pp,
                              points: pp.points.map((v, vi) =>
                                vi === eIdx ? { ...v, cx: undefined, cy: undefined } : v
                              ),
                            }));
                          }}
                        />
                      )}

                      {/* Live Edge Length (cm) */}
                      {showDimensions && isSel && lenCm > 3 && (
                        <text
                          x={mid[0]}
                          y={mid[1] - 1.6}
                          textAnchor="middle"
                          fill="#cbd5e1"
                          fontSize="2.1"
                          pointerEvents="none"
                          style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 0.7 }}
                        >
                          {lenCm.toFixed(0)}cm
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Draggable Corner Vertices */}
                {tool === 'edit' &&
                  piece.points.map((pt, vIdx) => {
                    const isVSel = selectedVert?.pieceId === piece.id && selectedVert.vertIdx === vIdx;
                    return (
                      <circle
                        key={pt.id}
                        cx={pt.x}
                        cy={pt.y}
                        r={isVSel ? 1.85 : isSel ? 1.45 : 1.0}
                        fill={isVSel ? '#facc15' : '#e87a24'}
                        stroke="#0f172a"
                        strokeWidth={0.4}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectPiece(piece.id);
                          setSelectedVert({ pieceId: piece.id, vertIdx: vIdx });
                          svgRef.current?.setPointerCapture(e.pointerId);
                          dragRef.current = { kind: 'vertex', pieceId: piece.id, vertIdx: vIdx };
                        }}
                      />
                    );
                  })}
              </g>
            );
          })}

          {/* Active Freeform Polygon Cutter Preview */}
          {tool === 'draw' && draftPoints.length > 0 && (
            <g>
              <polyline
                points={[...draftPoints, ...(cursorBoard ? [cursorBoard] : [])]
                  .map((p) => `${p.x},${p.y}`)
                  .join(' ')}
                fill="rgba(16, 185, 129, 0.16)"
                stroke="#10b981"
                strokeWidth={0.75}
                strokeDasharray="1.6 1.0"
              />
              {draftPoints.map((p, i) => (
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={i === 0 ? 1.9 : 1.2}
                  fill={i === 0 ? '#facc15' : '#10b981'}
                  stroke="#0f172a"
                  strokeWidth={0.4}
                />
              ))}
            </g>
          )}
        </svg>

        {/* Bottom-Left CAD Hint Overlay */}
        <div className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-black/70 px-2 py-0.5 text-[9px] text-[#b4bece]">
          {tool === 'edit' && 'Drag orange corners to reshape · Drag blue dots to curve edges · Double-click edge to add point · Alt+Drag to pan'}
          {tool === 'draw' && 'Click on drafting board to place polygon vertices · Click yellow start dot (or Finish) to cut cloth piece'}
          {tool === 'sew' && 'Click Edge A on one piece, then Edge B on another piece to stitch a 3D sewing seam!'}
          {tool === 'pin' && 'Click any edge to toggle a red 3D Tack Pin (holds waistbands, straps, or collars in place)'}
        </div>
      </div>

      {/* Bottom Compact Inspector: Selected Pattern 3D Arrangement + Seams List */}
      <div className="grid max-h-[215px] grid-cols-1 gap-2 overflow-y-auto border-t border-[#343844] bg-[#1e2027] p-2 text-[10px] sm:grid-cols-2">
        {/* Selected Piece 3D Arrangement */}
        <div className="space-y-1.5 rounded border border-[#343844] bg-[#17191f] p-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#e2e8f0]">
              {selectedPiece ? `Piece: ${selectedPiece.name}` : 'No Piece Selected'}
            </span>
            <div className="flex items-center gap-1">
              {selectedVert && selectedPiece && selectedPiece.points.length > 3 && (
                <button
                  type="button"
                  onClick={handleDeleteSelectedVertex}
                  className="rounded border border-rose-500/50 bg-rose-950/50 px-1.5 py-0.5 text-[9px] text-rose-200 hover:bg-rose-900/60"
                >
                  Del Pt
                </button>
              )}
              {selectedPiece && (
                <button
                  type="button"
                  onClick={() => handleDeletePiece(selectedPiece.id)}
                  title="Delete Piece"
                  className="rounded border border-[#444] bg-[#242730] p-1 text-rose-400 hover:bg-rose-950/60"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {selectedPiece ? (
            <>
              <div className="grid grid-cols-[1fr_28px] gap-1.5">
                <select
                  value={selectedPiece.arrangement}
                  onChange={(e) =>
                    updatePiece(selectedPiece.id, (p) => ({
                      ...p,
                      arrangement: e.target.value as ArrangementZone,
                    }))
                  }
                  className="rounded border border-[#424756] bg-[#22252e] px-1.5 py-1 text-[10px] text-white outline-none"
                >
                  {ARRANGEMENT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      3D Place: {o.label}
                    </option>
                  ))}
                </select>
                <input
                  type="color"
                  value={selectedPiece.color}
                  onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, color: e.target.value }))}
                  title="Piece Color"
                  className="h-6 w-7 cursor-pointer rounded border border-[#424756] bg-[#222]"
                />
              </div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                <SliderRow
                  label="Wrap Curve"
                  value={selectedPiece.wrapCurvature}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, wrapCurvature: v }))}
                />
                <SliderRow
                  label="Height (cm)"
                  value={selectedPiece.offsetY}
                  min={-30}
                  max={25}
                  step={1}
                  onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetY: v }))}
                />
                <SliderRow
                  label="Depth (cm)"
                  value={selectedPiece.offsetZ}
                  min={-8}
                  max={18}
                  step={0.5}
                  onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetZ: v }))}
                />
                <SliderRow
                  label="Shift X (cm)"
                  value={selectedPiece.offsetX}
                  min={-25}
                  max={25}
                  step={1}
                  onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetX: v }))}
                />
              </div>
            </>
          ) : (
            <div className="py-3 text-center text-[#8a92a4]">
              Click a piece on the 2D board or click <strong>+Rect / Cut Polygon</strong> to draft a garment!
            </div>
          )}
        </div>

        {/* Active Sewing Seams List */}
        <div className="space-y-1.5 rounded border border-[#343844] bg-[#17191f] p-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#e2e8f0]">
              Sewn Seams ({project.seams.length})
            </span>
            <span className="text-[9px] text-[#8d96a8]">Use Sew Edges to connect panels</span>
          </div>
          {project.seams.length === 0 ? (
            <div className="py-3 text-center text-[10px] text-[#8a92a4]">
              No seams stitched yet. Pick <strong>Sew Edges</strong> and click two edges to stitch them!
            </div>
          ) : (
            <div className="max-h-[120px] space-y-1 overflow-y-auto pr-0.5">
              {project.seams.map((s, idx) => {
                const pa = project.pieces.find((p) => p.id === s.pieceA);
                const pb = project.pieces.find((p) => p.id === s.pieceB);
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-1 rounded border border-[#323642] bg-[#20232b] px-1.5 py-1"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                      <span className="truncate text-[9px] text-[#d5dce8]">
                        #{idx + 1} {pa?.name.slice(0, 10) || s.pieceA}[E{s.edgeA}] ↔ {pb?.name.slice(0, 10) || s.pieceB}[E{s.edgeB}]
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...project,
                            seams: project.seams.map((x) =>
                              x.id === s.id ? { ...x, reversed: !x.reversed } : x
                            ),
                          })
                        }
                        title="Flip Stitch Direction (Fix twisted seam)"
                        className="rounded border border-[#444] bg-[#2a2d36] p-0.5 text-sky-300 hover:text-white"
                      >
                        <ArrowLeftRight className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...project,
                            seams: project.seams.filter((x) => x.id !== s.id),
                          })
                        }
                        title="Unstitch Seam"
                        className="rounded border border-[#444] bg-[#2a2d36] p-0.5 text-rose-400 hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
