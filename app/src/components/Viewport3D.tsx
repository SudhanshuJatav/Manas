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
  CharacterSpec,
  CharacterStats,
  CustomAnimationClip,
  ShadingMode,
  StyleMode,
} from '../types';
import { RIGIFY_IK_CHAINS, solveTwoBoneIK } from '../utils/ikSolver';
import {
  buildClothSimDataFromProject,
  FABRIC_SIM_PRESETS,
  type ArrangementZone,
  type ClothPatternProject,
} from '../utils/patternMesher';
import {
  buildAvatarCollisionFromThreeGroup,
  computeStrictTPoseBonePoses,
  convertTPosePositionsToBindPose,
  LiveClothSimulator3D,
  type AvatarCollisionMesh,
} from '../utils/clothSimulator3D';
import { bakePatternTextures, canvasToPngBase64 } from '../utils/patternTextureBaker';
import {
  applyGroomBrush,
  buildHairLoomMesh,
  createHairFallSimulation,
  DEFAULT_EYEBROWS_MODIFIERS,
  DEFAULT_HEAD_FRAME,
  enforceHeadCollisionLocal,
  growStrandsFromMask,
  headLocalToWorld,
  mirrorStrandX,
  resamplePolyline,
  stepHairFallSimulation,
  worldToHeadLocal,
  type HairBrushTool,
  type HairFallSimulation,
  type HairGuideStrand,
  type HairLoomLayer,
  type HairLoomProject,
  type HairMaskPoint,
  type HairPinStyle,
  type HeadFrame,
  type Vec3,
} from '../utils/hairLoomEngine';
import { bakeHairLoomAtlas } from '../utils/hairAtlasBaker';
import {
  applyLiveBodyDeformation,
  captureLiveBodySnapshot,
  type LiveBodyDeformSnapshot,
} from '../utils/liveBodyDeform';

export interface HairBakePayload {
  layer: HairLoomLayer;
  geometryMode: 'stylized_locks' | 'alpha_cards';
  positions: number[];
  uvs: number[];
  indices: number[];
  albedoB64: string;
  normalB64: string;
  headAnchor: [number, number, number];
  headRadius: number;
}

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
  onSelectClothPiece?: (pieceId: string) => void;
  clothGizmoMode?: 'translate' | 'rotate' | 'scale' | 'off';
  onClothGizmoModeChange?: (mode: 'translate' | 'rotate' | 'scale' | 'off') => void;
  pickBodyZone3D?: boolean;
  onPickedBodyZone3D?: (zone: ArrangementZone) => void;
  onUpdateClothPiece3D?: (
    pieceId: string,
    patch: {
      offsetX?: number;
      offsetY?: number;
      offsetZ?: number;
      rotateX?: number;
      rotateY?: number;
      rotateZ?: number;
      scale?: number;
      flipNormal?: boolean;
    }
  ) => void;
  // Foot-Pinned Hips/Root Squat IK toggle (when lowering Hips/Root, knees bend naturally keeping feet planted!)
  pinFeetRootIK?: boolean;
  // Blender-style modal mouse Grab (G), Rotate (R) & Scale (S) trigger ref (works in Animation AND Wardrobe 3D!)
  modalTriggerRef?: React.MutableRefObject<((mode: 'grab' | 'rotate' | 'scale') => void) | null>;
  modalActiveRef?: React.MutableRefObject<boolean>;
  // Manas Hair Loom 3D Manual Hair, Beard & Eyebrows Sculpting Overlay
  hairLoomActive?: boolean;
  hairLoomProject?: HairLoomProject | null;
  hairBrushTool?: HairBrushTool;
  hairBrushRadius?: number;
  hairBrushStrength?: number;
  hairPinStyle?: HairPinStyle;
  onUpdateHairLoomProject?: (next: HairLoomProject, pushHistory?: boolean) => void;
  hairBakeRef?: React.MutableRefObject<((layer: HairLoomLayer) => HairBakePayload | null) | null>;
  hairGrowFromMaskRef?: React.MutableRefObject<((opts: { layer: HairLoomLayer; length: number; density: number; width: number }) => void) | null>;
  hairSimulateFallRef?: React.MutableRefObject<((layer: HairLoomLayer, gravity: number) => void) | null>;
  onHairLoomStats?: (stats: {
    hairTris: number;
    beardTris: number;
    eyebrowsTris: number;
    hairStrands: number;
    beardStrands: number;
    eyebrowsStrands: number;
    maskCount: number;
  }) => void;
  // Sims 4-style Direct 3D Click-and-Drag Body Sculpting + 3D Body Decals
  bodySculptActive?: boolean;
  bodyParams?: CharacterSpec['body'];
  faceParams?: CharacterSpec['face'];
  onPatchBody?: (patch: Partial<CharacterSpec['body']>) => void;
  onPatchFace?: (patch: Partial<CharacterSpec['face']>) => void;
  decalPlaceMode?: boolean;
  activeDecalId?: string | null;
  onPlaceBodyDecalUV?: (decalId: string, u: number, v: number) => void;
  // v7.0 Blender-Native Controls, Outliner, Game-Dev Props, Capsules, Stress-Test & Portrait Renderer
  blenderNavMode?: boolean;
  orthoMode?: boolean;
  onToggleOrtho?: () => void;
  frameSelectedRef?: React.MutableRefObject<(() => void) | null>;
  hiddenParts?: Record<string, boolean>;
  hipsSquatSolveRef?: React.MutableRefObject<
    ((hipsPatch: Partial<BonePose>) => Record<string, BonePose>) | null
  >;
  previewProp?: PreviewPropKind;
  previewPropSocket?: PropSocketId;
  customPropUrl?: string | null;
  showCapsules?: boolean;
  capsulesData?: RagdollCapsuleSpec[];
  stressTestActive?: boolean;
  capturePortraitRef?: React.MutableRefObject<
    ((expression?: 'neutral' | 'happy' | 'angry' | 'surprised') => string | null) | null
  >;
}

export type PreviewPropKind =
  | 'none'
  | 'chai_glass'
  | 'tea_kettle'
  | 'smartphone'
  | 'steering_wheel'
  | 'lantern'
  | 'tool_sword'
  | 'custom';

export type PropSocketId = 'Socket_Hand_R' | 'Socket_Hand_L' | 'Socket_Head' | 'Socket_Back';

export interface RagdollCapsuleSpec {
  name: string;
  bone: string;
  start: [number, number, number];
  end: [number, number, number];
  center: [number, number, number];
  radius: number;
  height: number;
}

/** Deep-dispose every BufferGeometry, Material, and PBR Texture map in an Object3D subtree to prevent WebGL VRAM leaks. */
function disposeObject3DDeep(obj: THREE.Object3D | null) {
  if (!obj) return;
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();
  const texKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'alphaMap',
    'emissiveMap',
    'bumpMap',
    'envMap',
  ] as const;

  obj.traverse((child: any) => {
    if (child.geometry && typeof child.geometry.dispose === 'function') {
      child.geometry.dispose();
    }
    const mats: THREE.Material[] = [];
    if (Array.isArray(child.material)) mats.push(...child.material);
    else if (child.material) mats.push(child.material);
    if (child.userData?.origMaterial) {
      if (Array.isArray(child.userData.origMaterial)) mats.push(...child.userData.origMaterial);
      else mats.push(child.userData.origMaterial);
    }
    for (const m of mats) {
      if (!m || disposedMats.has(m)) continue;
      disposedMats.add(m);
      for (const k of texKeys) {
        const tex = (m as any)[k] as THREE.Texture | undefined;
        if (tex && !disposedTex.has(tex) && typeof tex.dispose === 'function') {
          disposedTex.add(tex);
          tex.dispose();
        }
      }
      if (typeof m.dispose === 'function') m.dispose();
    }
  });
}

/** Build crisp procedural 3D handheld/socket props for instant in-viewport game-dev alignment preview! */
function buildProceduralPropGroup(kind: PreviewPropKind): THREE.Group | null {
  if (kind === 'none' || kind === 'custom') return null;
  const g = new THREE.Group();
  g.name = `Prop_${kind}`;

  if (kind === 'chai_glass') {
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#e2f1f8',
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.62,
    });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.088, 12), glassMat);
    const tea = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.022, 0.064, 12),
      new THREE.MeshStandardMaterial({ color: '#b8763c', roughness: 0.32 })
    );
    tea.position.y = -0.008;
    g.add(cup, tea);
    g.position.set(0.0, 0.03, 0.02);
    g.rotation.set(Math.PI * 0.48, 0, 0);
  } else if (kind === 'tea_kettle') {
    const alum = new THREE.MeshStandardMaterial({ color: '#c4ccd4', roughness: 0.28, metalness: 0.82 });
    const dark = new THREE.MeshStandardMaterial({ color: '#1c1d22', roughness: 0.65 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.125, 16), alum);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.064, 0.022, 16), alum);
    lid.position.y = 0.072;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), dark);
    knob.position.y = 0.092;
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.02, 0.11, 10), alum);
    spout.position.set(0.088, 0.02, 0);
    spout.rotation.z = -0.72;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.009, 8, 18, Math.PI), dark);
    handle.position.y = 0.075;
    g.add(body, lid, knob, spout, handle);
    g.position.set(0, -0.10, 0.03);
  } else if (kind === 'smartphone') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.074, 0.152, 0.009),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.25, metalness: 0.65 })
    );
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.066, 0.140),
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0c4a6e',
        emissiveIntensity: 0.75,
        roughness: 0.15,
      })
    );
    screen.position.z = 0.0052;
    g.add(body, screen);
    g.position.set(0, 0.045, 0.03);
    g.rotation.set(-0.2, 0, 0);
  } else if (kind === 'steering_wheel') {
    const rubber = new THREE.MeshStandardMaterial({ color: '#1f2126', roughness: 0.75 });
    const metal = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.35, metalness: 0.75 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 10, 28), rubber);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 16), rubber);
    hub.rotation.x = Math.PI / 2;
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.026, 0.018), metal);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.17, 0.018), metal);
    spoke2.position.y = -0.085;
    g.add(rim, hub, spoke1, spoke2);
    g.position.set(-0.14, 0.04, 0.08);
    g.rotation.set(0.55, 0, 0);
  } else if (kind === 'lantern') {
    const brass = new THREE.MeshStandardMaterial({ color: '#c9933b', roughness: 0.32, metalness: 0.78 });
    const glow = new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: '#f59e0b',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.045, 12), brass);
    base.position.y = -0.14;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.13, 12), glow);
    glass.position.y = -0.055;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.055, 12), brass);
    cap.position.y = 0.032;
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.006, 6, 16, Math.PI), brass);
    bail.position.y = 0.05;
    g.add(base, glass, cap, bail);
    g.position.set(0, -0.06, 0.02);
  } else if (kind === 'tool_sword') {
    const steel = new THREE.MeshStandardMaterial({ color: '#d4d8df', roughness: 0.22, metalness: 0.9 });
    const leather = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.78 });
    const brass = new THREE.MeshStandardMaterial({ color: '#d4a338', roughness: 0.3, metalness: 0.85 });
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.16, 10), leather);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.028), brass);
    guard.position.y = 0.085;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.62, 0.008), steel);
    blade.position.y = 0.40;
    g.add(grip, guard, blade);
    g.position.set(0, 0.02, 0.02);
    g.rotation.set(Math.PI * 0.48, 0, 0);
  }
  return g;
}

/** 1-Click Calisthenics Weight & Clipping Stress-Test Pose Cycle: Squat -> Arms Up -> Sit -> Run! */
function sampleCalisthenicsStressPose(tSec: number): Record<string, BonePose> {
  const cycle = 8.0;
  const u = (tSec % cycle) / cycle; // 0..1 across 4 phases of 2s each
  const smooth = (a: number, b: number, x: number) => {
    const k = Math.max(0, Math.min(1, (x - a) / Math.max(1e-4, b - a)));
    return k * k * (3 - 2 * k);
  };
  const pulse = (start: number, end: number) => {
    const mid = (start + end) * 0.5;
    const q = (end - start) * 0.22;
    return smooth(start, start + q, u) * (1 - smooth(end - q, end, u)) * (mid > 0 ? 1 : 1);
  };

  const wSquat = pulse(0.0, 0.25);
  const wArms = pulse(0.25, 0.5);
  const wSit = pulse(0.5, 0.75);
  const wRun = pulse(0.75, 1.0);
  const runPhase = Math.sin(tSec * 9.0);

  return {
    Hips: {
      rx: 12 * wSquat + 4 * wSit + 6 * wRun,
      ry: 10 * wRun * runPhase,
      rz: 0,
      tx: 0,
      ty: -0.34 * wSquat - 0.36 * wSit - 0.05 * Math.abs(runPhase) * wRun,
      tz: -0.05 * wSquat - 0.08 * wSit,
    },
    Spine: { rx: 14 * wSquat - 8 * wArms + 8 * wRun, ry: -8 * wRun * runPhase, rz: 0 },
    Chest: { rx: 10 * wSquat - 6 * wArms + 6 * wRun, ry: -8 * wRun * runPhase, rz: 0 },
    LeftUpperArm: {
      rx: -45 * wSquat - 10 * wSit + 42 * wRun * runPhase,
      ry: 0,
      rz: 12 * wSquat + 105 * wArms - 12 * wSit,
    },
    LeftLowerArm: {
      rx: -30 * wSquat - 45 * wSit - (45 + 25 * runPhase) * wRun,
      ry: 0,
      rz: 10 * wArms,
    },
    RightUpperArm: {
      rx: -45 * wSquat - 10 * wSit - 42 * wRun * runPhase,
      ry: 0,
      rz: -12 * wSquat - 105 * wArms + 12 * wSit,
    },
    RightLowerArm: {
      rx: -30 * wSquat - 45 * wSit - (45 - 25 * runPhase) * wRun,
      ry: 0,
      rz: -10 * wArms,
    },
    LeftUpperLeg: {
      rx: -82 * wSquat - 88 * wSit - 48 * wRun * runPhase,
      ry: 0,
      rz: 8 * wSquat + 5 * wSit,
    },
    LeftLowerLeg: {
      rx: 102 * wSquat + 92 * wSit + Math.max(8, 65 * (-runPhase + 0.3)) * wRun,
      ry: 0,
      rz: 0,
    },
    LeftFoot: { rx: -20 * wSquat + 6 * wSit, ry: 0, rz: 0 },
    RightUpperLeg: {
      rx: -82 * wSquat - 88 * wSit + 48 * wRun * runPhase,
      ry: 0,
      rz: -8 * wSquat - 5 * wSit,
    },
    RightLowerLeg: {
      rx: 102 * wSquat + 92 * wSit + Math.max(8, 65 * (runPhase + 0.3)) * wRun,
      ry: 0,
      rz: 0,
    },
    RightFoot: { rx: -20 * wSquat + 6 * wSit, ry: 0, rz: 0 },
  };
}

