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
  clothBakeRef?: React.MutableRefObject<(() => { positions: number[]; uvs: number[]; indices: number[] } | null) | null>;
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

  // Live 3D Cloth Sewing refs
  const clothGroupRef = useRef<THREE.Group | null>(null);
  const clothMeshRef = useRef<THREE.Mesh | null>(null);
  const clothThreadsRef = useRef<THREE.LineSegments | null>(null);
  const clothPinsRef = useRef<THREE.Points | null>(null);
  const clothSimRef = useRef<LiveClothSimulator3D | null>(null);
  const avatarColRef = useRef<AvatarCollisionMesh | null>(null);
  const clothGrabPlaneRef = useRef<THREE.Plane>(new THREE.Plane());
  const isGrabbingClothRef = useRef<boolean>(false);
  const [avatarMeshVersion, setAvatarMeshVersion] = useState(0);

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

  // Initialize Blender-style 3D Viewport + Zero-Latency TransformControls once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#232528');
    scene.fog = new THREE.Fog('#232528', 8.0, 20.0);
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
          sim.step(st.clothPatternProject, avatarColRef.current, 2);

          if (clothMeshRef.current) {
            const geo = clothMeshRef.current.geometry;
            const posAttr = geo.attributes.position as THREE.BufferAttribute;
            posAttr.needsUpdate = true;
            geo.computeVertexNormals();
          }
          if (clothThreadsRef.current && clothThreadsRef.current.visible) {
            const tPos = clothThreadsRef.current.geometry.attributes.position as THREE.BufferAttribute;
            const arr = tPos.array as Float32Array;
            const seams = sim.data.seamPairs;
            const p = sim.data.positions;
            for (let i = 0; i < seams.length / 2; i++) {
              const ia = seams[i * 2] * 3;
              const ib = seams[i * 2 + 1] * 3;
              arr[i * 6] = p[ia];
              arr[i * 6 + 1] = p[ia + 1];
              arr[i * 6 + 2] = p[ia + 2];
              arr[i * 6 + 3] = p[ib];
              arr[i * 6 + 4] = p[ib + 1];
              arr[i * 6 + 5] = p[ib + 2];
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

  // Build / rebuild Live 3D Cloth Mesh, Colored 3D Sewing Threads, and Tack Pins from 2D CAD Pattern!
  useEffect(() => {
    const group = clothGroupRef.current;
    const root = modelGroupRef.current;
    if (!group) return;

    // Clear previous live cloth meshes
    while (group.children.length > 0) {
      const child = group.children[0] as any;
      group.remove(child);
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    }
    clothMeshRef.current = null;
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

    // Lock avatar in clean Bind A-Pose & rebuild layer-aware collision (Body + underlying pants for Tops/Drapes!)
    if (mixerRef.current) mixerRef.current.stopAllAction();
    applyPoseToBones({});
    root.updateMatrixWorld(true);
    avatarColRef.current = buildAvatarCollisionFromThreeGroup(root, clothPatternProject.slot);

    // Hide existing avatar mesh for the slot currently being drafted so panels hover cleanly over skin/underlayer!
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

    // 1. Live 3D Cloth Mesh (Vertex-colored per pattern piece blended with active fabric color!)
    const clothGeo = new THREE.BufferGeometry();
    clothGeo.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    clothGeo.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
    clothGeo.setIndex(new THREE.BufferAttribute(built.indices, 1));

    // Subtle per-piece tinting so multi-panel patterns are easy to distinguish while sewing
    const nVerts = built.positions.length / 3;
    const vColors = new Float32Array(nVerts * 3);
    const pieceColorMap = new Map(clothPatternProject.pieces.map((p) => [p.id, new THREE.Color(p.color || clothColor)]));
    const fallbackCol = new THREE.Color(clothColor);
    for (let i = 0; i < nVerts; i++) {
      const c = pieceColorMap.get(built.pieceIdsPerVert[i]) || fallbackCol;
      vColors[i * 3] = c.r;
      vColors[i * 3 + 1] = c.g;
      vColors[i * 3 + 2] = c.b;
    }
    clothGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    clothGeo.computeVertexNormals();

    const fab = FABRIC_SIM_PRESETS[clothPatternProject.fabric] || FABRIC_SIM_PRESETS.cotton;
    const clothMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: fab.roughness,
      metalness: clothPatternProject.fabric === 'silk' ? 0.12 : 0.02,
      side: THREE.DoubleSide,
    });
    const clothMesh = new THREE.Mesh(clothGeo, clothMat);
    clothMesh.castShadow = true;
    clothMesh.receiveShadow = true;
    group.add(clothMesh);
    clothMeshRef.current = clothMesh;

    // 2. Live 3D Colored Sewing Thread Lines connecting stitched edges!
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

    // 3. Red 3D Tack Pins
    if (built.pinIndices.length > 0) {
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(built.pinTargets), 3));
      const pMat = new THREE.PointsMaterial({ color: '#f43f5e', size: 0.016, sizeAttenuation: true });
      const pts = new THREE.Points(pGeo, pMat);
      group.add(pts);
      clothPinsRef.current = pts;
    }
  }, [
    clothSimActive,
    clothResetToken,
    avatarMeshVersion,
    clothColor,
    clothPatternProject?.id,
    clothPatternProject?.slot,
    clothPatternProject?.particleDistanceMm,
    clothPatternProject?.shrinkage,
    clothPatternProject?.pieces,
    clothPatternProject?.seams,
  ]);

  // Live update fabric surface roughness/sheen without resetting draped folds!
  useEffect(() => {
    if (!clothMeshRef.current || !clothPatternProject) return;
    const mat = clothMeshRef.current.material as THREE.MeshStandardMaterial;
    const fab = FABRIC_SIM_PRESETS[clothPatternProject.fabric] || FABRIC_SIM_PRESETS.cotton;
    mat.roughness = fab.roughness;
    mat.metalness = clothPatternProject.fabric === 'silk' ? 0.12 : 0.02;
    mat.needsUpdate = true;
  }, [clothPatternProject?.fabric]);

  // Toggle 3D Sewing Thread visibility cleanly without rebuilding sim!
  useEffect(() => {
    if (clothThreadsRef.current) clothThreadsRef.current.visible = clothShowThreads;
  }, [clothShowThreads]);

  // Expose live baked mesh getter for "Bake & Auto-Rig to Character"
  useEffect(() => {
    if (!clothBakeRef) return;
    clothBakeRef.current = () => {
      if (!clothSimRef.current) return null;
      return clothSimRef.current.getBakedMeshPayload();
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

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#232528]">
      {/* Top Viewport Header Bar */}
      <div className="z-10 flex h-8 shrink-0 items-center justify-between border-b border-[#383838] bg-[#2a2c30] px-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          {workspaceMode === 'animation' ? (
            <>
              <span className="rounded bg-[#0e7490]/30 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                Rigify IK/FK Viewport (Instant 60 FPS)
              </span>
              <div className="flex rounded border border-[#444] bg-[#1e1e1e] p-0.5 text-[10px]">
                <button
                  onClick={() => {
                    onPoseModeChange(true);
                    onGizmoModeChange('translate');
                    if (!selectedIKHandle) onSelectIKHandle('IK_Hand_R');
                  }}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 ${
                    selectedIKHandle && poseMode ? 'bg-cyan-600 text-white' : 'text-[#b5b5b5] hover:text-white'
                  }`}
                >
                  <Move className="h-3 w-3" /> IK Move (G)
                </button>
                <button
                  onClick={() => {
                    onPoseModeChange(true);
                    onSelectIKHandle(null);
                    onGizmoModeChange('rotate');
                  }}
                  className={`flex items-center gap-1 rounded px-2 py-0.5 ${
                    !selectedIKHandle && poseMode ? 'bg-[#e87a24] text-black font-semibold' : 'text-[#b5b5b5] hover:text-white'
                  }`}
                >
                  <RefreshCw className="h-3 w-3" /> FK Rotate (R)
                </button>
              </div>
              <div className="flex items-center gap-0.5 rounded border border-[#444] bg-[#1e1e1e] p-0.5 text-[10px]">
                {(['XYZ', 'X', 'Y', 'Z'] as const).map((ax) => (
                  <button
                    key={ax}
                    onClick={() => onAxisLockChange?.(ax)}
                    title={`Axis Lock: ${ax} (Press X/Y/Z)`}
                    className={`rounded px-1.5 py-0.5 font-mono font-semibold ${
                      axisLock === ax
                        ? ax === 'X'
                          ? 'bg-rose-600 text-white'
                          : ax === 'Y'
                            ? 'bg-emerald-600 text-white'
                            : ax === 'Z'
                              ? 'bg-sky-600 text-white'
                              : 'bg-[#4a4f5a] text-white'
                        : 'text-[#9aa0ac] hover:text-white'
                    }`}
                  >
                    {ax}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowRigWidgets((v) => !v)}
                className={`rounded border px-2 py-0.5 text-[10px] ${
                  showRigWidgets
                    ? 'border-cyan-500/60 bg-cyan-900/40 text-cyan-200'
                    : 'border-[#444] bg-[#222] text-[#999]'
                }`}
              >
                {showRigWidgets ? 'Handles On' : 'Handles Off'}
              </button>
            </>
          ) : (
            <>
              <div className="flex rounded border border-[#444] bg-[#1e1e1e] p-0.5 text-[10px]">
                {(['stylized_lowpoly', 'semi_realistic_midpoly', 'high_detail'] as StyleMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => onStyleModeChange(m)}
                    className={`rounded px-2 py-0.5 ${
                      styleMode === m ? 'bg-[#4772b3] font-medium text-white' : 'text-[#aaa] hover:text-white'
                    }`}
                  >
                    {m === 'stylized_lowpoly' ? 'Low-Poly' : m === 'semi_realistic_midpoly' ? 'Mid-Poly' : 'High-Poly'}
                  </button>
                ))}
              </div>
              <div className="flex rounded border border-[#444] bg-[#1e1e1e] p-0.5 text-[10px]">
                {(['smooth', 'flat_faceted'] as ShadingMode[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => onShadingModeChange(s)}
                    className={`rounded px-2 py-0.5 ${
                      shadingMode === s ? 'bg-[#5a5a5a] text-white' : 'text-[#999] hover:text-white'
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
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-0.5 rounded border border-[#3f3f3f] bg-[#1f2023] px-1 py-0.5 text-[10px] text-[#bbb]">
            <Camera className="mr-0.5 h-3 w-3 text-[#888]" />
            <button onClick={() => setCameraPreset([0.35, 1.0, 3.45], [0, 0.9, 0])} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Full</button>
            <button onClick={() => setCameraPreset([0, 1.50, 0.85], [0, 1.47, 0])} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Face</button>
            <button onClick={focusHandsCamera} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Hands</button>
            <button onClick={() => setCameraPreset([0.32, 0.24, 0.98], [0, 0.14, 0.04])} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Shoes</button>
            <button onClick={() => setCameraPreset([2.6, 1.0, 0.2], [0, 0.9, 0])} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Side</button>
            <button onClick={() => setCameraPreset([0, 1.05, -3.2], [0, 0.9, 0])} className="rounded px-1.5 hover:bg-[#3a3a3a] hover:text-white">Back</button>
          </div>

          <button onClick={() => setWireframe((w) => !w)} title="Wireframe (Z)" className={`rounded p-1 ${wireframe ? 'bg-[#4772b3] text-white' : 'text-[#aaa] hover:bg-[#3a3a3a]'}`}>
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setSolidClay((c) => !c)} title="Clay Shading" className={`rounded p-1 ${solidClay ? 'bg-[#4772b3] text-white' : 'text-[#aaa] hover:bg-[#3a3a3a]'}`}>
            <Box className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setShowSkeleton((s) => !s)} title="Skeleton" className={`rounded p-1 ${showSkeleton ? 'bg-[#e87a24] text-black' : 'text-[#aaa] hover:bg-[#3a3a3a]'}`}>
            <Bone className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setAutoRotate((r) => !r)} title="Turntable" className={`rounded p-1 ${autoRotate ? 'bg-[#4772b3] text-white' : 'text-[#aaa] hover:bg-[#3a3a3a]'}`}>
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Canvas */}
      <div ref={containerRef} className="relative flex-1 cursor-grab active:cursor-grabbing" />

      {/* Top-Left HUD */}
      <div className="pointer-events-none absolute left-2.5 top-10 flex flex-col gap-0.5 rounded bg-[#18191c]/80 px-2.5 py-1.5 font-mono text-[10px] text-[#c8ccd2] backdrop-blur-sm">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#e6e9ee]">
          <Layers className="h-3 w-3 text-[#e87a24]" />
          {workspaceMode === 'animation'
            ? poseMode
              ? selectedIKHandle
                ? `IK Handle: ${selectedIKHandle}${axisLock !== 'XYZ' ? ` [${axisLock}]` : ''}`
                : `FK Bone: ${selectedBone}${axisLock !== 'XYZ' ? ` [${axisLock}]` : ''}`
              : `Playback: ${activeClip}`
            : workspaceMode === 'wardrobe'
              ? 'Wardrobe Studio (Physics Sewing)'
              : workspaceMode === 'hair'
                ? 'Hair Studio (Modular Sculpt)'
                : 'Character Studio'}
        </div>
        {stats && (
          <>
            <div>Tris: {stats.triangles.toLocaleString()} | Verts: {stats.vertices.toLocaleString()}</div>
            <div>
              Bones: {stats.bones}
              {stats.ik_helper_bones ? ` (+${stats.ik_helper_bones} IK)` : ''} | Height: {stats.height_m.toFixed(2)}m
            </div>
          </>
        )}
      </div>

      {loading && (
        <div className="pointer-events-none absolute right-3 top-10 flex items-center gap-1.5 rounded border border-[#4772b3]/60 bg-[#1c2330]/90 px-2.5 py-1 text-[11px] text-[#cfe0ff]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6fa1f2]" />
          Updating 3D Mesh...
        </div>
      )}
    </div>
  );
};
