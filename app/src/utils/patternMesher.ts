/**
 * Marvelous Designer–style 2D Cloth Pattern Data Model, Polygon Triangulator,
 * Edge Curve Sampler, and 3D Avatar Arrangement Projector.
 *
 * Units:
 * - 2D Pattern Board coordinates are in CENTIMETERS (cm), Y-down (like CAD/SVG).
 * - 3D Avatar coordinates are in METERS (m), Y-up (Manas / Godot / Three.js standard).
 */

export type ArrangementZone =
  | 'front_torso'
  | 'back_torso'
  | 'left_sleeve_front'
  | 'left_sleeve_back'
  | 'right_sleeve_front'
  | 'right_sleeve_back'
  | 'left_wrist'
  | 'right_wrist'
  | 'front_skirt'
  | 'back_skirt'
  | 'left_leg_front'
  | 'left_leg_back'
  | 'right_leg_front'
  | 'right_leg_back'
  | 'left_shoulder'
  | 'right_shoulder'
  | 'head_crown'
  | 'head_band'
  | 'left_foot'
  | 'right_foot'
  | 'custom';

export interface PatternPoint2D {
  id: string;
  x: number; // cm on 2D drafting board
  y: number; // cm on 2D drafting board (Y down)
  /** Optional quadratic Bezier control-point offset for the edge leaving this vertex (to next vertex). */
  cx?: number; // cm offset perpendicular/free relative to edge midpoint (absolute board X)
  cy?: number; // cm absolute board Y
}

export interface EdgeElasticSpec {
  ratio: number; // 0.40..1.25 (e.g. 0.72 = 72% length elastic gather)
  strength: number; // 0.2..1.0
}

export interface TopstitchSpec {
  style: 'single' | 'double' | 'zigzag';
  color: string;
  offsetMm: number; // inset distance from edge in mm
  spi: number; // stitches per inch (4..18)
}

export interface EdgeBindingSpec {
  color: string;
  widthMm: number; // band width in mm (4..36)
  accentStripe?: boolean; // subtle contrasting inner zari/trim hairline
}

export interface EdgeTrimSpec {
  topstitch?: TopstitchSpec;
  binding?: EdgeBindingSpec;
}

export interface InternalLine2D {
  id: string;
  name: string;
  kind: 'stitch' | 'fold';
  points: { x: number; y: number }[];
  topstitch?: TopstitchSpec;
}

export type ButtonStyleId = 'wood' | 'brass' | 'pearl' | 'matte' | 'stud';

export interface PatternButton2D {
  id: string;
  pieceId: string;
  x: number; // cm on 2D drafting board
  y: number; // cm on 2D drafting board
  radiusMm: number; // 4..20 mm
  style: ButtonStyleId;
  color: string;
}

export interface PatternPiece2D {
  id: string;
  name: string;
  color: string;
  points: PatternPoint2D[]; // closed clockwise/CCW polygon in cm
  /** Which edges (by starting vertex index) are pinned/tacked in 3D */
  pinnedEdges: number[];
  /** 3D placement zone around avatar before sewing */
  arrangement: ArrangementZone;
  /** Fine 3D arrangement adjustments (cm) */
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  /** Uniform 3D scale multiplier (0.25..3.0, default 1.0) */
  scale?: number;
  /** 0 = flat plane, 0.5..1.0 = curved around torso/limb for clean sewing */
  wrapCurvature: number;
  /** Extra rotation around X, Y, Z in degrees around piece 3D centroid */
  rotateX?: number;
  rotateY: number;
  rotateZ?: number;
  /** Flip facing normal if needed */
  flipNormal?: boolean;
  /** Per-piece garment edge thickness in mm (0.5..6.0, default 2.5) */
  thicknessMm?: number;
  /** Per-edge elastic gathering specs (keyed by edge index) */
  elasticEdges?: Record<number, EdgeElasticSpec>;
  /** Per-edge texture-baked topstitching & border/binding trim specs */
  edgeTrims?: Record<number, EdgeTrimSpec>;
  /** Internal stitch lines (for patch pockets) and fold crease lines */
  internalLines?: InternalLine2D[];
  /** Optional host piece ID so patch pockets project cleanly in front of their target internal line */
  hostPieceId?: string;
  /** Optional host internal line ID aligned with this patch pocket */
  hostInternalLineId?: string;
}

export interface SeamLink {
  id: string;
  pieceA: string;
  edgeA: number; // index of starting vertex in pieceA.points (or segment idx in internalLineA)
  pieceB: string;
  edgeB: number; // index of starting vertex in pieceB.points (or segment idx in internalLineB)
  reversed: boolean; // flip stitch direction if edges run opposite
  color: string;
  internalLineA?: string;
  internalLineB?: string;
}

export type ClothFabricId = 'cotton' | 'silk' | 'chiffon' | 'khadi' | 'linen' | 'denim' | 'wool' | 'leather';

export interface FabricSimPreset {
  id: ClothFabricId;
  label: string;
  desc: string;
  stretchStiffness: number; // 0.7..0.99
  bendStiffness: number; // 0.02..0.85
  gravityScale: number; // 0.5..1.6
  damping: number; // 0.88..0.97
  shrinkage: number; // 0.92..1.08
  roughness: number;
  maxStretch: number; // Hard physical strain-limit multiplier (e.g. 1.035 = max +3.5%)
  surfaceGrip: number; // Coulomb static friction multiplier against skin/underlayers
}

export const FABRIC_SIM_PRESETS: Record<ClothFabricId, FabricSimPreset> = {
  cotton: {
    id: 'cotton',
    label: 'Cotton',
    desc: 'Balanced natural drape',
    stretchStiffness: 0.94,
    bendStiffness: 0.32,
    gravityScale: 1.0,
    damping: 0.92,
    shrinkage: 1.0,
    roughness: 0.82,
    maxStretch: 1.035,
    surfaceGrip: 1.15,
  },
  silk: {
    id: 'silk',
    label: 'Silk',
    desc: 'Fluid glossy folds',
    stretchStiffness: 0.92,
    bendStiffness: 0.08,
    gravityScale: 1.12,
    damping: 0.93,
    shrinkage: 1.0,
    roughness: 0.34,
    maxStretch: 1.040,
    surfaceGrip: 0.85,
  },
  chiffon: {
    id: 'chiffon',
    label: 'Chiffon',
    desc: 'Airy ultra-soft drape',
    stretchStiffness: 0.90,
    bendStiffness: 0.04,
    gravityScale: 0.72,
    damping: 0.90,
    shrinkage: 1.0,
    roughness: 0.55,
    maxStretch: 1.060,
    surfaceGrip: 0.82,
  },
  khadi: {
    id: 'khadi',
    label: 'Khadi',
    desc: 'Crisp handloom weave',
    stretchStiffness: 0.96,
    bendStiffness: 0.48,
    gravityScale: 1.05,
    damping: 0.91,
    shrinkage: 1.0,
    roughness: 0.90,
    maxStretch: 1.025,
    surfaceGrip: 1.25,
  },
  linen: {
    id: 'linen',
    label: 'Linen',
    desc: 'Breezy soft creases',
    stretchStiffness: 0.95,
    bendStiffness: 0.28,
    gravityScale: 0.98,
    damping: 0.92,
    shrinkage: 1.0,
    roughness: 0.84,
    maxStretch: 1.025,
    surfaceGrip: 1.15,
  },
  denim: {
    id: 'denim',
    label: 'Denim',
    desc: 'Heavy structured twill',
    stretchStiffness: 0.98,
    bendStiffness: 0.76,
    gravityScale: 1.28,
    damping: 0.89,
    shrinkage: 1.0,
    roughness: 0.88,
    maxStretch: 1.020,
    surfaceGrip: 1.25,
  },
  wool: {
    id: 'wool',
    label: 'Wool',
    desc: 'Thick warm drape',
    stretchStiffness: 0.91,
    bendStiffness: 0.62,
    gravityScale: 1.22,
    damping: 0.90,
    shrinkage: 1.0,
    roughness: 0.92,
    maxStretch: 1.080,
    surfaceGrip: 1.30,
  },
  leather: {
    id: 'leather',
    label: 'Leather',
    desc: 'Stiff tailored shell',
    stretchStiffness: 0.99,
    bendStiffness: 0.88,
    gravityScale: 1.35,
    damping: 0.88,
    shrinkage: 1.0,
    roughness: 0.42,
    maxStretch: 1.015,
    surfaceGrip: 1.35,
  },
};

export type PatternTextileMode = 'none' | 'stripes' | 'checks' | 'dots' | 'block_print' | 'zari_border';

export type ClothStampMotifId = 'lotus' | 'mandala' | 'om' | 'star' | 'bolt' | 'paisley' | 'badge';

export interface ClothStamp2D {
  id: string;
  pieceId: string;
  kind: 'text' | 'image' | 'motif';
  /** Center in 2D pattern canvas coordinates (cm) — renders on 2D panel & bakes 1:1 to UV! */
  x: number;
  y: number;
  sizeCm: number;
  rotationDeg: number;
  opacity: number;
  color: string;
  text?: string;
  fontStyle?: 'bold' | 'serif' | 'mono' | 'script';
  motifId?: ClothStampMotifId;
  imageB64?: string;
}

export interface ClothPatternProject {
  id: string;
  name: string;
  slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear';
  fabric: ClothFabricId;
  particleDistanceMm: number; // 16..34 mm (lower = finer folds)
  gravity: number; // 0.2..2.0
  pressure: number; // -0.5..1.5 (puffiness / inflation!)
  shrinkage: number; // 0.85..1.15 (tighten or loosen sewn fit)
  bendMultiplier: number; // 0.2..2.0
  /** Clean tailored inside seam (default) vs crisp delicate outside topstitch seam */
  seamFinish?: 'inside' | 'outside';
  /** Subtlety / detail strength of sewn seams (0.0..1.0, default 0.30) */
  seamStrength?: number;
  pieces: PatternPiece2D[];
  seams: SeamLink[];
  buttons?: PatternButton2D[];
  /** Click-to-stamp custom PNG images, text logos & motifs placed directly on 2D panels! */
  stamps?: ClothStamp2D[];
  /** Pre-bake UV-unwrapped cloth texture & procedural pattern settings */
  customTextureB64?: string | null;
  textureScale?: number;
  textureRotation?: number;
  textureOffsetX?: number;
  textureOffsetY?: number;
  textureOpacity?: number;
  textilePattern?: PatternTextileMode;
  textileAccentColor?: string;
}

export interface AvatarLandmarks {
  shoulderY: number;
  shoulderCrestY?: number;
  chestY: number;
  waistY: number;
  hipY: number;
  kneeY: number;
  ankleY: number;
  neckY: number;
  chestRadiusX: number;
  chestRadiusZ: number;
  waistRadiusX: number;
  waistRadiusZ: number;
  hipRadiusX: number;
  hipRadiusZ: number;
  centerZ: number;
  leftShoulder: [number, number, number];
  leftElbow: [number, number, number];
  leftHand: [number, number, number];
  rightShoulder: [number, number, number];
  rightElbow: [number, number, number];
  rightHand: [number, number, number];
  leftHip: [number, number, number];
  leftKnee: [number, number, number];
  rightHip: [number, number, number];
  rightKnee: [number, number, number];
}

export interface BoundButton3D {
  id: string;
  v0: number;
  v1: number;
  v2: number;
  w0: number;
  w1: number;
  w2: number;
  radiusM: number;
  style: ButtonStyleId;
  color: string;
  thicknessM: number;
}

