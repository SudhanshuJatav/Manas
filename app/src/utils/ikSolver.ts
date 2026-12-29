import * as THREE from 'three';
import type { BonePose } from '../types';

const RAD2DEG = 180 / Math.PI;

export interface IKChainConfig {
  id: 'IK_Hand_L' | 'IK_Hand_R' | 'IK_Foot_L' | 'IK_Foot_R';
  label: string;
  upperBone: string;
  lowerBone: string;
  tipBone: string;
  poleHintDir: THREE.Vector3; // default pole offset direction in world space (-Z for elbows, +Z for knees)
}

export const RIGIFY_IK_CHAINS: IKChainConfig[] = [
  {
    id: 'IK_Hand_L',
    label: 'L Hand IK',
    upperBone: 'LeftUpperArm',
    lowerBone: 'LeftLowerArm',
    tipBone: 'LeftHand',
    poleHintDir: new THREE.Vector3(0.05, -0.1, -1.0).normalize(),
  },
  {
    id: 'IK_Hand_R',
    label: 'R Hand IK',
    upperBone: 'RightUpperArm',
    lowerBone: 'RightLowerArm',
    tipBone: 'RightHand',
    poleHintDir: new THREE.Vector3(-0.05, -0.1, -1.0).normalize(),
  },
  {
    id: 'IK_Foot_L',
    label: 'L Foot IK',
    upperBone: 'LeftUpperLeg',
    lowerBone: 'LeftLowerLeg',
    tipBone: 'LeftFoot',
    poleHintDir: new THREE.Vector3(0.05, 0.0, 1.0).normalize(),
  },
  {
    id: 'IK_Foot_R',
    label: 'R Foot IK',
    upperBone: 'RightUpperLeg',
    lowerBone: 'RightLowerLeg',
    tipBone: 'RightFoot',
    poleHintDir: new THREE.Vector3(-0.05, 0.0, 1.0).normalize(),
  },
];

/**
 * Rigify-style Analytical 2-Bone IK Solver (Law of Cosines + Pole-Vector Plane Alignment).
 * Computes exact local XYZ Euler rotations (degrees) for `upperBone` and `lowerBone` so `tipBone`
 * smoothly reaches `targetWorldPos` while elbows/knees bend strictly along `poleWorldPos`!
 */
