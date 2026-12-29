import React from 'react';
import {
  Copy,
  ClipboardPaste,
  FlipHorizontal2,
  RotateCcw,
  Save,
  Download,
  Upload,
  Trash2,
  Play,
  Sparkles,
  Crosshair,
  Bone,
} from 'lucide-react';
import type { BonePose, CustomAnimationClip } from '../types';
import { POSEABLE_BONES, type IKHandleId } from './Viewport3D';
import { QUICK_POSE_PRESETS } from '../utils/ikSolver';
import { Section, SliderRow } from './Controls';

interface AnimationStudioPanelProps {
  poseMode: boolean;
  onPoseModeChange: (v: boolean) => void;
  selectedBone: string;
  onSelectBone: (b: string) => void;
  selectedIKHandle: IKHandleId | null;
  onSelectIKHandle: (h: IKHandleId | null) => void;
  gizmoMode: 'translate' | 'rotate';
  onGizmoModeChange: (m: 'translate' | 'rotate') => void;
  bonePoses: Record<string, BonePose>;
  onUpdateBonePose: (boneId: string, patch: Partial<BonePose>) => void;
  onReplaceAllPoses: (poses: Record<string, BonePose>) => void;
  onMirrorSelectedBone: () => void;
  onMirrorFullPose: () => void;
  onCopyPose: () => void;
  onPastePose: () => void;
  hasCopiedPose: boolean;
  // Saved Reusable Animation Library
  savedLibrary: CustomAnimationClip[];
  activeCustomClip: CustomAnimationClip | null;
  onSaveClipToLibrary: (clip: CustomAnimationClip) => void;
  onLoadSavedClipOntoCharacter: (clip: CustomAnimationClip) => void;
  onDeleteSavedClip: (clipName: string) => void;
  onImportClipJson: (clip: CustomAnimationClip) => void;
  onDownloadSharedAnimLibGlb: () => void;
}

const IK_HANDLES: { id: IKHandleId; label: string; desc: string }[] = [
  { id: 'IK_Hand_L', label: 'L Hand IK', desc: '2-Bone Arm IK' },
  { id: 'IK_Hand_R', label: 'R Hand IK', desc: '2-Bone Arm IK' },
  { id: 'IK_Foot_L', label: 'L Foot IK', desc: '2-Bone Leg IK' },
  { id: 'IK_Foot_R', label: 'R Foot IK', desc: '2-Bone Leg IK' },
  { id: 'CTRL_COG', label: 'COG / Hips', desc: 'Master Root' },
];