export interface TriangulatedPiece {
  pieceId: string;
  /** Local 2D coordinates in cm */
  pts2D: [number, number][];
  /** Initial 3D arranged positions in meters */
  positions3D: Float32Array;
  /** Clean 0..1 UVs packed onto a shared 2D atlas */
  uvs: Float32Array;
  /** Triangle indices (local to this piece) */
  indices: Uint32Array;
  /** Ordered boundary vertex indices for each polygon edge i */
  edgeVerts: number[][];
  /** Ordered segment vertex chains for each internal line id */
  internalLineVerts: Record<string, number[][]>;
  /** Global vertex offset once merged into simulator */
  globalOffset: number;
}

export interface BuiltClothSimData {
  pieces: TriangulatedPiece[];
  uvBounds: { minX: number; minY: number; span: number };
  positions: Float32Array; // N * 3
  restPositions: Float32Array; // N * 3
  uvs: Float32Array; // N * 2
  indices: Uint32Array; // M * 3
  pieceIdsPerVert: string[];
  vertThicknessM: Float32Array; // N (in meters)
  vertIsPatch: Uint8Array; // N (1 if patch pocket / host-attached piece)
  structEdges: Int32Array; // E * 2
  structRest: Float32Array; // E
  structIsElastic: Uint8Array; // E (1 if edge is an active elastic gathering band)
  elasticStructIdx: Int32Array; // K indices into structRest
  elasticInitLen: Float32Array; // K
  elasticTargetLen: Float32Array; // K
  bendEdges: Int32Array; // B * 2
  bendRest: Float32Array; // B
  foldBendIndices: Int32Array; // subset of bendEdges indices crossing fold lines
  seamPairs: Int32Array; // S * 2
  seamIsPatch: Uint8Array; // S (1 if connected to an internal line)
  seamColors: string[]; // S
  pinIndices: Int32Array; // P
  pinTargets: Float32Array; // P * 3
  pinStrengths: Float32Array; // P
  pinIsElastic: Uint8Array; // P
  boundaryEdges: Int32Array; // pairs of global vertex indices on unsewn outer edges
  buttons: BoundButton3D[];
}

/** Evaluate a point along edge i -> i+1 (straight or quadratic Bezier) at t in [0,1]. */
export function evalPatternEdge(pts: PatternPoint2D[], edgeIdx: number, t: number): [number, number] {
  const a = pts[edgeIdx];
  const b = pts[(edgeIdx + 1) % pts.length];
  if (a.cx !== undefined && a.cy !== undefined) {
    const mt = 1 - t;
    return [
      mt * mt * a.x + 2 * mt * t * a.cx + t * t * b.x,
      mt * mt * a.y + 2 * mt * t * a.cy + t * t * b.y,
    ];
  }
  return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
}

/** Approximate arc length of edge i -> i+1 in cm. */
export function measurePatternEdgeCm(pts: PatternPoint2D[], edgeIdx: number): number {
  const steps = 10;
  let len = 0;
  let prev = evalPatternEdge(pts, edgeIdx, 0);
  for (let s = 1; s <= steps; s++) {
    const cur = evalPatternEdge(pts, edgeIdx, s / steps);
    len += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    prev = cur;
  }
  return len;
}

/** Standard ray-cast point-in-polygon test. */
function pointInPoly(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Distance from point (px, py) to segment (ax, ay)-(bx, by). */
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Clean Bowyer-Watson Delaunay Triangulation in 2D.
 * Handles arbitrary user-drawn cloth patterns (including concave armholes & necklines after centroid pruning).
 */
function bowyerWatsonDelaunay(pts: [number, number][]): [number, number, number][] {
  const n = pts.length;
  if (n < 3) return [];

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const dx = Math.max(maxX - minX, 1);
  const dy = Math.max(maxY - minY, 1);
  const dmax = Math.max(dx, dy) * 20;
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  const allPts: [number, number][] = [
    ...pts,
    [midX - dmax, midY - dmax],
    [midX, midY + dmax * 2],
    [midX + dmax, midY - dmax],
  ];

  interface Tri {
    a: number;
    b: number;
    c: number;
    cx: number;
    cy: number;
    r2: number;
  }

  const makeTri = (a: number, b: number, c: number): Tri | null => {
    const [ax, ay] = allPts[a];
    const [bx, by] = allPts[b];
    const [cx0, cy0] = allPts[c];
    const d = 2 * (ax * (by - cy0) + bx * (cy0 - ay) + cx0 * (ay - by));
    if (Math.abs(d) < 1e-10) return null;
    const a2 = ax * ax + ay * ay;
    const b2 = bx * bx + by * by;
    const c2 = cx0 * cx0 + cy0 * cy0;
    const ux = (a2 * (by - cy0) + b2 * (cy0 - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx0 - bx) + b2 * (ax - cx0) + c2 * (bx - ax)) / d;
    const r2 = (ax - ux) * (ax - ux) + (ay - uy) * (ay - uy);
    return { a, b, c, cx: ux, cy: uy, r2 };
  };

  let tris: Tri[] = [];
  const superT = makeTri(n, n + 1, n + 2);
  if (superT) tris.push(superT);

  for (let i = 0; i < n; i++) {
    const [px, py] = allPts[i];
    const bad: Tri[] = [];
    const good: Tri[] = [];
    for (const t of tris) {
      const dist2 = (px - t.cx) * (px - t.cx) + (py - t.cy) * (py - t.cy);
      if (dist2 < t.r2 + 1e-8) bad.push(t);
      else good.push(t);
    }

    // Collect boundary edges of polygonal hole (edges appearing only once among bad triangles)
    const edgeCount = new Map<string, [number, number, number]>();
    const addEdge = (u: number, v: number) => {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      const existing = edgeCount.get(key);
      if (existing) existing[2] += 1;
      else edgeCount.set(key, [u, v, 1]);
    };
    for (const t of bad) {
      addEdge(t.a, t.b);
      addEdge(t.b, t.c);
      addEdge(t.c, t.a);
    }

    tris = good;
    for (const [, [u, v, cnt]] of edgeCount) {
      if (cnt === 1) {
        const nt = makeTri(u, v, i);
        if (nt) tris.push(nt);
      }
    }
  }

  const out: [number, number, number][] = [];
  for (const t of tris) {
    if (t.a >= n || t.b >= n || t.c >= n) continue;
    // Ensure consistent positive winding in 2D
    const [ax, ay] = pts[t.a];
    const [bx, by] = pts[t.b];
    const [cx0, cy0] = pts[t.c];
    const cross = (bx - ax) * (cy0 - ay) - (by - ay) * (cx0 - ax);
    if (Math.abs(cross) < 1e-7) continue;
    if (cross > 0) out.push([t.a, t.b, t.c]);
    else out.push([t.a, t.c, t.b]);
  }
  return out;
}

/**
 * Triangulate a single 2D pattern piece into uniform cloth particles spaced at `spacingCm`.
 * Returns 2D points, triangles, and exact boundary vertex chains per edge!
 */
export function triangulatePatternPiece2D(
  piece: PatternPiece2D,
  spacingCm: number
): {
  pts2D: [number, number][];
  indices: Uint32Array;
  edgeVerts: number[][];
  internalLineVerts: Record<string, number[][]>;
} {
  const nCorners = piece.points.length;
  if (nCorners < 3) {
    return { pts2D: [], indices: new Uint32Array(0), edgeVerts: [], internalLineVerts: {} };
  }

  const step = Math.max(1.4, Math.min(4.5, spacingCm));
  const boundaryPts: [number, number][] = [];
  const edgeVerts: number[][] = [];
  const cornerVertexIdx: number[] = new Array(nCorners).fill(-1);

  // 1. Sample boundary edges cleanly with corners shared between consecutive edges
  for (let e = 0; e < nCorners; e++) {
    const len = measurePatternEdgeCm(piece.points, e);
    const segs = Math.max(2, Math.round(len / step));
    const chain: number[] = [];

    // Start corner
    if (cornerVertexIdx[e] < 0) {
      cornerVertexIdx[e] = boundaryPts.length;
      boundaryPts.push([piece.points[e].x, piece.points[e].y]);
    }
    chain.push(cornerVertexIdx[e]);

    // Interior edge points
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const pt = evalPatternEdge(piece.points, e, t);
      const idx = boundaryPts.length;
      boundaryPts.push(pt);
      chain.push(idx);
    }

    // End corner (will be filled for last edge -> corner 0)
    const nextCorner = (e + 1) % nCorners;
    if (cornerVertexIdx[nextCorner] < 0) {
      cornerVertexIdx[nextCorner] = boundaryPts.length;
      boundaryPts.push([piece.points[nextCorner].x, piece.points[nextCorner].y]);
    }
    chain.push(cornerVertexIdx[nextCorner]);
    edgeVerts.push(chain);
  }

  const pts2D: [number, number][] = [...boundaryPts];

  // 1b. Sample Internal Lines (stitch lines for patch pockets + fold crease lines) into the triangulation!
  const internalLineVerts: Record<string, number[][]> = {};
  const intSegs2D: [[number, number], [number, number]][] = [];
  const addOrReuseIntPt = (x: number, y: number): number => {
    for (let i = 0; i < pts2D.length; i++) {
      if (Math.hypot(pts2D[i][0] - x, pts2D[i][1] - y) < 0.35) return i;
    }
    const idx = pts2D.length;
    pts2D.push([x, y]);
    return idx;
  };

  for (const line of piece.internalLines || []) {
    if (!line.points || line.points.length < 2) continue;
    const segChains: number[][] = [];
    for (let s = 0; s < line.points.length - 1; s++) {
      const a = line.points[s];
      const b = line.points[s + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const segs = Math.max(2, Math.round(len / step));
      const chain: number[] = [];
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        if (!pointInPoly(px, py, boundaryPts)) continue;
        const vIdx = addOrReuseIntPt(px, py);
        if (chain.length === 0 || chain[chain.length - 1] !== vIdx) {
          chain.push(vIdx);
        }
      }
      if (chain.length >= 2) {
        segChains.push(chain);
        intSegs2D.push([[a.x, a.y], [b.x, b.y]]);
      } else {
        segChains.push([]);
      }
    }
    internalLineVerts[line.id] = segChains;
  }

  // 2. Generate staggered hexagonal interior grid points inside the polygon
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of boundaryPts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const minClear = step * 0.56;
  const rowStep = step * 0.866;
  let rowIdx = 0;
  for (let y = minY + rowStep * 0.6; y < maxY - rowStep * 0.4; y += rowStep) {
    const xOff = (rowIdx % 2) * (step * 0.5);
    rowIdx++;
    for (let x = minX + step * 0.5 + xOff; x < maxX - step * 0.4; x += step) {
      if (!pointInPoly(x, y, boundaryPts)) continue;
      // Ensure not crowding any boundary edge or internal line segment
      let tooClose = false;
      for (let k = 0; k < boundaryPts.length; k++) {
        const a = boundaryPts[k];
        const b = boundaryPts[(k + 1) % boundaryPts.length];
        if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < minClear) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose && intSegs2D.length > 0) {
        for (let k = 0; k < intSegs2D.length; k++) {
          const [a, b] = intSegs2D[k];
          if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < minClear * 0.85) {
            tooClose = true;
            break;
          }
        }
      }
      if (!tooClose) pts2D.push([x, y]);
    }
  }

  // 3. Bowyer-Watson Delaunay + prune triangles outside concave polygon!
  const rawTris = bowyerWatsonDelaunay(pts2D);
  const kept: number[] = [];
  for (const [a, b, c] of rawTris) {
    const cx = (pts2D[a][0] + pts2D[b][0] + pts2D[c][0]) / 3;
    const cy = (pts2D[a][1] + pts2D[b][1] + pts2D[c][1]) / 3;
    if (!pointInPoly(cx, cy, boundaryPts)) continue;
    // Also check midpoints of edges so long chords across deep concave armholes/necklines are pruned
    const m1x = 0.5 * (pts2D[a][0] + pts2D[b][0]);
    const m1y = 0.5 * (pts2D[a][1] + pts2D[b][1]);
    const m2x = 0.5 * (pts2D[b][0] + pts2D[c][0]);
    const m2y = 0.5 * (pts2D[b][1] + pts2D[c][1]);
    const m3x = 0.5 * (pts2D[c][0] + pts2D[a][0]);
    const m3y = 0.5 * (pts2D[c][1] + pts2D[a][1]);
    const eps = 0.05;
    const ok =
      (pointInPoly(m1x, m1y, boundaryPts) || distToSeg(m1x, m1y, pts2D[a][0], pts2D[a][1], pts2D[b][0], pts2D[b][1]) < eps) &&
      (pointInPoly(m2x, m2y, boundaryPts) || distToSeg(m2x, m2y, pts2D[b][0], pts2D[b][1], pts2D[c][0], pts2D[c][1]) < eps) &&
      (pointInPoly(m3x, m3y, boundaryPts) || distToSeg(m3x, m3y, pts2D[c][0], pts2D[c][1], pts2D[a][0], pts2D[a][1]) < eps);
    if (!ok) continue;
    kept.push(a, b, c);
  }

  return { pts2D, indices: new Uint32Array(kept), edgeVerts, internalLineVerts };
}

