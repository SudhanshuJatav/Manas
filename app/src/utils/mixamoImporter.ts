import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BoneKeyframe, BoneTrack, CustomAnimationClip } from '../types';

const RAD2DEG = 180 / Math.PI;

// Comprehensive Mixamo / Blender / Unreal / Godot bone name normalization -> Manas canonical Godot Humanoid names
const MIXAMO_TO_CANONICAL: Record<string, string> = {
  hips: 'Hips',
  pelvis: 'Hips',
  spine: 'Spine',
  spine_01: 'Spine',
  spine1: 'Chest',
  chest: 'Chest',
  spine_02: 'Chest',
  spine2: 'UpperChest',
  upperchest: 'UpperChest',
  spine_03: 'UpperChest',
  neck: 'Neck',
  neck_01: 'Neck',
  head: 'Head',
  leftshoulder: 'LeftShoulder',
  clavicle_l: 'LeftShoulder',
  leftarm: 'LeftUpperArm',
  leftupperarm: 'LeftUpperArm',
  upperarm_l: 'LeftUpperArm',
  leftforearm: 'LeftLowerArm',
  leftlowerarm: 'LeftLowerArm',
  lowerarm_l: 'LeftLowerArm',
  lefthand: 'LeftHand',
  hand_l: 'LeftHand',
  rightshoulder: 'RightShoulder',
  clavicle_r: 'RightShoulder',
  rightarm: 'RightUpperArm',
  rightupperarm: 'RightUpperArm',
  upperarm_r: 'RightUpperArm',
  rightforearm: 'RightLowerArm',
  rightlowerarm: 'RightLowerArm',
  lowerarm_r: 'RightLowerArm',
  righthand: 'RightHand',
  hand_r: 'RightHand',
  leftupleg: 'LeftUpperLeg',
  leftupperleg: 'LeftUpperLeg',
  thigh_l: 'LeftUpperLeg',
  leftleg: 'LeftLowerLeg',
  leftlowerleg: 'LeftLowerLeg',
  calf_l: 'LeftLowerLeg',
  leftfoot: 'LeftFoot',
  foot_l: 'LeftFoot',
  rightupleg: 'RightUpperLeg',
  rightupperleg: 'RightUpperLeg',
  thigh_r: 'RightUpperLeg',
  rightleg: 'RightLowerLeg',
  rightlowerleg: 'RightLowerLeg',
  calf_r: 'RightLowerLeg',
  rightfoot: 'RightFoot',
  foot_r: 'RightFoot',
  // All 30 finger bones
  lefthandthumb1: 'LeftThumbMetacarpal',
  leftthumbmetacarpal: 'LeftThumbMetacarpal',
  thumb_01_l: 'LeftThumbMetacarpal',
  lefthandthumb2: 'LeftThumbProximal',
  leftthumbproximal: 'LeftThumbProximal',
  thumb_02_l: 'LeftThumbProximal',
  lefthandthumb3: 'LeftThumbDistal',
  leftthumbdistal: 'LeftThumbDistal',
  thumb_03_l: 'LeftThumbDistal',
  lefthandindex1: 'LeftIndexProximal',
  leftindexproximal: 'LeftIndexProximal',
  index_01_l: 'LeftIndexProximal',
  lefthandindex2: 'LeftIndexIntermediate',
  leftindexintermediate: 'LeftIndexIntermediate',
  index_02_l: 'LeftIndexIntermediate',
  lefthandindex3: 'LeftIndexDistal',
  leftindexdistal: 'LeftIndexDistal',
  index_03_l: 'LeftIndexDistal',
  lefthandmiddle1: 'LeftMiddleProximal',
  leftmiddleproximal: 'LeftMiddleProximal',
  middle_01_l: 'LeftMiddleProximal',
  lefthandmiddle2: 'LeftMiddleIntermediate',
  leftmiddleintermediate: 'LeftMiddleIntermediate',
  middle_02_l: 'LeftMiddleIntermediate',
  lefthandmiddle3: 'LeftMiddleDistal',
  leftmiddledistal: 'LeftMiddleDistal',
  middle_03_l: 'LeftMiddleDistal',
  lefthandring1: 'LeftRingProximal',
  leftringproximal: 'LeftRingProximal',
  ring_01_l: 'LeftRingProximal',
  lefthandring2: 'LeftRingIntermediate',
  leftringintermediate: 'LeftRingIntermediate',
  ring_02_l: 'LeftRingIntermediate',
  lefthandring3: 'LeftRingDistal',
  leftringdistal: 'LeftRingDistal',
  ring_03_l: 'LeftRingDistal',
  lefthandpinky1: 'LeftLittleProximal',
  leftlittleproximal: 'LeftLittleProximal',
  pinky_01_l: 'LeftLittleProximal',
  lefthandpinky2: 'LeftLittleIntermediate',
  leftlittleintermediate: 'LeftLittleIntermediate',
  pinky_02_l: 'LeftLittleIntermediate',
  lefthandpinky3: 'LeftLittleDistal',
  leftlittledistal: 'LeftLittleDistal',
  pinky_03_l: 'LeftLittleDistal',
  righthandthumb1: 'RightThumbMetacarpal',
  rightthumbmetacarpal: 'RightThumbMetacarpal',
  thumb_01_r: 'RightThumbMetacarpal',
  righthandthumb2: 'RightThumbProximal',
  rightthumbproximal: 'RightThumbProximal',
  thumb_02_r: 'RightThumbProximal',
  righthandthumb3: 'RightThumbDistal',
  rightthumbdistal: 'RightThumbDistal',
  thumb_03_r: 'RightThumbDistal',
  righthandindex1: 'RightIndexProximal',
  rightindexproximal: 'RightIndexProximal',
  index_01_r: 'RightIndexProximal',
  righthandindex2: 'RightIndexIntermediate',
  rightindexintermediate: 'RightIndexIntermediate',
  index_02_r: 'RightIndexIntermediate',
  righthandindex3: 'RightIndexDistal',
  rightindexdistal: 'RightIndexDistal',
  index_03_r: 'RightIndexDistal',
  righthandmiddle1: 'RightMiddleProximal',
  rightmiddleproximal: 'RightMiddleProximal',
  middle_01_r: 'RightMiddleProximal',
  righthandmiddle2: 'RightMiddleIntermediate',
  rightmiddleintermediate: 'RightMiddleIntermediate',
  middle_02_r: 'RightMiddleIntermediate',
  righthandmiddle3: 'RightMiddleDistal',
  rightmiddledistal: 'RightMiddleDistal',
  middle_03_r: 'RightMiddleDistal',
  righthandring1: 'RightRingProximal',
  rightringproximal: 'RightRingProximal',
  ring_01_r: 'RightRingProximal',
  righthandring2: 'RightRingIntermediate',
  rightringintermediate: 'RightRingIntermediate',
  ring_02_r: 'RightRingIntermediate',
  righthandring3: 'RightRingDistal',
  rightringdistal: 'RightRingDistal',
  ring_03_r: 'RightRingDistal',
  righthandpinky1: 'RightLittleProximal',
  rightlittleproximal: 'RightLittleProximal',
  pinky_01_r: 'RightLittleProximal',
  righthandpinky2: 'RightLittleIntermediate',
  rightlittleintermediate: 'RightLittleIntermediate',
  pinky_02_r: 'RightLittleIntermediate',
  righthandpinky3: 'RightLittleDistal',
  rightlittledistal: 'RightLittleDistal',
  pinky_03_r: 'RightLittleDistal',
};