export function solveTwoBoneIK(
  upperNode: THREE.Object3D,
  lowerNode: THREE.Object3D,
  tipNode: THREE.Object3D,
  targetWorldPos: THREE.Vector3,
  poleWorldPos: THREE.Vector3
): { upperPose: BonePose; lowerPose: BonePose } {
  // Temporarily reset upper & lower to identity so we measure exact rest-pose bone vectors in parent space
  const savedUpperQ = upperNode.quaternion.clone();
  const savedLowerQ = lowerNode.quaternion.clone();

  upperNode.quaternion.identity();
  lowerNode.quaternion.identity();
  upperNode.updateMatrixWorld(true);

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  upperNode.getWorldPosition(pA);
  lowerNode.getWorldPosition(pB);
  tipNode.getWorldPosition(pC);

  const parentWorldQ = new THREE.Quaternion();
  if (upperNode.parent) {
    upperNode.parent.getWorldQuaternion(parentWorldQ);
  }

  const abRestWorld = pB.clone().sub(pA);
  const bcRestWorld = pC.clone().sub(pB);
  const L1 = Math.max(abRestWorld.length(), 1e-4);
  const L2 = Math.max(bcRestWorld.length(), 1e-4);

  const toTarget = targetWorldPos.clone().sub(pA);
  const maxReach = (L1 + L2) * 0.996;
  const minReach = Math.abs(L1 - L2) + 0.015;
  const dist = THREE.MathUtils.clamp(toTarget.length(), minReach, maxReach);
  const dirAT = toTarget.lengthSq() > 1e-8 ? toTarget.clone().normalize() : abRestWorld.clone().normalize();

  // Law of cosines: angle between (A->T) and desired (A->B)
  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);

  // Build bending plane orthogonal to dirAT oriented strictly toward poleWorldPos
  const toPole = poleWorldPos.clone().sub(pA);
  const polePerp = toPole.clone().addScaledVector(dirAT, -toPole.dot(dirAT));
  if (polePerp.lengthSq() < 1e-6) {
    polePerp.set(0, 0, 1).addScaledVector(dirAT, -dirAT.z);
  }
  polePerp.normalize();

  // Desired world-space directions for upper (A->B') and lower (B'->C')
  const desiredABDir = dirAT
    .clone()
    .multiplyScalar(Math.cos(alpha))
    .addScaledVector(polePerp, Math.sin(alpha))
    .normalize();

  const desiredB = pA.clone().addScaledVector(desiredABDir, L1);
  const desiredT = pA.clone().addScaledVector(dirAT, dist);
  const desiredBCDir = desiredT.clone().sub(desiredB).normalize();

  // 1. Solve Upper Bone world delta rotation: rotate rest AB -> desired AB with minimal twist aligned to pole
  const restABDir = abRestWorld.clone().normalize();
  const qSwingUpper = new THREE.Quaternion().setFromUnitVectors(restABDir, desiredABDir);

  // Align upper bone roll so the limb's natural bend axis matches the pole plane
  const upperWorldQ = qSwingUpper.clone().multiply(parentWorldQ);
  const upperLocalQ = parentWorldQ.clone().invert().multiply(upperWorldQ).normalize();

  // 2. Apply upperLocalQ and compute where lower bone rest vector points in world space
  upperNode.quaternion.copy(upperLocalQ);
  upperNode.updateMatrixWorld(true);

  const curLowerWorldQ = new THREE.Quaternion();
  lowerNode.getWorldQuaternion(curLowerWorldQ);
  const pBNow = new THREE.Vector3();
  const pCNow = new THREE.Vector3();
  lowerNode.getWorldPosition(pBNow);
  tipNode.getWorldPosition(pCNow);
  const curBCDir = pCNow.clone().sub(pBNow).normalize();

  const qSwingLower = new THREE.Quaternion().setFromUnitVectors(curBCDir, desiredBCDir);
  const lowerWorldQ = qSwingLower.clone().multiply(curLowerWorldQ);
  const lowerLocalQ = upperWorldQ.clone().invert().multiply(lowerWorldQ).normalize();

  // Restore original before returning clean Euler degrees (React state drives final bones)
  upperNode.quaternion.copy(savedUpperQ);
  lowerNode.quaternion.copy(savedLowerQ);
  upperNode.updateMatrixWorld(true);

  const eUpper = new THREE.Euler().setFromQuaternion(upperLocalQ, 'XYZ');
  const eLower = new THREE.Euler().setFromQuaternion(lowerLocalQ, 'XYZ');

  return {
    upperPose: {
      rx: Math.round(eUpper.x * RAD2DEG * 10) / 10,
      ry: Math.round(eUpper.y * RAD2DEG * 10) / 10,
      rz: Math.round(eUpper.z * RAD2DEG * 10) / 10,
    },
    lowerPose: {
      rx: Math.round(eLower.x * RAD2DEG * 10) / 10,
      ry: Math.round(eLower.y * RAD2DEG * 10) / 10,
      rz: Math.round(eLower.z * RAD2DEG * 10) / 10,
    },
  };
}

