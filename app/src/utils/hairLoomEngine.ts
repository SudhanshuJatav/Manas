/**
 * Manas Hair Loom — Real-Time 3D Manual Hair & Beard Sculpting Engine.
 *
 * Designed to replace complex node graphs with an effortless indie-game workflow:
 *  - Draw guide locks directly on the 3D head or jaw (with automatic skull/face snap & collision!)
 *  - 6 intuitive groom brushes: Add, Comb, Cut, Puff, Pinch, Smooth + Tie Pin (Ponytail / Juda Bun / 3-Strand Braid)
 *  - Non-destructive modifier stack: Interpolate Children, Clump, Curl/Wave, Frizz, Profile Width/Taper, Gravity
 *  - Instant toggle between BOTH 'stylized_locks' (volumetric 3D locks) and 'alpha_cards' (curved layered cards)
 *  - Built-in editable starter guides for Indian & everyday hair + beards!
 */

export type HairLoomLayer = 'hair' | 'beard' | 'eyebrows';
export type HairGeometryMode = 'stylized_locks' | 'alpha_cards';
export type HairBrushTool = 'orbit' | 'mask' | 'mask_erase' | 'add' | 'comb' | 'cut' | 'puff' | 'pinch' | 'smooth' | 'tie_pin';
export type HairPinStyle = 'ponytail' | 'bun' | 'braid';

export type Vec3 = [number, number, number];

export interface HairMaskPoint {
  id: string;
  layer: HairLoomLayer;
  /** Root anchor position in normalized head-local space */
  pos: Vec3;
  /** Outward surface normal at root */
  normal: Vec3;
  /** Stamp/mask brush radius in head-local units */
  radius: number;
}

export interface HeadFrame {
  skullCenter: Vec3;
  rx: number;
  ry: number;
  rz: number;
  eyeY: number;
  mouthY: number;
  chinY: number;
  jawZ: number;
  neckY: number;
  shoulderY: number;
  /** Real subsampled morphed head/face vertices & outward normals (world meters) for millimeter-accurate collision! */
  surfacePts?: Float32Array;
  surfaceNrms?: Float32Array;
}

export interface HairGuideStrand {
  id: string;
  layer: HairLoomLayer;
  /** Control points stored in head-relative coordinates (offset from skullCenter, normalized by rx) */
  points: Vec3[];
  width: number; // width multiplier (default 1.0)
  thickness: number; // depth multiplier (default 1.0)
  taper: number; // tip pinch 0.05..1.0
  lane: number; // 0..3 atlas card lane
  seed: number;
}

export interface HairTiePin {
  id: string;
  style: HairPinStyle;
  /** Position in head-relative normalized coordinates */
  position: Vec3;
  radius: number; // gather radius (normalized, ~0.85..2.0)
  length: number; // tail / braid length (normalized, ~1.4..4.5)
  volume: number; // bun/tail thickness (0.5..1.8)
  twist: number; // braid/coil twist (0.5..2.0)
}

export interface HairLoomModifiers {
  childDensity: number; // 0..4 interpolated children per guide
  clumpStrength: number; // 0..1 pull child tips toward parent guide
  curlAmp: number; // 0..1 wave/curl amplitude
  curlFreq: number; // 0.5..5.0 wave frequency
  frizz: number; // 0..1 organic strand noise
  widthScale: number; // 0.4..2.2 overall lock/card width
  tipTaper: number; // 0.05..1.0 tip sharpness
  gravity: number; // 0..1 downward drape
  rootColor: string;
  midColor: string;
  tipColor: string;
  graying: number; // 0..1
  oiledSheen: number; // 0..1
  includeScalpCap: boolean;
}

export interface HairLoomProject {
  name: string;
  activeLayer: HairLoomLayer;
  geometryMode: HairGeometryMode;
  mirrorX: boolean;
  strands: HairGuideStrand[];
  pins: HairTiePin[];
  maskPoints?: HairMaskPoint[];
  modifiers: HairLoomModifiers;
  beardModifiers: HairLoomModifiers;
  eyebrowsModifiers?: HairLoomModifiers;
}

export interface BuiltHairMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  triangleCount: number;
  vertexCount: number;
}

export const DEFAULT_HEAD_FRAME: HeadFrame = {
  skullCenter: [0, 1.635, 0.004],
  rx: 0.086,
  ry: 0.104,
  rz: 0.102,
  eyeY: 1.615,
  mouthY: 1.552,
  chinY: 1.515,
  jawZ: 0.095,
  neckY: 1.505,
  shoulderY: 1.405,
};

export const DEFAULT_HAIR_MODIFIERS: HairLoomModifiers = {
  childDensity: 2,
  clumpStrength: 0.48,
  curlAmp: 0.12,
  curlFreq: 2.2,
  frizz: 0.14,
  widthScale: 1.05,
  tipTaper: 0.78,
  gravity: 0.18,
  rootColor: '#14100e',
  midColor: '#1f1713',
  tipColor: '#2c2019',
  graying: 0.0,
  oiledSheen: 0.28,
  includeScalpCap: true,
};

export const DEFAULT_BEARD_MODIFIERS: HairLoomModifiers = {
  childDensity: 2,
  clumpStrength: 0.55,
  curlAmp: 0.08,
  curlFreq: 2.6,
  frizz: 0.16,
  widthScale: 0.85,
  tipTaper: 0.82,
  gravity: 0.12,
  rootColor: '#15110f',
  midColor: '#1c1613',
  tipColor: '#241c18',
  graying: 0.0,
  oiledSheen: 0.18,
  includeScalpCap: false,
};

export const DEFAULT_EYEBROWS_MODIFIERS: HairLoomModifiers = {
  childDensity: 2,
  clumpStrength: 0.72,
  curlAmp: 0.02,
  curlFreq: 1.5,
  frizz: 0.08,
  widthScale: 0.62,
  tipTaper: 0.85,
  gravity: 0.0,
  rootColor: '#14100e',
  midColor: '#1b1512',
  tipColor: '#231b16',
  graying: 0.0,
  oiledSheen: 0.12,
  includeScalpCap: false,
};

function vAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function vSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function vScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function vLen(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
function vNorm(a: Vec3): Vec3 {
  const l = vLen(a);
  return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
function vCross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Convert world position (meters) -> normalized head-local space. */
export function worldToHeadLocal(p: Vec3, frame: HeadFrame): Vec3 {
  const inv = 1 / Math.max(frame.rx, 0.055);
  return [
    (p[0] - frame.skullCenter[0]) * inv,
    (p[1] - frame.skullCenter[1]) * inv,
    (p[2] - frame.skullCenter[2]) * inv,
  ];
}

/** Convert normalized head-local point -> world meters. */
export function headLocalToWorld(p: Vec3, frame: HeadFrame): Vec3 {
  return [
    frame.skullCenter[0] + p[0] * frame.rx,
    frame.skullCenter[1] + p[1] * frame.rx,
    frame.skullCenter[2] + p[2] * frame.rx,
  ];
}

/** Push any normalized head-local point safely outside the REAL morphed skull, face, jaw, and neck (zero visible air gap!). */
export function enforceHeadCollisionLocal(p: Vec3, frame: HeadFrame, layer: HairLoomLayer, margin = 0.028): Vec3 {
  let [x, y, z] = p;
  const ey = frame.ry / Math.max(frame.rx, 0.055);
  const ez = frame.rz / Math.max(frame.rx, 0.055);

  // 1. Real morphed head/face surface collision (millimeter-accurate tight hug!)
  if (frame.surfacePts && frame.surfaceNrms && frame.surfacePts.length >= 30) {
    const pw = headLocalToWorld([x, y, z], frame);
    const pts = frame.surfacePts;
    const nrms = frame.surfaceNrms;
    let bestIdx = -1;
    let bestD2 = Infinity;
    for (let i = 0; i < pts.length; i += 3) {
      const dx = pw[0] - pts[i];
      const dy = pw[1] - pts[i + 1];
      const dz = pw[2] - pts[i + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestD2 < 0.065 * 0.065) {
      const sx = pts[bestIdx], sy = pts[bestIdx + 1], sz = pts[bestIdx + 2];
      const nx = nrms[bestIdx], ny = nrms[bestIdx + 1], nz = nrms[bestIdx + 2];
      const sd = (pw[0] - sx) * nx + (pw[1] - sy) * ny + (pw[2] - sz) * nz;
      const minClearM = layer === 'eyebrows' ? 0.0020 : layer === 'beard' ? 0.0024 : Math.max(0.0044, margin * frame.rx * 0.56);
      if (sd < minClearM) {
        const push = minClearM - sd;
        const pushedWorld: Vec3 = [pw[0] + nx * push, pw[1] + ny * push, pw[2] + nz * push];
        return worldToHeadLocal(pushedWorld, frame);
      }
      return [x, y, z];
    }
  }

  // 2. Fallback analytic ellipsoid (only when surfacePts unavailable)
  if (layer === 'hair') {
    const nx = x / (1.0 + margin);
    const ny = (y - 0.04) / (ey + margin);
    const nz = z / (ez + margin);
    const d = Math.hypot(nx, ny, nz);
    if (d < 1.0 && d > 1e-4) {
      const s = 1.0 / d;
      x *= s;
      y = 0.04 + (y - 0.04) * s;
      z *= s;
    }
    const neckLocalY = (frame.neckY - frame.skullCenter[1]) / frame.rx;
    if (y < neckLocalY + 0.15) {
      const nr = Math.hypot(x, z + 0.12);
      if (nr < 0.72 && nr > 1e-4) {
        const s = 0.72 / nr;
        x *= s;
        z = -0.12 + (z + 0.12) * s;
      }
    }
  } else {
    const jawCy = -1.15;
    const jawCz = 0.25;
    const d = Math.hypot(x / 0.92, (y - jawCy) / 0.76, (z - jawCz) / 1.10);
    if (d < 1.0 && d > 1e-4) {
      const s = 1.0 / d;
      x *= s;
      y = jawCy + (y - jawCy) * s;
      z = jawCz + (z - jawCz) * s;
    }
  }

  return [x, y, z];
}

/** Hug a world point smoothly onto the real morphed exterior skin surface at an exact millimeter offset using local tangent-plane projection (zero sparse-vertex jumps!). */
function snapWorldToSurface(pw: Vec3, frame: HeadFrame, offsetM: number): Vec3 {
  if (!frame.surfacePts || !frame.surfaceNrms || frame.surfacePts.length < 30) return pw;
  const pts = frame.surfacePts;
  const nrms = frame.surfaceNrms;
  // Direction from vertical head spine to target point so front-face points always prefer front-facing skin!
  const spineX = frame.skullCenter[0];
  const spineZ = frame.skullCenter[2];
  const spineY = Math.min(frame.skullCenter[1], Math.max(pw[1], frame.skullCenter[1] - frame.ry * 1.35));
  const rx = pw[0] - spineX;
  const ry = pw[1] - spineY;
  const rz = pw[2] - spineZ;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const dirX = rx / rLen;
  const dirY = ry / rLen;
  const dirZ = rz / rLen;

  let bestIdx = -1;
  let bestScore = Infinity;
  let wSum = 0;
  let sdSum = 0;
  let nxSum = 0;
  let nySum = 0;
  let nzSum = 0;

  for (let i = 0; i < pts.length; i += 3) {
    const dx = pw[0] - pts[i];
    const dy = pw[1] - pts[i + 1];
    const dz = pw[2] - pts[i + 2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 0.095 * 0.095) continue;
    const nx = nrms[i], ny = nrms[i + 1], nz = nrms[i + 2];
    const align = dirX * nx + dirY * ny + dirZ * nz;
    if (align < 0.08) continue;

    const score = d2 + (1 - align) * 0.00045;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }

    // Smoothly blend all local exterior skin tangent planes within 3.2cm
    if (d2 < 0.032 * 0.032) {
      const w = (align * align) / (d2 + 0.000036);
      const sd = dx * nx + dy * ny + dz * nz;
      wSum += w;
      sdSum += w * sd;
      nxSum += w * nx;
      nySum += w * ny;
      nzSum += w * nz;
    }
  }

  if (wSum > 1e-6) {
    const avgSd = sdSum / wSum;
    const nLen = Math.hypot(nxSum, nySum, nzSum) || 1;
    const nx = nxSum / nLen;
    const ny = nySum / nLen;
    const nz = nzSum / nLen;
    const delta = clamp(offsetM - avgSd, -0.045, 0.045);
    return [pw[0] + nx * delta, pw[1] + ny * delta, pw[2] + nz * delta];
  }

  if (bestIdx >= 0) {
    const nx = nrms[bestIdx], ny = nrms[bestIdx + 1], nz = nrms[bestIdx + 2];
    const sd = (pw[0] - pts[bestIdx]) * nx + (pw[1] - pts[bestIdx + 1]) * ny + (pw[2] - pts[bestIdx + 2]) * nz;
    const delta = clamp(offsetM - sd, -0.045, 0.045);
    return [pw[0] + nx * delta, pw[1] + ny * delta, pw[2] + nz * delta];
  }
  return pw;
}

/** Resample a 3D polyline evenly to `targetCount` points so brush edits & curves stay buttery smooth. */
export function resamplePolyline(pts: Vec3[], targetCount: number): Vec3[] {
  if (pts.length <= 1) return pts.slice();
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + vLen(vSub(pts[i], pts[i - 1])));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-5) {
    return Array.from({ length: targetCount }, () => [...pts[0]] as Vec3);
  }
  const out: Vec3[] = [];
  for (let k = 0; k < targetCount; k++) {
    const dist = (k / (targetCount - 1)) * total;
    let idx = 0;
    while (idx < cum.length - 2 && cum[idx + 1] < dist) idx++;
    const segLen = Math.max(cum[idx + 1] - cum[idx], 1e-6);
    const t = clamp((dist - cum[idx]) / segLen, 0, 1);
    const a = pts[idx];
    const b = pts[idx + 1];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** Preserve segment lengths along a strand from its pinned root (0) to its tip. */
function restoreStrandLengths(pts: Vec3[], origLengths: number[]): Vec3[] {
  if (pts.length < 2) return pts;
  const out: Vec3[] = [[...pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[i - 1];
    const dir = vSub(pts[i], prev);
    const len = vLen(dir);
    const target = origLengths[i - 1] ?? 0.14;
    if (len > 1e-6) {
      out.push(vAdd(prev, vScale(dir, target / len)));
    } else {
      out.push([prev[0], prev[1] - target, prev[2]]);
    }
  }
  return out;
}

/** Mirror a guide strand across the X=0 plane. */
export function mirrorStrandX(strand: HairGuideStrand, newId: string): HairGuideStrand {
  return {
    ...strand,
    id: newId,
    points: strand.points.map(([x, y, z]) => [-x, y, z]),
    seed: strand.seed + 7919,
  };
}

/**
 * Apply a 3D groom brush stroke in head-local space to strands of the active layer.
 * Supports: 'comb', 'cut', 'puff', 'pinch', 'smooth'.
 */
export function applyGroomBrush(
  strands: HairGuideStrand[],
  layer: HairLoomLayer,
  tool: HairBrushTool,
  centerLocal: Vec3,
  dragDeltaLocal: Vec3,
  brushRadiusLocal: number,
  strength: number,
  frame: HeadFrame,
  mirrorX: boolean
): HairGuideStrand[] {
  if (tool === 'orbit' || tool === 'add' || tool === 'tie_pin') return strands;

  const centers: { c: Vec3; d: Vec3 }[] = [{ c: centerLocal, d: dragDeltaLocal }];
  if (mirrorX && Math.abs(centerLocal[0]) > 0.04) {
    centers.push({
      c: [-centerLocal[0], centerLocal[1], centerLocal[2]],
      d: [-dragDeltaLocal[0], dragDeltaLocal[1], dragDeltaLocal[2]],
    });
  }

  const next: HairGuideStrand[] = [];
  for (const s of strands) {
    if (s.layer !== layer || s.points.length < 2) {
      next.push(s);
      continue;
    }

    const origLens = s.points.slice(1).map((p, i) => vLen(vSub(p, s.points[i])));
    let pts = s.points.map((p) => [...p] as Vec3);
    let width = s.width;
    let taper = s.taper;
    let cutIdx = -1;

    for (const { c, d } of centers) {
      if (tool === 'cut') {
        for (let i = 1; i < pts.length; i++) {
          if (vLen(vSub(pts[i], c)) < brushRadiusLocal * 0.85) {
            cutIdx = cutIdx === -1 ? i : Math.min(cutIdx, i);
            break;
          }
        }
        continue;
      }

      for (let i = 1; i < pts.length; i++) {
        const dist = vLen(vSub(pts[i], c));
        if (dist >= brushRadiusLocal) continue;
        const falloff = Math.pow(1 - dist / brushRadiusLocal, 1.5) * strength;
        const rootWeight = clamp(i / Math.max(1, pts.length - 1), 0.15, 1.0);

        if (tool === 'comb') {
          pts[i] = vAdd(pts[i], vScale(d, falloff * 1.15 * rootWeight));
        } else if (tool === 'puff') {
          const outDir = vNorm(vSub(pts[i], [0, layer === 'beard' ? -1.35 : 0.0, 0]));
          pts[i] = vAdd(pts[i], vScale(outDir, falloff * 0.095 * rootWeight));
          width = clamp(width + falloff * 0.02, 0.35, 2.4);
        } else if (tool === 'pinch') {
          const toCenter = vSub(c, pts[i]);
          pts[i] = vAdd(pts[i], vScale(toCenter, falloff * 0.24 * rootWeight));
          taper = clamp(taper + falloff * 0.06, 0.1, 0.98);
          width = clamp(width - falloff * 0.025, 0.3, 2.2);
        } else if (tool === 'smooth' && i < pts.length - 1) {
          const avg: Vec3 = [
            (pts[i - 1][0] + pts[i + 1][0]) * 0.5,
            (pts[i - 1][1] + pts[i + 1][1]) * 0.5,
            (pts[i - 1][2] + pts[i + 1][2]) * 0.5,
          ];
          pts[i] = vAdd(pts[i], vScale(vSub(avg, pts[i]), falloff * 0.55));
        }
      }
    }

    if (tool === 'cut' && cutIdx !== -1) {
      if (cutIdx <= 1) {
        // Strand was cut all the way at root — delete it cleanly!
        continue;
      }
      pts = resamplePolyline(pts.slice(0, cutIdx + 1), Math.max(4, Math.min(8, cutIdx + 1)));
      next.push({ ...s, points: pts });
      continue;
    }

    if (tool === 'comb' || tool === 'smooth') {
      pts = restoreStrandLengths(pts, origLens);
    }

    // Re-enforce skull/face clearance so brushed strands never poke inside the head!
    for (let i = 1; i < pts.length; i++) {
      pts[i] = enforceHeadCollisionLocal(pts[i], frame, layer, layer === 'beard' ? 0.035 : 0.055);
    }

    next.push({ ...s, points: pts, width, taper });
  }
  return next;
}

/** Generate a clean spherical scalp point in normalized head-local coords from azimuth (0=front +Z) & elevation (0=brow..1=crown). */
function scalpPt(azRad: number, elev: number, rScale = 1.07, ey = 1.21, ez = 1.18): Vec3 {
  const phi = (1 - elev) * Math.PI * 0.52; // 0 at crown, ~pi/2 at brow/nape
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  return [
    Math.sin(azRad) * sinP * rScale,
    0.04 + cosP * ey * rScale,
    Math.cos(azRad) * sinP * ez * rScale,
  ];
}

/** Generate an anatomical hair strand starting on the scalp and flowing smoothly around the head & down. */
function makeScalpStrand(
  id: string,
  azStart: number,
  elevStart: number,
  azEnd: number,
  dropY: number,
  lift: number,
  width: number,
  lane: number,
  seed: number,
  segments = 7
): HairGuideStrand {
  const pts: Vec3[] = [];
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const az = azStart + (azEnd - azStart) * t;
    const archLift = Math.sin(t * Math.PI) * lift * 0.65;
    const r = 1.012 + archLift + t * 0.035;
    const elev = elevStart * (1 - t * 0.85);
    const base = scalpPt(az, clamp(elev, -0.35, 1.0), r);
    // Smooth gravity drop below ear/nape level
    const yDrop = Math.pow(t, 1.45) * dropY;
    pts.push([base[0], base[1] - yDrop, base[2]]);
  }
  return { id, layer: 'hair', points: pts, width, thickness: 1.0, taper: 0.78, lane, seed };
}

/** Generate an anatomical face-hugging beard/mustache guide strand calibrated to exact measured upper-lip (-0.92) & chin (-1.60) anatomy. */
function makeBeardStrand(
  id: string,
  azStart: number,
  yStart: number,
  azEnd: number,
  yEnd: number,
  outPush: number,
  width: number,
  lane: number,
  seed: number,
  segments = 6
): HairGuideStrand {
  const pts: Vec3[] = [];
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const az = azStart + (azEnd - azStart) * t;
    const y = yStart + (yEnd - yStart) * t;
    // Lower jaw & chin profile tapers gently inward from cheek (-0.85) down to chin tip (-1.62)
    // Placed slightly forward of measured frontZ (+1.28 * rx) so exterior snapping always locks onto outer skin!
    const jawDrop = Math.max(0, -0.88 - y);
    const chinTaper = clamp(1.0 - jawDrop * 0.22, 0.68, 1.0);
    const rx = (1.02 + outPush * (0.4 + 0.6 * Math.sin(t * Math.PI * 0.85))) * chinTaper;
    const rz = (1.16 + outPush * (0.55 + 0.45 * t)) * chinTaper;
    const x = Math.sin(az) * rx;
    const z = 0.24 + Math.cos(az) * rz;
    pts.push([x, y, z]);
  }
  return { id, layer: 'beard', points: pts, width, thickness: 0.9, taper: 0.76, lane, seed };
}

export interface HairStarterPreset {
  id: string;
  label: string;
  layer: HairLoomLayer;
  description: string;
  build: () => {
    strands: HairGuideStrand[];
    pins: HairTiePin[];
    modifiersPatch?: Partial<HairLoomModifiers>;
  };
}

export const HAIR_LOOM_STARTERS: HairStarterPreset[] = [
  {
    id: 'side_part',
    label: 'Classic Side Part',
    layer: 'hair',
    description: 'Clean everyday Indian men’s side-parted crop',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let row = 0; row < 5; row++) {
        const elev = 0.62 + (row / 4) * 0.34;
        strands.push(
          makeScalpStrand(`sp_top_${n}`, -0.32 - row * 0.08, elev, 0.78 + row * 0.14, 0.12 + row * 0.04, 0.16, 1.15, n % 4, 100 + n)
        );
        n++;
      }
      for (let i = 0; i < 4; i++) {
        const az = -0.58 - i * 0.42;
        strands.push(makeScalpStrand(`sp_l_${n}`, az, 0.56, az - 0.18, 0.38, 0.06, 1.0, n % 4, 200 + n));
        n++;
      }
      for (let i = 0; i < 7; i++) {
        const az = 1.05 + (i / 6) * (Math.PI * 1.42);
        strands.push(makeScalpStrand(`sp_b_${n}`, az, 0.55 + (i % 2) * 0.16, az, 0.48, 0.07, 1.05, n % 4, 300 + n));
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, curlAmp: 0.08, frizz: 0.12, widthScale: 1.15, gravity: 0.12, includeScalpCap: true },
      };
    },
  },
  {
    id: 'messy_curly',
    label: 'Messy Curly Crown',
    layer: 'hair',
    description: 'Bouncy textured waves & curls on top with clean sides',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let i = 0; i < 16; i++) {
        const az = (i / 16) * Math.PI * 2 - Math.PI;
        const isFront = Math.abs(az) < 1.15;
        const elev = isFront ? 0.58 + (i % 3) * 0.14 : 0.48 + (i % 3) * 0.16;
        const drop = isFront ? 0.44 : 0.58;
        strands.push(
          makeScalpStrand(`mc_${n}`, az, elev, az + (i % 2 === 0 ? 0.24 : -0.24), drop, 0.24, 1.0, n % 4, 400 + n)
        );
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 3, curlAmp: 0.52, curlFreq: 3.4, frizz: 0.34, widthScale: 0.95, gravity: 0.18, includeScalpCap: true },
      };
    },
  },
  {
    id: 'oiled_middle',
    label: 'Oiled Middle Part',
    layer: 'hair',
    description: 'Sleek center-parted combed locks with subtle sheen',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const az0 = side * (0.08 + i * 0.16);
          const az1 = side * (0.52 + i * 0.36);
          strands.push(makeScalpStrand(`om_${n}`, az0, 0.88 - i * 0.04, az1, 0.48 + i * 0.05, 0.11, 1.15, n % 4, 500 + n));
          n++;
        }
      }
      for (let i = 0; i < 5; i++) {
        const az = Math.PI - 0.85 + (i / 4) * 1.7;
        strands.push(makeScalpStrand(`omb_${n}`, az, 0.65, az, 0.56, 0.06, 1.15, n % 4, 560 + n));
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, curlAmp: 0.06, frizz: 0.06, oiledSheen: 0.72, widthScale: 1.18, gravity: 0.22, includeScalpCap: true },
      };
    },
  },
  {
    id: 'receding_elder',
    label: 'Receding Elder Crown',
    layer: 'hair',
    description: 'Mature hairline with side & back volume for older NPCs',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let i = 0; i < 12; i++) {
        const t = i / 11;
        const az = 0.78 + t * (Math.PI * 2 - 1.56);
        strands.push(makeScalpStrand(`re_${n}`, az, 0.46 + (i % 2) * 0.14, az, 0.44, 0.06, 0.95, n % 4, 620 + n));
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, curlAmp: 0.1, frizz: 0.18, graying: 0.45, widthScale: 1.0, gravity: 0.15, includeScalpCap: false },
      };
    },
  },
  {
    id: 'layered_bob',
    label: 'Layered Medium Bob',
    layer: 'hair',
    description: 'Chin-length framed locks with soft side bangs',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        strands.push(makeScalpStrand(`lb_f_${n}`, side * 0.16, 0.78, side * 0.72, 0.95, 0.14, 1.1, n % 4, 700 + n));
        n++;
      }
      for (let i = 0; i < 14; i++) {
        const az = 0.45 + (i / 13) * (Math.PI * 2 - 0.90);
        strands.push(makeScalpStrand(`lb_${n}`, az, 0.74 - (i % 2) * 0.14, az, 1.38, 0.12, 1.25, n % 4, 730 + n));
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 3, curlAmp: 0.14, frizz: 0.1, widthScale: 1.18, gravity: 0.35, includeScalpCap: true },
      };
    },
  },
  {
    id: 'long_flowing',
    label: 'Long Flowing Waves',
    layer: 'hair',
    description: 'Shoulder-to-back flowing layered locks with natural wave',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        strands.push(makeScalpStrand(`lf_f_${n}`, side * 0.15, 0.80, side * 0.85, 1.45, 0.14, 1.1, n % 4, 800 + n));
        n++;
      }
      for (let i = 0; i < 14; i++) {
        const az = 0.55 + (i / 13) * (Math.PI * 2 - 1.1);
        const isBack = Math.abs(az - Math.PI) < 1.2;
        strands.push(makeScalpStrand(`lf_${n}`, az, 0.82 - (i % 2) * 0.16, az, isBack ? 2.85 : 2.15, 0.12, 1.3, n % 4, 820 + n, 9));
        n++;
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 3, curlAmp: 0.24, curlFreq: 2.4, frizz: 0.12, widthScale: 1.22, gravity: 0.45, includeScalpCap: true },
      };
    },
  },
  {
    id: 'ponytail_pin',
    label: 'Swinging Ponytail',
    layer: 'hair',
    description: 'Pulled back into a live Tie Pin ponytail — drag or restyle!',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let i = 0; i < 14; i++) {
        const az = -Math.PI + (i / 14) * Math.PI * 2;
        strands.push(makeScalpStrand(`pt_${n}`, az, 0.55 + (i % 2) * 0.22, Math.PI, 0.45, 0.06, 1.15, n % 4, 900 + n));
        n++;
      }
      return {
        strands,
        pins: [
          { id: 'pin_ponytail', style: 'ponytail', position: [0, 0.18, -1.26], radius: 2.2, length: 2.75, volume: 1.05, twist: 0.8 },
        ],
        modifiersPatch: { childDensity: 2, curlAmp: 0.16, frizz: 0.1, widthScale: 1.12, gravity: 0.32, includeScalpCap: true },
      };
    },
  },
  {
    id: 'juda_bun_pin',
    label: 'Low Juda Bun',
    layer: 'hair',
    description: 'Traditional Indian swept-back coiled Juda bun with Tie Pin',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let i = 0; i < 14; i++) {
        const az = -Math.PI + (i / 14) * Math.PI * 2;
        strands.push(makeScalpStrand(`jb_${n}`, az, 0.56 + (i % 2) * 0.2, Math.PI, 0.4, 0.05, 1.15, n % 4, 960 + n));
        n++;
      }
      return {
        strands,
        pins: [
          { id: 'pin_bun', style: 'bun', position: [0, -0.14, -1.24], radius: 2.2, length: 1.5, volume: 1.15, twist: 1.3 },
        ],
        modifiersPatch: { childDensity: 2, curlAmp: 0.05, frizz: 0.06, oiledSheen: 0.52, widthScale: 1.12, gravity: 0.12, includeScalpCap: true },
      };
    },
  },
  {
    id: 'long_braid_pin',
    label: 'Long Braid (Choti)',
    layer: 'hair',
    description: 'Classic Indian 3-strand interlocking Choti braid with Tie Pin',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (let i = 0; i < 14; i++) {
        const az = -Math.PI + (i / 14) * Math.PI * 2;
        strands.push(makeScalpStrand(`br_${n}`, az, 0.58 + (i % 2) * 0.2, Math.PI, 0.42, 0.05, 1.15, n % 4, 1020 + n));
        n++;
      }
      return {
        strands,
        pins: [
          { id: 'pin_braid', style: 'braid', position: [0, -0.22, -1.20], radius: 2.2, length: 3.65, volume: 1.0, twist: 1.35 },
        ],
        modifiersPatch: { childDensity: 2, curlAmp: 0.05, frizz: 0.08, oiledSheen: 0.46, widthScale: 1.12, gravity: 0.22, includeScalpCap: true },
      };
    },
  },
  {
    id: 'blank_hair',
    label: 'Start Blank (Empty)',
    layer: 'hair',
    description: 'Empty scalp — paint every lock manually with Add brush',
    build: () => ({ strands: [], pins: [], modifiersPatch: { includeScalpCap: false } }),
  },
];

