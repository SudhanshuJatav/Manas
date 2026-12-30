import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Copy,
  FlipHorizontal2,
  Link2,
  Maximize2,
  MousePointer2,
  PenTool,
  Pin,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  Spline,
  Square,
  Trash2,
  Undo2,
  UserCheck,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  computeAutoSeamReversed,
  evalPatternEdge,
  FABRIC_SIM_PRESETS,
  getOppositeBackZone,
  measurePatternEdgeCm,
  type ArrangementZone,
  type ButtonStyleId,
  type ClothFabricId,
  type ClothPatternProject,
  type EdgeTrimSpec,
  type InternalLine2D,
  type PatternButton2D,
  type PatternPiece2D,
  type PatternPoint2D,
  type SeamLink,
} from '../utils/patternMesher';
import { SliderRow } from './Controls';

export type PatternTool = 'edit' | 'draw' | 'internal' | 'sew' | 'pin' | 'elastic' | 'button' | 'trim';

interface PatternEditor2DProps {
  project: ClothPatternProject;
  onChange: (next: ClothPatternProject) => void;
  selectedPieceId: string | null;
  onSelectPiece: (id: string | null) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onOpenTemplates?: () => void;
}

const SEAM_PALETTE = [
  '#0a84ff',
  '#ff9f0a',
  '#30d158',
  '#ff375f',
  '#bf5af2',
  '#64d2ff',
  '#ff6961',
  '#ffd60a',
];
const PIECE_PALETTE = ['#0a84ff', '#d97724', '#0f766e', '#be185d', '#6d28d9', '#2563eb', '#b45309'];

const BUTTON_STYLES: { id: ButtonStyleId; label: string; defaultColor: string }[] = [
  { id: 'brass', label: 'Brass', defaultColor: '#d4a338' },
  { id: 'wood', label: 'Wood', defaultColor: '#6b4226' },
  { id: 'pearl', label: 'Pearl', defaultColor: '#f1ede4' },
  { id: 'matte', label: 'Matte', defaultColor: '#2c303a' },
  { id: 'stud', label: 'Stud', defaultColor: '#a8b2c1' },
];

const QUICK_ZONES: { value: ArrangementZone; label: string }[] = [
  { value: 'front_torso', label: 'Front Torso' },
  { value: 'back_torso', label: 'Back Torso' },
  { value: 'left_sleeve_front', label: 'L Sleeve' },
  { value: 'right_sleeve_front', label: 'R Sleeve' },
  { value: 'front_skirt', label: 'Front Skirt' },
  { value: 'back_skirt', label: 'Back Skirt' },
  { value: 'custom', label: 'Custom' },
];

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
  if (!a || !b) return '';
  if (a.cx !== undefined && a.cy !== undefined) {
    return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${a.cx.toFixed(2)} ${a.cy.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  }
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} L ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

function buildTorsoSilhouettePath(cx: number, isBack: boolean): string {
  const neckDip = isBack ? 12.2 : 18.2;
  return [
    `M ${cx - 18.5} 13.5`,
    `L ${cx - 6.8} 10`,
    `Q ${cx} ${neckDip} ${cx + 6.8} 10`,
    `L ${cx + 18.5} 13.5`,
    `Q ${cx + 19.5} 24.5 ${cx + 23.5} 32`,
    `Q ${cx + 20.5} 43 ${cx + 19.0} 47`,
    `Q ${cx + 23.0} 58 ${cx + 24.5} 64`,
    `L ${cx + 25.0} 84`,
    `L ${cx - 25.0} 84`,
    `L ${cx - 24.5} 64`,
    `Q ${cx - 23.0} 58 ${cx - 19.0} 47`,
    `Q ${cx - 20.5} 43 ${cx - 23.5} 32`,
    `Q ${cx - 19.5} 24.5 ${cx - 18.5} 13.5`,
    'Z',
  ].join(' ');
}

function evalRefMid(p: PatternPiece2D, edgeIdx: number, intLineId?: string): [number, number] | null {
  if (intLineId) {
    const line = p.internalLines?.find((l) => l.id === intLineId);
    const a = line?.points[edgeIdx];
    const b = line?.points[edgeIdx + 1];
    if (!a || !b) return null;
    return [0.5 * (a.x + b.x), 0.5 * (a.y + b.y)];
  }
  if (!p.points[edgeIdx]) return null;
  return evalPatternEdge(p.points, edgeIdx, 0.5);
}