/**
 * Project a 2D pattern piece (in cm) into 3D space around the avatar using its Arrangement Zone!
 * Just like Marvelous Designer's Arrangement Points: flat/gently curved panels hover cleanly around
 * the avatar ready for the sewing threads to pull them together!
 */
export function arrangePieceIn3D(
  piece: PatternPiece2D,
  pts2D: [number, number][],
  lm: AvatarLandmarks,
  allPieces?: PatternPiece2D[]
): { positions3D: Float32Array; flipWinding: boolean } {
  const n = pts2D.length;
  const out = new Float32Array(n * 3);
  if (n === 0) return { positions3D: out, flipWinding: false };

  // Host-aligned patch pocket arrangement: hover cleanly 2.2cm directly in front of the host's internal stitch line!
  let targetPiece = piece;
  let mappedPts = pts2D;
  let extraOffZ = 0;

  if (piece.hostPieceId && allPieces) {
    const host = allPieces.find((p) => p.id === piece.hostPieceId);
    if (host && host.points.length >= 3) {
      let hMinX = Infinity, hMaxX = -Infinity, hMinY = Infinity, hMaxY = -Infinity;
      for (const hp of host.points) {
        if (hp.x < hMinX) hMinX = hp.x;
        if (hp.x > hMaxX) hMaxX = hp.x;
        if (hp.y < hMinY) hMinY = hp.y;
        if (hp.y > hMaxY) hMaxY = hp.y;
      }
      const hostLine = host.internalLines?.find((l) => l.id === piece.hostInternalLineId);
      if (hostLine && hostLine.points.length >= 2) {
        let iMinX = Infinity, iMaxX = -Infinity, iMinY = Infinity;
        for (const ip of hostLine.points) {
          if (ip.x < iMinX) iMinX = ip.x;
          if (ip.x > iMaxX) iMaxX = ip.x;
          if (ip.y < iMinY) iMinY = ip.y;
        }
        let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity;
        for (const [x, y] of pts2D) {
          if (x < pMinX) pMinX = x;
          if (x > pMaxX) pMaxX = x;
          if (y < pMinY) pMinY = y;
        }
        const iCx = 0.5 * (iMinX + iMaxX);
        const pCx = 0.5 * (pMinX + pMaxX);
        mappedPts = pts2D.map(([x, y]) => [x - pCx + iCx, y - pMinY + iMinY]);
        targetPiece = host;
        extraOffZ = Math.max(2.0, piece.offsetZ || 2.2);
      }
    }
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const refPts = targetPiece !== piece ? targetPiece.points.map((p) => [p.x, p.y] as [number, number]) : mappedPts;
  for (const [x, y] of refPts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx2 = 0.5 * (minX + maxX);
  const cy2 = minY; // Top of pattern piece anchors to top of zone (shoulder/waist)!
  const widthM = Math.max((maxX - minX) * 0.01, 0.05);

  const offX = targetPiece.offsetX * 0.01;
  const offY = targetPiece.offsetY * 0.01;
  const offZ = (targetPiece.offsetZ + extraOffZ) * 0.01;
  const curv = Math.max(0, Math.min(1, targetPiece.wrapCurvature));
  const rxRad = ((targetPiece.rotateX ?? 0) * Math.PI) / 180;
  const ryRad = ((targetPiece.rotateY ?? 0) * Math.PI) / 180;
  const rzRad = ((targetPiece.rotateZ ?? 0) * Math.PI) / 180;

  const scale3D = Math.max(0.25, Math.min(3.0, targetPiece.scale ?? 1.0));

  // Apply uniform 3D scale + Euler XYZ rotation around the piece's own 3D centroid!
  const applyCentroidRotation3D = () => {
    if (Math.abs(rxRad) < 1e-5 && Math.abs(ryRad) < 1e-5 && Math.abs(rzRad) < 1e-5 && Math.abs(scale3D - 1.0) < 1e-4) return;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      cx += out[i * 3];
      cy += out[i * 3 + 1];
      cz += out[i * 3 + 2];
    }
    cx /= n; cy /= n; cz /= n;

    const cX = Math.cos(rxRad), sX = Math.sin(rxRad);
    const cY = Math.cos(ryRad), sY = Math.sin(ryRad);
    const cZ = Math.cos(rzRad), sZ = Math.sin(rzRad);

    for (let i = 0; i < n; i++) {
      let x = (out[i * 3] - cx) * scale3D;
      let y = (out[i * 3 + 1] - cy) * scale3D;
      let z = (out[i * 3 + 2] - cz) * scale3D;

      // Rotate X (pitch: tilt top/bottom forward or back)
      if (Math.abs(rxRad) >= 1e-5) {
        const y1 = y * cX - z * sX;
        const z1 = y * sX + z * cX;
        y = y1; z = z1;
      }
      // Rotate Y (yaw: spin around vertical axis to expose sewing seams)
      if (Math.abs(ryRad) >= 1e-5) {
        const x2 = x * cY + z * sY;
        const z2 = -x * sY + z * cY;
        x = x2; z = z2;
      }
      // Rotate Z (roll: tilt panel left/right in viewport)
      if (Math.abs(rzRad) >= 1e-5) {
        const x3 = x * cZ - y * sZ;
        const y3 = x * sZ + y * cZ;
        x = x3; y = y3;
      }

      out[i * 3] = cx + x;
      out[i * 3 + 1] = cy + y;
      out[i * 3 + 2] = cz + z;
    }
  };

  const zone = targetPiece.arrangement;

  // Helper to project onto an arm axis (for sleeve pieces!)
  const projectSleeve = (
    sh: [number, number, number],
    el: [number, number, number],
    ha: [number, number, number],
    isFront: boolean,
    wristOnly = false
  ) => {
    const dx = ha[0] - sh[0];
    const dy = ha[1] - sh[1];
    const dz = ha[2] - sh[2];
    const armLen = Math.max(Math.hypot(dx, dy, dz), 0.35);
    const tx = dx / armLen, ty = dy / armLen, tz = dz / armLen; // along arm
    let sx = 0, sy = 0, sz = 1;
    let ux = ty * sz - tz * sy;
    let uy = tz * sx - tx * sz;
    let uz = tx * sy - ty * sx;
    const ul = Math.max(Math.hypot(ux, uy, uz), 1e-5);
    ux /= ul; uy /= ul; uz /= ul;
    sx = uy * tz - uz * ty;
    sy = uz * tx - ux * tz;
    sz = ux * ty - uy * tx;
    const sl = Math.max(Math.hypot(sx, sy, sz), 1e-5);
    sx /= sl; sy /= sl; sz /= sl;
    if (sz < 0) { sx = -sx; sy = -sy; sz = -sz; }

    const armRad = (wristOnly ? 0.044 : 0.072) + offZ;
    const zSign = isFront ? 1 : -1;

    for (let i = 0; i < n; i++) {
      const lx = (mappedPts[i][0] - cx2) * 0.01;
      const ly = (mappedPts[i][1] - cy2) * 0.01;
      const frac = wristOnly ? 0.80 + (ly / armLen) : ly / armLen;
      let ax: number, ay: number, az: number;
      if (frac < 0.5) {
        const u = frac * 2;
        ax = sh[0] + (el[0] - sh[0]) * u;
        ay = sh[1] + (el[1] - sh[1]) * u;
        az = sh[2] + (el[2] - sh[2]) * u;
      } else {
        const u = Math.min(1.2, (frac - 0.5) * 2);
        ax = el[0] + (ha[0] - el[0]) * u;
        ay = el[1] + (ha[1] - el[1]) * u;
        az = el[2] + (ha[2] - el[2]) * u;
      }

      const maxAng = wristOnly ? Math.PI * 0.94 : Math.PI * 0.46 * (0.25 + 0.75 * curv);
      const uNorm = Math.max(-1, Math.min(1, lx / (widthM * 0.5)));
      const ang = uNorm * maxAng;
      const rad = armRad;
      const sideComp = Math.sin(ang) * rad * (curv > 0.05 || wristOnly ? 1 : 0) + lx * (wristOnly ? 0 : 1 - curv);
      const fwdComp = (Math.cos(ang) * rad * (wristOnly ? 1 : curv) + rad * (wristOnly ? 0 : 1 - curv)) * zSign;

      out[i * 3] = ax + ux * sideComp + sx * fwdComp + offX;
      out[i * 3 + 1] = ay + uy * sideComp + sy * fwdComp + offY;
      out[i * 3 + 2] = az + uz * sideComp + sz * fwdComp;
    }
    applyCentroidRotation3D();
  };

  if (zone === 'left_sleeve_front') {
    projectSleeve(lm.leftShoulder, lm.leftElbow, lm.leftHand, true);
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }
  if (zone === 'left_sleeve_back') {
    projectSleeve(lm.leftShoulder, lm.leftElbow, lm.leftHand, false);
    return { positions3D: out, flipWinding: !piece.flipNormal };
  }
  if (zone === 'right_sleeve_front') {
    projectSleeve(lm.rightShoulder, lm.rightElbow, lm.rightHand, true);
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }
  if (zone === 'right_sleeve_back') {
    projectSleeve(lm.rightShoulder, lm.rightElbow, lm.rightHand, false);
    return { positions3D: out, flipWinding: !piece.flipNormal };
  }
  if (zone === 'left_wrist') {
    projectSleeve(lm.leftShoulder, lm.leftElbow, lm.leftHand, true, true);
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }
  if (zone === 'right_wrist') {
    projectSleeve(lm.rightShoulder, lm.rightElbow, lm.rightHand, true, true);
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }

  // Headgear zones (Crown Dome Cap & Headband / Turban Band!)
  if (zone === 'head_crown' || zone === 'head_band') {
    const headCy = lm.neckY + 0.145;
    const headCz = lm.centerZ + 0.025;
    const radX = 0.098 + offZ;
    const radZ = 0.116 + offZ;
    const hSpan = Math.max((maxY - minY) * 0.01, 0.06);
    for (let i = 0; i < n; i++) {
      const lx = (mappedPts[i][0] - cx2) * 0.01;
      const ly = (mappedPts[i][1] - cy2) * 0.01;
      const uNorm = Math.max(-1, Math.min(1, lx / (widthM * 0.5)));
      const vNorm = Math.max(0, Math.min(1, ly / hSpan));
      if (zone === 'head_crown') {
        // Dome cap arching smoothly over the skull!
        const ang = uNorm * Math.PI * (0.45 + 0.52 * curv);
        const phi = 0.12 + vNorm * 1.48; // 0 = crown top, pi/2 = headband rim
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);
        out[i * 3] = Math.sin(ang) * sinP * radX + offX;
        out[i * 3 + 1] = headCy + cosP * (0.115 + offZ) + offY;
        out[i * 3 + 2] = headCz + Math.cos(ang) * sinP * radZ;
      } else {
        // Wrap-around Turban / Safa / Headband cylinder around brow & crown
        const ang = uNorm * Math.PI * (0.5 + 0.48 * curv);
        out[i * 3] = Math.sin(ang) * radX + offX;
        out[i * 3 + 1] = headCy + 0.075 - ly + offY;
        out[i * 3 + 2] = headCz + Math.cos(ang) * radZ;
      }
    }
    applyCentroidRotation3D();
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }

  // Footwear zones (Left Foot & Right Foot — wraps over instep, heel & toe cleanly!)
  if (zone === 'left_foot' || zone === 'right_foot') {
    const footX = zone === 'left_foot' ? lm.leftHip[0] * 1.42 : lm.rightHip[0] * 1.42;
    const footY = Math.max(0.015, lm.ankleY - 0.072);
    const footZ = lm.centerZ + 0.065;
    const hSpan = Math.max((maxY - minY) * 0.01, 0.08);
    const rX = 0.054 + offZ * 0.5;
    for (let i = 0; i < n; i++) {
      const lx = (mappedPts[i][0] - cx2) * 0.01;
      const ly = (mappedPts[i][1] - cy2) * 0.01;
      const uNorm = Math.max(-1, Math.min(1, lx / (widthM * 0.5)));
      const vNorm = Math.max(0, Math.min(1, ly / hSpan)); // 0 = heel/cuff, 1 = toe tip
      const ang = uNorm * Math.PI * (0.45 + 0.50 * curv);
      const archH = (0.068 * (1 - vNorm * 0.52) + offZ * 0.4) * Math.max(0.05, Math.cos(ang * 0.55));
      const zPos = footZ - 0.085 + vNorm * 0.255;
      out[i * 3] = footX + Math.sin(ang) * rX + offX;
      out[i * 3 + 1] = footY + archH + offY;
      out[i * 3 + 2] = zPos;
    }
    applyCentroidRotation3D();
    return { positions3D: out, flipWinding: Boolean(piece.flipNormal) };
  }

  // Torso / Skirt / Leg / Shoulder zones
  let anchorY = Math.max(lm.neckY + 0.008, (lm.shoulderCrestY ?? (lm.shoulderY + 0.055)) + 0.010);
  let anchorX = 0;
  let baseRadX = lm.chestRadiusX + 0.045;
  let baseRadZ = lm.chestRadiusZ + 0.055;
  let zSign = 1;
  let flipW = false;

  if (zone === 'back_torso') {
    zSign = -1;
    flipW = true;
  } else if (zone === 'front_skirt') {
    anchorY = lm.waistY + 0.035;
    baseRadX = lm.hipRadiusX + 0.048;
    baseRadZ = lm.hipRadiusZ + 0.055;
  } else if (zone === 'back_skirt') {
    anchorY = lm.waistY + 0.035;
    baseRadX = lm.hipRadiusX + 0.048;
    baseRadZ = lm.hipRadiusZ + 0.055;
    zSign = -1;
    flipW = true;
  } else if (zone === 'left_leg_front' || zone === 'left_leg_back') {
    anchorY = lm.waistY + 0.01;
    anchorX = lm.leftHip[0];
    baseRadX = 0.115;
    baseRadZ = 0.115;
    zSign = zone === 'left_leg_front' ? 1 : -1;
    flipW = zone === 'left_leg_back';
  } else if (zone === 'right_leg_front' || zone === 'right_leg_back') {
    anchorY = lm.waistY + 0.01;
    anchorX = lm.rightHip[0];
    baseRadX = 0.115;
    baseRadZ = 0.115;
    zSign = zone === 'right_leg_front' ? 1 : -1;
    flipW = zone === 'right_leg_back';
  } else if (zone === 'left_shoulder') {
    anchorY = lm.shoulderY + 0.035;
    anchorX = lm.leftShoulder[0] * 0.72;
    baseRadZ = lm.chestRadiusZ + 0.075;
  } else if (zone === 'right_shoulder') {
    anchorY = lm.shoulderY + 0.035;
    anchorX = lm.rightShoulder[0] * 0.72;
    baseRadZ = lm.chestRadiusZ + 0.075;
  }

  for (let i = 0; i < n; i++) {
    const lx = (mappedPts[i][0] - cx2) * 0.01;
    const ly = (mappedPts[i][1] - cy2) * 0.01;

    let px: number;
    let pz: number;
    if (curv > 0.02) {
      const wrapR = Math.max(baseRadX, widthM / (Math.PI * 0.92));
      const theta = (lx / wrapR) * curv;
      const flatX = lx * (1 - curv);
      px = flatX + Math.sin(theta) * wrapR;
      const curveZ = Math.cos(theta) * (baseRadZ + offZ);
      const flatZ = baseRadZ + offZ;
      pz = (flatZ * (1 - curv) + curveZ * curv) * zSign;
    } else {
      px = lx;
      pz = (baseRadZ + offZ) * zSign;
    }

    // Mirror X on back panels so left side of back panel aligns cleanly with left side of front panel!
    if (zSign < 0) {
      px = -px;
    }

    out[i * 3] = anchorX + px + offX;
    out[i * 3 + 1] = anchorY - ly + offY;
    out[i * 3 + 2] = lm.centerZ + pz;
  }

  applyCentroidRotation3D();

  return { positions3D: out, flipWinding: piece.flipNormal ? !flipW : flipW };
}

