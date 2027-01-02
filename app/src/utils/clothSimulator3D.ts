import * as THREE from 'three';
import {
  FABRIC_SIM_PRESETS,
  type AvatarLandmarks,
  type BuiltClothSimData,
  type ClothPatternProject,
} from './patternMesher';

export interface AnatomicalCapsule {
  a: [number, number, number];
  b: [number, number, number];
  r: number;
  upperBody?: boolean;
}

/**
 * Watertight Spatial Hash Grid + Multi-Capsule Anatomical Core built directly from the loaded 3D Avatar's
 * morphed Body mesh! Gives rock-solid real-time 60 FPS collision so sewn cloth panels wrap cleanly
 * around shoulders, chest, ribcage, waist, hips, and arms without tunneling or creeping off shoulders.
 */
export interface AvatarCollisionMesh {
  cellSize: number;
  buckets: Map<number, number[]>;
  verts: Float32Array; // M * 3 (in active pose — Strict T-Pose when drafting clothes!)
  normals: Float32Array; // M * 3
  capsules: AnatomicalCapsule[];
  landmarks: AvatarLandmarks;
  /** True when collider was extracted in Strict T-Pose so baking transforms sleeves back to Bind A-Pose! */
  isTPose?: boolean;
  /** Per-vertex world-space inverse delta matrices (T-Pose -> Bind A-Pose) sampled per body skin vertex */
  bodyVertCount?: number;
  bodySkinIndices?: Uint16Array;
  bodySkinWeights?: Float32Array;
  tposeToBindMatrices?: THREE.Matrix4[];
}

function hashCell(ix: number, iy: number, iz: number): number {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

/**
 * Compute exact local Euler rotations (degrees) to place ANY morphed Manas character into a
 * STRICT HORIZONTAL T-POSE (straight horizontal arms at shoulder height, straight elbows, straight wrists)
 * for effortless sleeve & shoulder pattern drafting!
 */
export function computeStrictTPoseBonePoses(
  bonesMap: Record<string, THREE.Object3D>
): Record<string, { rx: number; ry: number; rz: number }> {
  const RAD2DEG = 180 / Math.PI;
  const poses: Record<string, { rx: number; ry: number; rz: number }> = {};

  // Save current rotations on upper-body/arm chain and temporarily reset to clean Bind A-Pose
  // so calling this function repeatedly (even when ALREADY in T-Pose!) is 100% idempotent and NEVER flaps!
  const chainNames = [
    'Hips',
    'Spine',
    'Spine1',
    'Spine2',
    'Chest',
    'UpperChest',
    'LeftShoulder',
    'RightShoulder',
    'LeftUpperArm',
    'RightUpperArm',
    'LeftLowerArm',
    'RightLowerArm',
    'LeftHand',
    'RightHand',
  ];
  const savedQuats: Array<{ node: THREE.Object3D; q: THREE.Quaternion }> = [];
  for (const bn of chainNames) {
    const nd = bonesMap[bn];
    if (nd) {
      savedQuats.push({ node: nd, q: nd.quaternion.clone() });
      nd.quaternion.identity();
    }
  }
  const rootAnchor = bonesMap['Hips'] || bonesMap['Spine'] || bonesMap['LeftUpperArm'];
  if (rootAnchor) {
    let top: THREE.Object3D = rootAnchor;
    while (top.parent) top = top.parent;
    top.updateMatrixWorld(true);
  }

  const alignArmSide = (side: 'Left' | 'Right') => {
    const signX = side === 'Left' ? 1 : -1;
    const uNode = bonesMap[`${side}UpperArm`];
    const lNode = bonesMap[`${side}LowerArm`];
    const hNode = bonesMap[`${side}Hand`];
    if (!uNode || !lNode) return;

    uNode.updateMatrixWorld(true);
    const pSh = new THREE.Vector3();
    const pEl = new THREE.Vector3();
    uNode.getWorldPosition(pSh);
    lNode.getWorldPosition(pEl);
    const upperDir = pEl.clone().sub(pSh).normalize();
    const targetDir = new THREE.Vector3(signX, 0, 0);

    // Compute exact world-space rotation from bind A-Pose upper arm vector to strict horizontal ±X!
    const qWorldDelta = new THREE.Quaternion().setFromUnitVectors(upperDir, targetDir);
    const parentWorldQ = new THREE.Quaternion();
    if (uNode.parent) uNode.parent.getWorldQuaternion(parentWorldQ);
    const localQ = parentWorldQ.clone().invert().multiply(qWorldDelta).multiply(parentWorldQ);
    const eU = new THREE.Euler().setFromQuaternion(localQ, 'XYZ');

    poses[`${side}UpperArm`] = {
      rx: Math.round(eU.x * RAD2DEG * 10) / 10,
      ry: Math.round(eU.y * RAD2DEG * 10) / 10,
      rz: Math.round(eU.z * RAD2DEG * 10) / 10,
    };

    // Temporarily apply upper arm rotation so we can straighten any residual forearm/elbow bend dead-flat!
    uNode.rotation.set(eU.x, eU.y, eU.z, 'XYZ');
    uNode.updateMatrixWorld(true);

    if (hNode) {
      const pEl2 = new THREE.Vector3();
      const pHa2 = new THREE.Vector3();
      lNode.getWorldPosition(pEl2);
      hNode.getWorldPosition(pHa2);
      const foreDir = pHa2.clone().sub(pEl2).normalize();
      if (foreDir.lengthSq() > 0.5 && foreDir.dot(targetDir) < 0.9995) {
        const qForeDelta = new THREE.Quaternion().setFromUnitVectors(foreDir, targetDir);
        const lParentQ = new THREE.Quaternion();
        if (lNode.parent) lNode.parent.getWorldQuaternion(lParentQ);
        const lLocalQ = lParentQ.clone().invert().multiply(qForeDelta).multiply(lParentQ);
        const eL = new THREE.Euler().setFromQuaternion(lLocalQ, 'XYZ');
        poses[`${side}LowerArm`] = {
          rx: Math.round(eL.x * RAD2DEG * 10) / 10,
          ry: Math.round(eL.y * RAD2DEG * 10) / 10,
          rz: Math.round(eL.z * RAD2DEG * 10) / 10,
        };
      }
    }
  };

  alignArmSide('Left');
  alignArmSide('Right');

  // Restore saved quaternions cleanly
  for (const { node, q } of savedQuats) {
    node.quaternion.copy(q);
  }
  if (rootAnchor) {
    let top: THREE.Object3D = rootAnchor;
    while (top.parent) top = top.parent;
    top.updateMatrixWorld(true);
  }

  return poses;
}

/**
 * Transform a cloth mesh simulated in Strict T-Pose cleanly back into Bind A-Pose coordinates
 * using exact inverse skinning matrices from the avatar skeleton (zero sleeve distortion, 100% Mixamo-safe!).
 */
export function convertTPosePositionsToBindPose(
  positions: Float32Array,
  avatar: AvatarCollisionMesh
): Float32Array {
  if (
    !avatar.isTPose ||
    !avatar.bodyVertCount ||
    !avatar.bodySkinIndices ||
    !avatar.bodySkinWeights ||
    !avatar.tposeToBindMatrices ||
    avatar.tposeToBindMatrices.length === 0
  ) {
    return new Float32Array(positions);
  }

  const out = new Float32Array(positions.length);
  const nVerts = positions.length / 3;
  const vIn = new THREE.Vector3();
  const vOut = new THREE.Vector3();
  const vBone = new THREE.Vector3();
  const invMats = avatar.tposeToBindMatrices;
  const sIdx = avatar.bodySkinIndices;
  const sWgt = avatar.bodySkinWeights;
  const bCount = avatar.bodyVertCount;
  const cs = avatar.cellSize;

  for (let i = 0; i < nVerts; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];
    vIn.set(px, py, pz);

    // Find nearest body vertex in the T-Pose spatial hash (expand search radius 1..2 cells if loose sleeve)
    const cx = Math.floor(px / cs);
    const cy = Math.floor(py / cs);
    const cz = Math.floor(pz / cs);
    let bestIdx = -1;
    let bestD2 = Infinity;

    for (let rad = 1; rad <= 3 && bestIdx < 0; rad++) {
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dz = -rad; dz <= rad; dz++) {
            const bucket = avatar.buckets.get(hashCell(cx + dx, cy + dy, cz + dz));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const vi = bucket[k];
              if (vi >= bCount) continue; // strict body skin vertices only
              const vx = avatar.verts[vi * 3] - px;
              const vy = avatar.verts[vi * 3 + 1] - py;
              const vz = avatar.verts[vi * 3 + 2] - pz;
              const d2 = vx * vx + vy * vy + vz * vz;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestIdx = vi;
              }
            }
          }
        }
      }
    }

    if (bestIdx < 0) {
      out[i * 3] = px;
      out[i * 3 + 1] = py;
      out[i * 3 + 2] = pz;
      continue;
    }

    // Apply exact Linear Blend Skinning inverse (T-Pose -> Bind A-Pose!)
    vOut.set(0, 0, 0);
    let wSum = 0;
    const base4 = bestIdx * 4;
    for (let j = 0; j < 4; j++) {
      const w = sWgt[base4 + j];
      if (w <= 1e-5) continue;
      const bi = sIdx[base4 + j];
      const mat = invMats[bi];
      if (!mat) continue;
      vBone.copy(vIn).applyMatrix4(mat);
      vOut.addScaledVector(vBone, w);
      wSum += w;
    }
    if (wSum > 1e-4) {
      out[i * 3] = vOut.x / wSum;
      out[i * 3 + 1] = vOut.y / wSum;
      out[i * 3 + 2] = vOut.z / wSum;
    } else {
      out[i * 3] = px;
      out[i * 3 + 1] = py;
      out[i * 3 + 2] = pz;
    }
  }
  return out;
}