// Exact Manas Godot Humanoid bone hierarchy (every Manas bone has identity world rest rotation!)
const MANAS_PARENT: Record<string, string | null> = {
  Hips: null,
  Spine: 'Hips',
  Chest: 'Spine',
  UpperChest: 'Chest',
  Neck: 'UpperChest',
  Head: 'Neck',
  LeftShoulder: 'UpperChest',
  LeftUpperArm: 'LeftShoulder',
  LeftLowerArm: 'LeftUpperArm',
  LeftHand: 'LeftLowerArm',
  RightShoulder: 'UpperChest',
  RightUpperArm: 'RightShoulder',
  RightLowerArm: 'RightUpperArm',
  RightHand: 'RightLowerArm',
  LeftUpperLeg: 'Hips',
  LeftLowerLeg: 'LeftUpperLeg',
  LeftFoot: 'LeftLowerLeg',
  RightUpperLeg: 'Hips',
  RightLowerLeg: 'RightUpperLeg',
  RightFoot: 'RightLowerLeg',
  LeftThumbMetacarpal: 'LeftHand',
  LeftThumbProximal: 'LeftThumbMetacarpal',
  LeftThumbDistal: 'LeftThumbProximal',
  LeftIndexProximal: 'LeftHand',
  LeftIndexIntermediate: 'LeftIndexProximal',
  LeftIndexDistal: 'LeftIndexIntermediate',
  LeftMiddleProximal: 'LeftHand',
  LeftMiddleIntermediate: 'LeftMiddleProximal',
  LeftMiddleDistal: 'LeftMiddleIntermediate',
  LeftRingProximal: 'LeftHand',
  LeftRingIntermediate: 'LeftRingProximal',
  LeftRingDistal: 'LeftRingIntermediate',
  LeftLittleProximal: 'LeftHand',
  LeftLittleIntermediate: 'LeftLittleProximal',
  LeftLittleDistal: 'LeftLittleIntermediate',
  RightThumbMetacarpal: 'RightHand',
  RightThumbProximal: 'RightThumbMetacarpal',
  RightThumbDistal: 'RightThumbProximal',
  RightIndexProximal: 'RightHand',
  RightIndexIntermediate: 'RightIndexProximal',
  RightIndexDistal: 'RightIndexIntermediate',
  RightMiddleProximal: 'RightHand',
  RightMiddleIntermediate: 'RightMiddleProximal',
  RightMiddleDistal: 'RightMiddleIntermediate',
  RightRingProximal: 'RightHand',
  RightRingIntermediate: 'RightRingProximal',
  RightRingDistal: 'RightRingIntermediate',
  RightLittleProximal: 'RightHand',
  RightLittleIntermediate: 'RightLittleProximal',
  RightLittleDistal: 'RightLittleIntermediate',
};