/** Built-in 1-click professional starting poses for Animation Studio */
export const QUICK_POSE_PRESETS: Record<string, { label: string; poses: Record<string, BonePose> }> = {
  bind_a_pose: {
    label: 'A-Pose (Rest)',
    poses: {},
  },
  t_pose: {
    label: 'T-Pose',
    poses: {
      LeftUpperArm: { rx: 0, ry: 0, rz: 42 },
      RightUpperArm: { rx: 0, ry: 0, rz: -42 },
    },
  },
  relaxed_stand: {
    label: 'Relaxed Stand',
    poses: {
      Spine: { rx: 2, ry: 0, rz: 0 },
      Head: { rx: -2, ry: 4, rz: 0 },
      LeftUpperArm: { rx: 4, ry: 0, rz: -38 },
      LeftLowerArm: { rx: -14, ry: 0, rz: 0 },
      RightUpperArm: { rx: 4, ry: 0, rz: 38 },
      RightLowerArm: { rx: -14, ry: 0, rz: 0 },
      LeftUpperLeg: { rx: -3, ry: 4, rz: 2 },
      RightUpperLeg: { rx: 3, ry: -4, rz: -2 },
    },
  },
  action_ready: {
    label: 'Action Stance',
    poses: {
      Hips: { rx: 8, ry: -18, rz: 0, tx: 0, ty: -0.09, tz: 0 },
      Spine: { rx: 10, ry: 12, rz: 0 },
      Head: { rx: -12, ry: 14, rz: 0 },
      LeftUpperArm: { rx: -45, ry: 15, rz: -25 },
      LeftLowerArm: { rx: -85, ry: 0, rz: 0 },
      RightUpperArm: { rx: -28, ry: -15, rz: 32 },
      RightLowerArm: { rx: -95, ry: 0, rz: 0 },
      LeftUpperLeg: { rx: -32, ry: 8, rz: 10 },
      LeftLowerLeg: { rx: 42, ry: 0, rz: 0 },
      LeftFoot: { rx: -12, ry: 0, rz: 0 },
      RightUpperLeg: { rx: 24, ry: -10, rz: -10 },
      RightLowerLeg: { rx: 30, ry: 0, rz: 0 },
      RightFoot: { rx: -18, ry: 0, rz: 0 },
    },
  },
  namaste: {
    label: 'Namaste',
    poses: {
      Spine: { rx: 7, ry: 0, rz: 0 },
      Head: { rx: 12, ry: 0, rz: 0 },
      LeftUpperArm: { rx: -42, ry: 22, rz: -26 },
      LeftLowerArm: { rx: -105, ry: -24, rz: 18 },
      RightUpperArm: { rx: -42, ry: -22, rz: 26 },
      RightLowerArm: { rx: -105, ry: 24, rz: -18 },
    },
  },
  sit_chair: {
    label: 'Sit (Chair)',
    poses: {
      Hips: { rx: 0, ry: 0, rz: 0, tx: 0, ty: -0.36, tz: -0.04 },
      Spine: { rx: 4, ry: 0, rz: 0 },
      LeftUpperArm: { rx: -18, ry: 0, rz: -34 },
      LeftLowerArm: { rx: -42, ry: 0, rz: 0 },
      RightUpperArm: { rx: -18, ry: 0, rz: 34 },
      RightLowerArm: { rx: -42, ry: 0, rz: 0 },
      LeftUpperLeg: { rx: -88, ry: 5, rz: 3 },
      LeftLowerLeg: { rx: 88, ry: 0, rz: 0 },
      RightUpperLeg: { rx: -88, ry: -5, rz: -3 },
      RightLowerLeg: { rx: 88, ry: 0, rz: 0 },
    },
  },
  deep_squat: {
    label: 'Deep Squat',
    poses: {
      Hips: { rx: 14, ry: 0, rz: 0, tx: 0, ty: -0.48, tz: -0.06 },
      Spine: { rx: 18, ry: 0, rz: 0 },
      Head: { rx: -18, ry: 0, rz: 0 },
      LeftUpperArm: { rx: -46, ry: 12, rz: -24 },
      LeftLowerArm: { rx: -35, ry: 0, rz: 0 },
      RightUpperArm: { rx: -46, ry: -12, rz: 24 },
      RightLowerArm: { rx: -35, ry: 0, rz: 0 },
      LeftUpperLeg: { rx: -112, ry: 16, rz: 10 },
      LeftLowerLeg: { rx: 126, ry: 0, rz: 0 },
      LeftFoot: { rx: -22, ry: 0, rz: 0 },
      RightUpperLeg: { rx: -112, ry: -16, rz: -10 },
      RightLowerLeg: { rx: 126, ry: 0, rz: 0 },
      RightFoot: { rx: -22, ry: 0, rz: 0 },
    },
  },
  wave_hello: {
    label: 'Wave Hello',
    poses: {
      Spine: { rx: 0, ry: -6, rz: -4 },
      Head: { rx: -4, ry: 6, rz: 5 },
      LeftUpperArm: { rx: 5, ry: 0, rz: -38 },
      LeftLowerArm: { rx: -12, ry: 0, rz: 0 },
      RightUpperArm: { rx: -125, ry: -15, rz: 18 },
      RightLowerArm: { rx: -38, ry: 0, rz: -28 },
    },
  },
};