function evalRefLengthCm(p: PatternPiece2D, edgeIdx: number, intLineId?: string): number {
  if (intLineId) {
    const line = p.internalLines?.find((l) => l.id === intLineId);
    const a = line?.points[edgeIdx];
    const b = line?.points[edgeIdx + 1];
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  if (!p.points[edgeIdx]) return 0;
  return measurePatternEdgeCm(p.points, edgeIdx);
}

function remapEdgeRecord<T>(rec: Record<number, T> | undefined, mapFn: (idx: number) => number | null): Record<number, T> | undefined {
  if (!rec) return undefined;
  const out: Record<number, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    const mapped = mapFn(Number(k));
    if (mapped !== null) out[mapped] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export const PatternEditor2D: React.FC<PatternEditor2DProps> = ({
  project,
  onChange,
  selectedPieceId,
  onSelectPiece,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onOpenTemplates,
}) => {
  const [tool, setTool] = useState<PatternTool>(() => (project.pieces.length === 0 ? 'draw' : 'edit'));
  const [drawZone, setDrawZone] = useState<ArrangementZone>('front_torso');
  const [inspectorTab, setInspectorTab] = useState<'panel' | 'seams' | 'fabric' | 'finishing'>('panel');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [viewBox, setViewBox] = useState({ x: -12, y: -12, w: 170, h: 122 });
  const [selectedVert, setSelectedVert] = useState<{ pieceId: string; vertIdx: number } | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<{ pieceId: string; edgeIdx: number } | null>(null);
  const [selectedIntLine, setSelectedIntLine] = useState<{ pieceId: string; lineId: string } | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<{ pieceId: string; edgeIdx: number; intLineId?: string } | null>(null);
  const [hoveredSeamId, setHoveredSeamId] = useState<string | null>(null);
  const [sewPending, setSewPending] = useState<{ pieceId: string; edgeIdx: number; internalLineId?: string } | null>(null);
  const [activeSeamColor, setActiveSeamColor] = useState<string>('auto');
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [intDraftPts, setIntDraftPts] = useState<{ x: number; y: number }[]>([]);
  const [cursorBoard, setCursorBoard] = useState<{ x: number; y: number } | null>(null);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showGuide, setShowGuide] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  // Button placement options
  const [buttonMode, setButtonMode] = useState<'single' | 'row'>('single');
  const [buttonRowCount, setButtonRowCount] = useState(4);
  const [buttonStyle, setButtonStyle] = useState<ButtonStyleId>('brass');
  const [buttonRadiusMm, setButtonRadiusMm] = useState(7.5);
  const [buttonColor, setButtonColor] = useState('#d4a338');
  const [buttonRowStart, setButtonRowStart] = useState<{ x: number; y: number; pieceId: string } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<
    | null
    | { kind: 'vertex'; pieceId: string; vertIdx: number; startX: number; startY: number; origPts: PatternPoint2D[] }
    | { kind: 'curve'; pieceId: string; edgeIdx: number }
    | { kind: 'button'; buttonId: string }
    | { kind: 'piece'; pieceId: string; startX: number; startY: number; origPts: PatternPoint2D[] }
    | { kind: 'pan'; startClientX: number; startClientY: number; origVB: typeof viewBox }
  >(null);

  // Auto-switch to Draw tool when canvas becomes completely blank
  useEffect(() => {
    if (project.pieces.length === 0) {
      setTool('draw');
      setSewPending(null);
      setSelectedEdge(null);
      setSelectedVert(null);
    }
  }, [project.pieces.length]);

  const selectedPiece = useMemo(
    () => project.pieces.find((p) => p.id === selectedPieceId) || project.pieces[0] || null,
    [project.pieces, selectedPieceId]
  );

  const activeEdgePiece = useMemo(() => {
    if (selectedEdge) return project.pieces.find((p) => p.id === selectedEdge.pieceId) || null;
    return selectedPiece;
  }, [project.pieces, selectedEdge, selectedPiece]);

  const activeEdgeIdx = selectedEdge && activeEdgePiece?.id === selectedEdge.pieceId ? selectedEdge.edgeIdx : 0;

  const clientToBoard = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (ctm && typeof svg.createSVGPoint === 'function') {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const svgPt = pt.matrixTransform(ctm.inverse());
      return {
        x: Math.round(svgPt.x * 2) / 2,
        y: Math.round(svgPt.y * 2) / 2,
      };
    }
    const rect = svg.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(rect.width, 1);
    const ny = (clientY - rect.top) / Math.max(rect.height, 1);
    return {
      x: Math.round((viewBox.x + nx * viewBox.w) * 2) / 2,
      y: Math.round((viewBox.y + ny * viewBox.h) * 2) / 2,
    };
  };

  const applyDrawSnap = (raw: { x: number; y: number }): { pt: { x: number; y: number }; gx: number | null; gy: number | null } => {
    if (draftPoints.length === 0) return { pt: raw, gx: null, gy: null };
    let sx = raw.x;
    let sy = raw.y;
    let gx: number | null = null;
    let gy: number | null = null;
    let bestDx = 1.25;
    let bestDy = 1.25;
    for (const dp of draftPoints) {
      const dx = Math.abs(raw.x - dp.x);
      if (dx < bestDx) {
        bestDx = dx;
        sx = dp.x;
        gx = dp.x;
      }
      const dy = Math.abs(raw.y - dp.y);
      if (dy < bestDy) {
        bestDy = dy;
        sy = dp.y;
        gy = dp.y;
      }
    }
    return { pt: { x: sx, y: sy }, gx, gy };
  };

  const fitPiecesInView = (pieces: PatternPiece2D[]) => {
    if (pieces.length === 0) {
      setViewBox({ x: -12, y: -4, w: 170, h: 112 });
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pieces) {
      for (const pt of p.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const pad = 18;
    const w = Math.max(90, maxX - minX + pad * 2);
    const h = Math.max(76, maxY - minY + pad * 2);
    setViewBox({ x: minX - pad, y: minY - pad, w, h });
  };

  const fitView = () => fitPiecesInView(project.pieces);

  const zoom = (factor: number) => {
    setViewBox((vb) => {
      const nw = Math.max(35, Math.min(440, vb.w * factor));
      const nh = Math.max(25, Math.min(340, vb.h * factor));
      return {
        x: vb.x + (vb.w - nw) * 0.5,
        y: vb.y + (vb.h - nh) * 0.5,
        w: nw,
        h: nh,
      };
    });
  };

  const selectTool = (nextTool: PatternTool) => {
    setTool(nextTool);
    setSewPending(null);
    setDraftPoints([]);
    setSnapGuides({ x: null, y: null });
    setIntDraftPts([]);
    setButtonRowStart(null);
    if (nextTool === 'sew') {
      setInspectorTab('seams');
      setInspectorOpen(true);
    } else if (nextTool === 'elastic' || nextTool === 'button' || nextTool === 'trim' || nextTool === 'internal') {
      setInspectorTab('finishing');
      setInspectorOpen(true);
    }
  };

  const updatePiece = (pieceId: string, updater: (p: PatternPiece2D) => PatternPiece2D) => {
    onChange({
      ...project,
      pieces: project.pieces.map((p) => (p.id === pieceId ? updater(p) : p)),
    });
  };

  const updateEdgeTrim = (pieceId: string, edgeIdx: number, updater: (cur: EdgeTrimSpec) => EdgeTrimSpec | undefined) => {
    updatePiece(pieceId, (p) => {
      const nextTrims = { ...(p.edgeTrims || {}) };
      const res = updater(nextTrims[edgeIdx] || {});
      if (!res || (!res.topstitch && !res.binding)) delete nextTrims[edgeIdx];
      else nextTrims[edgeIdx] = res;
      return { ...p, edgeTrims: nextTrims };
    });
  };

  const finishDraftPolygon = () => {
    if (draftPoints.length < 3) {
      setDraftPoints([]);
      setSnapGuides({ x: null, y: null });
      return;
    }
    const id = `panel_${Date.now()}`;
    const zoneLabel = QUICK_ZONES.find((z) => z.value === drawZone)?.label || `Panel ${project.pieces.length + 1}`;
    const isDuplicateZone = project.pieces.some((p) => p.arrangement === drawZone);
    const name = isDuplicateZone ? `${zoneLabel} ${project.pieces.length + 1}` : zoneLabel;
    const newPiece: PatternPiece2D = {
      id,
      name,
      color: PIECE_PALETTE[project.pieces.length % PIECE_PALETTE.length],
      thicknessMm: 2.2,
      points: draftPoints.map((pt, i) => ({ id: `${id}_${i}`, x: pt.x, y: pt.y })),
      pinnedEdges: [],
      arrangement: drawZone,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.2,
      wrapCurvature: drawZone.includes('sleeve') ? 0.85 : drawZone.includes('skirt') ? 0.72 : 0.48,
      rotateY: 0,
    };
    onChange({ ...project, pieces: [...project.pieces, newPiece] });
    onSelectPiece(id);
    setDraftPoints([]);
    setSnapGuides({ x: null, y: null });
    setTool('edit');
    setInspectorTab('panel');
  };

  const handleDeleteSelectedVertex = () => {
    if (!selectedVert) return;
    const target = project.pieces.find((p) => p.id === selectedVert.pieceId);
    if (!target || target.points.length <= 3) return;
    const vi = selectedVert.vertIdx;
    const nOld = target.points.length;
    const removedEdgeA = vi;
    const removedEdgeB = (vi - 1 + nOld) % nOld;

    const remapEdge = (e: number): number | null => {
      if (e === removedEdgeA || e === removedEdgeB) return null;
      return e > vi ? e - 1 : e;
    };

    const nextPieces = project.pieces.map((p) => {
      if (p.id !== target.id) return p;
      const pts = p.points.filter((_, idx) => idx !== vi);
      // Clear Bezier curve on merged edge where vertex was removed so it stays clean
      const prevIdxAfter = (vi - 1 + pts.length) % pts.length;
      if (pts[prevIdxAfter]) {
        pts[prevIdxAfter] = { ...pts[prevIdxAfter], cx: undefined, cy: undefined };
      }
      return {
        ...p,
        points: pts,
        pinnedEdges: p.pinnedEdges.map(remapEdge).filter((x): x is number => x !== null),
        elasticEdges: remapEdgeRecord(p.elasticEdges, remapEdge),
        edgeTrims: remapEdgeRecord(p.edgeTrims, remapEdge),
      };
    });

    const nextSeams: SeamLink[] = [];
    for (const s of project.seams) {
      let eA = s.edgeA;
      let eB = s.edgeB;
      if (s.pieceA === target.id && !s.internalLineA) {
        const m = remapEdge(eA);
        if (m === null) continue;
        eA = m;
      }
      if (s.pieceB === target.id && !s.internalLineB) {
        const m = remapEdge(eB);
        if (m === null) continue;
        eB = m;
      }
      nextSeams.push({ ...s, edgeA: eA, edgeB: eB });
    }

    onChange({ ...project, pieces: nextPieces, seams: nextSeams });
    setSelectedVert(null);
    setSelectedEdge(null);
  };

  // Keyboard shortcuts scoped to active 2D CAD drafting/editing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (tool === 'draw') {
        if (e.key === 'Enter' && draftPoints.length >= 3) {
          e.preventDefault();
          finishDraftPolygon();
        } else if (e.key === 'Backspace' && draftPoints.length > 0) {
          e.preventDefault();
          setDraftPoints((prev) => prev.slice(0, -1));
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraftPoints([]);
          setSnapGuides({ x: null, y: null });
        }
      } else if (tool === 'sew' && e.key === 'Escape' && sewPending) {
        e.preventDefault();
        setSewPending(null);
      } else if (tool === 'edit' && (e.key === 'Delete' || e.key === 'Backspace') && selectedVert) {
        e.preventDefault();
        handleDeleteSelectedVertex();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const addQuickPiece = (kind: 'rect' | 'sleeve' | 'skirt') => {
    const idx = project.pieces.length;
    const maxBoardX =
      project.pieces.length > 0
        ? Math.max(...project.pieces.flatMap((p) => p.points.map((pt) => pt.x))) + 14
        : 16;
    const oy = 14;
    const id = `piece_${Date.now()}`;
    const color = PIECE_PALETTE[idx % PIECE_PALETTE.length];

    let points: PatternPoint2D[];
    let name = `Panel ${idx + 1}`;
    let arrangement: ArrangementZone = 'front_torso';
    let wrapCurvature = 0.55;

    if (kind === 'sleeve') {
      name = idx % 2 === 0 ? 'Left Sleeve' : 'Right Sleeve';
      arrangement = idx % 2 === 0 ? 'left_sleeve_front' : 'right_sleeve_front';
      wrapCurvature = 0.85;
      points = [
        { id: `${id}_0`, x: maxBoardX, y: oy + 6, cx: maxBoardX + 14, cy: oy - 4 },
        { id: `${id}_1`, x: maxBoardX + 28, y: oy + 6 },
        { id: `${id}_2`, x: maxBoardX + 24, y: oy + 46 },
        { id: `${id}_3`, x: maxBoardX + 4, y: oy + 46 },
      ];
    } else if (kind === 'skirt') {
      name = `Skirt Panel ${idx + 1}`;
      arrangement = idx % 2 === 0 ? 'front_skirt' : 'back_skirt';
      wrapCurvature = 0.72;
      points = [
        { id: `${id}_0`, x: maxBoardX + 6, y: oy },
        { id: `${id}_1`, x: maxBoardX + 42, y: oy },
        { id: `${id}_2`, x: maxBoardX + 54, y: oy + 66 },
        { id: `${id}_3`, x: maxBoardX - 6, y: oy + 66 },
      ];
    } else {
      name = `Panel ${idx + 1}`;
      points = [
        { id: `${id}_0`, x: maxBoardX, y: oy },
        { id: `${id}_1`, x: maxBoardX + 38, y: oy },
        { id: `${id}_2`, x: maxBoardX + 38, y: oy + 52 },
        { id: `${id}_3`, x: maxBoardX, y: oy + 52 },
      ];
    }

    const newPiece: PatternPiece2D = {
      id,
      name,
      color,
      thicknessMm: 2.2,
      points,
      pinnedEdges: kind === 'skirt' ? [0] : [],
      arrangement,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.2,
      wrapCurvature,
      rotateY: 0,
    };
    const nextPieces = [...project.pieces, newPiece];
    onChange({ ...project, pieces: nextPieces });
    onSelectPiece(id);
    setAddMenuOpen(false);
    setTool('edit');
    fitPiecesInView(nextPieces);
  };

  /** 1-Click "Copy as Back Panel" — mirrors X cleanly to the right with 14cm gap and flips arrangement zone! */
  const handleCopyAsBackPanel = () => {
    if (!selectedPiece) return;
    const allXs = project.pieces.flatMap((p) => p.points.map((pt) => pt.x));
    const maxBoardX = allXs.length > 0 ? Math.max(...allXs) : 60;
    const oldXs = selectedPiece.points.map((pt) => pt.x);
    const oldMinX = Math.min(...oldXs);
    const oldMaxX = Math.max(...oldXs);
    const oldCx = 0.5 * (oldMinX + oldMaxX);
    const halfW = 0.5 * (oldMaxX - oldMinX);
    const newCx = Math.round((maxBoardX + 14 + halfW) * 2) / 2;

    const newId = `back_${Date.now()}`;
    const baseName = selectedPiece.name.replace(/\s*\((Front|Back|Mirror)\)\s*$/i, '').trim();
    const oppZone = getOppositeBackZone(selectedPiece.arrangement);
    const tag = oppZone.includes('back') ? 'Back' : oppZone.includes('front') ? 'Front' : 'Copy';

    const copiedPts: PatternPoint2D[] = selectedPiece.points.map((pt, i) => ({
      id: `${newId}_${i}`,
      x: Math.round((newCx - (pt.x - oldCx)) * 2) / 2,
      y: pt.y,
      cx: pt.cx !== undefined ? Math.round((newCx - (pt.cx - oldCx)) * 2) / 2 : undefined,
      cy: pt.cy,
    }));

    const backCol = PIECE_PALETTE[(project.pieces.length + 1) % PIECE_PALETTE.length];
    const copy: PatternPiece2D = {
      ...selectedPiece,
      id: newId,
      name: `${baseName} (${tag})`,
      color: backCol === selectedPiece.color ? '#2563eb' : backCol,
      arrangement: oppZone,
      points: copiedPts,
      hostPieceId: undefined,
      hostInternalLineId: undefined,
      internalLines: undefined,
    };
    const nextPieces = [...project.pieces, copy];
    onChange({ ...project, pieces: nextPieces });
    onSelectPiece(newId);
    fitPiecesInView(nextPieces);
  };

  const handleMirrorPiece = () => {
    if (!selectedPiece) return;
    const maxX = Math.max(...selectedPiece.points.map((pt) => pt.x));
    const axisX = maxX + 10;
    const newId = `mir_${Date.now()}`;
    const mirroredPts: PatternPoint2D[] = selectedPiece.points.map((pt, i) => ({
      id: `${newId}_${i}`,
      x: Math.round((2 * axisX - pt.x) * 2) / 2,
      y: pt.y,
      cx: pt.cx !== undefined ? Math.round((2 * axisX - pt.cx) * 2) / 2 : undefined,
      cy: pt.cy,
    }));
    const copy: PatternPiece2D = {
      ...selectedPiece,
      id: newId,
      name: `${selectedPiece.name} (Mirror)`,
      arrangement: getOppositeBackZone(selectedPiece.arrangement),
      points: mirroredPts,
      hostPieceId: undefined,
      hostInternalLineId: undefined,
    };
    const nextPieces = [...project.pieces, copy];
    onChange({ ...project, pieces: nextPieces });
    onSelectPiece(newId);
    fitPiecesInView(nextPieces);
  };

  const handleAddPocket = () => {
    const host = selectedPiece;
    if (!host) return;
    const xs = host.points.map((p) => p.x);
    const ys = host.points.map((p) => p.y);
    const hCx = (Math.min(...xs) + Math.max(...xs)) * 0.5;
    const hCy = (Math.min(...ys) + Math.max(...ys)) * 0.5 + 4;
    const pw = 14;
    const ph = 14;
    const stamp = Date.now();
    const lineId = `pk_line_${stamp}`;
    const pkId = `pocket_${stamp}`;
    const rightBoardX = Math.max(...project.pieces.flatMap((p) => p.points.map((pt) => pt.x))) + 12;

    const newLine: InternalLine2D = {
      id: lineId,
      name: 'Pocket Line',
      kind: 'stitch',
      points: [
        { x: Math.round(hCx + pw * 0.5), y: Math.round(hCy - ph * 0.5) },
        { x: Math.round(hCx + pw * 0.5), y: Math.round(hCy + ph * 0.5) },
        { x: Math.round(hCx - pw * 0.5), y: Math.round(hCy + ph * 0.5) },
        { x: Math.round(hCx - pw * 0.5), y: Math.round(hCy - ph * 0.5) },
      ],
    };

    const pocketPiece: PatternPiece2D = {
      id: pkId,
      name: 'Patch Pocket',
      color: '#b45309',
      thicknessMm: host.thicknessMm ?? 2.8,
      hostPieceId: host.id,
      hostInternalLineId: lineId,
      points: [
        { id: `${pkId}_0`, x: rightBoardX, y: Math.round(hCy - ph * 0.5) },
        { id: `${pkId}_1`, x: rightBoardX + pw, y: Math.round(hCy - ph * 0.5) },
        { id: `${pkId}_2`, x: rightBoardX + pw, y: Math.round(hCy + ph * 0.5) },
        { id: `${pkId}_3`, x: rightBoardX, y: Math.round(hCy + ph * 0.5) },
      ],
      pinnedEdges: [],
      arrangement: host.arrangement,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.2,
      wrapCurvature: host.wrapCurvature,
      rotateY: 0,
      edgeTrims: {
        0: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 4, spi: 10 } },
        1: { topstitch: { style: 'single', color: '#fef3c7', offsetMm: 3, spi: 10 } },
        2: { topstitch: { style: 'single', color: '#fef3c7', offsetMm: 3, spi: 10 } },
        3: { topstitch: { style: 'single', color: '#fef3c7', offsetMm: 3, spi: 10 } },
      },
    };

    const newSeams: SeamLink[] = [
      { id: `${pkId}_s0`, pieceA: pkId, edgeA: 1, pieceB: host.id, edgeB: 0, internalLineB: lineId, reversed: false, color: '#64d2ff' },
      { id: `${pkId}_s1`, pieceA: pkId, edgeA: 2, pieceB: host.id, edgeB: 1, internalLineB: lineId, reversed: false, color: '#64d2ff' },
      { id: `${pkId}_s2`, pieceA: pkId, edgeA: 3, pieceB: host.id, edgeB: 2, internalLineB: lineId, reversed: false, color: '#64d2ff' },
    ];

    const nextPieces = [
      ...project.pieces.map((p) =>
        p.id === host.id ? { ...p, internalLines: [...(p.internalLines || []), newLine] } : p
      ),
      pocketPiece,
    ];
    onChange({ ...project, pieces: nextPieces, seams: [...project.seams, ...newSeams] });
    onSelectPiece(pkId);
    setInspectorTab('seams');
    setInspectorOpen(true);
    fitPiecesInView(nextPieces);
  };

  const handleDeletePiece = (pieceId: string) => {
    const remaining = project.pieces.filter((p) => p.id !== pieceId);
    const remainingSeams = project.seams.filter((s) => s.pieceA !== pieceId && s.pieceB !== pieceId);
    const remainingBtns = (project.buttons || []).filter((b) => b.pieceId !== pieceId);
    onChange({ ...project, pieces: remaining, seams: remainingSeams, buttons: remainingBtns });
    onSelectPiece(remaining[0]?.id ?? null);
  };

  /** Insert vertex on edge AND safely remap all seam, pin, elastic & trim indices! */
  const handleInsertPointOnEdge = (pieceId: string, edgeIdx: number) => {
    const target = project.pieces.find((p) => p.id === pieceId);
    if (!target) return;
    const mid = evalPatternEdge(target.points, edgeIdx, 0.5);
    const shiftUp = (e: number) => (e > edgeIdx ? e + 1 : e);

    const nextPieces = project.pieces.map((p) => {
      if (p.id !== pieceId) return p;
      const nextPts = [...p.points];
      nextPts[edgeIdx] = { ...nextPts[edgeIdx], cx: undefined, cy: undefined };
      nextPts.splice(edgeIdx + 1, 0, {
        id: `pt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        x: Math.round(mid[0] * 2) / 2,
        y: Math.round(mid[1] * 2) / 2,
      });
      return {
        ...p,
        points: nextPts,
        pinnedEdges: p.pinnedEdges.map(shiftUp),
        elasticEdges: remapEdgeRecord(p.elasticEdges, shiftUp),
        edgeTrims: remapEdgeRecord(p.edgeTrims, shiftUp),
      };
    });

    const nextSeams = project.seams.map((s) => ({
      ...s,
      edgeA: s.pieceA === pieceId && !s.internalLineA ? shiftUp(s.edgeA) : s.edgeA,
      edgeB: s.pieceB === pieceId && !s.internalLineB ? shiftUp(s.edgeB) : s.edgeB,
    }));

    onChange({ ...project, pieces: nextPieces, seams: nextSeams });
  };

  const resolveSeamColor = (preferred?: string): string => {
    if (preferred && preferred !== 'auto') return preferred;
    if (activeSeamColor !== 'auto') return activeSeamColor;
    return SEAM_PALETTE[project.seams.length % SEAM_PALETTE.length];
  };

  const handleEdgeClick = (e: React.MouseEvent, pieceId: string, edgeIdx: number) => {
    e.stopPropagation();
    onSelectPiece(pieceId);
    setSelectedEdge({ pieceId, edgeIdx });
    setSelectedIntLine(null);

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

    if (tool === 'elastic') {
      setInspectorTab('finishing');
      setInspectorOpen(true);
      updatePiece(pieceId, (p) => {
        const nextEl = { ...(p.elasticEdges || {}) };
        if (nextEl[edgeIdx]) delete nextEl[edgeIdx];
        else nextEl[edgeIdx] = { ratio: 0.72, strength: 0.85 };
        return { ...p, elasticEdges: nextEl };
      });
      return;
    }

    if (tool === 'trim') {
      setInspectorTab('finishing');
      setInspectorOpen(true);
      return;
    }

    if (tool === 'sew') {
      if (!sewPending) {
        setSewPending({ pieceId, edgeIdx });
      } else {
        if (sewPending.pieceId === pieceId && sewPending.edgeIdx === edgeIdx && !sewPending.internalLineId) {
          setSewPending(null);
          return;
        }
        const pA = project.pieces.find((p) => p.id === sewPending.pieceId);
        const pB = project.pieces.find((p) => p.id === pieceId);
        const autoRev =
          pA && pB
            ? computeAutoSeamReversed(
                pA,
                sewPending.edgeIdx,
                pB,
                edgeIdx,
                project.pieces,
                sewPending.internalLineId,
                undefined
              )
            : true;

        const newSeam: SeamLink = {
          id: `seam_${Date.now()}`,
          pieceA: sewPending.pieceId,
          edgeA: sewPending.edgeIdx,
          internalLineA: sewPending.internalLineId,
          pieceB: pieceId,
          edgeB: edgeIdx,
          reversed: autoRev,
          color: resolveSeamColor(),
        };
        onChange({ ...project, seams: [...project.seams, newSeam] });
        setSewPending(null);
        setInspectorTab('seams');
      }
    }
  };

  const handleInternalSegClick = (e: React.MouseEvent, pieceId: string, lineId: string, segIdx: number) => {
    e.stopPropagation();
    onSelectPiece(pieceId);
    setSelectedIntLine({ pieceId, lineId });

    if (tool === 'trim') {
      setInspectorTab('finishing');
      setInspectorOpen(true);
      return;
    }

    if (tool === 'sew') {
      if (!sewPending) {
        setSewPending({ pieceId, edgeIdx: segIdx, internalLineId: lineId });
      } else {
        const pA = project.pieces.find((p) => p.id === sewPending.pieceId);
        const pB = project.pieces.find((p) => p.id === pieceId);
        const autoRev =
          pA && pB
            ? computeAutoSeamReversed(
                pA,
                sewPending.edgeIdx,
                pB,
                segIdx,
                project.pieces,
                sewPending.internalLineId,
                lineId
              )
            : false;

        const newSeam: SeamLink = {
          id: `seam_${Date.now()}`,
          pieceA: sewPending.pieceId,
          edgeA: sewPending.edgeIdx,
          internalLineA: sewPending.internalLineId,
          pieceB: pieceId,
          edgeB: segIdx,
          internalLineB: lineId,
          reversed: autoRev,
          color: resolveSeamColor('#64d2ff'),
        };
        onChange({ ...project, seams: [...project.seams, newSeam] });
        setSewPending(null);
        setInspectorTab('seams');
      }
    }
  };

  const handlePieceBodyPointerDown = (e: React.PointerEvent, piece: PatternPiece2D) => {
    if (tool === 'draw') return; // Allow clicking straight over silhouette/board while drawing
    e.stopPropagation();
    onSelectPiece(piece.id);
    const pt = clientToBoard(e.clientX, e.clientY);

    if (tool === 'internal') {
      setIntDraftPts((prev) => [...prev, pt]);
      return;
    }

    if (tool === 'button') {
      if (buttonMode === 'single') {
        const newBtn: PatternButton2D = {
          id: `btn_${Date.now()}`,
          pieceId: piece.id,
          x: pt.x,
          y: pt.y,
          radiusMm: buttonRadiusMm,
          style: buttonStyle,
          color: buttonColor,
        };
        onChange({ ...project, buttons: [...(project.buttons || []), newBtn] });
      } else {
        if (!buttonRowStart || buttonRowStart.pieceId !== piece.id) {
          setButtonRowStart({ x: pt.x, y: pt.y, pieceId: piece.id });
        } else {
          const count = Math.max(2, Math.min(8, buttonRowCount));
          const added: PatternButton2D[] = [];
          const stamp = Date.now();
          for (let i = 0; i < count; i++) {
            const t = i / (count - 1);
            added.push({
              id: `btn_${stamp}_${i}`,
              pieceId: piece.id,
              x: Math.round((buttonRowStart.x + (pt.x - buttonRowStart.x) * t) * 2) / 2,
              y: Math.round((buttonRowStart.y + (pt.y - buttonRowStart.y) * t) * 2) / 2,
              radiusMm: buttonRadiusMm,
              style: buttonStyle,
              color: buttonColor,
            });
          }
          onChange({ ...project, buttons: [...(project.buttons || []), ...added] });
          setButtonRowStart(null);
        }
      }
      return;
    }

    if (tool === 'edit') {
      svgRef.current?.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'piece',
        pieceId: piece.id,
        startX: pt.x,
        startY: pt.y,
        origPts: piece.points.map((v) => ({ ...v })),
      };
    }
  };

  const finishInternalLine = (kind: 'stitch' | 'fold' = 'stitch') => {
    if (!selectedPiece || intDraftPts.length < 2) {
      setIntDraftPts([]);
      return;
    }
    const lineId = `int_${Date.now()}`;
    const newLine: InternalLine2D = {
      id: lineId,
      name:
        kind === 'fold'
          ? `Fold Line ${(selectedPiece.internalLines?.length || 0) + 1}`
          : `Stitch Line ${(selectedPiece.internalLines?.length || 0) + 1}`,
      kind,
      points: intDraftPts,
      topstitch: kind === 'stitch' ? { style: 'single', color: '#fef08a', offsetMm: 3, spi: 10 } : undefined,
    };
    updatePiece(selectedPiece.id, (p) => ({
      ...p,
      internalLines: [...(p.internalLines || []), newLine],
    }));
    setSelectedIntLine({ pieceId: selectedPiece.id, lineId });
    setIntDraftPts([]);
    setInspectorTab('finishing');
    setTool('edit');
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.altKey) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { kind: 'pan', startClientX: e.clientX, startClientY: e.clientY, origVB: { ...viewBox } };
      return;
    }
    if (tool === 'draw') {
      const raw = clientToBoard(e.clientX, e.clientY);
      const { pt } = applyDrawSnap(raw);
      if (draftPoints.length >= 3) {
        const d0 = Math.hypot(raw.x - draftPoints[0].x, raw.y - draftPoints[0].y);
        if (d0 < 4.5) {
          finishDraftPolygon();
          return;
        }
      }
      setDraftPoints((prev) => [...prev, pt]);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const raw = clientToBoard(e.clientX, e.clientY);
    if (tool === 'draw' && draftPoints.length > 0) {
      const snapped = applyDrawSnap(raw);
      setCursorBoard(snapped.pt);
      setSnapGuides({ x: snapped.gx, y: snapped.gy });
    } else {
      setCursorBoard(raw);
      if (snapGuides.x !== null || snapGuides.y !== null) setSnapGuides({ x: null, y: null });
    }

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
      const dx = raw.x - drag.startX;
      const dy = raw.y - drag.startY;
      const n = drag.origPts.length;
      const prevIdx = (drag.vertIdx - 1 + n) % n;
      updatePiece(drag.pieceId, (p) => ({
        ...p,
        points: drag.origPts.map((v, i) => {
          if (i === drag.vertIdx) {
            return {
              ...v,
              x: Math.round((v.x + dx) * 2) / 2,
              y: Math.round((v.y + dy) * 2) / 2,
              cx: v.cx !== undefined ? Math.round((v.cx + dx * 0.5) * 2) / 2 : undefined,
              cy: v.cy !== undefined ? Math.round((v.cy + dy * 0.5) * 2) / 2 : undefined,
            };
          }
          if (i === prevIdx && v.cx !== undefined && v.cy !== undefined) {
            return {
              ...v,
              cx: Math.round((v.cx + dx * 0.5) * 2) / 2,
              cy: Math.round((v.cy + dy * 0.5) * 2) / 2,
            };
          }
          return v;
        }),
      }));
      return;
    }

    // Direct On-Curve Midpoint Bending! Quadratic Bezier passes straight through cursor (raw.x, raw.y)!
    if (drag.kind === 'curve') {
      updatePiece(drag.pieceId, (p) => {
        const a = p.points[drag.edgeIdx];
        const b = p.points[(drag.edgeIdx + 1) % p.points.length];
        if (!a || !b) return p;
        const cx = Math.round((2 * raw.x - 0.5 * (a.x + b.x)) * 2) / 2;
        const cy = Math.round((2 * raw.y - 0.5 * (a.y + b.y)) * 2) / 2;
        return {
          ...p,
          points: p.points.map((v, i) => (i === drag.edgeIdx ? { ...v, cx, cy } : v)),
        };
      });
      return;
    }

    if (drag.kind === 'button') {
      onChange({
        ...project,
        buttons: (project.buttons || []).map((b) =>
          b.id === drag.buttonId ? { ...b, x: raw.x, y: raw.y } : b
        ),
      });
      return;
    }

    if (drag.kind === 'piece') {
      const dx = raw.x - drag.startX;
      const dy = raw.y - drag.startY;
      onChange({
        ...project,
        pieces: project.pieces.map((p) =>
          p.id !== drag.pieceId
            ? p
            : {
                ...p,
                points: drag.origPts.map((v) => ({
                  ...v,
                  x: Math.round((v.x + dx) * 2) / 2,
                  y: Math.round((v.y + dy) * 2) / 2,
                  cx: v.cx !== undefined ? Math.round((v.cx + dx) * 2) / 2 : undefined,
                  cy: v.cy !== undefined ? Math.round((v.cy + dy) * 2) / 2 : undefined,
                })),
              }
        ),
      });
    }
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  // Precompute seam connector lines + numbered badges on BOTH edges
  const seamVisuals = useMemo(() => {
    const out: {
      seam: SeamLink;
      num: number;
      ticks: { x1: number; y1: number; x2: number; y2: number }[];
      midA: [number, number] | null;
      midB: [number, number] | null;
    }[] = [];
    const pMap = new Map(project.pieces.map((p) => [p.id, p]));

    const evalRef = (p: PatternPiece2D, edgeIdx: number, intLineId: string | undefined, t: number): [number, number] | null => {
      if (intLineId) {
        const line = p.internalLines?.find((l) => l.id === intLineId);
        const a = line?.points[edgeIdx];
        const b = line?.points[edgeIdx + 1];
        if (!a || !b) return null;
        return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
      }
      if (!p.points[edgeIdx]) return null;
      return evalPatternEdge(p.points, edgeIdx, t);
    };

    project.seams.forEach((s, idx) => {
      const pa = pMap.get(s.pieceA);
      const pb = pMap.get(s.pieceB);
      if (!pa || !pb) return;
      const ticks: { x1: number; y1: number; x2: number; y2: number }[] = [];
      for (const t of [0.22, 0.5, 0.78]) {
        const p1 = evalRef(pa, s.edgeA, s.internalLineA, t);
        const p2 = evalRef(pb, s.edgeB, s.internalLineB, s.reversed ? 1 - t : t);
        if (p1 && p2) ticks.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] });
      }
      if (ticks.length > 0) {
        out.push({
          seam: s,
          num: idx + 1,
          ticks,
          midA: evalRefMid(pa, s.edgeA, s.internalLineA),
          midB: evalRefMid(pb, s.edgeB, s.internalLineB),
        });
      }
    });
    return out;
  }, [project]);

  const sewPendingMid = useMemo(() => {
    if (!sewPending) return null;
    const p = project.pieces.find((x) => x.id === sewPending.pieceId);
    if (!p) return null;
    return evalRefMid(p, sewPending.edgeIdx, sewPending.internalLineId);
  }, [sewPending, project.pieces]);

  const activeEdgeElastic = activeEdgePiece?.elasticEdges?.[activeEdgeIdx];
  const activeEdgeTrim = activeEdgePiece?.edgeTrims?.[activeEdgeIdx];

  const isAnchorGroup = tool === 'pin' || tool === 'elastic';
  const isDetailGroup = tool === 'button' || tool === 'trim' || tool === 'internal';
  const nearCloseStart =
    tool === 'draw' &&
    draftPoints.length >= 3 &&
    cursorBoard !== null &&
    Math.hypot(cursorBoard.x - draftPoints[0].x, cursorBoard.y - draftPoints[0].y) < 4.5;

  const liveSegLenCm =
    tool === 'draw' && draftPoints.length > 0 && cursorBoard
      ? Math.hypot(
          cursorBoard.x - draftPoints[draftPoints.length - 1].x,
          cursorBoard.y - draftPoints[draftPoints.length - 1].y
        )
      : 0;

  return (
    <div className="flex h-full flex-col bg-[#121419] text-[#e5e9f0]">
      {/* Interactive Full-Bleed 2D CAD Canvas with Floating Apple Glass Controls */}
      <div className="relative min-h-[260px] flex-1 overflow-hidden bg-[#111318]">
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
            tool === 'draw' || tool === 'internal' || tool === 'button'
              ? 'cursor-crosshair'
              : tool === 'sew'
                ? 'cursor-pointer'
                : 'cursor-default'
          }`}
        >
          <defs>
            <pattern id="appleMinorGrid" width="2" height="2" patternUnits="userSpaceOnUse">
              <path d="M 2 0 L 0 0 0 2" fill="none" stroke="rgba(255,255,255,0.028)" strokeWidth="0.18" />
            </pattern>
            <pattern id="appleMajorGrid" width="10" height="10" patternUnits="userSpaceOnUse">
              <rect width="10" height="10" fill="url(#appleMinorGrid)" />
              <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(255,255,255,0.075)" strokeWidth="0.28" />
            </pattern>
          </defs>
          <rect
            x={viewBox.x - 240}
            y={viewBox.y - 240}
            width={viewBox.w + 480}
            height={viewBox.h + 480}
            fill="url(#appleMajorGrid)"
          />

          {/* Subtle 1:1 cm Avatar Body Reference Silhouette */}
          {showGuide && (
            <g pointerEvents="none" opacity={0.9}>
              <path
                d={buildTorsoSilhouettePath(35, false)}
                fill="rgba(255,255,255,0.015)"
                stroke="rgba(255,255,255,0.10)"
                strokeWidth="0.4"
                strokeDasharray="1.8 1.5"
              />
              <path
                d={buildTorsoSilhouettePath(105, true)}
                fill="rgba(255,255,255,0.015)"
                stroke="rgba(255,255,255,0.10)"
                strokeWidth="0.4"
                strokeDasharray="1.8 1.5"
              />
              {/* Horizontal anatomical guides */}
              <line x1="8" y1="47" x2="132" y2="47" stroke="rgba(255,255,255,0.05)" strokeWidth="0.28" strokeDasharray="1 2" />
              <line x1="8" y1="62" x2="132" y2="62" stroke="rgba(255,255,255,0.05)" strokeWidth="0.28" strokeDasharray="1 2" />
              <text x="35" y="7.2" textAnchor="middle" fill="rgba(255,255,255,0.22)" fontSize="2.2" fontWeight="600">
                FRONT GUIDE · 1:1 cm
              </text>
              <text x="105" y="7.2" textAnchor="middle" fill="rgba(255,255,255,0.22)" fontSize="2.2" fontWeight="600">
                BACK GUIDE · 1:1 cm
              </text>
              <text x="6.5" y="13.8" textAnchor="end" fill="rgba(255,255,255,0.18)" fontSize="1.9">Shoulder</text>
              <text x="6.5" y="47.5" textAnchor="end" fill="rgba(255,255,255,0.18)" fontSize="1.9">Waist</text>
              <text x="6.5" y="62.5" textAnchor="end" fill="rgba(255,255,255,0.18)" fontSize="1.9">Hip</text>
              <text x="6.5" y="84.5" textAnchor="end" fill="rgba(255,255,255,0.18)" fontSize="1.9">Hem</text>
            </g>
          )}

          {/* Smart Orthogonal Alignment Snap Guides while drawing */}
          {tool === 'draw' && (snapGuides.x !== null || snapGuides.y !== null) && (
            <g pointerEvents="none">
              {snapGuides.x !== null && (
                <line
                  x1={snapGuides.x}
                  y1={viewBox.y - 100}
                  x2={snapGuides.x}
                  y2={viewBox.y + viewBox.h + 100}
                  stroke="#64d2ff"
                  strokeWidth="0.28"
                  strokeDasharray="1.4 1.2"
                  opacity={0.7}
                />
              )}
              {snapGuides.y !== null && (
                <line
                  x1={viewBox.x - 100}
                  y1={snapGuides.y}
                  x2={viewBox.x + viewBox.w + 100}
                  y2={snapGuides.y}
                  stroke="#64d2ff"
                  strokeWidth="0.28"
                  strokeDasharray="1.4 1.2"
                  opacity={0.7}
                />
              )}
            </g>
          )}

          {/* Color-Coded Sewing Connector Threads */}
          {seamVisuals.map(({ seam, ticks }) => {
            const isHi = hoveredSeamId === seam.id;
            return (
              <g key={seam.id} opacity={hoveredSeamId ? (isHi ? 1 : 0.25) : 0.78} pointerEvents="none">
                {ticks.map((tk, i) => (
                  <line
                    key={i}
                    x1={tk.x1}
                    y1={tk.y1}
                    x2={tk.x2}
                    y2={tk.y2}
                    stroke={seam.color}
                    strokeWidth={isHi ? (i === 1 ? 0.95 : 0.6) : i === 1 ? 0.55 : 0.34}
                    strokeDasharray={i === 1 ? '1.8 1.1' : '0.8 1.3'}
                  />
                ))}
              </g>
            );
          })}

          {/* Pattern Pieces */}
          {project.pieces.map((piece) => {
            const isSel = selectedPiece?.id === piece.id;
            const pathD = buildSvgPath(piece.points);
            const cx = piece.points.reduce((s, p) => s + p.x, 0) / Math.max(piece.points.length, 1);
            const cy = piece.points.reduce((s, p) => s + p.y, 0) / Math.max(piece.points.length, 1);

            return (
              <g key={piece.id}>
                <path
                  d={pathD}
                  fill={piece.color}
                  fillOpacity={isSel ? 0.28 : 0.17}
                  stroke={isSel ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.34)'}
                  strokeWidth={isSel ? 0.62 : 0.42}
                  onPointerDown={(e) => handlePieceBodyPointerDown(e, piece)}
                />

                {/* Piece Title Badge */}
                <text
                  x={cx}
                  y={cy - 0.8}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="2.8"
                  fontWeight="600"
                  pointerEvents="none"
                >
                  {piece.name}
                </text>
                <text
                  x={cx}
                  y={cy + 2.8}
                  textAnchor="middle"
                  fill="rgba(226,232,240,0.68)"
                  fontSize="1.95"
                  pointerEvents="none"
                >
                  {piece.hostPieceId ? 'patch pocket' : piece.arrangement.replace(/_/g, ' ')} · {(piece.thicknessMm ?? 2.2).toFixed(1)}mm
                </text>

                {/* Internal Lines */}
                {(piece.internalLines || []).map((line) => {
                  const isLSel = selectedIntLine?.pieceId === piece.id && selectedIntLine.lineId === line.id;
                  const strokeCol = line.kind === 'fold' ? '#bf5af2' : '#64d2ff';
                  return (
                    <g key={line.id}>
                      {line.points.slice(0, -1).map((a, sIdx) => {
                        const b = line.points[sIdx + 1];
                        const isPend =
                          sewPending?.pieceId === piece.id &&
                          sewPending.internalLineId === line.id &&
                          sewPending.edgeIdx === sIdx;
                        const isHov =
                          hoveredEdge?.pieceId === piece.id &&
                          hoveredEdge.intLineId === line.id &&
                          hoveredEdge.edgeIdx === sIdx;
                        return (
                          <g key={sIdx}>
                            <line
                              x1={a.x}
                              y1={a.y}
                              x2={b.x}
                              y2={b.y}
                              stroke={isPend ? '#ffd60a' : isHov ? '#ffffff' : strokeCol}
                              strokeWidth={isLSel || isPend || isHov ? 1.15 : 0.65}
                              strokeDasharray={line.kind === 'fold' ? '2.2 1.0 0.6 1.0' : '1.4 0.9'}
                            />
                            <line
                              x1={a.x}
                              y1={a.y}
                              x2={b.x}
                              y2={b.y}
                              stroke="transparent"
                              strokeWidth={3.8}
                              onPointerEnter={() => setHoveredEdge({ pieceId: piece.id, edgeIdx: sIdx, intLineId: line.id })}
                              onPointerLeave={() => setHoveredEdge(null)}
                              onClick={(e) => handleInternalSegClick(e, piece.id, line.id, sIdx)}
                            />
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

                {/* Individual Outer Edges */}
                {piece.points.map((pt, eIdx) => {
                  const edgeD = buildEdgePath(piece.points, eIdx);
                  const isPinned = piece.pinnedEdges.includes(eIdx);
                  const elastic = piece.elasticEdges?.[eIdx];
                  const trim = piece.edgeTrims?.[eIdx];
                  const seamHit = project.seams.find(
                    (s) =>
                      (!s.internalLineA && s.pieceA === piece.id && s.edgeA === eIdx) ||
                      (!s.internalLineB && s.pieceB === piece.id && s.edgeB === eIdx)
                  );
                  const isSeamHi = seamHit && hoveredSeamId === seamHit.id;
                  const isPending =
                    sewPending?.pieceId === piece.id &&
                    !sewPending.internalLineId &&
                    sewPending.edgeIdx === eIdx;
                  const isHov =
                    hoveredEdge?.pieceId === piece.id &&
                    !hoveredEdge.intLineId &&
                    hoveredEdge.edgeIdx === eIdx;
                  const isEdgeSel = selectedEdge?.pieceId === piece.id && selectedEdge.edgeIdx === eIdx;
                  const mid = evalPatternEdge(piece.points, eIdx, 0.5);
                  const lenCm = measurePatternEdgeCm(piece.points, eIdx);
                  const showLen = (showDimensions && isSel && lenCm > 3) || (tool === 'sew' && isHov);

                  const pendingCol = activeSeamColor !== 'auto' ? activeSeamColor : '#ffd60a';
                  const strokeCol = isPending
                    ? pendingCol
                    : isHov && tool === 'sew'
                      ? activeSeamColor !== 'auto'
                        ? activeSeamColor
                        : '#ffffff'
                      : isEdgeSel && (tool === 'trim' || tool === 'elastic')
                        ? '#ffd60a'
                        : seamHit
                          ? seamHit.color
                          : elastic
                            ? '#bf5af2'
                            : isPinned
                              ? '#ff375f'
                              : isSel
                                ? 'rgba(255,255,255,0.72)'
                                : 'transparent';

                  // Tiny direction arrow on hovered edge in Sew mode
                  const pStart = evalPatternEdge(piece.points, eIdx, 0.44);
                  const pEnd = evalPatternEdge(piece.points, eIdx, 0.56);
                  const adx = pEnd[0] - pStart[0];
                  const ady = pEnd[1] - pStart[1];
                  const alen = Math.hypot(adx, ady) || 1;
                  const ux = adx / alen;
                  const uy = ady / alen;

                  return (
                    <g key={`${piece.id}_e_${eIdx}`}>
                      {trim?.binding && (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={trim.binding.color}
                          strokeWidth={Math.max(1.2, trim.binding.widthMm * 0.14)}
                          strokeOpacity={0.82}
                          strokeLinecap="round"
                        />
                      )}
                      {trim?.topstitch && (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={trim.topstitch.color}
                          strokeWidth={0.45}
                          strokeDasharray="0.9 0.7"
                        />
                      )}
                      {/* Hover halo in Sew mode */}
                      {isHov && tool === 'sew' && (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={pendingCol}
                          strokeOpacity={0.35}
                          strokeWidth={2.9}
                          strokeLinecap="round"
                        />
                      )}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke={strokeCol}
                        strokeWidth={
                          isPending || isSeamHi ? 1.8 : seamHit || elastic || isPinned || (isHov && tool === 'sew') ? 1.15 : 0.55
                        }
                        strokeDasharray={elastic ? '1.3 0.8' : undefined}
                        strokeLinecap="round"
                      />
                      {/* Generous invisible hit path */}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={4.2}
                        onPointerEnter={() => setHoveredEdge({ pieceId: piece.id, edgeIdx: eIdx })}
                        onPointerLeave={() => setHoveredEdge(null)}
                        onClick={(e) => handleEdgeClick(e, piece.id, eIdx)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (tool === 'edit') handleInsertPointOnEdge(piece.id, eIdx);
                        }}
                      />

                      {/* Hover Direction Chevron in Sew mode */}
                      {isHov && tool === 'sew' && (
                        <path
                          d={`M ${(mid[0] - ux * 1.1 - uy * 0.9).toFixed(2)} ${(mid[1] - uy * 1.1 + ux * 0.9).toFixed(2)} L ${(mid[0] + ux * 1.2).toFixed(2)} ${(mid[1] + uy * 1.2).toFixed(2)} L ${(mid[0] - ux * 1.1 + uy * 0.9).toFixed(2)} ${(mid[1] - uy * 1.1 - ux * 0.9).toFixed(2)}`}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={0.55}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      )}

                      {/* Direct On-Curve Midpoint Handle (Drag IN or OUT to bend edge directly through cursor!) */}
                      {tool === 'edit' && isSel && (
                        <circle
                          cx={mid[0]}
                          cy={mid[1]}
                          r={pt.cx !== undefined ? 1.25 : 0.95}
                          fill={pt.cx !== undefined ? '#0a84ff' : '#181b22'}
                          stroke="#64d2ff"
                          strokeWidth={0.45}
                          className="cursor-move"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            svgRef.current?.setPointerCapture(e.pointerId);
                            dragRef.current = { kind: 'curve', pieceId: piece.id, edgeIdx: eIdx };
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            updatePiece(piece.id, (pp) => ({
                              ...pp,
                              points: pp.points.map((v, vi) =>
                                vi === eIdx ? { ...v, cx: undefined, cy: undefined } : v
                              ),
                            }));
                          }}
                        />
                      )}

                      {/* Elastic Badge */}
                      {elastic && (
                        <text
                          x={mid[0]}
                          y={mid[1] - 3.8}
                          textAnchor="middle"
                          fill="#f3e8ff"
                          fontSize="2.0"
                          fontWeight="700"
                          pointerEvents="none"
                          style={{ paintOrder: 'stroke', stroke: '#3b0764', strokeWidth: 0.7 }}
                        >
                          E{Math.round(elastic.ratio * 100)}%
                        </text>
                      )}

                      {/* Live Edge Length (cm) */}
                      {showLen && (
                        <text
                          x={mid[0]}
                          y={mid[1] - 2.0}
                          textAnchor="middle"
                          fill={isHov && tool === 'sew' ? '#ffffff' : '#cbd5e1'}
                          fontSize="2.0"
                          fontWeight={isHov ? '700' : '500'}
                          pointerEvents="none"
                          style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 0.7 }}
                        >
                          {lenCm.toFixed(1).replace(/\.0$/, '')}cm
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
                        fill={isVSel ? '#ffd60a' : '#ff9f0a'}
                        stroke="#0b0d12"
                        strokeWidth={0.42}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectPiece(piece.id);
                          setSelectedVert({ pieceId: piece.id, vertIdx: vIdx });
                          svgRef.current?.setPointerCapture(e.pointerId);
                          const stPt = clientToBoard(e.clientX, e.clientY);
                          dragRef.current = {
                            kind: 'vertex',
                            pieceId: piece.id,
                            vertIdx: vIdx,
                            startX: stPt.x,
                            startY: stPt.y,
                            origPts: piece.points.map((v) => ({ ...v })),
                          };
                        }}
                      />
                    );
                  })}
              </g>
            );
          })}

          {/* Numbered Color-Coded Seam Badges on BOTH matching edges! */}
          {seamVisuals.map(({ seam, num, midA, midB }) => {
            const isHi = hoveredSeamId === seam.id;
            return (
              <g key={`badge_${seam.id}`} pointerEvents="none" opacity={hoveredSeamId ? (isHi ? 1 : 0.3) : 1}>
                {[midA, midB].map(
                  (pt, k) =>
                    pt && (
                      <g key={k}>
                        <circle
                          cx={pt[0]}
                          cy={pt[1]}
                          r={isHi ? 2.3 : 1.85}
                          fill={seam.color}
                          stroke="#0b0d12"
                          strokeWidth="0.45"
                        />
                        <text
                          x={pt[0]}
                          y={pt[1] + 0.72}
                          textAnchor="middle"
                          fill="#0b0d12"
                          fontSize="1.95"
                          fontWeight="800"
                        >
                          {num}
                        </text>
                      </g>
                    )
                )}
              </g>
            );
          })}

          {/* Live Pulsing Rubber-Band Sewing Thread from Pending Edge A to Cursor! */}
          {tool === 'sew' && sewPendingMid && cursorBoard && (
            <line
              x1={sewPendingMid[0]}
              y1={sewPendingMid[1]}
              x2={cursorBoard.x}
              y2={cursorBoard.y}
              stroke={activeSeamColor !== 'auto' ? activeSeamColor : '#ffd60a'}
              strokeWidth="0.85"
              strokeDasharray="1.8 1.2"
              pointerEvents="none"
            />
          )}

          {/* Placed 3D Buttons */}
          {(project.buttons || []).map((btn) => {
            const r = Math.max(1.0, (btn.radiusMm || 7.5) * 0.16);
            return (
              <g key={btn.id}>
                <circle
                  cx={btn.x}
                  cy={btn.y}
                  r={r}
                  fill={btn.color}
                  stroke={btn.style === 'brass' || btn.style === 'stud' ? '#fff7d6' : '#0f172a'}
                  strokeWidth={0.35}
                  className={tool === 'edit' || tool === 'button' ? 'cursor-grab' : 'pointer-events-none'}
                  onPointerDown={(e) => {
                    if (tool !== 'edit' && tool !== 'button') return;
                    e.stopPropagation();
                    svgRef.current?.setPointerCapture(e.pointerId);
                    dragRef.current = { kind: 'button', buttonId: btn.id };
                  }}
                />
                <circle cx={btn.x - r * 0.28} cy={btn.y} r={r * 0.16} fill="#0f172a" opacity={0.65} pointerEvents="none" />
                <circle cx={btn.x + r * 0.28} cy={btn.y} r={r * 0.16} fill="#0f172a" opacity={0.65} pointerEvents="none" />
              </g>
            );
          })}

          {tool === 'button' && buttonMode === 'row' && buttonRowStart && cursorBoard && (
            <line
              x1={buttonRowStart.x}
              y1={buttonRowStart.y}
              x2={cursorBoard.x}
              y2={cursorBoard.y}
              stroke="#ffd60a"
              strokeWidth={0.5}
              strokeDasharray="1.2 0.8"
              pointerEvents="none"
            />
          )}

          {/* Freeform Internal Line Preview */}
          {tool === 'internal' && intDraftPts.length > 0 && (
            <g pointerEvents="none">
              <polyline
                points={intDraftPts.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="#64d2ff"
                strokeWidth="0.7"
                strokeDasharray="1.4 0.9"
              />
              {cursorBoard && (
                <line
                  x1={intDraftPts[intDraftPts.length - 1].x}
                  y1={intDraftPts[intDraftPts.length - 1].y}
                  x2={cursorBoard.x}
                  y2={cursorBoard.y}
                  stroke="#64d2ff"
                  strokeWidth="0.45"
                  strokeDasharray="1 1"
                />
              )}
              {intDraftPts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r="1.15" fill="#64d2ff" stroke="#0f172a" strokeWidth="0.3" />
              ))}
            </g>
          )}

          {/* Freeform Polygon Cut Preview + Live Segment Length! */}
          {tool === 'draw' && draftPoints.length > 0 && (
            <g pointerEvents="none">
              <polygon
                points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(10,132,255,0.14)"
                stroke="#0a84ff"
                strokeWidth="0.6"
                strokeDasharray="1.6 1.0"
              />
              {cursorBoard && (
                <>
                  <line
                    x1={draftPoints[draftPoints.length - 1].x}
                    y1={draftPoints[draftPoints.length - 1].y}
                    x2={cursorBoard.x}
                    y2={cursorBoard.y}
                    stroke="#64d2ff"
                    strokeWidth="0.5"
                    strokeDasharray="1.1 0.9"
                  />
                  {liveSegLenCm > 1.5 && (
                    <text
                      x={cursorBoard.x + 2.5}
                      y={cursorBoard.y - 2.0}
                      fill="#ffffff"
                      fontSize="2.2"
                      fontWeight="700"
                      style={{ paintOrder: 'stroke', stroke: '#0b0d12', strokeWidth: 0.75 }}
                    >
                      {liveSegLenCm.toFixed(1)} cm
                    </text>
                  )}
                </>
              )}
              {draftPoints.map((p, i) => (
                <g key={i}>
                  {i === 0 && nearCloseStart && (
                    <circle cx={p.x} cy={p.y} r="3.2" fill="rgba(48,209,88,0.22)" stroke="#30d158" strokeWidth="0.55" />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={i === 0 ? 1.85 : 1.25}
                    fill={i === 0 ? '#30d158' : '#0a84ff'}
                    stroke="#0b0d12"
                    strokeWidth="0.35"
                  />
                </g>
              ))}
            </g>
          )}
        </svg>

        {/* Subtle Blank-Canvas Onboarding Card (pointer-events-none wrapper so grid stays 100% clickable!) */}
        {project.pieces.length === 0 && draftPoints.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex max-w-md flex-col items-center gap-1.5 rounded-2xl border border-white/[0.12] bg-[#1a1d24]/88 px-4 py-3 text-center shadow-xl backdrop-blur-xl">
              <div className="text-[12px] font-semibold tracking-tight text-white">
                Click anywhere on the grid to plot polygon points
              </div>
              <div className="text-[10.5px] leading-snug text-[#9aa3b2]">
                Close shape by clicking the green first dot or pressing <span className="font-semibold text-white">Enter</span> · Curves can be bent in or out right after!
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                <select
                  value={drawZone}
                  onChange={(e) => setDrawZone(e.target.value as ArrangementZone)}
                  className="rounded-full border border-white/[0.12] bg-white/[0.06] px-2.5 py-1 text-[10px] font-medium text-white outline-none"
                >
                  {QUICK_ZONES.map((z) => (
                    <option key={z.value} value={z.value} className="bg-[#1a1d24]">
                      Drawing: {z.label}
                    </option>
                  ))}
                </select>
                {onOpenTemplates && (
                  <button
                    type="button"
                    onClick={onOpenTemplates}
                    className="rounded-full border border-[#0a84ff]/40 bg-[#0a84ff]/15 px-3 py-1 text-[10px] font-semibold text-[#64d2ff] transition hover:bg-[#0a84ff]/25"
                  >
                    Open Templates
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Contextual Top Pill: Draw Progress / Seam Color Picker / Piece Actions */}
        {tool === 'draw' && (project.pieces.length > 0 || draftPoints.length > 0) && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#1b1e26]/92 px-2.5 py-1 text-[10.5px] shadow-xl backdrop-blur-xl">
              <select
                value={drawZone}
                onChange={(e) => setDrawZone(e.target.value as ArrangementZone)}
                className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-white outline-none"
              >
                {QUICK_ZONES.map((z) => (
                  <option key={z.value} value={z.value} className="bg-[#1a1d24]">
                    {z.label}
                  </option>
                ))}
              </select>
              <span className="text-[#9aa3b2]">{draftPoints.length} pts</span>
              {draftPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
                  className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-[#dce2ee] hover:bg-white/[0.15]"
                >
                  Undo Pt
                </button>
              )}
              {draftPoints.length >= 3 && (
                <button
                  type="button"
                  onClick={finishDraftPolygon}
                  className="rounded-full bg-[#30d158] px-2.5 py-0.5 text-[10px] font-semibold text-black hover:bg-[#49dc6e]"
                >
                  Finish Shape
                </button>
              )}
              {draftPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftPoints([]);
                    setSnapGuides({ x: null, y: null });
                  }}
                  className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-[#ff6961] hover:bg-white/[0.14]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Color-Coded Sewing Pill */}
        {tool === 'sew' && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#1b1e26]/92 px-3 py-1.5 text-[10px] shadow-xl backdrop-blur-xl">
              <span className="font-semibold text-white">
                {sewPending ? 'Click matching Edge B' : 'Pick color & click Edge A'}
              </span>
              <span className="h-3 w-px bg-white/[0.12]" />
              <button
                type="button"
                onClick={() => setActiveSeamColor('auto')}
                className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition ${
                  activeSeamColor === 'auto'
                    ? 'bg-white text-black'
                    : 'bg-white/[0.08] text-[#cbd5e1] hover:bg-white/[0.14]'
                }`}
              >
                Auto
              </button>
              {SEAM_PALETTE.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setActiveSeamColor(col)}
                  title={`Seam color ${col}`}
                  className={`h-4 w-4 rounded-full transition ${
                    activeSeamColor === col ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#1b1e26]' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
              {sewPending && (
                <button
                  type="button"
                  onClick={() => setSewPending(null)}
                  className="ml-1 rounded-full bg-white/[0.08] px-2 py-0.5 text-[9.5px] text-[#ff6961]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Internal Line Finish Pill */}
        {tool === 'internal' && intDraftPts.length >= 2 && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#1b1e26]/92 px-3 py-1 text-[10px] shadow-xl backdrop-blur-xl">
              <button
                type="button"
                onClick={() => finishInternalLine('stitch')}
                className="rounded-full bg-[#64d2ff] px-2.5 py-0.5 font-semibold text-black"
              >
                Save Stitch Line
              </button>
              <button
                type="button"
                onClick={() => finishInternalLine('fold')}
                className="rounded-full bg-[#bf5af2] px-2.5 py-0.5 font-semibold text-white"
              >
                Save Fold Crease
              </button>
              <button
                type="button"
                onClick={() => setIntDraftPts([])}
                className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[#ff6961]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Contextual Selection Pill (Copy as Back · New Panel · +Pocket · Mirror · Delete) */}
        {tool === 'edit' && selectedPiece && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-full border border-white/[0.14] bg-[#1b1e26]/90 px-2 py-1 text-[10px] shadow-xl backdrop-blur-xl">
              <button
                type="button"
                onClick={handleCopyAsBackPanel}
                title="Duplicate & mirror this panel as Back Panel"
                className="flex items-center gap-1 rounded-full bg-[#0a84ff]/20 px-2.5 py-1 font-semibold text-[#64d2ff] transition hover:bg-[#0a84ff]/35"
              >
                <Copy className="h-3 w-3" /> Copy as Back
              </button>
              <button
                type="button"
                onClick={() => selectTool('draw')}
                title="Plot a brand-new polygon panel"
                className="flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 font-medium text-white transition hover:bg-white/[0.14]"
              >
                <Plus className="h-3 w-3" /> New Panel
              </button>
              <button
                type="button"
                onClick={handleAddPocket}
                title="1-Click Patch Pocket stitched onto this panel"
                className="rounded-full bg-white/[0.07] px-2.5 py-1 font-medium text-[#d6dce8] transition hover:bg-white/[0.14] hover:text-white"
              >
                + Pocket
              </button>
              <button
                type="button"
                onClick={handleMirrorPiece}
                title="Mirror Copy"
                className="rounded-full bg-white/[0.07] p-1.5 text-[#cbd5e1] transition hover:bg-white/[0.14] hover:text-white"
              >
                <FlipHorizontal2 className="h-3 w-3" />
              </button>
              {selectedVert && selectedVert.pieceId === selectedPiece.id && selectedPiece.points.length > 3 && (
                <button
                  type="button"
                  onClick={handleDeleteSelectedVertex}
                  title="Delete selected corner vertex (Backspace)"
                  className="rounded-full bg-[#ff375f]/20 px-2 py-1 font-medium text-[#ff6961] transition hover:bg-[#ff375f]/35"
                >
                  Del Pt
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeletePiece(selectedPiece.id)}
                title="Delete selected panel"
                className="rounded-full bg-white/[0.07] p-1.5 text-[#ff6961] transition hover:bg-[#ff375f]/20"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Sub-Toggle Pill above Floating Tool Dock for Anchor / Detail tools */}
        {(isAnchorGroup || isDetailGroup) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[52px] flex justify-center px-3">
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.12] bg-[#1a1d24]/92 p-0.5 text-[10px] shadow-lg backdrop-blur-xl">
              {isAnchorGroup ? (
                <>
                  <button
                    type="button"
                    onClick={() => selectTool('pin')}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                      tool === 'pin' ? 'bg-[#ff375f] text-white' : 'text-[#aeb7c7] hover:text-white'
                    }`}
                  >
                    <Pin className="h-3 w-3" /> Tack Pin
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTool('elastic')}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                      tool === 'elastic' ? 'bg-[#bf5af2] text-white' : 'text-[#aeb7c7] hover:text-white'
                    }`}
                  >
                    <Waves className="h-3 w-3" /> Elastic Gather
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => selectTool('button')}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                      tool === 'button' ? 'bg-[#ffd60a] text-black' : 'text-[#aeb7c7] hover:text-white'
                    }`}
                  >
                    <CircleDot className="h-3 w-3" /> Buttons
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTool('trim')}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                      tool === 'trim' ? 'bg-[#ff9f0a] text-black' : 'text-[#aeb7c7] hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" /> Borders &amp; Stitch
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTool('internal')}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition ${
                      tool === 'internal' ? 'bg-[#64d2ff] text-black' : 'text-[#aeb7c7] hover:text-white'
                    }`}
                  >
                    <Spline className="h-3 w-3" /> Internal Line
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Unified Non-Overlapping Floating Bottom Row: 5-Tool Dock + Utility Pill */}
        <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
          <div className="hidden w-8 xl:block" aria-hidden="true" />

          <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-white/[0.14] bg-[#1b1e25]/92 p-1 shadow-2xl backdrop-blur-xl">
            {(
              [
                ['edit', 'Shape', <MousePointer2 key="e" className="h-3.5 w-3.5" />, tool === 'edit', 'Move corners, drag edge midpoints to curve IN/OUT, or move panels'],
                ['draw', 'Draw', <PenTool key="d" className="h-3.5 w-3.5" />, tool === 'draw', 'Plot custom polygon points on the grid'],
                ['sew', 'Sew', <Link2 key="s" className="h-3.5 w-3.5" />, tool === 'sew', 'Color-coded edge-to-edge sewing'],
                ['pin', 'Anchor', <Pin key="p" className="h-3.5 w-3.5" />, isAnchorGroup, 'Tack pins & elastic gathering edges'],
                ['trim', 'Detail', <Sparkles key="t" className="h-3.5 w-3.5" />, isDetailGroup, '3D buttons, borders/topstitch & internal lines'],
              ] as const
            ).map(([id, label, icon, active, title]) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => selectTool(id)}
                className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[10.5px] font-medium transition ${
                  active
                    ? 'bg-white text-[#111318] shadow-sm font-semibold'
                    : 'text-[#aeb7c7] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Floating Glass Utility Pill (Undo/Redo · Guide · cm · Zoom) */}
          <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.12] bg-[#1b1e25]/90 p-1 text-[10px] shadow-lg backdrop-blur-xl">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo pattern edit (Ctrl+Z)"
                className="rounded-full p-1 text-[#cbd5e1] hover:bg-white/[0.1] disabled:opacity-30"
              >
                <Undo2 className="h-3 w-3" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo pattern edit (Ctrl+Shift+Z)"
                className="rounded-full p-1 text-[#cbd5e1] hover:bg-white/[0.1] disabled:opacity-30"
              >
                <Redo2 className="h-3 w-3" />
              </button>
            )}
            <span className="mx-0.5 h-3 w-px bg-white/[0.1]" />
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              title="Toggle 1:1 cm Avatar Body Reference Silhouette"
              className={`rounded-full p-1 transition ${
                showGuide ? 'bg-[#0a84ff]/20 text-[#64d2ff]' : 'text-[#8e96a6] hover:text-white'
              }`}
            >
              <UserCheck className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowDimensions((v) => !v)}
              title="Toggle cm edge measurements"
              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                showDimensions ? 'bg-[#ff9f0a]/20 text-[#ffd60a]' : 'text-[#8e96a6] hover:text-white'
              }`}
            >
              cm
            </button>
            <span className="mx-0.5 h-3 w-px bg-white/[0.1]" />
            <button type="button" onClick={() => zoom(1.2)} title="Zoom out" className="rounded-full p-1 text-[#cbd5e1] hover:bg-white/[0.1]">
              <ZoomOut className="h-3 w-3" />
            </button>
            <button type="button" onClick={fitView} title="Fit all panels" className="rounded-full p-1 text-[#cbd5e1] hover:bg-white/[0.1]">
              <Maximize2 className="h-3 w-3" />
            </button>
            <button type="button" onClick={() => zoom(0.83)} title="Zoom in" className="rounded-full p-1 text-[#cbd5e1] hover:bg-white/[0.1]">
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Apple-Style Card Inspector Dock */}
      <div className="relative z-20 shrink-0 border-t border-white/[0.09] bg-[#171920]">
        {/* Segmented Control Tab Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#101216] p-0.5 text-[10.5px]">
            {(
              [
                ['panel', 'Panel'],
                ['seams', `Seams (${project.seams.length})`],
                ['fabric', 'Fabric & Fit'],
                ['finishing', 'Finishing'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setInspectorTab(id);
                  setInspectorOpen(true);
                }}
                className={`rounded-[9px] px-3 py-1 font-medium transition ${
                  inspectorTab === id && inspectorOpen
                    ? 'bg-[#2a2f3b] text-white shadow-sm'
                    : 'text-[#8e96a6] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative z-30">
              <button
                type="button"
                onClick={() => setAddMenuOpen((v) => !v)}
                className="flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-[#d6dce8] transition hover:bg-white/[0.1] hover:text-white"
              >
                <Plus className="h-3 w-3" /> Add Shape
              </button>
              {addMenuOpen && (
                <div className="absolute bottom-full right-0 z-40 mb-1.5 w-36 rounded-xl border border-white/[0.12] bg-[#1e212a] p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => addQuickPiece('rect')}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Square className="h-3 w-3 text-[#64d2ff]" /> Rectangle
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuickPiece('sleeve')}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Scissors className="h-3 w-3 text-[#30d158]" /> Sleeve Panel
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuickPiece('skirt')}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Waves className="h-3 w-3 text-[#ff9f0a]" /> Skirt Panel
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              title={inspectorOpen ? 'Collapse inspector dock' : 'Expand inspector dock'}
              className="rounded-full bg-white/[0.06] p-1 text-[#9aa3b2] hover:bg-white/[0.12] hover:text-white"
            >
              {inspectorOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Tab Card Bodies */}
        {inspectorOpen && (
          <div className="h-[195px] overflow-y-auto px-3 pb-3 pt-0.5 text-[10.5px]">
            {/* 1. PANEL CARD */}
            {inspectorTab === 'panel' && (
              selectedPiece ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={selectedPiece.color}
                        onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, color: e.target.value }))}
                        className="h-6 w-7 shrink-0 cursor-pointer rounded-lg border border-white/[0.12] bg-transparent p-0"
                        title="Panel tint color"
                      />
                      <input
                        type="text"
                        value={selectedPiece.name}
                        onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, name: e.target.value }))}
                        className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#101216] px-2 py-1 text-[11px] font-semibold text-white outline-none focus:border-[#0a84ff]"
                      />
                      <button
                        type="button"
                        onClick={handleCopyAsBackPanel}
                        className="shrink-0 rounded-lg bg-[#0a84ff]/15 px-2 py-1 text-[9.5px] font-semibold text-[#64d2ff] hover:bg-[#0a84ff]/25"
                      >
                        Copy Back
                      </button>
                    </div>

                    <div>
                      <div className="mb-1 text-[9.5px] font-medium text-[#8e96a6]">3D Body Placement</div>
                      <div className="flex flex-wrap gap-1">
                        {QUICK_ZONES.map((z) => (
                          <button
                            key={z.value}
                            type="button"
                            onClick={() => updatePiece(selectedPiece.id, (p) => ({ ...p, arrangement: z.value }))}
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${
                              selectedPiece.arrangement === z.value
                                ? 'bg-[#0a84ff] text-white'
                                : 'bg-white/[0.06] text-[#aeb7c7] hover:bg-white/[0.12] hover:text-white'
                            }`}
                          >
                            {z.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <select
                      value={selectedPiece.arrangement}
                      onChange={(e) =>
                        updatePiece(selectedPiece.id, (p) => ({ ...p, arrangement: e.target.value as ArrangementZone }))
                      }
                      className="w-full rounded-lg border border-white/[0.08] bg-[#101216] px-2 py-1 text-[10px] text-[#cbd5e1] outline-none"
                    >
                      {ARRANGEMENT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          Exact Zone: {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                    <SliderRow
                      label="Cloth Thickness"
                      value={selectedPiece.thicknessMm ?? 2.2}
                      min={0.5}
                      max={6.0}
                      step={0.1}
                      unit="mm"
                      leftHint="Silk"
                      rightHint="Jacket"
                      onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, thicknessMm: v }))}
                    />
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                      <SliderRow
                        label="Wrap Curve"
                        value={selectedPiece.wrapCurvature}
                        min={0}
                        max={1}
                        step={0.02}
                        onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, wrapCurvature: v }))}
                      />
                      <SliderRow
                        label="Height (cm)"
                        value={selectedPiece.offsetY}
                        min={-25}
                        max={25}
                        step={0.5}
                        onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetY: v }))}
                      />
                      <SliderRow
                        label="Depth (cm)"
                        value={selectedPiece.offsetZ}
                        min={0.5}
                        max={14}
                        step={0.25}
                        onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetZ: v }))}
                      />
                      <SliderRow
                        label="Shift X (cm)"
                        value={selectedPiece.offsetX}
                        min={-20}
                        max={20}
                        step={0.5}
                        onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetX: v }))}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] text-[11px] text-[#8e96a6]">
                  Plot your first panel on the grid above (or pick a Template) to inspect placement &amp; thickness.
                </div>
              )
            )}

            {/* 2. SEAMS CARD */}
            {inspectorTab === 'seams' && (
              project.seams.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] text-[11px] text-[#8e96a6]">
                  <span>No seams yet.</span>
                  <button
                    type="button"
                    onClick={() => selectTool('sew')}
                    className="rounded-full bg-[#0a84ff]/20 px-3 py-1 text-[10px] font-semibold text-[#64d2ff] hover:bg-[#0a84ff]/30"
                  >
                    Switch to Sew Tool
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {project.seams.map((s, idx) => {
                    const pA = project.pieces.find((p) => p.id === s.pieceA);
                    const pB = project.pieces.find((p) => p.id === s.pieceB);
                    const shortLabel = (nm?: string) => {
                      if (!nm) return 'Panel';
                      if (/\(Back\)$/i.test(nm)) return 'Back';
                      if (/\(Front\)$/i.test(nm)) return 'Front';
                      return nm.replace(/\s*Panel$/i, '').replace(/^Front\s+/i, 'F. ').replace(/^Back\s+/i, 'B. ').slice(0, 12);
                    };
                    const lenA = pA ? evalRefLengthCm(pA, s.edgeA, s.internalLineA) : 0;
                    const lenB = pB ? evalRefLengthCm(pB, s.edgeB, s.internalLineB) : 0;
                    const diff = Math.abs(lenA - lenB);
                    const matched = diff <= 2.2;
                    return (
                      <div
                        key={s.id}
                        onMouseEnter={() => setHoveredSeamId(s.id)}
                        onMouseLeave={() => setHoveredSeamId(null)}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 transition hover:border-white/[0.2] hover:bg-white/[0.06]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            title="Cycle seam color"
                            onClick={() => {
                              const nextCol = SEAM_PALETTE[(SEAM_PALETTE.indexOf(s.color) + 1) % SEAM_PALETTE.length];
                              onChange({
                                ...project,
                                seams: project.seams.map((x) => (x.id === s.id ? { ...x, color: nextCol } : x)),
                              });
                            }}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-[#0b0d12]"
                            style={{ backgroundColor: s.color }}
                          >
                            {idx + 1}
                          </button>
                          <div className="min-w-0">
                            <div className="truncate text-[10.5px] font-semibold text-white">
                              {shortLabel(pA?.name)} E{s.edgeA} ↔ {shortLabel(pB?.name)}{' '}
                              {s.internalLineB ? `IL${s.edgeB}` : `E${s.edgeB}`}
                            </div>
                            <div className="flex items-center gap-1.5 text-[9.5px] text-[#9aa3b2]">
                              <span>
                                {lenA.toFixed(0)}cm ↔ {lenB.toFixed(0)}cm
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.2 text-[8.5px] font-semibold ${
                                  matched
                                    ? 'bg-[#30d158]/20 text-[#30d158]'
                                    : 'bg-[#ff9f0a]/20 text-[#ff9f0a]'
                                }`}
                              >
                                {matched ? 'Matched' : 'Gather'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            title="Flip stitch direction"
                            onClick={() =>
                              onChange({
                                ...project,
                                seams: project.seams.map((x) =>
                                  x.id === s.id ? { ...x, reversed: !x.reversed } : x
                                ),
                              })
                            }
                            className="rounded-lg bg-white/[0.06] p-1 text-[#cbd5e1] hover:bg-white/[0.14] hover:text-white"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Remove seam"
                            onClick={() =>
                              onChange({ ...project, seams: project.seams.filter((x) => x.id !== s.id) })
                            }
                            className="rounded-lg bg-white/[0.06] p-1 text-[#ff6961] hover:bg-[#ff375f]/20"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {/* 3. FABRIC & FIT CARD */}
            {inspectorTab === 'fabric' && (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.values(FABRIC_SIM_PRESETS) as (typeof FABRIC_SIM_PRESETS)[ClothFabricId][]).map((fab) => {
                    const active = project.fabric === fab.id;
                    const maxPct = ((fab.maxStretch - 1) * 100).toFixed(1).replace(/\.0$/, '');
                    return (
                      <button
                        key={fab.id}
                        type="button"
                        onClick={() => onChange({ ...project, fabric: fab.id })}
                        className={`flex flex-col items-start rounded-xl border px-2 py-1.5 text-left transition ${
                          active
                            ? 'border-[#0a84ff] bg-[#0a84ff]/15 shadow-sm'
                            : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-[10.5px] font-semibold text-white">{fab.label}</span>
                          <span className="rounded bg-white/[0.09] px-1 text-[8.5px] font-semibold text-[#64d2ff]">
                            {maxPct}%
                          </span>
                        </div>
                        <span className="truncate text-[8.5px] text-[#8e96a6]">{fab.desc}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5 sm:grid-cols-3">
                  <SliderRow
                    label="Fit (Shrinkage)"
                    value={project.shrinkage}
                    min={0.86}
                    max={1.14}
                    step={0.01}
                    leftHint="Snug"
                    rightHint="Loose"
                    onChange={(v) => onChange({ ...project, shrinkage: v })}
                  />
                  <SliderRow
                    label="Gravity"
                    value={project.gravity}
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    onChange={(v) => onChange({ ...project, gravity: v })}
                  />
                  <SliderRow
                    label="Mesh Detail"
                    value={project.particleDistanceMm}
                    min={16}
                    max={34}
                    step={1}
                    unit="mm"
                    leftHint="Fine"
                    rightHint="Fast"
                    onChange={(v) => onChange({ ...project, particleDistanceMm: v })}
                  />
                  <SliderRow
                    label="Bend Stiffness"
                    value={project.bendMultiplier}
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    onChange={(v) => onChange({ ...project, bendMultiplier: v })}
                  />
                  <div className="sm:col-span-2">
                    <SliderRow
                      label="Puffiness / Pressure"
                      value={project.pressure}
                      min={-0.3}
                      max={1.0}
                      step={0.05}
                      onChange={(v) => onChange({ ...project, pressure: v })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 4. FINISHING CARD (Binding/Topstitch + Elastic + 3D Buttons + Internal Lines) */}
            {inspectorTab === 'finishing' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {/* Edge Binding, Topstitch & Elastic */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-white">
                    <span>
                      Edge Trim · {activeEdgePiece ? `${activeEdgePiece.name.slice(0, 10)} E${activeEdgeIdx}` : 'None'}
                    </span>
                    {activeEdgePiece && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePiece(activeEdgePiece.id, (p) => {
                            const nextEl = { ...(p.elasticEdges || {}) };
                            if (nextEl[activeEdgeIdx]) delete nextEl[activeEdgeIdx];
                            else nextEl[activeEdgeIdx] = { ratio: 0.72, strength: 0.85 };
                            return { ...p, elasticEdges: nextEl };
                          })
                        }
                        className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                          activeEdgeElastic ? 'bg-[#bf5af2] text-white' : 'bg-white/[0.08] text-[#aeb7c7]'
                        }`}
                      >
                        {activeEdgeElastic ? 'Elastic ON' : '+ Elastic'}
                      </button>
                    )}
                  </div>

                  {activeEdgePiece && activeEdgeElastic && (
                    <SliderRow
                      label="Elastic Ratio"
                      value={activeEdgeElastic.ratio}
                      min={0.4}
                      max={1.25}
                      step={0.02}
                      onChange={(v) =>
                        updatePiece(activeEdgePiece.id, (p) => ({
                          ...p,
                          elasticEdges: {
                            ...(p.elasticEdges || {}),
                            [activeEdgeIdx]: { ratio: v, strength: 0.85 },
                          },
                        }))
                      }
                    />
                  )}

                  {activeEdgePiece && (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] text-[#9aa3b2]">Binding Border</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                              ...cur,
                              binding: cur.binding
                                ? undefined
                                : { color: '#f2c94c', widthMm: 12, accentStripe: true },
                            }))
                          }
                          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                            activeEdgeTrim?.binding ? 'bg-[#ff9f0a] text-black' : 'bg-white/[0.08] text-[#cbd5e1]'
                          }`}
                        >
                          {activeEdgeTrim?.binding ? 'ON' : 'Add'}
                        </button>
                      </div>
                      {activeEdgeTrim?.binding && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={activeEdgeTrim.binding.color}
                            onChange={(e) =>
                              updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                                ...cur,
                                binding: { ...cur.binding!, color: e.target.value },
                              }))
                            }
                            className="h-5 w-6 cursor-pointer rounded border border-white/[0.12] bg-transparent p-0"
                          />
                          <input
                            type="range"
                            min={4}
                            max={32}
                            value={activeEdgeTrim.binding.widthMm}
                            onChange={(e) =>
                              updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                                ...cur,
                                binding: { ...cur.binding!, widthMm: Number(e.target.value) },
                              }))
                            }
                            className="flex-1 accent-[#ff9f0a]"
                          />
                          <label className="flex items-center gap-0.5 text-[9px] text-[#cbd5e1]">
                            <input
                              type="checkbox"
                              checked={Boolean(activeEdgeTrim.binding.accentStripe)}
                              onChange={(e) =>
                                updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                                  ...cur,
                                  binding: { ...cur.binding!, accentStripe: e.target.checked },
                                }))
                              }
                            />
                            Zari
                          </label>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-[9.5px] text-[#9aa3b2]">Topstitching</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                              ...cur,
                              topstitch: cur.topstitch
                                ? undefined
                                : { style: 'double', color: '#fef08a', offsetMm: 6, spi: 10 },
                            }))
                          }
                          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                            activeEdgeTrim?.topstitch ? 'bg-[#ffd60a] text-black' : 'bg-white/[0.08] text-[#cbd5e1]'
                          }`}
                        >
                          {activeEdgeTrim?.topstitch ? 'ON' : 'Add'}
                        </button>
                      </div>
                      {activeEdgeTrim?.topstitch && (
                        <div className="flex items-center gap-1">
                          <select
                            value={activeEdgeTrim.topstitch.style}
                            onChange={(e) =>
                              updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                                ...cur,
                                topstitch: { ...cur.topstitch!, style: e.target.value as 'single' | 'double' | 'zigzag' },
                              }))
                            }
                            className="flex-1 rounded bg-[#101216] px-1 py-0.5 text-[9px] text-white"
                          >
                            <option value="single">Single</option>
                            <option value="double">Double</option>
                            <option value="zigzag">Zigzag</option>
                          </select>
                          <input
                            type="color"
                            value={activeEdgeTrim.topstitch.color}
                            onChange={(e) =>
                              updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                                ...cur,
                                topstitch: { ...cur.topstitch!, color: e.target.value },
                              }))
                            }
                            className="h-5 w-6 rounded border border-white/[0.12] bg-transparent p-0"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 3D Buttons Card */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-white">
                    <span>3D Buttons ({(project.buttons || []).length})</span>
                    <button
                      type="button"
                      onClick={() => selectTool('button')}
                      className={`rounded-full px-2 py-0.5 text-[9px] ${
                        tool === 'button' ? 'bg-[#ffd60a] text-black' : 'bg-white/[0.08] text-[#cbd5e1]'
                      }`}
                    >
                      Place
                    </button>
                  </div>

                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setButtonMode('single')}
                      className={`flex-1 rounded-lg py-0.5 text-[9.5px] font-medium ${
                        buttonMode === 'single' ? 'bg-white/[0.16] text-white' : 'bg-white/[0.04] text-[#8e96a6]'
                      }`}
                    >
                      Single
                    </button>
                    <button
                      type="button"
                      onClick={() => setButtonMode('row')}
                      className={`flex-1 rounded-lg py-0.5 text-[9.5px] font-medium ${
                        buttonMode === 'row' ? 'bg-white/[0.16] text-white' : 'bg-white/[0.04] text-[#8e96a6]'
                      }`}
                    >
                      Auto-Row ({buttonRowCount})
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {BUTTON_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setButtonStyle(st.id);
                          setButtonColor(st.defaultColor);
                        }}
                        className={`rounded-full px-1.5 py-0.5 text-[9px] ${
                          buttonStyle === st.id ? 'bg-[#ffd60a] font-semibold text-black' : 'bg-white/[0.06] text-[#cbd5e1]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={buttonColor}
                      onChange={(e) => setButtonColor(e.target.value)}
                      className="h-5 w-6 rounded border border-white/[0.12] bg-transparent p-0"
                    />
                    <input
                      type="range"
                      min={4}
                      max={16}
                      step={0.5}
                      value={buttonRadiusMm}
                      onChange={(e) => setButtonRadiusMm(Number(e.target.value))}
                      className="flex-1 accent-[#ffd60a]"
                    />
                    <span className="text-[9px] text-[#9aa3b2]">{buttonRadiusMm}mm</span>
                  </div>

                  {buttonMode === 'row' && (
                    <SliderRow
                      label="Row Count"
                      value={buttonRowCount}
                      min={2}
                      max={8}
                      step={1}
                      onChange={(v) => setButtonRowCount(v)}
                    />
                  )}
                </div>

                {/* Internal Lines & Pockets Card */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-white">
                    <span>Internal Lines</span>
                    <button
                      type="button"
                      onClick={() => selectTool('internal')}
                      className="rounded-full bg-[#64d2ff]/20 px-2 py-0.5 text-[9px] font-semibold text-[#64d2ff]"
                    >
                      + Draw
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!selectedPiece}
                    onClick={handleAddPocket}
                    className="w-full rounded-xl border border-white/[0.1] bg-white/[0.05] py-1 text-[9.5px] font-semibold text-[#64d2ff] transition hover:bg-white/[0.1] disabled:opacity-40"
                  >
                    + 1-Click Patch Pocket
                  </button>
                  <div className="max-h-20 space-y-1 overflow-y-auto">
                    {(selectedPiece?.internalLines || []).map((ln) => (
                      <div
                        key={ln.id}
                        className="flex items-center justify-between rounded-lg bg-white/[0.04] px-2 py-1 text-[9.5px]"
                      >
                        <span className="truncate text-[#dce2ee]">
                          {ln.kind === 'fold' ? 'Fold' : 'Stitch'} · {ln.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            selectedPiece &&
                            updatePiece(selectedPiece.id, (p) => ({
                              ...p,
                              internalLines: (p.internalLines || []).filter((x) => x.id !== ln.id),
                            }))
                          }
                          className="text-[#ff6961] hover:opacity-80"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