/** Shared UV layout bounds helper matching buildClothSimDataFromProject pixel-for-pixel. */
export function computePatternUvBounds(project: ClothPatternProject): { minX: number; minY: number; span: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of project.pieces) {
    for (const pt of p.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
      if (pt.cx !== undefined && pt.cy !== undefined) {
        if (pt.cx < minX) minX = pt.cx;
        if (pt.cx > maxX) maxX = pt.cx;
        if (pt.cy < minY) minY = pt.cy;
        if (pt.cy > maxY) maxY = pt.cy;
      }
    }
  }
  if (!isFinite(minX)) return { minX: 0, minY: 0, span: 100 };
  const span = Math.max(maxX - minX, maxY - minY, 10);
  return { minX, minY, span };
}

export const DEFAULT_AVATAR_LANDMARKS: AvatarLandmarks = {
  shoulderY: 1.42,
  shoulderCrestY: 1.47,
  chestY: 1.26,
  waistY: 1.07,
  hipY: 0.94,
  kneeY: 0.48,
  ankleY: 0.09,
  neckY: 1.44,
  chestRadiusX: 0.17,
  chestRadiusZ: 0.12,
  waistRadiusX: 0.145,
  waistRadiusZ: 0.105,
  hipRadiusX: 0.17,
  hipRadiusZ: 0.115,
  centerZ: 0,
  leftShoulder: [0.17, 1.38, -0.01],
  leftElbow: [0.30, 1.15, -0.02],
  leftHand: [0.40, 0.93, 0.01],
  rightShoulder: [-0.17, 1.38, -0.01],
  rightElbow: [-0.30, 1.15, -0.02],
  rightHand: [-0.40, 0.93, 0.01],
  leftHip: [0.095, 0.89, 0],
  leftKnee: [0.10, 0.48, 0],
  rightHip: [-0.095, 0.89, 0],
  rightKnee: [-0.10, 0.48, 0],
};

export function getOppositeBackZone(zone: ArrangementZone): ArrangementZone {
  const map: Record<ArrangementZone, ArrangementZone> = {
    front_torso: 'back_torso',
    back_torso: 'front_torso',
    front_skirt: 'back_skirt',
    back_skirt: 'front_skirt',
    left_sleeve_front: 'left_sleeve_back',
    left_sleeve_back: 'left_sleeve_front',
    right_sleeve_front: 'right_sleeve_back',
    right_sleeve_back: 'right_sleeve_front',
    left_leg_front: 'left_leg_back',
    left_leg_back: 'left_leg_front',
    right_leg_front: 'right_leg_back',
    right_leg_back: 'right_leg_front',
    left_shoulder: 'right_shoulder',
    right_shoulder: 'left_shoulder',
    left_wrist: 'right_wrist',
    right_wrist: 'left_wrist',
    left_foot: 'right_foot',
    right_foot: 'left_foot',
    head_crown: 'head_band',
    head_band: 'head_crown',
    custom: 'back_torso',
  };
  return map[zone] || 'back_torso';
}

/**
 * Smart 3D Auto-Direction Sewing Check: projects Edge A & Edge B endpoints into 3D around the avatar
 * and chooses direct vs reversed so user-created seams NEVER twist!
 */
export function computeAutoSeamReversed(
  pieceA: PatternPiece2D,
  edgeA: number,
  pieceB: PatternPiece2D,
  edgeB: number,
  allPieces: PatternPiece2D[],
  internalLineA?: string,
  internalLineB?: string,
  lm?: AvatarLandmarks
): boolean {
  const getEndpoints = (
    piece: PatternPiece2D,
    edgeIdx: number,
    intLineId?: string
  ): [[number, number], [number, number]] | null => {
    if (intLineId) {
      const line = piece.internalLines?.find((l) => l.id === intLineId);
      const p0 = line?.points[edgeIdx];
      const p1 = line?.points[edgeIdx + 1];
      if (!p0 || !p1) return null;
      return [[p0.x, p0.y], [p1.x, p1.y]];
    }
    const n = piece.points.length;
    if (n < 2 || !piece.points[edgeIdx]) return null;
    const p0 = piece.points[edgeIdx];
    const p1 = piece.points[(edgeIdx + 1) % n];
    return [[p0.x, p0.y], [p1.x, p1.y]];
  };

  const epA = getEndpoints(pieceA, edgeA, internalLineA);
  const epB = getEndpoints(pieceB, edgeB, internalLineB);
  if (!epA || !epB) return false;

  const refLm = lm || DEFAULT_AVATAR_LANDMARKS;
  const projA = arrangePieceIn3D(pieceA, epA, refLm, allPieces).positions3D;
  const projB = arrangePieceIn3D(pieceB, epB, refLm, allPieces).positions3D;

  const d3 = (p: Float32Array, pi: number, q: Float32Array, qi: number) =>
    Math.hypot(p[pi * 3] - q[qi * 3], p[pi * 3 + 1] - q[qi * 3 + 1], p[pi * 3 + 2] - q[qi * 3 + 2]);

  const dDirect = d3(projA, 0, projB, 0) + d3(projA, 1, projB, 1);
  const dFlipped = d3(projA, 0, projB, 1) + d3(projA, 1, projB, 0);
  return dFlipped < dDirect;
}

