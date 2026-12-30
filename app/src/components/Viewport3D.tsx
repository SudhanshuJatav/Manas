import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  RotateCw,
  Grid,
  Bone,
  Camera,
  Loader2,
  Layers,
  Box,
  Move,
  RefreshCw,
} from 'lucide-react';
import type {
  BonePose,
  CharacterStats,
  CustomAnimationClip,
  ShadingMode,
  StyleMode,
} from '../types';
import { RIGIFY_IK_CHAINS, solveTwoBoneIK } from '../utils/ikSolver';
import {
  buildClothSimDataFromProject,
  FABRIC_SIM_PRESETS,
  type ClothPatternProject,
} from '../utils/patternMesher';
import {
  buildAvatarCollisionFromThreeGroup,
  LiveClothSimulator3D,
  type AvatarCollisionMesh,
} from '../utils/clothSimulator3D';
import { bakePatternTextures, canvasToPngBase64 } from '../utils/patternTextureBaker';

export interface ClothBakePayload {
  positions: number[];
  uvs: number[];
  indices: number[];
  vertThicknessM: number[];
  buttons: {
    pos: [number, number, number];
    normal: [number, number, number];
    radiusM: number;
    style: string;
    color: string;
  }[];
  trimOverlayB64: string;
  normalMapB64: string;
}

export const POSEABLE_BONES: { id: string; label: string; group: string }[] = [
  { id: 'Hips', label: 'Hips (COG)', group: 'Torso & Head' },
  { id: 'Spine', label: 'Spine', group: 'Torso & Head' },
  { id: 'Chest', label: 'Chest', group: 'Torso & Head' },
  { id: 'UpperChest', label: 'Upper Chest', group: 'Torso & Head' },
  { id: 'Neck', label: 'Neck', group: 'Torso & Head' },
  { id: 'Head', label: 'Head', group: 'Torso & Head' },
  { id: 'LeftShoulder', label: 'L Shoulder', group: 'Left Arm' },
  { id: 'LeftUpperArm', label: 'L Upper Arm', group: 'Left Arm' },
  { id: 'LeftLowerArm', label: 'L Forearm', group: 'Left Arm' },
  { id: 'LeftHand', label: 'L Hand', group: 'Left Arm' },
  { id: 'RightShoulder', label: 'R Shoulder', group: 'Right Arm' },
  { id: 'RightUpperArm', label: 'R Upper Arm', group: 'Right Arm' },
  { id: 'RightLowerArm', label: 'R Forearm', group: 'Right Arm' },
  { id: 'RightHand', label: 'R Hand', group: 'Right Arm' },
  { id: 'LeftUpperLeg', label: 'L Thigh', group: 'Left Leg' },
  { id: 'LeftLowerLeg', label: 'L Shin / Knee', group: 'Left Leg' },
  { id: 'LeftFoot', label: 'L Foot', group: 'Left Leg' },
  { id: 'RightUpperLeg', label: 'R Thigh', group: 'Right Leg' },
  { id: 'RightLowerLeg', label: 'R Shin / Knee', group: 'Right Leg' },
  { id: 'RightFoot', label: 'R Foot', group: 'Right Leg' },
];

export type IKHandleId = 'IK_Hand_L' | 'IK_Hand_R' | 'IK_Foot_L' | 'IK_Foot_R' | 'CTRL_COG';

// Complete bone alias table covering Body + ALL 30 Finger Bones across Godot, MakeHuman, and Mixamo rigs!
const BONE_ALIASES: Record<string, string[]> = {
  Hips: ['Hips', 'pelvis', 'mixamorig:Hips'],
  Spine: ['Spine', 'spine_01', 'mixamorig:Spine'],
  Chest: ['Chest', 'spine_02', 'mixamorig:Spine1'],
  UpperChest: ['UpperChest', 'spine_03', 'mixamorig:Spine2'],
  Neck: ['Neck', 'neck_01', 'mixamorig:Neck'],
  Head: ['Head', 'head', 'mixamorig:Head'],
  LeftShoulder: ['LeftShoulder', 'clavicle_l', 'mixamorig:LeftShoulder'],
  LeftUpperArm: ['LeftUpperArm', 'upperarm_l', 'mixamorig:LeftArm'],
  LeftLowerArm: ['LeftLowerArm', 'lowerarm_l', 'mixamorig:LeftForeArm'],
  LeftHand: ['LeftHand', 'hand_l', 'mixamorig:LeftHand'],
  RightShoulder: ['RightShoulder', 'clavicle_r', 'mixamorig:RightShoulder'],
  RightUpperArm: ['RightUpperArm', 'upperarm_r', 'mixamorig:RightArm'],
  RightLowerArm: ['RightLowerArm', 'lowerarm_r', 'mixamorig:RightForeArm'],
  RightHand: ['RightHand', 'hand_r', 'mixamorig:RightHand'],
  LeftUpperLeg: ['LeftUpperLeg', 'thigh_l', 'mixamorig:LeftUpLeg'],
  LeftLowerLeg: ['LeftLowerLeg', 'calf_l', 'mixamorig:LeftLeg'],
  LeftFoot: ['LeftFoot', 'foot_l', 'mixamorig:LeftFoot'],
  RightUpperLeg: ['RightUpperLeg', 'thigh_r', 'mixamorig:RightUpLeg'],
  RightLowerLeg: ['RightLowerLeg', 'calf_r', 'mixamorig:RightLeg'],
  RightFoot: ['RightFoot', 'foot_r', 'mixamorig:RightFoot'],
  // Left Fingers (15)
  LeftThumbMetacarpal: ['LeftThumbMetacarpal', 'thumb_01_l', 'mixamorig:LeftHandThumb1'],
  LeftThumbProximal: ['LeftThumbProximal', 'thumb_02_l', 'mixamorig:LeftHandThumb2'],
  LeftThumbDistal: ['LeftThumbDistal', 'thumb_03_l', 'mixamorig:LeftHandThumb3'],
  LeftIndexProximal: ['LeftIndexProximal', 'index_01_l', 'mixamorig:LeftHandIndex1'],
  LeftIndexIntermediate: ['LeftIndexIntermediate', 'index_02_l', 'mixamorig:LeftHandIndex2'],
  LeftIndexDistal: ['LeftIndexDistal', 'index_03_l', 'mixamorig:LeftHandIndex3'],
  LeftMiddleProximal: ['LeftMiddleProximal', 'middle_01_l', 'mixamorig:LeftHandMiddle1'],
  LeftMiddleIntermediate: ['LeftMiddleIntermediate', 'middle_02_l', 'mixamorig:LeftHandMiddle2'],
  LeftMiddleDistal: ['LeftMiddleDistal', 'middle_03_l', 'mixamorig:LeftHandMiddle3'],
  LeftRingProximal: ['LeftRingProximal', 'ring_01_l', 'mixamorig:LeftHandRing1'],
  LeftRingIntermediate: ['LeftRingIntermediate', 'ring_02_l', 'mixamorig:LeftHandRing2'],
  LeftRingDistal: ['LeftRingDistal', 'ring_03_l', 'mixamorig:LeftHandRing3'],
  LeftLittleProximal: ['LeftLittleProximal', 'pinky_01_l', 'mixamorig:LeftHandPinky1'],
  LeftLittleIntermediate: ['LeftLittleIntermediate', 'pinky_02_l', 'mixamorig:LeftHandPinky2'],
  LeftLittleDistal: ['LeftLittleDistal', 'pinky_03_l', 'mixamorig:LeftHandPinky3'],
  // Right Fingers (15)
  RightThumbMetacarpal: ['RightThumbMetacarpal', 'thumb_01_r', 'mixamorig:RightHandThumb1'],
  RightThumbProximal: ['RightThumbProximal', 'thumb_02_r', 'mixamorig:RightHandThumb2'],
  RightThumbDistal: ['RightThumbDistal', 'thumb_03_r', 'mixamorig:RightHandThumb3'],
  RightIndexProximal: ['RightIndexProximal', 'index_01_r', 'mixamorig:RightHandIndex1'],
  RightIndexIntermediate: ['RightIndexIntermediate', 'index_02_r', 'mixamorig:RightHandIndex2'],
  RightIndexDistal: ['RightIndexDistal', 'index_03_r', 'mixamorig:RightHandIndex3'],
  RightMiddleProximal: ['RightMiddleProximal', 'middle_01_r', 'mixamorig:RightHandMiddle1'],
  RightMiddleIntermediate: ['RightMiddleIntermediate', 'middle_02_r', 'mixamorig:RightHandMiddle2'],
  RightMiddleDistal: ['RightMiddleDistal', 'middle_03_r', 'mixamorig:RightHandMiddle3'],
  RightRingProximal: ['RightRingProximal', 'ring_01_r', 'mixamorig:RightHandRing1'],
  RightRingIntermediate: ['RightRingIntermediate', 'ring_02_r', 'mixamorig:RightHandRing2'],
  RightRingDistal: ['RightRingDistal', 'ring_03_r', 'mixamorig:RightHandRing3'],
  RightLittleProximal: ['RightLittleProximal', 'pinky_01_r', 'mixamorig:RightHandPinky1'],
  RightLittleIntermediate: ['RightLittleIntermediate', 'pinky_02_r', 'mixamorig:RightHandPinky2'],
  RightLittleDistal: ['RightLittleDistal', 'pinky_03_r', 'mixamorig:RightHandPinky3'],
};

const ALL_CANONICAL_BONES = Object.keys(BONE_ALIASES);
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function sampleCustomClipPose(clip: CustomAnimationClip, timeSec: number): Record<string, BonePose> {
  const out: Record<string, BonePose> = {};
  const t = Math.max(0, Math.min(clip.duration, timeSec));
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();
  const qm = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'XYZ');

  for (const track of clip.tracks) {
    if (!track.keyframes.length) continue;
    const kfs = [...track.keyframes].sort((a, b) => a.time - b.time);
    if (t <= kfs[0].time || kfs.length === 1) {
      const k = kfs[0];
      out[track.bone_name] = { rx: k.rx, ry: k.ry, rz: k.rz, tx: k.tx ?? 0, ty: k.ty ?? 0, tz: k.tz ?? 0 };
      continue;
    }
    if (t >= kfs[kfs.length - 1].time) {
      const k = kfs[kfs.length - 1];
      out[track.bone_name] = { rx: k.rx, ry: k.ry, rz: k.rz, tx: k.tx ?? 0, ty: k.ty ?? 0, tz: k.tz ?? 0 };
      continue;
    }
    for (let i = 0; i < kfs.length - 1; i++) {
      const a = kfs[i];
      const b = kfs[i + 1];
      if (t >= a.time && t <= b.time) {
        const rawU = (t - a.time) / Math.max(b.time - a.time, 1e-5);
        const mode = a.interpolation || 'smooth';
        const u = mode === 'step' ? 0 : mode === 'smooth' ? rawU * rawU * (3 - 2 * rawU) : rawU;
        q0.setFromEuler(new THREE.Euler(a.rx * DEG2RAD, a.ry * DEG2RAD, a.rz * DEG2RAD, 'XYZ'));
        q1.setFromEuler(new THREE.Euler(b.rx * DEG2RAD, b.ry * DEG2RAD, b.rz * DEG2RAD, 'XYZ'));
        qm.copy(q0).slerp(q1, u);
        eul.setFromQuaternion(qm, 'XYZ');
        out[track.bone_name] = {
          rx: eul.x * RAD2DEG,
          ry: eul.y * RAD2DEG,
          rz: eul.z * RAD2DEG,
          tx: (a.tx ?? 0) + ((b.tx ?? 0) - (a.tx ?? 0)) * u,
          ty: (a.ty ?? 0) + ((b.ty ?? 0) - (a.ty ?? 0)) * u,
          tz: (a.tz ?? 0) + ((b.tz ?? 0) - (a.tz ?? 0)) * u,
        };
        break;
      }
    }
  }
  return out;
}

