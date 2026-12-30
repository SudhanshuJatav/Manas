import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GROUPS = [
  {
    title: 'Posing & Rigify Controls (Blender Keys)',
    items: [
      ['G', 'Grab / Move active IK Handle (or switch to IK Hand)'],
      ['R', 'Rotate active FK Bone'],
      ['X / Y / Z', 'Lock Gizmo transform to X, Y, or Z axis (press again to unlock)'],
      ['I', 'Insert Keyframe on current bone (Shift+I = Keyframe ALL Bones)'],
      ['Alt + R', 'Reset selected bone rotation to zero'],
      ['Alt + G', 'Reset selected bone / Hips position to zero'],
      ['Ctrl + C / V', 'Copy / Paste current full-body pose'],
      ['Ctrl + Shift + V', 'Mirror full pose Left ↔ Right'],
    ],
  },
  {
    title: 'Timeline & Playback',
    items: [
      ['Space', 'Play / Pause animation'],
      ['← / →', 'Step 1 frame backward / forward'],
      ['Shift + ←', 'Jump playhead to start (0.00s)'],
      ['Drag Diamond', 'Retime individual bone keyframe or entire pose column (Summary Row)'],
      ['Shift + D', 'Duplicate keyframe column at playhead (+0.25s)'],
      ['Del / X', 'Delete keyframe at playhead (when in Animation Studio)'],
    ],
  },
  {
    title: '3D Viewport & Global History',
    items: [
      ['Numpad 1 / 3 / 7', 'Front / Right Side / Top camera view'],
      ['Numpad 9', 'Back camera view'],
      ['Z', 'Toggle Wireframe overlay'],
      ['Ctrl + Z', 'Global Undo (Character, Wardrobe, Hair, or Pose)'],
      ['Ctrl + Shift + Z', 'Global Redo (or Ctrl + Y)'],
      ['?', 'Toggle this Blender Shortcuts Cheatsheet'],
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-lg border border-[#454a56] bg-[#22242a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#383c46] bg-[#2a2d35] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Keyboard className="h-4 w-4 text-[#e87a24]" />
            Blender Keyboard Shortcuts — Manas Studio v3.0
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#aaa] hover:bg-[#3a3e48] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[75vh] gap-3 overflow-y-auto p-4 md:grid-cols-1">
          {GROUPS.map((g) => (
            <div key={g.title} className="rounded border border-[#363a44] bg-[#1a1c21] p-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#e87a24]">
                {g.title}
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {g.items.map(([key, desc]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded bg-[#23262e] px-2 py-1.5 text-[11px]"
                  >
                    <kbd className="shrink-0 rounded border border-[#4b5160] bg-[#15171c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                      {key}
                    </kbd>
                    <span className="text-right text-[10px] text-[#cfd5e0]">{desc}</span>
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