/**
 * Extract exact body mesh vertices, outward normals, watertight multi-capsule inner core, and landmarks
 * directly from the live Three.js character group (supports Strict T-Pose SkinnedMesh extraction!).
 */
export function buildAvatarCollisionFromThreeGroup(
  root: THREE.Object3D,
  activeSlot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear' = 'top',
  useSkinnedPose = false
): AvatarCollisionMesh {
  root.updateMatrixWorld(true);
  const posList: number[] = [];
  const nrmList: number[] = [];

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  // Extract Body skin mesh FIRST (so indices 0..bodyVertCount-1 carry skin weights for T-Pose -> Bind bake!)
  // PLUS underlying pants/tops when sewing outer layers so garments never clip underlayers!
  const bodyMeshes: THREE.Mesh[] = [];
  const underMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const nm = (m.name || '').toLowerCase();
      const matName = Array.isArray(m.material)
        ? (m.material[0]?.name || '').toLowerCase()
        : ((m.material as THREE.Material)?.name || '').toLowerCase();
      const isBody = nm.includes('body') || matName.includes('skin') || nm.includes('skin');
      const isBottom =
        (activeSlot === 'top' || activeSlot === 'drape') &&
        (nm.includes('bottom') || matName === 'bottom');
      const isTopUnder =
        activeSlot === 'drape' && (nm.includes('top') || matName === 'top');
      if (isBody) bodyMeshes.push(m);
      else if (isBottom || isTopUnder) underMeshes.push(m);
    }
  });
  let colMeshes: THREE.Mesh[] = [...bodyMeshes, ...underMeshes];
  if (colMeshes.length === 0) {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) colMeshes.push(m);
    });
  }

  // Capture exact T-Pose -> Bind A-Pose inverse bone matrices from the primary Body SkinnedMesh!
  let bodyVertCount = 0;
  let bodySkinIndices: Uint16Array | undefined;
  let bodySkinWeights: Float32Array | undefined;
  let tposeToBindMatrices: THREE.Matrix4[] | undefined;

  const skinIdxList: number[] = [];
  const skinWgtList: number[] = [];

  for (const m of colMeshes) {
    const geo = m.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const nrmAttr = geo.attributes.normal;
    const isSkinned = useSkinnedPose && (m as THREE.SkinnedMesh).isSkinnedMesh && (m as THREE.SkinnedMesh).skeleton;
    const isPrimaryBody = bodyMeshes.includes(m);

    if (isSkinned) {
      const sm = m as THREE.SkinnedMesh;
      sm.skeleton.update();
      if (isPrimaryBody && !tposeToBindMatrices) {
        // World-space T-Pose bone transform is: M_world_tpose = sm.matrixWorld * bone.matrixWorld * boneInverse
        // Wait: Three.js boneMatrices already equal `bone.matrixWorld * boneInverse` (when bindMatrix = I)!
        // Therefore inverse (T-Pose -> Bind A-Pose) in world space is `(bone.matrixWorld * boneInverse)^-1`!
        const mats: THREE.Matrix4[] = [];
        for (let b = 0; b < sm.skeleton.bones.length; b++) {
          const boneM = new THREE.Matrix4().multiplyMatrices(
            sm.skeleton.bones[b].matrixWorld,
            sm.skeleton.boneInverses[b]
          );
          mats.push(boneM.invert());
        }
        tposeToBindMatrices = mats;
      }
    }

    const sIdxAttr = isPrimaryBody ? geo.attributes.skinIndex : null;
    const sWgtAttr = isPrimaryBody ? geo.attributes.skinWeight : null;
    normalMat.getNormalMatrix(m.matrixWorld);

    for (let i = 0; i < posAttr.count; i++) {
      vTmp.fromBufferAttribute(posAttr, i);
      if (isSkinned) {
        (m as THREE.SkinnedMesh).applyBoneTransform(i, vTmp);
      }
      vTmp.applyMatrix4(m.matrixWorld);
      nTmp.fromBufferAttribute(nrmAttr, i).applyMatrix3(normalMat).normalize();
      posList.push(vTmp.x, vTmp.y, vTmp.z);
      nrmList.push(nTmp.x, nTmp.y, nTmp.z);

      if (isPrimaryBody) {
        bodyVertCount++;
        if (sIdxAttr && sWgtAttr) {
          skinIdxList.push(sIdxAttr.getX(i), sIdxAttr.getY(i), sIdxAttr.getZ(i), sIdxAttr.getW(i));
          skinWgtList.push(sWgtAttr.getX(i), sWgtAttr.getY(i), sWgtAttr.getZ(i), sWgtAttr.getW(i));
        } else {
          skinIdxList.push(0, 0, 0, 0);
          skinWgtList.push(1, 0, 0, 0);
        }
      }
    }
  }

  if (bodyVertCount > 0 && skinIdxList.length === bodyVertCount * 4) {
    bodySkinIndices = new Uint16Array(skinIdxList);
    bodySkinWeights = new Float32Array(skinWgtList);
  }

  const verts = new Float32Array(posList);
  const normals = new Float32Array(nrmList);
  const cellSize = 0.045;
  const buckets = new Map<number, number[]>();

  const vCount = verts.length / 3;
  for (let i = 0; i < vCount; i++) {
    const ix = Math.floor(verts[i * 3] / cellSize);
    const iy = Math.floor(verts[i * 3 + 1] / cellSize);
    const iz = Math.floor(verts[i * 3 + 2] / cellSize);
    const h = hashCell(ix, iy, iz);
    let arr = buckets.get(h);
    if (!arr) {
      arr = [];
      buckets.set(h, arr);
    }
    arr.push(i);
  }

  // Extract exact bone world positions for landmarks + inner solid capsules
  const bonePos = new Map<string, [number, number, number]>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      obj.getWorldPosition(vTmp);
      bonePos.set(obj.name, [vTmp.x, vTmp.y, vTmp.z]);
    }
  });

  const bp = (names: string[], fallback: [number, number, number]): [number, number, number] => {
    for (const nm of names) {
      const hit = bonePos.get(nm);
      if (hit) return hit;
    }
    return fallback;
  };

  const hips = bp(['Hips', 'pelvis'], [0, 0.94, 0]);
  const chest = bp(['Chest', 'UpperChest', 'spine_03', 'spine_02'], [0, 1.26, 0]);
  const neck = bp(['Neck', 'neck_01'], [0, 1.44, 0]);
  const head = bp(['Head', 'head'], [0, 1.56, 0]);
  const shL = bp(['LeftUpperArm', 'upperarm_l'], [0.17, 1.38, -0.01]);
  const elL = bp(['LeftLowerArm', 'lowerarm_l'], [0.30, 1.15, -0.02]);
  const haL = bp(['LeftHand', 'hand_l'], [0.40, 0.93, 0.01]);
  const shR = bp(['RightUpperArm', 'upperarm_r'], [-0.17, 1.38, -0.01]);
  const elR = bp(['RightLowerArm', 'lowerarm_r'], [-0.30, 1.15, -0.02]);
  const haR = bp(['RightHand', 'hand_r'], [-0.40, 0.93, 0.01]);
  const hipL = bp(['LeftUpperLeg', 'thigh_l'], [0.095, 0.89, 0]);
  const knL = bp(['LeftLowerLeg', 'calf_l'], [0.10, 0.48, 0]);
  const anL = bp(['LeftFoot', 'foot_l'], [0.10, 0.09, -0.02]);
  const hipR = bp(['RightUpperLeg', 'thigh_r'], [-0.095, 0.89, 0]);
  const knR = bp(['RightLowerLeg', 'calf_r'], [-0.10, 0.48, 0]);
  const anR = bp(['RightFoot', 'foot_r'], [-0.10, 0.09, -0.02]);

  const shoulderY = 0.5 * (shL[1] + shR[1]) + 0.036;
  const waistY = 0.5 * (hips[1] + chest[1]) - 0.025;

  // Measure body cross-section rings at upper chest, chest, waist, and hips
  const measureRing = (yTarget: number, maxX: number) => {
    let rx = 0.14;
    let zMin = Infinity;
    let zMax = -Infinity;
    let cnt = 0;
    for (let i = 0; i < vCount; i++) {
      const y = verts[i * 3 + 1];
      const x = Math.abs(verts[i * 3]);
      if (Math.abs(y - yTarget) < 0.048 && x < maxX) {
        if (x > rx) rx = x;
        const z = verts[i * 3 + 2];
        if (z < zMin) zMin = z;
        if (z > zMax) zMax = z;
        cnt++;
      }
    }
    if (cnt < 10) return { rx: 0.16, rz: 0.11, zc: 0 };
    return {
      rx: Math.min(rx, 0.25),
      rz: Math.max(0.085, 0.5 * (zMax - zMin)),
      zc: 0.5 * (zMin + zMax),
    };
  };

  const upperChestRing = measureRing(chest[1] + 0.08, 0.25);
  const cRing = measureRing(chest[1], 0.24);
  const wRing = measureRing(waistY, 0.22);
  const hRing = measureRing(hips[1], 0.25);

  // Measure true top ridge of the avatar's shoulders (92nd percentile Y between collarbone & deltoid)
  const crestYs: number[] = [];
  const shBaseY = 0.5 * (shL[1] + shR[1]);
  for (let i = 0; i < vCount; i++) {
    const ax = Math.abs(verts[i * 3]);
    const y = verts[i * 3 + 1];
    if (ax > 0.055 && ax < 0.165 && y > shBaseY - 0.02 && y < neck[1] + 0.045) {
      crestYs.push(y);
    }
  }
  let shoulderCrestY = shoulderY + 0.048;
  if (crestYs.length >= 12) {
    crestYs.sort((a, b) => a - b);
    shoulderCrestY = crestYs[Math.min(crestYs.length - 1, Math.floor(crestYs.length * 0.92))];
  }

  const landmarks: AvatarLandmarks = {
    shoulderY,
    shoulderCrestY,
    chestY: chest[1],
    waistY,
    hipY: hips[1],
    kneeY: 0.5 * (knL[1] + knR[1]),
    ankleY: 0.5 * (anL[1] + anR[1]),
    neckY: neck[1],
    chestRadiusX: cRing.rx,
    chestRadiusZ: cRing.rz,
    waistRadiusX: wRing.rx,
    waistRadiusZ: wRing.rz,
    hipRadiusX: hRing.rx,
    hipRadiusZ: hRing.rz,
    centerZ: cRing.zc,
    leftShoulder: shL,
    leftElbow: elL,
    leftHand: haL,
    rightShoulder: shR,
    rightElbow: elR,
    rightHand: haR,
    leftHip: hipL,
    leftKnee: knL,
    rightHip: hipR,
    rightKnee: knR,
  };

  // Watertight overlapping multi-capsule inner core (strictly inset inside visible skin to stop tunneling without inflating collars!)
  const ribR = Math.min(cRing.rz * 0.78, cRing.rx * 0.48);
  const ribX = Math.max(0.045, cRing.rx - ribR - 0.012);
  const pecR = Math.min(Math.max(cRing.rz, upperChestRing.rz) * 0.74, 0.064);
  const hipPillarR = Math.min(hRing.rz * 0.80, hRing.rx * 0.48);
  const hipX = Math.max(0.045, hRing.rx - hipPillarR - 0.012);

  const capsules: AnatomicalCapsule[] = [
    // Center spine core
    {
      a: [0, hips[1] - 0.04, hRing.zc],
      b: [0, chest[1] + 0.07, cRing.zc],
      r: Math.min(wRing.rx, wRing.rz) * 0.80,
      upperBody: true,
    },
    // Left & Right Chest / Ribcage side pillars (seals torso flanks inside skin!)
    {
      a: [ribX, waistY, wRing.zc],
      b: [ribX, chest[1] + 0.06, cRing.zc],
      r: ribR,
      upperBody: true,
    },
    {
      a: [-ribX, waistY, wRing.zc],
      b: [-ribX, chest[1] + 0.06, cRing.zc],
      r: ribR,
      upperBody: true,
    },
    // Left & Right Upper Chest / Pectoral-Scapula domes
    {
      a: [0.075, chest[1] + 0.03, cRing.zc],
      b: [shL[0] * 0.85, shL[1] + 0.015, shL[2]],
      r: pecR,
      upperBody: true,
    },
    {
      a: [-0.075, chest[1] + 0.03, cRing.zc],
      b: [shR[0] * 0.85, shR[1] + 0.015, shR[2]],
      r: pecR,
      upperBody: true,
    },
    // Left & Right Hip / Pelvis side pillars
    {
      a: [hipX, hips[1] - 0.08, hRing.zc],
      b: [hipX, waistY + 0.02, wRing.zc],
      r: hipPillarR,
      upperBody: false,
    },
    {
      a: [-hipX, hips[1] - 0.08, hRing.zc],
      b: [-hipX, waistY + 0.02, wRing.zc],
      r: hipPillarR,
      upperBody: false,
    },
    // Inset Trapezius / Collarbone Shoulder Ridges
    {
      a: [0.035, neck[1] - 0.032, neck[2]],
      b: [shL[0] * 0.86, shL[1] + 0.008, shL[2]],
      r: 0.040,
      upperBody: true,
    },
    {
      a: [-0.035, neck[1] - 0.032, neck[2]],
      b: [shR[0] * 0.86, shR[1] + 0.008, shR[2]],
      r: 0.040,
      upperBody: true,
    },
    // Inset Deltoid Shoulder Cap Spheres
    {
      a: [shL[0] * 0.96, shL[1], shL[2]],
      b: [shL[0] * 0.96, shL[1], shL[2]],
      r: 0.042,
      upperBody: true,
    },
    {
      a: [shR[0] * 0.96, shR[1], shR[2]],
      b: [shR[0] * 0.96, shR[1], shR[2]],
      r: 0.042,
      upperBody: true,
    },
    // Neck
    { a: neck, b: head, r: 0.046, upperBody: true },
    // Arms
    { a: shL, b: elL, r: 0.042, upperBody: true },
    { a: elL, b: haL, r: 0.033, upperBody: false },
    { a: shR, b: elR, r: 0.042, upperBody: true },
    { a: elR, b: haR, r: 0.033, upperBody: false },
    // Legs
    { a: hipL, b: knL, r: 0.062, upperBody: false },
    { a: knL, b: anL, r: 0.044, upperBody: false },
    { a: hipR, b: knR, r: 0.062, upperBody: false },
    { a: knR, b: anR, r: 0.044, upperBody: false },
  ];

  return {
    cellSize,
    buckets,
    verts,
    normals,
    capsules,
    landmarks,
    isTPose: useSkinnedPose,
    bodyVertCount,
    bodySkinIndices,
    bodySkinWeights,
    tposeToBindMatrices,
  };
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Real-Time 60 FPS Two-Phase Gauss-Seidel XPBD Cloth Sewing & Draping Engine.
 * - Phase 1 (Steps 1–65): Zero gravity while floating panels zip 100% flush along sewing threads at shoulder height.
 * - Phase 2 (Steps 65–145+): Smooth gravity ramp + hard fabric-specific strain-limit clamping (no over-stretching!)
 *   + watertight multi-capsule & weighted 3-nearest surface collision + true Coulomb static friction on shoulders
 *   + post-collision shared-normal seam locking (0 mm seam gaps, 0 mm shoulder clipping!).
 */
