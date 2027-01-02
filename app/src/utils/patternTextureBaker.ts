import {
  evalPatternEdge,
  measurePatternEdgeCm,
  type ClothPatternProject,
  type ClothStamp2D,
  type PatternPiece2D,
  type TopstitchSpec,
} from './patternMesher';

const _stampImgCache = new Map<string, HTMLImageElement>();
export function getCachedStampImage(dataUrl: string, onLoad?: () => void): HTMLImageElement | null {
  if (!dataUrl) return null;
  let img = _stampImgCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    if (onLoad) img.onload = onLoad;
    img.src = dataUrl;
    _stampImgCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawClothStampOnCtx(
  ctx: CanvasRenderingContext2D,
  st: ClothStamp2D,
  toPx: (x: number, y: number) => [number, number],
  cmToPx: (cm: number) => number
): void {
  const [cx, cy] = toPx(st.x, st.y);
  const pxW = Math.max(12, cmToPx(st.sizeCm));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((st.rotationDeg * Math.PI) / 180);
  ctx.globalAlpha = Math.max(0.05, Math.min(1, st.opacity ?? 0.95));

  if (st.kind === 'image' && st.imageB64) {
    const img = getCachedStampImage(st.imageB64);
    if (img) {
      const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
      const pxH = pxW * aspect;
      ctx.drawImage(img, -pxW * 0.5, -pxH * 0.5, pxW, pxH);
    }
  } else if (st.kind === 'text') {
    const txt = (st.text || 'MANAS').trim();
    const fontFamily =
      st.fontStyle === 'serif'
        ? 'Georgia, serif'
        : st.fontStyle === 'mono'
          ? 'ui-monospace, monospace'
          : st.fontStyle === 'script'
            ? 'cursive, Georgia, serif'
            : 'system-ui, -apple-system, sans-serif';
    const fontWeight = st.fontStyle === 'bold' ? '900' : '700';
    const fontSize = Math.max(12, pxW * 0.34);
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(1.5, fontSize * 0.08);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = st.color || '#ffffff';
    ctx.fillText(txt, 0, 0);
  } else if (st.kind === 'motif') {
    const r = pxW * 0.48;
    ctx.strokeStyle = st.color || '#f2c94c';
    ctx.fillStyle = st.color || '#f2c94c';
    ctx.lineWidth = Math.max(1.8, r * 0.085);
    const m = st.motifId || 'mandala';
    if (m === 'mandala') {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.46, r * 0.36, r * 0.14, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (m === 'lotus') {
      for (const ang of [-0.65, -0.32, 0, 0.32, 0.65]) {
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, r * 0.45);
        ctx.quadraticCurveTo(-r * 0.32, -r * 0.1, 0, -r * 0.78);
        ctx.quadraticCurveTo(r * 0.32, -r * 0.1, 0, r * 0.45);
        ctx.stroke();
        ctx.restore();
      }
    } else if (m === 'om') {
      ctx.font = `bold ${r * 1.45}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ॐ', 0, 0);
    } else if (m === 'star') {
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? r : r * 0.42;
        const a = (k / 10) * Math.PI * 2 - Math.PI * 0.5;
        if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else if (m === 'bolt') {
      ctx.beginPath();
      ctx.moveTo(r * 0.15, -r * 0.9);
      ctx.lineTo(-r * 0.45, r * 0.05);
      ctx.lineTo(0, r * 0.05);
      ctx.lineTo(-r * 0.22, r * 0.9);
      ctx.lineTo(r * 0.48, -r * 0.08);
      ctx.lineTo(0.05 * r, -r * 0.08);
      ctx.closePath();
      ctx.fill();
    } else if (m === 'paisley') {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.bezierCurveTo(r * 0.85, -r * 0.35, r * 0.65, r * 0.85, 0, r * 0.82);
      ctx.bezierCurveTo(-r * 0.65, r * 0.78, -r * 0.55, -r * 0.1, 0, -r * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.2, r * 0.24, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // shield badge
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.72, -r * 0.52);
      ctx.lineTo(r * 0.62, r * 0.25);
      ctx.lineTo(0, r * 0.88);
      ctx.lineTo(-r * 0.62, r * 0.25);
      ctx.lineTo(-r * 0.72, -r * 0.52);
      ctx.closePath();
      ctx.stroke();
    }
  }

  ctx.restore();
}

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

const _textureImageCache = new Map<string, HTMLImageElement>();

/** Synchronously return a loaded HTMLImageElement if cached, or load & invoke onReady once ready. */
export function getCachedPatternImage(
  dataUrl: string | null | undefined,
  onReady?: () => void
): HTMLImageElement | null {
  if (!dataUrl) return null;
  const cached = _textureImageCache.get(dataUrl);
  if (cached) {
    if (cached.complete && cached.naturalWidth > 0) return cached;
    if (onReady) cached.addEventListener('load', onReady, { once: true });
    return null;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  if (onReady) img.addEventListener('load', onReady, { once: true });
  img.src = dataUrl;
  _textureImageCache.set(dataUrl, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawPreBakeSurfaceTexture(
  ctx: CanvasRenderingContext2D,
  project: ClothPatternProject,
  size: number,
  customImg: HTMLImageElement | null
): void {
  const mode = project.textilePattern || 'none';
  const accent = project.textileAccentColor || '#f2c94c';
  const scale = Math.max(0.25, Math.min(4.0, project.textureScale ?? 1.0));
  const rotRad = ((project.textureRotation ?? 0) * Math.PI) / 180;
  const offX = (project.textureOffsetX ?? 0) * size;
  const offY = (project.textureOffsetY ?? 0) * size;
  const opacity = Math.max(0, Math.min(1, project.textureOpacity ?? 0.95));

  // 1. Procedural Pre-Bake Textile Pattern
  if (mode !== 'none') {
    ctx.save();
    ctx.translate(size * 0.5 + offX, size * 0.5 + offY);
    ctx.rotate(rotRad);
    ctx.globalAlpha = Math.min(0.85, opacity);
    const step = Math.max(10, Math.round((size / 16) / scale));
    const half = size * 1.1;

    if (mode === 'stripes') {
      ctx.fillStyle = accent;
      for (let x = -half; x < half; x += step) {
        ctx.fillRect(x, -half, step * 0.32, half * 2);
      }
    } else if (mode === 'checks') {
      ctx.fillStyle = accent;
      ctx.globalAlpha = Math.min(0.45, opacity * 0.55);
      for (let x = -half; x < half; x += step) {
        ctx.fillRect(x, -half, step * 0.28, half * 2);
      }
      for (let y = -half; y < half; y += step) {
        ctx.fillRect(-half, y, half * 2, step * 0.28);
      }
    } else if (mode === 'dots') {
      ctx.fillStyle = accent;
      const r = Math.max(2, step * 0.16);
      for (let y = -half; y < half; y += step) {
        const shift = (Math.round(y / step) % 2) * (step * 0.5);
        for (let x = -half; x < half; x += step) {
          ctx.beginPath();
          ctx.arc(x + shift, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (mode === 'block_print') {
      ctx.strokeStyle = accent;
      ctx.fillStyle = accent;
      ctx.lineWidth = Math.max(1.2, step * 0.06);
      const r = step * 0.26;
      for (let y = -half; y < half; y += step) {
        const shift = (Math.round(y / step) % 2) * (step * 0.5);
        for (let x = -half; x < half; x += step) {
          const cx = x + shift;
          const cy = y;
          ctx.beginPath();
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx + r, cy);
          ctx.lineTo(cx, cy + r);
          ctx.lineTo(cx - r, cy);
          ctx.closePath();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (mode === 'zari_border') {
      ctx.fillStyle = accent;
      const bandH = Math.max(8, size * 0.045 / scale);
      ctx.fillRect(-half, size * 0.32, half * 2, bandH);
      ctx.fillRect(-half, size * 0.32 - bandH * 0.55, half * 2, bandH * 0.22);
    }
    ctx.restore();
  }

  // 2. Uploaded Custom Image Texture (tiled/scaled cleanly across UV space!)
  if (customImg && customImg.complete && customImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = opacity;
    const tileW = Math.max(32, size / scale);
    const aspect = customImg.naturalHeight / Math.max(1, customImg.naturalWidth);
    const tileH = Math.max(32, tileW * aspect);

    ctx.translate(size * 0.5 + offX, size * 0.5 + offY);
    ctx.rotate(rotRad);
    const span = size * 1.6;
    const nx = Math.ceil(span / tileW) + 1;
    const ny = Math.ceil(span / tileH) + 1;
    for (let iy = -ny; iy <= ny; iy++) {
      for (let ix = -nx; ix <= nx; ix++) {
        ctx.drawImage(
          customImg,
          ix * tileW - tileW * 0.5,
          iy * tileH - tileH * 0.5,
          tileW,
          tileH
        );
      }
    }
    ctx.restore();
  }
}

/**
 * Bake 2D CAD pattern pre-bake UV textures, borders/bindings, topstitching, seam puckering,
 * and fabric weave directly into UV-aligned Albedo, Trim-Overlay (transparent RGBA), and
 * Tangent-Space Normal Maps! Matches `patternMesher.ts` UV packing pixel-for-pixel (`flipY = false`).
 */
export function bakePatternTextures(
  project: ClothPatternProject,
  uvBounds: UVBounds2D,
  size: number = 512,
  onImageLoaded?: () => void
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

  const customImg = getCachedPatternImage(project.customTextureB64, onImageLoaded);
  const hasPreBakeSurface = Boolean(customImg) || (project.textilePattern && project.textilePattern !== 'none');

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

    // 1. Fill base piece color + pre-bake UV texture + subtle woven cloth micro-texture
    albCtx.save();
    tracePiecePathPx(albCtx, piece, toPx);
    albCtx.fillStyle = piece.color;
    albCtx.fill();
    albCtx.clip();

    if (hasPreBakeSurface) {
      drawPreBakeSurfaceTexture(albCtx, project, size, customImg);
    }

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

    // Secondary piece color AND pre-bake UV surface texture go onto trimOverlay so baked GLB matches 1:1!
    trimCtx.save();
    tracePiecePathPx(trimCtx, piece, toPx);
    if (pIdx > 0 && piece.color.toLowerCase() !== baseColor.toLowerCase()) {
      trimCtx.fillStyle = piece.color;
      trimCtx.globalAlpha = 0.85;
      trimCtx.fill();
      trimCtx.globalAlpha = 1.0;
    }
    trimCtx.clip();
    if (hasPreBakeSurface) {
      drawPreBakeSurfaceTexture(trimCtx, project, size, customImg);
    }

    hCtx.save();
    tracePiecePathPx(hCtx, piece, toPx);
    hCtx.clip();

    // 2. Render Borders / Bindings, Topstitching & Seam Puckering along outer edges
    for (let eIdx = 0; eIdx < piece.points.length; eIdx++) {
      const trim = piece.edgeTrims?.[eIdx];
      const isSewn = sewnEdgeSet.has(`${piece.id}:${eIdx}`);

      // Crisp tailored seam rendering — Inside (flat clean pressed seam) vs Outside (delicate micro-topstitch)
      if (isSewn) {
        const seamFinish = project.seamFinish ?? 'inside';
        const seamStrength = Math.max(0, Math.min(1, project.seamStrength ?? 0.30));
        if (seamStrength > 0.02) {
          const { pts, nrms } = sampleEdgePx(piece, eIdx, cwInward, toPx);
          if (pts.length >= 2) {
            if (seamFinish === 'inside') {
              // Clean Inside Seam: hair-thin pressed seam crease (indented slightly, NEVER thick embossed bumps!)
              const insetPx = Math.max(0.8, cmToPx(0.14));
              hCtx.save();
              hCtx.strokeStyle = `rgba(104,104,104,${(0.32 * seamStrength).toFixed(2)})`;
              hCtx.lineWidth = Math.max(0.9, cmToPx(0.12));
              hCtx.beginPath();
              for (let i = 0; i < pts.length; i++) {
                const wx = pts[i][0] + nrms[i][0] * insetPx;
                const wy = pts[i][1] + nrms[i][1] * insetPx;
                if (i === 0) hCtx.moveTo(wx, wy);
                else hCtx.lineTo(wx, wy);
              }
              hCtx.stroke();
              hCtx.restore();

              const drawCleanCrease = (c: CanvasRenderingContext2D) => {
                c.save();
                traceEdgePathPx(c, piece, eIdx, toPx);
                c.strokeStyle = `rgba(0,0,0,${(0.14 * seamStrength).toFixed(2)})`;
                c.lineWidth = Math.max(0.8, cmToPx(0.11));
                c.stroke();
                c.restore();
              };
              drawCleanCrease(albCtx);
              drawCleanCrease(trimCtx);
            } else {
              // Crisp Outside Seam: delicate tailored micro-stitch + razor-thin seam line (zero chunky scallops!)
              const insetPx = Math.max(1.2, cmToPx(0.22));
              const dashPx = Math.max(2.2, cmToPx(0.24));
              const gapPx = Math.max(1.6, cmToPx(0.18));
              const lineW = Math.max(0.9, cmToPx(0.09));

              hCtx.save();
              hCtx.strokeStyle = `rgba(164,164,164,${(0.45 * seamStrength).toFixed(2)})`;
              hCtx.lineWidth = Math.max(1.0, cmToPx(0.13));
              hCtx.setLineDash([dashPx, gapPx]);
              hCtx.beginPath();
              for (let i = 0; i < pts.length; i++) {
                const wx = pts[i][0] + nrms[i][0] * insetPx;
                const wy = pts[i][1] + nrms[i][1] * insetPx;
                if (i === 0) hCtx.moveTo(wx, wy);
                else hCtx.lineTo(wx, wy);
              }
              hCtx.stroke();
              hCtx.restore();

              const drawOutsideStitch = (c: CanvasRenderingContext2D) => {
                c.save();
                c.strokeStyle = `rgba(0,0,0,${(0.24 * seamStrength).toFixed(2)})`;
                c.lineWidth = lineW;
                c.setLineDash([dashPx, gapPx]);
                c.beginPath();
                for (let i = 0; i < pts.length; i++) {
                  const wx = pts[i][0] + nrms[i][0] * insetPx;
                  const wy = pts[i][1] + nrms[i][1] * insetPx;
                  if (i === 0) c.moveTo(wx, wy);
                  else c.lineTo(wx, wy);
                }
                c.stroke();
                c.setLineDash([]);
                traceEdgePathPx(c, piece, eIdx, toPx);
                c.strokeStyle = `rgba(0,0,0,${(0.16 * seamStrength).toFixed(2)})`;
                c.lineWidth = Math.max(0.8, cmToPx(0.10));
                c.stroke();
                c.restore();
              };
              drawOutsideStitch(albCtx);
              drawOutsideStitch(trimCtx);
            }
          }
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

    // 3c. Composite Click-to-Stamp Image, Text & Motif Decals clipped cleanly inside this panel!
    const pieceStamps = (project.stamps || []).filter((s) => s.pieceId === piece.id);
    for (const st of pieceStamps) {
      drawClothStampOnCtx(albCtx, st, toPx, cmToPx);
      drawClothStampOnCtx(trimCtx, st, toPx, cmToPx);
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

/**
 * Render an exact 1:1 UV-unwrapped PNG template of all pattern panels (before baking!)
 * with panel names, edge indices (E0, E1...), cm measurements, and color-coded seam markers.
 * Users can paint over this PNG in Photoshop / Krita / Procreate and re-upload directly onto the unbaked cloth!
 */
export function renderUvTemplatePng(
  project: ClothPatternProject,
  uvBounds: UVBounds2D,
  size: number = 1024
): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Clean dark-neutral drafting grid background
  ctx.fillStyle = '#0e0e11';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  const step = size / 16;
  for (let i = 0; i <= 16; i++) {
    const p = i * step;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
  }

  const toPx = (x: number, y: number): [number, number] => [
    (0.04 + ((x - uvBounds.minX) / uvBounds.span) * 0.92) * size,
    (0.04 + ((y - uvBounds.minY) / uvBounds.span) * 0.92) * size,
  ];

  // Draw each UV island
  for (const piece of project.pieces) {
    if (piece.points.length < 3) continue;
    ctx.save();
    tracePiecePathPx(ctx, piece, toPx);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Centroid label
    let cx = 0, cy = 0;
    for (const pt of piece.points) {
      const [px, py] = toPx(pt.x, pt.y);
      cx += px; cy += py;
    }
    cx /= piece.points.length;
    cy /= piece.points.length;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(piece.name, cx, cy);

    // Edge index + cm labels
    ctx.font = '13px monospace';
    for (let i = 0; i < piece.points.length; i++) {
      const [mx, my] = evalPatternEdge(piece.points, i, 0.5);
      const [px, py] = toPx(mx, my);
      const len = measurePatternEdgeCm(piece.points, i);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(`E${i} (${len.toFixed(0)}cm)`, px, py - 8);
    }
    ctx.restore();
  }

  // Highlight seam edges with their assigned color
  const pMap = new Map(project.pieces.map((p) => [p.id, p]));
  for (const s of project.seams) {
    const pA = pMap.get(s.pieceA);
    const pB = pMap.get(s.pieceB);
    ctx.save();
    ctx.strokeStyle = s.color || '#38bdf8';
    ctx.lineWidth = 4;
    if (pA && !s.internalLineA) {
      traceEdgePathPx(ctx, pA, s.edgeA, toPx);
      ctx.stroke();
    }
    if (pB && !s.internalLineB) {
      traceEdgePathPx(ctx, pB, s.edgeB, toPx);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Manas UV Template — ${project.name} (${size}x${size})`, 18, size - 16);

  return canvas.toDataURL('image/png');
}
