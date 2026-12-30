import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CircleDot,
  FlipHorizontal2,
  Layers,
  Link2,
  Maximize2,
  MousePointer2,
  PenTool,
  Pin,
  Plus,
  Scissors,
  Sparkles,
  Spline,
  Square,
  Trash2,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  evalPatternEdge,
  measurePatternEdgeCm,
  type ArrangementZone,
  type ButtonStyleId,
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
}

const SEAM_PALETTE = ['#38bdf8', '#f59e0b', '#22c55e', '#f43f5e', '#c084fc', '#2dd4bf', '#fb7185'];
const PIECE_PALETTE = ['#d97724', '#3b82f6', '#0f766e', '#a3162b', '#7c3aed', '#b45309', '#2563eb'];

const BUTTON_STYLES: { id: ButtonStyleId; label: string; defaultColor: string }[] = [
  { id: 'brass', label: 'Brass', defaultColor: '#d4a338' },
  { id: 'wood', label: 'Wood', defaultColor: '#6b4226' },
  { id: 'pearl', label: 'Pearl', defaultColor: '#f1ede4' },
  { id: 'matte', label: 'Matte', defaultColor: '#2c303a' },
  { id: 'stud', label: 'Stud', defaultColor: '#a8b2c1' },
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

export const PatternEditor2D: React.FC<PatternEditor2DProps> = ({
  project,
  onChange,
  selectedPieceId,
  onSelectPiece,
}) => {
  const [tool, setTool] = useState<PatternTool>('edit');
  const [inspectorTab, setInspectorTab] = useState<'seams' | 'trim' | 'buttons' | 'lines'>('seams');
  const [viewBox, setViewBox] = useState({ x: -12, y: -4, w: 170, h: 112 });
  const [selectedVert, setSelectedVert] = useState<{ pieceId: string; vertIdx: number } | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<{ pieceId: string; edgeIdx: number } | null>(null);
  const [selectedIntLine, setSelectedIntLine] = useState<{ pieceId: string; lineId: string } | null>(null);
  const [sewPending, setSewPending] = useState<{ pieceId: string; edgeIdx: number; internalLineId?: string } | null>(null);
  const [draftPoints, setDraftPoints] = useState<{ x: number; y: number }[]>([]);
  const [intDraftPts, setIntDraftPts] = useState<{ x: number; y: number }[]>([]);
  const [cursorBoard, setCursorBoard] = useState<{ x: number; y: number } | null>(null);
  const [showDimensions, setShowDimensions] = useState(true);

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
    | { kind: 'vertex'; pieceId: string; vertIdx: number }
    | { kind: 'curve'; pieceId: string; edgeIdx: number }
    | { kind: 'button'; buttonId: string }
    | { kind: 'piece'; pieceId: string; startX: number; startY: number; origPts: PatternPoint2D[] }
    | { kind: 'pan'; startClientX: number; startClientY: number; origVB: typeof viewBox }
  >(null);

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

  const selectTool = (nextTool: PatternTool) => {
    setTool(nextTool);
    setSewPending(null);
    setDraftPoints([]);
    setIntDraftPts([]);
    setButtonRowStart(null);
    if (nextTool === 'sew') setInspectorTab('seams');
    else if (nextTool === 'elastic' || nextTool === 'trim') setInspectorTab('trim');
    else if (nextTool === 'button') setInspectorTab('buttons');
    else if (nextTool === 'internal') setInspectorTab('lines');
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
        { id: `${id}_0`, x: ox, y: oy + 6, cx: ox + 14, cy: oy - 4 },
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
      thicknessMm: 2.5,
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

    const rightBoardX = Math.max(...project.pieces.flatMap((p) => p.points.map((pt) => pt.x))) + 10;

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
      { id: `${pkId}_s0`, pieceA: pkId, edgeA: 1, pieceB: host.id, edgeB: 0, internalLineB: lineId, reversed: false, color: '#22d3ee' },
      { id: `${pkId}_s1`, pieceA: pkId, edgeA: 2, pieceB: host.id, edgeB: 1, internalLineB: lineId, reversed: false, color: '#22d3ee' },
      { id: `${pkId}_s2`, pieceA: pkId, edgeA: 3, pieceB: host.id, edgeB: 2, internalLineB: lineId, reversed: false, color: '#22d3ee' },
    ];

    onChange({
      ...project,
      pieces: [
        ...project.pieces.map((p) =>
          p.id === host.id ? { ...p, internalLines: [...(p.internalLines || []), newLine] } : p
        ),
        pocketPiece,
      ],
      seams: [...project.seams, ...newSeams],
    });
    onSelectPiece(pkId);
    setInspectorTab('seams');
  };

  const handleMirrorPiece = () => {
    if (!selectedPiece) return;
    let maxX = -Infinity;
    for (const pt of selectedPiece.points) if (pt.x > maxX) maxX = pt.x;
    const axisX = maxX + 8;
    const newId = `piece_mir_${Date.now()}`;

    const mirroredPts: PatternPoint2D[] = selectedPiece.points.map((pt, i) => ({
      id: `${newId}_${i}`,
      x: Math.round((2 * axisX - pt.x) * 2) / 2,
      y: pt.y,
      cx: pt.cx !== undefined ? Math.round((2 * axisX - pt.cx) * 2) / 2 : undefined,
      cy: pt.cy,
    }));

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
      hostPieceId: undefined,
      hostInternalLineId: undefined,
    };
    onChange({ ...project, pieces: [...project.pieces, copy] });
    onSelectPiece(newId);
  };

  const handleDeletePiece = (pieceId: string) => {
    const remaining = project.pieces.filter((p) => p.id !== pieceId);
    const remainingSeams = project.seams.filter((s) => s.pieceA !== pieceId && s.pieceB !== pieceId);
    const remainingBtns = (project.buttons || []).filter((b) => b.pieceId !== pieceId);
    onChange({ ...project, pieces: remaining, seams: remainingSeams, buttons: remainingBtns });
    onSelectPiece(remaining[0]?.id ?? null);
  };

  const handleInsertPointOnEdge = (pieceId: string, edgeIdx: number) => {
    updatePiece(pieceId, (p) => {
      const mid = evalPatternEdge(p.points, edgeIdx, 0.5);
      const nextPts = [...p.points];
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
      setInspectorTab('trim');
      updatePiece(pieceId, (p) => {
        const nextEl = { ...(p.elasticEdges || {}) };
        if (nextEl[edgeIdx]) delete nextEl[edgeIdx];
        else nextEl[edgeIdx] = { ratio: 0.72, strength: 0.85 };
        return { ...p, elasticEdges: nextEl };
      });
      return;
    }

    if (tool === 'trim') {
      setInspectorTab('trim');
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
        const newSeam: SeamLink = {
          id: `seam_${Date.now()}`,
          pieceA: sewPending.pieceId,
          edgeA: sewPending.edgeIdx,
          internalLineA: sewPending.internalLineId,
          pieceB: pieceId,
          edgeB: edgeIdx,
          reversed: !(sewPending.internalLineId),
          color: SEAM_PALETTE[project.seams.length % SEAM_PALETTE.length],
        };
        onChange({ ...project, seams: [...project.seams, newSeam] });
        setSewPending(null);
      }
    }
  };

  const handleInternalSegClick = (e: React.MouseEvent, pieceId: string, lineId: string, segIdx: number) => {
    e.stopPropagation();
    onSelectPiece(pieceId);
    setSelectedIntLine({ pieceId, lineId });

    if (tool === 'trim') {
      setInspectorTab('lines');
      return;
    }

    if (tool === 'sew') {
      if (!sewPending) {
        setSewPending({ pieceId, edgeIdx: segIdx, internalLineId: lineId });
      } else {
        const newSeam: SeamLink = {
          id: `seam_${Date.now()}`,
          pieceA: sewPending.pieceId,
          edgeA: sewPending.edgeIdx,
          internalLineA: sewPending.internalLineId,
          pieceB: pieceId,
          edgeB: segIdx,
          internalLineB: lineId,
          reversed: false,
          color: '#22d3ee',
        };
        onChange({ ...project, seams: [...project.seams, newSeam] });
        setSewPending(null);
      }
    }
  };

  const handlePieceBodyPointerDown = (e: React.PointerEvent, piece: PatternPiece2D) => {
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
      thicknessMm: 2.5,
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

  const finishInternalLine = (kind: 'stitch' | 'fold' = 'stitch') => {
    if (!selectedPiece || intDraftPts.length < 2) {
      setIntDraftPts([]);
      return;
    }
    const lineId = `int_${Date.now()}`;
    const newLine: InternalLine2D = {
      id: lineId,
      name: kind === 'fold' ? `Fold Line ${(selectedPiece.internalLines?.length || 0) + 1}` : `Stitch Line ${(selectedPiece.internalLines?.length || 0) + 1}`,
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
    setInspectorTab('lines');
    setTool('edit');
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.altKey) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { kind: 'pan', startClientX: e.clientX, startClientY: e.clientY, origVB: { ...viewBox } };
      return;
    }

    if (tool === 'draw') {
      const pt = clientToBoard(e.clientX, e.clientY);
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

    if (drag.kind === 'button') {
      onChange({
        ...project,
        buttons: (project.buttons || []).map((b) =>
          b.id === drag.buttonId ? { ...b, x: pt.x, y: pt.y } : b
        ),
      });
      return;
    }

    if (drag.kind === 'piece') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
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

  // Precompute seam connector lines on the 2D board (supporting internal-line seams!)
  const seamVisuals = useMemo(() => {
    const out: { seam: SeamLink; ticks: { x1: number; y1: number; x2: number; y2: number }[] }[] = [];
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

    for (const s of project.seams) {
      const pa = pMap.get(s.pieceA);
      const pb = pMap.get(s.pieceB);
      if (!pa || !pb) continue;
      const ticks: { x1: number; y1: number; x2: number; y2: number }[] = [];
      for (const t of [0.22, 0.5, 0.78]) {
        const p1 = evalRef(pa, s.edgeA, s.internalLineA, t);
        const p2 = evalRef(pb, s.edgeB, s.internalLineB, s.reversed ? 1 - t : t);
        if (p1 && p2) ticks.push({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] });
      }
      if (ticks.length > 0) out.push({ seam: s, ticks });
    }
    return out;
  }, [project]);

  const activeEdgeElastic = activeEdgePiece?.elasticEdges?.[activeEdgeIdx];
  const activeEdgeTrim = activeEdgePiece?.edgeTrims?.[activeEdgeIdx];

  return (
    <div className="flex h-full flex-col bg-[#181a1f] text-[#e2e6ef]">
      {/* 2D CAD Drafting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#343844] bg-[#22252d] px-2 py-1.5 text-[10px]">
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex flex-wrap rounded border border-[#424756] bg-[#16181d] p-0.5">
            {(
              [
                ['edit', 'Edit', <MousePointer2 key="e" className="h-3 w-3" />, 'bg-[#e87a24] text-black font-semibold', 'Drag vertices, curve handles, or pieces'],
                ['draw', 'Cut', <PenTool key="d" className="h-3 w-3" />, 'bg-emerald-500 text-black font-semibold', 'Cut custom freeform cloth piece'],
                ['internal', 'Int.Line', <Spline key="i" className="h-3 w-3" />, 'bg-cyan-500 text-black font-semibold', 'Draw internal stitch/fold line for pockets or creases'],
                ['sew', 'Sew', <Link2 key="s" className="h-3 w-3" />, 'bg-sky-500 text-black font-semibold', 'Stitch Edge A to Edge B (or internal line!)'],
                ['pin', 'Pin', <Pin key="p" className="h-3 w-3" />, 'bg-rose-500 text-white font-semibold', 'Toggle red 3D Tack Pin on edge'],
                ['elastic', 'Elastic', <Waves key="el" className="h-3 w-3" />, 'bg-purple-500 text-white font-semibold', 'Toggle Elastic gathering on waistband/cuff edge'],
                ['button', 'Buttons', <CircleDot key="b" className="h-3 w-3" />, 'bg-amber-400 text-black font-semibold', 'Place 3D Buttons or Auto-Row down placket'],
                ['trim', 'Trim', <Sparkles key="t" className="h-3 w-3" />, 'bg-yellow-500 text-black font-semibold', 'Select edge for Binding Border & Topstitching'],
              ] as const
            ).map(([id, label, icon, activeCls, title]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectTool(id)}
                title={title}
                className={`flex items-center gap-0.5 rounded px-1.5 py-1 text-[9.5px] font-medium ${
                  tool === id ? activeCls : 'text-[#bfc6d4] hover:text-white'
                }`}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tool === 'draw' && draftPoints.length >= 3 && (
            <button
              type="button"
              onClick={finishDraftPolygon}
              className="rounded bg-emerald-600 px-2 py-1 text-[9.5px] font-semibold text-white hover:bg-emerald-500"
            >
              ✓ Cut ({draftPoints.length})
            </button>
          )}
          {tool === 'internal' && intDraftPts.length >= 2 && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => finishInternalLine('stitch')}
                className="rounded bg-cyan-600 px-1.5 py-1 text-[9.5px] font-semibold text-white hover:bg-cyan-500"
              >
                ✓ Stitch Line
              </button>
              <button
                type="button"
                onClick={() => finishInternalLine('fold')}
                className="rounded bg-fuchsia-600 px-1.5 py-1 text-[9.5px] font-semibold text-white hover:bg-fuchsia-500"
              >
                ✓ Fold
              </button>
            </div>
          )}
          {tool === 'sew' && sewPending && (
            <span className="rounded bg-sky-900/70 px-1.5 py-0.5 text-[9.5px] text-sky-200">
              Click 2nd edge...
            </span>
          )}
          {tool === 'button' && buttonMode === 'row' && buttonRowStart && (
            <span className="rounded bg-amber-900/70 px-1.5 py-0.5 text-[9.5px] text-amber-200">
              Click row end...
            </span>
          )}
        </div>

        {/* Add Shape / Pocket / Mirror / Zoom Controls */}
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={() => addQuickPiece('rect')} title="Add Blank Rectangle" className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[9.5px] text-[#dce2ee] hover:border-[#e87a24]">
            <Square className="h-2.5 w-2.5" /> +Rect
          </button>
          <button type="button" onClick={() => addQuickPiece('sleeve')} title="Add Curved Sleeve" className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[9.5px] text-[#dce2ee] hover:border-[#e87a24]">
            <Plus className="h-2.5 w-2.5" /> Sleeve
          </button>
          <button type="button" onClick={() => addQuickPiece('skirt')} title="Add Flared Skirt Panel" className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[9.5px] text-[#dce2ee] hover:border-[#e87a24]">
            <Scissors className="h-2.5 w-2.5" /> Skirt
          </button>
          <button
            type="button"
            onClick={handleAddPocket}
            disabled={!selectedPiece}
            title="1-Click Patch Pocket: Creates matching U-shaped internal stitch line + sewn pocket piece"
            className="flex items-center gap-0.5 rounded border border-cyan-500/50 bg-cyan-950/40 px-1.5 py-1 text-[9.5px] text-cyan-200 hover:border-cyan-400 disabled:opacity-40"
          >
            +Pocket
          </button>
          <button
            type="button"
            onClick={handleMirrorPiece}
            disabled={!selectedPiece}
            title="Duplicate & Mirror Selected Piece"
            className="flex items-center gap-0.5 rounded border border-[#424756] bg-[#2a2e38] px-1.5 py-1 text-[9.5px] text-[#dce2ee] hover:border-sky-400 disabled:opacity-40"
          >
            <FlipHorizontal2 className="h-2.5 w-2.5" /> Mirror
          </button>
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            title="Toggle cm Dimensions"
            className={`rounded border px-1.5 py-1 text-[9.5px] ${showDimensions ? 'border-amber-500/60 bg-amber-950/40 text-amber-200' : 'border-[#424756] bg-[#2a2e38] text-[#999]'}`}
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
      <div className="relative min-h-[250px] flex-1 overflow-hidden bg-[#14161b]">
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
            tool === 'draw' || tool === 'internal' || tool === 'button' ? 'cursor-crosshair' : tool === 'sew' ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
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

          {/* Sewing Thread Links */}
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
                  onPointerDown={(e) => handlePieceBodyPointerDown(e, piece)}
                />

                {/* Piece Title & Thickness Badge */}
                <text x={cx} y={cy - 1} textAnchor="middle" fill="#f1f5f9" fontSize="3.1" fontWeight="700" pointerEvents="none">
                  {piece.name}
                </text>
                <text x={cx} y={cy + 3.0} textAnchor="middle" fill="#94a3b8" fontSize="2.1" pointerEvents="none">
                  {piece.hostPieceId ? 'patch pocket' : piece.arrangement.replace(/_/g, ' ')} · {(piece.thicknessMm ?? 2.5).toFixed(1)}mm
                </text>

                {/* Internal Lines (Pocket Stitch Lines & Fold Creases) */}
                {(piece.internalLines || []).map((line) => {
                  const isLSel = selectedIntLine?.pieceId === piece.id && selectedIntLine.lineId === line.id;
                  const strokeCol = line.kind === 'fold' ? '#e879f9' : '#22d3ee';
                  return (
                    <g key={line.id}>
                      {line.points.slice(0, -1).map((a, sIdx) => {
                        const b = line.points[sIdx + 1];
                        const isPend =
                          sewPending?.pieceId === piece.id &&
                          sewPending.internalLineId === line.id &&
                          sewPending.edgeIdx === sIdx;
                        return (
                          <g key={sIdx}>
                            <line
                              x1={a.x}
                              y1={a.y}
                              x2={b.x}
                              y2={b.y}
                              stroke={isPend ? '#facc15' : strokeCol}
                              strokeWidth={isLSel || isPend ? 1.1 : 0.65}
                              strokeDasharray={line.kind === 'fold' ? '2.2 1.0 0.6 1.0' : '1.4 0.9'}
                            />
                            <line
                              x1={a.x}
                              y1={a.y}
                              x2={b.x}
                              y2={b.y}
                              stroke="transparent"
                              strokeWidth={3.4}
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
                  const isPending = sewPending?.pieceId === piece.id && !sewPending.internalLineId && sewPending.edgeIdx === eIdx;
                  const isEdgeSel = selectedEdge?.pieceId === piece.id && selectedEdge.edgeIdx === eIdx;
                  const mid = evalPatternEdge(piece.points, eIdx, 0.5);
                  const lenCm = showDimensions && isSel ? measurePatternEdgeCm(piece.points, eIdx) : 0;

                  const strokeCol = isPending
                    ? '#facc15'
                    : isEdgeSel && (tool === 'trim' || tool === 'elastic')
                      ? '#facc15'
                      : elastic
                        ? '#c084fc'
                        : isPinned
                          ? '#f43f5e'
                          : seamHit
                            ? seamHit.color
                            : isSel
                              ? '#e2e8f0'
                              : 'transparent';

                  return (
                    <g key={`${piece.id}_e_${eIdx}`}>
                      {/* Trim Preview: Binding band underlay */}
                      {trim?.binding && (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={trim.binding.color}
                          strokeWidth={Math.max(1.2, trim.binding.widthMm * 0.14)}
                          strokeOpacity={0.78}
                          strokeLinecap="round"
                        />
                      )}
                      {/* Trim Preview: Topstitch dashed highlight */}
                      {trim?.topstitch && (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={trim.topstitch.color}
                          strokeWidth={0.45}
                          strokeDasharray="0.9 0.7"
                        />
                      )}
                      {/* Main Edge Highlight */}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke={strokeCol}
                        strokeWidth={isPending ? 1.5 : elastic || seamHit || isPinned ? 1.05 : 0.6}
                        strokeDasharray={elastic ? '1.3 0.8' : undefined}
                        strokeLinecap="round"
                      />
                      {/* Generous invisible hit path */}
                      <path
                        d={edgeD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={3.8}
                        onClick={(e) => handleEdgeClick(e, piece.id, eIdx)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (tool === 'edit') handleInsertPointOnEdge(piece.id, eIdx);
                        }}
                      />

                      {/* Blue Bezier Curve Handle */}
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
                          y={mid[1] - 3.6}
                          textAnchor="middle"
                          fill="#e9d5ff"
                          fontSize="2.0"
                          fontWeight="700"
                          pointerEvents="none"
                          style={{ paintOrder: 'stroke', stroke: '#3b0764', strokeWidth: 0.7 }}
                        >
                          E{Math.round(elastic.ratio * 100)}%
                        </text>
                      )}

                      {/* Live Edge Length (cm) */}
                      {showDimensions && isSel && lenCm > 3 && (
                        <text
                          x={mid[0]}
                          y={mid[1] - 1.5}
                          textAnchor="middle"
                          fill="#cbd5e1"
                          fontSize="2.0"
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
                        r={isVSel ? 1.85 : isSel ? 1.4 : 1.0}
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

          {/* Placed 2D Buttons Preview (Draggable!) */}
          {(project.buttons || []).map((btn) => {
            const r = Math.max(1.05, btn.radiusMm * 0.14);
            return (
              <g
                key={btn.id}
                className="cursor-grab"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setInspectorTab('buttons');
                  svgRef.current?.setPointerCapture(e.pointerId);
                  dragRef.current = { kind: 'button', buttonId: btn.id };
                }}
              >
                <circle cx={btn.x} cy={btn.y} r={r} fill={btn.color} stroke="#0f172a" strokeWidth={0.35} />
                {btn.style !== 'stud' && (
                  <>
                    <circle cx={btn.x - r * 0.28} cy={btn.y - r * 0.2} r={r * 0.15} fill="#0f172a" />
                    <circle cx={btn.x + r * 0.28} cy={btn.y + r * 0.2} r={r * 0.15} fill="#0f172a" />
                  </>
                )}
              </g>
            );
          })}

          {/* Button Auto-Row Guide Line */}
          {tool === 'button' && buttonMode === 'row' && buttonRowStart && cursorBoard && (
            <line
              x1={buttonRowStart.x}
              y1={buttonRowStart.y}
              x2={cursorBoard.x}
              y2={cursorBoard.y}
              stroke="#fbbf24"
              strokeWidth={0.55}
              strokeDasharray="1.2 0.8"
            />
          )}

          {/* Active Freeform Polygon Cutter Preview */}
          {tool === 'draw' && draftPoints.length > 0 && (
            <g>
              <polyline
                points={[...draftPoints, ...(cursorBoard ? [cursorBoard] : [])].map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(16, 185, 129, 0.16)"
                stroke="#10b981"
                strokeWidth={0.75}
                strokeDasharray="1.6 1.0"
              />
              {draftPoints.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={i === 0 ? 1.9 : 1.2} fill={i === 0 ? '#facc15' : '#10b981'} stroke="#0f172a" strokeWidth={0.4} />
              ))}
            </g>
          )}

          {/* Active Internal Line Draft Preview */}
          {tool === 'internal' && intDraftPts.length > 0 && (
            <g>
              <polyline
                points={[...intDraftPts, ...(cursorBoard ? [cursorBoard] : [])].map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={0.75}
                strokeDasharray="1.4 0.8"
              />
              {intDraftPts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={1.0} fill="#22d3ee" stroke="#0f172a" strokeWidth={0.3} />
              ))}
            </g>
          )}
        </svg>

        {/* Bottom-Left CAD Hint Overlay */}
        <div className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-black/70 px-2 py-0.5 text-[9px] text-[#b4bece]">
          {tool === 'edit' && 'Drag corners/curves/buttons · Double-click edge to add point · Alt+Drag to pan'}
          {tool === 'draw' && 'Click to cut new cloth piece · Click yellow start dot to close'}
          {tool === 'internal' && 'Click inside selected piece to draw pocket/fold line · Click ✓ Stitch Line or ✓ Fold'}
          {tool === 'sew' && 'Click Edge A, then Edge B (or internal line!) to stitch'}
          {tool === 'pin' && 'Click any edge to toggle a red 3D Tack Pin'}
          {tool === 'elastic' && 'Click any outer edge to toggle Elastic gathering (edit ratio in Trim tab)'}
          {tool === 'button' && (buttonMode === 'single' ? 'Click inside a piece to place a 3D button' : 'Click start & end points inside a piece for an auto-spaced button row')}
          {tool === 'trim' && 'Click any edge to add Binding Border or Topstitching (baked to PBR normal map!)'}
        </div>
      </div>

      {/* Bottom Compact Inspector: Piece Settings (Left) + Tabbed Tier-1 Details (Right) */}
      <div className="grid max-h-[235px] grid-cols-1 gap-2 overflow-y-auto border-t border-[#343844] bg-[#1e2027] p-2 text-[10px] sm:grid-cols-2">
        {/* Left: Selected Piece 3D Arrangement & Thickness */}
        <div className="space-y-1.5 rounded border border-[#343844] bg-[#17191f] p-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#e2e8f0]">
              {selectedPiece ? `Piece: ${selectedPiece.name}` : 'No Piece Selected'}
            </span>
            <div className="flex items-center gap-1">
              {selectedVert && selectedPiece && selectedPiece.points.length > 3 && (
                <button type="button" onClick={handleDeleteSelectedVertex} className="rounded border border-rose-500/50 bg-rose-950/50 px-1.5 py-0.5 text-[9px] text-rose-200 hover:bg-rose-900/60">
                  Del Pt
                </button>
              )}
              {selectedPiece && (
                <button type="button" onClick={() => handleDeletePiece(selectedPiece.id)} title="Delete Piece" className="rounded border border-[#444] bg-[#242730] p-1 text-rose-400 hover:bg-rose-950/60">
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
                  onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, arrangement: e.target.value as ArrangementZone }))}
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

              <SliderRow
                label="Cloth Thickness (mm)"
                value={selectedPiece.thicknessMm ?? 2.5}
                min={0.5}
                max={6.0}
                step={0.25}
                unit="mm"
                leftHint="Silk"
                rightHint="Jacket"
                onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, thicknessMm: v }))}
              />

              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                <SliderRow label="Wrap Curve" value={selectedPiece.wrapCurvature} min={0} max={1} step={0.05} onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, wrapCurvature: v }))} />
                <SliderRow label="Height (cm)" value={selectedPiece.offsetY} min={-30} max={25} step={1} onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetY: v }))} />
                <SliderRow label="Depth (cm)" value={selectedPiece.offsetZ} min={-8} max={18} step={0.5} onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetZ: v }))} />
                <SliderRow label="Shift X (cm)" value={selectedPiece.offsetX} min={-25} max={25} step={1} onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetX: v }))} />
              </div>
            </>
          ) : (
            <div className="py-3 text-center text-[#8a92a4]">
              Click a piece or use <strong>+Rect / Cut</strong> to draft a garment!
            </div>
          )}
        </div>

        {/* Right: Tabbed Inspector (Seams / Edge Trim & Elastic / Buttons / Internal Lines) */}
        <div className="flex flex-col space-y-1.5 rounded border border-[#343844] bg-[#17191f] p-2">
          <div className="grid grid-cols-4 gap-0.5 rounded bg-[#101217] p-0.5 text-[9.5px]">
            {(
              [
                ['seams', `Seams (${project.seams.length})`],
                ['trim', 'Edge/Trim'],
                ['buttons', `Btns (${project.buttons?.length || 0})`],
                ['lines', 'Lines'],
              ] as const
            ).map(([tid, lbl]) => (
              <button
                key={tid}
                type="button"
                onClick={() => setInspectorTab(tid)}
                className={`rounded py-0.5 font-medium transition ${
                  inspectorTab === tid ? 'bg-[#363c4b] text-white' : 'text-[#8e97aa] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {inspectorTab === 'seams' && (
            project.seams.length === 0 ? (
              <div className="py-3 text-center text-[10px] text-[#8a92a4]">
                Pick <strong>Sew</strong> and click two edges (or internal lines) to stitch!
              </div>
            ) : (
              <div className="max-h-[145px] space-y-1 overflow-y-auto pr-0.5">
                {project.seams.map((s, idx) => {
                  const pa = project.pieces.find((p) => p.id === s.pieceA);
                  const pb = project.pieces.find((p) => p.id === s.pieceB);
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-1 rounded border border-[#323642] bg-[#20232b] px-1.5 py-1">
                      <div className="flex min-w-0 items-center gap-1">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                        <span className="truncate text-[9px] text-[#d5dce8]">
                          #{idx + 1} {pa?.name.slice(0, 8) || s.pieceA}[{s.internalLineA ? 'IL' : 'E'}{s.edgeA}] ↔ {pb?.name.slice(0, 8) || s.pieceB}[{s.internalLineB ? 'IL' : 'E'}{s.edgeB}]
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onChange({ ...project, seams: project.seams.map((x) => (x.id === s.id ? { ...x, reversed: !x.reversed } : x)) })}
                          title="Flip Stitch Direction"
                          className="rounded border border-[#444] bg-[#2a2d36] p-0.5 text-sky-300 hover:text-white"
                        >
                          <ArrowLeftRight className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChange({ ...project, seams: project.seams.filter((x) => x.id !== s.id) })}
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
            )
          )}

          {inspectorTab === 'trim' && activeEdgePiece && (
            <div className="max-h-[155px] space-y-1.5 overflow-y-auto pr-0.5 text-[9.5px]">
              <div className="flex items-center justify-between text-[#cbd5e1]">
                <span>Selected: <b>{activeEdgePiece.name.slice(0, 14)} [E{activeEdgeIdx}]</b></span>
                <span className="text-[8.5px] text-[#8a92a4]">Click any edge to switch</span>
              </div>

              {/* Elastic Gathering */}
              <div className="rounded border border-purple-500/30 bg-purple-950/20 p-1.5 space-y-1">
                <label className="flex items-center justify-between font-medium text-purple-200 cursor-pointer">
                  <span>Elastic Gathering</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeEdgeElastic)}
                    onChange={(e) =>
                      updatePiece(activeEdgePiece.id, (p) => {
                        const nextEl = { ...(p.elasticEdges || {}) };
                        if (e.target.checked) nextEl[activeEdgeIdx] = { ratio: 0.72, strength: 0.85 };
                        else delete nextEl[activeEdgeIdx];
                        return { ...p, elasticEdges: nextEl };
                      })
                    }
                  />
                </label>
                {activeEdgeElastic && (
                  <SliderRow
                    label="Gather Ratio"
                    value={activeEdgeElastic.ratio}
                    min={0.45}
                    max={1.15}
                    step={0.02}
                    leftHint="Cinched"
                    rightHint="Loose"
                    onChange={(v) =>
                      updatePiece(activeEdgePiece.id, (p) => ({
                        ...p,
                        elasticEdges: { ...(p.elasticEdges || {}), [activeEdgeIdx]: { ...activeEdgeElastic, ratio: v } },
                      }))
                    }
                  />
                )}
              </div>

              {/* Border / Binding */}
              <div className="rounded border border-amber-500/30 bg-amber-950/15 p-1.5 space-y-1">
                <label className="flex items-center justify-between font-medium text-amber-200 cursor-pointer">
                  <span>Border / Binding Trim</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeEdgeTrim?.binding)}
                    onChange={(e) =>
                      updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                        ...cur,
                        binding: e.target.checked ? { color: '#f2c94c', widthMm: 12, accentStripe: true } : undefined,
                      }))
                    }
                  />
                </label>
                {activeEdgeTrim?.binding && (
                  <div className="space-y-1">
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
                        className="h-5 w-6 cursor-pointer rounded border border-[#444] bg-[#222]"
                      />
                      <label className="flex items-center gap-1 text-[9px] text-[#d5dce8] cursor-pointer">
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
                        Zari Stripe
                      </label>
                    </div>
                    <SliderRow
                      label="Width (mm)"
                      value={activeEdgeTrim.binding.widthMm}
                      min={4}
                      max={30}
                      step={1}
                      unit="mm"
                      onChange={(v) =>
                        updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                          ...cur,
                          binding: { ...cur.binding!, widthMm: v },
                        }))
                      }
                    />
                  </div>
                )}
              </div>

              {/* Topstitching */}
              <div className="rounded border border-sky-500/30 bg-sky-950/15 p-1.5 space-y-1">
                <label className="flex items-center justify-between font-medium text-sky-200 cursor-pointer">
                  <span>Topstitch (Normal Baked)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeEdgeTrim?.topstitch)}
                    onChange={(e) =>
                      updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                        ...cur,
                        topstitch: e.target.checked
                          ? { style: 'double', color: '#fef08a', offsetMm: 6, spi: 10 }
                          : undefined,
                      }))
                    }
                  />
                </label>
                {activeEdgeTrim?.topstitch && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <select
                        value={activeEdgeTrim.topstitch.style}
                        onChange={(e) =>
                          updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                            ...cur,
                            topstitch: { ...cur.topstitch!, style: e.target.value as 'single' | 'double' | 'zigzag' },
                          }))
                        }
                        className="flex-1 rounded border border-[#424756] bg-[#22252e] px-1 py-0.5 text-[9px] text-white"
                      >
                        <option value="single">Single Stitch</option>
                        <option value="double">Double Row</option>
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
                        className="h-5 w-6 cursor-pointer rounded border border-[#444] bg-[#222]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <SliderRow
                        label="Offset"
                        value={activeEdgeTrim.topstitch.offsetMm}
                        min={2}
                        max={22}
                        step={1}
                        unit="mm"
                        onChange={(v) =>
                          updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                            ...cur,
                            topstitch: { ...cur.topstitch!, offsetMm: v },
                          }))
                        }
                      />
                      <SliderRow
                        label="SPI"
                        value={activeEdgeTrim.topstitch.spi}
                        min={5}
                        max={16}
                        step={1}
                        onChange={(v) =>
                          updateEdgeTrim(activeEdgePiece.id, activeEdgeIdx, (cur) => ({
                            ...cur,
                            topstitch: { ...cur.topstitch!, spi: v },
                          }))
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'buttons' && (
            <div className="max-h-[155px] space-y-1.5 overflow-y-auto pr-0.5 text-[9.5px]">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => { setButtonMode('single'); setTool('button'); setButtonRowStart(null); }}
                  className={`rounded border py-0.5 ${buttonMode === 'single' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-[#3a404d] text-[#9aa3b5]'}`}
                >
                  Single Drop
                </button>
                <button
                  type="button"
                  onClick={() => { setButtonMode('row'); setTool('button'); setButtonRowStart(null); }}
                  className={`rounded border py-0.5 ${buttonMode === 'row' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-[#3a404d] text-[#9aa3b5]'}`}
                >
                  Auto-Row ({buttonRowCount})
                </button>
              </div>
              <div className="grid grid-cols-[1fr_28px] gap-1">
                <select
                  value={buttonStyle}
                  onChange={(e) => {
                    const st = e.target.value as ButtonStyleId;
                    setButtonStyle(st);
                    const hit = BUTTON_STYLES.find((b) => b.id === st);
                    if (hit) setButtonColor(hit.defaultColor);
                  }}
                  className="rounded border border-[#424756] bg-[#22252e] px-1 py-0.5 text-[9.5px] text-white"
                >
                  {BUTTON_STYLES.map((b) => (
                    <option key={b.id} value={b.id}>{b.label} Hardware</option>
                  ))}
                </select>
                <input type="color" value={buttonColor} onChange={(e) => setButtonColor(e.target.value)} className="h-5 w-7 rounded border border-[#444] bg-[#222]" />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <SliderRow label="Size (mm)" value={buttonRadiusMm} min={4} max={18} step={0.5} unit="mm" onChange={setButtonRadiusMm} />
                {buttonMode === 'row' && (
                  <SliderRow label="Count" value={buttonRowCount} min={2} max={8} step={1} onChange={setButtonRowCount} />
                )}
              </div>
              <div className="space-y-0.5 pt-0.5">
                {(project.buttons || []).map((b, i) => (
                  <div key={b.id} className="flex items-center justify-between rounded border border-[#323642] bg-[#20232b] px-1.5 py-0.5">
                    <span className="flex items-center gap-1 text-[9px] text-[#d5dce8]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                      #{i + 1} {b.style} ({b.radiusMm}mm)
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange({ ...project, buttons: (project.buttons || []).filter((x) => x.id !== b.id) })}
                      className="text-rose-400 hover:text-rose-200"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {inspectorTab === 'lines' && selectedPiece && (
            <div className="max-h-[155px] space-y-1 overflow-y-auto pr-0.5 text-[9.5px]">
              <button
                type="button"
                onClick={() => selectTool('internal')}
                className="flex w-full items-center justify-center gap-1 rounded border border-cyan-500/40 bg-cyan-950/30 py-1 text-cyan-200 hover:bg-cyan-900/40"
              >
                <Layers className="h-3 w-3" /> Draw Internal Stitch / Fold Line
              </button>
              {(selectedPiece.internalLines || []).length === 0 ? (
                <div className="py-2 text-center text-[#8a92a4]">No internal lines on this piece yet.</div>
              ) : (
                (selectedPiece.internalLines || []).map((line) => (
                  <div key={line.id} className="flex items-center justify-between gap-1 rounded border border-[#323642] bg-[#20232b] px-1.5 py-1">
                    <span className={`truncate text-[9px] ${line.kind === 'fold' ? 'text-fuchsia-300' : 'text-cyan-300'}`}>
                      {line.name} ({line.kind})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updatePiece(selectedPiece.id, (p) => ({
                            ...p,
                            internalLines: (p.internalLines || []).map((l) =>
                              l.id === line.id ? { ...l, kind: l.kind === 'fold' ? 'stitch' : 'fold' } : l
                            ),
                          }))
                        }
                        className="rounded border border-[#444] bg-[#2a2d36] px-1 py-0.5 text-[8.5px] text-[#d5dce8]"
                      >
                        {line.kind === 'fold' ? '→Stitch' : '→Fold'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePiece(selectedPiece.id, (p) => ({
                            ...p,
                            internalLines: (p.internalLines || []).filter((l) => l.id !== line.id),
                          }))
                        }
                        className="text-rose-400 hover:text-rose-200"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
