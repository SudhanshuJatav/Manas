import {
  evalPatternEdge,
  measurePatternEdgeCm,
  type ClothPatternProject,
  type PatternPiece2D,
  type TopstitchSpec,
} from './patternMesher';

export interface UVBounds2D {
  minX: number;
  minY: number;
  span: number;
}

export interface BakedPatternTextures {
  previewAlbedoCanvas: HTMLCanvasElement;
  trimOverlayCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
}

/** Return signed polygon area in Y-down 2D coordinates (>0 means CW, inward = (-ty, tx)). */
function signedArea2D(piece: PatternPiece2D): number {
  const pts = piece.points;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function tracePiecePathPx(
  ctx: CanvasRenderingContext2D,
  piece: PatternPiece2D,
  toPx: (x: number, y: number) => [number, number]
): void {
  const pts = piece.points;
  if (pts.length < 2) return;
  const [sx, sy] = toPx(pts[0].x, pts[0].y);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const [bx, by] = toPx(b.x, b.y);
    if (a.cx !== undefined && a.cy !== undefined) {
      const [cx, cy] = toPx(a.cx, a.cy);
      ctx.quadraticCurveTo(cx, cy, bx, by);
    } else {
      ctx.lineTo(bx, by);
    }
  }
  ctx.closePath();
}

function traceEdgePathPx(
  ctx: CanvasRenderingContext2D,
  piece: PatternPiece2D,
  edgeIdx: number,
  toPx: (x: number, y: number) => [number, number]
): void {
  const pts = piece.points;
  const a = pts[edgeIdx];
  const b = pts[(edgeIdx + 1) % pts.length];
  if (!a || !b) return;
  const [ax, ay] = toPx(a.x, a.y);
  const [bx, by] = toPx(b.x, b.y);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  if (a.cx !== undefined && a.cy !== undefined) {
    const [cx, cy] = toPx(a.cx, a.cy);
    ctx.quadraticCurveTo(cx, cy, bx, by);
  } else {
    ctx.lineTo(bx, by);
  }
}

