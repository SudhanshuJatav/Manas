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
  | 'front_skirt'
  | 'back_skirt'
  | 'left_leg_front'
  | 'left_leg_back'
  | 'right_leg_front'
  | 'right_leg_back'
  | 'left_shoulder'
  | 'right_shoulder'
  | 'custom';

export interface PatternPoint2D {
  id: string;
  x: number; // cm on 2D drafting board
  y: number; // cm on 2D drafting board (Y down)
  /** Optional quadratic Bezier control-point offset for the edge leaving this vertex (to next vertex). */
  cx?: number; // cm offset perpendicular/free relative to edge midpoint (absolute board X)
  cy?: number; // cm absolute board Y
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
  /** 0 = flat plane, 0.5..1.0 = curved around torso/limb for clean sewing */
  wrapCurvature: number;
  /** Extra rotation around Y in degrees for custom placements */
  rotateY: number;
  /** Flip facing normal if needed */
  flipNormal?: boolean;
}

export interface SeamLink {
  id: string;
  pieceA: string;
  edgeA: number; // index of starting vertex in pieceA.points
  pieceB: string;
  edgeB: number; // index of starting vertex in pieceB.points
  reversed: boolean; // flip stitch direction if edges run opposite
  color: string;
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
  },
};

export interface ClothPatternProject {
  id: string;
  name: string;
  slot: 'top' | 'bottom' | 'drape';
  fabric: ClothFabricId;
  particleDistanceMm: number; // 16..34 mm (lower = finer folds)
  gravity: number; // 0.2..2.0
  pressure: number; // -0.5..1.5 (puffiness / inflation!)
  shrinkage: number; // 0.85..1.15 (tighten or loosen sewn fit)
  bendMultiplier: number; // 0.2..2.0
  pieces: PatternPiece2D[];
  seams: SeamLink[];
}

export interface AvatarLandmarks {
  shoulderY: number;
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
  /** Global vertex offset once merged into simulator */
  globalOffset: number;
}