// Exact measured rest-pose limb directions of Manas MakeHuman base mesh (+X=Left, +Y=Up, +Z=Forward)
const MANAS_REST_DIR = {
  LeftUpperArm: new THREE.Vector3(0.638, -0.77, -0.006).normalize(),
  RightUpperArm: new THREE.Vector3(-0.638, -0.77, -0.006).normalize(),
  LeftLowerArm: new THREE.Vector3(0.522, -0.46, 0.718).normalize(),
  RightLowerArm: new THREE.Vector3(-0.522, -0.46, 0.718).normalize(),
  LeftUpperLeg: new THREE.Vector3(0.113, -0.992, 0.047).normalize(),
  RightUpperLeg: new THREE.Vector3(-0.113, -0.992, 0.047).normalize(),
};

export function normalizeBoneName(rawName: string): string | null {
  let b = rawName;
  if (b.includes('/')) b = b.slice(b.lastIndexOf('/') + 1);
  if (b.includes('|')) b = b.slice(b.lastIndexOf('|') + 1);
  // Strip Mixamo / Blender / Armature prefixes (e.g., mixamorig:, mixamorig1:, mixamorig_, Bip01_)
  b = b
    .replace(/^mixamorig\d*[:_]?/i, '')
    .replace(/^armature[:_|.]?/i, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .toLowerCase();
  if (MIXAMO_TO_CANONICAL[b]) return MIXAMO_TO_CANONICAL[b];
  // Also try stripping underscores (e.g. "left_up_leg" -> "leftupleg")
  const compact = b.replace(/_/g, '');
  return MIXAMO_TO_CANONICAL[compact] || null;
}

function mapTrackName(rawTrackName: string): { bone: string; prop: 'quaternion' | 'position' } | null {
  const dotIdx = rawTrackName.lastIndexOf('.');
  if (dotIdx < 0) return null;
  const prop = rawTrackName.slice(dotIdx + 1);
  if (prop !== 'quaternion' && prop !== 'position') return null;
  const bone = normalizeBoneName(rawTrackName.slice(0, dotIdx));
  if (!bone) return null;
  return { bone, prop };
}

/** Snap a unit vector to its nearest cardinal axis if within 25°, preventing tiny bind-pose slouch tilt */
function snapToCardinalIfClose(v: THREE.Vector3): THREE.Vector3 {
  const axes = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
  ];
  const n = v.clone().normalize();
  let best = n;
  let bestDot = 0.906; // cos(25°)
  for (const a of axes) {
    const d = n.dot(a);
    if (d > bestDot) {
      bestDot = d;
      best = a.clone();
    }
  }
  return best;
}