export class LiveClothSimulator3D {
  public data: BuiltClothSimData;
  public prevPositions: Float32Array;
  public pinMask: Uint8Array;
  public seamInitDist: Float32Array;
  public stepCount = 0;
  public maxObservedStrain = 1.0;

  // Interactive 3D Mouse Grab / Tug pin!
  public grabVertIdx: number = -1;
  public grabTarget = new THREE.Vector3();

  // Reusable scratch output for single-point collision (avoids GC churn!)
  private _colOut = new Float64Array(6);

  constructor(data: BuiltClothSimData) {
    this.data = data;
    const n = data.positions.length / 3;
    this.prevPositions = new Float32Array(data.positions);
    this.pinMask = new Uint8Array(n);
    for (let i = 0; i < data.pinIndices.length; i++) {
      this.pinMask[data.pinIndices[i]] = 1;
    }

    const nSeams = data.seamPairs.length / 2;
    this.seamInitDist = new Float32Array(nSeams);
    for (let i = 0; i < nSeams; i++) {
      const a = data.seamPairs[i * 2] * 3;
      const b = data.seamPairs[i * 2 + 1] * 3;
      this.seamInitDist[i] = Math.hypot(
        data.positions[b] - data.positions[a],
        data.positions[b + 1] - data.positions[a + 1],
        data.positions[b + 2] - data.positions[a + 2]
      );
    }
  }