/**
 * Compile an entire 2D Pattern Project (multiple pieces + edge-to-edge seams + internal lines + elastic + buttons)
 * into a ready-to-simulate 3D XPBD Cloth Sim mesh with UV atlas packing and guaranteed outward normals!
 */
export function buildClothSimDataFromProject(
  project: ClothPatternProject,
  lm: AvatarLandmarks
): BuiltClothSimData {
  const spacingCm = Math.max(1.5, Math.min(4.0, project.particleDistanceMm / 10.0));
  const triPieces: TriangulatedPiece[] = [];

  // Compute global 2D board bounding box to pack crisp non-overlapping [0..1] UVs!
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
  for (const p of project.pieces) {
    for (const pt of p.points) {
      if (pt.x < bMinX) bMinX = pt.x;
      if (pt.x > bMaxX) bMaxX = pt.x;
      if (pt.y < bMinY) bMinY = pt.y;
      if (pt.y > bMaxY) bMaxY = pt.y;
    }
  }
  const bSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY, 40);
  const uvBounds = { minX: bMinX, minY: bMinY, span: bSpan };

  let totalVerts = 0;
  let totalTris = 0;

  for (const piece of project.pieces) {
    const { pts2D, indices, edgeVerts, internalLineVerts } = triangulatePatternPiece2D(piece, spacingCm);
    const { positions3D } = arrangePieceIn3D(piece, pts2D, lm, project.pieces);

    // Guarantee exact outward-facing geometric winding in 3D (critical for 3D buttons, normal maps & hem rims!)
    const hostPiece = piece.hostPieceId ? project.pieces.find((hp) => hp.id === piece.hostPieceId) : undefined;
    const effZone = hostPiece ? hostPiece.arrangement : piece.arrangement;
    let avgNx = 0, avgNy = 0, avgNz = 0;
    let cenX = 0, cenZ = 0;
    const nPts = pts2D.length;
    if (nPts > 0) {
      for (let i = 0; i < nPts; i++) {
        cenX += positions3D[i * 3];
        cenZ += positions3D[i * 3 + 2];
      }
      cenX /= nPts;
      cenZ /= nPts;
    }
    for (let t = 0; t < indices.length; t += 3) {
      const i0 = indices[t] * 3;
      const i1 = indices[t + 1] * 3;
      const i2 = indices[t + 2] * 3;
      const ax = positions3D[i1] - positions3D[i0];
      const ay = positions3D[i1 + 1] - positions3D[i0 + 1];
      const az = positions3D[i1 + 2] - positions3D[i0 + 2];
      const bx = positions3D[i2] - positions3D[i0];
      const by = positions3D[i2 + 1] - positions3D[i0 + 1];
      const bz = positions3D[i2 + 2] - positions3D[i0 + 2];
      avgNx += ay * bz - az * by;
      avgNy += az * bx - ax * bz;
      avgNz += ax * by - ay * bx;
    }
    let outX = 0, outY = 0, outZ = 1;
    if (effZone.includes('back')) {
      outZ = -1;
    } else if (effZone === 'custom') {
      const dz = cenZ - lm.centerZ;
      const rl = Math.hypot(cenX, dz);
      if (rl > 1e-4) {
        outX = cenX / rl;
        outZ = dz / rl;
      }
    }
    const dot = avgNx * outX + avgNy * outY + avgNz * outZ;
    const shouldFlip = piece.flipNormal ? dot > 0 : dot < 0;

    const finalIdx = new Uint32Array(indices.length);
    for (let t = 0; t < indices.length; t += 3) {
      if (shouldFlip) {
        finalIdx[t] = indices[t];
        finalIdx[t + 1] = indices[t + 2];
        finalIdx[t + 2] = indices[t + 1];
      } else {
        finalIdx[t] = indices[t];
        finalIdx[t + 1] = indices[t + 1];
        finalIdx[t + 2] = indices[t + 2];
      }
    }

    const uvs = new Float32Array(pts2D.length * 2);
    for (let i = 0; i < pts2D.length; i++) {
      uvs[i * 2] = 0.04 + ((pts2D[i][0] - bMinX) / bSpan) * 0.92;
      uvs[i * 2 + 1] = 0.04 + ((pts2D[i][1] - bMinY) / bSpan) * 0.92;
    }

    triPieces.push({
      pieceId: piece.id,
      pts2D,
      positions3D,
      uvs,
      indices: finalIdx,
      edgeVerts,
      internalLineVerts,
      globalOffset: totalVerts,
    });
    totalVerts += pts2D.length;
    totalTris += finalIdx.length / 3;
  }

  const positions = new Float32Array(totalVerts * 3);
  const restPositions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalTris * 3);
  const pieceIdsPerVert: string[] = new Array(totalVerts);
  const vertThicknessM = new Float32Array(totalVerts);
  const vertIsPatch = new Uint8Array(totalVerts);

  const structEdgeList: number[] = [];
  const structRestList: number[] = [];
  const structIsElasticList: number[] = [];
  const elasticStructIdxList: number[] = [];
  const elasticInitLenList: number[] = [];
  const elasticTargetLenList: number[] = [];
  const bendEdgeList: number[] = [];
  const bendRestList: number[] = [];
  const foldBendIdxList: number[] = [];
  const pinIdxList: number[] = [];
  const pinTargetList: number[] = [];
  const pinStrengthList: number[] = [];
  const pinIsElasticList: number[] = [];
  const boundaryEdgeList: number[] = [];

  const shrink = Math.max(0.85, Math.min(1.15, project.shrinkage || 1.0));

  // Track which outer edges belong to seams so we only build live 3D thickness rims on raw/unsewn open hems!
  const sewnOuterEdges = new Set<string>();
  for (const s of project.seams) {
    if (!s.internalLineA) sewnOuterEdges.add(`${s.pieceA}:${s.edgeA}`);
    if (!s.internalLineB) sewnOuterEdges.add(`${s.pieceB}:${s.edgeB}`);
  }

  let triCursor = 0;
  const pieceMap = new Map<string, { piece: PatternPiece2D; tri: TriangulatedPiece }>();

  for (let pi = 0; pi < project.pieces.length; pi++) {
    const piece = project.pieces[pi];
    const tp = triPieces[pi];
    pieceMap.set(piece.id, { piece, tri: tp });
    const off = tp.globalOffset;
    const thickM = Math.max(0.0005, Math.min(0.007, (piece.thicknessMm ?? 2.5) * 0.001));
    const isPatch = piece.hostPieceId ? 1 : 0;

    positions.set(tp.positions3D, off * 3);
    restPositions.set(tp.positions3D, off * 3);
    uvs.set(tp.uvs, off * 2);
    for (let i = 0; i < tp.pts2D.length; i++) {
      pieceIdsPerVert[off + i] = piece.id;
      vertThicknessM[off + i] = thickM;
      vertIsPatch[off + i] = isPatch;
    }

    // Build lookup of undirected local edge keys belonging to Elastic edges
    const elasticRatioMap = new Map<string, number>();
    const elasticVertSet = new Set<number>();
    if (piece.elasticEdges) {
      for (const [eStr, eSpec] of Object.entries(piece.elasticEdges)) {
        const eIdx = Number(eStr);
        const chain = tp.edgeVerts[eIdx];
        if (!chain || !eSpec) continue;
        const ratio = Math.max(0.4, Math.min(1.25, eSpec.ratio));
        for (let k = 0; k < chain.length - 1; k++) {
          const u = chain[k];
          const v = chain[k + 1];
          elasticVertSet.add(u);
          elasticVertSet.add(v);
          const a = u < v ? u : v;
          const b = u < v ? v : u;
          elasticRatioMap.set(`${a}_${b}`, ratio);
        }
      }
    }

    // Collect fold internal line vertex sets so bend constraints crossing them hold crisp creases
    const foldVertSet = new Set<number>();
    for (const line of piece.internalLines || []) {
      if (line.kind !== 'fold') continue;
      const segs = tp.internalLineVerts[line.id] || [];
      for (const ch of segs) for (const v of ch) foldVertSet.add(v);
    }

    // Build structural edges (rest length measured from TRUE 2D PATTERN cm * 0.01 * shrink!)
    // + opposite-triangle bending edges (hinge springs!)
    const edgeToOppVert = new Map<string, number>();
    const seenStruct = new Set<string>();

    for (let t = 0; t < tp.indices.length; t += 3) {
      const la = tp.indices[t];
      const lb = tp.indices[t + 1];
      const lc = tp.indices[t + 2];
      indices[triCursor++] = la + off;
      indices[triCursor++] = lb + off;
      indices[triCursor++] = lc + off;

      const pairs: [number, number, number][] = [
        [la, lb, lc],
        [lb, lc, la],
        [lc, la, lb],
      ];
      for (const [u, v, opp] of pairs) {
        const a = u < v ? u : v;
        const b = u < v ? v : u;
        const key = `${a}_${b}`;
        if (!seenStruct.has(key)) {
          seenStruct.add(key);
          const d2d = Math.max(
            0.004,
            Math.hypot(tp.pts2D[b][0] - tp.pts2D[a][0], tp.pts2D[b][1] - tp.pts2D[a][1]) * 0.01 * shrink
          );
          const sIdx = structRestList.length;
          structEdgeList.push(a + off, b + off);
          structRestList.push(d2d);
          const elRatio = elasticRatioMap.get(key);
          if (elRatio !== undefined) {
            structIsElasticList.push(1);
            elasticStructIdxList.push(sIdx);
            elasticInitLenList.push(d2d);
            elasticTargetLenList.push(Math.max(0.003, d2d * elRatio));
          } else {
            structIsElasticList.push(0);
          }
        }
        const prevOpp = edgeToOppVert.get(key);
        if (prevOpp !== undefined && prevOpp !== opp) {
          const d2d = Math.hypot(tp.pts2D[opp][0] - tp.pts2D[prevOpp][0], tp.pts2D[opp][1] - tp.pts2D[prevOpp][1]) * 0.01 * shrink;
          const bIdx = bendRestList.length;
          bendEdgeList.push(prevOpp + off, opp + off);
          bendRestList.push(Math.max(d2d, 0.006));
          if (foldVertSet.has(a) && foldVertSet.has(b)) {
            foldBendIdxList.push(bIdx);
          }
        } else {
          edgeToOppVert.set(key, opp);
        }
      }
    }

    // Collect unsewn boundary edge segments for live 3D edge thickness rim rendering
    for (let eIdx = 0; eIdx < tp.edgeVerts.length; eIdx++) {
      if (sewnOuterEdges.has(`${piece.id}:${eIdx}`)) continue;
      const chain = tp.edgeVerts[eIdx];
      if (!chain) continue;
      for (let k = 0; k < chain.length - 1; k++) {
        boundaryEdgeList.push(chain[k] + off, chain[k + 1] + off);
      }
    }

    // Collect pinned/tacked edges (mark whether pin sits on an elastic waistband/cuff!)
    const pinnedSet = new Set<number>();
    for (const eIdx of piece.pinnedEdges) {
      const chain = tp.edgeVerts[eIdx];
      if (!chain) continue;
      for (const lv of chain) {
        if (pinnedSet.has(lv)) continue;
        pinnedSet.add(lv);
        const gv = lv + off;
        pinIdxList.push(gv);
        pinTargetList.push(positions[gv * 3], positions[gv * 3 + 1], positions[gv * 3 + 2]);
        pinStrengthList.push(0.85);
        pinIsElasticList.push(elasticVertSet.has(lv) ? 1 : 0);
      }
    }
  }

  // Build Edge-to-Edge & Edge-to-InternalLine Seam-Sewing Pairs (supports unequal edge lengths -> gathering/pleats!)
  const seamPairsList: number[] = [];
  const seamIsPatchList: number[] = [];
  const seamColors: string[] = [];
  for (const seam of project.seams) {
    const entryA = pieceMap.get(seam.pieceA);
    const entryB = pieceMap.get(seam.pieceB);
    if (!entryA || !entryB) continue;
    const chainA = seam.internalLineA
      ? entryA.tri.internalLineVerts[seam.internalLineA]?.[seam.edgeA]
      : entryA.tri.edgeVerts[seam.edgeA];
    const chainB = seam.internalLineB
      ? entryB.tri.internalLineVerts[seam.internalLineB]?.[seam.edgeB]
      : entryB.tri.edgeVerts[seam.edgeB];
    if (!chainA || !chainB || chainA.length < 2 || chainB.length < 2) continue;

    const isPatchSeam = seam.internalLineA || seam.internalLineB ? 1 : 0;
    const steps = Math.max(chainA.length, chainB.length);
    for (let s = 0; s < steps; s++) {
      const t = s / Math.max(steps - 1, 1);
      const idxA = Math.round(t * (chainA.length - 1));
      const tB = seam.reversed ? 1 - t : t;
      const idxB = Math.round(tB * (chainB.length - 1));
      const ga = chainA[idxA] + entryA.tri.globalOffset;
      const gb = chainB[idxB] + entryB.tri.globalOffset;
      if (ga !== gb) {
        seamPairsList.push(ga, gb);
        seamIsPatchList.push(isPatchSeam);
        seamColors.push(seam.color);
      }
    }
  }

  // Bind 2D Buttons to exact cloth triangles using barycentric weights so they follow 3D drapes rigidly!
  const buttons: BoundButton3D[] = [];
  for (const btn of project.buttons || []) {
    const entry = pieceMap.get(btn.pieceId);
    if (!entry || entry.tri.indices.length < 3) continue;
    const { tri, piece } = entry;
    const off = tri.globalOffset;
    const pts = tri.pts2D;
    const tris = tri.indices;

    let bestT = 0;
    let bestDist = Infinity;
    let bw0 = 1, bw1 = 0, bw2 = 0;
    let foundInside = false;

    for (let t = 0; t < tris.length; t += 3) {
      const i0 = tris[t], i1 = tris[t + 1], i2 = tris[t + 2];
      const x0 = pts[i0][0], y0 = pts[i0][1];
      const x1 = pts[i1][0], y1 = pts[i1][1];
      const x2 = pts[i2][0], y2 = pts[i2][1];
      const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(denom) < 1e-6) continue;
      const u = ((y1 - y2) * (btn.x - x2) + (x2 - x1) * (btn.y - y2)) / denom;
      const v = ((y2 - y0) * (btn.x - x2) + (x0 - x2) * (btn.y - y2)) / denom;
      const w = 1 - u - v;
      if (u >= -0.02 && v >= -0.02 && w >= -0.02) {
        bestT = t;
        bw0 = Math.max(0, u);
        bw1 = Math.max(0, v);
        bw2 = Math.max(0, w);
        const s = bw0 + bw1 + bw2;
        bw0 /= s; bw1 /= s; bw2 /= s;
        foundInside = true;
        break;
      }
      const cx = (x0 + x1 + x2) / 3;
      const cy = (y0 + y1 + y2) / 3;
      const d = (cx - btn.x) * (cx - btn.x) + (cy - btn.y) * (cy - btn.y);
      if (d < bestDist) {
        bestDist = d;
        bestT = t;
        bw0 = 1 / 3; bw1 = 1 / 3; bw2 = 1 / 3;
      }
    }

    if (foundInside || bestDist < Infinity) {
      buttons.push({
        id: btn.id,
        v0: tris[bestT] + off,
        v1: tris[bestT + 1] + off,
        v2: tris[bestT + 2] + off,
        w0: bw0,
        w1: bw1,
        w2: bw2,
        radiusM: Math.max(0.004, Math.min(0.024, (btn.radiusMm || 8) * 0.001)),
        style: btn.style,
        color: btn.color,
        thicknessM: Math.max(0.0005, (piece.thicknessMm ?? 2.5) * 0.001),
      });
    }
  }

  return {
    pieces: triPieces,
    uvBounds,
    positions,
    restPositions,
    uvs,
    indices,
    pieceIdsPerVert,
    vertThicknessM,
    vertIsPatch,
    structEdges: new Int32Array(structEdgeList),
    structRest: new Float32Array(structRestList),
    structIsElastic: new Uint8Array(structIsElasticList),
    elasticStructIdx: new Int32Array(elasticStructIdxList),
    elasticInitLen: new Float32Array(elasticInitLenList),
    elasticTargetLen: new Float32Array(elasticTargetLenList),
    bendEdges: new Int32Array(bendEdgeList),
    bendRest: new Float32Array(bendRestList),
    foldBendIndices: new Int32Array(foldBendIdxList),
    seamPairs: new Int32Array(seamPairsList),
    seamIsPatch: new Uint8Array(seamIsPatchList),
    seamColors,
    pinIndices: new Int32Array(pinIdxList),
    pinTargets: new Float32Array(pinTargetList),
    pinStrengths: new Float32Array(pinStrengthList),
    pinIsElastic: new Uint8Array(pinIsElasticList),
    boundaryEdges: new Int32Array(boundaryEdgeList),
    buttons,
  };
}