/**
 * Compute world-space scene alignment quaternion (source world -> Manas world: +X=Left, +Y=Up, +Z=Forward).
 * Automatically corrects Z-up Blender exports or -Z-facing characters while snapping standard Y-up Mixamo to exact Identity!
 */
function computeSceneAlignQuaternion(restPos: Map<string, THREE.Vector3>): THREE.Quaternion {
  const hips = restPos.get('Hips');
  const head = restPos.get('Head') || restPos.get('Neck') || restPos.get('UpperChest');
  const lArm = restPos.get('LeftUpperArm') || restPos.get('LeftShoulder') || restPos.get('LeftUpperLeg');
  const rArm = restPos.get('RightUpperArm') || restPos.get('RightShoulder') || restPos.get('RightUpperLeg');
  if (!hips || !head || !lArm || !rArm) return new THREE.Quaternion();

  const rawUp = head.clone().sub(hips);
  const rawLeft = lArm.clone().sub(rArm);
  if (rawUp.lengthSq() < 1e-6 || rawLeft.lengthSq() < 1e-6) return new THREE.Quaternion();

  const srcUp = snapToCardinalIfClose(rawUp);
  const srcLeftGuess = snapToCardinalIfClose(rawLeft);
  const srcFwd = new THREE.Vector3().crossVectors(srcLeftGuess, srcUp);
  if (srcFwd.lengthSq() < 1e-6) return new THREE.Quaternion();
  srcFwd.normalize();
  const srcLeft = new THREE.Vector3().crossVectors(srcUp, srcFwd).normalize();

  // Columns of M_src are [srcLeft, srcUp, srcFwd]; its transpose maps source world -> (+X, +Y, +Z)!
  const m = new THREE.Matrix4().makeBasis(srcLeft, srcUp, srcFwd).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(m).normalize();
}

/**
 * Compute per-bone rest-pose alignment quaternions `R_restToSrc[bone]` that map Manas's A-Pose bind limbs
 * onto the source rig's actual rest pose (e.g. Mixamo T-Pose arms & straight legs).
 */