export const AnimationStudioPanel: React.FC<AnimationStudioPanelProps> = ({
  selectedBone,
  onSelectBone,
  selectedIKHandle,
  onSelectIKHandle,
  gizmoMode,
  onGizmoModeChange,
  onPoseModeChange,
  bonePoses,
  onUpdateBonePose,
  onReplaceAllPoses,
  onMirrorSelectedBone,
  onMirrorFullPose,
  onCopyPose,
  onPastePose,
  hasCopiedPose,
  savedLibrary,
  activeCustomClip,
  onSaveClipToLibrary,
  onLoadSavedClipOntoCharacter,
  onDeleteSavedClip,
  onImportClipJson,
  onDownloadSharedAnimLibGlb,
}) => {
  const curPose: BonePose = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };

  const handleExportClipJson = (clip: CustomAnimationClip) => {
    const blob = new Blob([JSON.stringify(clip, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clip.name}.manas_anim.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as CustomAnimationClip;
      if (parsed && parsed.name && Array.isArray(parsed.tracks)) {
        onImportClipJson(parsed);
      }
    } catch {
      // invalid JSON
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-2.5 p-2.5">
      {/* 1. Rigify-Style IK Controls */}
      <Section title="Rigify IK Controls (3D Viewport Drag)" defaultOpen>
        <p className="text-[10px] leading-relaxed text-[#9aa0a8]">
          Click any handle below (or click the <strong className="text-cyan-300">cyan diamonds</strong> in 3D) and drag the 3D arrows to bend limbs naturally with 2-Bone IK!
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {IK_HANDLES.map((h) => {
            const active = selectedIKHandle === h.id;
            return (
              <button
                key={h.id}
                onClick={() => {
                  onPoseModeChange(true);
                  onSelectIKHandle(h.id);
                  onGizmoModeChange('translate');
                }}
                className={`flex items-center justify-between rounded border px-2 py-1.5 text-left transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-950/60 text-white'
                    : 'border-[#3c4048] bg-[#24262b] text-[#ccd2dc] hover:border-cyan-500/60'
                } ${h.id === 'CTRL_COG' ? 'col-span-2' : ''}`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium">
                  <Crosshair className="h-3 w-3 text-cyan-400" />
                  {h.label}
                </span>
                <span className="text-[9px] text-[#8d94a0]">{h.desc}</span>
              </button>
            );
          })}
        </div>
      </Section>

      {/* 2. Quick Pose Presets & Mirror/Clipboard */}
      <Section title="Pose Presets & Symmetry Tools" defaultOpen>
        <div className="grid grid-cols-2 gap-1">
          {Object.entries(QUICK_POSE_PRESETS).map(([k, preset]) => (
            <button
              key={k}
              onClick={() => {
                onPoseModeChange(true);
                onReplaceAllPoses(preset.poses);
              }}
              className="rounded border border-[#3e4148] bg-[#25272c] px-2 py-1 text-[10px] text-[#d8dce3] hover:border-[#e87a24] hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            onClick={onCopyPose}
            className="flex items-center justify-center gap-1 rounded border border-[#444] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#383b42]"
          >
            <Copy className="h-3 w-3" /> Copy Pose
          </button>
          <button
            onClick={onPastePose}
            disabled={!hasCopiedPose}
            className="flex items-center justify-center gap-1 rounded border border-[#444] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#383b42] disabled:opacity-40"
          >
            <ClipboardPaste className="h-3 w-3" /> Paste Pose
          </button>
          <button
            onClick={onMirrorFullPose}
            className="flex items-center justify-center gap-1 rounded border border-[#4772b3]/70 bg-[#253142] py-1 text-[10px] text-[#cfe0ff] hover:bg-[#2f415a]"
          >
            <FlipHorizontal2 className="h-3 w-3" /> Mirror Full (L↔R)
          </button>
          <button
            onClick={() => {
              onPoseModeChange(true);
              onReplaceAllPoses({});
            }}
            className="flex items-center justify-center gap-1 rounded border border-[#444] bg-[#2a2c31] py-1 text-[10px] text-rose-300 hover:bg-[#3d2626]"
          >
            <RotateCcw className="h-3 w-3" /> Reset All
          </button>
        </div>
      </Section>

      {/* 3. Direct FK Bone Fine-Tuning */}
      <Section title="FK Bone Transform (Exact Degrees)" defaultOpen>
        <div className="flex items-center gap-1.5">
          <Bone className="h-3.5 w-3.5 text-amber-400" />
          <select
            value={selectedBone}
            onChange={(e) => {
              onPoseModeChange(true);
              onSelectIKHandle(null);
              onSelectBone(e.target.value);
              onGizmoModeChange('rotate');
            }}
            className="flex-1 rounded border border-[#4a4d55] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
          >
            {['Torso & Head', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg'].map((grp) => (
              <optgroup key={grp} label={grp}>
                {POSEABLE_BONES.filter((b) => b.group === grp).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <SliderRow
          label="Rot X (Pitch)"
          value={curPose.rx}
          min={-160}
          max={160}
          step={1}
          onChange={(v) => onUpdateBonePose(selectedBone, { rx: v })}
        />
        <SliderRow
          label="Rot Y (Yaw / Twist)"
          value={curPose.ry}
          min={-160}
          max={160}
          step={1}
          onChange={(v) => onUpdateBonePose(selectedBone, { ry: v })}
        />
        <SliderRow
          label="Rot Z (Roll / Abduct)"
          value={curPose.rz}
          min={-160}
          max={160}
          step={1}
          onChange={(v) => onUpdateBonePose(selectedBone, { rz: v })}
        />

        {selectedBone === 'Hips' && (
          <div className="space-y-1.5 border-t border-[#383a40] pt-1.5">
            <div className="text-[10px] font-medium text-cyan-300">Hips Root Offset (m)</div>
            <SliderRow
              label="Move X"
              value={curPose.tx ?? 0}
              min={-0.6}
              max={0.6}
              step={0.01}
              onChange={(v) => onUpdateBonePose('Hips', { tx: v })}
            />
            <SliderRow
              label="Move Y (Crouch/Jump)"
              value={curPose.ty ?? 0}
              min={-0.7}
              max={0.5}
              step={0.01}
              onChange={(v) => onUpdateBonePose('Hips', { ty: v })}
            />
            <SliderRow
              label="Move Z"
              value={curPose.tz ?? 0}
              min={-0.6}
              max={0.6}
              step={0.01}
              onChange={(v) => onUpdateBonePose('Hips', { tz: v })}
            />
          </div>
        )}

        <div className="flex gap-1.5 pt-1">
          <button
            onClick={onMirrorSelectedBone}
            className="flex-1 rounded border border-[#444] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#383b42]"
          >
            Copy Bone L ↔ R
          </button>
          <button
            onClick={() => onUpdateBonePose(selectedBone, { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 })}
            className="rounded border border-[#444] bg-[#2a2c31] px-2.5 py-1 text-[10px] text-[#ccc] hover:bg-[#383b42]"
          >
            Zero
          </button>
        </div>
      </Section>

      {/* 4. Saved Reusable Animation Library (Works across ANY Character!) */}
      <Section title={`Saved Animation Library (${savedLibrary.length})`} defaultOpen>
        <p className="text-[10px] leading-relaxed text-[#9aa0a8]">
          Save any animation you author here, then switch to <strong>any other character</strong> and click{' '}
          <strong className="text-emerald-300">Apply</strong> to combine them!
        </p>

        <div className="flex gap-1.5">
          {activeCustomClip && (
            <button
              onClick={() => onSaveClipToLibrary(activeCustomClip)}
              className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 py-1.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
            >
              <Save className="h-3 w-3" /> Save "{activeCustomClip.name}"
            </button>
          )}
          <label className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-[#4a4d55] bg-[#27292e] py-1.5 text-[10px] text-[#d6dbe3] hover:border-[#4772b3]">
            <Upload className="h-3 w-3" /> Import .json
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>
        </div>

        {savedLibrary.length === 0 ? (
          <div className="rounded border border-dashed border-[#3b3e46] bg-[#1d1f23] p-2.5 text-center text-[10px] text-[#888f9a]">
            No saved animations yet. Click <strong>+ New Clip</strong> on the timeline, add keyframes, and hit{' '}
            <strong>Save to Library</strong>!
          </div>
        ) : (
          <div className="space-y-1.5">
            {savedLibrary.map((clip) => (
              <div
                key={clip.name}
                className="flex items-center justify-between rounded border border-[#3c4048] bg-[#1f2126] px-2 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-[#eceff4]">{clip.name}</div>
                  <div className="text-[9px] text-[#8f96a3]">
                    {clip.duration.toFixed(1)}s · {clip.tracks.length} bone tracks
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onLoadSavedClipOntoCharacter(clip)}
                    title="Apply this saved animation onto the current character"
                    className="flex items-center gap-0.5 rounded bg-emerald-600/90 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                  >
                    <Play className="h-2.5 w-2.5" /> Apply
                  </button>
                  <button
                    onClick={() => handleExportClipJson(clip)}
                    title="Download .manas_anim.json"
                    className="rounded border border-[#444] bg-[#2a2c31] p-1 text-[#bbb] hover:text-white"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => onDeleteSavedClip(clip.name)}
                    title="Delete from Library"
                    className="rounded border border-[#444] bg-[#2a2c31] p-1 text-rose-400 hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={onDownloadSharedAnimLibGlb}
          className="flex w-full items-center justify-center gap-1.5 rounded border border-[#4772b3] bg-[#253650] py-1.5 text-[10px] font-semibold text-[#dce9ff] hover:bg-[#31486b]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#7ab3ff]" /> Export Shared Godot AnimationLibrary (.glb)
        </button>
      </Section>
    </div>
  );
};