export interface BuiltClothSimData {
  pieces: TriangulatedPiece[];
  positions: Float32Array; // N * 3
  restPositions: Float32Array; // N * 3
  uvs: Float32Array; // N * 2
  indices: Uint32Array; // M * 3
  pieceIdsPerVert: string[];
  structEdges: Int32Array; // E * 2
  structRest: Float32Array; // E
  bendEdges: Int32Array; // B * 2
  bendRest: Float32Array; // B
  seamPairs: Int32Array; // S * 2
  seamColors: string[]; // S
  pinIndices: Int32Array; // P
  pinTargets: Float32Array; // P * 3
  pinStrengths: Float32Array; // P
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
): { pts2D: [number, number][]; indices: Uint32Array; edgeVerts: number[][] } {
  const nCorners = piece.points.length;
  if (nCorners < 3) {
    return { pts2D: [], indices: new Uint32Array(0), edgeVerts: [] };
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

  // 2. Generate staggered hexagonal interior grid points inside the polygon
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of boundaryPts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const pts2D: [number, number][] = [...boundaryPts];
  const minClear = step * 0.56;
  const rowStep = step * 0.866;
  let rowIdx = 0;
  for (let y = minY + rowStep * 0.6; y < maxY - rowStep * 0.4; y += rowStep) {
    const xOff = (rowIdx % 2) * (step * 0.5);
    rowIdx++;
    for (let x = minX + step * 0.5 + xOff; x < maxX - step * 0.4; x += step) {
      if (!pointInPoly(x, y, boundaryPts)) continue;
      // Ensure not crowding any boundary edge
      let tooClose = false;
      for (let k = 0; k < boundaryPts.length; k++) {
        const a = boundaryPts[k];
        const b = boundaryPts[(k + 1) % boundaryPts.length];
        if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < minClear) {
          tooClose = true;
          break;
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

  return { pts2D, indices: new Uint32Array(kept), edgeVerts };
}

/**
 * Project a 2D pattern piece (in cm) into 3D space around the avatar using its Arrangement Zone!
 * Just like Marvelous Designer's Arrangement Points: flat/gently curved panels hover cleanly around
 * the avatar ready for the sewing threads to pull them together!
 */
export function arrangePieceIn3D(
  piece: PatternPiece2D,
  pts2D: [number, number][],
  lm: AvatarLandmarks
): { positions3D: Float32Array; flipWinding: boolean } {
  const n = pts2D.length;
  const out = new Float32Array(n * 3);
  if (n === 0) return { positions3D: out, flipWinding: false };

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts2D) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx2 = 0.5 * (minX + maxX);
  const cy2 = minY; // Top of pattern piece anchors to top of zone (shoulder/waist)!
  const widthM = Math.max((maxX - minX) * 0.01, 0.05);

  const offX = piece.offsetX * 0.01;
  const offY = piece.offsetY * 0.01;
  const offZ = piece.offsetZ * 0.01;
  const curv = Math.max(0, Math.min(1, piece.wrapCurvature));
  const rotRad = (piece.rotateY * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const zone = piece.arrangement;

  // Helper to project onto an arm axis (for sleeve pieces!)
  const projectSleeve = (
    sh: [number, number, number],
    el: [number, number, number],
    ha: [number, number, number],
    isFront: boolean
  ) => {
    const dx = ha[0] - sh[0];
    const dy = ha[1] - sh[1];
    const dz = ha[2] - sh[2];
    const armLen = Math.max(Math.hypot(dx, dy, dz), 0.35);
    const tx = dx / armLen, ty = dy / armLen, tz = dz / armLen; // along arm
    // Side vector roughly +Z (front)
    let sx = 0, sy = 0, sz = 1;
    // Perpendicular radial up/down around arm
    let ux = ty * sz - tz * sy;
    let uy = tz * sx - tx * sz;
    let uz = tx * sy - ty * sx;
    const ul = Math.max(Math.hypot(ux, uy, uz), 1e-5);
    ux /= ul; uy /= ul; uz /= ul;
    // Re-orthogonalize front vector
    sx = uy * tz - uz * ty;
    sy = uz * tx - ux * tz;
    sz = ux * ty - uy * tx;
    const sl = Math.max(Math.hypot(sx, sy, sz), 1e-5);
    sx /= sl; sy /= sl; sz /= sl;
    if (sz < 0) { sx = -sx; sy = -sy; sz = -sz; }

    const armRad = 0.072 + offZ;
    const zSign = isFront ? 1 : -1;

    for (let i = 0; i < n; i++) {
      const lx = (pts2D[i][0] - cx2) * 0.01; // wraps around arm
      const ly = (pts2D[i][1] - cy2) * 0.01; // down along arm from shoulder
      const frac = ly / armLen;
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

      const maxAng = Math.PI * 0.46 * (0.25 + 0.75 * curv);
      const uNorm = Math.max(-1, Math.min(1, lx / (widthM * 0.5)));
      const ang = uNorm * maxAng;
      const rad = armRad;
      const sideComp = Math.sin(ang) * rad * (curv > 0.05 ? 1 : 0) + lx * (1 - curv);
      const fwdComp = (Math.cos(ang) * rad * curv + rad * (1 - curv)) * zSign;

      out[i * 3] = ax + ux * sideComp + sx * fwdComp + offX;
      out[i * 3 + 1] = ay + uy * sideComp + sy * fwdComp + offY;
      out[i * 3 + 2] = az + uz * sideComp + sz * fwdComp;
    }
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

  // Torso / Skirt / Leg / Shoulder zones
  let anchorY = Math.max(lm.neckY + 0.018, lm.shoulderY + 0.068);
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
    const lx = (pts2D[i][0] - cx2) * 0.01; // meters horizontal
    const ly = (pts2D[i][1] - cy2) * 0.01; // meters down from top of piece

    let px: number;
    let pz: number;
    if (curv > 0.02) {
      // Gently bend panel around an elliptical cylinder of radius (baseRadX, baseRadZ)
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

    // Optional Y rotation
    const rx = px * cosR + pz * sinR;
    const rz = -px * sinR + pz * cosR;

    out[i * 3] = anchorX + rx + offX;
    out[i * 3 + 1] = anchorY - ly + offY;
    out[i * 3 + 2] = lm.centerZ + rz;
  }

  return { positions3D: out, flipWinding: piece.flipNormal ? !flipW : flipW };
}

/**
 * Compile an entire 2D Pattern Project (multiple pieces + edge-to-edge seams + pins)
 * into a ready-to-simulate 3D XPBD Cloth Sim mesh with UV atlas packing!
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

  let totalVerts = 0;
  let totalTris = 0;

  for (const piece of project.pieces) {
    const { pts2D, indices, edgeVerts } = triangulatePatternPiece2D(piece, spacingCm);
    const { positions3D, flipWinding } = arrangePieceIn3D(piece, pts2D, lm);
    const finalIdx = new Uint32Array(indices.length);
    for (let t = 0; t < indices.length; t += 3) {
      if (flipWinding) {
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

  const structEdgeList: number[] = [];
  const structRestList: number[] = [];
  const bendEdgeList: number[] = [];
  const bendRestList: number[] = [];
  const pinIdxList: number[] = [];
  const pinTargetList: number[] = [];
  const pinStrengthList: number[] = [];

  const shrink = Math.max(0.85, Math.min(1.15, project.shrinkage || 1.0));

  let triCursor = 0;
  const pieceMap = new Map<string, { piece: PatternPiece2D; tri: TriangulatedPiece }>();

  for (let pi = 0; pi < project.pieces.length; pi++) {
    const piece = project.pieces[pi];
    const tp = triPieces[pi];
    pieceMap.set(piece.id, { piece, tri: tp });
    const off = tp.globalOffset;

    positions.set(tp.positions3D, off * 3);
    restPositions.set(tp.positions3D, off * 3);
    uvs.set(tp.uvs, off * 2);
    for (let i = 0; i < tp.pts2D.length; i++) {
      pieceIdsPerVert[off + i] = piece.id;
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
          const d2d = Math.hypot(tp.pts2D[b][0] - tp.pts2D[a][0], tp.pts2D[b][1] - tp.pts2D[a][1]) * 0.01 * shrink;
          structEdgeList.push(a + off, b + off);
          structRestList.push(Math.max(d2d, 0.004));
        }
        const prevOpp = edgeToOppVert.get(key);
        if (prevOpp !== undefined && prevOpp !== opp) {
          const d2d = Math.hypot(tp.pts2D[opp][0] - tp.pts2D[prevOpp][0], tp.pts2D[opp][1] - tp.pts2D[prevOpp][1]) * 0.01 * shrink;
          bendEdgeList.push(prevOpp + off, opp + off);
          bendRestList.push(Math.max(d2d, 0.006));
        } else {
          edgeToOppVert.set(key, opp);
        }
      }
    }

    // Collect pinned/tacked edges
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
      }
    }
  }

  // Build Edge-to-Edge Seam-Sewing Pairs (supports unequal edge lengths -> real gathering/pleats!)
  const seamPairsList: number[] = [];
  const seamColors: string[] = [];
  for (const seam of project.seams) {
    const entryA = pieceMap.get(seam.pieceA);
    const entryB = pieceMap.get(seam.pieceB);
    if (!entryA || !entryB) continue;
    const chainA = entryA.tri.edgeVerts[seam.edgeA];
    const chainB = entryB.tri.edgeVerts[seam.edgeB];
    if (!chainA || !chainB || chainA.length < 2 || chainB.length < 2) continue;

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
        seamColors.push(seam.color);
      }
    }
  }

  return {
    pieces: triPieces,
    positions,
    restPositions,
    uvs,
    indices,
    pieceIdsPerVert,
    structEdges: new Int32Array(structEdgeList),
    structRest: new Float32Array(structRestList),
    bendEdges: new Int32Array(bendEdgeList),
    bendRest: new Float32Array(bendRestList),
    seamPairs: new Int32Array(seamPairsList),
    seamColors,
    pinIndices: new Int32Array(pinIdxList),
    pinTargets: new Float32Array(pinTargetList),
    pinStrengths: new Float32Array(pinStrengthList),
  };
}

// --- Editable Starter 2D Pattern Templates (User can reshape, cut, add pieces, re-sew freely!) ---

export function createStarterPatternProject(
  template: 'blank' | 'kurta' | 'tshirt' | 'skirt' | 'apron' | 'cape'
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
      pieces: [],
      seams: [],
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
        },
      ],
      seams: [],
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
          points: [
            { id: 'f0', x: 16, y: 14 }, // Edge 0: Waist (pinned)
            { id: 'f1', x: 52, y: 14 },
            { id: 'f2', x: 68, y: 86 }, // Edge 1: Right side seam
            { id: 'f3', x: 0, y: 86 }, // Edge 2: Bottom hem
          ],
          pinnedEdges: [0],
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
          points: [
            { id: 'b0', x: 90, y: 14 }, // Edge 0: Waist (pinned)
            { id: 'b1', x: 126, y: 14 },
            { id: 'b2', x: 142, y: 86 }, // Edge 1: Side seam
            { id: 'b3', x: 74, y: 86 }, // Edge 2: Bottom hem
          ],
          pinnedEdges: [0],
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
          points: [
            { id: 'c0', x: 18, y: 12 }, // Edge 0: Neck collar (pinned)
            { id: 'c1', x: 58, y: 12 },
            { id: 'c2', x: 78, y: 78 }, // Right sweep
            { id: 'c3', x: 38, y: 86, cx: 38, cy: 90 }, // Curved hem
            { id: 'c4', x: -2, y: 78 }, // Left sweep
          ],
          pinnedEdges: [0],
          arrangement: 'back_torso',
          offsetX: 0,
          offsetY: 1.5,
          offsetZ: 2.5,
          wrapCurvature: 0.65,
          rotateY: 0,
        },
      ],
      seams: [],
    };
  }

  // Default: Real 2-Piece Front+Back Kurta or T-Shirt Block with tailored collar, sloped shoulder seams & curved armholes!
  const isKurta = template === 'kurta';
  const hemY = isKurta ? 84 : 62;
  const slitY = isKurta ? 60 : hemY;
  const halfW = isKurta ? 24 : 22.5;
  const hemHalfW = isKurta ? 27.5 : 22.5;

  // Front piece centered around x = 35
  const fx = 35;
  // Back piece centered around x = 105
  const bx = 105;

  const frontPoints: PatternPoint2D[] = [
    { id: 'f_sh_r', x: fx - 18.5, y: 13.5 }, // 0 -> 1: Right shoulder slope
    { id: 'f_nk_r', x: fx - 6.6, y: 10, cx: fx, cy: isKurta ? 18 : 19 }, // 1 -> 2: Curved Front Neckline (13.2cm tailored collar!)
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

  // Edge indices differ slightly between 8-point T-shirt and 10-point Kurta (with side slits)
  const rightSideEdge = isKurta ? 8 : 6;
  const seams: SeamLink[] = [
    // Shoulder seams (Front Right <-> Back Left because Back is mirrored in 3D!)
    { id: 'seam_sh1', pieceA: 'front', edgeA: 0, pieceB: 'back', edgeB: 2, reversed: true, color: '#38bdf8' },
    { id: 'seam_sh2', pieceA: 'front', edgeA: 2, pieceB: 'back', edgeB: 0, reversed: true, color: '#38bdf8' },
    // Side seams (Front Left <-> Back Right, Front Right <-> Back Left)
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
        points: frontPoints,
        pinnedEdges: [],
        arrangement: 'front_torso',
        offsetX: 0,
        offsetY: 0,
        offsetZ: 2.2,
        wrapCurvature: 0.44,
        rotateY: 0,
      },
      {
        id: 'back',
        name: 'Back Torso Panel',
        color: isKurta ? '#b45309' : '#2563eb',
        points: backPoints,
        pinnedEdges: [],
        arrangement: 'back_torso',
        offsetX: 0,
        offsetY: 0,
        offsetZ: 2.2,
        wrapCurvature: 0.44,
        rotateY: 0,
      },
    ],
    seams,
  };
}