function computeRestPoseAlignments(
  restPos: Map<string, THREE.Vector3>,
  qSceneAlign: THREE.Quaternion
): Map<string, THREE.Quaternion> {
  const align = new Map<string, THREE.Quaternion>();
  const getAlignedPos = (name: string): THREE.Vector3 | null => {
    const p = restPos.get(name);
    return p ? p.clone().applyQuaternion(qSceneAlign) : null;
  };

  // Helper to align a left/right arm chain from Manas A-Pose (50° down + 45° elbow forward bend) to source rest pose
  for (const side of ['Left', 'Right'] as const) {
    const uKey = `${side}UpperArm` as 'LeftUpperArm' | 'RightUpperArm';
    const lKey = `${side}LowerArm` as 'LeftLowerArm' | 'RightLowerArm';
    const hKey = `${side}Hand`;

    const pUpper = getAlignedPos(uKey);
    const pLower = getAlignedPos(lKey);
    const pHand = getAlignedPos(hKey);

    let qUpperAlign = new THREE.Quaternion();
    if (pUpper && pLower) {
      const srcUpperDir = pLower.clone().sub(pUpper);
      if (srcUpperDir.lengthSq() > 1e-6) {
        srcUpperDir.normalize();
        qUpperAlign.setFromUnitVectors(MANAS_REST_DIR[uKey], srcUpperDir);
      }
    }
    align.set(uKey, qUpperAlign);

    let qLowerAlign = qUpperAlign.clone();
    if (pLower && pHand) {
      const srcLowerDir = pHand.clone().sub(pLower);
      if (srcLowerDir.lengthSq() > 1e-6) {
        srcLowerDir.normalize();
        const manasLowerAfterUpper = MANAS_REST_DIR[lKey].clone().applyQuaternion(qUpperAlign).normalize();
        const qElbowStraighten = new THREE.Quaternion().setFromUnitVectors(manasLowerAfterUpper, srcLowerDir);
        qLowerAlign = qElbowStraighten.multiply(qUpperAlign).normalize();
      }
    }
    align.set(lKey, qLowerAlign);
    align.set(hKey, qLowerAlign.clone());

    // Inherit forearm/hand alignment for all 15 fingers on this side
    const fingerSuffixes = [
      'ThumbMetacarpal', 'ThumbProximal', 'ThumbDistal',
      'IndexProximal', 'IndexIntermediate', 'IndexDistal',
      'MiddleProximal', 'MiddleIntermediate', 'MiddleDistal',
      'RingProximal', 'RingIntermediate', 'RingDistal',
      'LittleProximal', 'LittleIntermediate', 'LittleDistal',
    ];
    for (const suf of fingerSuffixes) {
      align.set(`${side}${suf}`, qLowerAlign.clone());
    }

    // Subtle leg stance alignment (Manas legs splay ~6.5° outward in A-pose vs Mixamo vertical legs)
    const luKey = `${side}UpperLeg` as 'LeftUpperLeg' | 'RightUpperLeg';
    const llKey = `${side}LowerLeg`;
    const lfKey = `${side}Foot`;
    const pThigh = getAlignedPos(luKey);
    const pKnee = getAlignedPos(llKey);
    let qLegAlign = new THREE.Quaternion();
    if (pThigh && pKnee) {
      const srcThighDir = pKnee.clone().sub(pThigh);
      if (srcThighDir.lengthSq() > 1e-6) {
        // Only match lateral XY splay so we don't pitch the leg forward/back
        const srcXY = new THREE.Vector3(srcThighDir.x, srcThighDir.y, 0).normalize();
        const manasXY = new THREE.Vector3(MANAS_REST_DIR[luKey].x, MANAS_REST_DIR[luKey].y, 0).normalize();
        if (srcXY.lengthSq() > 0.5 && manasXY.lengthSq() > 0.5) {
          qLegAlign.setFromUnitVectors(manasXY, srcXY);
        }
      }
    }
    align.set(luKey, qLegAlign);
    align.set(llKey, qLegAlign.clone());
    align.set(lfKey, qLegAlign.clone());
  }

  return align;
}

/**
 * Core world-space delta retargeter: works on ANY Mixamo FBX (With or Without Skin!), Blender GLB,
 * or Godot GLB by evaluating the source rig via Three.js `AnimationMixer`, extracting pure world-space
 * deltas from the source rig's rest pose (completely eliminating Mixamo's 180° leg flip & 90° arm pre-rotations!),
 * compensating T-Pose -> A-Pose rest angles, and converting into Manas's identity-rest local bone hierarchy!
 */
