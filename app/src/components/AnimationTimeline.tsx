import React, { useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  Plus,
  KeyRound,
  Trash2,
  Camera,
  Save,
  Circle,
  Copy,
  Repeat,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BonePose, CustomAnimationClip, KeyframeInterpolation } from '../types';

export interface SelectedKeyRef {
  boneName: string; // '__ALL__' for summary row column
  time: number;
}

interface AnimationTimelineProps {
  builtInClips: string[];
  customClips: CustomAnimationClip[];
  activeClip: string;
  onSelectClip: (name: string) => void;
  playing: boolean;
  onTogglePlay: () => void;
  animSpeed: number;
  onSpeedChange: (v: number) => void;
  currentTime: number;
  duration: number;
  onScrub: (t: number | null) => void;
  poseMode: boolean;
  autoKey: boolean;
  onToggleAutoKey: () => void;
  interpolation: KeyframeInterpolation;
  onInterpolationChange: (m: KeyframeInterpolation) => void;
  selectedBone: string;
  onSelectBone: (b: string) => void;
  onCreateCustomClip: (name: string, duration: number) => void;
  onDeleteCustomClip: (name: string) => void;
  onInsertKeyframe: (time: number) => void;
  onDeleteKeyframe: (boneName: string, time: number) => void;
  onMoveKeyframe: (boneName: string, oldTime: number, newTime: number) => void;
  onMoveSummaryColumn: (oldTime: number, newTime: number) => void;
  onDuplicateSummaryColumn: (sourceTime: number, targetTime: number) => void;
  onDeleteSummaryColumn: (time: number) => void;
  onMakeLoopSeamless: () => void;
  onCaptureFrameToPose: () => void;
  onUpdateClipDuration: (name: string, duration: number) => void;
  onSaveClipToLibrary: (clip: CustomAnimationClip) => void;
  bonePoses: Record<string, BonePose>;
  fps: number;
  onFpsChange: (fps: number) => void;
}