/** Mirror an entire full-body pose Left <-> Right just like Blender's Ctrl+Shift+V! */
export function mirrorFullPose(poses: Record<string, BonePose>): Record<string, BonePose> {
  const out: Record<string, BonePose> = {};
  for (const [bone, p] of Object.entries(poses)) {
    let target = bone;
    if (bone.startsWith('Left')) target = bone.replace('Left', 'Right');
    else if (bone.startsWith('Right')) target = bone.replace('Right', 'Left');
    out[target] = {
      rx: p.rx,
      ry: -p.ry,
      rz: -p.rz,
      tx: p.tx !== undefined ? -p.tx : undefined,
      ty: p.ty,
      tz: p.tz,
    };
  }
  return out;
}

export interface HandFingerState {
  grip: number; // -0.25 (wide open splay) .. 0 (relaxed) .. 1.0 (closed fist)
  spread: number; // 0 .. 1
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  pinky: number;
}

export const DEFAULT_HAND_STATE: HandFingerState = {
  grip: 0.0,
  spread: 0.15,
  thumb: 0.0,
  index: 0.0,
  middle: 0.0,
  ring: 0.0,
  pinky: 0.0,
};

/**
 * Rigify-style Palm & Finger Curl/Spread IK solver!
 * Uses exact anatomical knuckle hinge & palm-normal spread axes computed from MakeHuman's A-pose hand geometry
 * via quaternion axis-angle composition so every phalanx curls cleanly INWARD into the palm (never backward!).
 */