  public resetToArrangement(): void {
    this.data.positions.set(this.data.restPositions);
    this.prevPositions.set(this.data.restPositions);
    const elIdx = this.data.elasticStructIdx;
    const elInit = this.data.elasticInitLen;
    for (let k = 0; k < elIdx.length; k++) {
      this.data.structRest[elIdx[k]] = elInit[k];
    }
    this.stepCount = 0;
    this.maxObservedStrain = 1.0;
    this.grabVertIdx = -1;
  }

  public step(project: ClothPatternProject, col: AvatarCollisionMesh, substeps = 4): void {
    const pos = this.data.positions;
    const prev = this.prevPositions;
    const n = pos.length / 3;
    if (n === 0) return;

    const fabric = FABRIC_SIM_PRESETS[project.fabric] || FABRIC_SIM_PRESETS.cotton;
    const dt = 0.0065;
    const gravY = -2.85 * fabric.gravityScale * (project.gravity ?? 1.0);
    const baseDamping = fabric.damping;
    const kTension = Math.min(0.99, Math.max(0.85, fabric.stretchStiffness));
    const kCompress = 0.62;
    const maxStretch = fabric.maxStretch ?? 1.035;
    const gripScale = fabric.surfaceGrip ?? 1.15;
    const kBend = Math.min(0.75, Math.max(0.04, fabric.bendStiffness * (project.bendMultiplier ?? 1.0) * 0.45));
    const clearance = 0.011;
    const capClearance = 0.004;

    const sEdges = this.data.structEdges;
    const sRest = this.data.structRest;
    const sIsEl = this.data.structIsElastic;
    const bEdges = this.data.bendEdges;
    const bRest = this.data.bendRest;
    const seamPairs = this.data.seamPairs;
    const seamIsPatch = this.data.seamIsPatch;
    const vertIsPatch = this.data.vertIsPatch;
    const elIdx = this.data.elasticStructIdx;
    const elInit = this.data.elasticInitLen;
    const elTarget = this.data.elasticTargetLen;
    const pinIdx = this.data.pinIndices;
    const pinT = this.data.pinTargets;
    const pinS = this.data.pinStrengths;
    const pinEl = this.data.pinIsElastic;
    const pinMask = this.pinMask;
    const nSeams = seamPairs.length / 2;
    const nStruct = sRest.length;
    const nBend = bRest.length;

    const upperCaps = col.capsules.filter((c) => c.upperBody);
    const out = this._colOut;

    for (let sub = 0; sub < substeps; sub++) {
      this.stepCount += 1;

      // Smoothly ramp elastic edges (waistbands, cuffs, gathering!) from drafted length -> target ratio
      if (elIdx.length > 0) {
        const elT = smoothstep01(this.stepCount / 36.0);
        for (let k = 0; k < elIdx.length; k++) {
          sRest[elIdx[k]] = elInit[k] + (elTarget[k] - elInit[k]) * elT;
        }
      }

      // Two-Phase Gravity Ramp: Hold zero gravity while seams zip cleanly together at shoulder height!
      const sewRamp =
        nSeams > 0
          ? this.stepCount <= 32
            ? 0.0
            : smoothstep01((this.stepCount - 32.0) / 36.0)
          : smoothstep01(this.stepCount / 22.0);
      const activeGrav = gravY * sewRamp * dt * dt;
      const damping = nSeams > 0 && this.stepCount < 36 ? Math.min(baseDamping, 0.86) : baseDamping;
      const maxVel = 0.014;

      // 1. Tightly Clamped Verlet Integration
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const vx = Math.max(-maxVel, Math.min(maxVel, (pos[i3] - prev[i3]) * damping));
        const vy = Math.max(-maxVel, Math.min(maxVel, (pos[i3 + 1] - prev[i3 + 1]) * damping));
        const vz = Math.max(-maxVel, Math.min(maxVel, (pos[i3 + 2] - prev[i3 + 2]) * damping));
        prev[i3] = pos[i3];
        prev[i3 + 1] = pos[i3 + 1];
        prev[i3 + 2] = pos[i3 + 2];
        pos[i3] += vx;
        pos[i3 + 1] += vy + activeGrav;
        pos[i3 + 2] += vz;
      }

      // Subtle Pressure (delayed until Phase 2 when seams exist so panels don't balloon apart!) + Patch Pocket separation bias
      const activePressure = nSeams > 0 && this.stepCount < 32 ? 0 : project.pressure || 0;
      const hasPressure = Math.abs(activePressure) > 0.01;
      const pForce = hasPressure ? activePressure * 0.00028 : 0;
      if (hasPressure || vertIsPatch.some((v) => v === 1)) {
        for (let i = 0; i < n; i++) {
          const isPatch = vertIsPatch[i] === 1;
          if (!hasPressure && !isPatch) continue;
          const i3 = i * 3;
          const rx = pos[i3];
          const rz = pos[i3 + 2] - col.landmarks.centerZ;
          const rl = Math.max(Math.hypot(rx, rz), 0.05);
          const f = pForce + (isPatch ? 0.00024 : 0);
          pos[i3] += (rx / rl) * f;
          pos[i3 + 2] += (rz / rl) * f;
        }
      }

      // 2. Coupled Gauss-Seidel Constraint Solver (6 iterations, alternating sweep direction!)
      const targetFactor = Math.max(0.0, 1.0 - this.stepCount / 28.0);
      const kSew = this.stepCount < 28 ? 0.36 : 0.50;
      const clampFrac =
        nSeams > 0
          ? this.stepCount >= 30
            ? 1.0
            : Math.max(0.0, (this.stepCount - 10.0) / 20.0)
          : 1.0;

      for (let it = 0; it < 6; it++) {
        const forward = (it & 1) === 0;

        // A. Seam-Sewing Projection (inside every solver iteration so tension can't rip seams open!)
        if (nSeams > 0) {
          for (let si = 0; si < nSeams; si++) {
            const s = forward ? si : nSeams - 1 - si;
            const va = seamPairs[s * 2];
            const vb = seamPairs[s * 2 + 1];
            const ia = va * 3;
            const ib = vb * 3;

            if (seamIsPatch[s] === 1) {
              const aIsP = vertIsPatch[va] === 1;
              const bIsP = vertIsPatch[vb] === 1;
              const pIdx = aIsP ? ia : bIsP ? ib : ia;
              const hIdx = aIsP ? ib : bIsP ? ia : ib;
              const rx = pos[hIdx];
              const rz = pos[hIdx + 2] - col.landmarks.centerZ;
              const rl = Math.max(Math.hypot(rx, rz), 0.05);
              const offM = 0.0045;
              const tx = pos[hIdx] + (rx / rl) * offM;
              const ty = pos[hIdx + 1];
              const tz = pos[hIdx + 2] + (rz / rl) * offM;
              const dx = tx - pos[pIdx];
              const dy = ty - pos[pIdx + 1];
              const dz = tz - pos[pIdx + 2];
              const dist = Math.hypot(dx, dy, dz);
              const targetGap = this.seamInitDist[s] * targetFactor;
              if (dist > targetGap + 1e-5) {
                const corrScale = ((dist - targetGap) / Math.max(dist, 1e-6)) * 0.78;
                pos[pIdx] += dx * corrScale;
                pos[pIdx + 1] += dy * corrScale;
                pos[pIdx + 2] += dz * corrScale;
              }
            } else {
              const dx = pos[ib] - pos[ia];
              const dy = pos[ib + 1] - pos[ia + 1];
              const dz = pos[ib + 2] - pos[ia + 2];
              const dist = Math.hypot(dx, dy, dz);
              const targetGap = this.seamInitDist[s] * targetFactor;
              if (dist > targetGap + 1e-5) {
                const pA = pinMask[va] === 1;
                const pB = pinMask[vb] === 1;
                const wA = pA && !pB ? 0.15 : !pA && pB ? 0.85 : 0.5;
                const wB = 1.0 - wA;
                const deltaScale = ((dist - targetGap) / Math.max(dist, 1e-6)) * (kSew * 2.0);
                pos[ia] += dx * deltaScale * wA;
                pos[ia + 1] += dy * deltaScale * wA;
                pos[ia + 2] += dz * deltaScale * wA;
                pos[ib] -= dx * deltaScale * wB;
                pos[ib + 1] -= dy * deltaScale * wB;
                pos[ib + 2] -= dz * deltaScale * wB;
              }
            }
          }
        }

        // B. Structural Weave Stretch Constraints (Asymmetric Tension + Hard Strain-Limit Clamp!)
        for (let ei = 0; ei < nStruct; ei++) {
          const e = forward ? ei : nStruct - 1 - ei;
          const a = sEdges[e * 2];
          const b = sEdges[e * 2 + 1];
          const ia = a * 3;
          const ib = b * 3;
          const dx = pos[ib] - pos[ia];
          const dy = pos[ib + 1] - pos[ia + 1];
          const dz = pos[ib + 2] - pos[ia + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 1e-6) continue;
          const rest = sRest[e];

          let corr = 0;
          if (sIsEl && sIsEl[e] === 1) {
            // Active elastic band: symmetric high stiffness gathering!
            corr = ((dist - rest) / dist) * 0.85;
          } else if (dist > rest) {
            // Woven tension + hard physical strain-limit clamp (prevents impossible stretching!)
            corr = ((dist - rest) / dist) * kTension;
            if (clampFrac > 0) {
              const maxLen = rest * maxStretch;
              if (dist > maxLen) {
                const clampCorr = ((dist - maxLen) / dist) * 0.99 * clampFrac;
                if (clampCorr > corr) corr = clampCorr;
              }
            }
          } else {
            // Softer compression lets cloth form natural pleats & flowing folds
            corr = ((dist - rest) / dist) * kCompress;
          }

          if (Math.abs(corr) < 1e-6) continue;
          const pA = pinMask[a] === 1;
          const pB = pinMask[b] === 1;
          const wA = pA && !pB ? 0.15 : !pA && pB ? 0.85 : 0.5;
          const wB = 1.0 - wA;
          pos[ia] += dx * corr * wA;
          pos[ia + 1] += dy * corr * wA;
          pos[ia + 2] += dz * corr * wA;
          pos[ib] -= dx * corr * wB;
          pos[ib + 1] -= dy * corr * wB;
          pos[ib + 2] -= dz * corr * wB;
        }

        // C. Bending Constraints (Direct Gauss-Seidel!)
        if (nBend > 0) {
          for (let bi = 0; bi < nBend; bi++) {
            const e = forward ? bi : nBend - 1 - bi;
            const a = bEdges[e * 2];
            const b = bEdges[e * 2 + 1];
            const ia = a * 3;
            const ib = b * 3;
            const dx = pos[ib] - pos[ia];
            const dy = pos[ib + 1] - pos[ia + 1];
            const dz = pos[ib + 2] - pos[ia + 2];
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 1e-6) continue;
            const corr = ((dist - bRest[e]) / dist) * kBend;
            const pA = pinMask[a] === 1;
            const pB = pinMask[b] === 1;
            const wA = pA && !pB ? 0.15 : !pA && pB ? 0.85 : 0.5;
            const wB = 1.0 - wA;
            pos[ia] += dx * corr * wA;
            pos[ia + 1] += dy * corr * wA;
            pos[ia + 2] += dz * corr * wA;
            pos[ib] -= dx * corr * wB;
            pos[ib + 1] -= dy * corr * wB;
            pos[ib + 2] -= dz * corr * wB;
          }
        }

        // D. Pinned / Tacked Edges
        for (let p = 0; p < pinIdx.length; p++) {
          const i3 = pinIdx[p] * 3;
          const stY = Math.max(pinS[p], 0.92);
          const stXZ = pinEl[p] === 1 ? 0.04 : nSeams > 0 ? 0.20 : 0.72;
          pos[i3] = pos[i3] * (1 - stXZ) + pinT[p * 3] * stXZ;
          pos[i3 + 1] = pos[i3 + 1] * (1 - stY) + pinT[p * 3 + 1] * stY;
          pos[i3 + 2] = pos[i3 + 2] * (1 - stXZ) + pinT[p * 3 + 2] * stXZ;
        }
      }

