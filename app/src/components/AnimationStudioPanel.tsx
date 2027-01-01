import React, { useState } from 'react';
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
  Hand,
  FileUp,
  Smile,
  Box,
} from 'lucide-react';
import type { BonePose, CustomAnimationClip } from '../types';
import { POSEABLE_BONES, type IKHandleId } from './Viewport3D';
import { RigPicker2D } from './RigPicker2D';
import {
  DEFAULT_HAND_STATE,
  HAND_POSE_PRESETS,
  QUICK_POSE_PRESETS,
  computeHandFingerPoses,
  type HandFingerState,
} from '../utils/ikSolver';
import { importMixamoAnimationFile } from '../utils/mixamoImporter';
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
  onBatchBonePoseChange: (patch: Record<string, BonePose>) => void;
  onReplaceAllPoses: (poses: Record<string, BonePose>) => void;
  onMirrorSelectedBone: () => void;
  onMirrorFullPose: () => void;
  onCopyPose: () => void;
  onPastePose: () => void;
  hasCopiedPose: boolean;
  expressions: Record<string, number>;
  onExpressionsChange: (next: Record<string, number>) => void;
  savedLibrary: CustomAnimationClip[];
  activeCustomClip: CustomAnimationClip | null;
  onSaveClipToLibrary: (clip: CustomAnimationClip) => void;
  onLoadSavedClipOntoCharacter: (clip: CustomAnimationClip) => void;
  onDeleteSavedClip: (clipName: string) => void;
  onImportClipJson: (clip: CustomAnimationClip) => void;
  onDownloadSharedAnimLibGlb: () => void;
  pinFeetRootIK?: boolean;
  onTogglePinFeetRootIK?: () => void;
  onError?: (msg: string) => void;
  onToast?: (msg: string) => void;
}

const IK_HANDLES: { id: IKHandleId; label: string; desc: string }[] = [
  { id: 'IK_Hand_L', label: 'L Hand IK', desc: '2-Bone Arm IK' },
  { id: 'IK_Hand_R', label: 'R Hand IK', desc: '2-Bone Arm IK' },
  { id: 'IK_Foot_L', label: 'L Foot IK', desc: '2-Bone Leg IK' },
  { id: 'IK_Foot_R', label: 'R Foot IK', desc: '2-Bone Leg IK' },
  { id: 'CTRL_COG', label: 'COG / Hips (Tail-Base Root)', desc: 'Squat IK Ready' },
];

const EXPRESSION_PRESETS: Record<string, { label: string; values: Record<string, number> }> = {
  neutral: { label: 'Neutral', values: { Smile: 0, Frown: 0, Mouth_Open: 0, Mouth_Oh: 0, Angry_Brows: 0, Blink: 0 } },
  talk: { label: 'Talk', values: { Smile: 0.25, Frown: 0, Mouth_Open: 0.65, Mouth_Oh: 0.35, Angry_Brows: 0, Blink: 0 } },
  yell: { label: 'Yell!', values: { Smile: 0, Frown: 0.6, Mouth_Open: 1.0, Mouth_Oh: 0.25, Angry_Brows: 1.0, Blink: 0 } },
  happy: { label: 'Happy', values: { Smile: 0.9, Frown: 0, Mouth_Open: 0.25, Mouth_Oh: 0, Angry_Brows: 0, Blink: 0.1 } },
  blink: { label: 'Blink', values: { Smile: 0.15, Frown: 0, Mouth_Open: 0, Mouth_Oh: 0, Angry_Brows: 0, Blink: 1.0 } },
};