interface Viewport3DProps {
  glbBuffer: ArrayBuffer | null;
  stats: CharacterStats | null;
  loading: boolean;
  workspaceMode: 'design' | 'wardrobe' | 'hair' | 'animation';
  styleMode: StyleMode;
  shadingMode: ShadingMode;
  poseMode: boolean;
  onPoseModeChange: (v: boolean) => void;
  selectedBone: string;
  onSelectBone: (boneId: string) => void;
  selectedIKHandle: IKHandleId | null;
  onSelectIKHandle: (h: IKHandleId | null) => void;
  gizmoMode: 'translate' | 'rotate';
  onGizmoModeChange: (m: 'translate' | 'rotate') => void;
  axisLock?: 'XYZ' | 'X' | 'Y' | 'Z';
  onAxisLockChange?: (a: 'XYZ' | 'X' | 'Y' | 'Z') => void;
  expressions?: Record<string, number>;
  bonePoses: Record<string, BonePose>;
  onBatchBonePoseChange: (patch: Record<string, BonePose>) => void;
  onPoseDragEnd?: (finalPatch?: Record<string, BonePose>) => void;
  activeClip: string;
  customClips: CustomAnimationClip[];
  playing: boolean;
  animSpeed: number;
  scrubTime: number | null;
  onTimeUpdate: (t: number, duration: number) => void;
  onBuiltInClipsLoaded: (names: string[]) => void;
  captureRequestRef: React.MutableRefObject<(() => Record<string, BonePose>) | null>;
  captureSnapshotRef?: React.MutableRefObject<(() => string | null) | null>;
  cameraPresetRef?: React.MutableRefObject<
    ((preset: 'full' | 'face' | 'hands' | 'shoes' | 'side' | 'back' | 'top' | 'wireframe') => void) | null
  >;
  onStyleModeChange: (m: StyleMode) => void;
  onShadingModeChange: (s: ShadingMode) => void;
  // Marvelous Designer-style Live 3D Cloth Sewing Overlay
  clothSimActive?: boolean;
  clothSimRunning?: boolean;
  clothShowThreads?: boolean;
  clothPatternProject?: ClothPatternProject | null;
  clothColor?: string;
  clothResetToken?: number;
  clothBakeRef?: React.MutableRefObject<(() => ClothBakePayload | null) | null>;
  selectedClothPieceId?: string | null;
  onUpdateClothPiece3D?: (
    pieceId: string,
    patch: {
      offsetX?: number;
      offsetY?: number;
      offsetZ?: number;
      rotateX?: number;
      rotateY?: number;
      rotateZ?: number;
      flipNormal?: boolean;
    }
  ) => void;
  // Blender-style modal mouse Grab (G) & Rotate (R) trigger ref
  modalTriggerRef?: React.MutableRefObject<((mode: 'grab' | 'rotate') => void) | null>;
  modalActiveRef?: React.MutableRefObject<boolean>;
}

