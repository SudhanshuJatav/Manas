import React from 'react';
import type { IKHandleId } from './Viewport3D';

interface RigPicker2DProps {
  selectedBone: string;
  selectedIKHandle: IKHandleId | null;
  onPickBoneFK: (boneId: string) => void;
  onPickIK: (handle: IKHandleId) => void;
}

/**
 * Interactive 2D Humanoid Rig Picker (like Rigify / Maya / Unreal Picker).
 * Lets animators click any joint or IK limb target cleanly even when clothes or limbs overlap in 3D!
 */
export const RigPicker2D: React.FC<RigPicker2DProps> = ({
  selectedBone,
  selectedIKHandle,
  onPickBoneFK,
  onPickIK,
}) => {
  const fkJoints: { id: string; x: number; y: number; r: number; label: string }[] = [
    { id: 'Head', x: 90, y: 20, r: 9, label: 'Head' },
    { id: 'Neck', x: 90, y: 36, r: 5, label: 'Neck' },
    { id: 'UpperChest', x: 90, y: 52, r: 7, label: 'Upper Chest' },
    { id: 'Chest', x: 90, y: 70, r: 6.5, label: 'Chest' },
    { id: 'Spine', x: 90, y: 86, r: 6, label: 'Spine' },
    { id: 'Hips', x: 90, y: 103, r: 7.5, label: 'Hips' },
    { id: 'RightShoulder', x: 70, y: 47, r: 5, label: 'R Shoulder' },
    { id: 'RightUpperArm', x: 56, y: 55, r: 6, label: 'R Upper Arm' },
    { id: 'RightLowerArm', x: 40, y: 80, r: 5.5, label: 'R Forearm' },
    { id: 'RightHand', x: 28, y: 104, r: 5, label: 'R Wrist (FK)' },
    { id: 'LeftShoulder', x: 110, y: 47, r: 5, label: 'L Shoulder' },
    { id: 'LeftUpperArm', x: 124, y: 55, r: 6, label: 'L Upper Arm' },
    { id: 'LeftLowerArm', x: 140, y: 80, r: 5.5, label: 'L Forearm' },
    { id: 'LeftHand', x: 152, y: 104, r: 5, label: 'L Wrist (FK)' },
    { id: 'RightUpperLeg', x: 75, y: 114, r: 6, label: 'R Thigh' },
    { id: 'RightLowerLeg', x: 72, y: 148, r: 5.5, label: 'R Knee' },
    { id: 'RightFoot', x: 70, y: 178, r: 5, label: 'R Ankle (FK)' },
    { id: 'LeftUpperLeg', x: 105, y: 114, r: 6, label: 'L Thigh' },
    { id: 'LeftLowerLeg', x: 108, y: 148, r: 5.5, label: 'L Knee' },
    { id: 'LeftFoot', x: 110, y: 178, r: 5, label: 'L Ankle (FK)' },
  ];

  const ikNodes: { id: IKHandleId; x: number; y: number; label: string }[] = [
    { id: 'IK_Hand_R', x: 16, y: 112, label: 'R Hand IK (G)' },
    { id: 'IK_Hand_L', x: 164, y: 112, label: 'L Hand IK (G)' },
    { id: 'CTRL_COG', x: 90, y: 103, label: 'COG / Hips IK (G)' },
    { id: 'IK_Foot_R', x: 56, y: 184, label: 'R Foot IK (G)' },
    { id: 'IK_Foot_L', x: 124, y: 184, label: 'L Foot IK (G)' },
  ];

  return (
    <div className="flex flex-col items-center rounded border border-[#3a3d45] bg-[#1a1c20] p-2">
      <div className="mb-1 flex w-full items-center justify-between text-[9px] text-[#9aa2b0]">
        <span>
          <span className="text-amber-400">●</span> Click joint = FK Rotate (R)
        </span>
        <span>
          <span className="text-cyan-400">◆</span> Click diamond = IK Move (G)
        </span>
      </div>
      <svg viewBox="0 0 180 198" className="h-44 w-44 select-none">
        {/* Skeleton connector lines */}
        <g stroke="#3d4350" strokeWidth="2.5" strokeLinecap="round">
          <line x1="90" y1="20" x2="90" y2="103" />
          <line x1="90" y1="52" x2="70" y2="47" />
          <line x1="70" y1="47" x2="56" y2="55" />
          <line x1="56" y1="55" x2="40" y2="80" />
          <line x1="40" y1="80" x2="28" y2="104" />
          <line x1="90" y1="52" x2="110" y2="47" />
          <line x1="110" y1="47" x2="124" y2="55" />
          <line x1="124" y1="55" x2="140" y2="80" />
          <line x1="140" y1="80" x2="152" y2="104" />
          <line x1="90" y1="103" x2="75" y2="114" />
          <line x1="75" y1="114" x2="72" y2="148" />
          <line x1="72" y1="148" x2="70" y2="178" />
          <line x1="90" y1="103" x2="105" y2="114" />
          <line x1="105" y1="114" x2="108" y2="148" />
          <line x1="108" y1="148" x2="110" y2="178" />
        </g>

        <text x="14" y="18" fill="#687080" fontSize="9" fontWeight="600">
          R
        </text>
        <text x="158" y="18" fill="#687080" fontSize="9" fontWeight="600">
          L
        </text>

        {/* FK Joints */}
        {fkJoints.map((j) => {
          const isSel = !selectedIKHandle && selectedBone === j.id;
          return (
            <circle
              key={j.id}
              cx={j.x}
              cy={j.y}
              r={isSel ? j.r + 1.8 : j.r}
              fill={isSel ? '#ff8c24' : '#c99335'}
              stroke={isSel ? '#ffffff' : '#2a2214'}
              strokeWidth={isSel ? 2 : 1.2}
              className="cursor-pointer transition-all hover:fill-amber-200"
              onClick={() => onPickBoneFK(j.id)}
            >
              <title>{j.label}</title>
            </circle>
          );
        })}

        {/* IK Diamonds */}
        {ikNodes.map((n) => {
          const isSel = selectedIKHandle === n.id;
          const sz = n.id === 'CTRL_COG' ? 7 : 6.5;
          const pts = `${n.x},${n.y - sz} ${n.x + sz},${n.y} ${n.x},${n.y + sz} ${n.x - sz},${n.y}`;
          return (
            <polygon
              key={n.id}
              points={pts}
              fill={isSel ? '#38bdf8' : n.id === 'CTRL_COG' ? '#a78bfa' : '#0891b2'}
              stroke={isSel ? '#ffffff' : '#0f172a'}
              strokeWidth={isSel ? 2 : 1.2}
              className="cursor-pointer transition-all hover:fill-cyan-200"
              onClick={() => onPickIK(n.id)}
            >
              <title>{n.label}</title>
            </polygon>
          );
        })}
      </svg>
    </div>
  );
};
