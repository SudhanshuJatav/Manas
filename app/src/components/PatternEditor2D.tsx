import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Copy,
  Crosshair,
  Download,
  FlipHorizontal2,
  Image as ImageIcon,
  Link2,
  Maximize2,
  MousePointer2,
  PenTool,
  Pin,
  Plus,
  Redo2,
  RotateCw,
  Scissors,
  Sparkles,
  Spline,
  Square,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Upload,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  computeAutoSeamReversed,
  computePatternUvBounds,
  evalPatternEdge,
  FABRIC_SIM_PRESETS,
  getOppositeBackZone,
  measurePatternEdgeCm,
  slicePatternPieceByLine,
  type ArrangementZone,
  type ButtonStyleId,
  type ClothFabricId,
  type ClothPatternProject,
  type ClothStamp2D,
  type ClothStampMotifId,
  type EdgeTrimSpec,
  type InternalLine2D,
  type PatternButton2D,
  type PatternPiece2D,
  type PatternPoint2D,
  type PatternTextileMode,
  type SeamLink,
} from '../utils/patternMesher';
import { renderUvTemplatePng } from '../utils/patternTextureBaker';
import { SliderRow } from './Controls';

export type PatternTool = 'edit' | 'draw' | 'cut' | 'pocket' | 'internal' | 'sew' | 'pin' | 'elastic' | 'button' | 'trim' | 'stamp';
export type GuideMode = 'both' | 'top' | 'bottom' | 'footwear' | 'headgear' | 'off';
export type PocketShape = 'square' | 'rounded' | 'pointed';
export type PocketSide = 'left' | 'right' | 'center' | 'both';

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
  pickBodyZone3D?: boolean;
  onTogglePickBodyZone3D?: () => void;
  lastPickedZone3D?: { zone: ArrangementZone; nonce: number } | null;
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
const PIECE_PALETTE = ['#d97724', '#2563eb', '#0f766e', '#be185d', '#6d28d9', '#b45309', '#475569'];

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
  { value: 'left_sleeve_front', label: 'L Arm' },
  { value: 'right_sleeve_front', label: 'R Arm' },
  { value: 'left_wrist', label: 'L Wrist' },
  { value: 'right_wrist', label: 'R Wrist' },
  { value: 'front_skirt', label: 'Front Waist' },
  { value: 'back_skirt', label: 'Back Waist' },
  { value: 'left_leg_front', label: 'L Leg' },
  { value: 'right_leg_front', label: 'R Leg' },
  { value: 'left_foot', label: 'L Foot' },
  { value: 'right_foot', label: 'R Foot' },
  { value: 'head_crown', label: 'Head Crown' },
  { value: 'head_band', label: 'Head Band' },
  { value: 'custom', label: 'Custom' },
];

