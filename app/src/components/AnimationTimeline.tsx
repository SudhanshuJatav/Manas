import React, { useState } from 'react';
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
} from 'lucide-react';
import type { BonePose, CustomAnimationClip, KeyframeInterpolation } from '../types';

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
  onCaptureFrameToPose: () => void;
  onUpdateClipDuration: (name: string, duration: number) => void;
  onSaveClipToLibrary: (clip: CustomAnimationClip) => void;
  bonePoses: Record<string, BonePose>;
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
  onCaptureFrameToPose,
  onUpdateClipDuration,
  onSaveClipToLibrary,
}) => {
  const [newName, setNewName] = useState('Custom_Action');
  const [creating, setCreating] = useState(false);

  const activeCustom = customClips.find((c) => c.name === activeClip) || null;
  const effDur = activeCustom ? activeCustom.duration : Math.max(duration, 1.0);
  const safeTime = Math.max(0, Math.min(effDur, currentTime));

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const t = Math.round(frac * effDur * 20) / 20;
    onScrub(t);
  };

  const stepFrame = (delta: number) => {
    const next = Math.max(0, Math.min(effDur, Math.round((safeTime + delta) * 20) / 20));
    onScrub(next);
  };

  return (
    <div className="flex h-48 shrink-0 flex-col border-t border-[#3d3d3d] bg-[#222428] text-[11px]">
      {/* Dope Sheet Header Bar */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#383838] bg-[#2a2c30] px-2.5">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[#e6e6e6]">Dope Sheet</span>
          <div className="mx-1 h-4 w-px bg-[#444]" />

          <select
            value={activeClip}
            onChange={(e) => {
              onScrub(null);
              onSelectClip(e.target.value);
            }}
            className="rounded border border-[#4a4a4a] bg-[#1b1c1f] px-2 py-0.5 text-[11px] text-[#f0f0f0] outline-none focus:border-[#4772b3]"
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
              className="flex items-center gap-1 rounded border border-[#4a4a4a] bg-[#333] px-2 py-0.5 text-[10px] font-medium text-[#e6e6e6] hover:border-[#4772b3] hover:bg-[#3d3d3d]"
            >
              <Plus className="h-3 w-3 text-[#e87a24]" /> New Clip
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-28 rounded border border-[#4772b3] bg-[#1a1a1a] px-1.5 py-0.5 text-[10px] text-white outline-none"
                placeholder="Clip Name"
              />
              <button
                onClick={() => {
                  const clean = newName.trim().replace(/\s+/g, '_') || `Custom_${customClips.length + 1}`;
                  onCreateCustomClip(clean, 2.0);
                  setCreating(false);
                }}
                className="rounded bg-[#4772b3] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#5885c7]"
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
              <label className="ml-1 flex items-center gap-1 text-[10px] text-[#aaa]">
                Dur:
                <input
                  type="number"
                  step={0.2}
                  min={0.2}
                  max={20}
                  value={activeCustom.duration}
                  onChange={(e) =>
                    onUpdateClipDuration(activeCustom.name, Math.max(0.2, parseFloat(e.target.value) || 1.0))
                  }
                  className="w-12 rounded border border-[#444] bg-[#1a1a1a] px-1 py-0.5 font-mono text-[10px] text-white"
                />
                s
              </label>
              <button
                onClick={() => onSaveClipToLibrary(activeCustom)}
                title="Save this animation to your reusable Library so any other character can use it!"
                className="flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
              >
                <Save className="h-3 w-3" /> Save to Library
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

        {/* Transport, Auto-Key, Interpolation & Keyframing */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={onToggleAutoKey}
            title="Auto-Keyframe: automatically record keyframes when you drag any IK/FK gizmo"
            className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
              autoKey
                ? 'border-rose-500 bg-rose-600/30 text-rose-200'
                : 'border-[#4a4a4a] bg-[#303236] text-[#bbb] hover:text-white'
            }`}
          >
            <Circle className={`h-2.5 w-2.5 ${autoKey ? 'fill-rose-500 text-rose-500' : 'text-[#888]'}`} />
            Auto-Key
          </button>

          <select
            value={interpolation}
            onChange={(e) => onInterpolationChange(e.target.value as KeyframeInterpolation)}
            title="Keyframe Curve Interpolation"
            className="rounded border border-[#4a4a4a] bg-[#1b1c1f] px-1.5 py-0.5 text-[10px] text-[#ddd] outline-none"
          >
            <option value="smooth">Curve: Smooth</option>
            <option value="linear">Curve: Linear</option>
            <option value="step">Curve: Step</option>
          </select>

          <button
            onClick={onCaptureFrameToPose}
            title="Freeze current playback frame into editable Pose Mode"
            className="flex items-center gap-1 rounded border border-[#4a4a4a] bg-[#333] px-2 py-0.5 text-[10px] text-[#ddd] hover:bg-[#444]"
          >
            <Camera className="h-3 w-3 text-[#7ab3ff]" /> Freeze
          </button>

          <button
            onClick={() => onInsertKeyframe(safeTime)}
            title="Insert Keyframe at current time (Shortcut: I)"
            className="flex items-center gap-1 rounded bg-[#e87a24] px-2.5 py-0.5 text-[10px] font-semibold text-black hover:bg-[#f2964b]"
          >
            <KeyRound className="h-3 w-3" /> Key (I)
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#444]" />

          <button onClick={() => onScrub(0)} className="rounded p-1 text-[#ccc] hover:bg-[#3a3a3a]" title="Start (0.00s)">
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => stepFrame(-0.05)} className="rounded p-1 text-[#ccc] hover:bg-[#3a3a3a]" title="Step Back -0.05s">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              onScrub(null);
              onTogglePlay();
            }}
            className="flex h-6 w-7 items-center justify-center rounded bg-[#4772b3] text-white hover:bg-[#5b86c7]"
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button onClick={() => stepFrame(0.05)} className="rounded p-1 text-[#ccc] hover:bg-[#3a3a3a]" title="Step Forward +0.05s">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <span className="w-20 text-center font-mono text-[10px] text-[#d6d6d6]">
            {safeTime.toFixed(2)}s / {effDur.toFixed(2)}s
          </span>

          <input
            type="range"
            min={0.2}
            max={2.0}
            step={0.1}
            value={animSpeed}
            onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            className="w-12"
            title="Playback Speed"
          />
          <span className="w-7 font-mono text-[10px] text-[#aaa]">{animSpeed.toFixed(1)}x</span>
        </div>
      </div>

      {/* Time Ruler */}
      <div className="flex h-6 shrink-0 border-b border-[#343434] bg-[#1c1e22]">
        <div className="flex w-44 shrink-0 items-center border-r border-[#383838] px-2 text-[10px] text-[#999]">
          {activeCustom ? `Tracks (${activeCustom.tracks.length})` : poseMode ? 'Pose Mode (Active)' : 'Built-In Clip'}
        </div>
        <div onClick={handleTimelineClick} className="relative flex-1 cursor-ew-resize select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span
              key={f}
              style={{ left: `${f * 100}%` }}
              className="absolute top-1 -translate-x-1/2 font-mono text-[9px] text-[#888]"
            >
              {(f * effDur).toFixed(2)}s
            </span>
          ))}
          <div
            style={{ left: `${(safeTime / effDur) * 100}%` }}
            className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-[#4772b3]"
          >
            <div className="h-2.5 w-2.5 -translate-x-[4px] rounded-sm bg-[#4772b3]" />
          </div>
        </div>
      </div>

      {/* Tracks Area */}
      <div className="flex-1 overflow-y-auto">
        {activeCustom ? (
          activeCustom.tracks.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[11px] text-[#969ba3]">
              Drag any <strong className="mx-1 text-cyan-300">Cyan IK Handle</strong> or{' '}
              <strong className="mx-1 text-amber-300">Amber FK Joint</strong> in the 3D viewport, then press{' '}
              <strong className="mx-1 text-[#e87a24]">Key (I)</strong> (or enable <strong className="mx-1 text-rose-300">Auto-Key</strong>)!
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
                  className="flex w-44 shrink-0 items-center justify-between border-r border-[#383838] px-2 text-left text-[10px] text-[#d6d6d6] hover:text-white"
                >
                  <span className="truncate">{tr.bone_name}</span>
                  <span className="font-mono text-[9px] text-[#888]">{tr.keyframes.length}kf</span>
                </button>
                <div onClick={handleTimelineClick} className="relative h-full flex-1 cursor-ew-resize">
                  {tr.keyframes.map((kf, idx) => (
                    <button
                      key={`${kf.time}-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectBone(tr.bone_name);
                        onScrub(kf.time);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onDeleteKeyframe(tr.bone_name, kf.time);
                      }}
                      title={`${tr.bone_name} @ ${kf.time.toFixed(2)}s (${kf.interpolation || 'smooth'}) — Click: jump, Right-click: delete`}
                      style={{ left: `${(kf.time / effDur) * 100}%` }}
                      className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-[#59350b] bg-[#f2a93b] hover:scale-125 hover:bg-white"
                    />
                  ))}
                  <div
                    style={{ left: `${(safeTime / effDur) * 100}%` }}
                    className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#4772b3]/70"
                  />
                </div>
              </div>
            ))
          )
        ) : (
          <div className="flex h-full items-center justify-center px-4 text-[11px] text-[#9aa0a8]">
            Previewing <strong className="mx-1 text-white">{activeClip}</strong> — Click{' '}
            <strong className="mx-1 text-[#e87a24]">+ New Clip</strong> to author your own animation, or load one from the{' '}
            <strong className="mx-1 text-emerald-300">Saved Animation Library</strong> on the right!
          </div>
        )}
      </div>
    </div>
  );
};