export const BEARD_LOOM_STARTERS: HairStarterPreset[] = [
  {
    id: 'handlebar_mustache',
    label: 'Handlebar Mustache',
    layer: 'beard',
    description: 'Classic Indian sculpted mustache sitting cleanly on the upper lip with upturned curled tips',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        const pts: Vec3[] = [
          [side * 0.02, -1.16, 1.38],
          [side * 0.14, -1.18, 1.35],
          [side * 0.28, -1.23, 1.28],
          [side * 0.42, -1.26, 1.18],
          [side * 0.52, -1.19, 1.12],
          [side * 0.56, -1.10, 1.10],
        ];
        strands.push({ id: `hm_${n++}`, layer: 'beard', points: pts, width: 1.05, thickness: 0.9, taper: 0.9, lane: 0, seed: 2001 + n });
        strands.push({
          id: `hm_${n++}`,
          layer: 'beard',
          points: pts.map(([x, y, z], i) => [x, y - 0.045, z - 0.008 * (i > 3 ? 1 : 0)]),
          width: 0.9,
          thickness: 0.78,
          taper: 0.86,
          lane: 1,
          seed: 2010 + n,
        });
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.78, curlAmp: 0.03, frizz: 0.06, widthScale: 0.88, gravity: 0.02 },
      };
    },
  },
  {
    id: 'neat_goatee',
    label: 'Neat Goatee',
    layer: 'beard',
    description: 'Sculpted mustache + contoured chin beard (jaw-synced)',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        strands.push(makeBeardStrand(`gt_m_${n}`, side * 0.02, -1.16, side * 0.34, -1.30, 0.04, 0.96, 0, 2100 + n));
        n++;
        strands.push(makeBeardStrand(`gt_c_${n}`, side * 0.16, -1.44, side * 0.12, -1.94, 0.06, 1.18, 0, 2110 + n));
        n++;
      }
      strands.push(makeBeardStrand(`gt_mid_${n}`, 0.0, -1.46, 0.0, -1.98, 0.07, 1.28, 0, 2120));
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.65, curlAmp: 0.05, frizz: 0.10, widthScale: 1.05, gravity: 0.06 },
      };
    },
  },
  {
    id: 'short_trimmed_beard',
    label: 'Trimmed Short Beard',
    layer: 'beard',
    description: 'Clean contoured modern beard hugging jaw, chin & upper lip',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        // Mustache wing sitting cleanly on upper lip
        strands.push(makeBeardStrand(`sb_m_${n}`, side * 0.02, -1.16, side * 0.36, -1.30, 0.04, 0.92, 0, 2200 + n));
        n++;
        // Overlapping shingled cheek->jaw locks flowing down & forward along the jawbone
        for (let i = 0; i < 5; i++) {
          const az0 = side * (0.28 + i * 0.22);
          const az1 = side * (0.16 + i * 0.18);
          const y0 = -1.32 + i * 0.09;
          strands.push(makeBeardStrand(`sb_j_${n}`, az0, y0, az1, y0 - 0.56, 0.05, 1.26, i % 2, 2220 + n));
          n++;
        }
      }
      // Chin center locks
      strands.push(makeBeardStrand(`sb_ch0_${n++}`, 0.0, -1.44, 0.0, -1.94, 0.06, 1.38, 0, 2260));
      strands.push(makeBeardStrand(`sb_ch1_${n++}`, 0.14, -1.46, 0.10, -1.92, 0.055, 1.24, 1, 2261));
      strands.push(makeBeardStrand(`sb_ch2_${n++}`, -0.14, -1.46, -0.10, -1.92, 0.055, 1.24, 1, 2262));
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.62, curlAmp: 0.06, frizz: 0.12, widthScale: 1.15, gravity: 0.06 },
      };
    },
  },
  {
    id: 'full_traditional_beard',
    label: 'Full Traditional Beard',
    layer: 'beard',
    description: 'Rich layered full Indian beard & mustache with natural taper',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1]) {
        // Full mustache cleanly on upper lip
        strands.push(makeBeardStrand(`fb_m_${n}`, side * 0.02, -1.16, side * 0.40, -1.32, 0.06, 1.08, 0, 2300 + n));
        n++;
        // Lush layered jawline locks sweeping down from beard cheek-line toward chin
        for (let i = 0; i < 6; i++) {
          const az0 = side * (0.24 + i * 0.21);
          const az1 = side * (0.10 + i * 0.14);
          const y0 = -1.24 + i * 0.09;
          const drop = 1.02 - i * 0.08;
          strands.push(makeBeardStrand(`fb_j_${n}`, az0, y0, az1, y0 - drop, 0.10, 1.42, i % 2, 2320 + n));
          n++;
        }
      }
      // Dense front chin locks draping below chin
      strands.push(makeBeardStrand(`fb_ch0_${n++}`, 0.0, -1.44, 0.0, -2.38, 0.12, 1.55, 0, 2380));
      strands.push(makeBeardStrand(`fb_ch1_${n++}`, 0.16, -1.44, 0.08, -2.28, 0.10, 1.42, 0, 2381));
      strands.push(makeBeardStrand(`fb_ch2_${n++}`, -0.16, -1.44, -0.08, -2.28, 0.10, 1.42, 0, 2382));
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 3, clumpStrength: 0.56, curlAmp: 0.14, curlFreq: 2.2, frizz: 0.14, widthScale: 1.25, gravity: 0.14 },
      };
    },
  },
  {
    id: 'blank_beard',
    label: 'Clean Shaven (Blank)',
    layer: 'beard',
    description: 'No 3D beard strands — use Barber Fade shade or draw with Add/Mask brush',
    build: () => ({ strands: [], pins: [] }),
  },
];