export function retargetAnimationToManas(
  rootGroup: THREE.Object3D,
  clip: THREE.AnimationClip,
  clipName: string,
  description: string,
  options: { inPlace?: boolean; fps?: number } = {}
): CustomAnimationClip {
  const inPlace = options.inPlace ?? true;
  const fps = options.fps ?? 24;

  // 1. Discover all mapped source bones in the loaded scene graph
  const srcNodes = new Map<string, THREE.Object3D>();
  // Prefer SkinnedMesh skeleton bones first if available & ensure exact BindPose before reading rest pose!
  rootGroup.traverse((obj: any) => {
    if (obj.isSkinnedMesh && obj.skeleton?.bones) {
      if (typeof obj.skeleton.pose === 'function') {
        obj.skeleton.pose();
      }
      for (const b of obj.skeleton.bones as THREE.Bone[]) {
        const canonical = normalizeBoneName(b.name);
        if (canonical && !srcNodes.has(canonical)) {
          srcNodes.set(canonical, b);
        }
      }
    }
  });
  // Also traverse all Object3D / Bone nodes (essential for Mixamo "Without Skin" FBX files!)
  rootGroup.traverse((obj) => {
    if (!obj.name) return;
    const canonical = normalizeBoneName(obj.name);
    if (canonical && !srcNodes.has(canonical)) {
      srcNodes.set(canonical, obj);
    }
  });

  if (srcNodes.size === 0) {
    throw new Error('No recognized Mixamo or Humanoid bones found in this file.');
  }

  // Filter to only bones that actually exist in the rig (and have animation or are ancestors of animated bones)
  const animatedCanonical = new Set<string>();
  for (const tr of clip.tracks) {
    const m = mapTrackName(tr.name);
    if (m) animatedCanonical.add(m.bone);
  }
  const activeBones: string[] = [];
  for (const b of srcNodes.keys()) {
    if (animatedCanonical.has(b) || b === 'Hips') {
      activeBones.push(b);
    }
  }
  if (activeBones.length === 0) {
    throw new Error('No recognized animation tracks matched the skeleton bones.');
  }

  // 2. Capture EXACT source rest pose (world quaternions & world positions) BEFORE AnimationMixer runs!
  rootGroup.updateMatrixWorld(true);
  const restWorldQ = new Map<string, THREE.Quaternion>();
  const restWorldQInv = new Map<string, THREE.Quaternion>();
  const restWorldPos = new Map<string, THREE.Vector3>();
  for (const [b, node] of srcNodes.entries()) {
    const wq = new THREE.Quaternion();
    const wp = new THREE.Vector3();
    node.getWorldQuaternion(wq).normalize();
    node.getWorldPosition(wp);
    restWorldQ.set(b, wq);
    restWorldQInv.set(b, wq.clone().invert());
    restWorldPos.set(b, wp);
  }

  // 3. Auto-detect source scene orientation (Y-up / Z-up / +Z / -Z) & T-Pose -> A-Pose limb alignments!
  const qSceneAlign = computeSceneAlignQuaternion(restWorldPos);
  const qSceneAlignInv = qSceneAlign.clone().invert();
  const restAlignMap = computeRestPoseAlignments(restWorldPos, qSceneAlign);

  // Unit-agnostic Hips position scale (auto-handles cm, mm, inches, or meters using source leg height!)
  const pHipsRest = restWorldPos.get('Hips')?.clone().applyQuaternion(qSceneAlign);
  const pFootL = restWorldPos.get('LeftFoot')?.clone().applyQuaternion(qSceneAlign);
  const pFootR = restWorldPos.get('RightFoot')?.clone().applyQuaternion(qSceneAlign);
  let posScale = 0.01;
  if (pHipsRest && (pFootL || pFootR)) {
    const footY = Math.min(pFootL ? pFootL.y : Infinity, pFootR ? pFootR.y : Infinity);
    const srcLegH = Math.abs(pHipsRest.y - footY);
    if (srcLegH > 1e-3) {
      posScale = 0.90 / srcLegH;
    }
  }

  // 4. Evaluate animation cleanly using Three.js AnimationMixer (honors FBX PreRotation, EulerOrder, scales!)
  const duration = Math.max(0.15, Math.min(30.0, Math.round(clip.duration * 100) / 100));
  const nSamples = Math.max(2, Math.min(360, Math.ceil(duration * fps) + 1));
  const sampleTimes = Array.from({ length: nSamples }, (_, i) =>
    Math.round(((i / (nSamples - 1)) * duration) * 1000) / 1000
  );

  const mixer = new THREE.AnimationMixer(rootGroup);
  const action = mixer.clipAction(clip);
  action.play();

  // Sample Hips world positions first so we can cleanly remove horizontal drift for In-Place loops
  const hipsNode = srcNodes.get('Hips');
  const hipsPositions: THREE.Vector3[] = [];
  const sampledWorldManas: Map<string, THREE.Quaternion>[] = [];

  const animWQ = new THREE.Quaternion();
  const deltaW = new THREE.Quaternion();
  const targetManasW = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();

  for (let i = 0; i < nSamples; i++) {
    const t = sampleTimes[i];
    mixer.setTime(t);
    rootGroup.updateMatrixWorld(true);

    if (hipsNode) {
      hipsNode.getWorldPosition(tmpV);
      hipsPositions.push(tmpV.clone().applyQuaternion(qSceneAlign));
    }

    const frameMap = new Map<string, THREE.Quaternion>();
    for (const b of srcNodes.keys()) {
      const node = srcNodes.get(b)!;
      const wRestInv = restWorldQInv.get(b)!;
      node.getWorldQuaternion(animWQ).normalize();

      // Pure world-space rotation delta from source rest pose:
      // deltaW_src = animWQ * inv(restWQ)
      // deltaW_manas = qSceneAlign * deltaW_src * inv(qSceneAlign)
      deltaW.copy(qSceneAlign).multiply(animWQ).multiply(wRestInv).multiply(qSceneAlignInv).normalize();

      // Apply Manas A-Pose -> Source Rest Pose alignment for limbs (T-Pose -> A-Pose)
      const rAlign = restAlignMap.get(b);
      if (rAlign) {
        targetManasW.copy(deltaW).multiply(rAlign).normalize();
      } else {
        targetManasW.copy(deltaW);
      }
      frameMap.set(b, targetManasW.clone());
    }
    sampledWorldManas.push(frameMap);
  }

  // Compute clean Hips relative translation (anchored to rest height so crouch/sit stays accurate,
  // with automatic fallback to frame 0 for origin-shifted FBX files where bind Hips Y is 0)
  const hipsStart = hipsPositions.length > 0 ? hipsPositions[0] : null;
  const hipsEnd = hipsPositions.length > 0 ? hipsPositions[hipsPositions.length - 1] : null;
  const rawHipsRestY = pHipsRest ? pHipsRest.y : hipsStart ? hipsStart.y : 0;
  const expectedLegH = posScale > 1e-6 ? 0.90 / posScale : 90;
  const hipsRestY =
    hipsStart && Math.abs(hipsStart.y - rawHipsRestY) > 0.70 * expectedLegH
      ? hipsStart.y
      : rawHipsRestY;

  // 5. Convert Manas target world rotations into Manas local bone Euler XYZ degrees
  const outTracks: BoneTrack[] = [];
  const qParentInv = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const eulTmp = new THREE.Euler(0, 0, 0, 'XYZ');

  const findMappedParent = (boneName: string, frameMap: Map<string, THREE.Quaternion>): string | null => {
    let cur = MANAS_PARENT[boneName] ?? null;
    while (cur) {
      if (frameMap.has(cur)) return cur;
      cur = MANAS_PARENT[cur] ?? null;
    }
    return null;
  };

  for (const boneName of activeBones) {
    const kfs: BoneKeyframe[] = [];
    for (let i = 0; i < nSamples; i++) {
      const t = sampleTimes[i];
      const frameMap = sampledWorldManas[i];
      const wBone = frameMap.get(boneName);
      if (!wBone) continue;

      const parentName = findMappedParent(boneName, frameMap);
      if (parentName) {
        qParentInv.copy(frameMap.get(parentName)!).invert();
        qLocal.copy(qParentInv).multiply(wBone).normalize();
      } else {
        qLocal.copy(wBone);
      }

      eulTmp.setFromQuaternion(qLocal, 'XYZ');
      const kf: BoneKeyframe = {
        time: t,
        rx: Math.round(eulTmp.x * RAD2DEG * 10) / 10,
        ry: Math.round(eulTmp.y * RAD2DEG * 10) / 10,
        rz: Math.round(eulTmp.z * RAD2DEG * 10) / 10,
        interpolation: 'linear',
      };

      if (boneName === 'Hips' && hipsStart && hipsEnd && hipsPositions[i]) {
        const cur = hipsPositions[i];
        const frac = duration > 1e-5 ? t / duration : 0;
        let dx = (cur.x - hipsStart.x) * posScale;
        const dy = (cur.y - hipsRestY) * posScale;
        let dz = (cur.z - hipsStart.z) * posScale;
        if (inPlace) {
          // Strip linear forward/sidewalk root drift while preserving natural sway & vertical bounce!
          dx -= frac * (hipsEnd.x - hipsStart.x) * posScale;
          dz -= frac * (hipsEnd.z - hipsStart.z) * posScale;
        }
        kf.tx = Math.round(dx * 1000) / 1000;
        kf.ty = Math.round(Math.max(-0.75, Math.min(1.5, dy)) * 1000) / 1000;
        kf.tz = Math.round(dz * 1000) / 1000;
      }
      kfs.push(kf);
    }

    if (kfs.length > 0) {
      outTracks.push({ bone_name: boneName, keyframes: kfs });
    }
  }

  return {
    name: clipName,
    duration,
    description,
    tracks: outTracks,
  };
}