function drawTopstitchPolyline(
  ctx: CanvasRenderingContext2D,
  samplesPx: [number, number][],
  normalsPx: [number, number][],
  spec: TopstitchSpec,
  cmToPx: (cm: number) => number,
  overrideColor?: string,
  rowWidthPxOverride?: number,
  bidirectional = false
): void {
  if (samplesPx.length < 2) return;
  const offPx = Math.max(0.5, cmToPx(spec.offsetMm * 0.1));
  const rowGapPx = Math.max(1.5, cmToPx(0.26)); // ~2.6mm parallel row spacing
  const stitchPeriodPx = Math.max(3.5, cmToPx(2.54 / Math.max(4, Math.min(18, spec.spi))));
  const dashPx = stitchPeriodPx * 0.58;
  const gapPx = stitchPeriodPx * 0.42;
  const lineW = rowWidthPxOverride ?? Math.max(1.1, cmToPx(0.14));
  const col = overrideColor ?? spec.color;

  const offsets =
    spec.style === 'double'
      ? bidirectional
        ? [-offPx, offPx]
        : [offPx, offPx + rowGapPx]
      : [bidirectional ? 0 : offPx];

  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const dOff of offsets) {
    if (spec.style === 'zigzag') {
      ctx.setLineDash([]);
      const amp = Math.max(1.6, rowGapPx * 0.65);
      ctx.beginPath();
      for (let i = 0; i < samplesPx.length; i++) {
        const sign = i % 2 === 0 ? -1 : 1;
        const x = samplesPx[i][0] + normalsPx[i][0] * (dOff + sign * amp);
        const y = samplesPx[i][1] + normalsPx[i][1] * (dOff + sign * amp);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else {
      ctx.setLineDash([dashPx, gapPx]);
      ctx.beginPath();
      for (let i = 0; i < samplesPx.length; i++) {
        const x = samplesPx[i][0] + normalsPx[i][0] * dOff;
        const y = samplesPx[i][1] + normalsPx[i][1] * dOff;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function sampleEdgePx(
  piece: PatternPiece2D,
  edgeIdx: number,
  cwInward: boolean,
  toPx: (x: number, y: number) => [number, number]
): { pts: [number, number][]; nrms: [number, number][] } {
  const lenCm = measurePatternEdgeCm(piece.points, edgeIdx);
  const steps = Math.max(12, Math.round(lenCm * 1.8));
  const raw: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const [bx, by] = evalPatternEdge(piece.points, edgeIdx, i / steps);
    raw.push(toPx(bx, by));
  }
  const nrms: [number, number][] = [];
  for (let i = 0; i < raw.length; i++) {
    const p0 = raw[Math.max(0, i - 1)];
    const p1 = raw[Math.min(raw.length - 1, i + 1)];
    const tx = p1[0] - p0[0];
    const ty = p1[1] - p0[1];
    const tl = Math.max(Math.hypot(tx, ty), 1e-5);
    const nx = cwInward ? -ty / tl : ty / tl;
    const ny = cwInward ? tx / tl : -tx / tl;
    nrms.push([nx, ny]);
  }
  return { pts: raw, nrms };
}

function sampleInternalLinePx(
  points: { x: number; y: number }[],
  toPx: (x: number, y: number) => [number, number]
): { pts: [number, number][]; nrms: [number, number][] } {
  const raw: [number, number][] = [];
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s];
    const b = points[s + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const segs = Math.max(6, Math.round(len * 1.5));
    for (let k = s === 0 ? 0 : 1; k <= segs; k++) {
      const t = k / segs;
      raw.push(toPx(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t));
    }
  }
  const nrms: [number, number][] = [];
  for (let i = 0; i < raw.length; i++) {
    const p0 = raw[Math.max(0, i - 1)];
    const p1 = raw[Math.min(raw.length - 1, i + 1)];
    const tx = p1[0] - p0[0];
    const ty = p1[1] - p0[1];
    const tl = Math.max(Math.hypot(tx, ty), 1e-5);
    nrms.push([-ty / tl, tx / tl]);
  }
  return { pts: raw, nrms };
}

/**
 * Bake 2D CAD pattern borders/bindings, topstitching, seam puckering, and fabric weave
 * directly into UV-aligned Albedo, Trim-Overlay (transparent RGBA), and Tangent-Space Normal Maps!
 * Matches `patternMesher.ts` UV packing formula pixel-for-pixel (`flipY = false`).
 */
export function bakePatternTextures(
  project: ClothPatternProject,
  uvBounds: UVBounds2D,
  size: number = 512
): BakedPatternTextures {
  const previewAlbedoCanvas = document.createElement('canvas');
  previewAlbedoCanvas.width = size;
  previewAlbedoCanvas.height = size;
  const albCtx = previewAlbedoCanvas.getContext('2d')!;

  const trimOverlayCanvas = document.createElement('canvas');
  trimOverlayCanvas.width = size;
  trimOverlayCanvas.height = size;
  const trimCtx = trimOverlayCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const baseColor = project.pieces[0]?.color || '#d97724';
  albCtx.fillStyle = baseColor;
  albCtx.fillRect(0, 0, size, size);

  // Neutral mid-height (128) for Sobel normal baker
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);

  const toPx = (x: number, y: number): [number, number] => [
    (0.04 + ((x - uvBounds.minX) / uvBounds.span) * 0.92) * size,
    (0.04 + ((y - uvBounds.minY) / uvBounds.span) * 0.92) * size,
  ];
  const cmToPx = (cm: number): number => (cm / uvBounds.span) * 0.92 * size;

  // Build quick lookup of sewn edges so we add subtle seam puckering ripples
  const sewnEdgeSet = new Set<string>();
  for (const s of project.seams) {
    if (!s.internalLineA) sewnEdgeSet.add(`${s.pieceA}:${s.edgeA}`);
    if (!s.internalLineB) sewnEdgeSet.add(`${s.pieceB}:${s.edgeB}`);
  }

  for (let pIdx = 0; pIdx < project.pieces.length; pIdx++) {
    const piece = project.pieces[pIdx];
    if (piece.points.length < 3) continue;
    const cwInward = signedArea2D(piece) >= 0;

    // 1. Fill base piece color + subtle woven cloth micro-texture
    albCtx.save();
    tracePiecePathPx(albCtx, piece, toPx);
    albCtx.fillStyle = piece.color;
    albCtx.fill();
    albCtx.clip();

    // Subtle fabric cross-weave grid
    const weaveStep = project.fabric === 'khadi' || project.fabric === 'linen' ? 3 : project.fabric === 'denim' ? 4 : 5;
    albCtx.fillStyle = project.fabric === 'silk' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
    for (let x = 0; x < size; x += weaveStep) {
      albCtx.fillRect(x, 0, 1, size);
    }
    albCtx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < size; y += weaveStep) {
      albCtx.fillRect(0, y, size, 1);
    }

    // Secondary piece color goes onto trimOverlay too so pockets/contrast panels retain their tint on bake!
    trimCtx.save();
    tracePiecePathPx(trimCtx, piece, toPx);
    if (pIdx > 0 && piece.color.toLowerCase() !== baseColor.toLowerCase()) {
      trimCtx.fillStyle = piece.color;
      trimCtx.globalAlpha = 0.85;
      trimCtx.fill();
      trimCtx.globalAlpha = 1.0;
    }
    trimCtx.clip();

    hCtx.save();
    tracePiecePathPx(hCtx, piece, toPx);
    hCtx.clip();

    // 2. Render Borders / Bindings, Topstitching & Seam Puckering along outer edges
    for (let eIdx = 0; eIdx < piece.points.length; eIdx++) {
      const trim = piece.edgeTrims?.[eIdx];
      const isSewn = sewnEdgeSet.has(`${piece.id}:${eIdx}`);

      // Subtle seam puckering shadow & raised wave along sewn edges
      if (isSewn) {
        const { pts, nrms } = sampleEdgePx(piece, eIdx, cwInward, toPx);
        if (pts.length >= 2) {
          hCtx.save();
          hCtx.strokeStyle = 'rgba(182,182,182,0.55)';
          hCtx.lineWidth = Math.max(2.0, cmToPx(0.8));
          hCtx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const wave = Math.sin(i * 1.45) * cmToPx(0.32);
            const wx = pts[i][0] + nrms[i][0] * (cmToPx(0.35) + wave);
            const wy = pts[i][1] + nrms[i][1] * (cmToPx(0.35) + wave);
            if (i === 0) hCtx.moveTo(wx, wy);
            else hCtx.lineTo(wx, wy);
          }
          hCtx.stroke();
          hCtx.restore();

          // Soft seam shading line on albedo & trim
          const drawSeamShadow = (c: CanvasRenderingContext2D) => {
            c.save();
            traceEdgePathPx(c, piece, eIdx, toPx);
            c.strokeStyle = 'rgba(0,0,0,0.22)';
            c.lineWidth = Math.max(1.2, cmToPx(0.45));
            c.stroke();
            c.restore();
          };
          drawSeamShadow(albCtx);
          drawSeamShadow(trimCtx);
        }
      }

      if (trim?.binding) {
        const bd = trim.binding;
        // Because we clipped to the piece interior, strokeWidth = 2 * widthMm yields exactly widthMm inside!
        const bandPx = Math.max(2.5, cmToPx(bd.widthMm * 0.2));
        const drawBinding = (c: CanvasRenderingContext2D) => {
          c.save();
          traceEdgePathPx(c, piece, eIdx, toPx);
          c.strokeStyle = bd.color;
          c.lineWidth = bandPx;
          c.lineCap = 'butt';
          c.lineJoin = 'round';
          c.stroke();
          if (bd.accentStripe) {
            c.strokeStyle = '#fff3b0';
            c.lineWidth = Math.max(1.0, bandPx * 0.14);
            c.globalAlpha = 0.72;
            c.stroke();
            c.globalAlpha = 1.0;
            // Subtle dark edge line delimiting the binding band from base cloth
            c.strokeStyle = 'rgba(0,0,0,0.28)';
            c.lineWidth = Math.max(1.0, bandPx * 0.08);
            const { pts, nrms } = sampleEdgePx(piece, eIdx, cwInward, toPx);
            c.beginPath();
            for (let i = 0; i < pts.length; i++) {
              const ix = pts[i][0] + nrms[i][0] * (bandPx * 0.46);
              const iy = pts[i][1] + nrms[i][1] * (bandPx * 0.46);
              if (i === 0) c.moveTo(ix, iy);
              else c.lineTo(ix, iy);
            }
            c.stroke();
          }
          c.restore();
        };
        drawBinding(albCtx);
        drawBinding(trimCtx);

        // Raised bevel in normal heightmap for binding band thickness!
        hCtx.save();
        traceEdgePathPx(hCtx, piece, eIdx, toPx);
        hCtx.strokeStyle = 'rgb(198,198,198)';
        hCtx.lineWidth = bandPx;
        hCtx.lineJoin = 'round';
        hCtx.stroke();
        hCtx.restore();
      }

      if (trim?.topstitch) {
        const { pts, nrms } = sampleEdgePx(piece, eIdx, cwInward, toPx);
        drawTopstitchPolyline(albCtx, pts, nrms, trim.topstitch, cmToPx);
        drawTopstitchPolyline(trimCtx, pts, nrms, trim.topstitch, cmToPx);
        drawTopstitchPolyline(hCtx, pts, nrms, trim.topstitch, cmToPx, 'rgb(248,248,248)', Math.max(1.6, cmToPx(0.24)));
      }
    }

    // 3. Render Internal Lines (fold crease shadows & placket/pocket topstitches)
    for (const line of piece.internalLines || []) {
      if (!line.points || line.points.length < 2) continue;
      const { pts, nrms } = sampleInternalLinePx(line.points, toPx);
      if (line.kind === 'fold') {
        const drawFold = (c: CanvasRenderingContext2D) => {
          c.save();
          c.strokeStyle = 'rgba(0,0,0,0.22)';
          c.lineWidth = Math.max(1.5, cmToPx(0.35));
          c.beginPath();
          pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
          c.stroke();
          c.restore();
        };
        drawFold(albCtx);
        drawFold(trimCtx);
        hCtx.save();
        hCtx.strokeStyle = 'rgb(218,218,218)';
        hCtx.lineWidth = Math.max(2.0, cmToPx(0.45));
        hCtx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? hCtx.moveTo(x, y) : hCtx.lineTo(x, y)));
        hCtx.stroke();
        hCtx.restore();
      }
      if (line.topstitch) {
        drawTopstitchPolyline(albCtx, pts, nrms, line.topstitch, cmToPx, undefined, undefined, true);
        drawTopstitchPolyline(trimCtx, pts, nrms, line.topstitch, cmToPx, undefined, undefined, true);
        drawTopstitchPolyline(hCtx, pts, nrms, line.topstitch, cmToPx, 'rgb(248,248,248)', Math.max(1.6, cmToPx(0.24)), true);
      }
    }

    hCtx.restore();
    trimCtx.restore();
    albCtx.restore();
  }

  // 4. Convert height canvas to crisp tangent-space RGB normal map via fast 3x3 Sobel filter
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;
  const strength = 2.6;

  const sampleH = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x;
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y;
    return hData[(cy * size + cx) * 4] / 255.0;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const i = (y * size + x) * 4;
      nd[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nd[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nd[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nd[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  return { previewAlbedoCanvas, trimOverlayCanvas, normalCanvas };
}

export function canvasToPngBase64(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png');
}