// --- Draw-and-Cut Knife Tool: Split ANY 2D Pattern Polygon Along a User-Drawn Cut Line! ---

export function slicePatternPieceByLine(
  piece: PatternPiece2D,
  cutA: { x: number; y: number },
  cutB: { x: number; y: number }
): [PatternPiece2D, PatternPiece2D] | null {
  const dx = cutB.x - cutA.x;
  const dy = cutB.y - cutA.y;
  const lineLen = Math.hypot(dx, dy);
  if (lineLen < 1.5 || piece.points.length < 3) return null;

  // Flatten curved edges cleanly into polyline segments before half-plane clipping
  const poly: { x: number; y: number }[] = [];
  for (let i = 0; i < piece.points.length; i++) {
    const a = piece.points[i];
    const hasCurve = a.cx !== undefined && a.cy !== undefined;
    const segs = hasCurve ? 6 : 1;
    for (let k = 0; k < segs; k++) {
      const [px, py] = evalPatternEdge(piece.points, i, k / segs);
      poly.push({ x: px, y: py });
    }
  }

  // Signed distance to infinite cut line (nx, ny)
  const nx = -dy / lineLen;
  const ny = dx / lineLen;
  const sideOf = (p: { x: number; y: number }) => (p.x - cutA.x) * nx + (p.y - cutA.y) * ny;

  const clipHalf = (sign: 1 | -1): { x: number; y: number }[] => {
    const res: { x: number; y: number }[] = [];
    for (let i = 0; i < poly.length; i++) {
      const curr = poly[i];
      const next = poly[(i + 1) % poly.length];
      const dC = sideOf(curr) * sign;
      const dN = sideOf(next) * sign;
      const inC = dC >= -1e-4;
      const inN = dN >= -1e-4;
      if (inC) res.push(curr);
      if ((inC && !inN) || (!inC && inN)) {
        const denom = dC - dN;
        if (Math.abs(denom) > 1e-6) {
          const t = Math.max(0, Math.min(1, dC / denom));
          res.push({ x: curr.x + (next.x - curr.x) * t, y: curr.y + (next.y - curr.y) * t });
        }
      }
    }
    // Deduplicate near-identical points
    const clean: { x: number; y: number }[] = [];
    for (const p of res) {
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.35) {
        clean.push(p);
      }
    }
    if (clean.length > 2 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) < 0.35) {
      clean.pop();
    }
    return clean;
  };

  const posPoly = clipHalf(1);
  const negPoly = clipHalf(-1);
  if (posPoly.length < 3 || negPoly.length < 3) return null;

  // Verify both halves have meaningful area (> 4 cm^2)
  const polyArea = (pts: { x: number; y: number }[]) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) * 0.5;
  };
  if (polyArea(posPoly) < 4 || polyArea(negPoly) < 4) return null;

  const ts = Date.now();
  const shiftCm = 1.6;
  const pieceA: PatternPiece2D = {
    ...piece,
    id: `${piece.id}_a_${ts}`,
    name: `${piece.name} (Cut A)`,
    pinnedEdges: [],
    points: posPoly.map((p, idx) => ({
      id: `ca_${ts}_${idx}`,
      x: Math.round((p.x + nx * shiftCm) * 10) / 10,
      y: Math.round((p.y + ny * shiftCm) * 10) / 10,
    })),
    elasticEdges: undefined,
    edgeTrims: undefined,
    internalLines: undefined,
  };
  const pieceB: PatternPiece2D = {
    ...piece,
    id: `${piece.id}_b_${ts}`,
    name: `${piece.name} (Cut B)`,
    pinnedEdges: [],
    points: negPoly.map((p, idx) => ({
      id: `cb_${ts}_${idx}`,
      x: Math.round((p.x - nx * shiftCm) * 10) / 10,
      y: Math.round((p.y - ny * shiftCm) * 10) / 10,
    })),
    elasticEdges: undefined,
    edgeTrims: undefined,
    internalLines: undefined,
  };
  return [pieceA, pieceB];
}

// --- Editable Starter 2D Pattern Templates (User can reshape, cut, add pieces, re-sew freely!) ---