/**
 * Import ANY Mixamo animation file (`.fbx`, `.glb`, or `.gltf`) straight into Manas!
 * Uses full world-space delta retargeting with automatic T-Pose -> A-Pose & coordinate-space alignment.
 */
export async function importMixamoAnimationFile(
  file: File,
  options: { inPlace?: boolean } = {}
): Promise<CustomAnimationClip> {
  const buf = await file.arrayBuffer();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Mixamo_Anim';

  let rootGroup: THREE.Object3D | null = null;
  let clip: THREE.AnimationClip | null = null;

  if (ext === 'fbx') {
    const loader = new FBXLoader();
    const group = loader.parse(buf, '');
    rootGroup = group;
    if (group.animations && group.animations.length > 0) {
      // Pick the longest animation clip (Mixamo FBXs sometimes contain an empty 0s "Take 001" alongside "mixamo.com")
      clip = [...group.animations].sort((a, b) => b.duration - a.duration)[0];
    }
  } else if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const parsed = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
      loader.parse(buf, '', (gltf) => resolve(gltf as any), (err) => reject(err));
    });
    rootGroup = parsed.scene;
    if (parsed.animations && parsed.animations.length > 0) {
      clip = [...parsed.animations].sort((a, b) => b.duration - a.duration)[0];
    }
  } else {
    throw new Error('Please choose a Mixamo .fbx, .glb, or .gltf animation file.');
  }

  if (!rootGroup || !clip || !clip.tracks.length) {
    throw new Error('No animation tracks found inside this file.');
  }

  return retargetAnimationToManas(
    rootGroup,
    clip,
    `Mixamo_${baseName}`,
    `Imported from Mixamo (${file.name}, world-space retargeted)`,
    { inPlace: options.inPlace ?? true }
  );
}