function makeEyebrowStrand(
  id: string,
  side: -1 | 1,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  archLift: number,
  width: number,
  seed: number
): HairGuideStrand {
  const pts: Vec3[] = [];
  const segs = 5;
  const browBaseY = -0.135;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const x = side * (x0 + (x1 - x0) * t);
    const y = browBaseY + y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * archLift;
    const z = 1.36 - Math.abs(x) * 0.25;
    pts.push([x, y, z]);
  }
  return { id, layer: 'eyebrows', points: pts, width, thickness: 0.42, taper: 0.85, lane: 0, seed };
}

export const EYEBROWS_LOOM_STARTERS: HairStarterPreset[] = [
  {
    id: 'natural_brows',
    label: 'Natural Arched Brows',
    layer: 'eyebrows',
    description: 'Balanced organic Indian eyebrows hugging the brow ridge cleanly',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1] as const) {
        strands.push(makeEyebrowStrand(`eb_n_${n++}`, side, 0.14, 0.02, 0.54, 0.04, 0.075, 0.68, 3100 + n));
        strands.push(makeEyebrowStrand(`eb_n_${n++}`, side, 0.16, -0.02, 0.52, 0.00, 0.060, 0.56, 3110 + n));
        strands.push(makeEyebrowStrand(`eb_n_${n++}`, side, 0.26, 0.05, 0.60, 0.01, 0.045, 0.48, 3120 + n));
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.74, widthScale: 0.56, frizz: 0.07 },
      };
    },
  },
  {
    id: 'thick_indian_brows',
    label: 'Thick Full Brows',
    layer: 'eyebrows',
    description: 'Expressive bold dense eyebrows with soft feathered ends',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1] as const) {
        strands.push(makeEyebrowStrand(`eb_t_${n++}`, side, 0.11, 0.04, 0.56, 0.05, 0.065, 0.85, 3200 + n));
        strands.push(makeEyebrowStrand(`eb_t_${n++}`, side, 0.12, -0.02, 0.54, 0.00, 0.055, 0.82, 3210 + n));
        strands.push(makeEyebrowStrand(`eb_t_${n++}`, side, 0.18, 0.06, 0.62, 0.02, 0.050, 0.72, 3220 + n));
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 3, clumpStrength: 0.68, widthScale: 0.72, frizz: 0.10 },
      };
    },
  },
  {
    id: 'sharp_defined_brows',
    label: 'Sharp Defined Brows',
    layer: 'eyebrows',
    description: 'Sleek sculpted high-arch eyebrows for stylized & sharp characters',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1] as const) {
        strands.push(makeEyebrowStrand(`eb_s_${n++}`, side, 0.16, 0.00, 0.58, 0.05, 0.115, 0.52, 3300 + n));
        strands.push(makeEyebrowStrand(`eb_s_${n++}`, side, 0.18, -0.02, 0.55, 0.02, 0.095, 0.44, 3310 + n));
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.82, widthScale: 0.48, frizz: 0.04 },
      };
    },
  },
  {
    id: 'soft_rounded_brows',
    label: 'Soft Rounded Brows',
    layer: 'eyebrows',
    description: 'Gentle low-arch natural brows with soft taper',
    build: () => {
      const strands: HairGuideStrand[] = [];
      let n = 0;
      for (const side of [-1, 1] as const) {
        strands.push(makeEyebrowStrand(`eb_r_${n++}`, side, 0.15, 0.02, 0.53, 0.01, 0.045, 0.58, 3400 + n));
        strands.push(makeEyebrowStrand(`eb_r_${n++}`, side, 0.18, -0.01, 0.52, -0.01, 0.038, 0.48, 3410 + n));
      }
      return {
        strands,
        pins: [],
        modifiersPatch: { childDensity: 2, clumpStrength: 0.72, widthScale: 0.52, frizz: 0.08 },
      };
    },
  },
  {
    id: 'blank_eyebrows',
    label: 'Clear 3D Eyebrows',
    layer: 'eyebrows',
    description: 'Remove 3D brow strands (uses skin painted brows only)',
    build: () => ({ strands: [], pins: [] }),
  },
];