export const AnimationTimeline: React.FC<AnimationTimelineProps> = ({
  builtInClips,
  customClips,
  activeClip,
  onSelectClip,
  playing,
  onTogglePlay,
  animSpeed,
  onSpeedChange,
  currentTime,
  duration,
  onScrub,
  poseMode,
  autoKey,
  onToggleAutoKey,
  interpolation,
  onInterpolationChange,
  selectedBone,
  onSelectBone,
  onCreateCustomClip,
  onDeleteCustomClip,
  onInsertKeyframe,
  onDeleteKeyframe,
  onMoveKeyframe,
  onMoveSummaryColumn,
  onDuplicateSummaryColumn,
  onDeleteSummaryColumn,
  onMakeLoopSeamless,
  onCaptureFrameToPose,
  onUpdateClipDuration,
  onSaveClipToLibrary,
  fps,
  onFpsChange,
}) => {
  const [newName, setNewName] = useState('Custom_Action');
  const [creating, setCreating] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [selectedKey, setSelectedKey] = useState<SelectedKeyRef | null>(null);
  const [dragState, setDragState] = useState<{
    kind: 'scrub' | 'key' | 'summary';
    boneName?: string;
    origTime: number;
    previewTime: number;
    trackRect: DOMRect;
  } | null>(null);

  const rulerRef = useRef<HTMLDivElement>(null);

  const activeCustom = customClips.find((c) => c.name === activeClip) || null;
  const effDur = activeCustom ? activeCustom.duration : Math.max(duration, 1.0);
  const safeTime = Math.max(0, Math.min(effDur, currentTime));
  const totalFrames = Math.max(1, Math.round(effDur * fps));
  const curFrame = Math.round(safeTime * fps);

  const snapTime = (raw: number) => {
    const clamped = Math.max(0, Math.min(effDur, raw));
    const frame = Math.round(clamped * fps);
    return Math.round((frame / fps) * 1000) / 1000;
  };

  const clientXToTime = (clientX: number, rect: DOMRect) => {
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
    return snapTime(frac * effDur);
  };

  // Unique sorted keyframe timestamps across all tracks for the Blender Summary Row!
  const summaryTimes: number[] = [];
  if (activeCustom) {
    const seen = new Set<number>();
    for (const tr of activeCustom.tracks) {
      for (const kf of tr.keyframes) {
        const rounded = Math.round(kf.time * 1000) / 1000;
        if (!seen.has(rounded)) {
          seen.add(rounded);
          summaryTimes.push(rounded);
        }
      }
    }
    summaryTimes.sort((a, b) => a - b);
  }

  // Global window pointer handlers while dragging playhead or keyframes (60 FPS smooth!)
  const beginDrag = (
    e: React.PointerEvent,
    kind: 'scrub' | 'key' | 'summary',
    trackEl: HTMLElement,
    origTime: number,
    boneName?: string
  ) => {
    e.stopPropagation();
    const rect = trackEl.getBoundingClientRect();
    const initT = kind === 'scrub' ? clientXToTime(e.clientX, rect) : origTime;
    if (kind === 'scrub') {
      onScrub(initT);
    } else {
      setSelectedKey({ boneName: kind === 'summary' ? '__ALL__' : boneName || '', time: origTime });
    }
    setDragState({ kind, boneName, origTime, previewTime: initT, trackRect: rect });

    const onMove = (ev: PointerEvent) => {
      const nextT = clientXToTime(ev.clientX, rect);
      setDragState((prev) => (prev ? { ...prev, previewTime: nextT } : null));
      if (kind === 'scrub') {
        onScrub(nextT);
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const finalT = clientXToTime(ev.clientX, rect);
      setDragState(null);
      if (kind === 'key' && boneName) {
        if (Math.abs(finalT - origTime) > 1e-4) {
          onMoveKeyframe(boneName, origTime, finalT);
          setSelectedKey({ boneName, time: finalT });
        }
        onSelectBone(boneName);
        onScrub(finalT);
      } else if (kind === 'summary') {
        if (Math.abs(finalT - origTime) > 1e-4) {
          onMoveSummaryColumn(origTime, finalT);
          setSelectedKey({ boneName: '__ALL__', time: finalT });
        }
        onScrub(finalT);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const stepFrame = (deltaFrames: number) => {
    const nextF = Math.max(0, Math.min(totalFrames, curFrame + deltaFrames));
    onScrub(Math.round((nextF / fps) * 1000) / 1000);
  };

  const jumpKeyframe = (dir: -1 | 1) => {
    if (!summaryTimes.length) return;
    if (dir < 0) {
      const prev = [...summaryTimes].reverse().find((t) => t < safeTime - 0.005);
      if (prev !== undefined) onScrub(prev);
    } else {
      const next = summaryTimes.find((t) => t > safeTime + 0.005);
      if (next !== undefined) onScrub(next);
    }
  };

  const tickCount = Math.min(20, Math.max(4, Math.round(4 * zoom)));
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => i / tickCount);

  return (
    <div className="flex h-56 shrink-0 flex-col border-t border-white/[0.10] bg-[#0e0e11] text-[11px] select-none">
      {/* Dope Sheet Header Bar */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.10] bg-[#141417] px-2.5">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[#e6e6e6]">Dope Sheet</span>
          <div className="mx-0.5 h-4 w-px bg-[#444]" />

          <select
            value={activeClip}
            onChange={(e) => {
              onScrub(null);
              onSelectClip(e.target.value);
            }}
            className="rounded border border-white/[0.12] bg-[#09090b] px-2 py-0.5 text-[11px] text-[#f0f0f0] outline-none focus:border-white/[0.12]"
          >
            <option value="BindPose">Bind Pose (Rest)</option>
            <optgroup label="Built-In Animations">
              {builtInClips.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </optgroup>
            {customClips.length > 0 && (
              <optgroup label="Character Custom Clips">
                {customClips.map((c) => (
                  <option key={c.name} value={c.name}>
                    ★ {c.name} ({c.duration.toFixed(1)}s)
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {!creating ? (
            <button
              onClick={() => setCreating(true)}
              className="flex items-center gap-1 rounded border border-white/[0.12] bg-[#333] px-2 py-0.5 text-[10px] font-medium text-[#e6e6e6] hover:border-white/[0.12] hover:bg-[#3d3d3d]"
            >
              <Plus className="h-3 w-3 text-white" /> New Clip
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-28 rounded border border-white/[0.12] bg-[#1a1a1a] px-1.5 py-0.5 text-[10px] text-white outline-none"
                placeholder="Clip Name"
              />
              <button
                onClick={() => {
                  const clean = newName.trim().replace(/\s+/g, '_') || `Custom_${customClips.length + 1}`;
                  onCreateCustomClip(clean, 2.0);
                  setCreating(false);
                }}
                className="rounded bg-white text-black px-2 py-0.5 text-[10px] font-semibold  hover:bg-[#5885c7]"
              >
                Create
              </button>
              <button
                onClick={() => setCreating(false)}
                className="rounded px-1.5 py-0.5 text-[10px] text-[#aaa] hover:text-white"
              >
                Cancel
              </button>
            </div>
          )}

          {activeCustom && (
            <>
              <label className="ml-0.5 flex items-center gap-1 text-[10px] text-[#aaa]">
                Dur:
                <input
                  type="number"
                  step={0.2}
                  min={0.2}
                  max={30}
                  value={activeCustom.duration}
                  onChange={(e) =>
                    onUpdateClipDuration(activeCustom.name, Math.max(0.2, parseFloat(e.target.value) || 1.0))
                  }
                  className="w-11 rounded border border-white/[0.12] bg-[#1a1a1a] px-1 py-0.5 font-mono text-[10px] text-white"
                />
                s
              </label>

              <button
                onClick={onMakeLoopSeamless}
                title="Copy Frame 0 pose to final frame so this animation loops seamlessly in Godot"
                className="flex items-center gap-1 rounded border border-white/[0.12] bg-[#2e3138] px-1.5 py-0.5 text-[10px] text-cyan-200 hover:border-cyan-500"
              >
                <Repeat className="h-3 w-3" /> Loop
              </button>

              {selectedKey && (
                <>
                  <button
                    onClick={() => {
                      const target = snapTime(Math.min(effDur, selectedKey.time + 4 / fps));
                      onDuplicateSummaryColumn(selectedKey.time, target);
                      setSelectedKey({ boneName: '__ALL__', time: target });
                      onScrub(target);
                    }}
                    title="Duplicate selected pose column (Shift+D)"
                    className="flex items-center gap-0.5 rounded border border-white/[0.12] bg-[#2e3138] px-1.5 py-0.5 text-[10px] text-[#e6e6e6] hover:border-white"
                  >
                    <Copy className="h-2.5 w-2.5" /> Dup
                  </button>
                  <button
                    onClick={() => {
                      if (selectedKey.boneName === '__ALL__') {
                        onDeleteSummaryColumn(selectedKey.time);
                      } else {
                        onDeleteKeyframe(selectedKey.boneName, selectedKey.time);
                      }
                      setSelectedKey(null);
                    }}
                    title="Delete selected keyframe (X / Del)"
                    className="rounded border border-rose-800/60 bg-rose-950/50 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-900/60"
                  >
                    Del Key
                  </button>
                </>
              )}

              <button
                onClick={() => onSaveClipToLibrary(activeCustom)}
                title="Save this animation to your reusable Library"
                className="flex items-center gap-1 rounded bg-white text-black px-2 py-0.5 text-[10px] font-semibold  hover:bg-zinc-200"
              >
                <Save className="h-3 w-3" /> Save
              </button>
              <button
                onClick={() => onDeleteCustomClip(activeCustom.name)}
                title="Remove Clip from Character"
                className="rounded p-1 text-[#aa6666] hover:bg-[#3a2222] hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Transport, FPS, Auto-Key & Keyframing */}
        <div className="flex items-center gap-1">
          <select
            value={fps}
            onChange={(e) => onFpsChange(Number(e.target.value))}
            title="Timeline Frame Rate"
            className="rounded border border-white/[0.12] bg-[#09090b] px-1 py-0.5 font-mono text-[9px] text-[#bbb]"
          >
            <option value={24}>24fps</option>
            <option value={30}>30fps</option>
          </select>

          <button
            onClick={onToggleAutoKey}
            title="Auto-Keyframe: automatically record keyframes when dragging any IK/FK gizmo"
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
              autoKey
                ? 'border-rose-500 bg-rose-600/30 text-rose-200'
                : 'border-white/[0.12] bg-[#303236] text-[#bbb] hover:text-white'
            }`}
          >
            <Circle className={`h-2.5 w-2.5 ${autoKey ? 'fill-rose-500 text-rose-500' : 'text-[#888]'}`} />
            Auto
          </button>

          <select
            value={interpolation}
            onChange={(e) => onInterpolationChange(e.target.value as KeyframeInterpolation)}
            title="Keyframe Curve Interpolation"
            className="rounded border border-white/[0.12] bg-[#09090b] px-1 py-0.5 text-[10px] text-[#ddd] outline-none"
          >
            <option value="smooth">Smooth</option>
            <option value="linear">Linear</option>
            <option value="step">Step</option>
          </select>

          <button
            onClick={onCaptureFrameToPose}
            title="Freeze current playback frame into editable Pose Mode"
            className="flex items-center gap-1 rounded border border-white/[0.12] bg-[#333] px-1.5 py-0.5 text-[10px] text-[#ddd] hover:bg-[#444]"
          >
            <Camera className="h-3 w-3 text-[#7ab3ff]" /> Freeze
          </button>

          <button
            onClick={() => onInsertKeyframe(safeTime)}
            title="Insert Keyframe at current frame (Shortcut: I)"
            className="flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-black hover:bg-zinc-200"
          >
            <KeyRound className="h-3 w-3" /> Key (I)
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#444]" />

          <button onClick={() => onScrub(0)} className="rounded p-0.5 text-[#ccc] hover:bg-[#3a3a3a]" title="Start (Shift+Left)">
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => stepFrame(-1)} className="rounded p-0.5 text-[#ccc] hover:bg-[#3a3a3a]" title="Prev Frame (Left Arrow)">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              onScrub(null);
              onTogglePlay();
            }}
            className="flex h-6 w-6 items-center justify-center rounded bg-white text-black  hover:bg-[#5b86c7]"
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button onClick={() => stepFrame(1)} className="rounded p-0.5 text-[#ccc] hover:bg-[#3a3a3a]" title="Next Frame (Right Arrow)">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <span
            onClick={() => jumpKeyframe(1)}
            title="Current Frame / Total Frames (Up/Down jumps keyframes)"
            className="w-24 cursor-pointer text-center font-mono text-[10px] text-[#d6d6d6]"
          >
            F{curFrame}/{totalFrames} ({safeTime.toFixed(2)}s)
          </span>

          <input
            type="range"
            min={0.2}
            max={2.0}
            step={0.1}
            value={animSpeed}
            onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            className="w-10"
            title="Playback Speed"
          />
          <button onClick={() => setZoom((z) => Math.max(1, z - 0.5))} className="rounded p-0.5 text-[#999] hover:text-white" title="Zoom Out">
            <ZoomOut className="h-3 w-3" />
          </button>
          <button onClick={() => setZoom((z) => Math.min(4, z + 0.5))} className="rounded p-0.5 text-[#999] hover:text-white" title="Zoom In">
            <ZoomIn className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Scrollable Horizontal Zoom Container */}
      <div className="flex flex-1 flex-col overflow-x-auto overflow-y-hidden">
        <div style={{ minWidth: `${Math.round(zoom * 100)}%` }} className="flex h-full flex-col">
          {/* Draggable Time Ruler */}
          <div className="flex h-6 shrink-0 border-b border-white/[0.10] bg-[#09090b]">
            <div className="sticky left-0 z-20 flex w-44 shrink-0 items-center justify-between border-r border-white/[0.10] bg-[#09090b] px-2 text-[10px] text-[#999]">
              <span>{activeCustom ? `Tracks (${activeCustom.tracks.length})` : poseMode ? 'Pose Mode' : 'Built-In'}</span>
              {dragState && (
                <span className="font-mono text-[9px] text-[#f2a93b]">
                  → {dragState.previewTime.toFixed(2)}s
                </span>
              )}
            </div>
            <div
              ref={rulerRef}
              onPointerDown={(e) => beginDrag(e, 'scrub', e.currentTarget, safeTime)}
              className="relative flex-1 cursor-ew-resize"
            >
              {ticks.map((f) => (
                <span
                  key={f}
                  style={{ left: `${f * 100}%` }}
                  className="pointer-events-none absolute top-1 -translate-x-1/2 font-mono text-[9px] text-[#888]"
                >
                  {Math.round(f * totalFrames)}f
                </span>
              ))}
              <div
                style={{ left: `${(safeTime / effDur) * 100}%` }}
                className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-white text-black"
              >
                <div className="h-2.5 w-2.5 -translate-x-[4px] rounded-sm bg-white text-black" />
              </div>
            </div>
          </div>

          {/* Blender Master Summary Row — Drag any diamond to slide the ENTIRE pose column left/right! */}
          {activeCustom && summaryTimes.length > 0 && (
            <div className="flex h-6 shrink-0 items-center border-b border-white/[0.10] bg-[#2a2e38]">
              <div className="sticky left-0 z-20 flex w-44 shrink-0 items-center justify-between border-r border-white/[0.10] bg-[#2a2e38] px-2 text-[10px] font-semibold text-[#f5c86b]">
                <span>◆ All Bones Summary</span>
                <span className="font-mono text-[9px] text-[#a8b0be]">{summaryTimes.length} poses</span>
              </div>
              <div
                onPointerDown={(e) => beginDrag(e, 'scrub', e.currentTarget, safeTime)}
                className="relative h-full flex-1 cursor-ew-resize"
              >
                {summaryTimes.map((t) => {
                  const isDraggingThis = dragState?.kind === 'summary' && Math.abs(dragState.origTime - t) < 1e-4;
                  const dispT = isDraggingThis ? dragState.previewTime : t;
                  const isSel = selectedKey?.boneName === '__ALL__' && Math.abs(selectedKey.time - t) < 1e-4;
                  return (
                    <div
                      key={t}
                      onPointerDown={(e) => beginDrag(e, 'summary', e.currentTarget.parentElement!, t)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onDeleteSummaryColumn(t);
                      }}
                      title={`Drag to retime ALL bones at ${t.toFixed(2)}s (F${Math.round(t * fps)}) · Right-click: delete column`}
                      style={{ left: `${(dispT / effDur) * 100}%` }}
                      className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-grab border active:cursor-grabbing ${
                        isDraggingThis
                          ? 'z-30 scale-125 border-white bg-cyan-400'
                          : isSel
                          ? 'z-20 scale-115 border-white bg-[#ff9f1c]'
                          : 'border-white/[0.16] bg-[#f5b841] hover:scale-125 hover:bg-white'
                      }`}
                    />
                  );
                })}
                <div
                  style={{ left: `${(safeTime / effDur) * 100}%` }}
                  className="pointer-events-none absolute bottom-0 top-0 w-px bg-white text-black/80"
                />
              </div>
            </div>
          )}

          {/* Individual Bone Tracks Area */}
          <div className="flex-1 overflow-y-auto">
            {activeCustom ? (
              activeCustom.tracks.length === 0 ? (
                <div className="flex h-full items-center justify-center text-[11px] text-[#969ba3]">
                  Drag any <strong className="mx-1 text-zinc-200">Cyan IK Handle</strong> or{' '}
                  <strong className="mx-1 text-zinc-200">Amber FK Joint</strong>, then press{' '}
                  <strong className="mx-1 text-white">I</strong> (or turn on <strong className="mx-1 text-rose-300">Auto</strong>)!
                </div>
              ) : (
                activeCustom.tracks.map((tr) => (
                  <div
                    key={tr.bone_name}
                    className={`flex h-6 items-center border-b border-[#2c2e33] ${
                      selectedBone === tr.bone_name ? 'bg-[#2c3545]' : 'bg-[#232529]'
                    }`}
                  >
                    <button
                      onClick={() => onSelectBone(tr.bone_name)}
                      className={`sticky left-0 z-10 flex w-44 shrink-0 items-center justify-between border-r border-white/[0.10] px-2 text-left text-[10px] hover:text-white ${
                        selectedBone === tr.bone_name ? 'bg-[#2c3545] text-white' : 'bg-[#232529] text-[#d6d6d6]'
                      }`}
                    >
                      <span className="truncate">{tr.bone_name}</span>
                      <span className="font-mono text-[9px] text-[#888]">{tr.keyframes.length}kf</span>
                    </button>
                    <div
                      onPointerDown={(e) => beginDrag(e, 'scrub', e.currentTarget, safeTime)}
                      className="relative h-full flex-1 cursor-ew-resize"
                    >
                      {tr.keyframes.map((kf, idx) => {
                        const isDraggingThis =
                          (dragState?.kind === 'key' &&
                            dragState.boneName === tr.bone_name &&
                            Math.abs(dragState.origTime - kf.time) < 1e-4) ||
                          (dragState?.kind === 'summary' && Math.abs(dragState.origTime - kf.time) < 1e-4);
                        const dispT = isDraggingThis && dragState ? dragState.previewTime : kf.time;
                        const isSel =
                          (selectedKey?.boneName === tr.bone_name || selectedKey?.boneName === '__ALL__') &&
                          Math.abs((selectedKey?.time ?? -99) - kf.time) < 1e-4;
                        return (
                          <div
                            key={`${kf.time}-${idx}`}
                            onPointerDown={(e) =>
                              beginDrag(e, 'key', e.currentTarget.parentElement!, kf.time, tr.bone_name)
                            }
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onDeleteKeyframe(tr.bone_name, kf.time);
                            }}
                            title={`${tr.bone_name} @ ${kf.time.toFixed(2)}s (F${Math.round(kf.time * fps)}) — Drag to move, Right-click: delete`}
                            style={{ left: `${(dispT / effDur) * 100}%` }}
                            className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-grab border active:cursor-grabbing ${
                              isDraggingThis
                                ? 'z-30 scale-125 border-white bg-cyan-400'
                                : isSel
                                ? 'z-20 border-white bg-[#ff9f1c]'
                                : 'border-white/[0.16] bg-[#f2a93b] hover:scale-125 hover:bg-white'
                            }`}
                          />
                        );
                      })}
                      <div
                        style={{ left: `${(safeTime / effDur) * 100}%` }}
                        className="pointer-events-none absolute bottom-0 top-0 w-px bg-white text-black/70"
                      />
                    </div>
                  </div>
                ))
              )
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-[11px] text-[#9aa0a8]">
                Previewing <strong className="mx-1 text-white">{activeClip}</strong> — Click{' '}
                <strong className="mx-1 text-white">+ New Clip</strong> or import a Mixamo animation on the right to drag &amp; edit keyframes!
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
