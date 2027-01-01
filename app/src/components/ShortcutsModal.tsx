import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS = [
  {
    title: 'Blender Modal Posing & Rigify Controls',
    items: [
      ['G + Mouse', 'Modal Grab / Move active IK Handle with live mouse movement'],
      ['R + Mouse', 'Modal Rotate active FK Bone with live mouse movement'],
      ['X / Y / Z', 'Lock modal Grab or Rotate to X, Y, or Z axis (press again for Free)'],
      ['Shift (Hold)', 'Fine precision mode during modal Grab or Rotate'],
      ['LMB / Enter', 'Confirm modal Grab or Rotate and commit pose'],
      ['RMB / Esc', 'Cancel modal Grab or Rotate and restore previous pose'],
      ['I', 'Insert Keyframe on current pose'],
      ['Alt + R / Alt + G', 'Reset selected bone rotation / position to zero'],
      ['Ctrl + C / V', 'Copy / Paste current full-body pose'],
      ['Ctrl + Shift + V', 'Mirror full pose Left ↔ Right'],
    ],
  },
  {
    title: 'Timeline & Playback',
    items: [
      ['Space', 'Play / Pause animation (or Cloth Simulation in Pattern Studio)'],
      ['← / →', 'Step 1 frame backward / forward'],
      ['Shift + ←', 'Jump playhead to start (0.00s)'],
      ['Drag Diamond', 'Retime individual bone keyframe or full pose column'],
      ['Shift + D', 'Duplicate keyframe column at playhead (+0.25s)'],
      ['Del / Backspace', 'Delete keyframe column at playhead'],
    ],
  },
  {
    title: '3D Viewport & Global History',
    items: [
      ['Numpad 1 / 3 / 7', 'Front / Right Side / Top camera view'],
      ['Numpad 9', 'Back camera view'],
      ['Shift / MMB Drag', 'Always-on 3D camera orbit (even while sculpting hair or body)'],
      ['Z', 'Toggle Wireframe overlay (outside Pose Mode)'],
      ['Ctrl + Z', 'Undo (Character, Pattern Studio, Wardrobe, Hair, or Pose)'],
      ['Ctrl + Shift + Z', 'Redo (or Ctrl + Y)'],
      ['?', 'Toggle this Keyboard Shortcuts Cheatsheet'],
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/[0.14] bg-[#121215] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5 text-[13px] font-semibold text-white">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-white text-black">
              <Keyboard className="h-4 w-4" />
            </div>
            Blender Keyboard Shortcuts — Manas v6.0
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[75vh] gap-3.5 overflow-y-auto p-5">
          {GROUPS.map((g) => (
            <div key={g.title} className="rounded-2xl border border-white/[0.09] bg-[#16161a] p-4">
              <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                {g.title}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {g.items.map(([key, desc]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.06] bg-[#09090b] px-3 py-2 text-[11px]"
                  >
                    <kbd className="shrink-0 rounded-lg border border-white/[0.16] bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                      {key}
                    </kbd>
                    <span className="text-right text-[10.5px] text-zinc-300">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