interface ModalTransformHudState {
  mode: 'grab' | 'rotate';
  targetLabel: string;
  axis: 'FREE' | 'X' | 'Y' | 'Z';
  readout: string;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  glbBuffer,
  stats,
  loading,
  workspaceMode,
  styleMode,
  shadingMode,
  poseMode,
  onPoseModeChange,
  selectedBone,
  onSelectBone,
  selectedIKHandle,
  onSelectIKHandle,
  gizmoMode,
  onGizmoModeChange,
  axisLock = 'XYZ',
  onAxisLockChange,
  expressions,
  bonePoses,
  onBatchBonePoseChange,
  onPoseDragEnd,
  activeClip,
  customClips,
  playing,
  animSpeed,
  scrubTime,
  onTimeUpdate,
  onBuiltInClipsLoaded,
  captureRequestRef,
  captureSnapshotRef,
  cameraPresetRef,
  onStyleModeChange,
  onShadingModeChange,
  clothSimActive = false,
  clothSimRunning = false,
  clothShowThreads = true,
  clothPatternProject = null,
  clothColor = '#d97724',
  clothResetToken = 0,
  clothBakeRef,
  selectedClothPieceId = null,
  onUpdateClothPiece3D,
  modalTriggerRef,
  modalActiveRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformCtrlRef = useRef<TransformControls | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);
  const rigOverlayGroupRef = useRef<THREE.Group | null>(null);
  const ikGizmoDummyRef = useRef<THREE.Object3D | null>(null);
  const fkMarkerMapRef = useRef<Record<string, THREE.Mesh>>({});
  const ikMarkerMapRef = useRef<Record<string, THREE.Mesh>>({});
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsRef = useRef<THREE.AnimationClip[]>([]);
  const bonesMapRef = useRef<Record<string, THREE.Object3D>>({});
  const restPosMapRef = useRef<Record<string, THREE.Vector3>>({});
  const customClockRef = useRef<number>(0);
  const isDraggingGizmoRef = useRef<boolean>(false);
  // Zero-latency mutable drag buffer so React NEVER stalls 60 FPS gizmo dragging!
  const pendingDragPatchRef = useRef<Record<string, BonePose>>({});

  // Blender-style modal Grab (G) / Rotate (R) + Axis Lock (X/Y/Z) live mouse transform state
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const modalOpRef = useRef<{
    mode: 'grab' | 'rotate';
    axis: 'FREE' | 'X' | 'Y' | 'Z';
    startX: number | null;
    startY: number | null;
    targetBoneId: string;
    targetIKHandle: IKHandleId | null;
    origBonePoses: Record<string, BonePose>;
    origEuler: { rx: number; ry: number; rz: number };
    origWorldPos: THREE.Vector3;
    origHipsLocal: { tx: number; ty: number; tz: number };
    lastPatch: Record<string, BonePose>;
  } | null>(null);
  const [modalHud, setModalHud] = useState<ModalTransformHudState | null>(null);

  // Live 3D Cloth Sewing refs
  const clothGroupRef = useRef<THREE.Group | null>(null);
  const clothMeshRef = useRef<THREE.Mesh | null>(null);
  const clothRimRef = useRef<THREE.Mesh | null>(null);
  const clothButtonsGroupRef = useRef<THREE.Group | null>(null);
  const clothThreadsRef = useRef<THREE.LineSegments | null>(null);
  const clothPinsRef = useRef<THREE.Points | null>(null);
  const clothAlbedoTexRef = useRef<THREE.CanvasTexture | null>(null);
  const clothNormalTexRef = useRef<THREE.CanvasTexture | null>(null);
  const clothSimRef = useRef<LiveClothSimulator3D | null>(null);
  const avatarColRef = useRef<AvatarCollisionMesh | null>(null);
  const clothGrabPlaneRef = useRef<THREE.Plane>(new THREE.Plane());
  const isGrabbingClothRef = useRef<boolean>(false);
  const [avatarMeshVersion, setAvatarMeshVersion] = useState(0);
  const [clothTexVersion, setClothTexVersion] = useState(0);

  const [wireframe, setWireframe] = useState(false);
  const [solidClay, setSolidClay] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showRigWidgets, setShowRigWidgets] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);

  const stateRef = useRef({
    workspaceMode,
    poseMode,
    bonePoses,
    activeClip,
    customClips,
    playing,
    animSpeed,
    autoRotate,
    scrubTime,
    selectedBone,
    selectedIKHandle,
    gizmoMode,
    showRigWidgets,
    clothSimActive,
    clothSimRunning,
    clothShowThreads,
    clothPatternProject,
    onBatchBonePoseChange,
    onSelectBone,
    onSelectIKHandle,
    onPoseModeChange,
    onGizmoModeChange,
    onAxisLockChange,
    onPoseDragEnd,
  });
  stateRef.current = {
    workspaceMode,
    poseMode,
    bonePoses,
    activeClip,
    customClips,
    playing,
    animSpeed,
    autoRotate,
    scrubTime,
    selectedBone,
    selectedIKHandle,
    gizmoMode,
    showRigWidgets,
    clothSimActive,
    clothSimRunning,
    clothShowThreads,
    clothPatternProject,
    onBatchBonePoseChange,
    onSelectBone,
    onSelectIKHandle,
    onPoseModeChange,
    onGizmoModeChange,
    onAxisLockChange,
    onPoseDragEnd,
  };

  const applyPoseToBones = (poses: Record<string, BonePose>) => {
    const bmap = bonesMapRef.current;
    const rpos = restPosMapRef.current;
    for (const id of ALL_CANONICAL_BONES) {
      const node = bmap[id];
      if (!node) continue;
      const p = poses[id];
      if (p) {
        node.rotation.set(p.rx * DEG2RAD, p.ry * DEG2RAD, p.rz * DEG2RAD, 'XYZ');
        const rp = rpos[id];
        if (rp && (p.tx !== undefined || p.ty !== undefined || p.tz !== undefined)) {
          node.position.set(rp.x + (p.tx ?? 0), rp.y + (p.ty ?? 0), rp.z + (p.tz ?? 0));
        } else if (rp) {
          node.position.copy(rp);
        }
      } else {
        node.rotation.set(0, 0, 0, 'XYZ');
        const rp = rpos[id];
        if (rp) node.position.copy(rp);
      }
    }
  };

  // Blender-style Modal Grab (G) & Rotate (R) + Axis Lock (X/Y/Z) via direct 60 FPS mouse movement!
  useEffect(() => {
    const mapBoneToIK = (b: string): IKHandleId => {
      if (b.startsWith('Left') && (b.includes('Arm') || b.includes('Hand') || b.includes('Shoulder'))) return 'IK_Hand_L';
      if (b.startsWith('Right') && (b.includes('Arm') || b.includes('Hand') || b.includes('Shoulder'))) return 'IK_Hand_R';
      if (b.startsWith('Left') && (b.includes('Leg') || b.includes('Foot'))) return 'IK_Foot_L';
      if (b.startsWith('Right') && (b.includes('Leg') || b.includes('Foot'))) return 'IK_Foot_R';
      return 'CTRL_COG';
    };

    const mapIKToBone = (h: IKHandleId): string => {
      if (h === 'IK_Hand_L') return 'LeftUpperArm';
      if (h === 'IK_Hand_R') return 'RightUpperArm';
      if (h === 'IK_Foot_L') return 'LeftUpperLeg';
      if (h === 'IK_Foot_R') return 'RightUpperLeg';
      return 'Hips';
    };

    const applyModalAtPointer = (clientX: number, clientY: number, fine: boolean) => {
      const op = modalOpRef.current;
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;
      const cam = cameraRef.current;
      if (!op || !cam) return;

      if (op.startX === null || op.startY === null) {
        op.startX = clientX;
        op.startY = clientY;
      }
      const scale = fine ? 0.22 : 1.0;
      const dx = (clientX - op.startX) * scale;
      const dy = (clientY - op.startY) * scale;

      if (op.mode === 'rotate') {
        const node = bmap[op.targetBoneId];
        if (!node) return;
        const degPerPx = 0.48;
        let rx = op.origEuler.rx;
        let ry = op.origEuler.ry;
        let rz = op.origEuler.rz;
        let readout = '';

        if (op.axis === 'X') {
          const delta = Math.round((dx - dy * 0.5) * degPerPx * 10) / 10;
          rx = Math.round((op.origEuler.rx + delta) * 10) / 10;
          readout = `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°`;
        } else if (op.axis === 'Y') {
          const delta = Math.round(dx * degPerPx * 10) / 10;
          ry = Math.round((op.origEuler.ry + delta) * 10) / 10;
          readout = `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°`;
        } else if (op.axis === 'Z') {
          const delta = Math.round((dx - dy * 0.4) * degPerPx * 10) / 10;
          rz = Math.round((op.origEuler.rz + delta) * 10) / 10;
          readout = `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}°`;
        } else {
          const dRy = Math.round(dx * degPerPx * 10) / 10;
          const dRx = Math.round(dy * degPerPx * 10) / 10;
          rx = Math.round((op.origEuler.rx + dRx) * 10) / 10;
          ry = Math.round((op.origEuler.ry + dRy) * 10) / 10;
          readout = `X:${dRx >= 0 ? '+' : ''}${dRx.toFixed(0)}° Y:${dRy >= 0 ? '+' : ''}${dRy.toFixed(0)}°`;
        }

        node.rotation.set(rx * DEG2RAD, ry * DEG2RAD, rz * DEG2RAD, 'XYZ');
        node.updateMatrixWorld(true);
        const curOrig = op.origBonePoses[op.targetBoneId] || { rx: 0, ry: 0, rz: 0 };
        op.lastPatch = { [op.targetBoneId]: { ...curOrig, rx, ry, rz } };
        setModalHud({
          mode: 'rotate',
          targetLabel: op.targetBoneId,
          axis: op.axis,
          readout,
        });
        return;
      }

      // GRAB (G) mode — direct camera-aligned or axis-locked 3D movement!
      const hid = op.targetIKHandle || 'CTRL_COG';
      const metersPerPx = 0.0028;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).normalize();
      const deltaW = new THREE.Vector3();

      if (op.axis === 'X') {
        deltaW.set(dx * metersPerPx, 0, 0);
      } else if (op.axis === 'Y') {
        deltaW.set(0, -dy * metersPerPx, 0);
      } else if (op.axis === 'Z') {
        deltaW.set(0, 0, (dx - dy * 0.5) * metersPerPx);
      } else {
        deltaW.addScaledVector(right, dx * metersPerPx);
        deltaW.addScaledVector(up, -dy * metersPerPx);
      }

      const targetW = op.origWorldPos.clone().add(deltaW);
      if (ikGizmoDummyRef.current) ikGizmoDummyRef.current.position.copy(targetW);

      if (hid === 'CTRL_COG') {
        const hips = bmap['Hips'];
        const rp = rpos['Hips'];
        if (!hips || !rp) return;
        const parentInv = hips.parent ? hips.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
        const localTarget = targetW.clone().applyMatrix4(parentInv);
        hips.position.copy(localTarget);
        hips.updateMatrixWorld(true);
        const curOrig = op.origBonePoses['Hips'] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };
        op.lastPatch = {
          Hips: {
            ...curOrig,
            tx: Math.round((localTarget.x - rp.x) * 1000) / 1000,
            ty: Math.round((localTarget.y - rp.y) * 1000) / 1000,
            tz: Math.round((localTarget.z - rp.z) * 1000) / 1000,
          },
        };
      } else {
        const chain = RIGIFY_IK_CHAINS.find((c) => c.id === hid);
        if (!chain) return;
        const uNode = bmap[chain.upperBone];
        const lNode = bmap[chain.lowerBone];
        const tNode = bmap[chain.tipBone];
        if (!uNode || !lNode || !tNode) return;
        const upperW = new THREE.Vector3();
        uNode.getWorldPosition(upperW);
        const poleW = upperW.clone().addScaledVector(chain.poleHintDir, 0.55);
        const solved = solveTwoBoneIK(uNode, lNode, tNode, targetW, poleW);
        uNode.rotation.set(solved.upperPose.rx * DEG2RAD, solved.upperPose.ry * DEG2RAD, solved.upperPose.rz * DEG2RAD, 'XYZ');
        lNode.rotation.set(solved.lowerPose.rx * DEG2RAD, solved.lowerPose.ry * DEG2RAD, solved.lowerPose.rz * DEG2RAD, 'XYZ');
        uNode.updateMatrixWorld(true);
        op.lastPatch = {
          [chain.upperBone]: solved.upperPose,
          [chain.lowerBone]: solved.lowerPose,
        };
      }

      const readout =
        op.axis === 'X'
          ? `ΔX ${(deltaW.x >= 0 ? '+' : '') + deltaW.x.toFixed(2)}m`
          : op.axis === 'Y'
            ? `ΔY ${(deltaW.y >= 0 ? '+' : '') + deltaW.y.toFixed(2)}m`
            : op.axis === 'Z'
              ? `ΔZ ${(deltaW.z >= 0 ? '+' : '') + deltaW.z.toFixed(2)}m`
              : `Δ(${deltaW.x.toFixed(2)}, ${deltaW.y.toFixed(2)}, ${deltaW.z.toFixed(2)})m`;
      setModalHud({
        mode: 'grab',
        targetLabel: hid,
        axis: op.axis,
        readout,
      });
    };

    const endModalTransform = (confirm: boolean) => {
      const op = modalOpRef.current;
      if (!op) return;
      modalOpRef.current = null;
      if (modalActiveRef) modalActiveRef.current = false;
      setModalHud(null);
      if (controlsRef.current) controlsRef.current.enabled = true;

      if (confirm) {
        if (Object.keys(op.lastPatch).length > 0) {
          stateRef.current.onBatchBonePoseChange(op.lastPatch);
          stateRef.current.onPoseDragEnd?.(op.lastPatch);
        }
      } else {
        // Restore exact pre-transform pose immediately!
        applyPoseToBones(op.origBonePoses);
        modelGroupRef.current?.updateMatrixWorld(true);
      }
    };

    const startModalTransform = (mode: 'grab' | 'rotate') => {
      const st = stateRef.current;
      if (st.workspaceMode !== 'animation') return;
      // If already in a modal transform, cancel previous cleanly before starting the new one
      if (modalOpRef.current) endModalTransform(false);

      st.onPoseModeChange(true);
      const bmap = bonesMapRef.current;
      const origBonePoses = JSON.parse(JSON.stringify(st.bonePoses || {})) as Record<string, BonePose>;
      // Ensure live bone transforms match current pose before snapshotting
      applyPoseToBones(origBonePoses);
      modelGroupRef.current?.updateMatrixWorld(true);

      let targetBoneId = st.selectedBone || 'RightUpperArm';
      let targetIKHandle: IKHandleId | null = st.selectedIKHandle;

      if (mode === 'grab') {
        if (!targetIKHandle) {
          targetIKHandle = mapBoneToIK(targetBoneId);
          st.onSelectIKHandle(targetIKHandle);
        }
        st.onGizmoModeChange('translate');
      } else {
        if (targetIKHandle) {
          targetBoneId = mapIKToBone(targetIKHandle);
          st.onSelectBone(targetBoneId);
          st.onSelectIKHandle(null);
        }
        targetIKHandle = null;
        st.onGizmoModeChange('rotate');
      }
      st.onAxisLockChange?.('XYZ');

      const bonePose = origBonePoses[targetBoneId] || { rx: 0, ry: 0, rz: 0 };
      const origEuler = { rx: bonePose.rx || 0, ry: bonePose.ry || 0, rz: bonePose.rz || 0 };
      const origWorldPos = new THREE.Vector3();
      const ikTargetMap: Record<IKHandleId, string> = {
        IK_Hand_L: 'LeftHand',
        IK_Hand_R: 'RightHand',
        IK_Foot_L: 'LeftFoot',
        IK_Foot_R: 'RightFoot',
        CTRL_COG: 'Hips',
      };
      const wNode = targetIKHandle ? bmap[ikTargetMap[targetIKHandle]] : bmap[targetBoneId];
      if (wNode) wNode.getWorldPosition(origWorldPos);

      const hipsOrig = origBonePoses['Hips'] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };
      const startPt = lastPointerPosRef.current;

      modalOpRef.current = {
        mode,
        axis: 'FREE',
        startX: startPt ? startPt.x : null,
        startY: startPt ? startPt.y : null,
        targetBoneId,
        targetIKHandle,
        origBonePoses,
        origEuler,
        origWorldPos,
        origHipsLocal: { tx: hipsOrig.tx ?? 0, ty: hipsOrig.ty ?? 0, tz: hipsOrig.tz ?? 0 },
        lastPatch: {},
      };
      if (modalActiveRef) modalActiveRef.current = true;
      if (controlsRef.current) controlsRef.current.enabled = false;

      setModalHud({
        mode,
        targetLabel: mode === 'grab' ? (targetIKHandle || 'CTRL_COG') : targetBoneId,
        axis: 'FREE',
        readout: mode === 'grab' ? 'Move mouse…' : '0.0°',
      });
    };

    if (modalTriggerRef) {
      modalTriggerRef.current = startModalTransform;
    }

    const onWinPointerMove = (e: PointerEvent) => {
      lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
      if (!modalOpRef.current) return;
      applyModalAtPointer(e.clientX, e.clientY, e.shiftKey);
    };

    const onWinPointerDown = (e: PointerEvent) => {
      if (!modalOpRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.button === 0) endModalTransform(true);
      else if (e.button === 2) endModalTransform(false);
    };

    const onWinContextMenu = (e: MouseEvent) => {
      if (!modalOpRef.current) return;
      e.preventDefault();
      endModalTransform(false);
    };

    const onWinKeyDown = (e: KeyboardEvent) => {
      if (!modalOpRef.current) return;
      const lower = e.key.toLowerCase();
      if (lower === 'x' || lower === 'y' || lower === 'z') {
        e.preventDefault();
        e.stopPropagation();
        const ax = lower.toUpperCase() as 'X' | 'Y' | 'Z';
        const nextAx = modalOpRef.current.axis === ax ? 'FREE' : ax;
        modalOpRef.current.axis = nextAx;
        stateRef.current.onAxisLockChange?.(nextAx === 'FREE' ? 'XYZ' : nextAx);
        // Reset bone to original before recalculating on the newly locked axis!
        applyPoseToBones(modalOpRef.current.origBonePoses);
        modelGroupRef.current?.updateMatrixWorld(true);
        const lp = lastPointerPosRef.current;
        if (lp) applyModalAtPointer(lp.x, lp.y, e.shiftKey);
        else {
          setModalHud((prev) => (prev ? { ...prev, axis: nextAx } : prev));
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        endModalTransform(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        endModalTransform(true);
      }
    };

    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerdown', onWinPointerDown, true);
    window.addEventListener('contextmenu', onWinContextMenu, true);
    window.addEventListener('keydown', onWinKeyDown, true);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerdown', onWinPointerDown, true);
      window.removeEventListener('contextmenu', onWinContextMenu, true);
      window.removeEventListener('keydown', onWinKeyDown, true);
      if (modalTriggerRef) modalTriggerRef.current = null;
      if (modalActiveRef) modalActiveRef.current = false;
    };
  }, [modalTriggerRef, modalActiveRef]);

  const syncRigMarkers = () => {
    const overlay = rigOverlayGroupRef.current;
    if (!overlay) return;
    const visible = stateRef.current.workspaceMode === 'animation' && stateRef.current.showRigWidgets;
    overlay.visible = visible;
    if (!visible) return;

    const bmap = bonesMapRef.current;
    const wp = new THREE.Vector3();

    for (const def of POSEABLE_BONES) {
      const marker = fkMarkerMapRef.current[def.id];
      const node = bmap[def.id];
      if (!marker || !node) continue;
      node.getWorldPosition(wp);
      marker.position.copy(wp);
      const isSel = !stateRef.current.selectedIKHandle && stateRef.current.selectedBone === def.id;
      marker.scale.setScalar(isSel ? 1.55 : 1.0);
      const mat = marker.material as THREE.MeshBasicMaterial;
      mat.color.set(isSel ? '#ffffff' : '#f59e0b');
    }

    const ikTargetBones: Record<IKHandleId, string> = {
      IK_Hand_L: 'LeftHand',
      IK_Hand_R: 'RightHand',
      IK_Foot_L: 'LeftFoot',
      IK_Foot_R: 'RightFoot',
      CTRL_COG: 'Hips',
    };
    for (const [hid, bname] of Object.entries(ikTargetBones) as [IKHandleId, string][]) {
      const marker = ikMarkerMapRef.current[hid];
      const node = bmap[bname];
      if (!marker || !node) continue;
      node.getWorldPosition(wp);
      marker.position.copy(wp);
      const isSel = stateRef.current.selectedIKHandle === hid;
      marker.scale.setScalar(isSel ? 1.45 : 1.0);
      const mat = marker.material as THREE.MeshBasicMaterial;
      mat.color.set(isSel ? '#38bdf8' : hid === 'CTRL_COG' ? '#a78bfa' : '#06b6d4');
      if (isSel && ikGizmoDummyRef.current && !isDraggingGizmoRef.current) {
        ikGizmoDummyRef.current.position.copy(wp);
      }
    }
  };

  useEffect(() => {
    captureRequestRef.current = () => {
      const captured: Record<string, BonePose> = {};
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;
      const eul = new THREE.Euler(0, 0, 0, 'XYZ');
      for (const id of ALL_CANONICAL_BONES) {
        const node = bmap[id];
        if (!node) continue;
        eul.setFromQuaternion(node.quaternion, 'XYZ');
        const rp = rpos[id];
        const rx = Math.round(eul.x * RAD2DEG * 10) / 10;
        const ry = Math.round(eul.y * RAD2DEG * 10) / 10;
        const rz = Math.round(eul.z * RAD2DEG * 10) / 10;
        const tx = rp ? Math.round((node.position.x - rp.x) * 1000) / 1000 : 0;
        const ty = rp ? Math.round((node.position.y - rp.y) * 1000) / 1000 : 0;
        const tz = rp ? Math.round((node.position.z - rp.z) * 1000) / 1000 : 0;
        if (Math.abs(rx) > 0.05 || Math.abs(ry) > 0.05 || Math.abs(rz) > 0.05 || Math.abs(tx) > 0.001 || Math.abs(ty) > 0.001 || Math.abs(tz) > 0.001) {
          captured[id] = { rx, ry, rz, tx, ty, tz };
        }
      }
      return captured;
    };
  }, [captureRequestRef]);

  const setCameraPreset = (pos: [number, number, number], target: [number, number, number]) => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(...pos);
    controlsRef.current.target.set(...target);
    controlsRef.current.update();
  };

  const focusHandsCamera = () => {
    const bmap = bonesMapRef.current;
    const handBone =
      (stateRef.current.selectedIKHandle === 'IK_Hand_L' ? bmap.LeftHand : bmap.RightHand) ||
      bmap.LeftHand ||
      bmap.RightHand;
    if (handBone) {
      const wp = new THREE.Vector3();
      handBone.getWorldPosition(wp);
      const sideSign = wp.x >= 0 ? -1 : 1;
      setCameraPreset([wp.x + sideSign * 0.24, wp.y + 0.06, wp.z + 0.42], [wp.x, wp.y - 0.04, wp.z + 0.03]);
    } else {
      setCameraPreset([0.18, 0.96, 0.88], [0.43, 0.92, 0.22]);
    }
  };

  useEffect(() => {
    if (!cameraPresetRef) return;
    cameraPresetRef.current = (preset) => {
      if (preset === 'face') setCameraPreset([0, 1.50, 0.85], [0, 1.47, 0]);
      else if (preset === 'hands') focusHandsCamera();
      else if (preset === 'shoes') setCameraPreset([0.32, 0.24, 0.98], [0, 0.14, 0.04]);
      else if (preset === 'side') setCameraPreset([2.6, 1.0, 0.15], [0, 0.9, 0]);
      else if (preset === 'back') setCameraPreset([0, 1.05, -3.2], [0, 0.9, 0]);
      else if (preset === 'top') setCameraPreset([0, 3.6, 0.35], [0, 0.9, 0]);
      else if (preset === 'wireframe') setWireframe((w) => !w);
      else setCameraPreset([0.35, 1.0, 3.45], [0, 0.9, 0]);
    };
  }, [cameraPresetRef]);

  useEffect(() => {
    if (!captureSnapshotRef) return;
    captureSnapshotRef.current = () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return null;
      try {
        renderer.render(scene, camera);
        const src = renderer.domElement;
        const size = 220;
        const out = document.createElement('canvas');
        out.width = size;
        out.height = size;
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        const side = Math.min(src.width, src.height);
        const sx = Math.max(0, (src.width - side) * 0.5);
        const sy = Math.max(0, (src.height - side) * 0.35);
        ctx.drawImage(src, sx, sy, side, side, 0, 0, size, size);
        return out.toDataURL('image/jpeg', 0.82);
      } catch {
        return null;
      }
    };
  }, [captureSnapshotRef]);

  // Helper: extrude live open-boundary cloth rims inward along vertex normals to preview real Cloth Thickness (mm)
  const syncRimFromSim = (sim: LiveClothSimulator3D, clothGeo: THREE.BufferGeometry) => {
    const rimMesh = clothRimRef.current;
    if (!rimMesh) return;
    const bnd = sim.data.boundaryEdges;
    const nBnd = bnd.length / 2;
    if (nBnd === 0) return;
    const pos = sim.data.positions;
    const nrmAttr = clothGeo.attributes.normal as THREE.BufferAttribute | undefined;
    if (!nrmAttr) return;
    const nrm = nrmAttr.array as Float32Array;
    const thickArr = sim.data.vertThicknessM;
    const rimPosAttr = rimMesh.geometry.attributes.position as THREE.BufferAttribute;
    const rArr = rimPosAttr.array as Float32Array;

    for (let i = 0; i < nBnd; i++) {
      const a = bnd[i * 2];
      const b = bnd[i * 2 + 1];
      const a3 = a * 3;
      const b3 = b * 3;
      const ta = thickArr[a];
      const tb = thickArr[b];
      const base = i * 12; // 4 verts * 3 coords per boundary edge quad

      rArr[base] = pos[a3];
      rArr[base + 1] = pos[a3 + 1];
      rArr[base + 2] = pos[a3 + 2];

      rArr[base + 3] = pos[b3];
      rArr[base + 4] = pos[b3 + 1];
      rArr[base + 5] = pos[b3 + 2];

      rArr[base + 6] = pos[a3] - nrm[a3] * ta;
      rArr[base + 7] = pos[a3 + 1] - nrm[a3 + 1] * ta;
      rArr[base + 8] = pos[a3 + 2] - nrm[a3 + 2] * ta;

      rArr[base + 9] = pos[b3] - nrm[b3] * tb;
      rArr[base + 10] = pos[b3 + 1] - nrm[b3 + 1] * tb;
      rArr[base + 11] = pos[b3 + 2] - nrm[b3 + 2] * tb;
    }
    rimPosAttr.needsUpdate = true;
    rimMesh.geometry.computeVertexNormals();
  };

  // Helper: attach 3D button hardware meshes rigidly onto their barycentric cloth triangles
  const _btnUp = new THREE.Vector3(0, 1, 0);
  const _btnNrm = new THREE.Vector3();
  const _btnA = new THREE.Vector3();
  const _btnB = new THREE.Vector3();
  const syncButtonsFromSim = (sim: LiveClothSimulator3D) => {
    const bGroup = clothButtonsGroupRef.current;
    if (!bGroup) return;
    const pos = sim.data.positions;
    const btns = sim.data.buttons;
    for (let i = 0; i < bGroup.children.length && i < btns.length; i++) {
      const mesh = bGroup.children[i] as THREE.Mesh;
      const b = btns[i];
      const i0 = b.v0 * 3, i1 = b.v1 * 3, i2 = b.v2 * 3;
      const px = b.w0 * pos[i0] + b.w1 * pos[i1] + b.w2 * pos[i2];
      const py = b.w0 * pos[i0 + 1] + b.w1 * pos[i1 + 1] + b.w2 * pos[i2 + 1];
      const pz = b.w0 * pos[i0 + 2] + b.w1 * pos[i1 + 2] + b.w2 * pos[i2 + 2];
      _btnA.set(pos[i1] - pos[i0], pos[i1 + 1] - pos[i0 + 1], pos[i1 + 2] - pos[i0 + 2]);
      _btnB.set(pos[i2] - pos[i0], pos[i2 + 1] - pos[i0 + 1], pos[i2 + 2] - pos[i0 + 2]);
      _btnNrm.crossVectors(_btnA, _btnB);
      if (_btnNrm.lengthSq() < 1e-10) _btnNrm.set(0, 0, 1);
      else _btnNrm.normalize();
      const lift = b.radiusM * 0.22 + 0.0012;
      mesh.position.set(px + _btnNrm.x * lift, py + _btnNrm.y * lift, pz + _btnNrm.z * lift);
      mesh.quaternion.setFromUnitVectors(_btnUp, _btnNrm);
    }
  };

  // Initialize Blender-style 3D Viewport + Zero-Latency TransformControls once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#121215');
    scene.fog = new THREE.Fog('#121215', 8.5, 22.0);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, el.clientWidth / el.clientHeight, 0.05, 60);
    camera.position.set(0.42, 1.02, 3.45);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    rendererRef.current = renderer;
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.90, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.38;
    controls.maxDistance = 8.0;
    controls.maxPolarAngle = Math.PI * 0.53;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#f2f6ff', '#4b4540', 1.25));
    const keyLight = new THREE.DirectionalLight('#fff5e8', 2.2);
    keyLight.position.set(2.5, 4.2, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#b8d4ff', 0.95);
    fillLight.position.set(-3.0, 2.0, 1.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffddb8', 0.9);
    rimLight.position.set(0.2, 2.6, -3.4);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(10, 20, '#44484f', '#2f3237');
    scene.add(grid);

    const xAxis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-5, 0.002, 0), new THREE.Vector3(5, 0.002, 0)]),
      new THREE.LineBasicMaterial({ color: '#9c3b3b' })
    );
    const zAxis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.002, -5), new THREE.Vector3(0, 0.002, 5)]),
      new THREE.LineBasicMaterial({ color: '#3e7a3e' })
    );
    scene.add(xAxis, zAxis);

    const shadowPlane = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 48),
      new THREE.ShadowMaterial({ opacity: 0.36 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const overlayGroup = new THREE.Group();
    overlayGroup.visible = false;
    scene.add(overlayGroup);
    rigOverlayGroupRef.current = overlayGroup;

    const fkGeom = new THREE.SphereGeometry(0.017, 12, 12);
    const ikGeom = new THREE.OctahedronGeometry(0.026, 0);

    for (const def of POSEABLE_BONES) {
      const m = new THREE.Mesh(
        fkGeom,
        new THREE.MeshBasicMaterial({ color: '#f59e0b', depthTest: false, transparent: true, opacity: 0.85 })
      );
      m.renderOrder = 900;
      m.userData = { kind: 'fk', boneId: def.id };
      overlayGroup.add(m);
      fkMarkerMapRef.current[def.id] = m;
    }

    (['IK_Hand_L', 'IK_Hand_R', 'IK_Foot_L', 'IK_Foot_R', 'CTRL_COG'] as IKHandleId[]).forEach((hid) => {
      const m = new THREE.Mesh(
        ikGeom,
        new THREE.MeshBasicMaterial({
          color: hid === 'CTRL_COG' ? '#a78bfa' : '#06b6d4',
          depthTest: false,
          transparent: true,
          opacity: 0.92,
        })
      );
      m.renderOrder = 950;
      m.userData = { kind: 'ik', handleId: hid };
      overlayGroup.add(m);
      ikMarkerMapRef.current[hid] = m;
    });

    const dummy = new THREE.Object3D();
    scene.add(dummy);
    ikGizmoDummyRef.current = dummy;

    const tCtrl = new TransformControls(camera, renderer.domElement);
    tCtrl.setSize(0.78);
    tCtrl.setSpace('local');
    const tHelper = typeof (tCtrl as any).getHelper === 'function' ? (tCtrl as any).getHelper() : tCtrl;
    scene.add(tHelper);
    transformCtrlRef.current = tCtrl;

    tCtrl.addEventListener('dragging-changed', (ev: any) => {
      const dragging = Boolean(ev.value);
      isDraggingGizmoRef.current = dragging;
      controls.enabled = !dragging;
      if (dragging) {
        pendingDragPatchRef.current = {};
      } else {
        const finalPatch = pendingDragPatchRef.current;
        if (Object.keys(finalPatch).length > 0) {
          stateRef.current.onBatchBonePoseChange(finalPatch);
        }
        if (stateRef.current.onPoseDragEnd) {
          stateRef.current.onPoseDragEnd(finalPatch);
        }
        pendingDragPatchRef.current = {};
      }
    });

    // ZERO-LATENCY DIRECT SCENE-GRAPH UPDATE ON EVERY POINTER MOVE!
    tCtrl.addEventListener('objectChange', () => {
      if (!isDraggingGizmoRef.current) return;
      const st = stateRef.current;
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;

      if (st.selectedIKHandle) {
        const hid = st.selectedIKHandle;
        if (hid === 'CTRL_COG') {
          const hipsNode = bmap['Hips'];
          const rp = rpos['Hips'];
          if (!hipsNode || !rp) return;
          const parentInv = hipsNode.parent ? hipsNode.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
          const localP = dummy.position.clone().applyMatrix4(parentInv);
          const cur = pendingDragPatchRef.current['Hips'] || st.bonePoses['Hips'] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };
          if (st.gizmoMode === 'translate') {
            hipsNode.position.copy(localP);
            pendingDragPatchRef.current['Hips'] = {
              ...cur,
              tx: Math.round((localP.x - rp.x) * 1000) / 1000,
              ty: Math.round((localP.y - rp.y) * 1000) / 1000,
              tz: Math.round((localP.z - rp.z) * 1000) / 1000,
            };
          } else {
            hipsNode.quaternion.copy(dummy.quaternion);
            const e = new THREE.Euler().setFromQuaternion(dummy.quaternion, 'XYZ');
            pendingDragPatchRef.current['Hips'] = {
              ...cur,
              rx: Math.round(e.x * RAD2DEG * 10) / 10,
              ry: Math.round(e.y * RAD2DEG * 10) / 10,
              rz: Math.round(e.z * RAD2DEG * 10) / 10,
            };
          }
          hipsNode.updateMatrixWorld(true);
          return;
        }

        const chain = RIGIFY_IK_CHAINS.find((c) => c.id === hid);
        if (!chain) return;
        const uNode = bmap[chain.upperBone];
        const lNode = bmap[chain.lowerBone];
        const tNode = bmap[chain.tipBone];
        if (!uNode || !lNode || !tNode) return;

        const upperW = new THREE.Vector3();
        uNode.getWorldPosition(upperW);
        const poleW = upperW.clone().addScaledVector(chain.poleHintDir, 0.55);

        const solved = solveTwoBoneIK(uNode, lNode, tNode, dummy.position.clone(), poleW);
        // APPLY DIRECTLY TO THREE.JS BONES IMMEDIATELY -> 0ms INSTANTANEOUS 60 FPS MOVEMENT!
        uNode.rotation.set(solved.upperPose.rx * DEG2RAD, solved.upperPose.ry * DEG2RAD, solved.upperPose.rz * DEG2RAD, 'XYZ');
        lNode.rotation.set(solved.lowerPose.rx * DEG2RAD, solved.lowerPose.ry * DEG2RAD, solved.lowerPose.rz * DEG2RAD, 'XYZ');
        uNode.updateMatrixWorld(true);

        pendingDragPatchRef.current[chain.upperBone] = solved.upperPose;
        pendingDragPatchRef.current[chain.lowerBone] = solved.lowerPose;
        return;
      }

      // Direct FK Bone rotation/move: TransformControls already mutates bNode live every frame!
      const boneId = st.selectedBone;
      const bNode = bmap[boneId];
      if (!bNode) return;
      const eul = new THREE.Euler().setFromQuaternion(bNode.quaternion, 'XYZ');
      const rp = rpos[boneId];
      const patch: BonePose = {
        rx: Math.round(eul.x * RAD2DEG * 10) / 10,
        ry: Math.round(eul.y * RAD2DEG * 10) / 10,
        rz: Math.round(eul.z * RAD2DEG * 10) / 10,
      };
      if (boneId === 'Hips' && rp) {
        patch.tx = Math.round((bNode.position.x - rp.x) * 1000) / 1000;
        patch.ty = Math.round((bNode.position.y - rp.y) * 1000) / 1000;
        patch.tz = Math.round((bNode.position.z - rp.z) * 1000) / 1000;
      }
      pendingDragPatchRef.current[boneId] = patch;
    });

    const clothGroup = new THREE.Group();
    scene.add(clothGroup);
    clothGroupRef.current = clothGroup;

    const raycaster = new THREE.Raycaster();
    const pointerDownPos = { x: 0, y: 0 };
    const grabHitVec = new THREE.Vector3();

    const getNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos.x = e.clientX;
      pointerDownPos.y = e.clientY;

      // Marvelous Designer-style live 3D Cloth Grab & Tug while simulating!
      const st = stateRef.current;
      if (st.clothSimActive && st.clothSimRunning && clothMeshRef.current && clothSimRef.current && e.button === 0) {
        raycaster.setFromCamera(getNdc(e), camera);
        const hits = raycaster.intersectObject(clothMeshRef.current, false);
        if (hits.length > 0) {
          const hitPt = hits[0].point;
          const posArr = clothSimRef.current.data.positions;
          let bestIdx = -1;
          let bestD2 = Infinity;
          for (let i = 0; i < posArr.length / 3; i++) {
            const dx = posArr[i * 3] - hitPt.x;
            const dy = posArr[i * 3 + 1] - hitPt.y;
            const dz = posArr[i * 3 + 2] - hitPt.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) {
            clothSimRef.current.grabVertIdx = bestIdx;
            clothSimRef.current.grabTarget.copy(hitPt);
            const camDir = new THREE.Vector3();
            camera.getWorldDirection(camDir);
            clothGrabPlaneRef.current.setFromNormalAndCoplanarPoint(camDir.negate(), hitPt);
            isGrabbingClothRef.current = true;
            controls.enabled = false;
          }
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isGrabbingClothRef.current || !clothSimRef.current) return;
      raycaster.setFromCamera(getNdc(e), camera);
      if (raycaster.ray.intersectPlane(clothGrabPlaneRef.current, grabHitVec)) {
        clothSimRef.current.grabTarget.copy(grabHitVec);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isGrabbingClothRef.current) {
        isGrabbingClothRef.current = false;
        if (clothSimRef.current) clothSimRef.current.grabVertIdx = -1;
        controls.enabled = true;
        return;
      }
      if (isDraggingGizmoRef.current) return;
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;
      if (stateRef.current.workspaceMode !== 'animation' || !stateRef.current.showRigWidgets) return;

      raycaster.setFromCamera(getNdc(e), camera);
      const targets = [
        ...Object.values(ikMarkerMapRef.current),
        ...Object.values(fkMarkerMapRef.current),
      ];
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        stateRef.current.onPoseModeChange(true);
        if (ud.kind === 'ik') {
          stateRef.current.onSelectIKHandle(ud.handleId as IKHandleId);
          stateRef.current.onGizmoModeChange('translate');
        } else if (ud.kind === 'fk') {
          stateRef.current.onSelectIKHandle(null);
          stateRef.current.onSelectBone(ud.boneId as string);
          stateRef.current.onGizmoModeChange('rotate');
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const clock = new THREE.Clock();
    let rafId = 0;
    let lastReport = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const st = stateRef.current;

      if (st.clothSimActive) {
        // Hold avatar cleanly in A-Pose during 2D->3D Cloth Sewing & Draping!
        applyPoseToBones({});
        if (st.clothSimRunning && clothSimRef.current && avatarColRef.current && st.clothPatternProject) {
          const sim = clothSimRef.current;
          sim.step(st.clothPatternProject, avatarColRef.current, 4);

          if (clothMeshRef.current) {
            const geo = clothMeshRef.current.geometry;
            const posAttr = geo.attributes.position as THREE.BufferAttribute;
            posAttr.needsUpdate = true;
            geo.computeVertexNormals();
            syncRimFromSim(sim, geo);
            syncButtonsFromSim(sim);
          }
          if (clothThreadsRef.current && clothThreadsRef.current.visible) {
            const tPos = clothThreadsRef.current.geometry.attributes.position as THREE.BufferAttribute;
            const arr = tPos.array as Float32Array;
            const seams = sim.data.seamPairs;
            const p = sim.data.positions;
            for (let i = 0; i < seams.length / 2; i++) {
              const ia = seams[i * 2] * 3;
              const ib = seams[i * 2 + 1] * 3;
              const d = Math.hypot(p[ib] - p[ia], p[ib + 1] - p[ia + 1], p[ib + 2] - p[ia + 2]);
              if (d < 0.005) {
                arr[i * 6] = arr[i * 6 + 3] = p[ia];
                arr[i * 6 + 1] = arr[i * 6 + 4] = p[ia + 1];
                arr[i * 6 + 2] = arr[i * 6 + 5] = p[ia + 2];
              } else {
                arr[i * 6] = p[ia];
                arr[i * 6 + 1] = p[ia + 1];
                arr[i * 6 + 2] = p[ia + 2];
                arr[i * 6 + 3] = p[ib];
                arr[i * 6 + 4] = p[ib + 1];
                arr[i * 6 + 5] = p[ib + 2];
              }
            }
            tPos.needsUpdate = true;
          }
        }
      } else if (st.poseMode) {
        if (!isDraggingGizmoRef.current) {
          applyPoseToBones(st.bonePoses);
        }
      } else {
        const customClip = st.customClips.find((c) => c.name === st.activeClip);
        if (customClip) {
          const dur = Math.max(customClip.duration, 0.2);
          if (st.scrubTime !== null) {
            customClockRef.current = st.scrubTime;
          } else if (st.playing) {
            customClockRef.current = (customClockRef.current + dt * st.animSpeed) % dur;
          }
          applyPoseToBones(sampleCustomClipPose(customClip, customClockRef.current));
          if (performance.now() - lastReport > 60) {
            lastReport = performance.now();
            onTimeUpdate(customClockRef.current, dur);
          }
        } else if (mixerRef.current) {
          if (st.scrubTime !== null) {
            mixerRef.current.setTime(st.scrubTime);
          } else if (st.playing) {
            mixerRef.current.update(dt * st.animSpeed);
          }
          const clipObj = clipsRef.current.find((c) => c.name === st.activeClip);
          if (clipObj && performance.now() - lastReport > 60) {
            lastReport = performance.now();
            const act = mixerRef.current.existingAction(clipObj);
            if (act) onTimeUpdate(act.time % Math.max(clipObj.duration, 0.1), clipObj.duration);
          }
        }
      }

      if (modelGroupRef.current) {
        modelGroupRef.current.updateMatrixWorld(true);
      }
      syncRigMarkers();

      if (st.autoRotate && modelGroupRef.current && !isDraggingGizmoRef.current && !st.clothSimActive) {
        modelGroupRef.current.rotation.y += dt * 0.45;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      tCtrl.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  // Attach/detach 3D TransformControls ONLY when selection/mode/model changes (NEVER on every bonePoses tick!)
  useEffect(() => {
    const tCtrl = transformCtrlRef.current;
    const dummy = ikGizmoDummyRef.current;
    if (!tCtrl || !dummy) return;

    if (workspaceMode !== 'animation' || !poseMode || !showRigWidgets) {
      tCtrl.detach();
      return;
    }

    const bmap = bonesMapRef.current;
    if (selectedIKHandle) {
      const targetMap: Record<IKHandleId, string> = {
        IK_Hand_L: 'LeftHand',
        IK_Hand_R: 'RightHand',
        IK_Foot_L: 'LeftFoot',
        IK_Foot_R: 'RightFoot',
        CTRL_COG: 'Hips',
      };
      const node = bmap[targetMap[selectedIKHandle]];
      if (node && !isDraggingGizmoRef.current) {
        node.updateMatrixWorld(true);
        node.getWorldPosition(dummy.position);
        node.getWorldQuaternion(dummy.quaternion);
      }
      tCtrl.showX = axisLock === 'XYZ' || axisLock === 'X';
      tCtrl.showY = axisLock === 'XYZ' || axisLock === 'Y';
      tCtrl.showZ = axisLock === 'XYZ' || axisLock === 'Z';
      tCtrl.setMode(selectedIKHandle === 'CTRL_COG' ? gizmoMode : 'translate');
      tCtrl.setSpace('world');
      tCtrl.attach(dummy);
    } else {
      const node = bmap[selectedBone];
      if (node) {
        tCtrl.showX = axisLock === 'XYZ' || axisLock === 'X';
        tCtrl.showY = axisLock === 'XYZ' || axisLock === 'Y';
        tCtrl.showZ = axisLock === 'XYZ' || axisLock === 'Z';
        tCtrl.setMode(selectedBone === 'Hips' ? gizmoMode : 'rotate');
        tCtrl.setSpace('local');
        tCtrl.attach(node);
      } else {
        tCtrl.detach();
      }
    }
  }, [workspaceMode, poseMode, selectedBone, selectedIKHandle, gizmoMode, axisLock, showRigWidgets, glbBuffer]);

  // Live 60 FPS Facial BlendShape Expressions (Smile, Frown, Mouth_Open, Mouth_Oh, Angry_Brows, Blink)
  useEffect(() => {
    const root = modelGroupRef.current;
    if (!root || !expressions) return;
    root.traverse((obj: any) => {
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        for (const [k, val] of Object.entries(expressions)) {
          const idx = obj.morphTargetDictionary[k];
          if (idx !== undefined) {
            obj.morphTargetInfluences[idx] = val;
          }
        }
      }
    });
  }, [expressions, glbBuffer]);

  // Load new GLB
  useEffect(() => {
    if (!glbBuffer || !sceneRef.current) return;
    const scene = sceneRef.current;
    const loader = new GLTFLoader();

    loader.parse(
      glbBuffer,
      '',
      (gltf) => {
        if (transformCtrlRef.current) transformCtrlRef.current.detach();
        if (modelGroupRef.current) scene.remove(modelGroupRef.current);
        if (skeletonHelperRef.current) {
          scene.remove(skeletonHelperRef.current);
          skeletonHelperRef.current = null;
        }
        if (mixerRef.current) {
          mixerRef.current.stopAllAction();
          mixerRef.current = null;
        }

        const root = gltf.scene;
        const bmap: Record<string, THREE.Object3D> = {};
        const rpos: Record<string, THREE.Vector3> = {};

        root.traverse((obj: any) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.userData.origMaterial = obj.material;
            if (obj.material) obj.material.wireframe = wireframe;
          }
          if (obj.name) {
            for (const [canonical, aliases] of Object.entries(BONE_ALIASES)) {
              if (aliases.includes(obj.name)) {
                bmap[canonical] = obj;
                rpos[canonical] = obj.position.clone();
              }
            }
          }
        });

        bonesMapRef.current = bmap;
        restPosMapRef.current = rpos;
        modelGroupRef.current = root;
        scene.add(root);

        // Extract exact morphed body surface + landmarks in bind A-pose for live 3D cloth sewing collision!
        applyPoseToBones({});
        root.updateMatrixWorld(true);
        avatarColRef.current = buildAvatarCollisionFromThreeGroup(
          root,
          stateRef.current.clothPatternProject?.slot ?? 'top'
        );
        setAvatarMeshVersion((v) => v + 1);

        const skelHelper = new THREE.SkeletonHelper(root);
        skelHelper.visible = showSkeleton;
        skeletonHelperRef.current = skelHelper;
        scene.add(skelHelper);

        const mixer = new THREE.AnimationMixer(root);
        mixerRef.current = mixer;
        clipsRef.current = gltf.animations || [];

        const names = clipsRef.current.map((c) => c.name);
        onBuiltInClipsLoaded(names);

        if (stateRef.current.clothSimActive) {
          applyPoseToBones({});
        } else if (stateRef.current.poseMode) {
          applyPoseToBones(stateRef.current.bonePoses);
        } else {
          const target = clipsRef.current.find((c) => c.name === stateRef.current.activeClip) || clipsRef.current[0];
          if (target) mixer.clipAction(target).play();
        }
      },
      (err) => console.error('GLTF parse error:', err)
    );
  }, [glbBuffer]);

  // Structural geometry key — excludes color, thickness, trims & buttons so tweaking them updates LIVE without resetting folds!
  const clothGeomKey = clothPatternProject
    ? JSON.stringify({
        id: clothPatternProject.id,
        slot: clothPatternProject.slot,
        pd: clothPatternProject.particleDistanceMm,
        sh: clothPatternProject.shrinkage,
        pieces: clothPatternProject.pieces.map((p) => ({
          id: p.id,
          pts: p.points,
          pin: p.pinnedEdges,
          arr: p.arrangement,
          ox: p.offsetX,
          oy: p.offsetY,
          oz: p.offsetZ,
          wc: p.wrapCurvature,
          rx: p.rotateX ?? 0,
          ry: p.rotateY,
          rz: p.rotateZ ?? 0,
          fn: p.flipNormal,
          el: p.elasticEdges,
          il: p.internalLines?.map((l) => ({ id: l.id, k: l.kind, p: l.points })),
          hp: p.hostPieceId,
          hi: p.hostInternalLineId,
        })),
        seams: clothPatternProject.seams,
      })
    : '';

  const clothTrimKey = clothPatternProject
    ? JSON.stringify({
        f: clothPatternProject.fabric,
        c: clothColor,
        tex: clothPatternProject.customTextureB64 ? clothPatternProject.customTextureB64.slice(0, 64) + ':' + clothPatternProject.customTextureB64.length : '',
        ts: clothPatternProject.textureScale ?? 1,
        trot: clothPatternProject.textureRotation ?? 0,
        tox: clothPatternProject.textureOffsetX ?? 0,
        toy: clothPatternProject.textureOffsetY ?? 0,
        top: clothPatternProject.textureOpacity ?? 0.95,
        tp: clothPatternProject.textilePattern ?? 'none',
        ta: clothPatternProject.textileAccentColor ?? '#f2c94c',
        v: clothTexVersion,
        tr: clothPatternProject.pieces.map((p) => ({
          id: p.id,
          col: p.color,
          et: p.edgeTrims,
          ilt: p.internalLines?.map((l) => ({ id: l.id, k: l.kind, ts: l.topstitch })),
        })),
        seams: clothPatternProject.seams.map((s) => `${s.pieceA}:${s.edgeA}:${s.internalLineA || ''}`),
      })
    : '';

  const clothThicknessKey = clothPatternProject
    ? clothPatternProject.pieces.map((p) => `${p.id}:${p.thicknessMm ?? 2.5}`).join(',')
    : '';

  const clothButtonKey = clothPatternProject ? JSON.stringify(clothPatternProject.buttons || []) : '';

  const rebuildLiveButtonMeshes = (sim: LiveClothSimulator3D, targetGroup: THREE.Group) => {
    while (targetGroup.children.length > 0) {
      const ch = targetGroup.children[0] as THREE.Mesh;
      targetGroup.remove(ch);
      ch.geometry?.dispose?.();
      (ch.material as THREE.Material | undefined)?.dispose?.();
    }
    const baseBtnGeo = new THREE.CylinderGeometry(1.0, 1.08, 0.36, 12);
    for (const b of sim.data.buttons) {
      const rough =
        b.style === 'brass' ? 0.24 : b.style === 'stud' ? 0.20 : b.style === 'pearl' ? 0.18 : b.style === 'wood' ? 0.68 : 0.84;
      const metal =
        b.style === 'brass' ? 0.86 : b.style === 'stud' ? 0.92 : b.style === 'pearl' ? 0.15 : 0.0;
      const bMat = new THREE.MeshStandardMaterial({
        color: b.color || '#d4a338',
        roughness: rough,
        metalness: metal,
      });
      const bMesh = new THREE.Mesh(baseBtnGeo.clone(), bMat);
      bMesh.scale.setScalar(b.radiusM);
      bMesh.castShadow = true;
      targetGroup.add(bMesh);
    }
    baseBtnGeo.dispose();
    syncButtonsFromSim(sim);
  };

  // Build / rebuild Live 3D Cloth Mesh, Thickness Rims, 3D Buttons, Sewing Threads & Tack Pins from 2D CAD Pattern!
  useEffect(() => {
    const group = clothGroupRef.current;
    const root = modelGroupRef.current;
    if (!group) return;

    // Clear previous live cloth meshes & textures safely
    while (group.children.length > 0) {
      const child = group.children[0] as any;
      group.remove(child);
      if (child.isGroup) {
        child.traverse((sub: any) => {
          sub.geometry?.dispose?.();
          sub.material?.dispose?.();
        });
      } else {
        child.geometry?.dispose?.();
        child.material?.dispose?.();
      }
    }
    clothAlbedoTexRef.current?.dispose();
    clothNormalTexRef.current?.dispose();
    clothAlbedoTexRef.current = null;
    clothNormalTexRef.current = null;
    clothMeshRef.current = null;
    clothRimRef.current = null;
    clothButtonsGroupRef.current = null;
    clothThreadsRef.current = null;
    clothPinsRef.current = null;
    clothSimRef.current = null;

    // Restore visibility of avatar's existing slot meshes when leaving live sewing mode
    if (root) {
      root.traverse((obj: any) => {
        if (obj.isMesh && obj.userData.hiddenByClothSim) {
          obj.visible = true;
          obj.userData.hiddenByClothSim = false;
        }
      });
    }

    if (!clothSimActive || !clothPatternProject || !root) return;

    // Lock avatar in clean Bind A-Pose & rebuild layer-aware collision
    if (mixerRef.current) mixerRef.current.stopAllAction();
    applyPoseToBones({});
    root.updateMatrixWorld(true);
    avatarColRef.current = buildAvatarCollisionFromThreeGroup(root, clothPatternProject.slot);

    // Hide existing avatar mesh for the slot currently being drafted
    {
      const targetMat =
        clothPatternProject.slot === 'bottom'
          ? 'bottom'
          : clothPatternProject.slot === 'drape'
            ? 'drape'
            : 'top';
      root.traverse((obj: any) => {
        if (!obj.isMesh) return;
        const nm = (obj.name || '').toLowerCase();
        const mn = (obj.userData.origMaterial?.name || '').toLowerCase();
        if (nm.includes(targetMat) || mn === targetMat) {
          obj.visible = false;
          obj.userData.hiddenByClothSim = true;
        }
      });
    }

    if (clothPatternProject.pieces.length === 0) return;

    const built = buildClothSimDataFromProject(clothPatternProject, avatarColRef.current.landmarks);
    if (built.positions.length === 0 || built.indices.length === 0) return;

    const sim = new LiveClothSimulator3D(built);
    clothSimRef.current = sim;

    // 1. Bake live 2D UV Albedo (pre-bake custom texture, bindings, borders, topstitches, weave) + Tangent-Space Normal Map!
    const bakedTex = bakePatternTextures(clothPatternProject, built.uvBounds, 512, () =>
      setClothTexVersion((v) => v + 1)
    );
    const albedoTex = new THREE.CanvasTexture(bakedTex.previewAlbedoCanvas);
    albedoTex.flipY = false;
    albedoTex.colorSpace = THREE.SRGBColorSpace;
    const normalTex = new THREE.CanvasTexture(bakedTex.normalCanvas);
    normalTex.flipY = false;
    clothAlbedoTexRef.current = albedoTex;
    clothNormalTexRef.current = normalTex;

    const clothGeo = new THREE.BufferGeometry();
    clothGeo.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    clothGeo.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
    clothGeo.setIndex(new THREE.BufferAttribute(built.indices, 1));
    clothGeo.computeVertexNormals();

    const fab = FABRIC_SIM_PRESETS[clothPatternProject.fabric] || FABRIC_SIM_PRESETS.cotton;
    const clothMat = new THREE.MeshStandardMaterial({
      map: albedoTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: fab.roughness,
      metalness: clothPatternProject.fabric === 'silk' ? 0.12 : 0.02,
      side: THREE.DoubleSide,
    });
    const clothMesh = new THREE.Mesh(clothGeo, clothMat);
    clothMesh.castShadow = true;
    clothMesh.receiveShadow = true;
    group.add(clothMesh);
    clothMeshRef.current = clothMesh;

    // 2. Live 3D Boundary Thickness Rim Mesh (shows real Cloth Thickness mm on open hems/collars!)
    const nBnd = built.boundaryEdges.length / 2;
    if (nBnd > 0) {
      const rPos = new Float32Array(nBnd * 12);
      const rIdx = new Uint32Array(nBnd * 6);
      for (let i = 0; i < nBnd; i++) {
        const vb = i * 4;
        const ib = i * 6;
        rIdx[ib] = vb;
        rIdx[ib + 1] = vb + 3;
        rIdx[ib + 2] = vb + 1;
        rIdx[ib + 3] = vb;
        rIdx[ib + 4] = vb + 2;
        rIdx[ib + 5] = vb + 3;
      }
      const rimGeo = new THREE.BufferGeometry();
      rimGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
      rimGeo.setIndex(new THREE.BufferAttribute(rIdx, 1));
      const rimMat = new THREE.MeshStandardMaterial({
        color: clothPatternProject.pieces[0]?.color || clothColor,
        roughness: fab.roughness,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      const rimMesh = new THREE.Mesh(rimGeo, rimMat);
      group.add(rimMesh);
      clothRimRef.current = rimMesh;
      syncRimFromSim(sim, clothGeo);
    }

    // 3. Live 3D Barycentric Button Hardware Meshes!
    const btnGroup = new THREE.Group();
    group.add(btnGroup);
    clothButtonsGroupRef.current = btnGroup;
    rebuildLiveButtonMeshes(sim, btnGroup);

    // 4. Live 3D Colored Sewing Thread Lines connecting stitched edges!
    const nSeams = built.seamPairs.length / 2;
    if (nSeams > 0) {
      const threadPos = new Float32Array(nSeams * 6);
      const threadCol = new Float32Array(nSeams * 6);
      const tmpC = new THREE.Color();
      for (let i = 0; i < nSeams; i++) {
        const ia = built.seamPairs[i * 2] * 3;
        const ib = built.seamPairs[i * 2 + 1] * 3;
        threadPos[i * 6] = built.positions[ia];
        threadPos[i * 6 + 1] = built.positions[ia + 1];
        threadPos[i * 6 + 2] = built.positions[ia + 2];
        threadPos[i * 6 + 3] = built.positions[ib];
        threadPos[i * 6 + 4] = built.positions[ib + 1];
        threadPos[i * 6 + 5] = built.positions[ib + 2];
        tmpC.set(built.seamColors[i] || '#38bdf8');
        threadCol[i * 6] = threadCol[i * 6 + 3] = tmpC.r;
        threadCol[i * 6 + 1] = threadCol[i * 6 + 4] = tmpC.g;
        threadCol[i * 6 + 2] = threadCol[i * 6 + 5] = tmpC.b;
      }
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.BufferAttribute(threadPos, 3));
      tGeo.setAttribute('color', new THREE.BufferAttribute(threadCol, 3));
      const tMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
      const lines = new THREE.LineSegments(tGeo, tMat);
      lines.visible = clothShowThreads;
      group.add(lines);
      clothThreadsRef.current = lines;
    }

    // 5. Red 3D Tack Pins
    if (built.pinIndices.length > 0) {
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(built.pinTargets), 3));
      const pMat = new THREE.PointsMaterial({ color: '#f43f5e', size: 0.016, sizeAttenuation: true });
      const pts = new THREE.Points(pGeo, pMat);
      group.add(pts);
      clothPinsRef.current = pts;
    }
  }, [clothSimActive, clothResetToken, avatarMeshVersion, clothGeomKey]);

  // Live update textures (pre-bake UV images, bindings, topstitching, piece colors, fabric sheen) WITHOUT resetting draped folds!
  useEffect(() => {
    if (!clothMeshRef.current || !clothSimRef.current || !clothPatternProject) return;
    const bakedTex = bakePatternTextures(clothPatternProject, clothSimRef.current.data.uvBounds, 512, () =>
      setClothTexVersion((v) => v + 1)
    );
    const nextAlb = new THREE.CanvasTexture(bakedTex.previewAlbedoCanvas);
    nextAlb.flipY = false;
    nextAlb.colorSpace = THREE.SRGBColorSpace;
    const nextNrm = new THREE.CanvasTexture(bakedTex.normalCanvas);
    nextNrm.flipY = false;

    const mat = clothMeshRef.current.material as THREE.MeshStandardMaterial;
    const fab = FABRIC_SIM_PRESETS[clothPatternProject.fabric] || FABRIC_SIM_PRESETS.cotton;
    clothAlbedoTexRef.current?.dispose();
    clothNormalTexRef.current?.dispose();
    clothAlbedoTexRef.current = nextAlb;
    clothNormalTexRef.current = nextNrm;
    mat.map = nextAlb;
    mat.normalMap = nextNrm;
    mat.roughness = fab.roughness;
    mat.metalness = clothPatternProject.fabric === 'silk' ? 0.12 : 0.02;
    mat.needsUpdate = true;

    if (clothRimRef.current) {
      const rMat = clothRimRef.current.material as THREE.MeshStandardMaterial;
      rMat.color.set(clothPatternProject.pieces[0]?.color || clothColor);
      rMat.roughness = fab.roughness;
      rMat.needsUpdate = true;
    }
  }, [clothTrimKey]);

  // Live update per-piece Cloth Thickness (mm) rim extrusion WITHOUT resetting draped folds!
  useEffect(() => {
    if (!clothSimRef.current || !clothMeshRef.current || !clothPatternProject) return;
    const sim = clothSimRef.current;
    const tMap = new Map(clothPatternProject.pieces.map((p) => [p.id, Math.max(0.0005, Math.min(0.007, (p.thicknessMm ?? 2.5) * 0.001))]));
    for (let i = 0; i < sim.data.vertThicknessM.length; i++) {
      const th = tMap.get(sim.data.pieceIdsPerVert[i]);
      if (th !== undefined) sim.data.vertThicknessM[i] = th;
    }
    syncRimFromSim(sim, clothMeshRef.current.geometry);
  }, [clothThicknessKey]);

  // Live update 3D Buttons when user drops/edits/deletes buttons WITHOUT resetting draped folds!
  useEffect(() => {
    const sim = clothSimRef.current;
    const btnGroup = clothButtonsGroupRef.current;
    if (!sim || !btnGroup || !clothPatternProject) return;
    const pieceMap = new Map(sim.data.pieces.map((tp) => [tp.pieceId, tp]));
    const pieceSpecMap = new Map(clothPatternProject.pieces.map((p) => [p.id, p]));
    const rebound = [] as typeof sim.data.buttons;
    for (const btn of clothPatternProject.buttons || []) {
      const tri = pieceMap.get(btn.pieceId);
      const spec = pieceSpecMap.get(btn.pieceId);
      if (!tri || !spec || tri.indices.length < 3) continue;
      const off = tri.globalOffset;
      const pts = tri.pts2D;
      const tris = tri.indices;
      let bestT = 0, bestD = Infinity, w0 = 1 / 3, w1 = 1 / 3, w2 = 1 / 3;
      for (let t = 0; t < tris.length; t += 3) {
        const i0 = tris[t], i1 = tris[t + 1], i2 = tris[t + 2];
        const x0 = pts[i0][0], y0 = pts[i0][1];
        const x1 = pts[i1][0], y1 = pts[i1][1];
        const x2 = pts[i2][0], y2 = pts[i2][1];
        const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(denom) < 1e-6) continue;
        const u = ((y1 - y2) * (btn.x - x2) + (x2 - x1) * (btn.y - y2)) / denom;
        const v = ((y2 - y0) * (btn.x - x2) + (x0 - x2) * (btn.y - y2)) / denom;
        const w = 1 - u - v;
        if (u >= -0.02 && v >= -0.02 && w >= -0.02) {
          bestT = t;
          w0 = Math.max(0, u); w1 = Math.max(0, v); w2 = Math.max(0, w);
          const s = w0 + w1 + w2; w0 /= s; w1 /= s; w2 /= s;
          break;
        }
        const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3;
        const d = (cx - btn.x) ** 2 + (cy - btn.y) ** 2;
        if (d < bestD) { bestD = d; bestT = t; }
      }
      rebound.push({
        id: btn.id,
        v0: tris[bestT] + off,
        v1: tris[bestT + 1] + off,
        v2: tris[bestT + 2] + off,
        w0, w1, w2,
        radiusM: Math.max(0.004, Math.min(0.024, (btn.radiusMm || 8) * 0.001)),
        style: btn.style,
        color: btn.color,
        thicknessM: Math.max(0.0005, (spec.thicknessMm ?? 2.5) * 0.001),
      });
    }
    sim.data.buttons = rebound;
    rebuildLiveButtonMeshes(sim, btnGroup);
  }, [clothButtonKey]);

  // Toggle 3D Sewing Thread visibility cleanly without rebuilding sim!
  useEffect(() => {
    if (clothThreadsRef.current) clothThreadsRef.current.visible = clothShowThreads;
  }, [clothShowThreads]);

  // Expose full Tier-1 live baked payload (mesh + thickness + buttons + pre-bake UV texture + trim overlay + normal map)
  useEffect(() => {
    if (!clothBakeRef) return;
    clothBakeRef.current = () => {
      const sim = clothSimRef.current;
      const proj = stateRef.current.clothPatternProject;
      if (!sim || !proj) return null;
      const payload = sim.getBakedMeshPayload();
      const bakedTex = bakePatternTextures(proj, sim.data.uvBounds, 1024);
      return {
        ...payload,
        trimOverlayB64: canvasToPngBase64(bakedTex.trimOverlayCanvas),
        normalMapB64: canvasToPngBase64(bakedTex.normalCanvas),
      };
    };
  }, [clothBakeRef]);

  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer || poseMode) return;
    mixer.stopAllAction();
    if (clothSimActive || activeClip === 'BindPose') {
      applyPoseToBones({});
      return;
    }
    const isCustom = customClips.some((c) => c.name === activeClip);
    if (isCustom) return;
    const clip = clipsRef.current.find((c) => c.name === activeClip);
    if (clip) {
      const act = mixer.clipAction(clip);
      act.reset().play();
    }
  }, [activeClip, poseMode, customClips, clothSimActive]);

  useEffect(() => {
    const root = modelGroupRef.current;
    if (!root) return;
    const clayMat = new THREE.MeshStandardMaterial({ color: '#b4bcc6', roughness: 0.58, metalness: 0.05 });
    root.traverse((obj: any) => {
      if (obj.isMesh && obj.userData.origMaterial) {
        if (solidClay) {
          obj.material = clayMat;
        } else {
          obj.material = obj.userData.origMaterial;
          if (Array.isArray(obj.material)) obj.material.forEach((m: any) => (m.wireframe = wireframe));
          else obj.material.wireframe = wireframe;
        }
      }
    });
  }, [wireframe, solidClay, glbBuffer]);

  useEffect(() => {
    if (skeletonHelperRef.current) skeletonHelperRef.current.visible = showSkeleton;
  }, [showSkeleton]);

  const activeClothPiece =
    clothSimActive && clothPatternProject
      ? clothPatternProject.pieces.find((p) => p.id === selectedClothPieceId) || clothPatternProject.pieces[0] || null
      : null;

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#121215]">
      {/* Spacious Black & White Top Viewport Header Bar */}
      <div className="z-10 flex h-10 shrink-0 items-center justify-between border-b border-white/[0.09] bg-[#111114] px-3 text-[11px]">
        <div className="flex items-center gap-2">
          {workspaceMode === 'animation' ? (
            <>
              <div className="flex rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[10.5px]">
                <button
                  onClick={() => {
                    onPoseModeChange(true);
                    onGizmoModeChange('translate');
                    if (!selectedIKHandle) onSelectIKHandle('IK_Hand_R');
                    modalTriggerRef?.current?.('grab');
                  }}
                  title="Press G then move mouse (X/Y/Z locks axis, Click confirms, Esc cancels)"
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                    modalHud?.mode === 'grab' || (selectedIKHandle && poseMode)
                      ? 'bg-white text-black font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Move className="h-3 w-3" /> Grab (G)
                </button>
                <button
                  onClick={() => {
                    onPoseModeChange(true);
                    onSelectIKHandle(null);
                    onGizmoModeChange('rotate');
                    modalTriggerRef?.current?.('rotate');
                  }}
                  title="Press R then move mouse (X/Y/Z locks axis, Click confirms, Esc cancels)"
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                    modalHud?.mode === 'rotate' || (!selectedIKHandle && poseMode)
                      ? 'bg-white text-black font-semibold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <RefreshCw className="h-3 w-3" /> Rotate (R)
                </button>
              </div>
              <div className="flex items-center gap-0.5 rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[10px]">
                {(['XYZ', 'X', 'Y', 'Z'] as const).map((ax) => (
                  <button
                    key={ax}
                    onClick={() => onAxisLockChange?.(ax)}
                    title={`Axis Lock: ${ax} (Press X/Y/Z)`}
                    className={`rounded-lg px-2 py-0.5 font-mono font-semibold transition ${
                      axisLock === ax
                        ? ax === 'X'
                          ? 'bg-rose-500 text-white'
                          : ax === 'Y'
                            ? 'bg-emerald-500 text-black'
                            : ax === 'Z'
                              ? 'bg-sky-500 text-black'
                              : 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {ax}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowRigWidgets((v) => !v)}
                className={`rounded-xl border px-2.5 py-1 text-[10px] font-medium transition ${
                  showRigWidgets
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-white/[0.08] bg-[#09090b] text-zinc-400'
                }`}
              >
                {showRigWidgets ? 'Handles On' : 'Handles Off'}
              </button>
            </>
          ) : (
            <>
              <div className="flex rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[10.5px]">
                {(['stylized_lowpoly', 'semi_realistic_midpoly', 'high_detail'] as StyleMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => onStyleModeChange(m)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      styleMode === m ? 'bg-white font-semibold text-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {m === 'stylized_lowpoly' ? 'Low-Poly' : m === 'semi_realistic_midpoly' ? 'Mid-Poly' : 'High-Poly'}
                  </button>
                ))}
              </div>
              <div className="flex rounded-xl border border-white/[0.10] bg-[#09090b] p-0.5 text-[10.5px]">
                {(['smooth', 'flat_faceted'] as ShadingMode[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => onShadingModeChange(s)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      shadingMode === s ? 'bg-white font-semibold text-black' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {s === 'smooth' ? 'Smooth' : 'Faceted'}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Camera Views & Overlays */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-xl border border-white/[0.10] bg-[#09090b] px-1.5 py-0.5 text-[10px] text-zinc-300">
            <Camera className="mr-0.5 h-3 w-3 text-zinc-500" />
            <button onClick={() => setCameraPreset([0.35, 1.0, 3.45], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Full</button>
            <button onClick={() => setCameraPreset([0, 1.50, 0.85], [0, 1.47, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Face</button>
            <button onClick={focusHandsCamera} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Hands</button>
            <button onClick={() => setCameraPreset([0.32, 0.24, 0.98], [0, 0.14, 0.04])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Shoes</button>
            <button onClick={() => setCameraPreset([2.6, 1.0, 0.2], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Side</button>
            <button onClick={() => setCameraPreset([0, 1.05, -3.2], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Back</button>
          </div>

          <button onClick={() => setWireframe((w) => !w)} title="Wireframe (Z)" className={`rounded-xl p-1.5 transition ${wireframe ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white'}`}>
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setSolidClay((c) => !c)} title="Clay Shading" className={`rounded-xl p-1.5 transition ${solidClay ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white'}`}>
            <Box className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setShowSkeleton((s) => !s)} title="Skeleton" className={`rounded-xl p-1.5 transition ${showSkeleton ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white'}`}>
            <Bone className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setAutoRotate((r) => !r)} title="Turntable" className={`rounded-xl p-1.5 transition ${autoRotate ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white'}`}>
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Canvas */}
      <div
        ref={containerRef}
        className={`relative flex-1 ${modalHud ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {/* Active Blender-Style Modal Transform HUD Banner */}
      {modalHud && (
        <div
          data-testid="modal-transform-hud"
          className="pointer-events-none absolute left-1/2 top-12 z-30 flex max-w-[94%] -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-2xl border border-white/40 bg-[#09090b]/95 px-4 py-2 text-[11px] text-white shadow-2xl backdrop-blur-xl"
        >
          <span className="shrink-0 whitespace-nowrap rounded-lg bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
            {modalHud.mode === 'grab' ? 'GRAB (G)' : 'ROTATE (R)'}
          </span>
          <span className="shrink-0 font-semibold">{modalHud.targetLabel}</span>
          <span
            className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              modalHud.axis === 'X'
                ? 'bg-rose-500 text-white'
                : modalHud.axis === 'Y'
                  ? 'bg-emerald-500 text-black'
                  : modalHud.axis === 'Z'
                    ? 'bg-sky-500 text-black'
                    : 'bg-white/15 text-zinc-200'
            }`}
          >
            Axis: {modalHud.axis}
          </span>
          <span className="shrink-0 font-mono text-zinc-200">{modalHud.readout}</span>
          <span className="hidden text-[10px] text-zinc-400 xl:inline">
            X/Y/Z Lock · Shift Fine · Click Confirm · Esc Cancel
          </span>
        </div>
      )}

      {/* 3D Cloth Shape Quick Rotate & Placement Overlay (visible in Pattern Studio when paused) */}
      {clothSimActive && !clothSimRunning && activeClothPiece && onUpdateClothPiece3D && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl border border-white/[0.14] bg-[#0e0e11]/92 px-3 py-1.5 text-[10px] text-zinc-200 shadow-2xl backdrop-blur-xl">
          <span className="font-semibold text-white">{activeClothPiece.name}</span>
          <span className="h-3 w-px bg-white/[0.12]" />
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateX: (activeClothPiece.rotateX ?? 0) - 15,
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            Tilt X -15°
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateX: (activeClothPiece.rotateX ?? 0) + 15,
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            +15°
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateY: (activeClothPiece.rotateY ?? 0) - 15,
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            Yaw Y -15°
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateY: (activeClothPiece.rotateY ?? 0) + 15,
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            +15°
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateZ: (activeClothPiece.rotateZ ?? 0) + 15,
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            Roll Z +15°
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateX: 0,
                rotateY: 0,
                rotateZ: 0,
              })
            }
            className="rounded-lg border border-white/[0.15] px-1.5 py-0.5 text-zinc-400 hover:bg-white hover:text-black"
          >
            0°
          </button>
        </div>
      )}

      {/* Top-Left Monochrome HUD Card */}
      <div className="pointer-events-none absolute left-3 top-12 flex flex-col gap-0.5 rounded-2xl border border-white/[0.09] bg-[#0e0e11]/85 px-3 py-2 font-mono text-[10px] text-zinc-400 backdrop-blur-md">
        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-white">
          <Layers className="h-3 w-3 text-white" />
          {workspaceMode === 'animation'
            ? poseMode
              ? selectedIKHandle
                ? `IK: ${selectedIKHandle}${axisLock !== 'XYZ' ? ` [${axisLock}]` : ''}`
                : `FK: ${selectedBone}${axisLock !== 'XYZ' ? ` [${axisLock}]` : ''}`
              : `Clip: ${activeClip}`
            : workspaceMode === 'wardrobe'
              ? 'Cloth & Wardrobe Studio'
              : workspaceMode === 'hair'
                ? 'Hair Studio'
                : 'Character Studio'}
        </div>
        {stats && (
          <>
            <div>Tris: {stats.triangles.toLocaleString()} · Verts: {stats.vertices.toLocaleString()}</div>
            <div>
              Bones: {stats.bones}
              {stats.ik_helper_bones ? ` (+${stats.ik_helper_bones} IK)` : ''} · {stats.height_m.toFixed(2)}m
            </div>
          </>
        )}
      </div>

      {loading && (
        <div className="pointer-events-none absolute right-3 top-12 flex items-center gap-1.5 rounded-2xl border border-white/[0.14] bg-[#0e0e11]/92 px-3 py-1.5 text-[11px] font-medium text-white shadow-xl backdrop-blur-md">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
          Updating 3D Mesh…
        </div>
      )}
    </div>
  );
};
