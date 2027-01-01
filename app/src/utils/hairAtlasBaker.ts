/**
 * Manas Hair Loom — Procedural Dual-Mode Strand Texture Atlas Baker.
 * Generates crisp Albedo+Alpha and Anisotropic Tangent-Space Normal maps for:
 *  - 'stylized_locks': Sculpted glossy stylized lock shader with root AO & crisp sheen band.
 *  - 'alpha_cards': 4-lane game-ready hair card atlas (foundation, layered, wispy, flyaway)
 *    with tapered strand tips, individual fibers, and alpha-cutout mask for Godot 4 & Three.js.
 */

export interface HairAtlasColors {
  rootColor: string;
  midColor: string;
  tipColor: string;
  graying: number; // 0..1
  oiledSheen: number; // 0..1
  geometryMode: 'stylized_locks' | 'alpha_cards';
}

export interface BakedHairAtlas {
  albedoCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  albedoDataUrl: string;
  normalDataUrl: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#1a1410').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return [26, 20, 16];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function bakeHairLoomAtlas(
  opts: HairAtlasColors,
  size = 512
): BakedHairAtlas {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nctx = normalCanvas.getContext('2d')!;

  const rootRgb = hexToRgb(opts.rootColor);
  const midRgb = hexToRgb(opts.midColor);
  const tipRgb = hexToRgb(opts.tipColor);
  const gray = clamp(opts.graying ?? 0, 0, 1);
  const sheen = clamp(opts.oiledSheen ?? 0.3, 0, 1);
  const rand = seededRand(40491);

  // Fill neutral normal background (128, 128, 255)
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, size, size);

  const sampleColor = (v: number, brightnessJitter: number, isGrayStrand: boolean): string => {
    let r: number;
    let g: number;
    let b: number;
    if (v < 0.5) {
      const t = v / 0.5;
      r = lerp(rootRgb[0], midRgb[0], t);
      g = lerp(rootRgb[1], midRgb[1], t);
      b = lerp(rootRgb[2], midRgb[2], t);
    } else {
      const t = (v - 0.5) / 0.5;
      r = lerp(midRgb[0], tipRgb[0], t);
      g = lerp(midRgb[1], tipRgb[1], t);
      b = lerp(midRgb[2], tipRgb[2], t);
    }
    if (isGrayStrand) {
      r = lerp(r, 206, 0.82);
      g = lerp(g, 206, 0.82);
      b = lerp(b, 212, 0.82);
    }
    // Root ambient occlusion + anisotropic glossy sheen band around v = 0.34
    const rootAo = 0.62 + 0.38 * clamp(v * 2.2, 0, 1);
    const sheenBand = Math.exp(-Math.pow((v - 0.34) / 0.16, 2)) * (18 + 46 * sheen);
    const cr = clamp(Math.round(r * rootAo + brightnessJitter + sheenBand), 6, 250);
    const cg = clamp(Math.round(g * rootAo + brightnessJitter + sheenBand), 6, 250);
    const cb = clamp(Math.round(b * rootAo + brightnessJitter + sheenBand), 6, 250);
    return `rgb(${cr},${cg},${cb})`;
  };

  if (opts.geometryMode === 'stylized_locks') {
    // Full-opacity sculpted stylized lock texture with vertical flow grooves and glossy specular ridge
    for (let y = 0; y < size; y++) {
      const v = y / (size - 1);
      ctx.fillStyle = sampleColor(v, 0, false);
      ctx.fillRect(0, y, size, 1);
    }
    // Paint sculpted vertical strand bands + subtle grooves
    const nStrips = 84;
    for (let i = 0; i < nStrips; i++) {
      const x = (i / nStrips) * size + (rand() - 0.5) * (size / nStrips) * 0.4;
      const w = (size / nStrips) * (0.55 + rand() * 0.75);
      const isGray = rand() < gray * 0.75;
      const jitter = (rand() - 0.5) * 26;
      const grad = ctx.createLinearGradient(x, 0, x, size);
      grad.addColorStop(0.0, sampleColor(0.0, jitter - 12, isGray));
      grad.addColorStop(0.35, sampleColor(0.35, jitter + 14, isGray));
      grad.addColorStop(0.75, sampleColor(0.75, jitter + 4, isGray));
      grad.addColorStop(1.0, sampleColor(1.0, jitter - 8, isGray));
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.2, w);
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      const sway = (rand() - 0.5) * (size * 0.018);
      ctx.bezierCurveTo(x + sway, size * 0.35, x - sway, size * 0.7, x + sway * 0.4, size);
      ctx.stroke();

      // Matching subtle cylindrical ridge normal
      const nGrad = nctx.createLinearGradient(x - w * 0.6, 0, x + w * 0.6, 0);
      nGrad.addColorStop(0.0, 'rgba(92,128,248,0.45)');
      nGrad.addColorStop(0.5, 'rgba(128,128,255,0.45)');
      nGrad.addColorStop(1.0, 'rgba(164,128,248,0.45)');
      nctx.fillStyle = nGrad;
      nctx.fillRect(x - w * 0.6, 0, w * 1.2, size);
    }
    ctx.globalAlpha = 1.0;
  } else {
    // 4-Lane Game-Ready Alpha Hair Card Atlas!
    // Lane 0 (0..0.25): Dense foundation card
    // Lane 1 (0.25..0.50): Classic tapered strand clump
    // Lane 2 (0.50..0.75): Feathered split-tip wispy lock
    // Lane 3 (0.75..1.00): Fine flyaways / beard micro-strands
    ctx.clearRect(0, 0, size, size);
    const laneConfigs = [
      { x0: 0.0, x1: 0.25, strands: 110, spread: 0.84, minLen: 0.78, maxLen: 0.99, width: 2.6, tipPinch: 0.45 },
      { x0: 0.25, x1: 0.5, strands: 92, spread: 0.78, minLen: 0.72, maxLen: 0.98, width: 2.3, tipPinch: 0.65 },
      { x0: 0.5, x1: 0.75, strands: 76, spread: 0.74, minLen: 0.62, maxLen: 0.97, width: 2.0, tipPinch: 0.82 },
      { x0: 0.75, x1: 1.0, strands: 58, spread: 0.68, minLen: 0.54, maxLen: 0.96, width: 1.75, tipPinch: 0.88 },
    ];

    const scalePx = size / 512;

    for (const lane of laneConfigs) {
      const lx0 = lane.x0 * size;
      const lw = (lane.x1 - lane.x0) * size;
      const cx = lx0 + lw * 0.5;

      // Soft solid root core for Lanes 0 & 1 (feathered at top so roots NEVER look like square stickers!)
      if (lane.x0 < 0.5) {
        const coreGrad = ctx.createLinearGradient(cx, 0, cx, size * 0.78);
        coreGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
        coreGrad.addColorStop(0.14, sampleColor(0.12, -12, false));
        coreGrad.addColorStop(0.52, sampleColor(0.42, -5, false));
        coreGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
        ctx.fillStyle = coreGrad;
        ctx.globalAlpha = lane.x0 === 0 ? 0.88 : 0.68;
        ctx.beginPath();
        ctx.moveTo(cx - lw * 0.28, size * 0.06);
        ctx.quadraticCurveTo(cx, size * 0.01, cx + lw * 0.28, size * 0.06);
        ctx.quadraticCurveTo(cx + lw * 0.32, size * 0.48, cx, size * 0.80);
        ctx.quadraticCurveTo(cx - lw * 0.32, size * 0.48, cx - lw * 0.28, size * 0.06);
        ctx.closePath();
        ctx.fill();
      }

      // Draw crisp individual hair fibers with staggered feathered roots & tapered tips!
      for (let i = 0; i < lane.strands; i++) {
        const uNorm = (rand() - 0.5) * 2.0; // -1..1
        const rootOffset = uNorm * lw * 0.44 * lane.spread;
        const startX = cx + rootOffset;
        // Stagger root start naturally along a gentle arch (edges start slightly lower than center)
        const startY = (0.02 + Math.abs(uNorm) * 0.07 + rand() * 0.09) * size;
        const lenFrac = lerp(lane.minLen, lane.maxLen, Math.pow(rand(), 0.75)) * (1.0 - Math.abs(uNorm) * 0.20);
        const endY = clamp(startY + lenFrac * (size - startY), size * 0.30, size * 0.99);
        const pinchTarget = cx + rootOffset * (1.0 - lane.tipPinch) + (rand() - 0.5) * lw * 0.14;
        const midWave1 = (rand() - 0.5) * lw * 0.16;
        const midWave2 = (rand() - 0.5) * lw * 0.18;

        const isGray = rand() < gray * 0.82;
        const jitter = (rand() - 0.5) * 32;
        const strokeGrad = ctx.createLinearGradient(startX, startY, pinchTarget, endY);
        strokeGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
        strokeGrad.addColorStop(0.11, sampleColor(0.08, jitter - 12, isGray));
        strokeGrad.addColorStop(0.35, sampleColor(0.34, jitter + 16, isGray));
        strokeGrad.addColorStop(0.76, sampleColor(0.75, jitter + 4, isGray));
        strokeGrad.addColorStop(0.92, sampleColor(0.94, jitter - 6, isGray));
        strokeGrad.addColorStop(1.0, 'rgba(0,0,0,0)');

        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = Math.max(1.2, lane.width * scalePx * (0.78 + rand() * 0.72));
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.94;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(
          lerp(startX, pinchTarget, 0.33) + midWave1,
          lerp(startY, endY, 0.33),
          lerp(startX, pinchTarget, 0.68) + midWave2,
          lerp(startY, endY, 0.68),
          pinchTarget,
          endY
        );
        ctx.stroke();

        // Subtle anisotropic normal stroke
        const nx = clamp(Math.round(128 + (uNorm * 42) + (rand() - 0.5) * 20), 68, 188);
        nctx.strokeStyle = `rgba(${nx},134,244,0.55)`;
        nctx.lineWidth = Math.max(1.2, lane.width * scalePx * 0.9);
        nctx.beginPath();
        ctx.moveTo(startX, startY);
        nctx.bezierCurveTo(
          lerp(startX, pinchTarget, 0.33) + midWave1,
          lerp(startY, endY, 0.33),
          lerp(startX, pinchTarget, 0.68) + midWave2,
          lerp(startY, endY, 0.68),
          pinchTarget,
          endY
        );
        nctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    }
  }

  return {
    albedoCanvas,
    normalCanvas,
    albedoDataUrl: albedoCanvas.toDataURL('image/png'),
    normalDataUrl: normalCanvas.toDataURL('image/png'),
  };
}