const ARRANGEMENT_OPTIONS: { value: ArrangementZone; label: string }[] = [
  { value: 'front_torso', label: 'Front Torso' },
  { value: 'back_torso', label: 'Back Torso' },
  { value: 'left_sleeve_front', label: 'Left Sleeve (Front Half)' },
  { value: 'left_sleeve_back', label: 'Left Sleeve (Back Half)' },
  { value: 'right_sleeve_front', label: 'Right Sleeve (Front Half)' },
  { value: 'right_sleeve_back', label: 'Right Sleeve (Back Half)' },
  { value: 'left_wrist', label: 'Left Wrist / Cuff' },
  { value: 'right_wrist', label: 'Right Wrist / Cuff' },
  { value: 'front_skirt', label: 'Front Skirt / Waist' },
  { value: 'back_skirt', label: 'Back Skirt / Waist' },
  { value: 'left_leg_front', label: 'Left Leg (Front)' },
  { value: 'left_leg_back', label: 'Left Leg (Back)' },
  { value: 'right_leg_front', label: 'Right Leg (Front)' },
  { value: 'right_leg_back', label: 'Right Leg (Back)' },
  { value: 'left_foot', label: 'Left Foot / Shoe' },
  { value: 'right_foot', label: 'Right Foot / Shoe' },
  { value: 'head_crown', label: 'Head Crown / Cap Top' },
  { value: 'head_band', label: 'Head Band / Turban Wrap' },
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

/** Build a real zigzag wave SVG path along an elastic edge so users visually recognize gathered elastic! */
function buildElasticZigzagPath(points: PatternPoint2D[], edgeIdx: number): string {
  const len = measurePatternEdgeCm(points, edgeIdx);
  if (len < 1.5) return buildEdgePath(points, edgeIdx);
  const steps = Math.max(8, Math.min(36, Math.round(len * 1.1)));
  const amp = 0.85;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = evalPatternEdge(points, edgeIdx, t);
    const pPrev = evalPatternEdge(points, edgeIdx, Math.max(0, t - 0.02));
    const pNext = evalPatternEdge(points, edgeIdx, Math.min(1, t + 0.02));
    const tx = pNext[0] - pPrev[0];
    const ty = pNext[1] - pPrev[1];
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    const sign = i === 0 || i === steps ? 0 : i % 2 === 0 ? -1 : 1;
    const x = p[0] + nx * amp * sign;
    const y = p[1] + ny * amp * sign;
    d += `${i === 0 ? 'M' : ' L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d;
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

function buildBottomSilhouettePath(cx: number, topY: number): string {
  // 1:1 cm Trousers / Skirt silhouette from waist (topY) down 88cm to ankle!
  const hipY = topY + 18;
  const crotchY = topY + 26;
  const kneeY = topY + 56;
  const ankleY = topY + 88;
  return [
    `M ${cx - 19.5} ${topY}`,
    `L ${cx + 19.5} ${topY}`,
    `Q ${cx + 24.5} ${hipY} ${cx + 23.0} ${crotchY}`,
    `L ${cx + 18.5} ${kneeY}`,
    `L ${cx + 15.5} ${ankleY}`,
    `L ${cx + 3.5} ${ankleY}`,
    `L ${cx + 2.5} ${kneeY}`,
    `Q ${cx} ${crotchY + 2} ${cx - 2.5} ${kneeY}`,
    `L ${cx - 3.5} ${ankleY}`,
    `L ${cx - 15.5} ${ankleY}`,
    `L ${cx - 18.5} ${kneeY}`,
    `L ${cx - 23.0} ${crotchY}`,
    `Q ${cx - 24.5} ${hipY} ${cx - 19.5} ${topY}`,
    'Z',
  ].join(' ');
}

function buildShoeGuidePath(cx: number, topY: number): string {
  return [
    `M ${cx - 10} ${topY}`,
    `Q ${cx} ${topY - 5} ${cx + 10} ${topY}`,
    `L ${cx + 12} ${topY + 15}`,
    `Q ${cx} ${topY + 22} ${cx - 12} ${topY + 15}`,
    'Z',
  ].join(' ');
}

function buildHeadgearGuidePath(cx: number, topY: number): string {
  return [
    `M ${cx - 14} ${topY + 14}`,
    `Q ${cx - 13} ${topY} ${cx} ${topY - 2}`,
    `Q ${cx + 13} ${topY} ${cx + 14} ${topY + 14}`,
    `L ${cx + 14} ${topY + 22}`,
    `Q ${cx} ${topY + 24} ${cx - 14} ${topY + 22}`,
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
  pickBodyZone3D = false,
  onTogglePickBodyZone3D,
  lastPickedZone3D = null,
}) => {
  const [tool, setTool] = useState<PatternTool>(() => (project.pieces.length === 0 ? 'draw' : 'edit'));
  const [drawZone, setDrawZone] = useState<ArrangementZone>('front_torso');
  const [inspectorTab, setInspectorTab] = useState<'panel' | 'seams' | 'texture' | 'fabric' | 'finishing'>('panel');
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
  const [drawPaused, setDrawPaused] = useState(false);
  const [drawFillPreview, setDrawFillPreview] = useState(false);
  const [mirrorDraw, setMirrorDraw] = useState(false);
  const [mirrorAxisX, setMirrorAxisX] = useState(35);
  const [cutStart, setCutStart] = useState<{ x: number; y: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [intDraftPts, setIntDraftPts] = useState<{ x: number; y: number }[]>([]);
  const [cursorBoard, setCursorBoard] = useState<{ x: number; y: number } | null>(null);
  const [showDimensions, setShowDimensions] = useState(true);
  const [guideMode, setGuideMode] = useState<GuideMode>('both');
  const [syncMove3D, setSyncMove3D] = useState(true);
  const [showUvTexture2D, setShowUvTexture2D] = useState(true);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  // Pocket Builder options (full control instead of blind auto-placement!)
  const [pocketHostId, setPocketHostId] = useState<string>('');
  const [pocketSide, setPocketSide] = useState<PocketSide>('left');
  const [pocketWidthCm, setPocketWidthCm] = useState(12);
  const [pocketHeightCm, setPocketHeightCm] = useState(13);
  const [pocketYRatio, setPocketYRatio] = useState(0.42);
  const [pocketShape, setPocketShape] = useState<PocketShape>('square');

  // Button placement options
  const [buttonMode, setButtonMode] = useState<'single' | 'row'>('single');
  const [buttonRowCount, setButtonRowCount] = useState(4);
  const [buttonStyle, setButtonStyle] = useState<ButtonStyleId>('brass');
  const [buttonRadiusMm, setButtonRadiusMm] = useState(7.5);
  const [buttonColor, setButtonColor] = useState('#d4a338');
  const [buttonRowStart, setButtonRowStart] = useState<{ x: number; y: number; pieceId: string } | null>(null);

  // Direct Click-to-Stamp Image / Text / Motif Decal Tool state
  const [stampKind, setStampKind] = useState<'text' | 'image' | 'motif'>('text');
  const [stampText, setStampText] = useState('CHAI WALA');
  const [stampFont, setStampFont] = useState<'bold' | 'serif' | 'mono' | 'script'>('bold');
  const [stampColor, setStampColor] = useState('#ffffff');
  const [stampMotif, setStampMotif] = useState<ClothStampMotifId>('lotus');
  const [stampImageB64, setStampImageB64] = useState<string | null>(null);
  const [stampWidthCm, setStampWidthCm] = useState(14);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<
    | null
    | { kind: 'vertex'; pieceId: string; vertIdx: number; startX: number; startY: number; origPts: PatternPoint2D[] }
    | { kind: 'curve'; pieceId: string; edgeIdx: number }
    | { kind: 'button'; buttonId: string }
    | { kind: 'stamp_move'; stampId: string; offsetX: number; offsetY: number }
    | { kind: 'stamp_resize'; stampId: string; cx: number; cy: number; startDist: number; origSize: number }
    | { kind: 'stamp_rotate'; stampId: string; cx: number; cy: number; startAngle: number; origRot: number }
    | {
        kind: 'piece';
        pieceId: string;
        startX: number;
        startY: number;
        origPts: PatternPoint2D[];
        origOffsetX: number;
        origOffsetY: number;
        origInternalLines?: InternalLine2D[];
        origButtons: PatternButton2D[];
        origStamps: ClothStamp2D[];
      }
    | { kind: 'pan'; startClientX: number; startClientY: number; origVB: typeof viewBox }
  >(null);

  // Auto-switch guide mode cleanly when user switches slot to footwear or headgear
  useEffect(() => {
    if (project.slot === 'footwear') setGuideMode('footwear');
    else if (project.slot === 'headgear') setGuideMode('headgear');
    else if (guideMode === 'footwear' || guideMode === 'headgear') setGuideMode('both');
  }, [project.slot]);

  // Auto-update mirror axis when drawZone switches between front & back
  useEffect(() => {
    setMirrorAxisX(drawZone.includes('back') ? 105 : 35);
  }, [drawZone]);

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

  // Apply 3D Viewport clicked body zone directly to Draw Zone & active panel!
  const lastZoneNonceRef = useRef<number>(-1);
  useEffect(() => {
    if (!lastPickedZone3D || lastPickedZone3D.nonce === lastZoneNonceRef.current) return;
    lastZoneNonceRef.current = lastPickedZone3D.nonce;
    setDrawZone(lastPickedZone3D.zone);
    if (selectedPiece && tool !== 'draw') {
      onChange({
        ...project,
        pieces: project.pieces.map((p) =>
          p.id === selectedPiece.id ? { ...p, arrangement: lastPickedZone3D.zone } : p
        ),
      });
    }
  }, [lastPickedZone3D]);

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
    setDrawPaused(false);
    setCutStart(null);
    setSnapGuides({ x: null, y: null });
    setIntDraftPts([]);
    setButtonRowStart(null);
    if (nextTool === 'sew') {
      setInspectorTab('seams');
      setInspectorOpen(true);
    } else if (
      nextTool === 'elastic' ||
      nextTool === 'button' ||
      nextTool === 'trim' ||
      nextTool === 'internal' ||
      nextTool === 'pocket'
    ) {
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
    const minPts = mirrorDraw ? 2 : 3;
    if (draftPoints.length < minPts) {
      setDraftPoints([]);
      setDrawPaused(false);
      setSnapGuides({ x: null, y: null });
      return;
    }

    let finalPts: { x: number; y: number }[] = [...draftPoints];
    if (mirrorDraw) {
      const mirrored = [...draftPoints]
        .reverse()
        .map((pt) => ({ x: Math.round((2 * mirrorAxisX - pt.x) * 2) / 2, y: pt.y }));
      // Concatenate without duplicating points sitting right on the symmetry axis
      const merged: { x: number; y: number }[] = [...draftPoints];
      for (const mp of mirrored) {
        const prev = merged[merged.length - 1];
        if (!prev || Math.hypot(mp.x - prev.x, mp.y - prev.y) > 0.6) {
          merged.push(mp);
        }
      }
      if (merged.length > 3 && Math.hypot(merged[0].x - merged[merged.length - 1].x, merged[0].y - merged[merged.length - 1].y) < 0.6) {
        merged.pop();
      }
      if (merged.length >= 3) finalPts = merged;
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
      points: finalPts.map((pt, i) => ({ id: `${id}_${i}`, x: pt.x, y: pt.y })),
      pinnedEdges: [],
      arrangement: drawZone,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 2.2,
      wrapCurvature:
        drawZone.includes('sleeve') || drawZone.includes('wrist') || drawZone.includes('leg')
          ? 0.85
          : drawZone.includes('skirt') || drawZone.includes('head') || drawZone.includes('foot')
            ? 0.72
            : 0.48,
      rotateY: 0,
      scale: 1.0,
    };
    onChange({ ...project, pieces: [...project.pieces, newPiece] });
    onSelectPiece(id);
    setDraftPoints([]);
    setDrawPaused(false);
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

  const buildPocketGeometry = (
    pkId: string,
    cx: number,
    cy: number,
    pw: number,
    ph: number,
    shape: PocketShape
  ): { linePts: { x: number; y: number }[]; piecePts: PatternPoint2D[]; seamCount: number } => {
    const r = (n: number) => Math.round(n * 10) / 10;
    const hw = pw * 0.5;
    const hh = ph * 0.5;
    if (shape === 'pointed') {
      const tipY = r(cy + hh);
      const shoulderY = r(cy + hh - Math.min(3.5, ph * 0.28));
      const linePts = [
        { x: r(cx + hw), y: r(cy - hh) },
        { x: r(cx + hw), y: shoulderY },
        { x: r(cx), y: tipY },
        { x: r(cx - hw), y: shoulderY },
        { x: r(cx - hw), y: r(cy - hh) },
      ];
      return {
        linePts,
        piecePts: [
          { id: `${pkId}_0`, x: 0, y: 0 },
          { id: `${pkId}_1`, x: r(pw), y: 0 },
          { id: `${pkId}_2`, x: r(pw), y: r(shoulderY - (cy - hh)) },
          { id: `${pkId}_3`, x: r(hw), y: r(ph) },
          { id: `${pkId}_4`, x: 0, y: r(shoulderY - (cy - hh)) },
        ],
        seamCount: 4,
      };
    }
    const linePts = [
      { x: r(cx + hw), y: r(cy - hh) },
      { x: r(cx + hw), y: r(cy + hh) },
      { x: r(cx - hw), y: r(cy + hh) },
      { x: r(cx - hw), y: r(cy - hh) },
    ];
    const curveDrop = shape === 'rounded' ? Math.min(2.6, ph * 0.22) : 0;
    return {
      linePts,
      piecePts: [
        { id: `${pkId}_0`, x: 0, y: 0 },
        { id: `${pkId}_1`, x: r(pw), y: 0 },
        {
          id: `${pkId}_2`,
          x: r(pw),
          y: r(ph),
          cx: curveDrop > 0 ? r(hw) : undefined,
          cy: curveDrop > 0 ? r(ph + curveDrop) : undefined,
        },
        { id: `${pkId}_3`, x: 0, y: r(ph) },
      ],
      seamCount: 3,
    };
  };

  const stampPocketAt = (host: PatternPiece2D, centers: { cx: number; cy: number; tag: string }[]) => {
    const pw = Math.max(5, Math.min(28, pocketWidthCm));
    const ph = Math.max(5, Math.min(28, pocketHeightCm));
    let rightBoardX = Math.max(...project.pieces.flatMap((p) => p.points.map((pt) => pt.x))) + 12;
    const addedLines: InternalLine2D[] = [];
    const addedPieces: PatternPiece2D[] = [];
    const addedSeams: SeamLink[] = [];
    const stamp = Date.now();

    centers.forEach((loc, idx) => {
      const lineId = `pk_line_${stamp}_${idx}`;
      const pkId = `pocket_${stamp}_${idx}`;
      const geom = buildPocketGeometry(pkId, loc.cx, loc.cy, pw, ph, pocketShape);
      const oy = Math.round(loc.cy - ph * 0.5);
      const shiftedPiecePts = geom.piecePts.map((pt) => ({
        ...pt,
        x: Math.round((rightBoardX + pt.x) * 10) / 10,
        y: Math.round((oy + pt.y) * 10) / 10,
        cx: pt.cx !== undefined ? Math.round((rightBoardX + pt.cx) * 10) / 10 : undefined,
        cy: pt.cy !== undefined ? Math.round((oy + pt.cy) * 10) / 10 : undefined,
      }));
      rightBoardX += pw + 6;

      addedLines.push({
        id: lineId,
        name: `Pocket (${loc.tag})`,
        kind: 'stitch',
        points: geom.linePts,
      });

      addedPieces.push({
        id: pkId,
        name: `Pocket ${loc.tag}`,
        color: host.color,
        thicknessMm: host.thicknessMm ?? 2.2,
        hostPieceId: host.id,
        hostInternalLineId: lineId,
        points: shiftedPiecePts,
        pinnedEdges: [],
        arrangement: host.arrangement,
        offsetX: 0,
        offsetY: 0,
        offsetZ: 2.2,
        wrapCurvature: host.wrapCurvature,
        rotateY: 0,
        scale: 1.0,
        edgeTrims: {
          0: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 3, spi: 11 } },
        },
      });

      for (let s = 0; s < geom.seamCount; s++) {
        addedSeams.push({
          id: `${pkId}_s${s}`,
          pieceA: pkId,
          edgeA: s + 1,
          pieceB: host.id,
          edgeB: s,
          internalLineB: lineId,
          reversed: false,
          color: '#64d2ff',
        });
      }
    });

    const nextPieces = [
      ...project.pieces.map((p) =>
        p.id === host.id ? { ...p, internalLines: [...(p.internalLines || []), ...addedLines] } : p
      ),
      ...addedPieces,
    ];
    onChange({ ...project, pieces: nextPieces, seams: [...project.seams, ...addedSeams] });
    if (addedPieces[0]) onSelectPiece(addedPieces[0].id);
    fitPiecesInView(nextPieces);
  };

  const handleAddConfiguredPocket = () => {
    const nonPockets = project.pieces.filter((p) => !p.hostPieceId);
    const host =
      project.pieces.find((p) => p.id === pocketHostId) ||
      (selectedPiece && !selectedPiece.hostPieceId ? selectedPiece : nonPockets[0]);
    if (!host) return;
    const xs = host.points.map((p) => p.x);
    const ys = host.points.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = maxX - minX;
    const h = maxY - minY;
    const hCx = 0.5 * (minX + maxX);
    const cy = minY + h * Math.max(0.18, Math.min(0.82, pocketYRatio));
    const sideOffset = Math.max(4, Math.min(w * 0.26, (w - pocketWidthCm) * 0.42));

    const centers: { cx: number; cy: number; tag: string }[] = [];
    if (pocketSide === 'left') centers.push({ cx: hCx - sideOffset, cy, tag: 'Left' });
    else if (pocketSide === 'right') centers.push({ cx: hCx + sideOffset, cy, tag: 'Right' });
    else if (pocketSide === 'center') centers.push({ cx: hCx, cy, tag: 'Center' });
    else {
      centers.push({ cx: hCx - sideOffset, cy, tag: 'Left' });
      centers.push({ cx: hCx + sideOffset, cy, tag: 'Right' });
    }
    stampPocketAt(host, centers);
  };

  const handleExecuteCut = (cutA: { x: number; y: number }, cutB: { x: number; y: number }) => {
    if (Math.hypot(cutB.x - cutA.x, cutB.y - cutA.y) < 1.5) return;
    const ordered = selectedPiece
      ? [selectedPiece, ...project.pieces.filter((p) => p.id !== selectedPiece.id)]
      : project.pieces;
    for (const piece of ordered) {
      const sliced = slicePatternPieceByLine(piece, cutA, cutB);
      if (sliced) {
        const [pa, pb] = sliced;
        const nextPieces: PatternPiece2D[] = [];
        for (const p of project.pieces) {
          if (p.id === piece.id) {
            nextPieces.push(pa, pb);
          } else {
            nextPieces.push(p);
          }
        }
        const nextSeams = project.seams.filter((s) => s.pieceA !== piece.id && s.pieceB !== piece.id);
        onChange({ ...project, pieces: nextPieces, seams: nextSeams });
        onSelectPiece(pa.id);
        setCutStart(null);
        return;
      }
    }
    setCutStart(null);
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
    if (tool === 'draw' || tool === 'cut') return; // Allow clicking freely across board while drawing or cutting
    e.stopPropagation();
    onSelectPiece(piece.id);
    const pt = clientToBoard(e.clientX, e.clientY);

    if (tool === 'pocket') {
      if (e.button === 0 && !piece.hostPieceId) {
        stampPocketAt(piece, [{ cx: pt.x, cy: pt.y, tag: 'Custom' }]);
      }
      return;
    }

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

    if (tool === 'stamp') {
      if (e.button !== 0) return;
      const szCm = Math.max(4, Math.min(48, stampWidthCm));
      const newStamp: ClothStamp2D = {
        id: `stamp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pieceId: piece.id,
        kind: stampKind,
        x: pt.x,
        y: pt.y,
        sizeCm: szCm,
        rotationDeg: 0,
        opacity: 0.96,
        color: stampColor,
        text: stampKind === 'text' ? (stampText.trim() || 'MANAS') : undefined,
        fontStyle: stampKind === 'text' ? stampFont : undefined,
        motifId: stampKind === 'motif' ? stampMotif : undefined,
        imageB64: stampKind === 'image' ? (stampImageB64 ?? undefined) : undefined,
      };
      onChange({ ...project, stamps: [...(project.stamps || []), newStamp] });
      setSelectedStampId(newStamp.id);
      return;
    }

    if (tool === 'edit') {
      setSelectedStampId(null);
      svgRef.current?.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'piece',
        pieceId: piece.id,
        startX: pt.x,
        startY: pt.y,
        origPts: piece.points.map((v) => ({ ...v })),
        origOffsetX: piece.offsetX,
        origOffsetY: piece.offsetY,
        origInternalLines: piece.internalLines
          ? piece.internalLines.map((ln) => ({ ...ln, points: ln.points.map((q) => ({ ...q })) }))
          : undefined,
        origButtons: (project.buttons || []).map((b) => ({ ...b })),
        origStamps: (project.stamps || []).map((s) => ({ ...s })),
      };
    }
  };

  const handleUploadStampImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result || '');
      if (b64) {
        setStampImageB64(b64);
        setStampKind('image');
        setTool('stamp');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteStamp = (stampId: string) => {
    onChange({
      ...project,
      stamps: (project.stamps || []).filter((s) => s.id !== stampId),
    });
    if (selectedStampId === stampId) setSelectedStampId(null);
  };

  const handleDuplicateStamp = (stampId: string) => {
    const src = (project.stamps || []).find((s) => s.id === stampId);
    if (!src) return;
    const copy: ClothStamp2D = {
      ...src,
      id: `stamp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: src.x + 4,
      y: src.y + 4,
    };
    onChange({ ...project, stamps: [...(project.stamps || []), copy] });
    setSelectedStampId(copy.id);
  };

  /** Scale selected piece's width or height cleanly to an exact typed value in cm around its center. */
  const handleResizePieceDimension = (pieceId: string, axis: 'w' | 'h', targetCm: number) => {
    if (!Number.isFinite(targetCm) || targetCm < 2 || targetCm > 240) return;
    updatePiece(pieceId, (p) => {
      const xs = p.points.map((v) => v.x);
      const ys = p.points.map((v) => v.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const curW = Math.max(maxX - minX, 0.5);
      const curH = Math.max(maxY - minY, 0.5);
      const cx = 0.5 * (minX + maxX);
      const cy = 0.5 * (minY + maxY);
      const sx = axis === 'w' ? targetCm / curW : 1;
      const sy = axis === 'h' ? targetCm / curH : 1;
      const roundHalf = (n: number) => Math.round(n * 10) / 10;
      return {
        ...p,
        points: p.points.map((v) => ({
          ...v,
          x: roundHalf(cx + (v.x - cx) * sx),
          y: roundHalf(cy + (v.y - cy) * sy),
          cx: v.cx !== undefined ? roundHalf(cx + (v.cx - cx) * sx) : undefined,
          cy: v.cy !== undefined ? roundHalf(cy + (v.cy - cy) * sy) : undefined,
        })),
        internalLines: p.internalLines?.map((ln) => ({
          ...ln,
          points: ln.points.map((q) => ({
            x: roundHalf(cx + (q.x - cx) * sx),
            y: roundHalf(cy + (q.y - cy) * sy),
          })),
        })),
      };
    });
  };

  /** Set the exact length (in cm) of an edge by symmetrically adjusting its endpoints & preserving curves. */
  const handleSetEdgeLengthCm = (pieceId: string, edgeIdx: number, targetCm: number) => {
    if (!Number.isFinite(targetCm) || targetCm < 1 || targetCm > 240) return;
    updatePiece(pieceId, (p) => {
      const n = p.points.length;
      if (n < 3 || edgeIdx < 0 || edgeIdx >= n) return p;
      const nextIdx = (edgeIdx + 1) % n;
      const curLen = measurePatternEdgeCm(p.points, edgeIdx);
      if (curLen < 0.2) return p;
      const ratio = targetCm / curLen;
      const a = p.points[edgeIdx];
      const b = p.points[nextIdx];
      const mx = 0.5 * (a.x + b.x);
      const my = 0.5 * (a.y + b.y);
      const round1 = (v: number) => Math.round(v * 10) / 10;
      const nextPts = p.points.map((pt, i) => {
        if (i === edgeIdx) {
          return {
            ...pt,
            x: round1(mx + (a.x - mx) * ratio),
            y: round1(my + (a.y - my) * ratio),
            cx: pt.cx !== undefined ? round1(mx + (pt.cx - mx) * ratio) : undefined,
            cy: pt.cy !== undefined ? round1(my + (pt.cy - my) * ratio) : undefined,
          };
        }
        if (i === nextIdx) {
          return {
            ...pt,
            x: round1(mx + (b.x - mx) * ratio),
            y: round1(my + (b.y - my) * ratio),
          };
        }
        return pt;
      });
      return { ...p, points: nextPts };
    });
  };

  /** Set exact (X, Y) coordinates in cm for a selected corner vertex. */
  const handleSetVertexCoord = (pieceId: string, vertIdx: number, axis: 'x' | 'y', valueCm: number) => {
    if (!Number.isFinite(valueCm)) return;
    const val = Math.round(valueCm * 10) / 10;
    updatePiece(pieceId, (p) => ({
      ...p,
      points: p.points.map((v, i) => (i === vertIdx ? { ...v, [axis]: val } : v)),
    }));
  };

  const handleDownloadUvTemplate = () => {
    if (project.pieces.length === 0) return;
    const bounds = computePatternUvBounds(project);
    const dataUrl = renderUvTemplatePng(project, bounds, 1024);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(project.name || 'Manas_Cloth').replace(/\s+/g, '_')}_UV_Template.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleUploadPreBakeTexture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result || '');
      if (b64) {
        onChange({
          ...project,
          customTextureB64: b64,
          textureOpacity: project.textureOpacity ?? 0.95,
          textureScale: project.textureScale ?? 1.0,
        });
        setShowUvTexture2D(true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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
    if (tool === 'cut') {
      if (e.button === 2) {
        setCutStart(null);
        return;
      }
      if (e.button !== 0) return;
      const raw = clientToBoard(e.clientX, e.clientY);
      if (!cutStart) {
        setCutStart(raw);
      } else {
        handleExecuteCut(cutStart, raw);
      }
      return;
    }
    if (tool === 'draw') {
      // Right-click cleanly leaves/lifts the point without auto-filling!
      if (e.button === 2) {
        if (draftPoints.length > 0) {
          if (!drawPaused) {
            setDrawPaused(true);
            setSnapGuides({ x: null, y: null });
          } else {
            setDraftPoints((prev) => prev.slice(0, -1));
          }
        }
        return;
      }
      if (e.button !== 0) return;
      const raw = clientToBoard(e.clientX, e.clientY);
      const { pt } = applyDrawSnap(raw);
      if (!mirrorDraw && draftPoints.length >= 3) {
        const d0 = Math.hypot(raw.x - draftPoints[0].x, raw.y - draftPoints[0].y);
        if (d0 < 4.5) {
          finishDraftPolygon();
          return;
        }
      }
      setDrawPaused(false);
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

    if (drag.kind === 'stamp_move') {
      onChange({
        ...project,
        stamps: (project.stamps || []).map((s) =>
          s.id === drag.stampId
            ? {
                ...s,
                x: Math.round((raw.x - drag.offsetX) * 2) / 2,
                y: Math.round((raw.y - drag.offsetY) * 2) / 2,
              }
            : s
        ),
      });
      return;
    }

    if (drag.kind === 'stamp_resize') {
      const dist = Math.max(1.5, Math.hypot(raw.x - drag.cx, raw.y - drag.cy));
      const ratio = Math.max(0.25, Math.min(4.0, dist / Math.max(1.5, drag.startDist)));
      onChange({
        ...project,
        stamps: (project.stamps || []).map((s) =>
          s.id === drag.stampId
            ? {
                ...s,
                sizeCm: Math.max(3, Math.min(60, Math.round(drag.origSize * ratio * 2) / 2)),
              }
            : s
        ),
      });
      return;
    }

    if (drag.kind === 'stamp_rotate') {
      const curAngle = (Math.atan2(raw.y - drag.cy, raw.x - drag.cx) * 180) / Math.PI;
      const nextRot = Math.round(drag.origRot + (curAngle - drag.startAngle));
      onChange({
        ...project,
        stamps: (project.stamps || []).map((s) =>
          s.id === drag.stampId ? { ...s, rotationDeg: nextRot } : s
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
                offsetX: syncMove3D
                  ? Math.max(-60, Math.min(60, Math.round((drag.origOffsetX + dx) * 2) / 2))
                  : p.offsetX,
                offsetY: syncMove3D
                  ? Math.max(-60, Math.min(60, Math.round((drag.origOffsetY - dy) * 2) / 2))
                  : p.offsetY,
                points: drag.origPts.map((v) => ({
                  ...v,
                  x: Math.round((v.x + dx) * 2) / 2,
                  y: Math.round((v.y + dy) * 2) / 2,
                  cx: v.cx !== undefined ? Math.round((v.cx + dx) * 2) / 2 : undefined,
                  cy: v.cy !== undefined ? Math.round((v.cy + dy) * 2) / 2 : undefined,
                })),
                internalLines: drag.origInternalLines
                  ? drag.origInternalLines.map((ln) => ({
                      ...ln,
                      points: ln.points.map((q) => ({
                        x: Math.round((q.x + dx) * 2) / 2,
                        y: Math.round((q.y + dy) * 2) / 2,
                      })),
                    }))
                  : p.internalLines,
              }
        ),
        buttons: drag.origButtons.map((b) =>
          b.pieceId === drag.pieceId
            ? { ...b, x: Math.round((b.x + dx) * 2) / 2, y: Math.round((b.y + dy) * 2) / 2 }
            : b
        ),
        stamps: drag.origStamps.map((s) =>
          s.pieceId === drag.pieceId
            ? { ...s, x: Math.round((s.x + dx) * 2) / 2, y: Math.round((s.y + dy) * 2) / 2 }
            : s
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
  const isDetailGroup = tool === 'button' || tool === 'trim' || tool === 'internal' || tool === 'pocket';
  const nearCloseStart =
    tool === 'draw' &&
    !mirrorDraw &&
    draftPoints.length >= 3 &&
    cursorBoard !== null &&
    Math.hypot(cursorBoard.x - draftPoints[0].x, cursorBoard.y - draftPoints[0].y) < 4.5;

  const liveSegLenCm =
    tool === 'draw' && !drawPaused && draftPoints.length > 0 && cursorBoard
      ? Math.hypot(
          cursorBoard.x - draftPoints[draftPoints.length - 1].x,
          cursorBoard.y - draftPoints[draftPoints.length - 1].y
        )
      : 0;

  const selectedStamp = useMemo(
    () => (project.stamps || []).find((s) => s.id === selectedStampId) || null,
    [project.stamps, selectedStampId]
  );

  // Blender-like X / Delete & Shift+D keyboard shortcuts for selected stamps & pieces inside 2D editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.key === 'Delete' || e.key === 'Backspace' || e.key.toLowerCase() === 'x') && selectedStampId) {
        e.preventDefault();
        handleDeleteStamp(selectedStampId);
      } else if (e.shiftKey && e.key.toLowerCase() === 'd' && selectedStampId) {
        e.preventDefault();
        handleDuplicateStamp(selectedStampId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedStampId, project]);

  return (
    <div className="flex h-full flex-col bg-[#09090b] text-zinc-100">
      {/* Docked Non-Overlapping Contextual Top Strip (Zero overlap with 2D pattern canvas!) */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.08] bg-[#111114]/95 px-3 py-1.5 text-[10px]">
        {tool === 'draw' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={drawZone}
              onChange={(e) => setDrawZone(e.target.value as ArrangementZone)}
              aria-label="Target body region for new piece"
              className="rounded-lg border border-white/[0.1] bg-[#09090b] px-2 py-1 text-[10px] font-medium text-white outline-none"
            >
              {QUICK_ZONES.map((z) => (
                <option key={z.value} value={z.value} className="bg-[#141417]">
                  Zone: {z.label}
                </option>
              ))}
            </select>
            {onTogglePickBodyZone3D && (
              <button
                type="button"
                onClick={onTogglePickBodyZone3D}
                title="Click any part of the 3D avatar to auto-target that body region"
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                  pickBodyZone3D
                    ? 'bg-white text-black'
                    : 'border border-white/[0.1] bg-white/[0.06] text-zinc-200 hover:bg-white/[0.14]'
                }`}
              >
                <Crosshair className="h-3 w-3" /> {pickBodyZone3D ? 'Click 3D Avatar…' : 'Pick 3D Zone'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMirrorDraw((v) => !v)}
              title="Draw half a symmetric garment across the Mirror Axis"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                mirrorDraw
                  ? 'bg-emerald-400 text-black'
                  : 'border border-white/[0.1] bg-white/[0.06] text-zinc-200 hover:bg-white/[0.14]'
              }`}
            >
              <FlipHorizontal2 className="h-3 w-3" /> Mirror {mirrorDraw ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setDrawFillPreview((v) => !v)}
              className={`rounded-lg px-2 py-1 text-[10px] font-medium ${
                drawFillPreview ? 'bg-white text-black font-semibold' : 'bg-white/[0.06] text-zinc-300'
              }`}
            >
              Fill {drawFillPreview ? 'ON' : 'OFF'}
            </button>
            <span className="text-zinc-400">
              {draftPoints.length > 0
                ? `${draftPoints.length} pts${drawPaused ? ' · Pen Up' : ''}`
                : 'LMB plot · RMB lift pen'}
            </span>
            {draftPoints.length > 0 && (
              <button
                type="button"
                onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
                className="rounded-lg bg-white/[0.08] px-2 py-1 text-zinc-200 hover:bg-white/[0.15]"
              >
                Undo Pt
              </button>
            )}
            {draftPoints.length >= (mirrorDraw ? 2 : 3) && (
              <button
                type="button"
                onClick={finishDraftPolygon}
                className="rounded-lg bg-[#30d158] px-2.5 py-1 font-semibold text-black hover:bg-[#49dc6e]"
              >
                Fill &amp; Create
              </button>
            )}
            {draftPoints.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDraftPoints([]);
                  setDrawPaused(false);
                  setSnapGuides({ x: null, y: null });
                }}
                className="rounded-lg bg-white/[0.08] px-2 py-1 text-[#ff6961] hover:bg-white/[0.14]"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {tool === 'edit' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedPiece ? (
              <>
                <button
                  type="button"
                  onClick={handleCopyAsBackPanel}
                  title="Duplicate & mirror this panel as Back Panel"
                  className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-black transition hover:bg-zinc-200"
                >
                  <Copy className="h-3 w-3" /> Copy as Back
                </button>
                <button
                  type="button"
                  onClick={() => selectTool('draw')}
                  className="flex items-center gap-1 rounded-lg bg-white/[0.07] px-2 py-1 font-medium text-white transition hover:bg-white/[0.14]"
                >
                  <Plus className="h-3 w-3" /> New Panel
                </button>
                <button
                  type="button"
                  onClick={() => selectTool('cut')}
                  className="flex items-center gap-1 rounded-lg bg-white/[0.07] px-2 py-1 font-medium text-rose-200 transition hover:bg-rose-500/20 hover:text-white"
                >
                  <Scissors className="h-3 w-3" /> Cut
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPocketHostId(selectedPiece.hostPieceId || selectedPiece.id);
                    selectTool('pocket');
                  }}
                  className="rounded-lg bg-white/[0.07] px-2 py-1 font-medium text-zinc-200 transition hover:bg-white/[0.14] hover:text-white"
                >
                  + Pocket
                </button>
                <button
                  type="button"
                  onClick={handleMirrorPiece}
                  title="Mirror Copy"
                  className="rounded-lg bg-white/[0.07] p-1 text-zinc-200 transition hover:bg-white/[0.14] hover:text-white"
                >
                  <FlipHorizontal2 className="h-3 w-3" />
                </button>
                {selectedVert && selectedVert.pieceId === selectedPiece.id && selectedPiece.points.length > 3 && (
                  <button
                    type="button"
                    onClick={handleDeleteSelectedVertex}
                    className="rounded-lg bg-[#ff375f]/20 px-2 py-1 font-medium text-[#ff6961] hover:bg-[#ff375f]/35"
                  >
                    Del Pt
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeletePiece(selectedPiece.id)}
                  title="Delete selected panel"
                  className="rounded-lg bg-white/[0.07] p-1 text-[#ff6961] transition hover:bg-[#ff375f]/20"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            ) : (
              <span className="text-zinc-400">Drag corners or edge midpoints to curve · Use Draw or Templates to create panels</span>
            )}
            {selectedStamp && (
              <div className="ml-auto flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2 py-0.5">
                <span className="text-zinc-300">Stamp: {selectedStamp.text || selectedStamp.motifId || 'Image'}</span>
                <button
                  type="button"
                  onClick={() => handleDuplicateStamp(selectedStamp.id)}
                  title="Duplicate Stamp (Shift+D)"
                  className="rounded bg-white/[0.1] px-1.5 py-0.5 text-zinc-200 hover:bg-white/[0.2]"
                >
                  Dup
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStamp(selectedStamp.id)}
                  title="Delete Stamp (X)"
                  className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300 hover:bg-rose-500/35"
                >
                  Del
                </button>
              </div>
            )}
          </div>
        )}

        {tool === 'stamp' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#09090b] p-0.5">
              {(
                [
                  ['text', 'Text', <Type key="t" className="h-3 w-3" />],
                  ['image', 'PNG', <ImageIcon key="i" className="h-3 w-3" />],
                  ['motif', 'Motif', <Sparkles key="m" className="h-3 w-3" />],
                ] as const
              ).map(([k, lbl, ic]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStampKind(k)}
                  className={`flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold transition ${
                    stampKind === k ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ic} {lbl}
                </button>
              ))}
            </div>

            {stampKind === 'text' && (
              <>
                <input
                  type="text"
                  value={stampText}
                  onChange={(e) => setStampText(e.target.value)}
                  placeholder="Stamp text (e.g. CHAI WALA)"
                  aria-label="Stamp text"
                  className="w-32 rounded-lg border border-white/[0.12] bg-[#09090b] px-2 py-1 text-[10.5px] font-semibold text-white outline-none focus:border-white/40"
                />
                <select
                  value={stampFont}
                  onChange={(e) => setStampFont(e.target.value as any)}
                  className="rounded-lg border border-white/[0.1] bg-[#09090b] px-1.5 py-1 text-[10px] text-white outline-none"
                >
                  <option value="bold">Bold Sans</option>
                  <option value="serif">Classic Serif</option>
                  <option value="mono">Mono</option>
                  <option value="script">Italic Script</option>
                </select>
              </>
            )}

            {stampKind === 'image' && (
              <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.15] bg-white/[0.08] px-2.5 py-1 font-semibold text-white hover:bg-white/[0.16]">
                <Upload className="h-3 w-3" />
                <span>{stampImageB64 ? 'Change PNG' : 'Upload PNG'}</span>
                <input type="file" accept="image/*" onChange={handleUploadStampImage} className="hidden" />
              </label>
            )}

            {stampKind === 'motif' && (
              <select
                value={stampMotif}
                onChange={(e) => setStampMotif(e.target.value as ClothStampMotifId)}
                className="rounded-lg border border-white/[0.1] bg-[#09090b] px-2 py-1 text-[10px] font-medium text-white outline-none"
              >
                <option value="lotus">Lotus Emblem</option>
                <option value="mandala">Mandala Crest</option>
                <option value="om">Om Symbol</option>
                <option value="paisley">Paisley Motif</option>
                <option value="star">Star Crest</option>
                <option value="bolt">Lightning Bolt</option>
                <option value="badge">Shield Badge</option>
              </select>
            )}

            {stampKind !== 'image' && (
              <input
                type="color"
                value={stampColor}
                onChange={(e) => setStampColor(e.target.value)}
                title="Stamp ink color"
                className="h-6 w-6 cursor-pointer rounded border border-white/20 bg-transparent p-0"
              />
            )}

            <label className="flex items-center gap-1 text-zinc-400">
              <span>Size</span>
              <input
                type="number"
                min={4}
                max={48}
                value={stampWidthCm}
                onChange={(e) => setStampWidthCm(Math.max(4, Math.min(48, Number(e.target.value) || 12)))}
                className="w-16 rounded border border-white/[0.12] bg-[#09090b] px-2 py-0.5 text-center font-mono text-white outline-none"
              />
              <span>cm</span>
            </label>

            <span className="text-emerald-300">Click any panel to stamp · Drag handles to resize/rotate</span>

            {selectedStamp && (
              <button
                type="button"
                onClick={() => handleDeleteStamp(selectedStamp.id)}
                className="ml-auto rounded-lg bg-rose-500/20 px-2 py-1 font-semibold text-rose-300 hover:bg-rose-500/35"
              >
                Delete Stamp
              </button>
            )}
          </div>
        )}

        {tool === 'cut' && (
          <div className="flex items-center gap-2">
            <Scissors className="h-3.5 w-3.5 text-rose-400" />
            <span className="font-semibold text-white">
              {cutStart ? 'Click 2nd point across the panel to slice' : 'Click 1st cut point outside or on panel · Right-click cancels'}
            </span>
            {cutStart && (
              <button
                type="button"
                onClick={() => setCutStart(null)}
                className="rounded-lg bg-white/[0.1] px-2 py-0.5 text-rose-300"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {tool === 'pocket' && (
          <div className="flex items-center gap-2">
            <Square className="h-3.5 w-3.5 text-white" />
            <span className="font-semibold text-white">
              Click anywhere on a panel to place a {pocketWidthCm}×{pocketHeightCm}cm {pocketShape} pocket
            </span>
            <span className="text-zinc-400">(or use Exact Side in Elastic &amp; Trim below)</span>
          </div>
        )}

        {tool === 'sew' && (
          <div className="flex flex-wrap items-center gap-1.5">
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
                  : 'bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14]'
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
                className={`h-3.5 w-3.5 rounded-full transition ${
                  activeSeamColor === col ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#111114]' : 'opacity-80 hover:opacity-100'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
            {sewPending && (
              <button
                type="button"
                onClick={() => setSewPending(null)}
                className="ml-1 rounded-lg bg-white/[0.08] px-2 py-0.5 text-[#ff6961]"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {tool === 'internal' && (
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-300">Click points inside a panel for stitch/fold lines</span>
            {intDraftPts.length >= 2 && (
              <>
                <button
                  type="button"
                  onClick={() => finishInternalLine('stitch')}
                  className="rounded-lg bg-[#64d2ff] px-2 py-0.5 font-semibold text-black"
                >
                  Save Stitch
                </button>
                <button
                  type="button"
                  onClick={() => finishInternalLine('fold')}
                  className="rounded-lg bg-[#bf5af2] px-2 py-0.5 font-semibold text-white"
                >
                  Save Fold
                </button>
                <button
                  type="button"
                  onClick={() => setIntDraftPts([])}
                  className="rounded-lg bg-white/[0.08] px-2 py-0.5 text-[#ff6961]"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        )}

        {(tool === 'pin' || tool === 'elastic' || tool === 'button' || tool === 'trim') && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-300">
              {tool === 'pin'
                ? 'Click any edge to pin/unpin it to the avatar'
                : tool === 'elastic'
                  ? 'Click any edge to toggle elastic gathering'
                  : tool === 'button'
                    ? 'Click any panel to place 3D buttons (drag to move)'
                    : 'Click any edge to configure border binding & thin topstitch'}
            </span>
          </div>
        )}

        {project.pieces.length === 0 && onOpenTemplates && (
          <button
            type="button"
            onClick={onOpenTemplates}
            className="ml-auto rounded-lg bg-white px-2.5 py-1 text-[10px] font-semibold text-black hover:bg-zinc-200"
          >
            Open Templates
          </button>
        )}
      </div>

      {/* Interactive Full-Bleed 2D CAD Canvas (100% Unobstructed — Zero Floating Overlays!) */}
      <div className="relative min-h-[220px] flex-1 overflow-hidden bg-[#0a0a0d]">
        <svg
          ref={svgRef}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={(e) => {
            e.preventDefault();
            zoom(e.deltaY > 0 ? 1.1 : 0.91);
          }}
          className={`h-full w-full select-none touch-none ${
            tool === 'draw' || tool === 'cut' || tool === 'pocket' || tool === 'internal' || tool === 'button' || tool === 'stamp'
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

          {/* Subtle 1:1 cm Avatar Body Reference Silhouettes (Top + Bottom + Footwear + Headgear) */}
          {guideMode !== 'off' && (
            <g pointerEvents="none" opacity={0.92}>
              {(guideMode === 'both' || guideMode === 'top') && (
                <>
                  <path
                    d={buildTorsoSilhouettePath(35, false)}
                    fill="rgba(255,255,255,0.015)"
                    stroke="rgba(255,255,255,0.11)"
                    strokeWidth="0.4"
                    strokeDasharray="1.8 1.5"
                  />
                  <path
                    d={buildTorsoSilhouettePath(105, true)}
                    fill="rgba(255,255,255,0.015)"
                    stroke="rgba(255,255,255,0.11)"
                    strokeWidth="0.4"
                    strokeDasharray="1.8 1.5"
                  />
                  <line x1="8" y1="47" x2="132" y2="47" stroke="rgba(255,255,255,0.055)" strokeWidth="0.28" strokeDasharray="1 2" />
                  <line x1="8" y1="62" x2="132" y2="62" stroke="rgba(255,255,255,0.055)" strokeWidth="0.28" strokeDasharray="1 2" />
                  <text x="35" y="7.2" textAnchor="middle" fill="rgba(255,255,255,0.24)" fontSize="2.2" fontWeight="600">
                    FRONT TOP GUIDE · 1:1 cm
                  </text>
                  <text x="105" y="7.2" textAnchor="middle" fill="rgba(255,255,255,0.24)" fontSize="2.2" fontWeight="600">
                    BACK TOP GUIDE · 1:1 cm
                  </text>
                  <text x="6.5" y="13.8" textAnchor="end" fill="rgba(255,255,255,0.2)" fontSize="1.9">Shoulder</text>
                  <text x="6.5" y="47.5" textAnchor="end" fill="rgba(255,255,255,0.2)" fontSize="1.9">Waist</text>
                  <text x="6.5" y="62.5" textAnchor="end" fill="rgba(255,255,255,0.2)" fontSize="1.9">Hip</text>
                  <text x="6.5" y="84.5" textAnchor="end" fill="rgba(255,255,255,0.2)" fontSize="1.9">Hem</text>
                </>
              )}

              {(guideMode === 'both' || guideMode === 'bottom') && (() => {
                const topY = guideMode === 'both' ? 47 : 12;
                return (
                  <>
                    <path
                      d={buildBottomSilhouettePath(35, topY)}
                      fill="rgba(99,102,241,0.015)"
                      stroke="rgba(165,180,252,0.16)"
                      strokeWidth="0.4"
                      strokeDasharray="1.8 1.5"
                    />
                    <path
                      d={buildBottomSilhouettePath(105, topY)}
                      fill="rgba(99,102,241,0.015)"
                      stroke="rgba(165,180,252,0.16)"
                      strokeWidth="0.4"
                      strokeDasharray="1.8 1.5"
                    />
                    <line x1="8" y1={topY + 26} x2="132" y2={topY + 26} stroke="rgba(165,180,252,0.07)" strokeWidth="0.28" strokeDasharray="1 2" />
                    <line x1="8" y1={topY + 56} x2="132" y2={topY + 56} stroke="rgba(165,180,252,0.07)" strokeWidth="0.28" strokeDasharray="1 2" />
                    <line x1="8" y1={topY + 88} x2="132" y2={topY + 88} stroke="rgba(165,180,252,0.07)" strokeWidth="0.28" strokeDasharray="1 2" />
                    {guideMode === 'bottom' && (
                      <>
                        <text x="35" y="9" textAnchor="middle" fill="rgba(165,180,252,0.32)" fontSize="2.2" fontWeight="600">
                          FRONT BOTTOM GUIDE · 1:1 cm
                        </text>
                        <text x="105" y="9" textAnchor="middle" fill="rgba(165,180,252,0.32)" fontSize="2.2" fontWeight="600">
                          BACK BOTTOM GUIDE · 1:1 cm
                        </text>
                        <text x="6.5" y={topY + 0.5} textAnchor="end" fill="rgba(165,180,252,0.26)" fontSize="1.9">Waist</text>
                      </>
                    )}
                    <text x="6.5" y={topY + 26.5} textAnchor="end" fill="rgba(165,180,252,0.26)" fontSize="1.9">Crotch</text>
                    <text x="6.5" y={topY + 56.5} textAnchor="end" fill="rgba(165,180,252,0.26)" fontSize="1.9">Knee</text>
                    <text x="6.5" y={topY + 88.5} textAnchor="end" fill="rgba(165,180,252,0.26)" fontSize="1.9">Ankle</text>
                  </>
                );
              })()}

              {guideMode === 'footwear' && (
                <>
                  <path d={buildShoeGuidePath(26, 20)} fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.16)" strokeWidth="0.4" strokeDasharray="1.6 1.2" />
                  <path d={buildShoeGuidePath(62, 20)} fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.16)" strokeWidth="0.4" strokeDasharray="1.6 1.2" />
                  <text x="26" y="12" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="2.1" fontWeight="600">LEFT FOOT UPPER</text>
                  <text x="62" y="12" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="2.1" fontWeight="600">RIGHT FOOT UPPER</text>
                </>
              )}

              {guideMode === 'headgear' && (
                <>
                  <path d={buildHeadgearGuidePath(35, 16)} fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.16)" strokeWidth="0.4" strokeDasharray="1.6 1.2" />
                  <rect x="64" y="20" width="56" height="12" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.16)" strokeWidth="0.4" strokeDasharray="1.6 1.2" />
                  <text x="35" y="11" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="2.1" fontWeight="600">CROWN DOME</text>
                  <text x="92" y="17" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="2.1" fontWeight="600">HEADBAND (56cm)</text>
                </>
              )}
            </g>
          )}

          {/* Mirror Draw Center Symmetry Axis */}
          {tool === 'draw' && mirrorDraw && (
            <g pointerEvents="none">
              <line
                x1={mirrorAxisX}
                y1={viewBox.y - 100}
                x2={mirrorAxisX}
                y2={viewBox.y + viewBox.h + 100}
                stroke="#30d158"
                strokeWidth="0.45"
                strokeDasharray="2.2 1.4"
                opacity={0.85}
              />
              <text
                x={mirrorAxisX}
                y={Math.max(viewBox.y + 5, 4.5)}
                textAnchor="middle"
                fill="#30d158"
                fontSize="2.0"
                fontWeight="700"
              >
                MIRROR AXIS (X={mirrorAxisX}cm)
              </text>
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
            const uvB = computePatternUvBounds(project);
            const clipId = `clip_piece_${piece.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

            return (
              <g key={piece.id}>
                <defs>
                  <clipPath id={clipId}>
                    <path d={pathD} />
                  </clipPath>
                </defs>
                <path
                  d={pathD}
                  fill={piece.color}
                  fillOpacity={isSel ? 0.30 : 0.18}
                  stroke={isSel ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.34)'}
                  strokeWidth={isSel ? 0.65 : 0.42}
                  onPointerDown={(e) => handlePieceBodyPointerDown(e, piece)}
                />

                {/* Live Pre-Bake UV-Unwrapped Cloth Texture Preview on 2D Board */}
                {showUvTexture2D && project.customTextureB64 && (
                  <g clipPath={`url(#${clipId})`} pointerEvents="none" opacity={Math.min(0.82, project.textureOpacity ?? 0.85)}>
                    <image
                      href={project.customTextureB64}
                      x={uvB.minX - uvB.span * 0.04 + (project.textureOffsetX ?? 0) * uvB.span}
                      y={uvB.minY - uvB.span * 0.04 + (project.textureOffsetY ?? 0) * uvB.span}
                      width={(uvB.span / 0.92) / Math.max(0.25, project.textureScale ?? 1)}
                      height={(uvB.span / 0.92) / Math.max(0.25, project.textureScale ?? 1)}
                      preserveAspectRatio="xMidYMid slice"
                    />
                  </g>
                )}

                {/* Piece Title Badge */}
                <text
                  x={cx}
                  y={cy - 0.8}
                  textAnchor="middle"
                  fill="#ffffff"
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
                  fill="rgba(228,228,231,0.72)"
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
                      : isEdgeSel
                        ? '#ffffff'
                        : seamHit
                          ? seamHit.color
                          : elastic
                            ? '#c084fc'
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
                      {/* Real Zigzag Wave on Elastic Edges */}
                      {elastic ? (
                        <path
                          d={buildElasticZigzagPath(piece.points, eIdx)}
                          fill="none"
                          stroke="#c084fc"
                          strokeWidth={isEdgeSel ? 1.25 : 0.9}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ) : (
                        <path
                          d={edgeD}
                          fill="none"
                          stroke={strokeCol}
                          strokeWidth={
                            isPending || isSeamHi || isEdgeSel
                              ? 1.75
                              : seamHit || isPinned || (isHov && tool === 'sew')
                                ? 1.15
                                : 0.55
                          }
                          strokeLinecap="round"
                        />
                      )}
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

          {/* Draw-and-Cut Knife Preview Line */}
          {tool === 'cut' && cutStart && cursorBoard && (
            <g pointerEvents="none">
              <line
                x1={cutStart.x}
                y1={cutStart.y}
                x2={cursorBoard.x}
                y2={cursorBoard.y}
                stroke="#ff375f"
                strokeWidth="0.9"
                strokeDasharray="2.0 1.0"
              />
              <circle cx={cutStart.x} cy={cutStart.y} r="1.4" fill="#ff375f" stroke="#ffffff" strokeWidth="0.35" />
              <circle cx={cursorBoard.x} cy={cursorBoard.y} r="1.2" fill="#ffffff" stroke="#ff375f" strokeWidth="0.35" />
            </g>
          )}

          {/* Freeform Polygon Draft Preview (Unfilled Open Polyline by Default + Mirror Draw Preview!) */}
          {tool === 'draw' && draftPoints.length > 0 && (
            <g pointerEvents="none">
              {drawFillPreview && draftPoints.length >= 3 && (
                <polygon
                  points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="rgba(255,255,255,0.12)"
                  stroke="none"
                />
              )}
              <polyline
                points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={drawPaused ? '#30d158' : '#0a84ff'}
                strokeWidth="0.7"
                strokeDasharray="1.6 1.0"
              />
              {/* Live Mirror Draw Ghost Polyline & Mirrored Vertices */}
              {mirrorDraw && (
                <>
                  <polyline
                    points={draftPoints.map((p) => `${(2 * mirrorAxisX - p.x).toFixed(2)},${p.y.toFixed(2)}`).join(' ')}
                    fill="none"
                    stroke="#30d158"
                    strokeWidth="0.65"
                    strokeDasharray="1.4 1.0"
                    opacity={0.85}
                  />
                  {draftPoints.map((p, i) => (
                    <circle
                      key={`m_${i}`}
                      cx={2 * mirrorAxisX - p.x}
                      cy={p.y}
                      r={1.15}
                      fill="#30d158"
                      opacity={0.75}
                    />
                  ))}
                  {!drawPaused && cursorBoard && (
                    <line
                      x1={2 * mirrorAxisX - draftPoints[draftPoints.length - 1].x}
                      y1={draftPoints[draftPoints.length - 1].y}
                      x2={2 * mirrorAxisX - cursorBoard.x}
                      y2={cursorBoard.y}
                      stroke="#30d158"
                      strokeWidth="0.45"
                      strokeDasharray="1.1 0.9"
                      opacity={0.7}
                    />
                  )}
                </>
              )}
              {!drawPaused && cursorBoard && (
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

          {/* Direct Click-to-Stamp Decals (Image / Text / Motif) with Drag, Resize & Rotate Handles */}
          {(project.stamps || []).map((st) => {
            const isSel = selectedStampId === st.id;
            const hw = Math.max(1.5, st.sizeCm * 0.5);
            const hh = st.kind === 'text' ? Math.max(1.4, st.sizeCm * 0.22) : hw;
            const fontMap: Record<string, string> = {
              bold: 'Impact, "Arial Black", sans-serif',
              serif: 'Georgia, serif',
              mono: 'ui-monospace, monospace',
              script: 'Georgia, "Times New Roman", serif',
            };
            const motifGlyph: Record<ClothStampMotifId, string> = {
              lotus: '❀',
              mandala: '❂',
              om: 'ॐ',
              star: '★',
              bolt: '⚡',
              paisley: '❦',
              badge: '❖',
            };
            return (
              <g
                key={st.id}
                transform={`translate(${st.x}, ${st.y}) rotate(${st.rotationDeg})`}
                className="cursor-move"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  setSelectedStampId(st.id);
                  const raw = clientToBoard(e.clientX, e.clientY);
                  svgRef.current?.setPointerCapture(e.pointerId);
                  dragRef.current = {
                    kind: 'stamp_move',
                    stampId: st.id,
                    offsetX: raw.x - st.x,
                    offsetY: raw.y - st.y,
                  };
                }}
              >
                <rect
                  x={-hw}
                  y={-hh}
                  width={hw * 2}
                  height={hh * 2}
                  fill="rgba(255,255,255,0.02)"
                  stroke={isSel ? '#38bdf8' : 'rgba(255,255,255,0.35)'}
                  strokeWidth={isSel ? 0.45 : 0.25}
                  strokeDasharray={isSel ? undefined : '1.0 0.8'}
                />
                {st.kind === 'image' && st.imageB64 ? (
                  <image
                    href={st.imageB64}
                    x={-hw}
                    y={-hh}
                    width={hw * 2}
                    height={hh * 2}
                    opacity={st.opacity}
                    preserveAspectRatio="xMidYMid meet"
                    pointerEvents="none"
                  />
                ) : st.kind === 'text' ? (
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={st.color}
                    opacity={st.opacity}
                    fontSize={Math.max(1.8, Math.min(hh * 1.45, (hw * 2.2) / Math.max(3, (st.text || 'TEXT').length * 0.58)))}
                    fontWeight="800"
                    fontStyle={st.fontStyle === 'script' ? 'italic' : 'normal'}
                    fontFamily={fontMap[st.fontStyle || 'bold']}
                    pointerEvents="none"
                    style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.45)', strokeWidth: 0.35 }}
                  >
                    {st.text || 'TEXT'}
                  </text>
                ) : (
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={st.color}
                    opacity={st.opacity}
                    fontSize={Math.min(hw, hh) * 1.55}
                    pointerEvents="none"
                  >
                    {motifGlyph[st.motifId || 'star']}
                  </text>
                )}

                {isSel && (
                  <>
                    {/* Cyan Rotate Handle (Top) */}
                    <line x1={0} y1={-hh} x2={0} y2={-hh - 3.0} stroke="#38bdf8" strokeWidth={0.35} />
                    <circle
                      cx={0}
                      cy={-hh - 3.2}
                      r={1.15}
                      fill="#38bdf8"
                      stroke="#0b0d12"
                      strokeWidth={0.3}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const raw = clientToBoard(e.clientX, e.clientY);
                        svgRef.current?.setPointerCapture(e.pointerId);
                        dragRef.current = {
                          kind: 'stamp_rotate',
                          stampId: st.id,
                          cx: st.x,
                          cy: st.y,
                          startAngle: (Math.atan2(raw.y - st.y, raw.x - st.x) * 180) / Math.PI,
                          origRot: st.rotationDeg,
                        };
                      }}
                    />
                    {/* White Corner Resize Handle (Bottom-Right) */}
                    <rect
                      x={hw - 1.1}
                      y={hh - 1.1}
                      width={2.2}
                      height={2.2}
                      rx={0.4}
                      fill="#ffffff"
                      stroke="#0b0d12"
                      strokeWidth={0.3}
                      className="cursor-nwse-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const raw = clientToBoard(e.clientX, e.clientY);
                        svgRef.current?.setPointerCapture(e.pointerId);
                        dragRef.current = {
                          kind: 'stamp_resize',
                          stampId: st.id,
                          cx: st.x,
                          cy: st.y,
                          startDist: Math.max(1.5, Math.hypot(raw.x - st.x, raw.y - st.y)),
                          origSize: st.sizeCm,
                        };
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Docked Non-Overlapping Sub-Tool Bar for Anchor / Detail */}
      {(isAnchorGroup || isDetailGroup) && (
        <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-center gap-1 border-t border-white/[0.08] bg-[#0e0e11] px-3 py-1 text-[10px]">
          {isAnchorGroup ? (
            <>
              <button
                type="button"
                onClick={() => selectTool('pin')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'pin' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Pin className="h-3 w-3" /> Tack Pin
              </button>
              <button
                type="button"
                onClick={() => selectTool('elastic')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'elastic' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Waves className="h-3 w-3" /> Elastic Gather
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => selectTool('pocket')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'pocket' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Square className="h-3 w-3" /> Pockets
              </button>
              <button
                type="button"
                onClick={() => selectTool('button')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'button' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <CircleDot className="h-3 w-3" /> Buttons
              </button>
              <button
                type="button"
                onClick={() => selectTool('trim')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'trim' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3 w-3" /> Borders &amp; Stitch
              </button>
              <button
                type="button"
                onClick={() => selectTool('internal')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                  tool === 'internal' ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Spline className="h-3 w-3" /> Internal Line
              </button>
            </>
          )}
        </div>
      )}

      {/* Docked Non-Overlapping Bottom Tool Dock & View Controls */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.09] bg-[#111114] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-white/[0.1] bg-[#09090b] p-0.5">
          {(
            [
              ['edit', 'Shape', <MousePointer2 key="e" className="h-3.5 w-3.5" />, tool === 'edit', 'Move corners, drag edge midpoints to curve IN/OUT, or move panels'],
              ['draw', 'Draw', <PenTool key="d" className="h-3.5 w-3.5" />, tool === 'draw', 'Left-click points, Right-click lifts pen, Mirror Draw supported'],
              ['cut', 'Cut', <Scissors key="c" className="h-3.5 w-3.5" />, tool === 'cut', 'Draw a 2-point knife line across any panel to split it'],
              ['sew', 'Sew', <Link2 key="s" className="h-3.5 w-3.5" />, tool === 'sew', 'Color-coded edge-to-edge sewing'],
              ['stamp', 'Stamp', <Stamp key="st" className="h-3.5 w-3.5" />, tool === 'stamp', 'Click directly on any panel to stamp Text, PNG images, or Motifs'],
              ['pin', 'Anchor', <Pin key="p" className="h-3.5 w-3.5" />, isAnchorGroup, 'Tack pins & elastic gathering edges'],
              ['trim', 'Detail', <Sparkles key="t" className="h-3.5 w-3.5" />, isDetailGroup, 'Pockets, 3D buttons, borders/topstitch & internal lines'],
            ] as const
          ).map(([id, label, icon, active, title]) => (
            <button
              key={id}
              type="button"
              title={title}
              onClick={() => selectTool(id)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition ${
                active
                  ? 'bg-white text-black shadow-sm font-semibold'
                  : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Utility Controls (Undo/Redo · Guide Mode · cm · Zoom) */}
        <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/[0.1] bg-[#09090b] px-1.5 py-0.5 text-[10px]">
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo pattern edit (Ctrl+Z)"
              className="rounded-lg p-1 text-zinc-300 hover:bg-white/[0.1] disabled:opacity-30"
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
              className="rounded-lg p-1 text-zinc-300 hover:bg-white/[0.1] disabled:opacity-30"
            >
              <Redo2 className="h-3 w-3" />
            </button>
          )}
          <span className="h-3 w-px bg-white/[0.1]" />
          <select
            value={guideMode}
            onChange={(e) => setGuideMode(e.target.value as GuideMode)}
            title="1:1 cm Avatar Body Reference Silhouette"
            aria-label="2D Silhouette Guide Mode"
            className="rounded-lg bg-white/[0.07] px-1.5 py-0.5 text-[9.5px] font-semibold text-white outline-none"
          >
            <option value="both" className="bg-[#141417]">Guide: Top+Bot</option>
            <option value="top" className="bg-[#141417]">Guide: Top</option>
            <option value="bottom" className="bg-[#141417]">Guide: Bottom</option>
            <option value="footwear" className="bg-[#141417]">Guide: Shoes</option>
            <option value="headgear" className="bg-[#141417]">Guide: Hat</option>
            <option value="off" className="bg-[#141417]">Guide: Off</option>
          </select>
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            title="Toggle cm edge measurements"
            className={`rounded-lg px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
              showDimensions ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            cm
          </button>
          <span className="h-3 w-px bg-white/[0.1]" />
          <button type="button" onClick={() => zoom(1.2)} title="Zoom out" className="rounded-lg p-1 text-zinc-300 hover:bg-white/[0.1]">
            <ZoomOut className="h-3 w-3" />
          </button>
          <button type="button" onClick={fitView} title="Fit all panels" className="rounded-lg p-1 text-zinc-300 hover:bg-white/[0.1]">
            <Maximize2 className="h-3 w-3" />
          </button>
          <button type="button" onClick={() => zoom(0.83)} title="Zoom in" className="rounded-lg p-1 text-zinc-300 hover:bg-white/[0.1]">
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Collapsible Spacious Black & White Card Inspector Dock */}
      <div className="relative z-20 shrink-0 border-t border-white/[0.10] bg-[#111114]">
        {/* Segmented Control Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
          <div className="inline-flex rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[10.5px]">
            {(
              [
                ['panel', 'Panel & 3D'],
                ['seams', `Seams (${project.seams.length})`],
                ['texture', 'Texture / UV'],
                ['fabric', 'Fabric'],
                ['finishing', 'Elastic & Trim'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setInspectorTab(id);
                  setInspectorOpen(true);
                }}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  inspectorTab === id && inspectorOpen
                    ? 'bg-white text-black font-semibold shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSyncMove3D((v) => !v)}
              title="When ON, dragging a panel on the 2D board immediately moves it in the 3D viewport"
              className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                syncMove3D
                  ? 'border-white/50 bg-white text-black font-semibold'
                  : 'border-white/[0.12] bg-white/[0.04] text-zinc-400 hover:text-white'
              }`}
            >
              Sync 2D→3D {syncMove3D ? 'ON' : 'OFF'}
            </button>

            <div className="relative z-30">
              <button
                type="button"
                onClick={() => setAddMenuOpen((v) => !v)}
                className="flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-zinc-200 transition hover:bg-white/[0.12] hover:text-white"
              >
                <Plus className="h-3 w-3" /> Add Shape
              </button>
              {addMenuOpen && (
                <div className="absolute bottom-full right-0 z-40 mb-1.5 w-40 rounded-2xl border border-white/[0.14] bg-[#141417] p-1.5 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => addQuickPiece('rect')}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Square className="h-3 w-3 text-zinc-300" /> Rectangle
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuickPiece('sleeve')}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Scissors className="h-3 w-3 text-zinc-300" /> Sleeve Panel
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuickPiece('skirt')}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[10.5px] text-white hover:bg-white/[0.09]"
                  >
                    <Waves className="h-3 w-3 text-zinc-300" /> Skirt Panel
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              title={inspectorOpen ? 'Collapse inspector dock' : 'Expand inspector dock'}
              className="rounded-full border border-white/[0.1] bg-white/[0.05] p-1 text-zinc-300 hover:bg-white/[0.12] hover:text-white"
            >
              {inspectorOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Tab Card Bodies */}
        {inspectorOpen && (
          <div className="h-[232px] overflow-y-auto px-3.5 pb-3.5 pt-1 text-[10.5px]">
            {/* 1. PANEL, EXACT DIMENSIONS & 3D ROTATION/PLACEMENT */}
            {inspectorTab === 'panel' && (
              selectedPiece ? (() => {
                const xs = selectedPiece.points.map((v) => v.x);
                const ys = selectedPiece.points.map((v) => v.y);
                const curW = Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10;
                const curH = Math.round((Math.max(...ys) - Math.min(...ys)) * 10) / 10;
                const selEdgeIdxSafe =
                  selectedEdge && selectedEdge.pieceId === selectedPiece.id
                    ? selectedEdge.edgeIdx
                    : 0;
                const selEdgeLen = Math.round(measurePatternEdgeCm(selectedPiece.points, selEdgeIdxSafe) * 10) / 10;
                const selVertObj =
                  selectedVert && selectedVert.pieceId === selectedPiece.id
                    ? selectedPiece.points[selectedVert.vertIdx]
                    : null;

                return (
                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
                    {/* Card A: Identity & Body Zone */}
                    <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={selectedPiece.color}
                          onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, color: e.target.value }))}
                          className="h-6 w-7 shrink-0 cursor-pointer rounded-lg border border-white/[0.15] bg-transparent p-0"
                          title="Panel cloth color"
                        />
                        <input
                          type="text"
                          value={selectedPiece.name}
                          onChange={(e) => updatePiece(selectedPiece.id, (p) => ({ ...p, name: e.target.value }))}
                          className="min-w-0 flex-1 rounded-xl border border-white/[0.10] bg-[#09090b] px-2.5 py-1 text-[11px] font-semibold text-white outline-none focus:border-white/50"
                        />
                        <button
                          type="button"
                          onClick={handleCopyAsBackPanel}
                          className="shrink-0 rounded-xl bg-white px-2.5 py-1 text-[9.5px] font-semibold text-black hover:bg-zinc-200"
                        >
                          Copy Back
                        </button>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between gap-1">
                          <span className="text-[9.5px] font-medium text-zinc-400">3D Body Zone</span>
                          {onTogglePickBodyZone3D && (
                            <button
                              type="button"
                              onClick={onTogglePickBodyZone3D}
                              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-semibold transition ${
                                pickBodyZone3D
                                  ? 'bg-white text-black'
                                  : 'border border-white/[0.14] bg-white/[0.06] text-zinc-200 hover:bg-white/[0.15]'
                              }`}
                            >
                              <Crosshair className="h-2.5 w-2.5" />
                              {pickBodyZone3D ? 'Click 3D Avatar…' : 'Pick on 3D Body'}
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {QUICK_ZONES.slice(0, 10).map((z) => (
                            <button
                              key={z.value}
                              type="button"
                              onClick={() => updatePiece(selectedPiece.id, (p) => ({ ...p, arrangement: z.value }))}
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${
                                selectedPiece.arrangement === z.value
                                  ? 'bg-white text-black font-semibold'
                                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white'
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
                        className="w-full rounded-xl border border-white/[0.10] bg-[#09090b] px-2 py-1 text-[10px] text-zinc-200 outline-none"
                      >
                        {ARRANGEMENT_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            Zone: {o.label}
                          </option>
                        ))}
                      </select>

                      <SliderRow
                        label="Cloth Thickness"
                        value={selectedPiece.thicknessMm ?? 2.2}
                        min={0.5}
                        max={6.0}
                        step={0.1}
                        unit="mm"
                        onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, thicknessMm: v }))}
                      />
                    </div>

                    {/* Card B: Exact Numeric Dimensions (Width, Height, Edge Length, Vertex XY) */}
                    <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                          Exact Dimensions (cm)
                        </span>
                        <span className="text-[9px] text-zinc-500">Type exact cm</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-[9.5px] text-zinc-400">Panel Width</span>
                          <div className="flex items-center rounded-xl border border-white/[0.10] bg-[#09090b] px-2 py-1">
                            <input
                              key={`w_${selectedPiece.id}_${curW}`}
                              type="number"
                              step={0.5}
                              min={2}
                              max={200}
                              defaultValue={curW}
                              aria-label="Panel Width cm"
                              onBlur={(e) => handleResizePieceDimension(selectedPiece.id, 'w', Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleResizePieceDimension(selectedPiece.id, 'w', Number((e.target as HTMLInputElement).value));
                              }}
                              className="w-full bg-transparent font-mono text-[11px] text-white outline-none"
                            />
                            <span className="text-[9px] text-zinc-500">cm</span>
                          </div>
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[9.5px] text-zinc-400">Panel Height</span>
                          <div className="flex items-center rounded-xl border border-white/[0.10] bg-[#09090b] px-2 py-1">
                            <input
                              key={`h_${selectedPiece.id}_${curH}`}
                              type="number"
                              step={0.5}
                              min={2}
                              max={200}
                              defaultValue={curH}
                              aria-label="Panel Height cm"
                              onBlur={(e) => handleResizePieceDimension(selectedPiece.id, 'h', Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleResizePieceDimension(selectedPiece.id, 'h', Number((e.target as HTMLInputElement).value));
                              }}
                              className="w-full bg-transparent font-mono text-[11px] text-white outline-none"
                            />
                            <span className="text-[9px] text-zinc-500">cm</span>
                          </div>
                        </label>
                      </div>

                      {/* Exact Side / Edge Length Typing */}
                      <div className="space-y-1 rounded-xl border border-white/[0.08] bg-[#0c0c0f] p-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[9.5px] font-medium text-zinc-300">Side Length</span>
                          <select
                            value={selEdgeIdxSafe}
                            onChange={(e) =>
                              setSelectedEdge({ pieceId: selectedPiece.id, edgeIdx: Number(e.target.value) })
                            }
                            aria-label="Select edge side"
                            className="rounded-lg border border-white/[0.10] bg-[#16161a] px-1.5 py-0.5 text-[9.5px] text-white outline-none"
                          >
                            {selectedPiece.points.map((_, idx) => (
                              <option key={idx} value={idx}>
                                Edge E{idx} ({measurePatternEdgeCm(selectedPiece.points, idx).toFixed(1)} cm)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            key={`elen_${selectedPiece.id}_${selEdgeIdxSafe}_${selEdgeLen}`}
                            type="number"
                            step={0.5}
                            min={1}
                            max={200}
                            defaultValue={selEdgeLen}
                            aria-label="Selected Edge Length cm"
                            onBlur={(e) =>
                              handleSetEdgeLengthCm(selectedPiece.id, selEdgeIdxSafe, Number(e.target.value))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleSetEdgeLengthCm(
                                  selectedPiece.id,
                                  selEdgeIdxSafe,
                                  Number((e.target as HTMLInputElement).value)
                                );
                              }
                            }}
                            className="min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-[#16161a] px-2 py-1 font-mono text-[11px] text-white outline-none focus:border-white/50"
                          />
                          <span className="text-[9.5px] text-zinc-400">cm (Enter)</span>
                        </div>
                      </div>

                      {selVertObj && selectedVert && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1">
                            <span className="text-[9px] text-zinc-400">V{selectedVert.vertIdx} X</span>
                            <input
                              key={`vx_${selectedPiece.id}_${selectedVert.vertIdx}_${selVertObj.x}`}
                              type="number"
                              step={0.5}
                              defaultValue={selVertObj.x}
                              onBlur={(e) =>
                                handleSetVertexCoord(selectedPiece.id, selectedVert.vertIdx, 'x', Number(e.target.value))
                              }
                              className="w-full bg-transparent text-right font-mono text-[10px] text-white outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1">
                            <span className="text-[9px] text-zinc-400">V{selectedVert.vertIdx} Y</span>
                            <input
                              key={`vy_${selectedPiece.id}_${selectedVert.vertIdx}_${selVertObj.y}`}
                              type="number"
                              step={0.5}
                              defaultValue={selVertObj.y}
                              onBlur={(e) =>
                                handleSetVertexCoord(selectedPiece.id, selectedVert.vertIdx, 'y', Number(e.target.value))
                              }
                              className="w-full bg-transparent text-right font-mono text-[10px] text-white outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Card C: 3D Placement & Full X/Y/Z Rotation */}
                    <div className="space-y-1.5 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                          <RotateCw className="h-3 w-3" /> 3D Position &amp; Rotation
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updatePiece(selectedPiece.id, (p) => ({
                              ...p,
                              offsetX: 0,
                              offsetY: 0,
                              offsetZ: 2.2,
                              rotateX: 0,
                              rotateY: 0,
                              rotateZ: 0,
                            }))
                          }
                          className="rounded-lg border border-white/[0.10] bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-zinc-300 hover:bg-white/[0.12] hover:text-white"
                        >
                          Reset 3D
                        </button>
                      </div>

                      {/* Quick 3D Rotation Buttons */}
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updatePiece(selectedPiece.id, (p) => ({
                              ...p,
                              rotateY: (((p.rotateY ?? 0) + 90 + 180) % 360) - 180,
                            }))
                          }
                          className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-0.5 text-[9px] font-medium text-zinc-200 hover:bg-white hover:text-black"
                        >
                          Yaw +90°
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updatePiece(selectedPiece.id, (p) => ({
                              ...p,
                              rotateX: (((p.rotateX ?? 0) + 45 + 180) % 360) - 180,
                            }))
                          }
                          className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-0.5 text-[9px] font-medium text-zinc-200 hover:bg-white hover:text-black"
                        >
                          Tilt X +45°
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updatePiece(selectedPiece.id, (p) => ({
                              ...p,
                              rotateZ: (((p.rotateZ ?? 0) + 90 + 180) % 360) - 180,
                            }))
                          }
                          className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-0.5 text-[9px] font-medium text-zinc-200 hover:bg-white hover:text-black"
                        >
                          Roll Z +90°
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updatePiece(selectedPiece.id, (p) => ({ ...p, flipNormal: !p.flipNormal }))
                          }
                          className="rounded-lg border border-white/[0.10] bg-white/[0.05] px-2 py-0.5 text-[9px] font-medium text-zinc-200 hover:bg-white hover:text-black"
                        >
                          Flip Face
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['Rot X', 'rotateX', selectedPiece.rotateX ?? 0],
                            ['Rot Y', 'rotateY', selectedPiece.rotateY ?? 0],
                            ['Rot Z', 'rotateZ', selectedPiece.rotateZ ?? 0],
                          ] as const
                        ).map(([lbl, key, val]) => (
                          <div key={key} className="space-y-0.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-1.5">
                            <div className="flex items-center justify-between gap-1 text-[9px] text-zinc-400">
                              <span className="shrink-0">{lbl}</span>
                              <input
                                type="number"
                                min={-180}
                                max={180}
                                step={5}
                                value={Math.round(val)}
                                aria-label={`${lbl} degrees`}
                                onChange={(e) =>
                                  updatePiece(selectedPiece.id, (p) => ({
                                    ...p,
                                    [key]: Math.max(-180, Math.min(180, Number(e.target.value) || 0)),
                                  }))
                                }
                                className="w-11 shrink-0 bg-transparent text-right font-mono text-[10px] text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                            </div>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={5}
                              value={val}
                              onChange={(e) =>
                                updatePiece(selectedPiece.id, (p) => ({ ...p, [key]: Number(e.target.value) }))
                              }
                              className="w-full"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                        <SliderRow
                          label="Offset X"
                          value={selectedPiece.offsetX}
                          min={-40}
                          max={40}
                          step={0.5}
                          unit="cm"
                          onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetX: v }))}
                        />
                        <SliderRow
                          label="Offset Y"
                          value={selectedPiece.offsetY}
                          min={-40}
                          max={40}
                          step={0.5}
                          unit="cm"
                          onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetY: v }))}
                        />
                        <SliderRow
                          label="Depth Z"
                          value={selectedPiece.offsetZ}
                          min={0.5}
                          max={16}
                          step={0.25}
                          unit="cm"
                          onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, offsetZ: v }))}
                        />
                        <SliderRow
                          label="Wrap Curve"
                          value={selectedPiece.wrapCurvature}
                          min={0}
                          max={1}
                          step={0.02}
                          onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, wrapCurvature: v }))}
                        />
                        <div className="col-span-2">
                          <SliderRow
                            label="3D Scale"
                            value={selectedPiece.scale ?? 1.0}
                            min={0.3}
                            max={2.2}
                            step={0.02}
                            unit="x"
                            onChange={(v) => updatePiece(selectedPiece.id, (p) => ({ ...p, scale: v }))}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })() : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] text-[11px] text-zinc-400">
                  Plot your first panel on the grid above (or pick a Template) to inspect exact dimensions &amp; 3D placement.
                </div>
              )
            )}

            {/* 2. SEAMS CARD (Thin Tailored Seam Finish: Inside vs Outside + Seam Links) */}
            {inspectorTab === 'seams' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.09] bg-[#16161a] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold text-white">Seam Finish</span>
                    <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#09090b] p-0.5 text-[9.5px]">
                      {(
                        [
                          ['inside', 'Inside (Flat)'],
                          ['outside', 'Outside (Topstitch)'],
                        ] as const
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onChange({ ...project, seamFinish: mode })}
                          className={`rounded-md px-2 py-0.5 font-medium transition ${
                            (project.seamFinish ?? 'inside') === mode
                              ? 'bg-white text-black font-semibold'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="w-44">
                    <SliderRow
                      label="Seam Detail"
                      value={project.seamStrength ?? 0.30}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      onChange={(v) => onChange({ ...project, seamStrength: v })}
                    />
                  </div>
                </div>

                {project.seams.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] py-6 text-[11px] text-zinc-400">
                  <span>No seams yet.</span>
                  <button
                    type="button"
                    onClick={() => selectTool('sew')}
                    className="rounded-full bg-white px-3.5 py-1 text-[10.5px] font-semibold text-black hover:bg-zinc-200"
                  >
                    Switch to Sew Tool
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.09] bg-[#16161a] px-3 py-2 transition hover:border-white/30"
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
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-[#09090b]"
                            style={{ backgroundColor: s.color }}
                          >
                            {idx + 1}
                          </button>
                          <div className="min-w-0">
                            <div className="truncate text-[10.5px] font-semibold text-white">
                              {shortLabel(pA?.name)} E{s.edgeA} ↔ {shortLabel(pB?.name)}{' '}
                              {s.internalLineB ? `IL${s.edgeB}` : `E${s.edgeB}`}
                            </div>
                            <div className="flex items-center gap-1.5 text-[9.5px] text-zinc-400">
                              <span>
                                {lenA.toFixed(0)}cm ↔ {lenB.toFixed(0)}cm
                              </span>
                              <span
                                className={`rounded-full px-1.5 py-0.2 text-[8.5px] font-semibold ${
                                  matched
                                    ? 'bg-white/15 text-white'
                                    : 'bg-zinc-800 text-zinc-300'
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
                            className="rounded-lg border border-white/[0.08] bg-white/[0.05] p-1 text-zinc-300 hover:bg-white hover:text-black"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Remove seam"
                            onClick={() =>
                              onChange({ ...project, seams: project.seams.filter((x) => x.id !== s.id) })
                            }
                            className="rounded-lg border border-white/[0.08] bg-white/[0.05] p-1 text-zinc-400 hover:bg-white hover:text-black"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            )}

            {/* 3. PRE-BAKE UV-UNWRAPPED CLOTH TEXTURE TAB */}
            {inspectorTab === 'texture' && (
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
                {/* Upload Image + UV Template Export */}
                <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[10.5px] font-semibold text-white">
                      <ImageIcon className="h-3.5 w-3.5" /> Pre-Bake UV Texture
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowUvTexture2D((v) => !v)}
                      className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                        showUvTexture2D ? 'bg-white text-black' : 'bg-white/[0.08] text-zinc-400'
                      }`}
                    >
                      2D Preview {showUvTexture2D ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <p className="text-[9.5px] leading-relaxed text-zinc-400">
                    Your 2D panels are automatically UV-unwrapped before baking. Upload any fabric print or paint on the UV template—it updates live in 3D and bakes directly into the `.glb`.
                  </p>
                  <div className="flex gap-1.5">
                    <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-black transition hover:bg-zinc-200">
                      <Upload className="h-3.5 w-3.5" />
                      {project.customTextureB64 ? 'Replace Texture' : 'Apply Image Texture'}
                      <input type="file" accept="image/*" onChange={handleUploadPreBakeTexture} className="hidden" />
                    </label>
                    {project.customTextureB64 && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...project, customTextureB64: null })}
                        title="Clear uploaded texture"
                        className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 text-zinc-300 hover:bg-white hover:text-black"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={project.pieces.length === 0}
                    onClick={handleDownloadUvTemplate}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-[#09090b] py-1.5 text-[10px] font-medium text-zinc-200 transition hover:border-white/40 hover:text-white disabled:opacity-40"
                  >
                    <Download className="h-3 w-3" /> Download UV Template (.PNG)
                  </button>
                </div>

                {/* Procedural Textile Pattern Overlay */}
                <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-white">Procedural Print</span>
                    <input
                      type="color"
                      value={project.textileAccentColor || '#f2c94c'}
                      onChange={(e) => onChange({ ...project, textileAccentColor: e.target.value })}
                      title="Pattern accent color"
                      className="h-5 w-6 cursor-pointer rounded border border-white/[0.15] bg-transparent p-0"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['none', 'Solid'],
                        ['stripes', 'Stripes'],
                        ['checks', 'Checks'],
                        ['dots', 'Bandhani'],
                        ['block_print', 'Block Print'],
                        ['zari_border', 'Zari Hem'],
                      ] as [PatternTextileMode, string][]
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChange({ ...project, textilePattern: mode })}
                        className={`rounded-xl py-1.5 text-[9.5px] font-medium transition ${
                          (project.textilePattern || 'none') === mode
                            ? 'bg-white text-black font-semibold'
                            : 'border border-white/[0.08] bg-[#09090b] text-zinc-300 hover:border-white/30'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* UV Mapping Controls */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="text-[10.5px] font-semibold text-white">UV Transform</div>
                  <SliderRow
                    label="Tile Scale"
                    value={project.textureScale ?? 1.0}
                    min={0.25}
                    max={4.0}
                    step={0.05}
                    onChange={(v) => onChange({ ...project, textureScale: v })}
                  />
                  <SliderRow
                    label="Rotation"
                    value={project.textureRotation ?? 0}
                    min={-180}
                    max={180}
                    step={5}
                    unit="°"
                    onChange={(v) => onChange({ ...project, textureRotation: v })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <SliderRow
                      label="Offset U"
                      value={project.textureOffsetX ?? 0}
                      min={-0.5}
                      max={0.5}
                      step={0.02}
                      onChange={(v) => onChange({ ...project, textureOffsetX: v })}
                    />
                    <SliderRow
                      label="Offset V"
                      value={project.textureOffsetY ?? 0}
                      min={-0.5}
                      max={0.5}
                      step={0.02}
                      onChange={(v) => onChange({ ...project, textureOffsetY: v })}
                    />
                  </div>
                  <SliderRow
                    label="Opacity"
                    value={project.textureOpacity ?? 0.95}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => onChange({ ...project, textureOpacity: v })}
                  />
                </div>
              </div>
            )}

            {/* 4. FABRIC & FIT CARD */}
            {inspectorTab === 'fabric' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.values(FABRIC_SIM_PRESETS) as (typeof FABRIC_SIM_PRESETS)[ClothFabricId][]).map((fab) => {
                    const active = project.fabric === fab.id;
                    const maxPct = ((fab.maxStretch - 1) * 100).toFixed(1).replace(/\.0$/, '');
                    return (
                      <button
                        key={fab.id}
                        type="button"
                        onClick={() => onChange({ ...project, fabric: fab.id })}
                        className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition ${
                          active
                            ? 'border-white bg-white text-black shadow-sm'
                            : 'border-white/[0.09] bg-[#16161a] text-white hover:border-white/30'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-[10.5px] font-semibold">{fab.label}</span>
                          <span
                            className={`rounded px-1 text-[8.5px] font-semibold ${
                              active ? 'bg-black/10 text-black' : 'bg-white/[0.08] text-zinc-300'
                            }`}
                          >
                            {maxPct}%
                          </span>
                        </div>
                        <span className={`truncate text-[8.5px] ${active ? 'text-zinc-700' : 'text-zinc-400'}`}>
                          {fab.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3 sm:grid-cols-3">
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

            {/* 5. FINISHING CARD (Crystal-Clear Elastic + Binding/Topstitch + 3D Buttons + Internal Lines) */}
            {inspectorTab === 'finishing' && (
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
                {/* Crystal-Clear Elastic Gathering Card */}
                <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold text-white">
                    <span>
                      Elastic · {activeEdgePiece ? `${activeEdgePiece.name.slice(0, 10)} E${activeEdgeIdx}` : 'Pick Edge'}
                    </span>
                    {activeEdgePiece && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePiece(activeEdgePiece.id, (p) => {
                            const nextEl = { ...(p.elasticEdges || {}) };
                            if (nextEl[activeEdgeIdx]) delete nextEl[activeEdgeIdx];
                            else nextEl[activeEdgeIdx] = { ratio: 0.70, strength: 0.85 };
                            return { ...p, elasticEdges: nextEl };
                          })
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-semibold transition ${
                          activeEdgeElastic ? 'bg-white text-black' : 'border border-white/[0.14] bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]'
                        }`}
                      >
                        {activeEdgeElastic ? 'Elastic ON' : 'Enable Elastic'}
                      </button>
                    )}
                  </div>

                  <p className="text-[9.5px] leading-snug text-zinc-400">
                    Elastic shrinks this edge during simulation to create gathered waistbands, sleeve cuffs, or cinched necklines.
                  </p>

                  {activeEdgePiece && activeEdgeElastic ? (() => {
                    const draftedCm = measurePatternEdgeCm(activeEdgePiece.points, activeEdgeIdx);
                    const cinchedCm = draftedCm * activeEdgeElastic.ratio;
                    const isPinned = activeEdgePiece.pinnedEdges.includes(activeEdgeIdx);
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between rounded-xl border border-white/[0.10] bg-[#09090b] px-2.5 py-1.5 font-mono text-[10px] text-white">
                          <span>{draftedCm.toFixed(1)} cm</span>
                          <span className="text-zinc-500">→</span>
                          <span className="font-semibold">
                            {cinchedCm.toFixed(1)} cm ({Math.round(activeEdgeElastic.ratio * 100)}%)
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              ['Soft', 0.85],
                              ['Waist', 0.70],
                              ['Cuff', 0.55],
                              ['Ruffle', 1.15],
                            ] as const
                          ).map(([lbl, r]) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() =>
                                updatePiece(activeEdgePiece.id, (p) => ({
                                  ...p,
                                  elasticEdges: { ...(p.elasticEdges || {}), [activeEdgeIdx]: { ratio: r, strength: 0.88 } },
                                }))
                              }
                              className={`rounded-lg py-1 text-[9px] font-medium transition ${
                                Math.abs(activeEdgeElastic.ratio - r) < 0.03
                                  ? 'bg-white text-black font-semibold'
                                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <SliderRow
                          label="Gather Ratio"
                          value={activeEdgeElastic.ratio}
                          min={0.40}
                          max={1.25}
                          step={0.02}
                          onChange={(v) =>
                            updatePiece(activeEdgePiece.id, (p) => ({
                              ...p,
                              elasticEdges: { ...(p.elasticEdges || {}), [activeEdgeIdx]: { ratio: v, strength: 0.88 } },
                            }))
                          }
                        />
                        <label className="flex cursor-pointer items-center gap-1.5 text-[9.5px] text-zinc-300">
                          <input
                            type="checkbox"
                            checked={isPinned}
                            onChange={(e) =>
                              updatePiece(activeEdgePiece.id, (p) => ({
                                ...p,
                                pinnedEdges: e.target.checked
                                  ? Array.from(new Set([...p.pinnedEdges, activeEdgeIdx]))
                                  : p.pinnedEdges.filter((x) => x !== activeEdgeIdx),
                              }))
                            }
                          />
                          Auto-Pin Height (keeps waistband from sliding down)
                        </label>
                      </div>
                    );
                  })() : (
                    <div className="rounded-xl border border-dashed border-white/[0.10] bg-[#09090b] p-2 text-[9.5px] text-zinc-400">
                      Click any edge on the 2D pattern (like a skirt waist or sleeve cuff), then click <strong className="text-white">Enable Elastic</strong>.
                    </div>
                  )}
                </div>

                {/* Binding Border, Topstitching & 3D Buttons */}
                <div className="space-y-2 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="text-[10.5px] font-semibold text-white">Borders, Stitch &amp; 3D Buttons</div>
                  {activeEdgePiece && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] text-zinc-400">Edge Binding Border</span>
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
                            activeEdgeTrim?.binding ? 'bg-white text-black' : 'bg-white/[0.08] text-zinc-300'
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
                            className="h-5 w-6 cursor-pointer rounded border border-white/[0.15] bg-transparent p-0"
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
                            className="flex-1"
                          />
                          <label className="flex items-center gap-0.5 text-[9px] text-zinc-300">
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

                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] text-zinc-400">Topstitching</span>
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
                            activeEdgeTrim?.topstitch ? 'bg-white text-black' : 'bg-white/[0.08] text-zinc-300'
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
                            className="flex-1 rounded-lg bg-[#09090b] px-1.5 py-0.5 text-[9.5px] text-white"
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
                            className="h-5 w-6 rounded border border-white/[0.15] bg-transparent p-0"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5 border-t border-white/[0.08] pt-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-white">
                      <span>3D Buttons ({(project.buttons || []).length})</span>
                      <button
                        type="button"
                        onClick={() => selectTool('button')}
                        className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
                          tool === 'button' ? 'bg-white text-black' : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        Place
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
                          className={`rounded-full px-2 py-0.5 text-[9px] ${
                            buttonStyle === st.id ? 'bg-white font-semibold text-black' : 'bg-white/[0.06] text-zinc-300'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setButtonMode(buttonMode === 'single' ? 'row' : 'single')}
                        className="rounded-lg bg-white/[0.08] px-2 py-0.5 text-[9px] text-white"
                      >
                        {buttonMode === 'single' ? 'Single' : `Row (${buttonRowCount})`}
                      </button>
                      <input
                        type="color"
                        value={buttonColor}
                        onChange={(e) => setButtonColor(e.target.value)}
                        className="h-5 w-6 rounded border border-white/[0.15] bg-transparent p-0"
                      />
                      <input
                        type="range"
                        min={4}
                        max={16}
                        step={0.5}
                        value={buttonRadiusMm}
                        onChange={(e) => setButtonRadiusMm(Number(e.target.value))}
                        className="flex-1"
                      />
                      <span className="text-[9px] text-zinc-400">{buttonRadiusMm}mm</span>
                    </div>
                  </div>
                </div>

                {/* Configurable Pocket Builder & Internal Lines Card */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.09] bg-[#16161a] p-3">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold text-white">
                    <span>Pocket Builder &amp; Lines</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => selectTool('pocket')}
                        className={`rounded-full px-2 py-0.5 text-[9px] font-semibold transition ${
                          tool === 'pocket' ? 'bg-white text-black' : 'bg-white/[0.08] text-white hover:bg-white hover:text-black'
                        }`}
                      >
                        Click Place
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTool('internal')}
                        className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[9px] font-semibold text-white hover:bg-white hover:text-black"
                      >
                        + Line
                      </button>
                    </div>
                  </div>

                  {/* Target Host Panel Selector */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={
                        pocketHostId && project.pieces.some((p) => p.id === pocketHostId)
                          ? pocketHostId
                          : selectedPiece && !selectedPiece.hostPieceId
                            ? selectedPiece.id
                            : project.pieces.find((p) => !p.hostPieceId)?.id || ''
                      }
                      onChange={(e) => setPocketHostId(e.target.value)}
                      aria-label="Target panel for pocket"
                      className="rounded-lg border border-white/[0.1] bg-[#09090b] px-1.5 py-1 text-[9.5px] text-white outline-none"
                    >
                      {project.pieces
                        .filter((p) => !p.hostPieceId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            On: {p.name}
                          </option>
                        ))}
                    </select>
                    <select
                      value={pocketShape}
                      onChange={(e) => setPocketShape(e.target.value as PocketShape)}
                      aria-label="Pocket shape"
                      className="rounded-lg border border-white/[0.1] bg-[#09090b] px-1.5 py-1 text-[9.5px] text-white outline-none"
                    >
                      <option value="square">Shape: Square</option>
                      <option value="rounded">Shape: Rounded</option>
                      <option value="pointed">Shape: Pointed</option>
                    </select>
                  </div>

                  {/* Side Selection: Left / Right / Center / Both */}
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['left', 'Left'],
                        ['right', 'Right'],
                        ['center', 'Center'],
                        ['both', 'Both'],
                      ] as const
                    ).map(([s, lbl]) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPocketSide(s)}
                        className={`rounded-lg py-0.5 text-[9px] font-medium transition ${
                          pocketSide === s
                            ? 'bg-white font-semibold text-black'
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {/* Width, Height & Vertical Placement */}
                  <div className="grid grid-cols-3 gap-1 text-[9px]">
                    <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#09090b] px-1.5 py-0.5 text-zinc-400">
                      <span>W</span>
                      <input
                        type="number"
                        min={5}
                        max={26}
                        value={pocketWidthCm}
                        onChange={(e) => setPocketWidthCm(Number(e.target.value) || 12)}
                        className="w-8 bg-transparent text-right font-mono text-white outline-none"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#09090b] px-1.5 py-0.5 text-zinc-400">
                      <span>H</span>
                      <input
                        type="number"
                        min={5}
                        max={26}
                        value={pocketHeightCm}
                        onChange={(e) => setPocketHeightCm(Number(e.target.value) || 13)}
                        className="w-8 bg-transparent text-right font-mono text-white outline-none"
                      />
                    </label>
                    <select
                      value={pocketYRatio}
                      onChange={(e) => setPocketYRatio(Number(e.target.value))}
                      aria-label="Pocket vertical height"
                      className="rounded-lg border border-white/[0.08] bg-[#09090b] px-1 py-0.5 text-[9px] text-white outline-none"
                    >
                      <option value={0.28}>Chest</option>
                      <option value={0.48}>Mid</option>
                      <option value={0.72}>Hip/Low</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={project.pieces.filter((p) => !p.hostPieceId).length === 0}
                    onClick={handleAddConfiguredPocket}
                    className="w-full rounded-xl bg-white py-1 text-[10px] font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-40"
                  >
                    + Add {pocketSide === 'both' ? 'Left & Right Pockets' : `${pocketSide[0].toUpperCase() + pocketSide.slice(1)} Pocket`}
                  </button>

                  {(selectedPiece?.internalLines || []).length > 0 && (
                    <div className="max-h-14 space-y-1 overflow-y-auto pt-0.5">
                      {(selectedPiece?.internalLines || []).map((ln) => (
                        <div
                          key={ln.id}
                          className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#09090b] px-2 py-1 text-[9px]"
                        >
                          <span className="truncate text-zinc-200">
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
                            className="text-zinc-400 hover:text-white"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
