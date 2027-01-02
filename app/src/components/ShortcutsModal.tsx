import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS = [
  {
    title: 'Blender Modal Transform (Pose Mode & 3D Cloth)',
    items: [
      ['G + Mouse', 'Modal Grab / Move active IK Handle or 3D Cloth Panel'],
      ['R + Mouse', 'Modal Rotate active FK Bone or 3D Cloth Panel'],
      ['S + Mouse', 'Modal Scale active 3D Cloth Panel'],
      ['X / Y / Z', 'Lock axis with live Red/Green/Blue 3D Axis Guide Line'],
      ['Shift (Hold)', 'Precision fine-tuning during G / R / S'],
      ['LMB / Enter', 'Confirm transform and commit'],
      ['RMB / Esc', 'Cancel transform and restore previous state'],
      ['I', 'Insert Keyframe on current pose'],
      ['Alt + R / Alt + G', 'Reset selected bone rotation / position to zero'],
      ['Ctrl + C / V / Shift+V', 'Copy / Paste / Mirror full pose Left ↔ Right'],
    ],
  },
  {
    title: 'Blender Viewport, Outliner & Navigation',
    items: [
      ['MMB / Shift+MMB', 'Orbit / Pan 3D Viewport (Trackpad mode toggle in header)'],
      ['Numpad 5', 'Toggle Perspective ↔ Orthographic camera'],
      ['Numpad 1 / 3 / 7 / 9', 'Front / Right Side / Top / Back orthographic views'],
      ['Numpad . / Home', 'Frame Selected bone or Full Character'],
      ['N', 'Toggle Right Properties Sidebar'],
      ['H / Alt + H', 'Toggle Outliner Visibility / Unhide All meshes'],
      ['Z', 'Toggle Wireframe overlay (outside Pose Mode)'],
      ['X / Shift + D', 'Delete / Duplicate selected 2D stamp or keyframe'],
    ],
  },
  {
    title: 'Timeline, Cloth Studio & Global History',
    items: [
      ['Space', 'Play / Pause animation or 3D Cloth Simulation'],
      ['← / → / Shift+←', 'Step 1 frame backward / forward / jump to 0.00s'],
      ['Drag Diamond', 'Retime individual bone keyframe or full pose column'],
      ['Ctrl + Z / Ctrl+Shift+Z', 'Unified Undo / Redo across all workspaces'],
      ['?', 'Toggle this Blender Keymap Cheatsheet'],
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
            Blender-Native Keyboard Shortcuts — Manas v7.0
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