/** Smooth Catmull-Rom spline resampling so hair strands curve like silk during physics & rendering. */
export function resampleCatmullRom(pts: Vec3[], targetCount: number): Vec3[] {
  if (pts.length <= 2 || targetCount <= 2) return resamplePolyline(pts, targetCount);
  const out: Vec3[] = [];
  const n = pts.length;
  for (let i = 0; i < targetCount; i++) {
    const u = (i / (targetCount - 1)) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(u));
    const t = u - seg;
    const p0 = pts[Math.max(0, seg - 1)];
    const p1 = pts[seg];
    const p2 = pts[Math.min(n - 1, seg + 1)];
    const p3 = pts[Math.min(n - 1, seg + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    const interp = (a: number, b: number, c: number, d: number) =>
      0.5 *
      (2 * b +
        (-a + c) * t +
        (2 * a - 5 * b + 4 * c - d) * t2 +
        (-a + 3 * b - 3 * c + d) * t3);
    out.push([
      interp(p0[0], p1[0], p2[0], p3[0]),
      interp(p0[1], p1[1], p2[1], p3[1]),
      interp(p0[2], p1[2], p2[2], p3[2]),
    ]);
  }
  return out;
}

/**
 * Spawn high-resolution strands/hair-cards cleanly from painted 3D Mask points!
 * Users paint/stamp the exact root area on the scalp, jaw, or brow ridge, choose length/density/width,
 * then run `createHairFallSimulation` (one-click smooth animated drop) and comb/cut/bake!
 */
export function growStrandsFromMask(
  maskPoints: HairMaskPoint[],
  layer: HairLoomLayer,
  frame: HeadFrame,
  opts: { length: number; density: number; width: number; mirrorX: boolean }
): HairGuideStrand[] {
  const layerMasks = maskPoints.filter((m) => m.layer === layer);
  if (layerMasks.length === 0) return [];

  const spawned: HairGuideStrand[] = [];
  const segs = layer === 'eyebrows' ? 6 : layer === 'beard' ? 8 : 14;
  const subCount = Math.max(1, Math.min(5, Math.round(opts.density)));

  for (let mi = 0; mi < layerMasks.length; mi++) {
    const mp = layerMasks[mi];
    for (let si = 0; si < subCount; si++) {
      const seed = mi * 97 + si * 31 + 5001;
      const jitterR = si === 0 ? 0 : mp.radius * (0.22 + hash01(seed) * 0.58);
      const ang = hash01(seed + 4.3) * Math.PI * 2;
      const nrm = vNorm(mp.normal);
      const ref: Vec3 = Math.abs(nrm[1]) < 0.88 ? [0, 1, 0] : [1, 0, 0];
      const t1 = vNorm(vCross(nrm, ref));
      const t2 = vNorm(vCross(nrm, t1));

      const rawRoot = vAdd(
        mp.pos,
        vAdd(vScale(t1, Math.cos(ang) * jitterR), vScale(t2, Math.sin(ang) * jitterR))
      );
      const rootW = snapWorldToSurface(
        headLocalToWorld(rawRoot, frame),
        frame,
        layer === 'eyebrows' ? 0.0020 : layer === 'beard' ? 0.0018 : 0.0022
      );
      const rootLocal = worldToHeadLocal(rootW, frame);

      // Initial follicle emergence: starts lifting softly outward from scalp so one-click physics drop arcs naturally!
      const growDir: Vec3 =
        layer === 'eyebrows'
          ? vNorm([rootLocal[0] >= 0 ? 0.92 : -0.92, 0.12, -0.18])
          : layer === 'beard'
            ? vNorm([nrm[0] * 0.30, -0.88, nrm[2] * 0.32])
            : vNorm([nrm[0] * 0.72, nrm[1] * 0.45 - 0.18, nrm[2] * 0.72]);

      const totalLen = Math.max(0.18, opts.length) * (0.86 + hash01(seed + 9.1) * 0.28);
      const pts: Vec3[] = [rootLocal];
      for (let k = 1; k < segs; k++) {
        const t = k / (segs - 1);
        const archOut = vScale(nrm, Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * (layer === 'eyebrows' ? 0.012 : 0.12));
        const p = vAdd(vAdd(rootLocal, vScale(growDir, totalLen * t)), archOut);
        pts.push(enforceHeadCollisionLocal(p, frame, layer, 0.024));
      }

      const strand: HairGuideStrand = {
        id: `mask_s_${Date.now()}_${mi}_${si}`,
        layer,
        points: pts,
        width: opts.width,
        thickness: layer === 'eyebrows' ? 0.42 : layer === 'beard' ? 0.85 : 1.0,
        taper: 0.84,
        lane: (mi + si) % 4,
        seed,
      };
      spawned.push(strand);
      if (opts.mirrorX && Math.abs(rootLocal[0]) > 0.06) {
        spawned.push(mirrorStrandX(strand, `${strand.id}_m`));
      }
    }
  }
  return spawned;
}

/**
 * Stateful Real-Time 60 FPS XPBD Hair Physics Drop Simulation!
 * Runs smoothly across ~72 frames in ONE click with full morphed Head, Face, Neck,
 * Shoulders & Upper-Torso collision, follicle root-lift stiffness, bending stiffness,
 * exact segment inextensibility, and strand-to-strand volume repulsion!
 */
export interface HairFallSimStrand {
  strandIndex: number;
  pts: Vec3[];
  prev: Vec3[];
  origLens: number[];
  rootNormal: Vec3;
  seed: number;
}

export interface HairFallSimulation {
  layer: HairLoomLayer;
  frame: HeadFrame;
  gravityStrength: number;
  allStrands: HairGuideStrand[];
  active: HairFallSimStrand[];
  frameIndex: number;
  totalFrames: number;
  done: boolean;
}

export function createHairFallSimulation(
  strands: HairGuideStrand[],
  frame: HeadFrame,
  layer: HairLoomLayer,
  gravityStrength = 1.0,
  totalFrames = 72
): HairFallSimulation {
  const targetNodes = layer === 'eyebrows' ? 6 : layer === 'beard' ? 9 : 14;
  const allStrands = strands.map((s) => ({ ...s, points: s.points.map((p) => [...p] as Vec3) }));
  const active: HairFallSimStrand[] = [];

  for (let idx = 0; idx < allStrands.length; idx++) {
    const s = allStrands[idx];
    if (s.layer !== layer || s.points.length < 2) continue;

    // Upsample coarse strands smoothly via Catmull-Rom so physics curves naturally without sharp kinks!
    const smoothPts =
      s.points.length < targetNodes ? resampleCatmullRom(s.points, targetNodes) : s.points.map((p) => [...p] as Vec3);

    // Pin root tightly to morphed exterior skin
    const r0W = snapWorldToSurface(
      headLocalToWorld(smoothPts[0], frame),
      frame,
      layer === 'eyebrows' ? 0.0020 : layer === 'beard' ? 0.0018 : 0.0022
    );
    smoothPts[0] = worldToHeadLocal(r0W, frame);

    const origLens = smoothPts.slice(1).map((p, i) => Math.max(0.025, vLen(vSub(p, smoothPts[i]))));
    const refC: Vec3 = layer === 'beard' ? [0, -1.1, 0.15] : layer === 'eyebrows' ? [0, -0.08, 0.2] : [0, 0.04, 0];
    const rootNormal = vNorm(vSub(smoothPts[0], refC));

    // Give subtle initial upward/outward follicle buoyancy impulse on frame 0 so hair arcs before cascading!
    const prev = smoothPts.map((p, k) => {
      if (k === 0 || layer === 'eyebrows') return [...p] as Vec3;
      const t = k / (smoothPts.length - 1);
      const pop = (1 - t * 0.55) * 0.006;
      return [p[0] - rootNormal[0] * pop, p[1] - 0.003 * (1 - t), p[2] - rootNormal[2] * pop] as Vec3;
    });

    allStrands[idx] = { ...s, points: smoothPts.map((p) => [...p] as Vec3) };
    active.push({
      strandIndex: idx,
      pts: smoothPts,
      prev,
      origLens,
      rootNormal,
      seed: s.seed,
    });
  }

  return {
    layer,
    frame,
    gravityStrength,
    allStrands,
    active,
    frameIndex: 0,
    totalFrames,
    done: active.length === 0,
  };
}

/** Collide a hair node cleanly against morphed Head, Face, Neck, Shoulders & Upper Torso! */
function collideHairWithFullBody(p: Vec3, frame: HeadFrame, layer: HairLoomLayer): Vec3 {
  let out = enforceHeadCollisionLocal(p, frame, layer, layer === 'eyebrows' ? 0.015 : layer === 'beard' ? 0.024 : 0.026);
  if (layer !== 'hair') return out;

  const invRx = 1 / Math.max(frame.rx, 0.055);
  const neckY = (frame.neckY - frame.skullCenter[1]) * invRx;
  const shoulderY = (frame.shoulderY - frame.skullCenter[1]) * invRx;

  // 1. Neck cylinder collision
  if (out[1] < neckY + 0.35 && out[1] > shoulderY - 0.15) {
    const ncZ = -0.10;
    const dx = out[0];
    const dz = out[2] - ncZ;
    const r = Math.hypot(dx, dz);
    const minNeckR = 0.78;
    if (r < minNeckR && r > 1e-4) {
      const s = minNeckR / r;
      out = [dx * s, out[1], ncZ + dz * s];
    }
  }

  // 2. Anatomical Shoulder Slope + Upper Chest/Back Torso Capsule so long hair cascades over shoulders naturally!
  if (out[1] < shoulderY + 0.42) {
    const ax = Math.abs(out[0]);
    // Shoulder slope curves smoothly downward from neck base (ax=0.75) out to deltoid cap (ax=2.4)
    const shoulderRidgeY = shoulderY + 0.24 - Math.max(0, ax - 0.70) * 0.20;
    const torsoHalfZ = ax < 1.35 ? 1.08 : Math.max(0.55, 1.08 - (ax - 1.35) * 0.35);

    if (ax < 2.35 && Math.abs(out[2] + 0.05) < torsoHalfZ) {
      // If node is near the top shoulder shelf, lift gently over shoulder and slide forward/back naturally
      if (out[1] > shoulderRidgeY - 0.45 && out[1] < shoulderRidgeY) {
        out = [out[0], shoulderRidgeY, out[2] + (out[2] >= -0.05 ? 0.022 : -0.022)];
      } else if (out[1] <= shoulderRidgeY - 0.45) {
        // Below shoulder crest -> push cleanly out of chest/back ellipsoid!
        const tZ = out[2] + 0.06;
        const ellD = Math.hypot(out[0] / 1.95, tZ / 1.06);
        if (ellD < 1.0 && ellD > 1e-4) {
          const push = 1.04 / ellD;
          out = [out[0] * push, out[1], -0.06 + tZ * push];
        }
      }
    }
  }

  return out;
}

/**
 * Advance the real-time XPBD Hair Physics Drop simulation by 1 rendered frame (multiple XPBD substeps).
 * Returns updated HairGuideStrand[] array ready for immediate 60 FPS GPU mesh rendering!
 */
export function stepHairFallSimulation(sim: HairFallSimulation, subSteps = 4): HairGuideStrand[] {
  if (sim.done || sim.active.length === 0) {
    sim.done = true;
    return sim.allStrands;
  }

  const { layer, frame, gravityStrength, active } = sim;
  const progress = sim.frameIndex / Math.max(1, sim.totalFrames);
  // Smooth ease-in gravity ramp + gentle settling damping toward end of drop
  const gravRamp = Math.min(1.0, 0.35 + progress * 2.4);
  const damping = progress > 0.72 ? 0.80 : 0.90;
  const gBase = (layer === 'eyebrows' ? 0.0005 : layer === 'beard' ? 0.0055 : 0.0092) * gravityStrength * gravRamp;

  for (let sub = 0; sub < subSteps; sub++) {
    // 1. Verlet integration + follicle crown lift + subtle natural wave variance
    for (let si = 0; si < active.length; si++) {
      const st = active[si];
      const { pts, prev, rootNormal, seed } = st;
      const n = pts.length;
      const windPhase = hash01(seed) * Math.PI * 2;
      const sideBias = (hash01(seed + 11.3) - 0.5) * 0.0014;

      for (let i = 1; i < n; i++) {
        const t = i / (n - 1);
        const cur = pts[i];
        const prv = prev[i];

        const vx = (cur[0] - prv[0]) * damping;
        const vy = (cur[1] - prv[1]) * damping;
        const vz = (cur[2] - prv[2]) * damping;

        prev[i] = [cur[0], cur[1], cur[2]];

        // Root lift arch (first 28% of strand emerges cleanly from scalp before cascading down)
        const liftFactor = Math.max(0, 1 - t * 3.4);
        const liftMag = liftFactor * (layer === 'hair' ? 0.0042 : layer === 'beard' ? 0.0014 : 0);

        // Gentle tangential spread so hair parts organically around face/temples instead of falling straight over eyes!
        const frontFaceAvoid =
          layer === 'hair' && cur[2] > 0.75 && Math.abs(cur[0]) < 0.78 && cur[1] < 0.35 && cur[1] > -0.85
            ? (cur[0] >= 0 ? 1 : -1) * 0.0022 * t
            : 0;

        cur[0] += vx + rootNormal[0] * liftMag + frontFaceAvoid + Math.sin(windPhase + t * 3) * sideBias;
        cur[1] += vy - gBase * (0.45 + 0.55 * t) + Math.max(0, rootNormal[1]) * liftMag * 0.65;
        cur[2] += vz + rootNormal[2] * liftMag;
      }
    }

    // 2. Strand-to-strand volumetric repulsion (gives full, layered natural hair volume — uses GPU/CPU budget!)
    if (layer === 'hair' && active.length > 1 && sub === 0) {
      const repDist = 0.145;
      const repDist2 = repDist * repDist;
      for (let a = 0; a < active.length; a++) {
        const pA = active[a].pts;
        for (let b = a + 1; b < active.length; b++) {
          const pB = active[b].pts;
          const maxK = Math.min(pA.length, pB.length);
          for (let k = 2; k < maxK; k++) {
            const dx = pA[k][0] - pB[k][0];
            const dy = pA[k][1] - pB[k][1];
            const dz = pA[k][2] - pB[k][2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > 1e-6 && d2 < repDist2) {
              const d = Math.sqrt(d2);
              const push = ((repDist - d) / d) * 0.075;
              pA[k][0] += dx * push;
              pA[k][1] += dy * push * 0.4;
              pA[k][2] += dz * push;
              pB[k][0] -= dx * push;
              pB[k][1] -= dy * push * 0.4;
              pB[k][2] -= dz * push;
            }
          }
        }
      }
    }

    // 3. XPBD Bending Smoothness + Exact Segment Length Constraints + Full Body Collision (5 Gauss-Seidel passes)
    for (let si = 0; si < active.length; si++) {
      const st = active[si];
      let pts = st.pts;
      const origLens = st.origLens;
      const n = pts.length;

      // Soft bending stiffness (prevents jagged kinks while keeping graceful arcs)
      const bendStiff = layer === 'hair' ? 0.16 : 0.22;
      for (let i = 1; i < n - 1; i++) {
        const mx = (pts[i - 1][0] + pts[i + 1][0]) * 0.5;
        const my = (pts[i - 1][1] + pts[i + 1][1]) * 0.5;
        const mz = (pts[i - 1][2] + pts[i + 1][2]) * 0.5;
        pts[i][0] += (mx - pts[i][0]) * bendStiff;
        pts[i][1] += (my - pts[i][1]) * bendStiff;
        pts[i][2] += (mz - pts[i][2]) * bendStiff;
      }

      // Multi-pass inextensibility + collision
      for (let pass = 0; pass < 3; pass++) {
        pts = restoreStrandLengths(pts, origLens);
        for (let i = 1; i < n; i++) {
          pts[i] = collideHairWithFullBody(pts[i], frame, layer);
        }
      }
      st.pts = restoreStrandLengths(pts, origLens);
    }
  }

  // Sync simulated strands back into allStrands snapshot
  for (const st of active) {
    sim.allStrands[st.strandIndex] = {
      ...sim.allStrands[st.strandIndex],
      points: st.pts.map((p) => [...p] as Vec3),
    };
  }

  sim.frameIndex += 1;
  if (sim.frameIndex >= sim.totalFrames) {
    sim.done = true;
  }
  return sim.allStrands;
}

/**
 * Synchronous one-shot wrapper (runs full natural drop to convergence in one call if needed).
 */
export function simulateNaturalHairFall(
  strands: HairGuideStrand[],
  frame: HeadFrame,
  layer: HairLoomLayer,
  frames = 60,
  gravityStrength = 1.0
): HairGuideStrand[] {
  const sim = createHairFallSimulation(strands, frame, layer, gravityStrength, frames);
  while (!sim.done) {
    stepHairFallSimulation(sim, 4);
  }
  return sim.allStrands;
}

export function createInitialHairLoomProject(): HairLoomProject {
  const starter = HAIR_LOOM_STARTERS[0].build();
  return {
    name: 'Classic Side Part',
    activeLayer: 'hair',
    geometryMode: 'stylized_locks',
    mirrorX: true,
    strands: starter.strands,
    pins: starter.pins,
    maskPoints: [],
    modifiers: { ...DEFAULT_HAIR_MODIFIERS, ...(starter.modifiersPatch || {}) },
    beardModifiers: { ...DEFAULT_BEARD_MODIFIERS },
    eyebrowsModifiers: { ...DEFAULT_EYEBROWS_MODIFIERS },
  };
}

/** Expand guide strands with non-destructive Interpolate Children, Clump, Curl, Frizz, Gravity & Tie Pins! */
function expandStrandsWithModifiers(
  guides: HairGuideStrand[],
  pins: HairTiePin[],
  mods: HairLoomModifiers,
  frame: HeadFrame,
  layer: HairLoomLayer
): { points: Vec3[]; width: number; thickness: number; taper: number; lane: number }[] {
  const out: { points: Vec3[]; width: number; thickness: number; taper: number; lane: number }[] = [];
  const childCount = Math.max(0, Math.min(5, Math.round(mods.childDensity)));
  const activePins = layer === 'hair' ? pins : [];

  for (const g of guides) {
    if (g.layer !== layer || g.points.length < 2) continue;

    // Resample guide smoothly for curl/wave fidelity
    const basePts = resamplePolyline(g.points, Math.max(7, g.points.length + 2));

    // If a Tie Pin is nearby, gently gather the guide's lower half toward the tie pin!
    let nearestPin: HairTiePin | null = null;
    if (activePins.length > 0) {
      let bestD = Infinity;
      for (const pin of activePins) {
        const d = vLen(vSub(basePts[basePts.length - 1], pin.position));
        if (d < pin.radius && d < bestD) {
          bestD = d;
          nearestPin = pin;
        }
      }
    }

    const totalInstances = 1 + childCount;
    for (let ci = 0; ci < totalInstances; ci++) {
      const isChild = ci > 0;
      const cSeed = g.seed + ci * 131.7;
      const ang = hash01(cSeed) * Math.PI * 2;
      const layerSpread = layer === 'eyebrows' ? 0.15 : layer === 'beard' ? 0.55 : 1.0;
      const radMag = isChild ? (0.055 + hash01(cSeed + 3.1) * 0.145) * layerSpread : 0;
      const phase = hash01(cSeed + 7.7) * Math.PI * 2;

      const pts: Vec3[] = [];
      for (let i = 0; i < basePts.length; i++) {
        const t = i / (basePts.length - 1);
        let p: Vec3 = [...basePts[i]];

        // Tangent & local frame
        const prev = basePts[Math.max(0, i - 1)];
        const next = basePts[Math.min(basePts.length - 1, i + 1)];
        const tan = vNorm(vSub(next, prev));
        const upRef: Vec3 = Math.abs(tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const binorm = vNorm(vCross(tan, upRef));
        const norm = vNorm(vCross(binorm, tan));

        // 1. Interpolate & Clump child offset (wide near root, clumped tightly near tip!)
        if (isChild) {
          const clumpFactor = 1.0 - Math.pow(t, 1.35) * mods.clumpStrength * 0.85;
          const ox = Math.cos(ang) * radMag * clumpFactor;
          const oy = Math.sin(ang) * radMag * clumpFactor;
          p = vAdd(p, vAdd(vScale(binorm, ox), vScale(norm, oy)));
        }

        // 2. Curl / Wave helical displacement (zero curl on eyebrows so arches stay sleek)
        if (layer !== 'eyebrows' && mods.curlAmp > 0.01 && i > 0) {
          const amp = mods.curlAmp * (layer === 'beard' ? 0.075 : 0.13) * Math.pow(t, 0.9);
          const theta = t * mods.curlFreq * Math.PI * 2 + phase;
          p = vAdd(p, vAdd(vScale(binorm, Math.cos(theta) * amp), vScale(norm, Math.sin(theta) * amp * 0.65)));
        }

        // 3. Frizz / Organic Flyaway noise
        if (mods.frizz > 0.01 && i > 0) {
          const fScale = layer === 'eyebrows' ? 0.008 : layer === 'beard' ? 0.045 : 0.085;
          const fAmp = mods.frizz * fScale * t;
          const nx = (hash01(cSeed + i * 19.3) - 0.5) * 2 * fAmp;
          const ny = (hash01(cSeed + i * 37.1) - 0.5) * 2 * fAmp;
          p = vAdd(p, vAdd(vScale(binorm, nx), vScale(norm, ny)));
        }

        // 4. Gravity drape (skip on eyebrows so arches hug brow bone)
        if (layer !== 'eyebrows' && mods.gravity > 0.01 && i > 0) {
          p[1] -= mods.gravity * Math.pow(t, 1.75) * (layer === 'beard' ? 0.16 : 0.34);
        }

        // 5. Tie Pin pull (smoothly funnels strand ends into Ponytail / Bun / Braid anchor!)
        if (nearestPin && i > 0) {
          const pullT = Math.pow(t, 1.65) * 0.94;
          p = [
            p[0] + (nearestPin.position[0] - p[0]) * pullT,
            p[1] + (nearestPin.position[1] - p[1]) * pullT,
            p[2] + (nearestPin.position[2] - p[2]) * pullT,
          ];
        }

        if (i === 0) {
          const snapOff = layer === 'eyebrows' ? 0.0022 : layer === 'beard' ? 0.0016 : 0.0020;
          const pw0 = snapWorldToSurface(headLocalToWorld(p, frame), frame, snapOff);
          p = worldToHeadLocal(pw0, frame);
        } else if (layer === 'eyebrows') {
          const pwB = snapWorldToSurface(headLocalToWorld(p, frame), frame, 0.0022);
          p = worldToHeadLocal(pwB, frame);
        } else {
          p = enforceHeadCollisionLocal(p, frame, layer, layer === 'beard' ? 0.022 : 0.026);
        }
        pts.push(p);
      }

      const wBase =
        (layer === 'eyebrows' ? 0.21 : layer === 'beard' ? 0.22 : 0.34) *
        g.width *
        mods.widthScale *
        (isChild ? (layer === 'eyebrows' ? 0.85 : 0.82) : 1.0);
      out.push({
        points: pts,
        width: wBase,
        thickness: g.thickness * (isChild ? 0.82 : 1.0),
        taper: clamp(g.taper * 0.5 + mods.tipTaper * 0.5, 0.08, 0.98),
        lane: layer === 'beard' || layer === 'eyebrows' ? ((g.lane + ci) % 2) : ((g.lane + ci) % 4),
      });
    }
  }

  // 6. Generate Procedural Tie-Pin Ponytail / Juda Bun / 3-Strand Braid (Choti) Locks!
  for (const pin of activePins) {
    const [px, py, pz] = pin.position;
    if (pin.style === 'ponytail') {
      const nLocks = 14 + childCount * 3;
      for (let i = 0; i < nLocks; i++) {
        const a = (i / nLocks) * Math.PI * 2;
        const rRing = 0.06 + (i % 3) * 0.045 * pin.volume;
        const pts: Vec3[] = [];
        const segs = 9;
        for (let k = 0; k < segs; k++) {
          const t = k / (segs - 1);
          const flare = Math.sin(t * Math.PI * 0.85) * 0.34 * pin.volume;
          const wave = Math.sin(t * mods.curlFreq * Math.PI * 1.6 + a) * mods.curlAmp * 0.18 * t;
          const x = px + Math.cos(a) * (rRing + flare) + wave;
          const y = py + Math.sin(t * Math.PI * 0.5) * 0.12 - Math.pow(t, 1.25) * pin.length;
          const z = pz - Math.sin(t * Math.PI * 0.55) * 0.36 - t * 0.18 + Math.sin(a) * (rRing + flare * 0.65);
          pts.push(enforceHeadCollisionLocal([x, y, z], frame, 'hair', 0.026));
        }
        out.push({
          points: pts,
          width: 0.24 * pin.volume * mods.widthScale,
          thickness: 0.95,
          taper: 0.88,
          lane: i % 4,
        });
      }
    } else if (pin.style === 'bun') {
      // Sculpted coiled Indian Juda bun (layered concentric braided spirals!)
      const nCoils = 7;
      for (let c = 0; c < nCoils; c++) {
        const pts: Vec3[] = [];
        const ringT = c / (nCoils - 1);
        const rad = (0.24 + Math.sin(ringT * Math.PI) * 0.28) * pin.volume;
        const zOff = -0.08 - ringT * 0.38 * pin.volume;
        const segs = 14;
        for (let k = 0; k < segs; k++) {
          const a = (k / (segs - 1)) * Math.PI * 2.15 + c * 1.1;
          pts.push([px + Math.cos(a) * rad, py + Math.sin(a) * rad, pz + zOff + Math.sin(a * 2) * 0.03]);
        }
        out.push({
          points: pts,
          width: 0.22 * pin.volume * mods.widthScale,
          thickness: 1.1,
          taper: 0.25,
          lane: c % 2,
        });
      }
    } else if (pin.style === 'braid') {
      // True 3-Strand Interlocking Helical Braid (Choti) + Soft End Tassel!
      const segs = 22;
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const phase = (sIdx * Math.PI * 2) / 3;
        const pts: Vec3[] = [];
        for (let k = 0; k < segs; k++) {
          const t = k / (segs - 1);
          const taperR = (1.0 - t * 0.52) * 0.14 * pin.volume;
          const ang = t * Math.PI * 2 * (5.5 * pin.twist) + phase;
          const x = px + Math.cos(ang) * taperR * 1.15;
          const y = py - t * pin.length;
          const z = pz - 0.12 - t * 0.14 + Math.sin(ang * 2) * taperR * 0.55;
          pts.push(enforceHeadCollisionLocal([x, y, z], frame, 'hair', 0.025));
        }
        out.push({
          points: pts,
          width: 0.22 * pin.volume * mods.widthScale,
          thickness: 1.15,
          taper: 0.55,
          lane: sIdx % 2,
        });
      }
      // Cute flared end tassel below braid tie
      for (let ti = 0; ti < 5; ti++) {
        const a = (ti / 5) * Math.PI * 2;
        const ty = py - pin.length * 0.94;
        const tz = pz - 0.26;
        out.push({
          points: [
            [px, ty, tz],
            [px + Math.cos(a) * 0.08, ty - 0.22, tz + Math.sin(a) * 0.06],
            [px + Math.cos(a) * 0.14, ty - 0.48, tz + Math.sin(a) * 0.10],
          ],
          width: 0.15 * pin.volume,
          thickness: 0.85,
          taper: 0.95,
          lane: 2,
        });
      }
    }
  }

  return out;
}

/** Build a tight high-res matte under-scalp cap dome hugging the real skull at 2.4mm (zero gap, zero poke-through!). */
function appendScalpCap(
  positions: number[],
  uvs: number[],
  indices: number[],
  frame: HeadFrame
) {
  const baseV = positions.length / 3;
  const rings = 14;
  const segs = 36;
  const ey = frame.ry / frame.rx;
  const ez = frame.rz / frame.rx;

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const az = u * Math.PI * 2 - Math.PI;
      // Natural anatomical hairline: higher across forehead (0.36), temple dip (0.14), lower at nape (-0.12)
      const backFrac = Math.abs(az) / Math.PI;
      const hairlineElev = 0.36 * Math.pow(1 - backFrac, 1.5) - 0.12 * Math.pow(backFrac, 1.3);
      const localElev = 1.0 * (1 - v) + hairlineElev * v;
      const pLocal = scalpPt(az, clamp(localElev, -0.16, 1.0), 1.04, ey, ez);
      const pw = snapWorldToSurface(headLocalToWorld(pLocal, frame), frame, 0.0048);
      positions.push(pw[0], pw[1], pw[2]);
      uvs.push(u * 0.22 + 0.01, clamp(0.18 + v * 0.42, 0.18, 0.60));
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = baseV + r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
}

/**
 * Compile a HairLoomProject's active layer ('hair', 'beard', or 'eyebrows') into a real-time 3D mesh
 * in either 'stylized_locks' (volumetric 3D sculpted locks) or 'alpha_cards' (arched C-profile hair cards)!
 */
export function buildHairLoomMesh(
  project: HairLoomProject,
  frame: HeadFrame,
  layer: HairLoomLayer = project.activeLayer
): BuiltHairMesh {
  const mods =
    layer === 'beard'
      ? project.beardModifiers
      : layer === 'eyebrows'
        ? (project.eyebrowsModifiers || DEFAULT_EYEBROWS_MODIFIERS)
        : project.modifiers;
  const expanded = expandStrandsWithModifiers(project.strands, project.pins, mods, frame, layer);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  if (layer === 'hair' && mods.includeScalpCap && expanded.length > 0) {
    appendScalpCap(positions, uvs, indices, frame);
  }

  const isAlpha = project.geometryMode === 'alpha_cards';

  for (const s of expanded) {
    const rawPts = s.points;
    if (rawPts.length < 2) continue;
    const pts = layer === 'hair' && rawPts.length >= 3 && rawPts.length < 18 ? resampleCatmullRom(rawPts, 18) : rawPts;

    // Choose UV lane: alpha_cards splits 4 lanes (0.25 wide); stylized_locks uses full 0..1
    const u0 = isAlpha ? s.lane * 0.25 + 0.006 : 0.02;
    const u1 = isAlpha ? (s.lane + 1) * 0.25 - 0.006 : 0.98;

    const baseV = positions.length / 3;
    const cols = isAlpha ? 3 : 5;

    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tan = vNorm(vSub(next, prev));

      // Outward normal from skull/jaw center so ribbons ALWAYS face outward cleanly!
      const refCenter: Vec3 = layer === 'beard' ? [0, -1.12, 0.22] : layer === 'eyebrows' ? [0, -0.05, 0.20] : [0, 0.02, 0];
      const outRaw = vSub(p, refCenter);
      let side = vCross(tan, outRaw);
      if (vLen(side) < 1e-5) side = vCross(tan, [0, 1, 0]);
      if (vLen(side) < 1e-5) side = [1, 0, 0];
      side = vNorm(side);
      const out = vNorm(vCross(side, tan));

      // Smooth root-to-tip width profile (tapered tip + gentle root blend)
      const rootEase = 0.72 + 0.28 * Math.sin(Math.min(t * 2.5, 1) * Math.PI * 0.5);
      const tipEase = Math.pow(1 - t, 0.55 + s.taper * 1.15);
      const wHalf = Math.max(0.004, s.width * 0.5 * rootEase * (0.06 + 0.94 * tipEase));
      const dDepth = wHalf * (isAlpha ? 0.24 : 0.52 * s.thickness);

      if (isAlpha) {
        const liftEdge = layer === 'eyebrows' ? 0.002 : 0.003;
        const left = headLocalToWorld(vAdd(p, vAdd(vScale(side, -wHalf), vScale(out, liftEdge))), frame);
        const mid = headLocalToWorld(vAdd(p, vScale(out, dDepth * 0.72 + liftEdge * 2)), frame);
        const right = headLocalToWorld(vAdd(p, vAdd(vScale(side, wHalf), vScale(out, liftEdge))), frame);
        positions.push(left[0], left[1], left[2], mid[0], mid[1], mid[2], right[0], right[1], right[2]);
        uvs.push(u0, t, (u0 + u1) * 0.5, t, u1, t);
      } else {
        const ringProfile: [number, number, number][] = [
          [-wHalf, 0, 0.0],
          [-wHalf * 0.42, dDepth, 0.25],
          [wHalf * 0.42, dDepth, 0.5],
          [wHalf, 0, 0.75],
          [0, -dDepth * 0.28, 1.0],
        ];
        for (const [sx, oy, uf] of ringProfile) {
          const pw = headLocalToWorld(vAdd(p, vAdd(vScale(side, sx), vScale(out, oy))), frame);
          positions.push(pw[0], pw[1], pw[2]);
          uvs.push(u0 + (u1 - u0) * uf, t);
        }
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const r0 = baseV + i * cols;
      const r1 = baseV + (i + 1) * cols;
      if (isAlpha) {
        indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
      } else {
        for (let c = 0; c < cols; c++) {
          const cn = (c + 1) % cols;
          indices.push(r0 + c, r1 + c, r0 + cn, r0 + cn, r1 + c, r1 + cn);
        }
      }
    }
  }

  // Compute smooth vertex normals
  const posArr = new Float32Array(positions);
  const uvArr = new Float32Array(uvs);
  const idxArr = new Uint32Array(indices);
  const nrmArr = new Float32Array(positions.length);

  for (let i = 0; i < idxArr.length; i += 3) {
    const ia = idxArr[i] * 3;
    const ib = idxArr[i + 1] * 3;
    const ic = idxArr[i + 2] * 3;
    const ux = posArr[ib] - posArr[ia];
    const uy = posArr[ib + 1] - posArr[ia + 1];
    const uz = posArr[ib + 2] - posArr[ia + 2];
    const vx = posArr[ic] - posArr[ia];
    const vy = posArr[ic + 1] - posArr[ia + 1];
    const vz = posArr[ic + 2] - posArr[ia + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    nrmArr[ia] += nx; nrmArr[ia + 1] += ny; nrmArr[ia + 2] += nz;
    nrmArr[ib] += nx; nrmArr[ib + 1] += ny; nrmArr[ib + 2] += nz;
    nrmArr[ic] += nx; nrmArr[ic + 1] += ny; nrmArr[ic + 2] += nz;
  }
  for (let i = 0; i < nrmArr.length; i += 3) {
    const l = Math.hypot(nrmArr[i], nrmArr[i + 1], nrmArr[i + 2]);
    if (l > 1e-6) {
      nrmArr[i] /= l;
      nrmArr[i + 1] /= l;
      nrmArr[i + 2] /= l;
    } else {
      nrmArr[i + 1] = 1;
    }
  }

  return {
    positions: posArr,
    normals: nrmArr,
    uvs: uvArr,
    indices: idxArr,
    triangleCount: Math.floor(idxArr.length / 3),
    vertexCount: Math.floor(posArr.length / 3),
  };
}