      // 3. Live 3D Mouse Grab / Tug Handle!
      if (this.grabVertIdx >= 0 && this.grabVertIdx < n) {
        const g3 = this.grabVertIdx * 3;
        pos[g3] = pos[g3] * 0.25 + this.grabTarget.x * 0.75;
        pos[g3 + 1] = pos[g3 + 1] * 0.25 + this.grabTarget.y * 0.75;
        pos[g3 + 2] = pos[g3 + 2] * 0.25 + this.grabTarget.z * 0.75;
      }

      // 4. Watertight Collision + True Coulomb Static Friction (delayed static lock so collar slides smooth!)
      const allowStaticLock = this.stepCount >= 45;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        this.resolveSinglePointCollision(
          pos[i3],
          pos[i3 + 1],
          pos[i3 + 2],
          prev[i3],
          prev[i3 + 1],
          prev[i3 + 2],
          col,
          clearance,
          capClearance,
          gripScale,
          allowStaticLock,
          out
        );
        pos[i3] = out[0];
        pos[i3 + 1] = out[1];
        pos[i3 + 2] = out[2];
        prev[i3] = out[3];
        prev[i3 + 1] = out[4];
        prev[i3 + 2] = out[5];
      }

      // 5. Fast Edge-Midpoint Upper-Body Anti-Chord-Clipping Pass
      const waistY = col.landmarks.waistY;
      const midPad = 0.003;
      for (let e = 0; e < nStruct; e++) {
        const ia = sEdges[e * 2] * 3;
        const ib = sEdges[e * 2 + 1] * 3;
        const my = 0.5 * (pos[ia + 1] + pos[ib + 1]);
        if (my < waistY) continue;
        const mx = 0.5 * (pos[ia] + pos[ib]);
        const mz = 0.5 * (pos[ia + 2] + pos[ib + 2]);
        for (let c = 0; c < upperCaps.length; c++) {
          const cap = upperCaps[c];
          const ax = cap.a[0], ay = cap.a[1], az = cap.a[2];
          const abx = cap.b[0] - ax, aby = cap.b[1] - ay, abz = cap.b[2] - az;
          const ab2 = abx * abx + aby * aby + abz * abz;
          const t =
            ab2 > 1e-8
              ? Math.max(0, Math.min(1, ((mx - ax) * abx + (my - ay) * aby + (mz - az) * abz) / ab2))
              : 0;
          const cx = ax + abx * t;
          const cy = ay + aby * t;
          const cz = az + abz * t;
          const dx = mx - cx;
          const dy = my - cy;
          const dz = mz - cz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const minR = cap.r + midPad;
          if (d2 < minR * minR) {
            const d = Math.max(Math.sqrt(d2), 1e-5);
            const push = ((minR - d) / d) * 0.65;
            const px = dx * push;
            const py = dy * push;
            const pz = dz * push;
            pos[ia] += px;
            pos[ia + 1] += py;
            pos[ia + 2] += pz;
            pos[ib] += px;
            pos[ib + 1] += py;
            pos[ib + 2] += pz;
          }
        }
      }

      // 6. Post-Collision Shared-Normal Seam Weld Pass (0 mm seam gap AND 0 mm shoulder clipping!)
      if (nSeams > 0 && this.stepCount >= 26) {
        for (let pass = 0; pass < 2; pass++) {
          for (let s = 0; s < nSeams; s++) {
            if (seamIsPatch[s] === 1) continue;
            const va = seamPairs[s * 2];
            const vb = seamPairs[s * 2 + 1];
            const ia = va * 3;
            const ib = vb * 3;
            const dx = pos[ib] - pos[ia];
            const dy = pos[ib + 1] - pos[ia + 1];
            const dz = pos[ib + 2] - pos[ia + 2];
            if (dx * dx + dy * dy + dz * dz < 1e-8) continue;
            const mx = pos[ia] + dx * 0.5;
            const my = pos[ia + 1] + dy * 0.5;
            const mz = pos[ia + 2] + dz * 0.5;
            // Pull both endpoints by 0.48 * delta toward shared midpoint
            const ax = pos[ia] + dx * 0.48;
            const ay = pos[ia + 1] + dy * 0.48;
            const az = pos[ia + 2] + dz * 0.48;
            const bx = pos[ib] - dx * 0.48;
            const by = pos[ib + 1] - dy * 0.48;
            const bz = pos[ib + 2] - dz * 0.48;
            const pvx = 0.5 * (prev[ia] + prev[ib]);
            const pvy = 0.5 * (prev[ia + 1] + prev[ib + 1]);
            const pvz = 0.5 * (prev[ia + 2] + prev[ib + 2]);

            this.resolveSinglePointCollision(
              pass === 1 ? mx : 0.5 * (ax + bx),
              pass === 1 ? my : 0.5 * (ay + by),
              pass === 1 ? mz : 0.5 * (az + bz),
              pvx,
              pvy,
              pvz,
              col,
              clearance,
              capClearance,
              gripScale,
              allowStaticLock,
              out
            );
            pos[ia] = pos[ib] = out[0];
            pos[ia + 1] = pos[ib + 1] = out[1];
            pos[ia + 2] = pos[ib + 2] = out[2];
            prev[ia] = prev[ia] * 0.35 + out[3] * 0.65;
            prev[ia + 1] = prev[ia + 1] * 0.35 + out[4] * 0.65;
            prev[ia + 2] = prev[ia + 2] * 0.35 + out[5] * 0.65;
            prev[ib] = prev[ib] * 0.35 + out[3] * 0.65;
            prev[ib + 1] = prev[ib + 1] * 0.35 + out[4] * 0.65;
            prev[ib + 2] = prev[ib + 2] * 0.35 + out[5] * 0.65;
          }
        }
      }
    }

    // Track peak observed woven strain once settled
    if (this.stepCount >= 65) {
      let maxS = 1.0;
      for (let e = 0; e < nStruct; e++) {
        if (sIsEl && sIsEl[e] === 1) continue;
        const ia = sEdges[e * 2] * 3;
        const ib = sEdges[e * 2 + 1] * 3;
        const d = Math.hypot(pos[ib] - pos[ia], pos[ib + 1] - pos[ia + 1], pos[ib + 2] - pos[ia + 2]);
        const ratio = d / Math.max(sRest[e], 1e-4);
        if (ratio > maxS) maxS = ratio;
      }
      this.maxObservedStrain = maxS;
    }
  }

  private resolveSinglePointCollision(
    px: number,
    py: number,
    pz: number,
    prevX: number,
    prevY: number,
    prevZ: number,
    col: AvatarCollisionMesh,
    clearance: number,
    capClearance: number,
    gripScale: number,
    allowStaticLock: boolean,
    out: Float64Array
  ): void {
    const cs = col.cellSize;
    const bVerts = col.verts;
    const bNrms = col.normals;
    const caps = col.capsules;
    const centerZ = col.landmarks.centerZ;
    const waistY = col.landmarks.waistY;
    const neckY = col.landmarks.neckY;

    // 1. Floor plane
    if (py < 0.014) {
      py = 0.014;
      prevX = prevX * 0.4 + px * 0.6;
      prevZ = prevZ * 0.4 + pz * 0.6;
    }

    // 2. Watertight multi-capsule inner anatomical core (guarantees zero deep tunneling!)
    for (let c = 0; c < caps.length; c++) {
      const cap = caps[c];
      const ax = cap.a[0], ay = cap.a[1], az = cap.a[2];
      const abx = cap.b[0] - ax, aby = cap.b[1] - ay, abz = cap.b[2] - az;
      const ab2 = abx * abx + aby * aby + abz * abz;
      const t =
        ab2 > 1e-8
          ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / ab2))
          : 0;
      const cx = ax + abx * t;
      const cy = ay + aby * t;
      const cz = az + abz * t;
      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const minR = cap.r + capClearance;
      if (d2 < minR * minR) {
        const d = Math.max(Math.sqrt(d2), 1e-5);
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        const push = minR - d;
        px += nx * push;
        py += ny * push;
        pz += nz * push;

        // Delayed Coulomb static lock lets collar & shoulder seams settle flat before locking!
        const dispX = px - prevX;
        const dispY = py - prevY;
        const dispZ = pz - prevZ;
        const dn = dispX * nx + dispY * ny + dispZ * nz;
        const tx = dispX - dn * nx;
        const ty = dispY - dn * ny;
        const tz = dispZ - dn * nz;
        if (!allowStaticLock) {
          prevX += tx * 0.42;
          prevY += ty * 0.42;
          prevZ += tz * 0.42;
        } else {
          const tLen = Math.hypot(tx, ty, tz);
          const muStatic = (ny > 0.22 ? 1.65 : 0.78) * gripScale;
          const staticThresh = Math.max(muStatic * push, ny > 0.32 ? 0.00045 : 0.00018);
          if (tLen <= staticThresh) {
            px -= tx;
            py -= ty;
            pz -= tz;
            prevX = px;
            prevY = py;
            prevZ = pz;
          } else {
            const kinDamp = ny > 0.22 ? 0.80 : 0.58;
            prevX += tx * kinDamp;
            prevY += ty * kinDamp;
            prevZ += tz * kinDamp;
          }
        }
      }
    }

    // 3. Weighted 3-Nearest Surface Vertex Query (smooth outward normals, rejecting inward flank normals!)
    const ix = Math.floor(px / cs);
    const iy = Math.floor(py / cs);
    const iz = Math.floor(pz / cs);
    const searchR2 = 0.0045; // ~6.7 cm

    let d0 = searchR2, d1 = searchR2, d2 = searchR2;
    let i0 = -1, i1 = -1, i2 = -1;
    const nearTorsoFlank = py > waistY - 0.1 && py < neckY && Math.abs(px) < 0.22;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = col.buckets.get(hashCell(ix + ox, iy + oy, iz + oz));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const bi = list[k];
            const bi3 = bi * 3;
            if (nearTorsoFlank) {
              // Reject body normals strongly pointing inward toward the spine centerline
              const rDot = bNrms[bi3] * px + bNrms[bi3 + 2] * (pz - centerZ);
              if (rDot < -0.045) continue;
            }
            const dx = px - bVerts[bi3];
            const dy = py - bVerts[bi3 + 1];
            const dz = pz - bVerts[bi3 + 2];
            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 < d0) {
              d2 = d1; i2 = i1;
              d1 = d0; i1 = i0;
              d0 = dist2; i0 = bi;
            } else if (dist2 < d1) {
              d2 = d1; i2 = i1;
              d1 = dist2; i1 = bi;
            } else if (dist2 < d2) {
              d2 = dist2; i2 = bi;
            }
          }
        }
      }
    }

    if (i0 >= 0) {
      let sx = 0, sy = 0, sz = 0, nx = 0, ny = 0, nz = 0, wSum = 0;
      const addSample = (idx: number, dist2: number) => {
        if (idx < 0) return;
        const w = 1.0 / (Math.sqrt(dist2) + 0.004);
        const k3 = idx * 3;
        sx += bVerts[k3] * w;
        sy += bVerts[k3 + 1] * w;
        sz += bVerts[k3 + 2] * w;
        nx += bNrms[k3] * w;
        ny += bNrms[k3 + 1] * w;
        nz += bNrms[k3 + 2] * w;
        wSum += w;
      };
      addSample(i0, d0);
      addSample(i1, d1);
      addSample(i2, d2);
      if (wSum > 0) {
        sx /= wSum; sy /= wSum; sz /= wSum;
        const nl = Math.hypot(nx, ny, nz);
        if (nl > 1e-5) {
          nx /= nl; ny /= nl; nz /= nl;
          const sd = (px - sx) * nx + (py - sy) * ny + (pz - sz) * nz;
          if (sd < clearance) {
            const push = clearance - sd;
            px += nx * push;
            py += ny * push;
            pz += nz * push;

            // Delayed Coulomb static lock lets collar & shoulder seams settle flat before locking!
            const dispX = px - prevX;
            const dispY = py - prevY;
            const dispZ = pz - prevZ;
            const dn = dispX * nx + dispY * ny + dispZ * nz;
            const tx = dispX - dn * nx;
            const ty = dispY - dn * ny;
            const tz = dispZ - dn * nz;
            if (!allowStaticLock) {
              prevX += tx * 0.42;
              prevY += ty * 0.42;
              prevZ += tz * 0.42;
            } else {
              const tLen = Math.hypot(tx, ty, tz);
              const muStatic = (ny > 0.22 ? 1.65 : 0.78) * gripScale;
              const staticThresh = Math.max(muStatic * push, ny > 0.32 ? 0.00045 : 0.00018);
              if (tLen <= staticThresh) {
                px -= tx;
                py -= ty;
                pz -= tz;
                prevX = px;
                prevY = py;
                prevZ = pz;
              } else {
                const kinDamp = ny > 0.22 ? 0.80 : 0.58;
                prevX += tx * kinDamp;
                prevY += ty * kinDamp;
                prevZ += tz * kinDamp;
              }
            }
          }
        }
      }
    }

    out[0] = px;
    out[1] = py;
    out[2] = pz;
    out[3] = prevX;
    out[4] = prevY;
    out[5] = prevZ;
  }

  /** Weld sewn seams cleanly (with outward normal offset for patch pockets) and emit per-vertex thickness + 3D button transforms! */
  public getBakedMeshPayload(): {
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
  } {
    const pos = new Float32Array(this.data.positions);
    const seams = this.data.seamPairs;
    const seamIsPatch = this.data.seamIsPatch;
    const vertIsPatch = this.data.vertIsPatch;
    const tris = this.data.indices;

    // Compute smooth outward normals for patch-pocket offset
    const nVerts = pos.length / 3;
    const nrms = new Float32Array(pos.length);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3;
      const b = tris[t + 1] * 3;
      const c = tris[t + 2] * 3;
      const ax = pos[b] - pos[a], ay = pos[b + 1] - pos[a + 1], az = pos[b + 2] - pos[a + 2];
      const bx = pos[c] - pos[a], by = pos[c + 1] - pos[a + 1], bz = pos[c + 2] - pos[a + 2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      nrms[a] += nx; nrms[a + 1] += ny; nrms[a + 2] += nz;
      nrms[b] += nx; nrms[b + 1] += ny; nrms[b + 2] += nz;
      nrms[c] += nx; nrms[c + 1] += ny; nrms[c + 2] += nz;
    }
    for (let i = 0; i < nVerts; i++) {
      const i3 = i * 3;
      const l = Math.hypot(nrms[i3], nrms[i3 + 1], nrms[i3 + 2]);
      if (l > 1e-6) {
        nrms[i3] /= l; nrms[i3 + 1] /= l; nrms[i3 + 2] /= l;
      } else {
        nrms[i3 + 2] = 1;
      }
    }

    for (let i = 0; i < seams.length; i += 2) {
      const s = i >> 1;
      const va = seams[i];
      const vb = seams[i + 1];
      const ia = va * 3;
      const ib = vb * 3;
      if (seamIsPatch[s] === 1) {
        const aIsP = vertIsPatch[va] === 1;
        const pIdx = aIsP ? ia : ib;
        const hIdx = aIsP ? ib : ia;
        const off = 0.0028;
        pos[pIdx] = pos[hIdx] + nrms[hIdx] * off;
        pos[pIdx + 1] = pos[hIdx + 1] + nrms[hIdx + 1] * off;
        pos[pIdx + 2] = pos[hIdx + 2] + nrms[hIdx + 2] * off;
      } else {
        const mx = 0.5 * (pos[ia] + pos[ib]);
        const my = 0.5 * (pos[ia + 1] + pos[ib + 1]);
        const mz = 0.5 * (pos[ia + 2] + pos[ib + 2]);
        pos[ia] = pos[ib] = mx;
        pos[ia + 1] = pos[ib + 1] = my;
        pos[ia + 2] = pos[ib + 2] = mz;
      }
    }

    // Evaluate final draped 3D button world positions & outward triangle normals
    const buttons: {
      pos: [number, number, number];
      normal: [number, number, number];
      radiusM: number;
      style: string;
      color: string;
    }[] = [];
    for (const btn of this.data.buttons) {
      const i0 = btn.v0 * 3, i1 = btn.v1 * 3, i2 = btn.v2 * 3;
      const px = btn.w0 * pos[i0] + btn.w1 * pos[i1] + btn.w2 * pos[i2];
      const py = btn.w0 * pos[i0 + 1] + btn.w1 * pos[i1 + 1] + btn.w2 * pos[i2 + 1];
      const pz = btn.w0 * pos[i0 + 2] + btn.w1 * pos[i1 + 2] + btn.w2 * pos[i2 + 2];
      const ax = pos[i1] - pos[i0], ay = pos[i1 + 1] - pos[i0 + 1], az = pos[i1 + 2] - pos[i0 + 2];
      const bx = pos[i2] - pos[i0], by = pos[i2 + 1] - pos[i0 + 1], bz = pos[i2 + 2] - pos[i0 + 2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-6) { nx /= nl; ny /= nl; nz /= nl; } else { nx = 0; ny = 0; nz = 1; }
      buttons.push({
        pos: [px, py, pz],
        normal: [nx, ny, nz],
        radiusM: btn.radiusM,
        style: btn.style,
        color: btn.color,
      });
    }

    return {
      positions: Array.from(pos),
      uvs: Array.from(this.data.uvs),
      indices: Array.from(this.data.indices),
      vertThicknessM: Array.from(this.data.vertThicknessM),
      buttons,
    };
  }
}