export const AnimationStudioPanel: React.FC<AnimationStudioPanelProps> = ({
  selectedBone,
  onSelectBone,
  selectedIKHandle,
  onSelectIKHandle,
  onGizmoModeChange,
  onPoseModeChange,
  bonePoses,
  onUpdateBonePose,
  onBatchBonePoseChange,
  onReplaceAllPoses,
  onMirrorSelectedBone,
  onMirrorFullPose,
  onCopyPose,
  onPastePose,
  hasCopiedPose,
  expressions,
  onExpressionsChange,
  savedLibrary,
  activeCustomClip,
  onSaveClipToLibrary,
  onLoadSavedClipOntoCharacter,
  onDeleteSavedClip,
  onImportClipJson,
  onDownloadSharedAnimLibGlb,
  pinFeetRootIK = true,
  onTogglePinFeetRootIK,
  onError,
  onToast,
}) => {
  const [handSide, setHandSide] = useState<'Left' | 'Right'>('Right');
  const [syncBothHands, setSyncBothHands] = useState(true);
  const [leftHand, setLeftHand] = useState<HandFingerState>(DEFAULT_HAND_STATE);
  const [rightHand, setRightHand] = useState<HandFingerState>(DEFAULT_HAND_STATE);
  const [importingMixamo, setImportingMixamo] = useState(false);
  const [mixamoInPlace, setMixamoInPlace] = useState(true);

  const curHand = handSide === 'Left' ? leftHand : rightHand;
  const curPose: BonePose = bonePoses[selectedBone] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };

  const applyHandChange = (patch: Partial<HandFingerState>) => {
    const nextState: HandFingerState = { ...curHand, ...patch };
    if (syncBothHands) {
      setLeftHand(nextState);
      setRightHand(nextState);
      onBatchBonePoseChange({
        ...computeHandFingerPoses('Left', nextState),
        ...computeHandFingerPoses('Right', nextState),
      });
    } else if (handSide === 'Left') {
      setLeftHand(nextState);
      onBatchBonePoseChange(computeHandFingerPoses('Left', nextState));
    } else {
      setRightHand(nextState);
      onBatchBonePoseChange(computeHandFingerPoses('Right', nextState));
    }
  };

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

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as CustomAnimationClip;
      if (parsed && parsed.name && Array.isArray(parsed.tracks)) {
        onImportClipJson(parsed);
      }
    } catch (err: any) {
      onError?.(`Invalid animation JSON: ${err.message}`);
    }
    e.target.value = '';
  };

  const handleImportMixamo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingMixamo(true);
    try {
      const clip = await importMixamoAnimationFile(file, { inPlace: mixamoInPlace });
      onImportClipJson(clip);
      onToast?.(`Imported Mixamo "${clip.name}" (${clip.tracks.length} bone tracks, ${clip.duration.toFixed(1)}s)!`);
    } catch (err: any) {
      onError?.(err.message || 'Mixamo import failed');
    } finally {
      setImportingMixamo(false);
      e.target.value = '';
    }
  };

  const setExpr = (key: string, val: number) => {
    onExpressionsChange({ ...expressions, [key]: val });
  };

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 0. Visual 2D Humanoid Rig Picker */}
      <Section title="2D Rig Picker (1-Click Joint & IK Select)" defaultOpen>
        <RigPicker2D
          selectedBone={selectedBone}
          selectedIKHandle={selectedIKHandle}
          onPickBoneFK={(b) => {
            onPoseModeChange(true);
            onSelectIKHandle(null);
            onSelectBone(b);
            onGizmoModeChange('rotate');
          }}
          onPickIK={(h) => {
            onPoseModeChange(true);
            onSelectIKHandle(h);
            onGizmoModeChange('translate');
          }}
        />
      </Section>

      {/* 1. Rigify-Style Limb IK Controls */}
      <Section title="Rigify Limb IK Controls (G = Move, R = Rotate)">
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
                    ? 'border-white bg-white text-black '
                    : 'border-white/[0.10] bg-[#141417] text-[#ccd2dc] hover:border-cyan-500/60'
                } ${h.id === 'CTRL_COG' ? 'col-span-2' : ''}`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium">
                  <Crosshair className={`h-3 w-3 ${active ? 'text-black' : 'text-white'}`} />
                  {h.label}
                </span>
                <span className={`text-[9px] ${active ? 'text-zinc-700' : 'text-[#8d94a0]'}`}>{h.desc}</span>
              </button>
            );
          })}
        </div>
        {onTogglePinFeetRootIK && (
          <button
            type="button"
            data-testid="pin-feet-squat-ik-btn"
            onClick={onTogglePinFeetRootIK}
            className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[10.5px] font-medium transition ${
              pinFeetRootIK
                ? 'border-white bg-white/[0.12] text-white'
                : 'border-white/[0.10] bg-[#141417] text-zinc-400 hover:text-white'
            }`}
          >
            <span>Pin Feet on Hips / Root Move (Knees Bend)</span>
            <span className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${pinFeetRootIK ? 'bg-white text-black' : 'bg-white/10 text-zinc-400'}`}>
              {pinFeetRootIK ? 'ON' : 'OFF'}
            </span>
          </button>
        )}
      </Section>

      {/* 1b. Facial Expressions & Talking/Yelling Visemes (Godot BlendShapes) */}
      <Section title="Facial Expressions (Talking / Yelling / Blink)">
        <div className="grid grid-cols-5 gap-1">
          {Object.entries(EXPRESSION_PRESETS).map(([k, preset]) => (
            <button
              key={k}
              onClick={() => onExpressionsChange({ ...expressions, ...preset.values })}
              className="flex items-center justify-center gap-0.5 rounded border border-white/[0.10] bg-[#141417] py-1 text-[9px] font-medium text-[#dde2eb] hover:border-white hover:text-white"
            >
              <Smile className="h-2.5 w-2.5 text-white" />
              {preset.label}
            </button>
          ))}
        </div>
        <SliderRow label="Mouth Open (Talk/Yell)" value={expressions.Mouth_Open ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Mouth_Open', v)} />
        <SliderRow label="Mouth Oh (Viseme)" value={expressions.Mouth_Oh ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Mouth_Oh', v)} />
        <SliderRow label="Angry Brows (Yell)" value={expressions.Angry_Brows ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Angry_Brows', v)} />
        <SliderRow label="Blink (Eyelids)" value={expressions.Blink ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Blink', v)} />
        <SliderRow label="Smile" value={expressions.Smile ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Smile', v)} />
        <SliderRow label="Frown" value={expressions.Frown ?? 0} min={0} max={1} step={0.02} onChange={(v) => setExpr('Frown', v)} />
        <div className="flex items-start gap-2 rounded-xl border border-white/[0.09] bg-[#09090b] px-2.5 py-2 text-[10px] text-zinc-300">
          <Box className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span>
            Exported to Godot 4 with 4 prop sockets (<code className="text-white">Socket_Hand_R</code>, <code className="text-white">Socket_Hand_L</code>, <code className="text-white">Socket_Head</code>, <code className="text-white">Socket_Back</code>) for teacups, kettles &amp; trays.
          </span>
        </div>
      </Section>

      {/* 2. Palm Open/Close & Finger Curl IK Controls! */}
      <Section title="Palm Open / Close & Finger IK" defaultOpen>
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-1 rounded border border-white/[0.12] bg-[#1a1c1f] p-0.5 text-[10px]">
            {(['Left', 'Right'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setHandSide(s)}
                className={`flex-1 rounded py-1 font-medium ${
                  handSide === s ? 'bg-white text-black' : 'text-[#aaa] hover:'
                }`}
              >
                {s} Palm
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[#c5cbd6]">
            <input
              type="checkbox"
              checked={syncBothHands}
              onChange={(e) => setSyncBothHands(e.target.checked)}
            />
            Both
          </label>
        </div>

        <SliderRow
          label="Palm Open ↔ Close (Grip)"
          value={curHand.grip}
          min={-0.25}
          max={1.0}
          step={0.02}
          onChange={(v) => applyHandChange({ grip: v })}
        />
        <SliderRow
          label="Finger Spread"
          value={curHand.spread}
          min={0}
          max={1.0}
          step={0.02}
          onChange={(v) => applyHandChange({ spread: v })}
        />

        {/* 1-Click Hand Pose Presets */}
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {Object.entries(HAND_POSE_PRESETS).map(([k, hp]) => (
            <button
              key={k}
              onClick={() => applyHandChange(hp.state)}
              className="flex items-center justify-center gap-0.5 rounded border border-white/[0.10] bg-[#141417] py-1 text-[9px] text-[#dce1ea] hover:border-white hover:text-white"
            >
              <Hand className="h-2.5 w-2.5 text-white" />
              {hp.label}
            </button>
          ))}
        </div>

        {/* Fine Individual Finger Curl Offsets */}
        <details className="rounded border border-white/[0.10] bg-[#09090b] p-2">
          <summary className="cursor-pointer text-[10px] font-medium text-[#b5bcc8]">
            Individual Finger Curls (Thumb / Index / Mid / Ring / Pinky)
          </summary>
          <div className="mt-2 space-y-1.5">
            <SliderRow label="Thumb Curl" value={curHand.thumb} min={-0.8} max={0.9} step={0.02} onChange={(v) => applyHandChange({ thumb: v })} />
            <SliderRow label="Index Curl" value={curHand.index} min={-0.9} max={0.9} step={0.02} onChange={(v) => applyHandChange({ index: v })} />
            <SliderRow label="Middle Curl" value={curHand.middle} min={-0.9} max={0.9} step={0.02} onChange={(v) => applyHandChange({ middle: v })} />
            <SliderRow label="Ring Curl" value={curHand.ring} min={-0.9} max={0.9} step={0.02} onChange={(v) => applyHandChange({ ring: v })} />
            <SliderRow label="Pinky Curl" value={curHand.pinky} min={-0.9} max={0.9} step={0.02} onChange={(v) => applyHandChange({ pinky: v })} />
          </div>
        </details>
      </Section>

      {/* 3. Mixamo Animation Import & Saved Reusable Animation Library */}
      <Section title={`Mixamo Import & Saved Library (${savedLibrary.length})`} defaultOpen>
        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded bg-white text-black py-2 text-[11px] font-semibold  hover:bg-[#5885c7]">
          <FileUp className="h-3.5 w-3.5" />
          {importingMixamo ? 'Importing Mixamo...' : 'Import Mixamo Animation (.fbx / .glb)'}
          <input type="file" accept=".fbx,.glb,.gltf" onChange={handleImportMixamo} className="hidden" />
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-[#c5cbd6]">
          <input
            type="checkbox"
            checked={mixamoInPlace}
            onChange={(e) => setMixamoInPlace(e.target.checked)}
          />
          In-Place Loop (lock forward walk drift for Godot CharacterBody3D)
        </label>
        <p className="text-[9px] leading-relaxed text-[#959ca8]">
          Download any animation from <strong>mixamo.com</strong> (FBX or GLB, with or without skin). Manas world-space retargets Mixamo&apos;s T-Pose &amp; bone orientations cleanly onto your character!
        </p>

        <div className="flex gap-1.5">
          {activeCustomClip && (
            <button
              onClick={() => onSaveClipToLibrary(activeCustomClip)}
              className="flex flex-1 items-center justify-center gap-1 rounded bg-white text-black py-1.5 text-[10px] font-semibold  hover:bg-zinc-200"
            >
              <Save className="h-3 w-3" /> Save "{activeCustomClip.name}"
            </button>
          )}
          <label className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#27292e] py-1.5 text-[10px] text-[#d6dbe3] hover:border-white/[0.12]">
            <Upload className="h-3 w-3" /> Import .json
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>

        {savedLibrary.length > 0 && (
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
            {savedLibrary.map((clip) => (
              <div
                key={clip.name}
                className="flex items-center justify-between rounded border border-white/[0.10] bg-[#1f2126] px-2 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-[#eceff4]">{clip.name}</div>
                  <div className="text-[9px] text-[#8f96a3]">
                    {clip.duration.toFixed(1)}s · {clip.tracks.length} tracks
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onLoadSavedClipOntoCharacter(clip)}
                    className="flex items-center gap-0.5 rounded bg-white text-black/90 px-2 py-1 text-[10px] font-semibold  hover:bg-zinc-200"
                  >
                    <Play className="h-2.5 w-2.5" /> Apply
                  </button>
                  <button
                    onClick={() => handleExportClipJson(clip)}
                    title="Export .manas_anim.json"
                    className="rounded border border-white/[0.12] bg-[#2a2c31] p-1 text-[#bbb] hover:text-white"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => onDeleteSavedClip(clip.name)}
                    title="Delete"
                    className="rounded border border-white/[0.12] bg-[#2a2c31] p-1 text-rose-400 hover:bg-rose-950/60"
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
          className="flex w-full items-center justify-center gap-1.5 rounded border border-white/[0.12] bg-[#253650] py-1.5 text-[10px] font-semibold text-[#dce9ff] hover:bg-[#31486b]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#7ab3ff]" /> Export Shared Godot AnimationLibrary (.glb)
        </button>
      </Section>

      {/* 4. Quick Body Pose Presets & Symmetry */}
      <Section title="Body Pose Presets & Symmetry">
        <div className="grid grid-cols-2 gap-1">
          {Object.entries(QUICK_POSE_PRESETS).map(([k, preset]) => (
            <button
              key={k}
              onClick={() => {
                onPoseModeChange(true);
                onReplaceAllPoses(preset.poses);
              }}
              className="rounded border border-white/[0.10] bg-[#25272c] px-2 py-1 text-[10px] text-[#d8dce3] hover:border-white hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button onClick={onCopyPose} className="flex items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#27272a]">
            <Copy className="h-3 w-3" /> Copy Pose
          </button>
          <button onClick={onPastePose} disabled={!hasCopiedPose} className="flex items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#27272a] disabled:opacity-40">
            <ClipboardPaste className="h-3 w-3" /> Paste Pose
          </button>
          <button onClick={onMirrorFullPose} className="flex items-center justify-center gap-1 rounded border border-white/[0.12]/70 bg-[#253142] py-1 text-[10px] text-[#cfe0ff] hover:bg-[#2f415a]">
            <FlipHorizontal2 className="h-3 w-3" /> Mirror Full (L↔R)
          </button>
          <button onClick={() => { onPoseModeChange(true); onReplaceAllPoses({}); }} className="flex items-center justify-center gap-1 rounded border border-white/[0.12] bg-[#2a2c31] py-1 text-[10px] text-rose-300 hover:bg-[#3d2626]">
            <RotateCcw className="h-3 w-3" /> Reset All
          </button>
        </div>
      </Section>

      {/* 5. Direct FK Bone Fine-Tuning */}
      <Section title="FK Bone Transform (Exact Degrees)">
        <div className="flex items-center gap-1.5">
          <Bone className="h-3.5 w-3.5 text-white" />
          <select
            value={selectedBone}
            onChange={(e) => {
              onPoseModeChange(true);
              onSelectIKHandle(null);
              onSelectBone(e.target.value);
              onGizmoModeChange('rotate');
            }}
            className="flex-1 rounded border border-white/[0.12] bg-[#1a1c1f] px-2 py-1 text-[11px] text-white outline-none"
          >
            {['Torso & Head', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg'].map((grp) => (
              <optgroup key={grp} label={grp}>
                {POSEABLE_BONES.filter((b) => b.group === grp).map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <SliderRow label="Rot X (Pitch)" value={curPose.rx} min={-160} max={160} step={1} onChange={(v) => onUpdateBonePose(selectedBone, { rx: v })} />
        <SliderRow label="Rot Y (Yaw)" value={curPose.ry} min={-160} max={160} step={1} onChange={(v) => onUpdateBonePose(selectedBone, { ry: v })} />
        <SliderRow label="Rot Z (Roll)" value={curPose.rz} min={-160} max={160} step={1} onChange={(v) => onUpdateBonePose(selectedBone, { rz: v })} />

        {selectedBone === 'Hips' && (
          <div className="space-y-1.5 border-t border-white/[0.10] pt-1.5">
            <SliderRow label="Hips X" value={curPose.tx ?? 0} min={-0.6} max={0.6} step={0.01} onChange={(v) => onUpdateBonePose('Hips', { tx: v })} />
            <SliderRow label="Hips Y" value={curPose.ty ?? 0} min={-0.7} max={0.5} step={0.01} onChange={(v) => onUpdateBonePose('Hips', { ty: v })} />
            <SliderRow label="Hips Z" value={curPose.tz ?? 0} min={-0.6} max={0.6} step={0.01} onChange={(v) => onUpdateBonePose('Hips', { tz: v })} />
          </div>
        )}

        <div className="flex gap-1.5 pt-1">
          <button onClick={onMirrorSelectedBone} className="flex-1 rounded border border-white/[0.12] bg-[#2a2c31] py-1 text-[10px] text-[#ddd] hover:bg-[#27272a]">
            Copy Bone L ↔ R
          </button>
          <button onClick={() => onUpdateBonePose(selectedBone, { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 })} className="rounded border border-white/[0.12] bg-[#2a2c31] px-2.5 py-1 text-[10px] text-[#ccc] hover:bg-[#27272a]">
            Zero
          </button>
        </div>
      </Section>
    </div>
  );
};