export function computeHandFingerPoses(
  side: 'Left' | 'Right',
  state: HandFingerState
): Record<string, BonePose> {
  const out: Record<string, BonePose> = {};
  const DEG2RAD = Math.PI / 180;
  const isLeft = side === 'Left';

  // Exact unit curl axis: cross(finger_dir, palm_inward_normal) in MakeHuman A-pose rest space
  const curlAxis = new THREE.Vector3(0.441, isLeft ? -0.514 : 0.514, isLeft ? -0.736 : 0.736).normalize();
  // Exact palm-inward normal for clean finger abduction/adduction (spread)
  const spreadAxis = new THREE.Vector3(isLeft ? -0.836 : 0.836, -0.534, -0.128).normalize();
  // Thumb opposition curl axis (folds thumb cleanly across palm over index/middle knuckles!)
  const thumbAxis = new THREE.Vector3(0.56, isLeft ? 0.73 : -0.73, isLeft ? 0.39 : -0.39).normalize();

  const qCurl = new THREE.Quaternion();
  const qSpread = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'XYZ');

  const toPose = (q: THREE.Quaternion): BonePose => {
    eul.setFromQuaternion(q, 'XYZ');
    return {
      rx: Math.round(eul.x * RAD2DEG * 10) / 10,
      ry: Math.round(eul.y * RAD2DEG * 10) / 10,
      rz: Math.round(eul.z * RAD2DEG * 10) / 10,
    };
  };

  const fingers: { key: 'index' | 'middle' | 'ring' | 'pinky'; prefix: string; spreadBias: number }[] = [
    { key: 'index', prefix: `${side}Index`, spreadBias: 1.0 },
    { key: 'middle', prefix: `${side}Middle`, spreadBias: 0.2 },
    { key: 'ring', prefix: `${side}Ring`, spreadBias: -0.45 },
    { key: 'pinky', prefix: `${side}Little`, spreadBias: -1.1 },
  ];

  for (const f of fingers) {
    const c = THREE.MathUtils.clamp(state.grip + state[f.key], -0.28, 1.15);
    const spDeg = state.spread * 16 * f.spreadBias * (isLeft ? 1 : -1) * Math.max(0, 1 - Math.max(0, c) * 0.75);

    // Knuckle (Proximal): curl + finger splay
    qCurl.setFromAxisAngle(curlAxis, c * 74 * DEG2RAD);
    qSpread.setFromAxisAngle(spreadAxis, spDeg * DEG2RAD);
    qFinal.copy(qCurl).multiply(qSpread);
    out[`${f.prefix}Proximal`] = toPose(qFinal);

    // Mid joint (Intermediate): deep anatomical flexion
    qCurl.setFromAxisAngle(curlAxis, c * 88 * DEG2RAD);
    out[`${f.prefix}Intermediate`] = toPose(qCurl);

    // Tip joint (Distal)
    qCurl.setFromAxisAngle(curlAxis, c * 62 * DEG2RAD);
    out[`${f.prefix}Distal`] = toPose(qCurl);
  }

  // Thumb opposition + flexion across palm
  const tc = THREE.MathUtils.clamp(state.grip + state.thumb, -0.35, 1.15);
  qCurl.setFromAxisAngle(thumbAxis, tc * 38 * DEG2RAD);
  qSpread.setFromAxisAngle(spreadAxis, (state.spread * 14 - Math.max(0, tc) * 18) * (isLeft ? 1 : -1) * DEG2RAD);
  out[`${side}ThumbMetacarpal`] = toPose(qFinal.copy(qCurl).multiply(qSpread));

  qCurl.setFromAxisAngle(thumbAxis, tc * 44 * DEG2RAD);
  out[`${side}ThumbProximal`] = toPose(qCurl);

  qCurl.setFromAxisAngle(thumbAxis, tc * 52 * DEG2RAD);
  out[`${side}ThumbDistal`] = toPose(qCurl);

  return out;
}

export const HAND_POSE_PRESETS: Record<string, { label: string; state: HandFingerState }> = {
  open_palm: {
    label: 'Open Palm',
    state: { grip: -0.15, spread: 0.65, thumb: -0.1, index: 0, middle: 0, ring: 0, pinky: 0 },
  },
  relaxed: {
    label: 'Relaxed',
    state: { grip: 0.22, spread: 0.12, thumb: 0.05, index: -0.06, middle: 0.0, ring: 0.06, pinky: 0.12 },
  },
  fist: {
    label: 'Closed Fist',
    state: { grip: 0.96, spread: 0.0, thumb: 0.85, index: 0.04, middle: 0.04, ring: 0.04, pinky: 0.04 },
  },
  grip_prop: {
    label: 'Hold / Grip',
    state: { grip: 0.72, spread: 0.05, thumb: 0.45, index: 0.0, middle: 0.05, ring: 0.08, pinky: 0.1 },
  },
  point: {
    label: 'Point',
    state: { grip: 0.88, spread: 0.1, thumb: 0.5, index: -0.92, middle: 0.04, ring: 0.05, pinky: 0.06 },
  },
  peace: {
    label: 'Peace (V)',
    state: { grip: 0.88, spread: 0.7, thumb: 0.6, index: -0.92, middle: -0.92, ring: 0.05, pinky: 0.06 },
  },
  thumbs_up: {
    label: 'Thumbs Up',
    state: { grip: 0.95, spread: 0.0, thumb: -1.1, index: 0.04, middle: 0.04, ring: 0.04, pinky: 0.04 },
  },
  flat_namaste: {
    label: 'Flat Palm',
    state: { grip: -0.02, spread: 0.0, thumb: -0.05, index: 0, middle: 0, ring: 0, pinky: 0 },
  },
};

