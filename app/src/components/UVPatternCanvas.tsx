import React, { useEffect, useRef, useState } from 'react';
import { Brush, Eraser, FlipHorizontal2, Move, RotateCcw, Trash2 } from 'lucide-react';
import type { GarmentTextile, UVPatternGuide } from '../types';
import { fetchUvPatternGuides } from '../api';
import { SliderRow, ToggleRow } from './Controls';

interface UVPatternCanvasProps {
  slot: 'top' | 'bottom' | 'drape';
  garmentStyle: string;
  textile: GarmentTextile;
  onChange: (patch: Partial<GarmentTextile>) => void;
}

const FALLBACK_GUIDES: UVPatternGuide[] = [
  { id: 'front', label: 'Front Panel', u0: 0.05, u1: 0.48, v0: 0.12, v1: 0.88 },
  { id: 'back', label: 'Back Panel', u0: 0.52, u1: 0.95, v0: 0.12, v1: 0.88 },
];

export const UVPatternCanvas: React.FC<UVPatternCanvasProps> = ({
  slot,
  garmentStyle,
  textile,
  onChange,
}) => {
  const [guides, setGuides] = useState<UVPatternGuide[]>(FALLBACK_GUIDES);
  const [tool, setTool] = useState<'brush' | 'eraser' | 'decal'>('brush');
  const [brushColor, setBrushColor] = useState('#f2c94c');
  const [brushSize, setBrushSize] = useState(14);
  const [mirrorX, setMirrorX] = useState(false);
  const [draggingDecalId, setDraggingDecalId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const lastSyncedPaintRef = useRef<string | null>(null);

  // Load UV sewing pattern blueprints for this garment
  useEffect(() => {
    let alive = true;
    fetchUvPatternGuides(slot, garmentStyle)
      .then((list) => {
        if (alive && Array.isArray(list) && list.length > 0) {
          setGuides(list);
        }
      })
      .catch(() => {
        if (alive) setGuides(FALLBACK_GUIDES);
      });
    return () => {
      alive = false;
    };
  }, [slot, garmentStyle]);

  // Hydrate paint canvas whenever textile.uv_paint_b64 changes externally
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const incoming = textile.uv_paint_b64 || null;
    if (incoming === lastSyncedPaintRef.current) return;
    lastSyncedPaintRef.current = incoming;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!incoming) return;

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = incoming;
  }, [textile.uv_paint_b64]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(rect.width, 1)));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(rect.height, 1)));
    return { u, v, x: u * canvas.width, y: v * canvas.height };
  };

  const strokeSegment = (
    ctx: CanvasRenderingContext2D,
    a: { x: number; y: number },
    b: { x: number; y: number },
    width: number
  ) => {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = brushColor;
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (mirrorX) {
      const cw = ctx.canvas.width;
      ctx.beginPath();
      ctx.moveTo(cw - a.x, a.y);
      ctx.lineTo(cw - b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  };

  const commitPaintCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    lastSyncedPaintRef.current = dataUrl;
    onChange({ uv_paint_b64: dataUrl });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tool === 'decal') {
      const decals = textile.decals || [];
      if (!decals.length) return;
      let bestId: string | null = null;
      let bestD = 0.14;
      for (const d of decals) {
        const dist = Math.hypot(d.x - pt.u, d.y - pt.v);
        if (dist < bestD) {
          bestD = dist;
          bestId = d.id;
        }
      }
      if (bestId) {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDraggingDecalId(bestId);
      }
      return;
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPtRef.current = { x: pt.x, y: pt.y };
    strokeSegment(ctx, { x: pt.x, y: pt.y }, { x: pt.x + 0.1, y: pt.y + 0.1 }, brushSize);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tool === 'decal' && draggingDecalId) {
      const decals = (textile.decals || []).map((d) =>
        d.id === draggingDecalId
          ? { ...d, x: Math.round(pt.u * 100) / 100, y: Math.round(pt.v * 100) / 100 }
          : d
      );
      onChange({ decals });
      return;
    }
    if (!isDrawingRef.current || !lastPtRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    strokeSegment(ctx, lastPtRef.current, { x: pt.x, y: pt.y }, brushSize);
    lastPtRef.current = { x: pt.x, y: pt.y };
  };

  const handlePointerUp = () => {
    if (draggingDecalId) {
      setDraggingDecalId(null);
      return;
    }
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      lastPtRef.current = null;
      commitPaintCanvas();
    }
  };

  const handleClearPaint = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    lastSyncedPaintRef.current = null;
    onChange({ uv_paint_b64: null });
  };

  const uvOffX = textile.uv_offset_x ?? 0;
  const uvOffY = textile.uv_offset_y ?? 0;
  const uvRot = textile.uv_rotation_deg ?? 0;
  const uvScale = textile.custom_texture_scale ?? 1.0;

  return (
    <div className="space-y-2 rounded border border-white/[0.10] bg-[#1c1e23] p-2">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex rounded border border-white/[0.12] bg-[#15171b] p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => setTool('brush')}
            className={`flex items-center gap-1 rounded px-2 py-0.5 ${
              tool === 'brush' ? 'bg-white font-semibold text-black' : 'text-[#bbb] hover:text-white'
            }`}
          >
            <Brush className="h-3 w-3" /> Paint
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`flex items-center gap-1 rounded px-2 py-0.5 ${
              tool === 'eraser' ? 'bg-white text-black font-semibold ' : 'text-[#bbb] hover:text-white'
            }`}
          >
            <Eraser className="h-3 w-3" /> Erase
          </button>
          <button
            type="button"
            onClick={() => setTool('decal')}
            className={`flex items-center gap-1 rounded px-2 py-0.5 ${
              tool === 'decal' ? 'bg-white text-black font-semibold ' : 'text-[#bbb] hover:text-white'
            }`}
          >
            <Move className="h-3 w-3" /> Drag Decals
          </button>
        </div>

        <div className="flex items-center gap-1">
          <input
            type="color"
            value={brushColor}
            onChange={(e) => setBrushColor(e.target.value)}
            title="Brush Color"
            className="h-5 w-6 cursor-pointer rounded border border-white/[0.12] bg-[#222]"
          />
          <button
            type="button"
            onClick={() => setMirrorX((m) => !m)}
            title="X-Mirror Paint Symmetry"
            className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] ${
              mirrorX
                ? 'border-white bg-white text-black text-cyan-200'
                : 'border-white/[0.12] bg-[#23252a] text-[#aaa]'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" /> Sym
          </button>
          <button
            type="button"
            onClick={handleClearPaint}
            title="Clear 2D UV Paint"
            className="rounded border border-white/[0.12] bg-[#23252a] p-1 text-rose-400 hover:bg-rose-950/50"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive 2D UV Map & Sewing Pattern Viewport */}
      <div
        className="relative mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded border border-white/[0.12] select-none"
        style={{ backgroundColor: textile.primary_color || '#334155' }}
      >
        {/* Custom Texture Preview Layer */}
        {textile.custom_texture_b64 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${textile.custom_texture_b64})`,
              backgroundRepeat: 'repeat',
              backgroundSize: `${Math.max(15, 100 / Math.max(0.25, uvScale))}%`,
              backgroundPosition: `${uvOffX * 100}% ${uvOffY * 100}%`,
              opacity: textile.custom_texture_blend ?? 0.9,
              transform: `rotate(${uvRot}deg) scaleX(${textile.uv_mirror_x ? -1 : 1})`,
            }}
          />
        )}

        {/* Paint Canvas Layer */}
        <canvas
          ref={canvasRef}
          width={512}
          height={512}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`absolute inset-0 h-full w-full touch-none ${
            tool === 'decal' ? 'cursor-move' : 'cursor-crosshair'
          }`}
        />

        {/* Sewing Pattern Blueprint Overlay */}
        <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
          {[25, 50, 75].map((g) => (
            <React.Fragment key={g}>
              <line x1={g} y1={0} x2={g} y2={100} stroke="rgba(255,255,255,0.12)" strokeWidth={0.4} />
              <line x1={0} y1={g} x2={100} y2={g} stroke="rgba(255,255,255,0.12)" strokeWidth={0.4} />
            </React.Fragment>
          ))}
          {guides.map((p) => {
            const x = p.u0 * 100;
            const y = p.v0 * 100;
            const w = Math.max(2, (p.u1 - p.u0) * 100);
            const h = Math.max(2, (p.v1 - p.v0) * 100);
            return (
              <g key={p.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill="rgba(20, 26, 38, 0.14)"
                  stroke="#38bdf8"
                  strokeWidth={0.75}
                  strokeDasharray="2.4 1.6"
                  rx={1.5}
                />
                <text
                  x={x + w * 0.5}
                  y={y + Math.min(6, h * 0.25 + 3)}
                  textAnchor="middle"
                  fill="#e0f2fe"
                  fontSize="3.4"
                  fontWeight="700"
                  style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 1.2 }}
                >
                  {p.label}
                </text>
              </g>
            );
          })}
          {(textile.decals || []).map((d) => (
            <g key={d.id}>
              <circle
                cx={d.x * 100}
                cy={d.y * 100}
                r={Math.max(3.5, d.scale * 22)}
                fill="rgba(232, 122, 36, 0.18)"
                stroke="#fb923c"
                strokeWidth={0.85}
              />
              <circle cx={d.x * 100} cy={d.y * 100} r={1.8} fill="#fb923c" />
            </g>
          ))}
        </svg>
      </div>

      {tool !== 'decal' && (
        <SliderRow
          label={tool === 'eraser' ? 'Eraser Size' : 'Brush Size'}
          value={brushSize}
          min={4}
          max={48}
          step={2}
          unit="px"
          onChange={setBrushSize}
        />
      )}

      {/* UV Unwrap Transform Controls */}
      <details className="rounded border border-white/[0.10] bg-[#16181c] p-2">
        <summary className="cursor-pointer text-[10px] font-medium text-[#b8c4d9]">
          UV Transform Controls (Offset, Rotation, Mirror)
        </summary>
        <div className="mt-2 space-y-1.5">
          <SliderRow label="UV Offset X" value={uvOffX} min={-1} max={1} step={0.02} onChange={(v) => onChange({ uv_offset_x: v })} />
          <SliderRow label="UV Offset Y" value={uvOffY} min={-1} max={1} step={0.02} onChange={(v) => onChange({ uv_offset_y: v })} />
          <SliderRow label="UV Rotation" value={uvRot} min={-180} max={180} step={5} unit="°" onChange={(v) => onChange({ uv_rotation_deg: v })} />
          <ToggleRow label="Mirror Texture Horizontally" checked={Boolean(textile.uv_mirror_x)} onChange={(v) => onChange({ uv_mirror_x: v })} />
          <button
            type="button"
            onClick={() => onChange({ uv_offset_x: 0, uv_offset_y: 0, uv_rotation_deg: 0, uv_mirror_x: false })}
            className="flex w-full items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#24272d] py-1 text-[10px] text-[#ccc] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" /> Reset UV Transform
          </button>
        </div>
      </details>
    </div>
  );
};