/**
 * Seamlessly blend the last 15% of any animation clip back into its exact start pose (frame 0)
 * so walk/idle/gesture loops have ZERO visible pop at the loop seam in Godot 4 / Blender!
 */
export function blendClipSeamlessLoop(clip: CustomAnimationClip, blendFraction = 0.15): CustomAnimationClip {
  const dur = Math.max(clip.duration, 0.2);
  const blendStart = dur * (1 - Math.max(0.05, Math.min(0.4, blendFraction)));
  const q0 = new THREE.Quaternion();
  const qCur = new THREE.Quaternion();
  const qOut = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'XYZ');
  const D2R = Math.PI / 180;

  const nextTracks: BoneTrack[] = clip.tracks.map((tr) => {
    if (tr.keyframes.length < 2) return tr;
    const sorted = [...tr.keyframes].sort((a, b) => a.time - b.time);
    const first = sorted[0];
    q0.setFromEuler(new THREE.Euler(first.rx * D2R, first.ry * D2R, first.rz * D2R, 'XYZ'));

    const blended: BoneKeyframe[] = sorted.map((kf) => {
      if (kf.time < blendStart) return { ...kf };
      const rawU = (kf.time - blendStart) / Math.max(dur - blendStart, 1e-4);
      const u = rawU * rawU * (3 - 2 * rawU);
      qCur.setFromEuler(new THREE.Euler(kf.rx * D2R, kf.ry * D2R, kf.rz * D2R, 'XYZ'));
      qOut.copy(qCur).slerp(q0, u);
      eul.setFromQuaternion(qOut, 'XYZ');
      const lerpOpt = (a?: number | null, b?: number | null) =>
        a !== undefined && a !== null && b !== undefined && b !== null
          ? Math.round((a + (b - a) * u) * 1000) / 1000
          : a;
      return {
        ...kf,
        rx: Math.round(eul.x * RAD2DEG * 10) / 10,
        ry: Math.round(eul.y * RAD2DEG * 10) / 10,
        rz: Math.round(eul.z * RAD2DEG * 10) / 10,
        tx: lerpOpt(kf.tx, first.tx),
        ty: lerpOpt(kf.ty, first.ty),
        tz: lerpOpt(kf.tz, first.tz),
      };
    });

    const last = blended[blended.length - 1];
    if (Math.abs(last.time - dur) > 0.01) {
      blended.push({ ...first, time: Math.round(dur * 1000) / 1000 });
    } else {
      blended[blended.length - 1] = { ...first, time: last.time };
    }
    return { ...tr, keyframes: blended };
  });

  return {
    ...clip,
    tracks: nextTracks,
    description: `${clip.description ? clip.description + ' · ' : ''}Seamless loop blended`,
  };
}