interface ModalTransformHudState {
  mode: 'grab' | 'rotate' | 'scale';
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
  onSelectClothPiece,
  clothGizmoMode = 'translate',
  onClothGizmoModeChange,
  pickBodyZone3D = false,
  onPickedBodyZone3D,
  onUpdateClothPiece3D,
  pinFeetRootIK = true,
  modalTriggerRef,
  modalActiveRef,
  hairLoomActive = false,
  hairLoomProject = null,
  hairBrushTool = 'orbit',
  hairBrushRadius = 0.42,
  hairBrushStrength = 0.65,
  hairPinStyle = 'ponytail',
  onUpdateHairLoomProject,
  hairBakeRef,
  hairGrowFromMaskRef,
  hairSimulateFallRef,
  onHairLoomStats,
  bodySculptActive = false,
  bodyParams,
  faceParams,
  onPatchBody,
  onPatchFace,
  decalPlaceMode = false,
  activeDecalId = null,
  onPlaceBodyDecalUV,
  blenderNavMode = true,
  orthoMode = false,
  onToggleOrtho,
  frameSelectedRef,
  hiddenParts,
  hipsSquatSolveRef,
  previewProp = 'none',
  previewPropSocket = 'Socket_Hand_R',
  customPropUrl = null,
  showCapsules = false,
  capsulesData,
  stressTestActive = false,
  capturePortraitRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const floorAxesRef = useRef<THREE.Object3D[]>([]);
  const axisGuideLineRef = useRef<THREE.Line | null>(null);
  const propHostRef = useRef<THREE.Group | null>(null);
  const capsulesGroupRef = useRef<THREE.Group | null>(null);
  const stressClockRef = useRef<number>(0);
  const transformCtrlRef = useRef<TransformControls | null>(null);
  const clothTransformCtrlRef = useRef<TransformControls | null>(null);
  const clothGizmoDummyRef = useRef<THREE.Object3D | null>(null);
  const isDraggingClothGizmoRef = useRef<boolean>(false);
  const clothGizmoDragStartRef = useRef<{
    pieceId: string;
    basePositions: Float32Array;
    centroid: THREE.Vector3;
    startPos: THREE.Vector3;
    startQuat: THREE.Quaternion;
    origQuat: THREE.Quaternion;
    origOffsetX: number;
    origOffsetY: number;
    origOffsetZ: number;
    origRotX: number;
    origRotY: number;
    origRotZ: number;
    origScale: number;
    pendingPatch: {
      offsetX?: number;
      offsetY?: number;
      offsetZ?: number;
      rotateX?: number;
      rotateY?: number;
      rotateZ?: number;
      scale?: number;
    } | null;
  } | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const liveBodySnapRef = useRef<LiveBodyDeformSnapshot | null>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);
  const rigOverlayGroupRef = useRef<THREE.Group | null>(null);
  const ikGizmoDummyRef = useRef<THREE.Object3D | null>(null);
  const fkMarkerMapRef = useRef<Record<string, THREE.Mesh>>({});
  const ikMarkerMapRef = useRef<Record<string, THREE.Mesh>>({});
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsRef = useRef<THREE.AnimationClip[]>([]);
  const bonesMapRef = useRef<Record<string, THREE.Object3D>>({});
  const restPosMapRef = useRef<Record<string, THREE.Vector3>>({});
  const strictTPoseCacheRef = useRef<Record<string, BonePose> | null>(null);
  const customClockRef = useRef<number>(0);
  const isDraggingGizmoRef = useRef<boolean>(false);
  const gizmoPinnedFeetRef = useRef<{ left: THREE.Vector3; right: THREE.Vector3 } | null>(null);
  // Shift+Left-Drag always-on orbit state (works cleanly even when any Hair Brush or Body Sculpt tool is active!)
  const shiftOrbitRef = useRef<{ active: boolean; lastX: number; lastY: number }>({ active: false, lastX: 0, lastY: 0 });
  // Sims 4-style direct 3D Body Sculpt drag state
  const bodySculptDragRef = useRef<{
    active: boolean;
    region: string;
    startX: number;
    startY: number;
    lastEmitMs: number;
    origBody: CharacterSpec['body'];
    origFace: CharacterSpec['face'];
  } | null>(null);
  const [bodySculptHud, setBodySculptHud] = useState<{ label: string; detail: string; dragging: boolean } | null>(null);
  // Hair Loom 3D Sculptor Refs
  const hairLoomGroupRef = useRef<THREE.Group | null>(null);
  const hairLoomHeadRestInvRef = useRef<THREE.Matrix4 | null>(null);
  const hairCursorRingRef = useRef<THREE.Mesh | null>(null);
  const hairStrokeLineRef = useRef<THREE.Line | null>(null);
  const headFrameRef = useRef<HeadFrame>(DEFAULT_HEAD_FRAME);
  const hairFallSimRef = useRef<HairFallSimulation | null>(null);
  const [hairSimProgress, setHairSimProgress] = useState<number | null>(null);
  const hairGroomStateRef = useRef<{
    active: boolean;
    tool: HairBrushTool;
    lastLocal: Vec3 | null;
    draftPoints: Vec3[];
    dragPlane: THREE.Plane;
  }>({
    active: false,
    tool: 'orbit',
    lastLocal: null,
    draftPoints: [],
    dragPlane: new THREE.Plane(),
  });
  // Zero-latency mutable drag buffer so React NEVER stalls 60 FPS gizmo dragging!
  const pendingDragPatchRef = useRef<Record<string, BonePose>>({});

  // Blender-style modal Grab (G) / Rotate (R) / Scale (S) + Axis Lock (X/Y/Z) live mouse transform state (Bones + 3D Cloth!)
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const modalOpRef = useRef<{
    kind: 'bone' | 'cloth';
    mode: 'grab' | 'rotate' | 'scale';
    axis: 'FREE' | 'X' | 'Y' | 'Z';
    startX: number | null;
    startY: number | null;
    targetBoneId: string;
    targetIKHandle: IKHandleId | null;
    origBonePoses: Record<string, BonePose>;
    origEuler: { rx: number; ry: number; rz: number };
    origWorldPos: THREE.Vector3;
    origHipsLocal: { tx: number; ty: number; tz: number };
    pinnedFeet: { left: THREE.Vector3; right: THREE.Vector3 } | null;
    lastPatch: Record<string, BonePose>;
    // Cloth 3D Blender modal snapshot
    clothPieceId?: string;
    clothPieceName?: string;
    clothBasePositions?: Float32Array;
    clothCentroid?: THREE.Vector3;
    clothScreenCenter?: { x: number; y: number };
    clothOrigQuat?: THREE.Quaternion;
    clothOrigOffset?: { x: number; y: number; z: number };
    clothOrigRot?: { x: number; y: number; z: number };
    clothOrigScale?: number;
    clothLastPatch?: {
      offsetX?: number;
      offsetY?: number;
      offsetZ?: number;
      rotateX?: number;
      rotateY?: number;
      rotateZ?: number;
      scale?: number;
    } | null;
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
    pinFeetRootIK,
    clothSimActive,
    clothSimRunning,
    clothShowThreads,
    clothPatternProject,
    selectedClothPieceId,
    onSelectClothPiece,
    clothGizmoMode,
    onClothGizmoModeChange,
    pickBodyZone3D,
    onPickedBodyZone3D,
    onUpdateClothPiece3D,
    hairLoomActive,
    hairLoomProject,
    hairBrushTool,
    hairBrushRadius,
    hairBrushStrength,
    hairPinStyle,
    onUpdateHairLoomProject,
    bodySculptActive,
    bodyParams,
    faceParams,
    onPatchBody,
    onPatchFace,
    decalPlaceMode,
    activeDecalId,
    onPlaceBodyDecalUV,
    onBatchBonePoseChange,
    onSelectBone,
    onSelectIKHandle,
    onPoseModeChange,
    onGizmoModeChange,
    onAxisLockChange,
    onPoseDragEnd,
    blenderNavMode,
    orthoMode,
    stressTestActive,
    hiddenParts,
    expressions,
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
    pinFeetRootIK,
    clothSimActive,
    clothSimRunning,
    clothShowThreads,
    clothPatternProject,
    selectedClothPieceId,
    onSelectClothPiece,
    clothGizmoMode,
    onClothGizmoModeChange,
    pickBodyZone3D,
    onPickedBodyZone3D,
    onUpdateClothPiece3D,
    hairLoomActive,
    hairLoomProject,
    hairBrushTool,
    hairBrushRadius,
    hairBrushStrength,
    hairPinStyle,
    onUpdateHairLoomProject,
    bodySculptActive,
    bodyParams,
    faceParams,
    onPatchBody,
    onPatchFace,
    decalPlaceMode,
    activeDecalId,
    onPlaceBodyDecalUV,
    onBatchBonePoseChange,
    onSelectBone,
    onSelectIKHandle,
    onPoseModeChange,
    onGizmoModeChange,
    onAxisLockChange,
    onPoseDragEnd,
    blenderNavMode,
    orthoMode,
    stressTestActive,
    hiddenParts,
    expressions,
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

  // Foot-Pinned Pelvis / Tail-Base Root IK: when lowering or shifting Hips/CTRL_COG, solve 2-bone IK on BOTH legs
  // so knees bend naturally into a squat/crouch while both feet remain planted firmly on the floor!
  const solveFootPinnedLegIK = (
    bmap: Record<string, THREE.Object3D>,
    pinnedFeet: { left: THREE.Vector3; right: THREE.Vector3 },
    outPatch: Record<string, BonePose>
  ) => {
    const hipsNode = bmap['Hips'];
    const hipsWorldQ = new THREE.Quaternion();
    if (hipsNode) hipsNode.getWorldQuaternion(hipsWorldQ);

    const legEntries: Array<{ chainId: 'IK_Foot_L' | 'IK_Foot_R'; targetW: THREE.Vector3 }> = [
      { chainId: 'IK_Foot_L', targetW: pinnedFeet.left },
      { chainId: 'IK_Foot_R', targetW: pinnedFeet.right },
    ];

    for (const entry of legEntries) {
      const chain = RIGIFY_IK_CHAINS.find((c) => c.id === entry.chainId);
      if (!chain) continue;
      const uNode = bmap[chain.upperBone];
      const lNode = bmap[chain.lowerBone];
      const tNode = bmap[chain.tipBone];
      if (!uNode || !lNode || !tNode) continue;

      uNode.updateMatrixWorld(true);
      const upperW = new THREE.Vector3();
      uNode.getWorldPosition(upperW);
      // Forward knee pole oriented with pelvis + natural outward athletic knee flare
      const poleDir = chain.poleHintDir.clone().applyQuaternion(hipsWorldQ).normalize();
      const poleW = upperW.clone().addScaledVector(poleDir, 0.65);

      const solved = solveTwoBoneIK(uNode, lNode, tNode, entry.targetW, poleW);
      uNode.rotation.set(solved.upperPose.rx * DEG2RAD, solved.upperPose.ry * DEG2RAD, solved.upperPose.rz * DEG2RAD, 'XYZ');
      lNode.rotation.set(solved.lowerPose.rx * DEG2RAD, solved.lowerPose.ry * DEG2RAD, solved.lowerPose.rz * DEG2RAD, 'XYZ');
      // Keep foot sole counter-pitched cleanly toward horizontal floor plane
      const footCounterRx = Math.round(Math.max(-55, Math.min(55, -(solved.upperPose.rx + solved.lowerPose.rx) * 0.85)) * 10) / 10;
      tNode.rotation.set(footCounterRx * DEG2RAD, 0, 0, 'XYZ');
      uNode.updateMatrixWorld(true);

      outPatch[chain.upperBone] = solved.upperPose;
      outPatch[chain.lowerBone] = solved.lowerPose;
      outPatch[chain.tipBone] = { rx: footCounterRx, ry: 0, rz: 0 };
    }
  };

  // Zero-latency 60 FPS live 3D vertex transform for a single Cloth Pattern Panel (used by Gizmo & Blender G/R/S!)
  const applyLiveClothPieceTransform = (
    pieceId: string,
    basePositions: Float32Array,
    centroid: THREE.Vector3,
    deltaPos: THREE.Vector3,
    deltaQuat: THREE.Quaternion,
    scaleFactor: number
  ) => {
    const sim = clothSimRef.current;
    if (!sim) return;
    const pos = sim.data.positions;
    const pids = sim.data.pieceIdsPerVert;
    const v = new THREE.Vector3();
    const cx = centroid.x, cy = centroid.y, cz = centroid.z;
    const tx = cx + deltaPos.x, ty = cy + deltaPos.y, tz = cz + deltaPos.z;

    for (let i = 0; i < pids.length; i++) {
      const i3 = i * 3;
      if (pids[i] !== pieceId) continue;
      v.set(
        (basePositions[i3] - cx) * scaleFactor,
        (basePositions[i3 + 1] - cy) * scaleFactor,
        (basePositions[i3 + 2] - cz) * scaleFactor
      );
      v.applyQuaternion(deltaQuat);
      pos[i3] = tx + v.x;
      pos[i3 + 1] = ty + v.y;
      pos[i3 + 2] = tz + v.z;
    }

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
      for (let i = 0; i < seams.length / 2; i++) {
        const ia = seams[i * 2] * 3;
        const ib = seams[i * 2 + 1] * 3;
        arr[i * 6] = pos[ia];
        arr[i * 6 + 1] = pos[ia + 1];
        arr[i * 6 + 2] = pos[ia + 2];
        arr[i * 6 + 3] = pos[ib];
        arr[i * 6 + 4] = pos[ib + 1];
        arr[i * 6 + 5] = pos[ib + 2];
      }
      tPos.needsUpdate = true;
    }
  };

  // Blender-style Modal Grab (G), Rotate (R) & Scale (S) + Axis Lock (X/Y/Z) via direct 60 FPS mouse movement!
  // Works seamlessly in BOTH Animation Studio (Bones / IK) AND Wardrobe Studio (3D Cloth Panels)!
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
      const cam = cameraRef.current;
      if (!op || !cam) return;

      if (op.startX === null || op.startY === null) {
        op.startX = clientX;
        op.startY = clientY;
      }
      const scaleSens = fine ? 0.22 : 1.0;
      const dx = (clientX - op.startX) * scaleSens;
      const dy = (clientY - op.startY) * scaleSens;

      // ---- WARDROBE 3D CLOTH BLENDER MODAL (G / R / S + X/Y/Z) ----
      if (op.kind === 'cloth') {
        const pieceId = op.clothPieceId;
        const basePos = op.clothBasePositions;
        const centroid = op.clothCentroid;
        const origQuat = op.clothOrigQuat;
        const origOff = op.clothOrigOffset;
        const origScale = op.clothOrigScale ?? 1.0;
        if (!pieceId || !basePos || !centroid || !origQuat || !origOff) return;

        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).normalize();
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).normalize();
        const viewFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();

        const deltaPos = new THREE.Vector3();
        const deltaQuat = new THREE.Quaternion();
        let scaleFactor = 1.0;
        let readout = '';

        if (op.mode === 'grab') {
          const mPerPx = 0.0026;
          if (op.axis === 'X') deltaPos.set(dx * mPerPx, 0, 0);
          else if (op.axis === 'Y') deltaPos.set(0, -dy * mPerPx, 0);
          else if (op.axis === 'Z') deltaPos.set(0, 0, (dx - dy * 0.5) * mPerPx);
          else {
            deltaPos.addScaledVector(right, dx * mPerPx);
            deltaPos.addScaledVector(up, -dy * mPerPx);
          }
          const dxCm = Math.round(deltaPos.x * 100 * 2) / 2;
          const dyCm = Math.round(deltaPos.y * 100 * 2) / 2;
          const dzCm = Math.round(deltaPos.z * 100 * 2) / 2;
          op.clothLastPatch = {
            offsetX: Math.max(-60, Math.min(60, origOff.x + dxCm)),
            offsetY: Math.max(-60, Math.min(60, origOff.y + dyCm)),
            offsetZ: Math.max(-25, Math.min(35, origOff.z + dzCm)),
          };
          readout =
            op.axis === 'X'
              ? `ΔX ${dxCm >= 0 ? '+' : ''}${dxCm.toFixed(1)}cm`
              : op.axis === 'Y'
                ? `ΔY ${dyCm >= 0 ? '+' : ''}${dyCm.toFixed(1)}cm`
                : op.axis === 'Z'
                  ? `ΔZ ${dzCm >= 0 ? '+' : ''}${dzCm.toFixed(1)}cm`
                  : `Δ(${dxCm.toFixed(1)}, ${dyCm.toFixed(1)}, ${dzCm.toFixed(1)})cm`;
        } else if (op.mode === 'rotate') {
          // Blender-authentic screen-space angle around projected piece center (FREE) or locked world X/Y/Z axis!
          let angleRad = 0;
          let rotAxis = viewFwd.clone();
          if (op.axis === 'X') {
            rotAxis.set(1, 0, 0);
            angleRad = (dx - dy * 0.5) * 0.011;
          } else if (op.axis === 'Y') {
            rotAxis.set(0, 1, 0);
            angleRad = dx * 0.011;
          } else if (op.axis === 'Z') {
            rotAxis.set(0, 0, 1);
            angleRad = (dx - dy * 0.4) * 0.011;
          } else {
            // Trackball-style angular sweep around the piece's projected 2D screen center (just like Blender R!)
            const sc = op.clothScreenCenter;
            if (sc) {
              const a0 = Math.atan2(op.startY - sc.y, op.startX - sc.x);
              const a1 = Math.atan2(clientY - sc.y, clientX - sc.x);
              let da = a1 - a0;
              while (da > Math.PI) da -= Math.PI * 2;
              while (da < -Math.PI) da += Math.PI * 2;
              angleRad = -da * scaleSens;
              rotAxis = viewFwd.clone();
            } else {
              rotAxis.set(0, 1, 0);
              angleRad = dx * 0.011;
            }
          }
          deltaQuat.setFromAxisAngle(rotAxis, angleRad);
          // Compose in exact patternMesher 'ZYX' Euler order so release commit has ZERO jump!
          const qFinal = deltaQuat.clone().multiply(origQuat);
          const eul = new THREE.Euler().setFromQuaternion(qFinal, 'ZYX');
          const clampDeg = (d: number) => Math.max(-180, Math.min(180, Math.round(d)));
          op.clothLastPatch = {
            rotateX: clampDeg(eul.x * RAD2DEG),
            rotateY: clampDeg(eul.y * RAD2DEG),
            rotateZ: clampDeg(eul.z * RAD2DEG),
          };
          const deg = Math.round(angleRad * RAD2DEG * 10) / 10;
          readout = `${deg >= 0 ? '+' : ''}${deg.toFixed(1)}°`;
        } else if (op.mode === 'scale') {
          const sc = op.clothScreenCenter;
          if (sc) {
            const d0 = Math.max(24, Math.hypot(op.startX - sc.x, op.startY - sc.y));
            const d1 = Math.max(8, Math.hypot(clientX - sc.x, clientY - sc.y));
            const ratio = 1 + ((d1 / d0) - 1) * scaleSens;
            scaleFactor = Math.max(0.28, Math.min(2.5, ratio));
          } else {
            scaleFactor = Math.max(0.28, Math.min(2.5, 1 + dx * 0.005));
          }
          const nextScale = Math.max(0.3, Math.min(2.4, Math.round(origScale * scaleFactor * 100) / 100));
          op.clothLastPatch = { scale: nextScale };
          readout = `${nextScale.toFixed(2)}x`;
        }

        applyLiveClothPieceTransform(pieceId, basePos, centroid, deltaPos, deltaQuat, scaleFactor);
        if (clothGizmoDummyRef.current) {
          clothGizmoDummyRef.current.position.copy(centroid).add(deltaPos);
          clothGizmoDummyRef.current.quaternion.copy(deltaQuat);
          clothGizmoDummyRef.current.scale.setScalar(scaleFactor);
          clothGizmoDummyRef.current.updateMatrixWorld(true);
        }
        setModalHud({
          mode: op.mode,
          targetLabel: op.clothPieceName || 'Cloth Panel',
          axis: op.axis,
          readout,
        });
        return;
      }

      // ---- ANIMATION STUDIO BONE / IK BLENDER MODAL (G / R + X/Y/Z) ----
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;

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
        const patch: Record<string, BonePose> = {
          Hips: {
            ...curOrig,
            tx: Math.round((localTarget.x - rp.x) * 1000) / 1000,
            ty: Math.round((localTarget.y - rp.y) * 1000) / 1000,
            tz: Math.round((localTarget.z - rp.z) * 1000) / 1000,
          },
        };
        // Foot-Pinned Squat IK: lowering or shifting Hips automatically bends both knees while feet stay planted!
        if (stateRef.current.pinFeetRootIK && op.pinnedFeet) {
          solveFootPinnedLegIK(bmap, op.pinnedFeet, patch);
        }
        op.lastPatch = patch;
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
        targetLabel: hid === 'CTRL_COG' && stateRef.current.pinFeetRootIK ? 'Hips (Squat IK)' : hid,
        axis: op.axis,
        readout,
      });
    };

    const endModalTransform = (confirm: boolean) => {
      const op = modalOpRef.current;
      if (!op) return;
      modalOpRef.current = null;
      if (modalActiveRef) modalActiveRef.current = false;
      if (axisGuideLineRef.current) axisGuideLineRef.current.visible = false;
      setModalHud(null);
      if (controlsRef.current) controlsRef.current.enabled = true;

      if (op.kind === 'cloth') {
        if (confirm && op.clothPieceId && op.clothLastPatch) {
          stateRef.current.onUpdateClothPiece3D?.(op.clothPieceId, op.clothLastPatch);
        } else if (!confirm && op.clothPieceId && op.clothBasePositions && op.clothCentroid) {
          // Restore exact pre-transform cloth vertices immediately!
          applyLiveClothPieceTransform(
            op.clothPieceId,
            op.clothBasePositions,
            op.clothCentroid,
            new THREE.Vector3(),
            new THREE.Quaternion(),
            1.0
          );
          if (clothGizmoDummyRef.current) {
            clothGizmoDummyRef.current.position.copy(op.clothCentroid);
            clothGizmoDummyRef.current.quaternion.identity();
            clothGizmoDummyRef.current.scale.set(1, 1, 1);
            clothGizmoDummyRef.current.updateMatrixWorld(true);
          }
        }
        return;
      }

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

    const startModalTransform = (mode: 'grab' | 'rotate' | 'scale') => {
      const st = stateRef.current;
      // If already in a modal transform, cancel previous cleanly before starting the new one
      if (modalOpRef.current) endModalTransform(false);

      // ---- WARDROBE STUDIO: Blender G / R / S for 3D Cloth Panel ----
      if (st.workspaceMode === 'wardrobe' && st.clothSimActive && !st.clothSimRunning && st.clothPatternProject && clothSimRef.current) {
        const piece =
          st.clothPatternProject.pieces.find((p) => p.id === st.selectedClothPieceId) ||
          st.clothPatternProject.pieces[0];
        if (!piece) return;
        if (piece.id !== st.selectedClothPieceId) st.onSelectClothPiece?.(piece.id);

        // Sync 3D Gizmo mode to match Blender key (G=translate, R=rotate, S=scale)
        st.onClothGizmoModeChange?.(mode === 'grab' ? 'translate' : mode === 'rotate' ? 'rotate' : 'scale');

        const sim = clothSimRef.current;
        const pos = sim.data.positions;
        const pids = sim.data.pieceIdsPerVert;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let i = 0; i < pids.length; i++) {
          if (pids[i] === piece.id) {
            sx += pos[i * 3];
            sy += pos[i * 3 + 1];
            sz += pos[i * 3 + 2];
            cnt++;
          }
        }
        if (cnt === 0) return;

        const centroid = new THREE.Vector3(sx / cnt, sy / cnt, sz / cnt);
        let clothScreenCenter: { x: number; y: number } | undefined;
        if (cameraRef.current && rendererRef.current) {
          const rect = rendererRef.current.domElement.getBoundingClientRect();
          const ndc = centroid.clone().project(cameraRef.current);
          clothScreenCenter = {
            x: rect.left + ((ndc.x + 1) * 0.5) * rect.width,
            y: rect.top + ((1 - ndc.y) * 0.5) * rect.height,
          };
        }
        const origQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            (piece.rotateX ?? 0) * DEG2RAD,
            (piece.rotateY ?? 0) * DEG2RAD,
            (piece.rotateZ ?? 0) * DEG2RAD,
            'ZYX'
          )
        );
        const startPt = lastPointerPosRef.current;

        modalOpRef.current = {
          kind: 'cloth',
          mode,
          axis: 'FREE',
          startX: startPt ? startPt.x : null,
          startY: startPt ? startPt.y : null,
          targetBoneId: 'Hips',
          targetIKHandle: null,
          origBonePoses: {},
          origEuler: { rx: 0, ry: 0, rz: 0 },
          origWorldPos: centroid.clone(),
          origHipsLocal: { tx: 0, ty: 0, tz: 0 },
          pinnedFeet: null,
          lastPatch: {},
          clothPieceId: piece.id,
          clothPieceName: piece.name,
          clothBasePositions: new Float32Array(pos),
          clothCentroid: centroid,
          clothScreenCenter,
          clothOrigQuat: origQuat,
          clothOrigOffset: { x: piece.offsetX, y: piece.offsetY, z: piece.offsetZ },
          clothOrigRot: { x: piece.rotateX ?? 0, y: piece.rotateY ?? 0, z: piece.rotateZ ?? 0 },
          clothOrigScale: piece.scale ?? 1.0,
          clothLastPatch: null,
        };
        if (modalActiveRef) modalActiveRef.current = true;
        if (controlsRef.current) controlsRef.current.enabled = false;
        setModalHud({
          mode,
          targetLabel: piece.name,
          axis: 'FREE',
          readout: mode === 'scale' ? `${(piece.scale ?? 1).toFixed(2)}x` : mode === 'rotate' ? '0.0°' : 'Move mouse…',
        });
        return;
      }

      // ---- ANIMATION STUDIO: Blender G / R for Bones & IK ----
      if (st.workspaceMode !== 'animation' || mode === 'scale') return;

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

      // Snapshot current foot world positions for Foot-Pinned Hips/Root Squat IK!
      let pinnedFeet: { left: THREE.Vector3; right: THREE.Vector3 } | null = null;
      if (bmap['LeftFoot'] && bmap['RightFoot']) {
        const lf = new THREE.Vector3();
        const rf = new THREE.Vector3();
        bmap['LeftFoot'].getWorldPosition(lf);
        bmap['RightFoot'].getWorldPosition(rf);
        pinnedFeet = { left: lf, right: rf };
      }

      const hipsOrig = origBonePoses['Hips'] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };
      const startPt = lastPointerPosRef.current;

      modalOpRef.current = {
        kind: 'bone',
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
        pinnedFeet,
        lastPatch: {},
      };
      if (modalActiveRef) modalActiveRef.current = true;
      if (controlsRef.current) controlsRef.current.enabled = false;

      setModalHud({
        mode,
        targetLabel:
          mode === 'grab'
            ? targetIKHandle === 'CTRL_COG' && st.pinFeetRootIK
              ? 'Hips (Squat IK)'
              : targetIKHandle || 'CTRL_COG'
            : targetBoneId,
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
        // Show crisp Blender-style Red (X), Green (Y), Blue (Z) infinite 3D Axis Guide Line!
        if (axisGuideLineRef.current) {
          const ln = axisGuideLineRef.current;
          if (nextAx === 'FREE') {
            ln.visible = false;
          } else {
            const origin =
              modalOpRef.current.kind === 'cloth' && modalOpRef.current.clothCentroid
                ? modalOpRef.current.clothCentroid
                : modalOpRef.current.origWorldPos;
            const dir =
              nextAx === 'X'
                ? new THREE.Vector3(1, 0, 0)
                : nextAx === 'Y'
                  ? new THREE.Vector3(0, 1, 0)
                  : new THREE.Vector3(0, 0, 1);
            const posAttr = ln.geometry.getAttribute('position') as THREE.BufferAttribute;
            posAttr.setXYZ(0, origin.x - dir.x * 6, origin.y - dir.y * 6, origin.z - dir.z * 6);
            posAttr.setXYZ(1, origin.x + dir.x * 6, origin.y + dir.y * 6, origin.z + dir.z * 6);
            posAttr.needsUpdate = true;
            const mat = ln.material as THREE.LineBasicMaterial;
            mat.color.set(nextAx === 'X' ? '#f43f5e' : nextAx === 'Y' ? '#22c55e' : '#38bdf8');
            ln.visible = true;
          }
        }
        if (modalOpRef.current.kind === 'bone') {
          stateRef.current.onAxisLockChange?.(nextAx === 'FREE' ? 'XYZ' : nextAx);
          applyPoseToBones(modalOpRef.current.origBonePoses);
          modelGroupRef.current?.updateMatrixWorld(true);
        }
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
      if (isSel && ikGizmoDummyRef.current && !isDraggingGizmoRef.current && !modalOpRef.current) {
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
      setCameraPreset([wp.x, wp.y + 0.04, wp.z + 0.44], [wp.x, wp.y - 0.03, wp.z + 0.02]);
    } else {
      setCameraPreset([0, 0.96, 0.88], [0, 0.92, 0.18]);
    }
  };

  useEffect(() => {
    if (!cameraPresetRef) return;
    cameraPresetRef.current = (preset) => {
      if (preset === 'face') {
        const f = headFrameRef.current;
        setCameraPreset(
          [0, f.skullCenter[1] - 0.01, f.skullCenter[2] + 0.68],
          [0, f.skullCenter[1] - 0.03, f.skullCenter[2]]
        );
      } else if (preset === 'hands') focusHandsCamera();
      else if (preset === 'shoes') setCameraPreset([0, 0.22, 0.98], [0, 0.14, 0.04]);
      else if (preset === 'side') setCameraPreset([2.6, 0.96, 0], [0, 0.9, 0]);
      else if (preset === 'back') setCameraPreset([0, 1.0, -3.35], [0, 0.9, 0]);
      else if (preset === 'top') setCameraPreset([0, 3.6, 0.15], [0, 0.9, 0]);
      else if (preset === 'wireframe') setWireframe((w) => !w);
      else setCameraPreset([0, 0.96, 3.45], [0, 0.9, 0]);
    };
  }, [cameraPresetRef]);

  useEffect(() => {
    if (!captureSnapshotRef) return;
    captureSnapshotRef.current = () => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = stateRef.current.orthoMode && orthoCameraRef.current ? orthoCameraRef.current : cameraRef.current;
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

  // Expose Foot-Pinned Squat IK solver for Animation Studio Hips X/Y/Z Sliders!
  useEffect(() => {
    if (!hipsSquatSolveRef) return;
    hipsSquatSolveRef.current = (hipsPatch) => {
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;
      const hips = bmap['Hips'];
      const rp = rpos['Hips'];
      const curHips = stateRef.current.bonePoses?.['Hips'] || { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 };
      const mergedHips: BonePose = { ...curHips, ...hipsPatch };
      const outPatch: Record<string, BonePose> = { Hips: mergedHips };

      if (!stateRef.current.pinFeetRootIK || !hips || !rp) {
        return outPatch;
      }

      // Compute neutral ground foot targets in rest pose, then apply new Hips offset and solve 2-bone leg IK!
      applyPoseToBones({});
      modelGroupRef.current?.updateMatrixWorld(true);
      const lFootW = new THREE.Vector3();
      const rFootW = new THREE.Vector3();
      bmap['LeftFoot']?.getWorldPosition(lFootW);
      bmap['RightFoot']?.getWorldPosition(rFootW);

      const nextAll = { ...stateRef.current.bonePoses, Hips: mergedHips };
      applyPoseToBones(nextAll);
      modelGroupRef.current?.updateMatrixWorld(true);

      solveFootPinnedLegIK(bmap, { left: lFootW, right: rFootW }, outPatch);
      return outPatch;
    };
  }, [hipsSquatSolveRef]);

  // Blender Numpad . / Home — Frame Selected Bone / Cloth Piece or Full Character
  useEffect(() => {
    if (!frameSelectedRef) return;
    frameSelectedRef.current = () => {
      const st = stateRef.current;
      const bmap = bonesMapRef.current;
      if (st.workspaceMode === 'animation' && st.poseMode) {
        const boneName = st.selectedIKHandle
          ? ({
              IK_Hand_L: 'LeftHand',
              IK_Hand_R: 'RightHand',
              IK_Foot_L: 'LeftFoot',
              IK_Foot_R: 'RightFoot',
              CTRL_COG: 'Hips',
            } as Record<IKHandleId, string>)[st.selectedIKHandle]
          : st.selectedBone;
        const node = bmap[boneName];
        if (node) {
          const wp = new THREE.Vector3();
          node.getWorldPosition(wp);
          setCameraPreset([wp.x, wp.y + 0.08, wp.z + 1.15], [wp.x, wp.y, wp.z]);
          return;
        }
      }
      if (st.workspaceMode === 'hair') {
        const f = headFrameRef.current;
        setCameraPreset(
          [0, f.skullCenter[1] - 0.01, f.skullCenter[2] + 0.68],
          [0, f.skullCenter[1] - 0.03, f.skullCenter[2]]
        );
        return;
      }
      setCameraPreset([0, 0.96, 3.45], [0, 0.9, 0]);
    };
  }, [frameSelectedRef]);

  // 1-Click Transparent PNG Portrait / Dialogue Avatar Renderer (Neutral / Happy / Angry / Surprised)!
  useEffect(() => {
    if (!capturePortraitRef) return;
    capturePortraitRef.current = (expression = 'neutral') => {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const root = modelGroupRef.current;
      if (!renderer || !scene || !camera || !controls || !root) return null;

      // Save current scene & camera state
      const prevBg = scene.background;
      const prevFog = scene.fog;
      const prevCamPos = camera.position.clone();
      const prevTarget = controls.target.clone();
      const prevGridVis = gridRef.current?.visible ?? true;
      const prevRigVis = rigOverlayGroupRef.current?.visible ?? false;
      const prevSkelVis = skeletonHelperRef.current?.visible ?? false;
      const prevCapVis = capsulesGroupRef.current?.visible ?? false;
      const prevAxesVis = floorAxesRef.current.map((a) => a.visible);
      const savedMorphs: { mesh: any; values: number[] }[] = [];

      try {
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        if (gridRef.current) gridRef.current.visible = false;
        if (rigOverlayGroupRef.current) rigOverlayGroupRef.current.visible = false;
        if (skeletonHelperRef.current) skeletonHelperRef.current.visible = false;
        if (capsulesGroupRef.current) capsulesGroupRef.current.visible = false;
        floorAxesRef.current.forEach((a) => (a.visible = false));

        // Apply optional portrait expression morphs cleanly
        const exprMap: Record<string, Record<string, number>> = {
          neutral: { Smile: 0.08, Frown: 0, Angry_Brows: 0, Surprised: 0, Mouth_Open: 0 },
          happy: { Smile: 0.85, Brows_Up: 0.2, Mouth_Open: 0.15, Frown: 0, Angry_Brows: 0 },
          angry: { Angry_Brows: 0.9, Frown: 0.65, Squint: 0.35, Smile: 0 },
          surprised: { Surprised: 0.85, Brows_Up: 0.8, Mouth_Oh: 0.65, Smile: 0 },
        };
        const targetExpr = exprMap[expression] || exprMap.neutral;
        root.traverse((obj: any) => {
          if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
            savedMorphs.push({ mesh: obj, values: [...obj.morphTargetInfluences] });
            for (const [k, v] of Object.entries(targetExpr)) {
              const idx = obj.morphTargetDictionary[k];
              if (idx !== undefined) obj.morphTargetInfluences[idx] = v;
            }
          }
        });
        syncLiveHairLoomExpressions(targetExpr);

        const f = headFrameRef.current;
        camera.position.set(0.06, f.skullCenter[1] - 0.02, f.skullCenter[2] + 0.72);
        controls.target.set(0, f.skullCenter[1] - 0.04, f.skullCenter[2]);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld(true);

        renderer.clear();
        renderer.render(scene, camera);

        const src = renderer.domElement;
        const size = 512;
        const out = document.createElement('canvas');
        out.width = size;
        out.height = size;
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        const side = Math.min(src.width, src.height);
        const sx = Math.max(0, (src.width - side) * 0.5);
        const sy = Math.max(0, (src.height - side) * 0.38);
        ctx.drawImage(src, sx, sy, side, side, 0, 0, size, size);
        return out.toDataURL('image/png');
      } catch {
        return null;
      } finally {
        scene.background = prevBg;
        scene.fog = prevFog;
        renderer.setClearColor(0x121215, 1);
        camera.position.copy(prevCamPos);
        controls.target.copy(prevTarget);
        controls.update();
        if (gridRef.current) gridRef.current.visible = prevGridVis;
        if (rigOverlayGroupRef.current) rigOverlayGroupRef.current.visible = prevRigVis;
        if (skeletonHelperRef.current) skeletonHelperRef.current.visible = prevSkelVis;
        if (capsulesGroupRef.current) capsulesGroupRef.current.visible = prevCapVis;
        floorAxesRef.current.forEach((a, i) => (a.visible = prevAxesVis[i] ?? true));
        for (const sm of savedMorphs) {
          for (let i = 0; i < sm.values.length; i++) sm.mesh.morphTargetInfluences[i] = sm.values[i];
        }
        syncLiveHairLoomExpressions(stateRef.current.expressions);
      }
    };
  }, [capturePortraitRef]);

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

    const aspect = Math.max(0.1, el.clientWidth / Math.max(1, el.clientHeight));
    const camera = new THREE.PerspectiveCamera(36, aspect, 0.05, 60);
    camera.position.set(0, 0.96, 3.45);
    cameraRef.current = camera;

    const orthoCam = new THREE.OrthographicCamera(-1.2 * aspect, 1.2 * aspect, 1.2, -1.2, 0.05, 60);
    orthoCam.position.copy(camera.position);
    orthoCameraRef.current = orthoCam;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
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
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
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
    gridRef.current = grid;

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
    floorAxesRef.current = [xAxis, zAxis, shadowPlane];

    // Blender-style infinite X/Y/Z Axis Guide Line during G / R / S axis lock
    const guideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-5, 0, 0),
      new THREE.Vector3(5, 0, 0),
    ]);
    const guideLine = new THREE.Line(
      guideGeo,
      new THREE.LineBasicMaterial({ color: '#f43f5e', depthTest: false, transparent: true, opacity: 0.92 })
    );
    guideLine.renderOrder = 995;
    guideLine.visible = false;
    scene.add(guideLine);
    axisGuideLineRef.current = guideLine;

    // Ragdoll / Collision Capsules Overlay Group
    const capGroup = new THREE.Group();
    capGroup.name = 'ManasCollisionCapsules';
    capGroup.visible = false;
    scene.add(capGroup);
    capsulesGroupRef.current = capGroup;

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
        // Snapshot both foot world positions for Foot-Pinned Hips/Root Squat IK!
        const bmap = bonesMapRef.current;
        if (bmap['LeftFoot'] && bmap['RightFoot']) {
          const lf = new THREE.Vector3();
          const rf = new THREE.Vector3();
          bmap['LeftFoot'].getWorldPosition(lf);
          bmap['RightFoot'].getWorldPosition(rf);
          gizmoPinnedFeetRef.current = { left: lf, right: rf };
        } else {
          gizmoPinnedFeetRef.current = null;
        }
      } else {
        gizmoPinnedFeetRef.current = null;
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
          // Foot-Pinned Squat IK: lowering or rotating Hips/Root automatically bends both knees!
          if (st.pinFeetRootIK && gizmoPinnedFeetRef.current) {
            solveFootPinnedLegIK(bmap, gizmoPinnedFeetRef.current, pendingDragPatchRef.current);
          }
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
      if (boneId === 'Hips' && st.pinFeetRootIK && gizmoPinnedFeetRef.current) {
        bNode.updateMatrixWorld(true);
        solveFootPinnedLegIK(bmap, gizmoPinnedFeetRef.current, pendingDragPatchRef.current);
      }
    });

    const clothGroup = new THREE.Group();
    scene.add(clothGroup);
    clothGroupRef.current = clothGroup;

    // Dedicated 3D TransformControls Gizmo for Moving, Rotating & Scaling Cloth Pattern Panels at 60 FPS!
    const clothDummy = new THREE.Object3D();
    scene.add(clothDummy);
    clothGizmoDummyRef.current = clothDummy;
    const clothCtrl = new TransformControls(camera, renderer.domElement);
    clothCtrl.setSize(0.76);
    clothCtrl.setSpace('world');
    const clothHelper = typeof (clothCtrl as any).getHelper === 'function' ? (clothCtrl as any).getHelper() : clothCtrl;
    clothHelper.visible = false;
    scene.add(clothHelper);
    clothTransformCtrlRef.current = clothCtrl;

    clothCtrl.addEventListener('dragging-changed', (ev: any) => {
      const dragging = Boolean(ev.value);
      isDraggingClothGizmoRef.current = dragging;
      controls.enabled = !dragging;
      const st = stateRef.current;
      if (dragging && st.clothPatternProject && st.selectedClothPieceId && clothSimRef.current) {
        const pc = st.clothPatternProject.pieces.find((p) => p.id === st.selectedClothPieceId);
        if (pc) {
          const origQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              (pc.rotateX ?? 0) * DEG2RAD,
              (pc.rotateY ?? 0) * DEG2RAD,
              (pc.rotateZ ?? 0) * DEG2RAD,
              'ZYX'
            )
          );
          clothGizmoDragStartRef.current = {
            pieceId: pc.id,
            basePositions: new Float32Array(clothSimRef.current.data.positions),
            centroid: clothDummy.position.clone(),
            startPos: clothDummy.position.clone(),
            startQuat: clothDummy.quaternion.clone(),
            origQuat,
            origOffsetX: pc.offsetX,
            origOffsetY: pc.offsetY,
            origOffsetZ: pc.offsetZ,
            origRotX: pc.rotateX ?? 0,
            origRotY: pc.rotateY ?? 0,
            origRotZ: pc.rotateZ ?? 0,
            origScale: pc.scale ?? 1.0,
            pendingPatch: null,
          };
        }
      } else {
        const ds = clothGizmoDragStartRef.current;
        clothGizmoDragStartRef.current = null;
        if (ds?.pendingPatch && st.onUpdateClothPiece3D) {
          st.onUpdateClothPiece3D(ds.pieceId, ds.pendingPatch);
        }
      }
    });

    clothCtrl.addEventListener('objectChange', () => {
      const ds = clothGizmoDragStartRef.current;
      if (!isDraggingClothGizmoRef.current || !ds) return;
      const mode = clothCtrl.getMode();
      const deltaPos = new THREE.Vector3();
      const deltaQuat = new THREE.Quaternion();
      let scaleFactor = 1.0;

      if (mode === 'translate') {
        deltaPos.copy(clothDummy.position).sub(ds.startPos);
        const dxCm = Math.round(deltaPos.x * 100 * 2) / 2;
        const dyCm = Math.round(deltaPos.y * 100 * 2) / 2;
        const dzCm = Math.round(deltaPos.z * 100 * 2) / 2;
        ds.pendingPatch = {
          offsetX: Math.max(-60, Math.min(60, ds.origOffsetX + dxCm)),
          offsetY: Math.max(-60, Math.min(60, ds.origOffsetY + dyCm)),
          offsetZ: Math.max(-25, Math.min(35, ds.origOffsetZ + dzCm)),
        };
      } else if (mode === 'rotate') {
        deltaQuat.copy(clothDummy.quaternion).multiply(ds.startQuat.clone().invert());
        const qFinal = deltaQuat.clone().multiply(ds.origQuat);
        const eul = new THREE.Euler().setFromQuaternion(qFinal, 'ZYX');
        const wrapDeg = (d: number) => Math.max(-180, Math.min(180, Math.round(d)));
        ds.pendingPatch = {
          rotateX: wrapDeg(eul.x * RAD2DEG),
          rotateY: wrapDeg(eul.y * RAD2DEG),
          rotateZ: wrapDeg(eul.z * RAD2DEG),
        };
      } else if (mode === 'scale') {
        scaleFactor = Math.max(0.28, Math.min(2.5, (clothDummy.scale.x + clothDummy.scale.y + clothDummy.scale.z) / 3));
        const nextScale = Math.max(0.3, Math.min(2.4, Math.round(ds.origScale * scaleFactor * 100) / 100));
        ds.pendingPatch = { scale: nextScale };
      }

      // Direct 60 FPS GPU vertex update — zero React re-mesh stall during drag!
      applyLiveClothPieceTransform(ds.pieceId, ds.basePositions, ds.centroid, deltaPos, deltaQuat, scaleFactor);
    });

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

    const findBodyRayHit = (
      e: PointerEvent
    ): { point: THREE.Vector3; normal: THREE.Vector3; uv: THREE.Vector2 | null } | null => {
      raycaster.setFromCamera(getNdc(e), camera);
      const bodyTargets: THREE.Object3D[] = [];
      if (modelGroupRef.current) {
        modelGroupRef.current.traverse((obj: any) => {
          if (obj.isMesh && obj.visible && (obj.name === 'Body' || obj.name.includes('Body') || obj.material?.name === 'Skin')) {
            bodyTargets.push(obj);
          }
        });
      }
      if (bodyTargets.length === 0) return null;
      const hits = raycaster.intersectObjects(bodyTargets, false);
      if (hits.length === 0) return null;
      const h = hits[0];
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
      return { point: h.point.clone(), normal: n, uv: h.uv ? h.uv.clone() : null };
    };

    const findHeadRayHit = (e: PointerEvent): { point: THREE.Vector3; normal: THREE.Vector3; onBody: boolean } | null => {
      const bHit = findBodyRayHit(e);
      if (bHit) return { point: bHit.point, normal: bHit.normal, onBody: true };
      if (hairLoomGroupRef.current) {
        raycaster.setFromCamera(getNdc(e), camera);
        const hHits = raycaster.intersectObjects(hairLoomGroupRef.current.children, true);
        if (hHits.length > 0) {
          return { point: hHits[0].point.clone(), normal: new THREE.Vector3(0, 0, 1), onBody: false };
        }
      }
      return null;
    };

    // Map any 3D click on the character body to an exact Wardrobe ArrangementZone!
    const classifyBodyZone3D = (pt: THREE.Vector3, normal: THREE.Vector3): ArrangementZone => {
      const frame = headFrameRef.current;
      const headFloorY = frame.neckY + 0.02;
      const isBack = normal.z < -0.25 || pt.z < -0.04;
      const h = Math.max(1.3, frame.skullCenter[1] + frame.ry);
      const yNorm = pt.y / h;
      if (pt.y >= headFloorY) {
        return pt.y > frame.eyeY + 0.03 ? 'head_crown' : 'head_band';
      }
      if (yNorm < 0.09) {
        return pt.x >= 0 ? 'left_foot' : 'right_foot';
      }
      if (Math.abs(pt.x) > 0.21 && yNorm > 0.42 && yNorm < 0.86) {
        if (Math.abs(pt.x) > 0.46 || yNorm < 0.56) {
          return pt.x >= 0 ? 'left_wrist' : 'right_wrist';
        }
        return pt.x >= 0
          ? isBack ? 'left_sleeve_back' : 'left_sleeve_front'
          : isBack ? 'right_sleeve_back' : 'right_sleeve_front';
      }
      if (yNorm >= 0.57) {
        return isBack ? 'back_torso' : 'front_torso';
      }
      if (yNorm >= 0.44) {
        return isBack ? 'back_skirt' : 'front_skirt';
      }
      return pt.x >= 0
        ? isBack ? 'left_leg_back' : 'left_leg_front'
        : isBack ? 'right_leg_back' : 'right_leg_front';
    };

    // Map any 3D hover/drag on the Body mesh into Sims 4-style direct sculpting region!
    const classifySimsRegion = (pt: THREE.Vector3): { id: string; label: string; hint: string } => {
      const frame = headFrameRef.current;
      const h = Math.max(1.3, frame.skullCenter[1] + frame.ry);
      const yNorm = pt.y / h;
      if (pt.y > frame.chinY) return { id: 'head', label: 'Head & Jaw', hint: 'Drag ↔ Width · ↕ Face Length' };
      if (pt.y > frame.neckY - 0.02) return { id: 'neck', label: 'Neck', hint: 'Drag ↔ Thickness · ↕ Length' };
      if (Math.abs(pt.x) > 0.22 && yNorm > 0.45 && yNorm < 0.84) {
        return { id: 'arms', label: 'Arms', hint: 'Drag ↔ Arm Thickness · ↕ Arm Length' };
      }
      if (yNorm > 0.78) return { id: 'shoulders', label: 'Shoulders', hint: 'Drag ↔ Shoulder Width · ↕ Muscle' };
      if (yNorm > 0.67) return { id: 'chest', label: 'Chest / Bust', hint: 'Drag ↔ Chest Size · ↕ Muscle' };
      if (yNorm > 0.55) return { id: 'waist', label: 'Waist & Belly', hint: 'Drag ↔ Waist · ↕ Belly / Weight' };
      if (yNorm > 0.43) return { id: 'hips', label: 'Hips & Glutes', hint: 'Drag ↔ Hip Width · ↕ Glute Fullness' };
      if (yNorm > 0.24) return { id: 'thighs', label: 'Thighs', hint: 'Drag ↔ Thigh Size · ↕ Leg Length' };
      return { id: 'calves', label: 'Calves & Height', hint: 'Drag ↔ Calf Size · ↕ Height' };
    };

    const applySimsSculptDrag = (
      region: string,
      dxPx: number,
      dyPx: number,
      origBody: CharacterSpec['body'],
      origFace: CharacterSpec['face'],
      st: typeof stateRef.current
    ): string => {
      const clamp01 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
      const clampSigned = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100;
      const sx = dxPx / 120;
      const sy = -dyPx / 120; // Drag up = positive!
      if (region === 'head') {
        const jw = clampSigned((origFace.jaw_width ?? 0) + sx);
        const fw = clampSigned((origFace.face_width ?? 0) + sx * 0.85);
        const fh = clampSigned((origFace.face_height ?? 0) + sy);
        st.onPatchFace?.({ jaw_width: jw, face_width: fw, face_height: fh });
        return `Width ${Math.round(fw * 100)}% · Height ${Math.round(fh * 100)}%`;
      }
      if (region === 'neck') {
        const nt = clampSigned((origBody.neck_thickness ?? 0) + sx);
        const nl = clampSigned((origBody.neck_length ?? 0) + sy);
        st.onPatchBody?.({ neck_thickness: nt, neck_length: nl });
        return `Thickness ${Math.round(nt * 100)}% · Length ${Math.round(nl * 100)}%`;
      }
      if (region === 'shoulders') {
        const sw = clampSigned((origBody.shoulders ?? 0) + sx);
        const mu = clamp01((origBody.muscle ?? 0.5) + sy * 0.45);
        st.onPatchBody?.({ shoulders: sw, muscle: mu });
        return `Shoulders ${Math.round(sw * 100)}% · Muscle ${Math.round(mu * 100)}%`;
      }
      if (region === 'chest') {
        const cs = clampSigned((origBody.chest_bust ?? 0) + sx);
        const mu = clamp01((origBody.muscle ?? 0.5) + sy * 0.45);
        st.onPatchBody?.({ chest_bust: cs, muscle: mu });
        return `Chest ${Math.round(cs * 100)}% · Muscle ${Math.round(mu * 100)}%`;
      }
      if (region === 'arms') {
        const at = clampSigned((origBody.arm_thickness ?? 0) + sx);
        const al = clampSigned((origBody.arm_length ?? 0) + sy);
        st.onPatchBody?.({ arm_thickness: at, arm_length: al });
        return `Arm Size ${Math.round(at * 100)}% · Length ${Math.round(al * 100)}%`;
      }
      if (region === 'waist') {
        const ws = clampSigned((origBody.waist ?? 0) + sx);
        const bl = clampSigned((origBody.belly ?? 0) + sy);
        const wt = clamp01((origBody.weight ?? 0.48) + (sx + sy) * 0.2);
        st.onPatchBody?.({ waist: ws, belly: bl, weight: wt });
        return `Waist ${Math.round(ws * 100)}% · Belly ${Math.round(bl * 100)}%`;
      }
      if (region === 'hips') {
        const hw = clampSigned((origBody.hips ?? 0) + sx);
        const gl = clampSigned((origBody.glutes ?? 0) + sy);
        st.onPatchBody?.({ hips: hw, glutes: gl });
        return `Hips ${Math.round(hw * 100)}% · Glutes ${Math.round(gl * 100)}%`;
      }
      if (region === 'thighs') {
        const tt = clampSigned((origBody.thigh_thickness ?? 0) + sx);
        const ll = clampSigned((origBody.leg_length ?? 0) + sy);
        st.onPatchBody?.({ thigh_thickness: tt, leg_length: ll });
        return `Thighs ${Math.round(tt * 100)}% · Legs ${Math.round(ll * 100)}%`;
      }
      const ct = clampSigned((origBody.calf_thickness ?? 0) + sx);
      const ht = clamp01((origBody.height ?? 0.56) + sy * 0.35);
      st.onPatchBody?.({ calf_thickness: ct, height: ht });
      return `Calves ${Math.round(ct * 100)}% · Height ${Math.round(ht * 100)}%`;
    };

    // Helper: Paint or erase Hair Loom Root Mask points with mirrorX symmetry
    const paintHairMaskAt = (loc: Vec3, erase: boolean, st: typeof stateRef.current, pushHistory: boolean) => {
      const proj = st.hairLoomProject;
      if (!proj) return;
      const layer = proj.activeLayer;
      const prevMask = proj.maskPoints || [];
      if (erase) {
        const r2 = Math.pow(st.hairBrushRadius * 0.72, 2);
        const nextMask = prevMask.filter((mp) => {
          if (mp.layer !== layer) return true;
          const d2 = (mp.pos[0] - loc[0]) ** 2 + (mp.pos[1] - loc[1]) ** 2 + (mp.pos[2] - loc[2]) ** 2;
          const d2m = proj.mirrorX
            ? (mp.pos[0] + loc[0]) ** 2 + (mp.pos[1] - loc[1]) ** 2 + (mp.pos[2] - loc[2]) ** 2
            : Infinity;
          return d2 > r2 && d2m > r2;
        });
        if (nextMask.length !== prevMask.length) {
          st.onUpdateHairLoomProject?.({ ...proj, maskPoints: nextMask }, pushHistory);
        }
        return;
      }
      const minSpacing2 = 0.085 * 0.085;
      const toAdd: HairMaskPoint[] = [];
      const addOne = (pos: Vec3) => {
        const clamped = enforceHeadCollisionLocal(pos, headFrameRef.current, layer, layer === 'eyebrows' ? 0.014 : 0.02);
        const dup = prevMask.some(
          (mp) =>
            mp.layer === layer &&
            (mp.pos[0] - clamped[0]) ** 2 + (mp.pos[1] - clamped[1]) ** 2 + (mp.pos[2] - clamped[2]) ** 2 < minSpacing2
        );
        if (!dup) {
          const nLen = Math.hypot(clamped[0], clamped[1], clamped[2]) || 1;
          toAdd.push({
            id: `mp_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
            layer,
            pos: clamped,
            normal: [clamped[0] / nLen, clamped[1] / nLen, clamped[2] / nLen],
            radius: Math.max(0.2, Math.min(1.0, st.hairBrushRadius)),
          });
        }
      };
      addOne(loc);
      if (proj.mirrorX && Math.abs(loc[0]) > 0.07) {
        addOne([-loc[0], loc[1], loc[2]]);
      }
      if (toAdd.length > 0) {
        st.onUpdateHairLoomProject?.({ ...proj, maskPoints: [...prevMask, ...toAdd] }, pushHistory);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos.x = e.clientX;
      pointerDownPos.y = e.clientY;
      const st = stateRef.current;

      // Always-On Orbit via Shift+Left-Drag (works even when any Hair Brush, Mask, or Body Sculpt tool is selected!)
      if (e.shiftKey && e.button === 0 && !isDraggingGizmoRef.current && !isDraggingClothGizmoRef.current) {
        shiftOrbitRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        controls.enabled = false;
        return;
      }

      // Middle-Mouse / Right-Mouse / Alt+Drag ALWAYS pass cleanly to OrbitControls!
      if (e.button !== 0 || e.altKey || isDraggingGizmoRef.current || isDraggingClothGizmoRef.current) {
        return;
      }

      // 1. Wardrobe 3D Body-Zone Picker: click anywhere on 3D avatar to auto-target that body region!
      if (st.clothSimActive && st.pickBodyZone3D) {
        const hit = findBodyRayHit(e);
        if (hit) {
          const zone = classifyBodyZone3D(hit.point, hit.normal);
          st.onPickedBodyZone3D?.(zone);
          return;
        }
      }

      // 2. Character Studio: 3D Body Decal Click-to-Place (exact raycast UV!)
      if (st.workspaceMode === 'design' && st.decalPlaceMode && st.activeDecalId) {
        const hit = findBodyRayHit(e);
        if (hit && hit.uv) {
          st.onPlaceBodyDecalUV?.(
            st.activeDecalId,
            Math.max(0.01, Math.min(0.99, hit.uv.x)),
            Math.max(0.01, Math.min(0.99, hit.uv.y))
          );
          return;
        }
      }

      // 3. Character Studio: Sims 4-Style Direct 3D Click-and-Drag Body Sculpting!
      if (
        st.workspaceMode === 'design' &&
        st.bodySculptActive &&
        !st.decalPlaceMode &&
        st.bodyParams &&
        st.faceParams
      ) {
        const hit = findBodyRayHit(e);
        if (hit) {
          const reg = classifySimsRegion(hit.point);
          bodySculptDragRef.current = {
            active: true,
            region: reg.id,
            startX: e.clientX,
            startY: e.clientY,
            lastEmitMs: 0,
            origBody: { ...st.bodyParams },
            origFace: { ...st.faceParams },
          };
          setBodySculptHud({ label: reg.label, detail: reg.hint, dragging: true });
          controls.enabled = false;
          return;
        }
      }

      // 4. Manas Hair Loom 3D Grooming, Root Masking & Drawing (Clicking empty space orbits naturally!)
      if (
        st.workspaceMode === 'hair' &&
        st.hairLoomActive &&
        st.hairLoomProject &&
        st.hairBrushTool !== 'orbit'
      ) {
        const frame = headFrameRef.current;
        const hit = findHeadRayHit(e);
        // If user clicked empty background away from head, let OrbitControls rotate smoothly!
        if (!hit && (st.hairBrushTool === 'mask' || st.hairBrushTool === 'mask_erase' || st.hairBrushTool === 'tie_pin')) {
          return;
        }
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        const anchorPt = hit
          ? hit.point
          : new THREE.Vector3(frame.skullCenter[0], frame.skullCenter[1], frame.skullCenter[2]);

        hairGroomStateRef.current.dragPlane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), anchorPt);

        let startPt = hit ? hit.point : null;
        if (!startPt) {
          const planeHit = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(hairGroomStateRef.current.dragPlane, planeHit)) {
            // Only engage brush if click is reasonably near the head; otherwise let OrbitControls orbit!
            const distToHead = planeHit.distanceTo(
              new THREE.Vector3(frame.skullCenter[0], frame.skullCenter[1], frame.skullCenter[2])
            );
            if (distToHead > frame.rx * 3.2) return;
            startPt = planeHit;
          }
        }
        if (startPt) {
          const loc = worldToHeadLocal([startPt.x, startPt.y, startPt.z], frame);

          if (st.hairBrushTool === 'mask' || st.hairBrushTool === 'mask_erase') {
            hairGroomStateRef.current.active = true;
            hairGroomStateRef.current.tool = st.hairBrushTool;
            hairGroomStateRef.current.lastLocal = loc;
            controls.enabled = false;
            paintHairMaskAt(loc, st.hairBrushTool === 'mask_erase', st, false);
            return;
          }

          if (st.hairBrushTool === 'tie_pin') {
            const clamped = enforceHeadCollisionLocal(loc, frame, 'hair', 0.14);
            const nextPin = {
              id: `pin_${Date.now()}`,
              style: st.hairPinStyle,
              position: clamped,
              radius: 2.2,
              length: st.hairPinStyle === 'braid' ? 3.5 : st.hairPinStyle === 'bun' ? 1.5 : 2.7,
              volume: 1.05,
              twist: 1.25,
            };
            st.onUpdateHairLoomProject?.({ ...st.hairLoomProject, pins: [nextPin] }, true);
            return;
          }

          hairGroomStateRef.current.active = true;
          hairGroomStateRef.current.tool = st.hairBrushTool;
          hairGroomStateRef.current.lastLocal = loc;
          hairGroomStateRef.current.draftPoints = st.hairBrushTool === 'add' ? [loc] : [];
          controls.enabled = false;

          if (st.hairBrushTool === 'cut' || st.hairBrushTool === 'puff' || st.hairBrushTool === 'pinch') {
            const updated = applyGroomBrush(
              st.hairLoomProject.strands,
              st.hairLoomProject.activeLayer,
              st.hairBrushTool,
              loc,
              [0, 0, 0],
              st.hairBrushRadius,
              st.hairBrushStrength,
              frame,
              st.hairLoomProject.mirrorX
            );
            st.onUpdateHairLoomProject?.({ ...st.hairLoomProject, strands: updated }, true);
          }
          return;
        }
      }

      // 5. Marvelous Designer-style live 3D Cloth Grab & Tug while simulating!
      if (st.clothSimActive && st.clothSimRunning && clothMeshRef.current && clothSimRef.current) {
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
      const st = stateRef.current;

      // Always-On Shift+Left-Drag smooth spherical orbit!
      if (shiftOrbitRef.current.active) {
        const dx = e.clientX - shiftOrbitRef.current.lastX;
        const dy = e.clientY - shiftOrbitRef.current.lastY;
        shiftOrbitRef.current.lastX = e.clientX;
        shiftOrbitRef.current.lastY = e.clientY;
        const offset = camera.position.clone().sub(controls.target);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx * 0.0075;
        sph.phi = Math.max(0.12, Math.min(Math.PI * 0.52, sph.phi - dy * 0.0075));
        offset.setFromSpherical(sph);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
        return;
      }

      // Active Sims 4-Style Direct 3D Body Sculpt Drag — PURE 60 FPS LIVE GPU DEFORMATION!
      if (bodySculptDragRef.current?.active) {
        const sd = bodySculptDragRef.current;
        const dx = e.clientX - sd.startX;
        const dy = e.clientY - sd.startY;
        const now = performance.now();
        // Apply React state patch at ~25Hz while deforming the live 3D mesh on EVERY mouse pixel (60 FPS!)
        if (now - sd.lastEmitMs >= 36) {
          sd.lastEmitMs = now;
          const readout = applySimsSculptDrag(sd.region, dx, dy, sd.origBody, sd.origFace, st);
          setBodySculptHud((prev) => (prev ? { ...prev, detail: readout, dragging: true } : null));
        }
        return;
      }

      // Hover preview badge for Sims 4 Body Sculpting in Character Studio
      if (
        st.workspaceMode === 'design' &&
        st.bodySculptActive &&
        !st.decalPlaceMode &&
        !isDraggingGizmoRef.current
      ) {
        const hit = findBodyRayHit(e);
        if (hit) {
          const reg = classifySimsRegion(hit.point);
          setBodySculptHud((prev) =>
            prev && prev.label === reg.label && !prev.dragging ? prev : { label: reg.label, detail: reg.hint, dragging: false }
          );
        } else {
          setBodySculptHud((prev) => (prev ? null : prev));
        }
      } else {
        setBodySculptHud((prev) => (prev ? null : prev));
      }

      // Update floating 3D Hair Loom Brush Cursor Ring on hover
      if (st.workspaceMode === 'hair' && st.hairLoomActive && st.hairBrushTool !== 'orbit' && hairCursorRingRef.current) {
        const hoverHit = findHeadRayHit(e);
        if (hoverHit) {
          hairCursorRingRef.current.visible = true;
          hairCursorRingRef.current.position.copy(hoverHit.point).addScaledVector(hoverHit.normal, 0.004);
          hairCursorRingRef.current.lookAt(hoverHit.point.clone().add(hoverHit.normal));
          const rMeters = st.hairBrushRadius * headFrameRef.current.rx * 0.55;
          hairCursorRingRef.current.scale.set(rMeters, rMeters, rMeters);
          const mat = hairCursorRingRef.current.material as THREE.MeshBasicMaterial;
          mat.color.set(
            st.hairBrushTool === 'cut' || st.hairBrushTool === 'mask_erase'
              ? '#f87171'
              : st.hairBrushTool === 'mask'
                ? '#38bdf8'
                : st.hairBrushTool === 'add'
                  ? '#ffffff'
                  : '#d4d4d8'
          );
        } else {
          hairCursorRingRef.current.visible = false;
        }
      } else if (hairCursorRingRef.current) {
        hairCursorRingRef.current.visible = false;
      }

      // Active Hair Loom Grooming / Masking / Drawing Stroke
      if (hairGroomStateRef.current.active && st.hairLoomActive && st.hairLoomProject) {
        const frame = headFrameRef.current;
        const hit = findHeadRayHit(e);
        let curPt = hit ? hit.point : null;
        if (!curPt && hairGroomStateRef.current.tool !== 'mask' && hairGroomStateRef.current.tool !== 'mask_erase') {
          raycaster.setFromCamera(getNdc(e), camera);
          const planeHit = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(hairGroomStateRef.current.dragPlane, planeHit)) {
            curPt = planeHit;
          }
        }
        if (!curPt) return;

        const locRaw = worldToHeadLocal([curPt.x, curPt.y, curPt.z], frame);
        if (hairGroomStateRef.current.tool === 'mask' || hairGroomStateRef.current.tool === 'mask_erase') {
          paintHairMaskAt(locRaw, hairGroomStateRef.current.tool === 'mask_erase', st, false);
          return;
        }

        const layer = st.hairLoomProject.activeLayer;
        const loc = enforceHeadCollisionLocal(
          locRaw,
          frame,
          layer,
          layer === 'eyebrows' ? 0.015 : layer === 'beard' ? 0.025 : 0.032
        );
        const prevLoc = hairGroomStateRef.current.lastLocal || loc;
        const delta: Vec3 = [loc[0] - prevLoc[0], loc[1] - prevLoc[1], loc[2] - prevLoc[2]];
        const stepDist = Math.hypot(delta[0], delta[1], delta[2]);
        if (stepDist < 0.022) return;
        hairGroomStateRef.current.lastLocal = loc;

        if (hairGroomStateRef.current.tool === 'add') {
          hairGroomStateRef.current.draftPoints.push(loc);
          if (hairStrokeLineRef.current && hairGroomStateRef.current.draftPoints.length >= 2) {
            const worldPts = hairGroomStateRef.current.draftPoints.map((pt) => {
              const w = headLocalToWorld(pt, frame);
              return new THREE.Vector3(w[0], w[1], w[2]);
            });
            hairStrokeLineRef.current.geometry.setFromPoints(worldPts);
            hairStrokeLineRef.current.visible = true;
          }
        } else {
          const updated = applyGroomBrush(
            st.hairLoomProject.strands,
            layer,
            hairGroomStateRef.current.tool,
            loc,
            delta,
            st.hairBrushRadius,
            st.hairBrushStrength,
            frame,
            st.hairLoomProject.mirrorX
          );
          st.onUpdateHairLoomProject?.({ ...st.hairLoomProject, strands: updated }, false);
        }
        return;
      }

      if (!isGrabbingClothRef.current || !clothSimRef.current) return;
      raycaster.setFromCamera(getNdc(e), camera);
      if (raycaster.ray.intersectPlane(clothGrabPlaneRef.current, grabHitVec)) {
        clothSimRef.current.grabTarget.copy(grabHitVec);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (shiftOrbitRef.current.active) {
        shiftOrbitRef.current.active = false;
        controls.enabled = true;
        return;
      }

      if (bodySculptDragRef.current?.active) {
        const sd = bodySculptDragRef.current;
        bodySculptDragRef.current = null;
        controls.enabled = true;
        const dx = e.clientX - sd.startX;
        const dy = e.clientY - sd.startY;
        if (Math.hypot(dx, dy) > 2) {
          applySimsSculptDrag(sd.region, dx, dy, sd.origBody, sd.origFace, stateRef.current);
        }
        setBodySculptHud(null);
        return;
      }

      if (hairGroomStateRef.current.active) {
        const gs = hairGroomStateRef.current;
        gs.active = false;
        controls.enabled = true;
        if (hairStrokeLineRef.current) hairStrokeLineRef.current.visible = false;

        const st = stateRef.current;
        if (gs.tool === 'add' && st.hairLoomProject && gs.draftPoints.length >= 2) {
          const frame = headFrameRef.current;
          const layer = st.hairLoomProject.activeLayer;
          const resampled = resamplePolyline(gs.draftPoints, layer === 'eyebrows' ? 5 : 7).map((pt) =>
            enforceHeadCollisionLocal(pt, frame, layer, layer === 'eyebrows' ? 0.014 : layer === 'beard' ? 0.025 : 0.032)
          );
          const id = `strand_${Date.now()}_${Math.floor(Math.random() * 999)}`;
          const newStrand: HairGuideStrand = {
            id,
            layer,
            points: resampled,
            width: layer === 'eyebrows' ? 0.72 : layer === 'beard' ? 0.85 : 1.08,
            thickness: layer === 'eyebrows' ? 0.55 : layer === 'beard' ? 0.72 : 0.95,
            taper: 0.8,
            lane: st.hairLoomProject.strands.length % 4,
            seed: Math.floor(Math.random() * 90000),
          };
          const added: HairGuideStrand[] = [newStrand];
          if (st.hairLoomProject.mirrorX && Math.abs(resampled[0][0]) > 0.06) {
            added.push(mirrorStrandX(newStrand, `${id}_m`));
          }
          st.onUpdateHairLoomProject?.(
            { ...st.hairLoomProject, strands: [...st.hairLoomProject.strands, ...added] },
            true
          );
        } else if (gs.tool !== 'add' && st.hairLoomProject) {
          // Commit undo snapshot at end of mask/comb/puff/pinch/smooth drag
          st.onUpdateHairLoomProject?.({ ...st.hairLoomProject }, true);
        }
        gs.draftPoints = [];
        gs.lastLocal = null;
        return;
      }

      if (isGrabbingClothRef.current) {
        isGrabbingClothRef.current = false;
        if (clothSimRef.current) clothSimRef.current.grabVertIdx = -1;
        controls.enabled = true;
        return;
      }
      if (isDraggingGizmoRef.current || isDraggingClothGizmoRef.current) return;
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) return;

      const st = stateRef.current;

      // Click any cloth piece in 3D viewport (when paused) to select it & attach 3D Move/Rotate/Scale Gizmo!
      if (st.clothSimActive && !st.clothSimRunning && !st.pickBodyZone3D && clothMeshRef.current && clothSimRef.current) {
        raycaster.setFromCamera(getNdc(e), camera);
        const cHits = raycaster.intersectObject(clothMeshRef.current, false);
        if (cHits.length > 0 && cHits[0].face) {
          const pieceId = clothSimRef.current.data.pieceIdsPerVert[cHits[0].face.a];
          if (pieceId) {
            st.onSelectClothPiece?.(pieceId);
            return;
          }
        }
      }

      if (st.workspaceMode !== 'animation' || !st.showRigWidgets) return;

      raycaster.setFromCamera(getNdc(e), camera);
      const targets = [
        ...Object.values(ikMarkerMapRef.current),
        ...Object.values(fkMarkerMapRef.current),
      ];
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        st.onPoseModeChange(true);
        if (ud.kind === 'ik') {
          st.onSelectIKHandle(ud.handleId as IKHandleId);
          st.onGizmoModeChange('translate');
        } else if (ud.kind === 'fk') {
          st.onSelectIKHandle(null);
          st.onSelectBone(ud.boneId as string);
          st.onGizmoModeChange('rotate');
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
        // Hold avatar strictly & rock-steady in dead-level horizontal T-Pose during 2D->3D Cloth Sewing & Draping!
        if (!strictTPoseCacheRef.current && Object.keys(bonesMapRef.current).length > 0) {
          strictTPoseCacheRef.current = computeStrictTPoseBonePoses(bonesMapRef.current);
        }
        if (strictTPoseCacheRef.current) {
          applyPoseToBones(strictTPoseCacheRef.current);
        }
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
      } else if (st.stressTestActive) {
        // 1-Click Calisthenics Weight & Clipping Stress-Test: Squat -> Arms Up -> Sit -> Run!
        stressClockRef.current += dt * Math.max(0.25, st.animSpeed || 1);
        applyPoseToBones(sampleCalisthenicsStressPose(stressClockRef.current));
      } else if (st.poseMode) {
        if (!isDraggingGizmoRef.current && !modalOpRef.current) {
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

      if (st.autoRotate && modelGroupRef.current && !isDraggingGizmoRef.current && !st.clothSimActive) {
        modelGroupRef.current.rotation.y += dt * 0.45;
      }

      if (modelGroupRef.current) {
        modelGroupRef.current.updateMatrixWorld(true);
      }
      syncRigMarkers();

      // Smooth 60 FPS Real-Time Animated XPBD Hair Physics Drop!
      const hSim = hairFallSimRef.current;
      if (hSim && !hSim.done && st.hairLoomProject) {
        const nextStrands = stepHairFallSimulation(hSim, 4);
        const targetMeshName =
          hSim.layer === 'hair' ? 'HairLoom_Hair' : hSim.layer === 'beard' ? 'HairLoom_Beard' : 'HairLoom_Eyebrows';
        const hGrpLive = hairLoomGroupRef.current;
        if (hGrpLive) {
          const targetMesh = hGrpLive.getObjectByName(targetMeshName) as THREE.Mesh | undefined;
          if (targetMesh) {
            const built = buildHairLoomMesh({ ...st.hairLoomProject, strands: nextStrands }, hSim.frame, hSim.layer);
            if (built.triangleCount > 0) {
              const newGeo = new THREE.BufferGeometry();
              newGeo.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
              newGeo.setAttribute('normal', new THREE.BufferAttribute(built.normals, 3));
              newGeo.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
              newGeo.setIndex(new THREE.BufferAttribute(built.indices, 1));
              targetMesh.geometry.dispose();
              targetMesh.geometry = newGeo;
            }
          }
        }
        if (hSim.done) {
          hairFallSimRef.current = null;
          setHairSimProgress(null);
          st.onUpdateHairLoomProject?.({ ...st.hairLoomProject, strands: nextStrands }, true);
        } else if (hSim.frameIndex % 3 === 0) {
          setHairSimProgress(Math.min(99, Math.round((hSim.frameIndex / Math.max(1, hSim.totalFrames)) * 100)));
        }
      }

      // Lock live Hair Loom group (hair + beard + eyebrows) to the live animated/posed Head bone + 60 FPS live height offset!
      const hGrp = hairLoomGroupRef.current;
      const headBone = bonesMapRef.current['Head'];
      if (hGrp && headBone && hairLoomHeadRestInvRef.current) {
        hGrp.matrixAutoUpdate = false;
        hGrp.matrix.multiplyMatrices(headBone.matrixWorld, hairLoomHeadRestInvRef.current);
        const liveDy = (hGrp.userData.liveHeightDeltaY as number | undefined) || 0;
        if (Math.abs(liveDy) > 1e-5) {
          hGrp.matrix.elements[13] += liveDy;
        }
        hGrp.matrixWorldNeedsUpdate = true;
      }

      controls.update();

      // Seamless Blender Numpad 5 Perspective <-> Orthographic Rendering!
      let activeCam: THREE.Camera = camera;
      if (st.orthoMode && orthoCameraRef.current) {
        const oCam = orthoCameraRef.current;
        const dist = Math.max(0.3, camera.position.distanceTo(controls.target));
        const halfH = Math.tan((camera.fov * Math.PI) / 360) * dist;
        const asp = Math.max(0.1, el.clientWidth / Math.max(1, el.clientHeight));
        oCam.left = -halfH * asp;
        oCam.right = halfH * asp;
        oCam.top = halfH;
        oCam.bottom = -halfH;
        oCam.position.copy(camera.position);
        oCam.quaternion.copy(camera.quaternion);
        oCam.updateProjectionMatrix();
        activeCam = oCam;
      }
      renderer.render(scene, activeCam);
    };
    animate();

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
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
      if (modelGroupRef.current) {
        scene.remove(modelGroupRef.current);
        disposeObject3DDeep(modelGroupRef.current);
        modelGroupRef.current = null;
      }
      if (propHostRef.current) {
        disposeObject3DDeep(propHostRef.current);
        propHostRef.current = null;
      }
      if (capsulesGroupRef.current) {
        disposeObject3DDeep(capsulesGroupRef.current);
        capsulesGroupRef.current = null;
      }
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

  // Helper: deform live unbaked Hair Loom Eyebrows & Beard meshes in 100% lockstep with Body facial morph targets!
  const syncLiveHairLoomExpressions = (exprMap: Record<string, number> | undefined) => {
    const grp = hairLoomGroupRef.current;
    if (!grp || !exprMap) return;
    grp.traverse((child: any) => {
      if (!child.isMesh || !child.userData?.restPositions || !child.userData?.faceBindVertIdx || !child.userData?.faceBindMesh) {
        return;
      }
      const restPos: Float32Array = child.userData.restPositions;
      const bindIdx: Int32Array = child.userData.faceBindVertIdx;
      const bodyMesh: THREE.Mesh = child.userData.faceBindMesh;
      const dict = bodyMesh.morphTargetDictionary;
      const morphPositions = bodyMesh.geometry?.morphAttributes?.position as THREE.BufferAttribute[] | undefined;
      if (!dict || !morphPositions) return;

      const posAttr = child.geometry.attributes.position as THREE.BufferAttribute;
      const dst = posAttr.array as Float32Array;
      dst.set(restPos);

      for (const [k, rawVal] of Object.entries(exprMap)) {
        const w = Number(rawVal) || 0;
        if (Math.abs(w) < 1e-4) continue;
        const mIdx = dict[k];
        if (mIdx === undefined) continue;
        const mAttr = morphPositions[mIdx];
        if (!mAttr) continue;
        const mArr = mAttr.array as Float32Array;
        const nVerts = bindIdx.length;
        for (let i = 0; i < nVerts; i++) {
          const bvi = bindIdx[i];
          if (bvi < 0) continue;
          const b3 = bvi * 3;
          const d3 = i * 3;
          dst[d3] += mArr[b3] * w;
          dst[d3 + 1] += mArr[b3 + 1] * w;
          dst[d3 + 2] += mArr[b3 + 2] * w;
        }
      }
      posAttr.needsUpdate = true;
      child.geometry.computeVertexNormals();
    });
  };

  // Live 60 FPS Facial BlendShape Expressions (all 18 emotions & visemes across Body, Eyes, Baked + Live Eyebrows & Beard!)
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
    syncLiveHairLoomExpressions(expressions);
  }, [expressions, glbBuffer, avatarMeshVersion]);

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
        // Auto-cancel any active Hair Physics Drop when character GLB changes
        if (hairFallSimRef.current) {
          hairFallSimRef.current = null;
          setHairSimProgress(null);
        }
        if (modelGroupRef.current) {
          scene.remove(modelGroupRef.current);
          disposeObject3DDeep(modelGroupRef.current);
          modelGroupRef.current = null;
        }
        if (skeletonHelperRef.current) {
          scene.remove(skeletonHelperRef.current);
          disposeObject3DDeep(skeletonHelperRef.current);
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

        // Extract exact morphed body surface + landmarks in bind A-pose (or Strict T-Pose if in Cloth Studio)
        applyPoseToBones({});
        root.updateMatrixWorld(true);
        strictTPoseCacheRef.current = computeStrictTPoseBonePoses(bmap);
        hairLoomHeadRestInvRef.current = bmap['Head'] ? bmap['Head'].matrixWorld.clone().invert() : null;
        if (hairLoomGroupRef.current) {
          hairLoomGroupRef.current.userData.liveHeightDeltaY = 0;
        }
        if (stateRef.current.bodyParams && stateRef.current.faceParams) {
          liveBodySnapRef.current = captureLiveBodySnapshot(
            root,
            stateRef.current.bodyParams,
            stateRef.current.faceParams
          );
        } else {
          liveBodySnapRef.current = null;
        }
        if (stateRef.current.clothSimActive) {
          applyPoseToBones(computeStrictTPoseBonePoses(bmap));
          root.updateMatrixWorld(true);
          avatarColRef.current = buildAvatarCollisionFromThreeGroup(
            root,
            stateRef.current.clothPatternProject?.slot ?? 'top',
            true
          );
        } else {
          avatarColRef.current = buildAvatarCollisionFromThreeGroup(
            root,
            stateRef.current.clothPatternProject?.slot ?? 'top',
            false
          );
        }
        setAvatarMeshVersion((v) => v + 1);

        const skelHelper = new THREE.SkeletonHelper(root);
        skelHelper.visible = showSkeleton && !stateRef.current.hiddenParts?.Armature;
        skeletonHelperRef.current = skelHelper;
        scene.add(skelHelper);

        const mixer = new THREE.AnimationMixer(root);
        mixerRef.current = mixer;
        clipsRef.current = gltf.animations || [];

        const names = clipsRef.current.map((c) => c.name);
        onBuiltInClipsLoaded(names);

        if (stateRef.current.clothSimActive) {
          applyPoseToBones(computeStrictTPoseBonePoses(bmap));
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

  // Real-Time 60 FPS GPU/Client-Side Body & Face Proportion Deformation!
  // Updates vertex buffers in <1.5ms on every slider tick & direct 3D sculpt pixel while debouncing full GLB rebuilds!
  useEffect(() => {
    const snap = liveBodySnapRef.current;
    if (!snap || !bodyParams || !faceParams) return;
    applyLiveBodyDeformation(snap, bodyParams, faceParams);
    // Keep live unbaked Hair Loom synchronized with head height during 60 FPS Height / Neck Length drags!
    if (hairLoomGroupRef.current) {
      const baseH = snap.baseBody.height ?? 0.5;
      const baseNeck = snap.baseBody.neck_length ?? 0.5;
      const dHeight = (bodyParams.height ?? 0.5) - baseH;
      const dNeck = (bodyParams.neck_length ?? 0.5) - baseNeck;
      const headScaleY = (1 + dHeight * 0.20) - 1;
      const headY = headFrameRef.current.skullCenter[1] || 1.62;
      hairLoomGroupRef.current.userData.liveHeightDeltaY = headY * headScaleY + dNeck * 0.048;
    }
  }, [bodyParams, faceParams, avatarMeshVersion]);

  // Auto-cancel active Hair Physics Drop when leaving Hair workspace
  useEffect(() => {
    if (!hairLoomActive && hairFallSimRef.current) {
      hairFallSimRef.current = null;
      setHairSimProgress(null);
    }
  }, [hairLoomActive]);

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
          sc: p.scale ?? 1,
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
        sf: clothPatternProject.seamFinish ?? 'inside',
        ss: clothPatternProject.seamStrength ?? 0.30,
        tex: clothPatternProject.customTextureB64 ? clothPatternProject.customTextureB64.slice(0, 64) + ':' + clothPatternProject.customTextureB64.length : '',
        ts: clothPatternProject.textureScale ?? 1,
        trot: clothPatternProject.textureRotation ?? 0,
        tox: clothPatternProject.textureOffsetX ?? 0,
        toy: clothPatternProject.textureOffsetY ?? 0,
        top: clothPatternProject.textureOpacity ?? 0.95,
        tp: clothPatternProject.textilePattern ?? 'none',
        ta: clothPatternProject.textileAccentColor ?? '#f2c94c',
        v: clothTexVersion,
        stamps: (clothPatternProject.stamps || []).map((s) => ({
          id: s.id,
          k: s.kind,
          x: s.x,
          y: s.y,
          sz: s.sizeCm,
          r: s.rotationDeg,
          c: s.color,
          t: s.text,
          f: s.fontStyle,
          m: s.motifId,
          o: s.opacity,
          img: s.imageB64 ? s.imageB64.slice(0, 48) + ':' + s.imageB64.length : '',
        })),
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

    if (!clothSimActive || !clothPatternProject || !root) {
      // Restore Bind A-Pose when leaving Cloth Studio
      if (root && !clothSimActive) {
        applyPoseToBones(stateRef.current.poseMode ? stateRef.current.bonePoses : {});
        root.updateMatrixWorld(true);
      }
      return;
    }

    // Lock avatar strictly in horizontal T-Pose (using cached Bind->T-Pose angles!) & rebuild skinned layer-aware collision!
    if (mixerRef.current) mixerRef.current.stopAllAction();
    if (!strictTPoseCacheRef.current) {
      strictTPoseCacheRef.current = computeStrictTPoseBonePoses(bonesMapRef.current);
    }
    applyPoseToBones(strictTPoseCacheRef.current);
    root.updateMatrixWorld(true);
    avatarColRef.current = buildAvatarCollisionFromThreeGroup(root, clothPatternProject.slot, true);

    // Hide existing avatar mesh for the slot currently being drafted
    {
      const targetMat =
        clothPatternProject.slot === 'bottom'
          ? 'bottom'
          : clothPatternProject.slot === 'drape'
            ? 'drape'
            : clothPatternProject.slot === 'footwear'
              ? 'footwear'
              : clothPatternProject.slot === 'headgear'
                ? 'headwear'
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

  // Attach/Detach 3D Move/Rotate/Scale Gizmo on the selected cloth piece when paused in Wardrobe Pattern Studio!
  useEffect(() => {
    const cCtrl = clothTransformCtrlRef.current;
    const cDummy = clothGizmoDummyRef.current;
    const sim = clothSimRef.current;
    if (!cCtrl || !cDummy) return;
    const cHelper = typeof (cCtrl as any).getHelper === 'function' ? (cCtrl as any).getHelper() : cCtrl;

    if (
      !clothSimActive ||
      clothSimRunning ||
      pickBodyZone3D ||
      clothGizmoMode === 'off' ||
      !selectedClothPieceId ||
      !sim
    ) {
      cCtrl.detach();
      cHelper.visible = false;
      return;
    }

    // Compute 3D centroid of the selected cloth piece
    const pos = sim.data.positions;
    const pids = sim.data.pieceIdsPerVert;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let i = 0; i < pids.length; i++) {
      if (pids[i] === selectedClothPieceId) {
        sx += pos[i * 3];
        sy += pos[i * 3 + 1];
        sz += pos[i * 3 + 2];
        cnt++;
      }
    }
    if (cnt === 0) {
      cCtrl.detach();
      cHelper.visible = false;
      return;
    }
    if (!isDraggingClothGizmoRef.current) {
      cDummy.position.set(sx / cnt, sy / cnt, sz / cnt);
      cDummy.quaternion.identity();
      cDummy.scale.set(1, 1, 1);
      cDummy.updateMatrixWorld(true);
    }
    cCtrl.setMode(clothGizmoMode);
    cCtrl.attach(cDummy);
    cHelper.visible = true;
  }, [clothSimActive, clothSimRunning, pickBodyZone3D, clothGizmoMode, selectedClothPieceId, clothGeomKey, avatarMeshVersion]);

  // Expose full Tier-1 live baked payload (mesh + thickness + buttons + pre-bake UV texture + stamps + trim overlay + normal map)
  // Automatically inverse-skins Strict T-Pose draped cloth back to 100% Mixamo-safe Bind A-Pose!
  useEffect(() => {
    if (!clothBakeRef) return;
    clothBakeRef.current = () => {
      const sim = clothSimRef.current;
      const proj = stateRef.current.clothPatternProject;
      if (!sim || !proj) return null;
      const payload = sim.getBakedMeshPayload();
      const avatarCol = avatarColRef.current;
      let positions = payload.positions;
      let buttons = payload.buttons;
      if (avatarCol?.isTPose && avatarCol.tposeToBindMatrices) {
        positions = Array.from(convertTPosePositionsToBindPose(new Float32Array(positions), avatarCol));
        if (buttons && buttons.length > 0) {
          const bFlat = new Float32Array(buttons.length * 3);
          for (let i = 0; i < buttons.length; i++) {
            bFlat[i * 3] = buttons[i].pos[0];
            bFlat[i * 3 + 1] = buttons[i].pos[1];
            bFlat[i * 3 + 2] = buttons[i].pos[2];
          }
          const bConv = convertTPosePositionsToBindPose(bFlat, avatarCol);
          buttons = buttons.map((b, i) => ({
            ...b,
            pos: [bConv[i * 3], bConv[i * 3 + 1], bConv[i * 3 + 2]] as [number, number, number],
          }));
        }
      }
      const bakedTex = bakePatternTextures(proj, sim.data.uvBounds, 1024);
      return {
        ...payload,
        positions,
        buttons,
        trimOverlayB64: canvasToPngBase64(bakedTex.trimOverlayCanvas),
        normalMapB64: canvasToPngBase64(bakedTex.normalCanvas),
      };
    };
  }, [clothBakeRef]);

  // Extract live morphed HeadFrame from loaded avatar mesh so Hair Loom & Beard Loom hug ANY morphed head accurately!
  useEffect(() => {
    const root = modelGroupRef.current;
    if (!root) return;
    root.updateMatrixWorld(true);
    const headBone = bonesMapRef.current['Head'];
    const neckBone = bonesMapRef.current['Neck'];
    const headPos = new THREE.Vector3();
    const neckPos = new THREE.Vector3();
    if (headBone) headBone.getWorldPosition(headPos);
    if (neckBone) neckBone.getWorldPosition(neckPos);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();
    const nMat = new THREE.Matrix3();
    const cutY = headBone ? headPos.y + 0.075 : 1.60;
    const faceFloorY = neckBone ? neckPos.y - 0.02 : cutY - 0.16;
    let count = 0;

    const rawSurfPts: number[] = [];
    const rawSurfNrms: number[] = [];

    root.traverse((obj: any) => {
      if (!obj.isMesh || !(obj.name === 'Body' || obj.name.includes('Body') || obj.material?.name === 'Skin')) return;
      const posAttr = obj.geometry?.getAttribute('position');
      const nrmAttr = obj.geometry?.getAttribute('normal');
      if (!posAttr) return;
      nMat.getNormalMatrix(obj.matrixWorld);
      for (let i = 0; i < posAttr.count; i++) {
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        if (vTmp.y > faceFloorY && Math.abs(vTmp.x) < 0.13) {
          if (nrmAttr) {
            nTmp.fromBufferAttribute(nrmAttr, i).applyMatrix3(nMat).normalize();
          } else {
            nTmp.set(vTmp.x, 0.2, vTmp.z).normalize();
          }
          rawSurfPts.push(vTmp.x, vTmp.y, vTmp.z);
          rawSurfNrms.push(nTmp.x, nTmp.y, nTmp.z);
        }
        if (vTmp.y > cutY && Math.abs(vTmp.x) < 0.12) {
          if (vTmp.x < minX) minX = vTmp.x;
          if (vTmp.x > maxX) maxX = vTmp.x;
          if (vTmp.y < minY) minY = vTmp.y;
          if (vTmp.y > maxY) maxY = vTmp.y;
          if (vTmp.z < minZ) minZ = vTmp.z;
          if (vTmp.z > maxZ) maxZ = vTmp.z;
          count++;
        }
      }
    });

    if (count > 40) {
      const rx = Math.max(0.068, Math.min(0.098, (maxX - minX) * 0.48));
      const rz = Math.max(0.082, Math.min(0.118, (maxZ - minZ) * 0.48));
      const ry = Math.max(0.082, Math.min(0.118, (maxY - (headBone ? headPos.y + 0.01 : 1.54)) * 0.49));
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const cy = maxY - ry * 0.94;
      const eyeY = cy - ry * 0.18;

      // Filter strictly to EXTERIOR outward-facing head/face skin (excludes interior mouth/teeth/throat/eye-socket cavities!)
      const extPts: number[] = [];
      const extNrms: number[] = [];
      const totalRaw = rawSurfPts.length / 3;
      for (let i = 0; i < totalRaw; i++) {
        const k = i * 3;
        const px = rawSurfPts[k], py = rawSurfPts[k + 1], pz = rawSurfPts[k + 2];
        const nx = rawSurfNrms[k], ny = rawSurfNrms[k + 1], nz = rawSurfNrms[k + 2];
        const refY = Math.min(cy, Math.max(py, cy - ry * 1.45));
        const dx = px - cx;
        const dy = py - refY;
        const dz = pz - cz;
        const len = Math.hypot(dx, dy, dz) || 1;
        const outwardDot = (dx * nx + dy * ny + dz * nz) / len;
        if (outwardDot > 0.22) {
          extPts.push(px, py, pz);
          extNrms.push(nx, ny, nz);
        }
      }

      const extCount = extPts.length / 3;
      const stride = Math.max(1, Math.floor(extCount / 950));
      const subPts: number[] = [];
      const subNrms: number[] = [];
      for (let i = 0; i < extCount; i += stride) {
        const k = i * 3;
        subPts.push(extPts[k], extPts[k + 1], extPts[k + 2]);
        subNrms.push(extNrms[k], extNrms[k + 1], extNrms[k + 2]);
      }

      headFrameRef.current = {
        skullCenter: [cx, cy, cz],
        rx,
        ry,
        rz,
        eyeY,
        mouthY: eyeY - 0.063,
        chinY: eyeY - 0.102,
        jawZ: maxZ - 0.008,
        neckY: neckBone ? neckPos.y : cutY - 0.10,
        shoulderY: neckBone ? neckPos.y - 0.095 : cutY - 0.195,
        surfacePts: new Float32Array(subPts),
        surfaceNrms: new Float32Array(subNrms),
      };
    }
  }, [avatarMeshVersion]);

  // Live 3D Hair Loom & Beard Loom Overlay (rebuilds smoothly on any brush stroke, modifier, or mode change!)
  useEffect(() => {
    const scene = sceneRef.current;
    const root = modelGroupRef.current;
    if (!scene) return;

    // Ensure helper cursor ring + live stroke line exist once
    if (!hairCursorRingRef.current) {
      const ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.renderOrder = 999;
      ring.visible = false;
      scene.add(ring);
      hairCursorRingRef.current = ring;
    }
    if (!hairStrokeLineRef.current) {
      const lineGeo = new THREE.BufferGeometry();
      const lineMat = new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 998;
      line.visible = false;
      scene.add(line);
      hairStrokeLineRef.current = line;
    }

    // Dispose any previous Hair Loom preview group
    if (hairLoomGroupRef.current) {
      hairLoomGroupRef.current.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m: any) => {
            if (m.map) m.map.dispose();
            if (m.normalMap) m.normalMap.dispose();
            m.dispose();
          });
        }
      });
      scene.remove(hairLoomGroupRef.current);
      hairLoomGroupRef.current = null;
    }

    // Keep sculpted Hair Loom draft visible across ALL tabs whenever strands, pins, or masks exist so users NEVER lose progress!
    const hasDraftHair = Boolean(
      hairLoomProject &&
        (hairLoomProject.strands.some((s) => s.layer === 'hair') ||
          hairLoomProject.pins.length > 0 ||
          (hairLoomProject.maskPoints || []).some((m) => m.layer === 'hair'))
    );
    const hasDraftBeard = Boolean(
      hairLoomProject &&
        (hairLoomProject.strands.some((s) => s.layer === 'beard') ||
          (hairLoomProject.maskPoints || []).some((m) => m.layer === 'beard'))
    );
    const hasDraftEyebrows = Boolean(
      hairLoomProject &&
        (hairLoomProject.strands.some((s) => s.layer === 'eyebrows') ||
          (hairLoomProject.maskPoints || []).some((m) => m.layer === 'eyebrows'))
    );
    const showLiveLoom = Boolean(hairLoomProject && (hairLoomActive || hasDraftHair || hasDraftBeard || hasDraftEyebrows));

    // Cleanly toggle backend Hair / Beard / Eyebrows visibility so live Hair Loom NEVER fights preset meshes!
    const hasLiveHair = Boolean(showLiveLoom && (hasDraftHair || (hairLoomActive && hairLoomProject?.activeLayer === 'hair')));
    const hasLiveBeard = Boolean(showLiveLoom && (hasDraftBeard || (hairLoomActive && hairLoomProject?.activeLayer === 'beard')));
    const hasLiveEyebrows = Boolean(showLiveLoom && (hasDraftEyebrows || (hairLoomActive && hairLoomProject?.activeLayer === 'eyebrows')));
    if (root) {
      root.traverse((obj: any) => {
        if (!obj.isMesh) return;
        const n = (obj.name || '').toLowerCase();
        const mn = (obj.userData?.origMaterial?.name || obj.material?.name || '').toLowerCase();
        if (n === 'hair' || mn === 'hair') {
          obj.visible = !hasLiveHair;
        } else if (n === 'beard' || mn === 'beard') {
          obj.visible = !hasLiveBeard;
        } else if (n === 'eyebrows' || mn === 'eyebrows') {
          obj.visible = !hasLiveEyebrows;
        }
      });
    }

    if (!showLiveLoom || !hairLoomProject) {
      if (hairCursorRingRef.current) hairCursorRingRef.current.visible = false;
      return;
    }

    const frame = headFrameRef.current;
    const grp = new THREE.Group();
    grp.name = 'HairLoomLiveGroup';

    let hairTris = 0;
    let beardTris = 0;
    let eyebrowsTris = 0;

    const addLayerMesh = (layerKey: HairLoomLayer) => {
      const built = buildHairLoomMesh(hairLoomProject, frame, layerKey);
      if (layerKey === 'hair') hairTris = built.triangleCount;
      else if (layerKey === 'beard') beardTris = built.triangleCount;
      else eyebrowsTris = built.triangleCount;
      if (built.triangleCount === 0) return;

      const mods =
        layerKey === 'beard'
          ? hairLoomProject.beardModifiers
          : layerKey === 'eyebrows'
            ? (hairLoomProject.eyebrowsModifiers ?? DEFAULT_EYEBROWS_MODIFIERS)
            : hairLoomProject.modifiers;
      const atlas = bakeHairLoomAtlas(
        {
          rootColor: mods.rootColor,
          midColor: mods.midColor,
          tipColor: mods.tipColor,
          graying: mods.graying,
          oiledSheen: mods.oiledSheen,
          geometryMode: hairLoomProject.geometryMode,
        },
        512
      );

      const albTex = new THREE.CanvasTexture(atlas.albedoCanvas);
      albTex.colorSpace = THREE.SRGBColorSpace;
      albTex.flipY = false;
      albTex.needsUpdate = true;

      const nrmTex = new THREE.CanvasTexture(atlas.normalCanvas);
      nrmTex.flipY = false;
      nrmTex.needsUpdate = true;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(built.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(built.indices, 1));

      const isAlpha = hairLoomProject.geometryMode === 'alpha_cards';
      const mat = new THREE.MeshStandardMaterial({
        map: albTex,
        normalMap: nrmTex,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: Math.max(0.24, 0.72 - mods.oiledSheen * 0.42),
        metalness: 0.04,
        side: THREE.DoubleSide,
        alphaTest: isAlpha ? 0.42 : 0.0,
        transparent: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = layerKey === 'hair' ? 'HairLoom_Hair' : layerKey === 'beard' ? 'HairLoom_Beard' : 'HairLoom_Eyebrows';
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Bind live unbaked Eyebrows & Beard vertices to nearest exterior front-face Body vertex
      // so all 18 facial expressions move them in real-time lockstep even BEFORE baking!
      if ((layerKey === 'eyebrows' || layerKey === 'beard') && modelGroupRef.current) {
        let bodyMesh: THREE.Mesh | null = null;
        modelGroupRef.current.traverse((obj: any) => {
          if (bodyMesh) return;
          if (obj.isMesh && obj.morphTargetDictionary && obj.geometry?.morphAttributes?.position?.length) {
            const nm = (obj.name || '').toLowerCase();
            if (nm.includes('body') || nm.includes('character') || nm.includes('skin') || !nm.includes('eye')) {
              bodyMesh = obj;
            }
          }
        });
        if (bodyMesh) {
          const bPosAttr = (bodyMesh as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute;
          const bArr = bPosAttr.array as Float32Array;
          const bCount = bPosAttr.count;
          const eyeY = frame.skullCenter[1] - frame.ry * 0.14;
          const faceMinY = layerKey === 'eyebrows' ? eyeY - 0.02 : frame.skullCenter[1] - frame.ry * 1.35;
          const faceMaxY = layerKey === 'eyebrows' ? eyeY + 0.085 : eyeY + 0.04;
          const faceMinZ = frame.skullCenter[2] + 0.005;

          const candIndices: number[] = [];
          for (let j = 0; j < bCount; j++) {
            const j3 = j * 3;
            const by = bArr[j3 + 1];
            const bz = bArr[j3 + 2];
            if (by >= faceMinY && by <= faceMaxY && bz >= faceMinZ) {
              candIndices.push(j);
            }
          }
          if (candIndices.length > 0) {
            const nV = built.positions.length / 3;
            const bindIdx = new Int32Array(nV);
            const maxDistSq = (layerKey === 'eyebrows' ? 0.055 : 0.075) ** 2;
            for (let i = 0; i < nV; i++) {
              const i3 = i * 3;
              const px = built.positions[i3];
              const py = built.positions[i3 + 1];
              const pz = built.positions[i3 + 2];
              let bestD = Infinity;
              let bestJ = -1;
              for (let c = 0; c < candIndices.length; c++) {
                const j = candIndices[c];
                const j3 = j * 3;
                const dx = bArr[j3] - px;
                const dy = bArr[j3 + 1] - py;
                const dz = bArr[j3 + 2] - pz;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < bestD) {
                  bestD = d2;
                  bestJ = j;
                }
              }
              bindIdx[i] = bestD <= maxDistSq ? bestJ : -1;
            }
            mesh.userData.restPositions = new Float32Array(built.positions);
            mesh.userData.faceBindVertIdx = bindIdx;
            mesh.userData.faceBindMesh = bodyMesh;
          }
        }
      }

      grp.add(mesh);
    };

    addLayerMesh('hair');
    addLayerMesh('beard');
    addLayerMesh('eyebrows');

    // Render glowing Root Mask Stamp dots on the head when editing in Hair Studio (auto-hidden once hair is grown!)
    if (workspaceMode === 'hair' && (hairLoomProject.maskPoints || []).length > 0) {
      const dotGeo = new THREE.SphereGeometry(0.0065, 8, 8);
      for (const mp of hairLoomProject.maskPoints || []) {
        const mw = headLocalToWorld(mp.pos, frame);
        const col = mp.layer === 'eyebrows' ? '#fbbf24' : mp.layer === 'beard' ? '#a78bfa' : '#38bdf8';
        const dotMat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: mp.layer === hairLoomProject.activeLayer ? 0.92 : 0.35,
          depthTest: false,
        });
        const dot = new THREE.Mesh(dotGeo, dotMat);
        dot.position.set(mw[0], mw[1], mw[2]);
        dot.renderOrder = 995;
        grp.add(dot);
      }
    }

    // Render sleek monochrome Tie Pin indicator ring on active Ponytail / Bun / Braid anchor
    if (workspaceMode === 'hair') {
      for (const pin of hairLoomProject.pins) {
        const pw = headLocalToWorld(pin.position, frame);
        const pinMesh = new THREE.Mesh(
          new THREE.TorusGeometry(0.016, 0.0032, 10, 24),
          new THREE.MeshBasicMaterial({ color: '#ffffff' })
        );
        pinMesh.position.set(pw[0], pw[1], pw[2]);
        grp.add(pinMesh);
      }
    }

    const liveHead = bonesMapRef.current['Head'];
    if (liveHead && hairLoomHeadRestInvRef.current) {
      liveHead.updateMatrixWorld(true);
      grp.matrixAutoUpdate = false;
      grp.matrix.multiplyMatrices(liveHead.matrixWorld, hairLoomHeadRestInvRef.current);
      grp.matrixWorldNeedsUpdate = true;
    }
    scene.add(grp);
    hairLoomGroupRef.current = grp;
    syncLiveHairLoomExpressions(stateRef.current.expressions);

    onHairLoomStats?.({
      hairTris,
      beardTris,
      eyebrowsTris,
      hairStrands: hairLoomProject.strands.filter((s) => s.layer === 'hair').length,
      beardStrands: hairLoomProject.strands.filter((s) => s.layer === 'beard').length,
      eyebrowsStrands: hairLoomProject.strands.filter((s) => s.layer === 'eyebrows').length,
      maskCount: (hairLoomProject.maskPoints || []).filter((m) => m.layer === hairLoomProject.activeLayer).length,
    });
  }, [hairLoomActive, hairLoomProject, avatarMeshVersion, workspaceMode]);

  // Expose Grow Strands from Root Mask (auto-clears mask dots!) + One-Click Smooth Animated XPBD Fall Physics!
  useEffect(() => {
    if (hairGrowFromMaskRef) {
      hairGrowFromMaskRef.current = (opts) => {
        const st = stateRef.current;
        const proj = st.hairLoomProject;
        if (!proj) return;
        const frame = headFrameRef.current;
        const layer = opts.layer || proj.activeLayer;
        const layerMasks = (proj.maskPoints || []).filter((m) => m.layer === layer);
        if (layerMasks.length === 0) return;
        const grown = growStrandsFromMask(
          layerMasks,
          layer,
          frame,
          {
            length: opts.length,
            density: opts.density,
            width: opts.width,
            mirrorX: false, // mask points are already mirrored when painted
          }
        );
        // Automatically vanish root mask dots for this layer once hair is created!
        const remainingMasks = (proj.maskPoints || []).filter((m) => m.layer !== layer);
        st.onUpdateHairLoomProject?.(
          { ...proj, strands: [...proj.strands, ...grown], maskPoints: remainingMasks },
          true
        );
      };
    }
    if (hairSimulateFallRef) {
      hairSimulateFallRef.current = (layer: HairLoomLayer, gravity: number) => {
        const st = stateRef.current;
        const proj = st.hairLoomProject;
        if (!proj) return;
        // If already simulating, settle immediately and commit!
        if (hairFallSimRef.current && !hairFallSimRef.current.done) {
          const curSim = hairFallSimRef.current;
          hairFallSimRef.current = null;
          setHairSimProgress(null);
          st.onUpdateHairLoomProject?.({ ...proj, strands: curSim.allStrands }, true);
          return;
        }
        const frame = headFrameRef.current;
        const targetLayer = layer || proj.activeLayer;
        const sim = createHairFallSimulation(proj.strands, frame, targetLayer, gravity, 72);
        if (sim.active.length === 0) return;
        // Also clear any stray mask dots on the simulated layer so the hair looks spotless!
        const cleanedMasks = (proj.maskPoints || []).filter((m) => m.layer !== targetLayer);
        if (cleanedMasks.length !== (proj.maskPoints || []).length) {
          st.onUpdateHairLoomProject?.({ ...proj, maskPoints: cleanedMasks }, false);
        }
        hairFallSimRef.current = sim;
        setHairSimProgress(1);
      };
    }
  }, [hairGrowFromMaskRef, hairSimulateFallRef]);

  // Expose 1-click Hair / Beard / Eyebrows Loom Bake Payload (512px RGBA Albedo + Anisotropic Normal + Head Anchor!)
  useEffect(() => {
    if (!hairBakeRef) return;
    hairBakeRef.current = (layer: HairLoomLayer) => {
      const proj = stateRef.current.hairLoomProject;
      if (!proj) return null;
      const frame = headFrameRef.current;
      const built = buildHairLoomMesh(proj, frame, layer);
      if (built.triangleCount === 0) return null;
      const mods =
        layer === 'beard'
          ? proj.beardModifiers
          : layer === 'eyebrows'
            ? (proj.eyebrowsModifiers ?? DEFAULT_EYEBROWS_MODIFIERS)
            : proj.modifiers;
      const atlas = bakeHairLoomAtlas(
        {
          rootColor: mods.rootColor,
          midColor: mods.midColor,
          tipColor: mods.tipColor,
          graying: mods.graying,
          oiledSheen: mods.oiledSheen,
          geometryMode: proj.geometryMode,
        },
        512
      );
      const headBone = bonesMapRef.current['Head'];
      const headWorld = new THREE.Vector3(frame.skullCenter[0], frame.skullCenter[1] - 0.11, frame.skullCenter[2]);
      if (headBone) {
        modelGroupRef.current?.updateMatrixWorld(true);
        headBone.getWorldPosition(headWorld);
      }
      return {
        layer,
        geometryMode: proj.geometryMode,
        positions: Array.from(built.positions),
        uvs: Array.from(built.uvs),
        indices: Array.from(built.indices),
        albedoB64: atlas.albedoDataUrl,
        normalB64: atlas.normalDataUrl,
        headAnchor: [headWorld.x, headWorld.y, headWorld.z],
        headRadius: frame.rx,
      };
    };
  }, [hairBakeRef]);

  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer || poseMode) return;
    mixer.stopAllAction();
    if (clothSimActive) {
      if (!strictTPoseCacheRef.current && Object.keys(bonesMapRef.current).length > 0) {
        strictTPoseCacheRef.current = computeStrictTPoseBonePoses(bonesMapRef.current);
      }
      if (strictTPoseCacheRef.current) {
        applyPoseToBones(strictTPoseCacheRef.current);
        if (modelGroupRef.current) modelGroupRef.current.updateMatrixWorld(true);
      }
      return;
    }
    if ((workspaceMode === 'hair' && hairLoomActive) || activeClip === 'BindPose') {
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
  }, [activeClip, poseMode, customClips, clothSimActive, hairLoomActive, workspaceMode]);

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
    if (skeletonHelperRef.current) {
      skeletonHelperRef.current.visible = showSkeleton && !hiddenParts?.Armature;
    }
  }, [showSkeleton, hiddenParts?.Armature]);

  // Blender-Native Navigation Keymap (MMB = Orbit, Shift+MMB = Pan, RMB = Cancel/Pan) vs Trackpad LMB Orbit!
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (blenderNavMode) {
      controls.mouseButtons = {
        LEFT: bodySculptActive || (hairLoomActive && hairBrushTool !== 'orbit') ? (null as any) : THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else {
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      };
    }
  }, [blenderNavMode, bodySculptActive, hairLoomActive, hairBrushTool]);

  // Scene Outliner Eye Toggle (H / Alt+H) Visibility Sync across every character mesh!
  useEffect(() => {
    const root = modelGroupRef.current;
    if (!root || !hiddenParts) return;
    const matchSlot = (meshName: string, matName: string): string | null => {
      const nm = `${meshName} ${matName}`.toLowerCase();
      if (nm.includes('modesty') || nm.includes('underwear')) return 'Modesty';
      if (nm.includes('eyebrow')) return 'Eyebrows';
      if (nm.includes('beard') || nm.includes('facial_hair') || nm.includes('mustache')) return 'Beard';
      if (nm.includes('hair')) return 'Hair';
      if (nm.includes('headwear') || nm.includes('headgear') || nm.includes('pagdi') || nm.includes('cap')) return 'Headgear';
      if (nm.includes('footwear') || nm.includes('shoe') || nm.includes('chappal') || nm.includes('mojari')) return 'Shoes';
      if (nm.includes('drape') || nm.includes('pallu') || nm.includes('dupatta') || nm.includes('shawl')) return 'Drape';
      if (nm.includes('bottom') || nm.includes('jeans') || nm.includes('trouser') || nm.includes('skirt')) return 'Bottom';
      if (nm.includes('top') || nm.includes('kurta') || nm.includes('shirt') || nm.includes('blouse')) return 'Top';
      if (nm.includes('body') || nm.includes('skin') || nm.includes('eye') || nm.includes('teeth')) return 'Body';
      return null;
    };
    root.traverse((obj: any) => {
      if (!obj.isMesh || obj.userData.hiddenByClothSim) return;
      const slot = matchSlot(obj.name || '', obj.userData.origMaterial?.name || '');
      if (slot && slot in hiddenParts) {
        obj.visible = !hiddenParts[slot];
      }
    });
    if (hairLoomGroupRef.current) {
      const hg = hairLoomGroupRef.current;
      const mHair = hg.getObjectByName('HairLoom_Hair');
      const mBeard = hg.getObjectByName('HairLoom_Beard');
      const mBrows = hg.getObjectByName('HairLoom_Eyebrows');
      if (mHair && 'Hair' in hiddenParts) mHair.visible = !hiddenParts.Hair;
      if (mBeard && 'Beard' in hiddenParts) mBeard.visible = !hiddenParts.Beard;
      if (mBrows && 'Eyebrows' in hiddenParts) mBrows.visible = !hiddenParts.Eyebrows;
    }
  }, [hiddenParts, avatarMeshVersion]);

  // In-Viewport Handheld Prop Socket Previewer (Chai Glass, Tea Kettle, Phone, Steering Wheel, Lantern, Tool, or Custom .glb!)
  useEffect(() => {
    if (propHostRef.current) {
      propHostRef.current.parent?.remove(propHostRef.current);
      disposeObject3DDeep(propHostRef.current);
      propHostRef.current = null;
    }
    if (!previewProp || previewProp === 'none') return;
    const bmap = bonesMapRef.current;
    const boneId =
      previewPropSocket === 'Socket_Hand_L'
        ? 'LeftHand'
        : previewPropSocket === 'Socket_Head'
          ? 'Head'
          : previewPropSocket === 'Socket_Back'
            ? 'Chest'
            : 'RightHand';
    const bone = bmap[boneId];
    if (!bone) return;

    let cancelled = false;
    const host = new THREE.Group();
    host.name = 'ManasPreviewPropHost';
    if (previewPropSocket === 'Socket_Head') host.position.set(0, 0.16, 0);
    else if (previewPropSocket === 'Socket_Back') host.position.set(0, 0.05, -0.14);
    bone.add(host);
    propHostRef.current = host;

    if (previewProp === 'custom' && customPropUrl) {
      const loader = new GLTFLoader();
      loader.load(
        customPropUrl,
        (gltf) => {
          if (cancelled || propHostRef.current !== host) {
            disposeObject3DDeep(gltf.scene);
            return;
          }
          // Auto-normalize large uploaded props to handheld ~0.28m scale
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          const maxDim = Math.max(sz.x, sz.y, sz.z, 0.01);
          if (maxDim > 0.7 || maxDim < 0.03) {
            gltf.scene.scale.setScalar(0.28 / maxDim);
          }
          host.add(gltf.scene);
        },
        undefined,
        () => {}
      );
    } else {
      const proc = buildProceduralPropGroup(previewProp);
      if (proc) host.add(proc);
    }

    return () => {
      cancelled = true;
    };
  }, [previewProp, previewPropSocket, customPropUrl, avatarMeshVersion]);

  // Collision / Ragdoll Capsules 3D Wireframe Overlay (Godot 4 Physics Preview!)
  useEffect(() => {
    const capGroup = capsulesGroupRef.current;
    if (!capGroup) return;
    while (capGroup.children.length > 0) {
      const ch = capGroup.children[0];
      capGroup.remove(ch);
      disposeObject3DDeep(ch);
    }
    capGroup.visible = Boolean(showCapsules);
    if (!showCapsules || !capsulesData || capsulesData.length === 0) return;

    const wireMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      wireframe: true,
      transparent: true,
      opacity: 0.52,
      depthTest: false,
    });
    const up = new THREE.Vector3(0, 1, 0);
    for (const c of capsulesData) {
      const p0 = new THREE.Vector3(...c.start);
      const p1 = new THREE.Vector3(...c.end);
      const dir = p1.clone().sub(p0);
      const len = Math.max(0.02, dir.length());
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const cylLen = Math.max(0.01, len - c.radius * 1.4);
      const geo = new THREE.CapsuleGeometry(c.radius, cylLen, 4, 10);
      const mesh = new THREE.Mesh(geo, wireMat.clone());
      mesh.position.copy(mid);
      if (len > 1e-4) {
        mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      }
      mesh.renderOrder = 920;
      capGroup.add(mesh);
    }
    wireMat.dispose();
  }, [showCapsules, capsulesData, avatarMeshVersion]);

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
            <button onClick={() => setCameraPreset([0, 0.96, 3.45], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Full</button>
            <button
              onClick={() => {
                const f = headFrameRef.current;
                setCameraPreset(
                  [0, f.skullCenter[1] - 0.01, f.skullCenter[2] + 0.68],
                  [0, f.skullCenter[1] - 0.03, f.skullCenter[2]]
                );
              }}
              className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white"
            >
              Face
            </button>
            <button onClick={focusHandsCamera} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Hands</button>
            <button onClick={() => setCameraPreset([0, 0.22, 0.98], [0, 0.14, 0.04])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Shoes</button>
            <button onClick={() => setCameraPreset([2.6, 0.96, 0], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Side</button>
            <button onClick={() => setCameraPreset([0, 1.0, -3.35], [0, 0.9, 0])} className="rounded-lg px-1.5 py-0.5 hover:bg-white/[0.12] hover:text-white">Back</button>
            {onToggleOrtho && (
              <button
                onClick={onToggleOrtho}
                title="Toggle Perspective / Orthographic Projection (Numpad 5)"
                className={`ml-0.5 rounded-lg px-1.5 py-0.5 font-semibold transition ${
                  orthoMode ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/[0.12] hover:text-white'
                }`}
              >
                {orthoMode ? 'Ortho' : 'Persp'}
              </button>
            )}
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
        className={`relative flex-1 ${
          modalHud || decalPlaceMode || pickBodyZone3D
            ? 'cursor-crosshair'
            : bodySculptHud
              ? 'cursor-ew-resize'
              : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Active Sims 4-Style Direct 3D Body Sculpt HUD */}
      {bodySculptHud && workspaceMode === 'design' && bodySculptActive && !decalPlaceMode && (
        <div
          data-testid="body-sculpt-hud"
          className={`pointer-events-none absolute left-1/2 top-12 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border px-3.5 py-1.5 text-[10.5px] text-white shadow-2xl backdrop-blur-xl ${
            bodySculptHud.dragging
              ? 'border-white bg-[#09090b]/95'
              : 'border-white/20 bg-[#09090b]/82'
          }`}
        >
          <span className="rounded-md bg-white px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-black">
            {bodySculptHud.label}
          </span>
          <span className="font-mono text-zinc-200">{bodySculptHud.detail}</span>
          <span className="hidden text-[9.5px] text-zinc-400 md:inline">· Shift / Middle-Drag Orbits</span>
        </div>
      )}

      {/* Active 3D Body Decal Click-to-Place Banner */}
      {workspaceMode === 'design' && decalPlaceMode && activeDecalId && (
        <div
          data-testid="decal-place-hud"
          className="pointer-events-none absolute left-1/2 top-12 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border border-white/40 bg-[#09090b]/95 px-4 py-2 text-[11px] font-semibold text-white shadow-2xl backdrop-blur-xl"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Click anywhere on the 3D body to place or move your decal (tattoo / hair / scar)
        </div>
      )}

      {/* Active Wardrobe 3D Body-Zone Picker Banner */}
      {clothSimActive && pickBodyZone3D && (
        <div
          data-testid="pick-body-zone-hud"
          className="pointer-events-none absolute left-1/2 top-12 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl border border-white/40 bg-[#09090b]/95 px-4 py-2 text-[11px] font-semibold text-white shadow-2xl backdrop-blur-xl"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" />
          Click any body part (Head, Chest, Back, Arm, Wrist, Waist, Leg, Foot) to assign the cloth zone!
        </div>
      )}

      {/* Active Hair Loom Real-Time XPBD Physics Drop Banner */}
      {hairSimProgress !== null && (
        <div
          data-testid="hair-physics-hud"
          className="pointer-events-none absolute left-1/2 top-12 z-30 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-2xl border border-white/40 bg-[#09090b]/95 px-4 py-2 text-[11px] font-semibold text-white shadow-2xl backdrop-blur-xl"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
          <span>Simulating Natural Hair Drop…</span>
          <span className="font-mono text-zinc-300">{hairSimProgress}%</span>
        </div>
      )}

      {/* Active Blender-Style Modal Transform HUD Banner */}
      {modalHud && (
        <div
          data-testid="modal-transform-hud"
          className="pointer-events-none absolute left-1/2 top-12 z-30 flex max-w-[94%] -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-2xl border border-white/40 bg-[#09090b]/95 px-4 py-2 text-[11px] text-white shadow-2xl backdrop-blur-xl"
        >
          <span className="shrink-0 whitespace-nowrap rounded-lg bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
            {modalHud.mode === 'grab' ? 'GRAB (G)' : modalHud.mode === 'rotate' ? 'ROTATE (R)' : 'SCALE (S)'}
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

      {/* 3D Cloth Shape Quick Rotate, Scale & Placement Overlay (visible in Pattern Studio when paused) */}
      {clothSimActive && !clothSimRunning && activeClothPiece && onUpdateClothPiece3D && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl border border-white/[0.14] bg-[#0e0e11]/92 px-3 py-1.5 text-[10px] text-zinc-200 shadow-2xl backdrop-blur-xl">
          <span className="font-semibold text-white">{activeClothPiece.name}</span>
          <span className="hidden rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9px] text-zinc-300 md:inline">
            G Move · R Rotate · S Scale
          </span>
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
                scale: Math.max(0.3, Math.round(((activeClothPiece.scale ?? 1) - 0.1) * 100) / 100),
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            S-
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                scale: Math.min(2.2, Math.round(((activeClothPiece.scale ?? 1) + 0.1) * 100) / 100),
              })
            }
            className="rounded-lg bg-white/[0.08] px-1.5 py-0.5 hover:bg-white hover:text-black"
          >
            S+
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateClothPiece3D(activeClothPiece.id, {
                rotateX: 0,
                rotateY: 0,
                rotateZ: 0,
                scale: 1.0,
              })
            }
            className="rounded-lg border border-white/[0.15] px-1.5 py-0.5 text-zinc-400 hover:bg-white hover:text-black"
          >
            Reset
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