export function createStarterPatternProject(
  template: 'blank' | 'kurta' | 'tshirt' | 'skirt' | 'trousers' | 'apron' | 'cape' | 'shoe_pair' | 'mojari_pair' | 'cap_topi' | 'turban_band'
): ClothPatternProject {
  if (template === 'blank') {
    return {
      id: `proj_${Date.now()}`,
      name: 'Custom_Garment',
      slot: 'top',
      fabric: 'cotton',
      particleDistanceMm: 24,
      gravity: 1.0,
      pressure: 0.0,
      shrinkage: 1.0,
      bendMultiplier: 1.0,
      seamFinish: 'inside',
      seamStrength: 0.28,
      pieces: [],
      seams: [],
      buttons: [],
    };
  }

  if (template === 'trousers') {
    const mkLeg = (id: string, name: string, cx: number, zone: ArrangementZone, color: string): PatternPiece2D => ({
      id,
      name,
      color,
      thicknessMm: 2.4,
      points: [
        { id: `${id}_0`, x: cx - 12, y: 12 },
        { id: `${id}_1`, x: cx + 12, y: 12 },
        { id: `${id}_2`, x: cx + 14, y: 34 },
        { id: `${id}_3`, x: cx + 10, y: 94 },
        { id: `${id}_4`, x: cx - 10, y: 94 },
        { id: `${id}_5`, x: cx - 14, y: 34 },
      ],
      pinnedEdges: [0],
      arrangement: zone,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 1.8,
      wrapCurvature: 0.65,
      rotateY: 0,
    });
    return {
      id: `proj_trousers_${Date.now()}`,
      name: 'Custom_Trousers',
      slot: 'bottom',
      fabric: 'denim',
      particleDistanceMm: 22,
      gravity: 1.0,
      pressure: 0.0,
      shrinkage: 0.98,
      bendMultiplier: 1.1,
      seamFinish: 'inside',
      seamStrength: 0.30,
      pieces: [
        mkLeg('lf', 'Left Leg Front', 22, 'left_leg_front', '#2b4263'),
        mkLeg('lb', 'Left Leg Back', 54, 'left_leg_back', '#223652'),
        mkLeg('rf', 'Right Leg Front', 88, 'right_leg_front', '#2b4263'),
        mkLeg('rb', 'Right Leg Back', 120, 'right_leg_back', '#223652'),
      ],
      seams: [
        { id: 's_l_out', pieceA: 'lf', edgeA: 1, pieceB: 'lb', edgeB: 4, reversed: true, color: '#38bdf8' },
        { id: 's_l_in', pieceA: 'lf', edgeA: 2, pieceB: 'lb', edgeB: 3, reversed: true, color: '#38bdf8' },
        { id: 's_l_out2', pieceA: 'lf', edgeA: 4, pieceB: 'lb', edgeB: 1, reversed: true, color: '#f59e0b' },
        { id: 's_r_out', pieceA: 'rf', edgeA: 1, pieceB: 'rb', edgeB: 4, reversed: true, color: '#22c55e' },
        { id: 's_r_in', pieceA: 'rf', edgeA: 2, pieceB: 'rb', edgeB: 3, reversed: true, color: '#22c55e' },
        { id: 's_r_out2', pieceA: 'rf', edgeA: 4, pieceB: 'rb', edgeB: 1, reversed: true, color: '#a855f7' },
      ],
      buttons: [],
    };
  }

  if (template === 'shoe_pair' || template === 'mojari_pair') {
    const isMojari = template === 'mojari_pair';
    const col = isMojari ? '#8c3b20' : '#26282e';
    const mkShoe = (id: string, name: string, cx: number, zone: 'left_foot' | 'right_foot'): PatternPiece2D => ({
      id,
      name,
      color: col,
      thicknessMm: 3.6,
      points: isMojari
        ? [
            { id: `${id}_0`, x: cx - 9, y: 14 },
            { id: `${id}_1`, x: cx + 9, y: 14 },
            { id: `${id}_2`, x: cx + 10.5, y: 26, cx: cx + 11, cy: 33 },
            { id: `${id}_3`, x: cx, y: 40 },
            { id: `${id}_4`, x: cx - 10.5, y: 26, cx: cx - 11, cy: 20 },
          ]
        : [
            { id: `${id}_0`, x: cx - 10, y: 12 },
            { id: `${id}_1`, x: cx + 10, y: 12 },
            { id: `${id}_2`, x: cx + 11, y: 30, cx: cx + 10, cy: 38 },
            { id: `${id}_3`, x: cx + 4, y: 39 },
            { id: `${id}_4`, x: cx - 4, y: 39, cx: cx - 10, cy: 38 },
            { id: `${id}_5`, x: cx - 11, y: 30 },
          ],
      pinnedEdges: [0],
      arrangement: zone,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0.8,
      wrapCurvature: 0.92,
      rotateY: 0,
      edgeTrims: isMojari
        ? { 0: { binding: { color: '#f2c94c', widthMm: 8, accentStripe: true } } }
        : { 0: { topstitch: { style: 'double', color: '#e4e4e7', offsetMm: 5, spi: 12 } } },
    });
    return {
      id: `proj_${template}_${Date.now()}`,
      name: isMojari ? 'Custom_Mojari_Pair' : 'Custom_Sneaker_Pair',
      slot: 'footwear',
      fabric: 'leather',
      particleDistanceMm: 16,
      gravity: 0.35,
      pressure: 0.0,
      shrinkage: 0.98,
      bendMultiplier: 1.8,
      seamFinish: 'outside',
      seamStrength: 0.35,
      pieces: [
        mkShoe('shoe_l', isMojari ? 'Left Mojari Upper' : 'Left Shoe Upper', 28, 'left_foot'),
        mkShoe('shoe_r', isMojari ? 'Right Mojari Upper' : 'Right Shoe Upper', 64, 'right_foot'),
      ],
      seams: [],
      buttons: [],
    };
  }

  if (template === 'cap_topi' || template === 'turban_band') {
    const isTurban = template === 'turban_band';
    return {
      id: `proj_${template}_${Date.now()}`,
      name: isTurban ? 'Custom_Turban_Safa' : 'Custom_Cap_Topi',
      slot: 'headgear',
      fabric: isTurban ? 'cotton' : 'khadi',
      particleDistanceMm: 16,
      gravity: 0.25,
      pressure: 0.05,
      shrinkage: 0.98,
      bendMultiplier: 1.4,
      seamFinish: 'inside',
      seamStrength: 0.25,
      pieces: isTurban
        ? [
            {
              id: 'band_main',
              name: 'Turban Wrap Band',
              color: '#d95b26',
              thicknessMm: 3.2,
              points: [
                { id: 'tb_0', x: 14, y: 14 },
                { id: 'tb_1', x: 68, y: 14 },
                { id: 'tb_2', x: 68, y: 28 },
                { id: 'tb_3', x: 14, y: 28 },
              ],
              pinnedEdges: [0],
              arrangement: 'head_band',
              offsetX: 0,
              offsetY: 0,
              offsetZ: 1.2,
              wrapCurvature: 1.0,
              rotateY: 0,
              edgeTrims: {
                2: { binding: { color: '#f2c94c', widthMm: 8, accentStripe: true } },
              },
            },
            {
              id: 'crown_top',
              name: 'Crown Cap',
              color: '#b84214',
              thicknessMm: 2.5,
              points: [
                { id: 'tc_0', x: 18, y: 36 },
                { id: 'tc_1', x: 64, y: 36 },
                { id: 'tc_2', x: 64, y: 52 },
                { id: 'tc_3', x: 18, y: 52 },
              ],
              pinnedEdges: [0],
              arrangement: 'head_crown',
              offsetX: 0,
              offsetY: 0.5,
              offsetZ: 0.8,
              wrapCurvature: 1.0,
              rotateY: 0,
            },
          ]
        : [
            {
              id: 'cap_dome',
              name: 'Topi / Cap Dome',
              color: '#f4f4f5',
              thicknessMm: 2.6,
              points: [
                { id: 'cd_0', x: 16, y: 14 },
                { id: 'cd_1', x: 66, y: 14 },
                { id: 'cd_2', x: 68, y: 32 },
                { id: 'cd_3', x: 14, y: 32 },
              ],
              pinnedEdges: [0],
              arrangement: 'head_crown',
              offsetX: 0,
              offsetY: 0,
              offsetZ: 0.8,
              wrapCurvature: 1.0,
              rotateY: 0,
              edgeTrims: {
                2: { binding: { color: '#18181b', widthMm: 7 } },
              },
            },
          ],
      seams: isTurban
        ? [{ id: 's_tb', pieceA: 'band_main', edgeA: 1, pieceB: 'band_main', edgeB: 3, reversed: true, color: '#38bdf8' }]
        : [{ id: 's_cd', pieceA: 'cap_dome', edgeA: 1, pieceB: 'cap_dome', edgeB: 3, reversed: true, color: '#38bdf8' }],
      buttons: [],
    };
  }

  if (template === 'apron') {
    return {
      id: `proj_apron_${Date.now()}`,
      name: 'Custom_ChaiWala_Apron',
      slot: 'drape',
      fabric: 'khadi',
      particleDistanceMm: 22,
      gravity: 1.0,
      pressure: 0.0,
      shrinkage: 1.0,
      bendMultiplier: 1.0,
      pieces: [
        {
          id: 'apron_front',
          name: 'Apron Front Bib & Skirt',
          color: '#d97724',
          thicknessMm: 3.5,
          points: [
            { id: 'p0', x: 24, y: 12 },
            { id: 'p1', x: 46, y: 12 }, // Edge 0: Top bib (pinned)
            { id: 'p2', x: 52, y: 36, cx: 48, cy: 25 }, // Edge 1: Right bib curve
            { id: 'p3', x: 64, y: 42 }, // Edge 2: Right waist flare
            { id: 'p4', x: 66, y: 84 }, // Edge 3: Right skirt edge
            { id: 'p5', x: 4, y: 84 }, // Edge 4: Bottom hem
            { id: 'p6', x: 6, y: 42 }, // Edge 5: Left skirt edge
            { id: 'p7', x: 18, y: 36, cx: 22, cy: 25 }, // Edge 6: Left waist
          ],
          pinnedEdges: [0],
          arrangement: 'front_torso',
          offsetX: 0,
          offsetY: -10,
          offsetZ: 2.5,
          wrapCurvature: 0.65,
          rotateY: 0,
          internalLines: [
            {
              id: 'apron_pocket_line',
              name: 'Pocket Stitch Line',
              kind: 'stitch',
              points: [
                { x: 43, y: 52 },
                { x: 43, y: 67 },
                { x: 27, y: 67 },
                { x: 27, y: 52 },
              ],
            },
          ],
          edgeTrims: {
            4: {
              binding: { color: '#7c2d12', widthMm: 12, accentStripe: true },
              topstitch: { style: 'double', color: '#fef3c7', offsetMm: 5, spi: 8 },
            },
          },
        },
        {
          id: 'apron_pocket',
          name: 'Front Patch Pocket',
          color: '#b45309',
          thicknessMm: 3.5,
          hostPieceId: 'apron_front',
          hostInternalLineId: 'apron_pocket_line',
          points: [
            { id: 'pk0', x: 78, y: 46 }, // Edge 0: Open top lip
            { id: 'pk1', x: 94, y: 46 }, // Edge 1: Right side
            { id: 'pk2', x: 94, y: 61 }, // Edge 2: Bottom
            { id: 'pk3', x: 78, y: 61 }, // Edge 3: Left side
          ],
          pinnedEdges: [],
          arrangement: 'front_torso',
          offsetX: 0,
          offsetY: 0,
          offsetZ: 2.2,
          wrapCurvature: 0.65,
          rotateY: 0,
          edgeTrims: {
            0: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 4, spi: 9 } },
            1: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 3, spi: 9 } },
            2: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 3, spi: 9 } },
            3: { topstitch: { style: 'double', color: '#fef3c7', offsetMm: 3, spi: 9 } },
          },
        },
      ],
      seams: [
        { id: 'pk_s0', pieceA: 'apron_pocket', edgeA: 1, pieceB: 'apron_front', edgeB: 0, internalLineB: 'apron_pocket_line', reversed: false, color: '#22d3ee' },
        { id: 'pk_s1', pieceA: 'apron_pocket', edgeA: 2, pieceB: 'apron_front', edgeB: 1, internalLineB: 'apron_pocket_line', reversed: false, color: '#22d3ee' },
        { id: 'pk_s2', pieceA: 'apron_pocket', edgeA: 3, pieceB: 'apron_front', edgeB: 2, internalLineB: 'apron_pocket_line', reversed: false, color: '#22d3ee' },
      ],
      buttons: [
        { id: 'rv_l', pieceId: 'apron_pocket', x: 80, y: 48, radiusMm: 4.5, style: 'brass', color: '#d4a338' },
        { id: 'rv_r', pieceId: 'apron_pocket', x: 92, y: 48, radiusMm: 4.5, style: 'brass', color: '#d4a338' },
      ],
    };
  }

  if (template === 'skirt') {
    return {
      id: `proj_skirt_${Date.now()}`,
      name: 'Custom_Pleated_Skirt',
      slot: 'bottom',
      fabric: 'silk',
      particleDistanceMm: 22,
      gravity: 1.05,
      pressure: 0.04,
      shrinkage: 0.96,
      bendMultiplier: 0.85,
      pieces: [
        {
          id: 'skirt_front',
          name: 'Front Skirt Panel',
          color: '#a3162b',
          thicknessMm: 1.8,
          points: [
            { id: 'f0', x: 16, y: 14 }, // Edge 0: Elastic Waist (pinned)
            { id: 'f1', x: 52, y: 14 },
            { id: 'f2', x: 68, y: 86 }, // Edge 1: Right side seam
            { id: 'f3', x: 0, y: 86 }, // Edge 2: Bottom hem
          ],
          pinnedEdges: [0],
          elasticEdges: { 0: { ratio: 0.72, strength: 0.85 } },
          edgeTrims: {
            2: {
              binding: { color: '#f2c94c', widthMm: 18, accentStripe: true },
              topstitch: { style: 'single', color: '#fef08a', offsetMm: 14, spi: 10 },
            },
          },
          arrangement: 'front_skirt',
          offsetX: 0,
          offsetY: 0,
          offsetZ: 1.5,
          wrapCurvature: 0.78,
          rotateY: 0,
        },
        {
          id: 'skirt_back',
          name: 'Back Skirt Panel',
          color: '#be185d',
          thicknessMm: 1.8,
          points: [
            { id: 'b0', x: 90, y: 14 }, // Edge 0: Elastic Waist (pinned)
            { id: 'b1', x: 126, y: 14 },
            { id: 'b2', x: 142, y: 86 }, // Edge 1: Side seam
            { id: 'b3', x: 74, y: 86 }, // Edge 2: Bottom hem
          ],
          pinnedEdges: [0],
          elasticEdges: { 0: { ratio: 0.72, strength: 0.85 } },
          edgeTrims: {
            2: {
              binding: { color: '#f2c94c', widthMm: 18, accentStripe: true },
              topstitch: { style: 'single', color: '#fef08a', offsetMm: 14, spi: 10 },
            },
          },
          arrangement: 'back_skirt',
          offsetX: 0,
          offsetY: 0,
          offsetZ: 1.5,
          wrapCurvature: 0.78,
          rotateY: 0,
        },
      ],
      seams: [
        { id: 's1', pieceA: 'skirt_front', edgeA: 1, pieceB: 'skirt_back', edgeB: 3, reversed: true, color: '#38bdf8' },
        { id: 's2', pieceA: 'skirt_front', edgeA: 3, pieceB: 'skirt_back', edgeB: 1, reversed: true, color: '#f59e0b' },
      ],
      buttons: [],
    };
  }

  if (template === 'cape') {
    return {
      id: `proj_cape_${Date.now()}`,
      name: 'Custom_Draped_Shawl',
      slot: 'drape',
      fabric: 'silk',
      particleDistanceMm: 24,
      gravity: 1.0,
      pressure: 0.0,
      shrinkage: 1.0,
      bendMultiplier: 0.85,
      pieces: [
        {
          id: 'shawl_main',
          name: 'Back Cape / Shawl',
          color: '#0f766e',
          thicknessMm: 1.2,
          points: [
            { id: 'c0', x: 18, y: 12 }, // Edge 0: Neck collar (pinned)
            { id: 'c1', x: 58, y: 12 },
            { id: 'c2', x: 78, y: 78 }, // Right sweep
            { id: 'c3', x: 38, y: 86, cx: 38, cy: 90 }, // Curved hem
            { id: 'c4', x: -2, y: 78 }, // Left sweep
          ],
          pinnedEdges: [0],
          edgeTrims: {
            2: { binding: { color: '#f2c94c', widthMm: 14, accentStripe: true } },
            3: { binding: { color: '#f2c94c', widthMm: 14, accentStripe: true } },
          },
          arrangement: 'back_torso',
          offsetX: 0,
          offsetY: 1.5,
          offsetZ: 2.5,
          wrapCurvature: 0.65,
          rotateY: 0,
        },
      ],
      seams: [],
      buttons: [],
    };
  }

  // Default: Real 2-Piece Front+Back Kurta or T-Shirt Block with tailored collar, sloped shoulder seams & curved armholes!
  const isKurta = template === 'kurta';
  const hemY = isKurta ? 84 : 62;
  const slitY = isKurta ? 60 : hemY;
  const halfW = isKurta ? 24 : 22.5;
  const hemHalfW = isKurta ? 27.5 : 22.5;

  const fx = 35;
  const bx = 105;

  const frontPoints: PatternPoint2D[] = [
    { id: 'f_sh_r', x: fx - 18.5, y: 13.5 }, // 0 -> 1: Right shoulder slope
    { id: 'f_nk_r', x: fx - 6.6, y: 10, cx: fx, cy: isKurta ? 18 : 19 }, // 1 -> 2: Curved Front Neckline
    { id: 'f_nk_l', x: fx + 6.6, y: 10 }, // 2 -> 3: Left shoulder slope
    { id: 'f_sh_l', x: fx + 18.5, y: 13.5, cx: fx + 19.5, cy: 25 }, // 3 -> 4: Left Armhole curve
    { id: 'f_arm_l', x: fx + halfW, y: 33 }, // 4 -> 5: Left Side Seam
    { id: 'f_slit_l', x: fx + hemHalfW, y: slitY }, // 5 -> 6: Left Slit (or straight hem)
    ...(isKurta ? [{ id: 'f_hem_l', x: fx + hemHalfW + 1.5, y: hemY }] : []),
    ...(isKurta ? [{ id: 'f_hem_r', x: fx - hemHalfW - 1.5, y: hemY }] : []),
    { id: 'f_slit_r', x: fx - hemHalfW, y: slitY },
    { id: 'f_arm_r', x: fx - halfW, y: 33, cx: fx - 19.5, cy: 25 }, // Right Armhole curve
  ];

  const backPoints: PatternPoint2D[] = [
    { id: 'b_sh_r', x: bx - 18.5, y: 13.5 }, // 0 -> 1: Shoulder slope
    { id: 'b_nk_r', x: bx - 6.6, y: 10, cx: bx, cy: 12.2 }, // 1 -> 2: Shallow Back Neckline
    { id: 'b_nk_l', x: bx + 6.6, y: 10 }, // 2 -> 3: Shoulder slope
    { id: 'b_sh_l', x: bx + 18.5, y: 13.5, cx: bx + 19.5, cy: 25 }, // 3 -> 4: Armhole
    { id: 'b_arm_l', x: bx + halfW, y: 33 }, // 4 -> 5: Side Seam
    { id: 'b_slit_l', x: bx + hemHalfW, y: slitY },
    ...(isKurta ? [{ id: 'b_hem_l', x: bx + hemHalfW + 1.5, y: hemY }] : []),
    ...(isKurta ? [{ id: 'b_hem_r', x: bx - hemHalfW - 1.5, y: hemY }] : []),
    { id: 'b_slit_r', x: bx - hemHalfW, y: slitY },
    { id: 'b_arm_r', x: bx - halfW, y: 33, cx: bx - 19.5, cy: 25 },
  ];

  const rightSideEdge = isKurta ? 8 : 6;
  const hemEdge = isKurta ? 6 : 5;
  const armRightEdge = isKurta ? 9 : 7;

  const seams: SeamLink[] = [
    { id: 'seam_sh1', pieceA: 'front', edgeA: 0, pieceB: 'back', edgeB: 2, reversed: true, color: '#38bdf8' },
    { id: 'seam_sh2', pieceA: 'front', edgeA: 2, pieceB: 'back', edgeB: 0, reversed: true, color: '#38bdf8' },
    { id: 'seam_side1', pieceA: 'front', edgeA: 4, pieceB: 'back', edgeB: rightSideEdge, reversed: true, color: '#f59e0b' },
    { id: 'seam_side2', pieceA: 'front', edgeA: rightSideEdge, pieceB: 'back', edgeB: 4, reversed: true, color: '#22c55e' },
  ];

  return {
    id: `proj_${template}_${Date.now()}`,
    name: isKurta ? 'Custom_Sewn_Kurta' : 'Custom_Sewn_TShirt',
    slot: 'top',
    fabric: 'cotton',
    particleDistanceMm: 22,
    gravity: 1.0,
    pressure: 0.0,
    shrinkage: 0.98,
    bendMultiplier: 1.0,
    pieces: [
      {
        id: 'front',
        name: 'Front Torso Panel',
        color: isKurta ? '#d97724' : '#3b82f6',
        thicknessMm: isKurta ? 2.2 : 1.8,
        points: frontPoints,
        pinnedEdges: [],
        arrangement: 'front_torso',
        offsetX: 0,
        offsetY: 0,
        offsetZ: 2.2,
        wrapCurvature: 0.44,
        rotateY: 0,
        edgeTrims: isKurta
          ? {
              1: {
                binding: { color: '#f2c94c', widthMm: 10, accentStripe: true },
                topstitch: { style: 'single', color: '#fef08a', offsetMm: 12, spi: 11 },
              },
              3: { topstitch: { style: 'single', color: '#fde68a', offsetMm: 6, spi: 10 } },
              [hemEdge]: {
                binding: { color: '#f2c94c', widthMm: 12, accentStripe: true },
                topstitch: { style: 'double', color: '#fef08a', offsetMm: 10, spi: 10 },
              },
              [armRightEdge]: { topstitch: { style: 'single', color: '#fde68a', offsetMm: 6, spi: 10 } },
            }
          : {
              [hemEdge]: { topstitch: { style: 'double', color: '#dbeafe', offsetMm: 8, spi: 11 } },
            },
        internalLines: isKurta
          ? [
              {
                id: 'kurta_placket',
                name: 'Front Placket Line',
                kind: 'stitch',
                points: [
                  { x: fx, y: 15.5 },
                  { x: fx, y: 37 },
                ],
                topstitch: { style: 'double', color: '#fef08a', offsetMm: 4, spi: 10 },
              },
            ]
          : undefined,
      },
      {
        id: 'back',
        name: 'Back Torso Panel',
        color: isKurta ? '#b45309' : '#2563eb',
        thicknessMm: isKurta ? 2.2 : 1.8,
        points: backPoints,
        pinnedEdges: [],
        arrangement: 'back_torso',
        offsetX: 0,
        offsetY: 0,
        offsetZ: 2.2,
        wrapCurvature: 0.44,
        rotateY: 0,
        edgeTrims: isKurta
          ? {
              1: { binding: { color: '#f2c94c', widthMm: 10, accentStripe: true } },
              [hemEdge]: { binding: { color: '#f2c94c', widthMm: 12, accentStripe: true } },
            }
          : undefined,
      },
    ],
    seams,
    buttons: isKurta
      ? [
          { id: 'kb_1', pieceId: 'front', x: fx, y: 21, radiusMm: 7.5, style: 'brass', color: '#d4a338' },
          { id: 'kb_2', pieceId: 'front', x: fx, y: 27, radiusMm: 7.5, style: 'brass', color: '#d4a338' },
          { id: 'kb_3', pieceId: 'front', x: fx, y: 33, radiusMm: 7.5, style: 'brass', color: '#d4a338' },
        ]
      : [],
  };
}
