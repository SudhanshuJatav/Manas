import * as THREE from 'three';
import {
  FABRIC_SIM_PRESETS,
  type AvatarLandmarks,
  type BuiltClothSimData,
  type ClothPatternProject,
} from './patternMesher';

/**
 * Spatial Hash Grid + Anatomical Capsule Inner Core built directly from the loaded 3D Avatar's
 * morphed Body mesh! Gives rock-solid real-time 60 FPS collision so sewn cloth panels wrap cleanly
 * around shoulders, chest, waist, hips, and arms without ever tunneling inside the avatar.
 */
export interface AvatarCollisionMesh {
  cellSize: number;
  buckets: Map<number, number[]>;
  verts: Float32Array; // M * 3
  normals: Float32Array; // M * 3
  capsules: { a: [number, number, number]; b: [number, number, number]; r: number }[];
  landmarks: AvatarLandmarks;
}

function hashCell(ix: number, iy: number, iz: number): number {
  return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
}

/**
 * Extract exact body mesh vertices, outward normals, anatomical inner capsules, and landmarks
 * directly from the live Three.js character group!
 */
export function buildAvatarCollisionFromThreeGroup(
  root: THREE.Object3D,
  activeSlot: 'top' | 'bottom' | 'drape' = 'top'
): AvatarCollisionMesh {
  root.updateMatrixWorld(true);
  const posList: number[] = [];
  const nrmList: number[] = [];

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  // Extract Body skin mesh PLUS underlying pants when sewing tops/drapes so long kurtas/aprons never clip trousers!
  let colMeshes: THREE.Mesh[] = [];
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
      if (isBody || isBottom || isTopUnder) {
        colMeshes.push(m);
      }
    }
  });
  if (colMeshes.length === 0) {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) colMeshes.push(m);
    });
  }

  for (const m of colMeshes) {
    const geo = m.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const nrmAttr = geo.attributes.normal;
    normalMat.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < posAttr.count; i++) {
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
      nTmp.fromBufferAttribute(nrmAttr, i).applyMatrix3(normalMat).normalize();
      posList.push(vTmp.x, vTmp.y, vTmp.z);
      nrmList.push(nTmp.x, nTmp.y, nTmp.z);
    }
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

  // Measure body cross-section radii at chest, waist, hips
  const measureRing = (yTarget: number, maxX: number) => {
    let rx = 0.14;
    let zMin = Infinity;
    let zMax = -Infinity;
    let cnt = 0;
    for (let i = 0; i < vCount; i++) {
      const y = verts[i * 3 + 1];
      const x = Math.abs(verts[i * 3]);
      if (Math.abs(y - yTarget) < 0.045 && x < maxX) {
        if (x > rx) rx = x;
        const z = verts[i * 3 + 2];
        if (z < zMin) zMin = z;
        if (z > zMax) zMax = z;
        cnt++;
      }
    }
    if (cnt < 10) return { rx: 0.16, rz: 0.11, zc: 0 };
    return { rx: Math.min(rx, 0.25), rz: Math.max(0.085, 0.5 * (zMax - zMin)), zc: 0.5 * (zMin + zMax) };
  };

  const cRing = measureRing(chest[1], 0.24);
  const wRing = measureRing(waistY, 0.22);
  const hRing = measureRing(hips[1], 0.25);

  const landmarks: AvatarLandmarks = {
    shoulderY,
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

  // Inner solid anatomical capsules (incl. solid collarbone/trapezius bridge so shoulder seams seat cleanly!)
  const capsules = [
    // Torso core
    { a: [0, hips[1] - 0.02, hRing.zc] as [number, number, number], b: [0, chest[1] + 0.05, cRing.zc] as [number, number, number], r: Math.min(wRing.rx, wRing.rz) * 0.92 },
    // Trapezius / Collarbone shoulder ridge (keeps stitched shoulder seams anchored on top of shoulders!)
    { a: [0, neck[1] - 0.025, neck[2]] as [number, number, number], b: [shL[0] * 0.88, shL[1] + 0.025, shL[2]] as [number, number, number], r: 0.056 },
    { a: [0, neck[1] - 0.025, neck[2]] as [number, number, number], b: [shR[0] * 0.88, shR[1] + 0.025, shR[2]] as [number, number, number], r: 0.056 },
    // Left & Right chest / shoulder domes
    { a: [0.06, chest[1] + 0.02, cRing.zc] as [number, number, number], b: [shL[0] * 0.88, shL[1] + 0.01, shL[2]] as [number, number, number], r: 0.070 },
    { a: [-0.06, chest[1] + 0.02, cRing.zc] as [number, number, number], b: [shR[0] * 0.88, shR[1] + 0.01, shR[2]] as [number, number, number], r: 0.070 },
    // Neck
    { a: neck, b: head, r: 0.055 },
    // Arms
    { a: shL, b: elL, r: 0.044 },
    { a: elL, b: haL, r: 0.034 },
    { a: shR, b: elR, r: 0.044 },
    { a: elR, b: haR, r: 0.034 },
    // Legs
    { a: hipL, b: knL, r: 0.066 },
    { a: knL, b: anL, r: 0.046 },
    { a: hipR, b: knR, r: 0.066 },
    { a: knR, b: anR, r: 0.046 },
  ];

  return { cellSize, buckets, verts, normals, capsules, landmarks };
}

/**
 * Real-Time 60 FPS XPBD Cloth Sewing & Draping Engine (Marvelous Designer-style live solver!).
 * Supports:
 * - Progressive seam-sewing springs pulling 2D flat panels cleanly around the 3D avatar
 * - Inextensible woven stretch constraints + fabric-specific hinge bend constraints
 * - Pressure / puffiness along face normals
 * - Real-time mouse 3D grab & tug on live cloth!
 * - Avatar spatial-hash surface collision + inner capsule anti-tunneling
 */
export class LiveClothSimulator3D {
  public data: BuiltClothSimData;
  public prevPositions: Float32Array;
  public invDegStruct: Float32Array;
  public invDegBend: Float32Array;
  public seamInitDist: Float32Array;
  public corr: Float32Array;
  public stepCount = 0;

  // Interactive 3D Mouse Grab / Tug pin!
  public grabVertIdx: number = -1;
  public grabTarget = new THREE.Vector3();

  constructor(data: BuiltClothSimData) {
    this.data = data;
    const n = data.positions.length / 3;
    this.prevPositions = new Float32Array(data.positions);
    this.corr = new Float32Array(data.positions.length);

    this.invDegStruct = new Float32Array(n).fill(1);
    const degS = new Float32Array(n);
    for (let i = 0; i < data.structEdges.length; i += 2) {
      degS[data.structEdges[i]] += 1;
      degS[data.structEdges[i + 1]] += 1;
    }
    for (let i = 0; i < n; i++) this.invDegStruct[i] = 1 / Math.max(degS[i], 1);

    this.invDegBend = new Float32Array(n).fill(1);
    const degB = new Float32Array(n);
    for (let i = 0; i < data.bendEdges.length; i += 2) {
      degB[data.bendEdges[i]] += 1;
      degB[data.bendEdges[i + 1]] += 1;
    }
    for (let i = 0; i < n; i++) this.invDegBend[i] = 1 / Math.max(degB[i], 1);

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
    // Restore elastic edges back to drafted 2D rest lengths
    const elIdx = this.data.elasticStructIdx;
    const elInit = this.data.elasticInitLen;
    for (let k = 0; k < elIdx.length; k++) {
      this.data.structRest[elIdx[k]] = elInit[k];
    }
    this.stepCount = 0;
    this.grabVertIdx = -1;
  }

  public step(project: ClothPatternProject, col: AvatarCollisionMesh, substeps = 2): void {
    const pos = this.data.positions;
    const prev = this.prevPositions;
    const n = pos.length / 3;
    if (n === 0) return;

    const fabric = FABRIC_SIM_PRESETS[project.fabric] || FABRIC_SIM_PRESETS.cotton;
    const dt = 0.011;
    const gravY = -2.65 * fabric.gravityScale * (project.gravity ?? 1.0);
    const damping = fabric.damping;
    const kStretch = Math.min(0.96, Math.max(0.78, fabric.stretchStiffness)) * 0.65;
    const kBend = Math.min(0.92, Math.max(0.02, fabric.bendStiffness * (project.bendMultiplier ?? 1.0))) * 0.42;
    const clearance = 0.012;

    const sEdges = this.data.structEdges;
    const sRest = this.data.structRest;
    const bEdges = this.data.bendEdges;
    const bRest = this.data.bendRest;
    const seamPairs = this.data.seamPairs;
    const seamIsPatch = this.data.seamIsPatch;
    const vertIsPatch = this.data.vertIsPatch;
    const elIdx = this.data.elasticStructIdx;
    const elInit = this.data.elasticInitLen;
    const elTarget = this.data.elasticTargetLen;
    const nSeams = seamPairs.length / 2;

    for (let sub = 0; sub < substeps; sub++) {
      this.stepCount += 1;

      // Smoothly ramp elastic edges (waistbands, cuffs, gathering!) from drafted length -> target elastic ratio
      if (elIdx.length > 0) {
        const elT = Math.min(1.0, this.stepCount / 55.0);
        for (let k = 0; k < elIdx.length; k++) {
          sRest[elIdx[k]] = elInit[k] + (elTarget[k] - elInit[k]) * elT;
        }
      }

      // 1. Verlet Integration + Gravity (gentle initial ramp so shoulder/side seams zip cleanly before full gravity!)
      const sewRamp = Math.min(1.0, this.stepCount / 75.0);
      const activeGrav = gravY * (0.06 + 0.94 * sewRamp) * dt * dt;

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const vx = (pos[i3] - prev[i3]) * damping;
        const vy = (pos[i3 + 1] - prev[i3 + 1]) * damping;
        const vz = (pos[i3 + 2] - prev[i3 + 2]) * damping;
        prev[i3] = pos[i3];
        prev[i3 + 1] = pos[i3 + 1];
        prev[i3 + 2] = pos[i3 + 2];
        pos[i3] += Math.max(-0.022, Math.min(0.022, vx));
        pos[i3 + 1] += Math.max(-0.022, Math.min(0.022, vy)) + activeGrav;
        pos[i3 + 2] += Math.max(-0.022, Math.min(0.022, vz));
      }

      // Optional subtle Pressure (puffiness outward from avatar center) + patch-pocket outward separation bias
      const hasPressure = Math.abs(project.pressure) > 0.01;
      const pForce = hasPressure ? project.pressure * 0.00045 : 0;
      for (let i = 0; i < n; i++) {
        const isPatch = vertIsPatch[i] === 1;
        if (!hasPressure && !isPatch) continue;
        const i3 = i * 3;
        const rx = pos[i3];
        const rz = pos[i3 + 2] - col.landmarks.centerZ;
        const rl = Math.max(Math.hypot(rx, rz), 0.05);
        const f = pForce + (isPatch ? 0.00032 : 0);
        pos[i3] += (rx / rl) * f;
        pos[i3 + 2] += (rz / rl) * f;
      }

      // 2. Progressive Seam-Sewing Constraints (2 passes; patch pocket seams keep pocket seated cleanly in front of host!)
      if (nSeams > 0) {
        const targetFactor = Math.max(0.0, 1.0 - this.stepCount / 60.0);
        const kSew = this.stepCount < 60 ? 0.34 : 0.48;
        for (let pass = 0; pass < 2; pass++) {
          for (let s = 0; s < nSeams; s++) {
            const va = seamPairs[s * 2];
            const vb = seamPairs[s * 2 + 1];
            const ia = va * 3;
            const ib = vb * 3;
            const isPatchS = seamIsPatch[s] === 1;

            if (isPatchS) {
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
                const corrScale = ((dist - targetGap) / Math.max(dist, 1e-6)) * Math.min(0.82, kSew * 1.65);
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
                const corrScale = ((dist - targetGap) / Math.max(dist, 1e-6)) * kSew;
                const cx = dx * corrScale;
                const cy = dy * corrScale;
                const cz = dz * corrScale;
                pos[ia] += cx;
                pos[ia + 1] += cy;
                pos[ia + 2] += cz;
                pos[ib] -= cx;
                pos[ib + 1] -= cy;
                pos[ib + 2] -= cz;
              }
            }
          }
        }
      }

      // 3. Structural Weave Stretch Constraints (4 iterations for inextensible woven cloth!)
      const nStruct = sRest.length;
      for (let it = 0; it < 4; it++) {
        this.corr.fill(0);
        for (let e = 0; e < nStruct; e++) {
          const a = sEdges[e * 2];
          const b = sEdges[e * 2 + 1];
          const ia = a * 3;
          const ib = b * 3;
          const dx = pos[ib] - pos[ia];
          const dy = pos[ib + 1] - pos[ia + 1];
          const dz = pos[ib + 2] - pos[ia + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 1e-6) continue;
          const err = ((dist - sRest[e]) / dist) * kStretch;
          const cx = dx * err;
          const cy = dy * err;
          const cz = dz * err;
          this.corr[ia] += cx;
          this.corr[ia + 1] += cy;
          this.corr[ia + 2] += cz;
          this.corr[ib] -= cx;
          this.corr[ib + 1] -= cy;
          this.corr[ib + 2] -= cz;
        }
        for (let i = 0; i < n; i++) {
          const w = this.invDegStruct[i] * 1.45;
          const i3 = i * 3;
          pos[i3] += this.corr[i3] * w;
          pos[i3 + 1] += this.corr[i3 + 1] * w;
          pos[i3 + 2] += this.corr[i3 + 2] * w;
        }
      }

      // 4. Bending Constraints (Silk flows softly, Denim holds crisp creases!)
      const nBend = bRest.length;
      if (nBend > 0) {
        this.corr.fill(0);
        for (let e = 0; e < nBend; e++) {
          const a = bEdges[e * 2];
          const b = bEdges[e * 2 + 1];
          const ia = a * 3;
          const ib = b * 3;
          const dx = pos[ib] - pos[ia];
          const dy = pos[ib + 1] - pos[ia + 1];
          const dz = pos[ib + 2] - pos[ia + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 1e-6) continue;
          const err = ((dist - bRest[e]) / dist) * kBend;
          const cx = dx * err;
          const cy = dy * err;
          const cz = dz * err;
          this.corr[ia] += cx;
          this.corr[ia + 1] += cy;
          this.corr[ia + 2] += cz;
          this.corr[ib] -= cx;
          this.corr[ib + 1] -= cy;
          this.corr[ib + 2] -= cz;
        }
        for (let i = 0; i < n; i++) {
          const w = this.invDegBend[i] * 1.25;
          const i3 = i * 3;
          pos[i3] += this.corr[i3] * w;
          pos[i3 + 1] += this.corr[i3 + 1] * w;
          pos[i3 + 2] += this.corr[i3 + 2] * w;
        }
      }

      // 5. Pinned / Tacked Edges (hold vertical height strongly while relaxing XZ smoothly on elastic waistbands!)
      const pinIdx = this.data.pinIndices;
      const pinT = this.data.pinTargets;
      const pinS = this.data.pinStrengths;
      const pinEl = this.data.pinIsElastic;
      for (let p = 0; p < pinIdx.length; p++) {
        const i3 = pinIdx[p] * 3;
        const stY = pinS[p];
        const stXZ = pinEl[p] === 1 ? 0.03 : nSeams > 0 ? stY * 0.14 : stY * 0.65;
        pos[i3] = pos[i3] * (1 - stXZ) + pinT[p * 3] * stXZ;
        pos[i3 + 1] = pos[i3 + 1] * (1 - stY) + pinT[p * 3 + 1] * stY;
        pos[i3 + 2] = pos[i3 + 2] * (1 - stXZ) + pinT[p * 3 + 2] * stXZ;
      }

      // 6. Live 3D Mouse Grab / Tug Handle!
      if (this.grabVertIdx >= 0 && this.grabVertIdx < n) {
        const g3 = this.grabVertIdx * 3;
        pos[g3] = pos[g3] * 0.25 + this.grabTarget.x * 0.75;
        pos[g3 + 1] = pos[g3 + 1] * 0.25 + this.grabTarget.y * 0.75;
        pos[g3 + 2] = pos[g3 + 2] * 0.25 + this.grabTarget.z * 0.75;
      }

      // 7. Avatar Collision Resolution (Inner Capsules + Exact Body/Underlayer Spatial Hash + Floor)
      this.resolveBodyCollision(pos, prev, col, clearance);
    }
  }

  private resolveBodyCollision(
    pos: Float32Array,
    prev: Float32Array,
    col: AvatarCollisionMesh,
    clearance: number
  ): void {
    const n = pos.length / 3;
    const cs = col.cellSize;
    const bVerts = col.verts;
    const bNrms = col.normals;
    const caps = col.capsules;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      let px = pos[i3];
      let py = pos[i3 + 1];
      let pz = pos[i3 + 2];

      // Floor plane
      if (py < 0.012) {
        py = 0.012;
        prev[i3] = prev[i3] * 0.5 + px * 0.5;
        prev[i3 + 2] = prev[i3 + 2] * 0.5 + pz * 0.5;
      }

      // A. Fast inner anatomical capsules (guarantees zero deep tunneling!)
      for (let c = 0; c < caps.length; c++) {
        const cap = caps[c];
        const ax = cap.a[0], ay = cap.a[1], az = cap.a[2];
        const abx = cap.b[0] - ax, aby = cap.b[1] - ay, abz = cap.b[2] - az;
        const ab2 = abx * abx + aby * aby + abz * abz;
        const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / Math.max(ab2, 1e-6)));
        const cx = ax + abx * t;
        const cy = ay + aby * t;
        const cz = az + abz * t;
        const dx = px - cx;
        const dy = py - cy;
        const dz = pz - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        const minR = cap.r + clearance;
        if (d2 < minR * minR) {
          const d = Math.max(Math.sqrt(d2), 1e-5);
          const push = (minR - d) / d;
          px += dx * push;
          py += dy * push;
          pz += dz * push;
          // Strong static friction on upward-facing shoulder/clavicle ridges!
          const nyCap = dy / d;
          const fric = nyCap > 0.25 ? 0.86 : 0.65;
          prev[i3] = prev[i3] * (1 - fric) + px * fric;
          prev[i3 + 1] = prev[i3 + 1] * (1 - fric) + py * fric;
          prev[i3 + 2] = prev[i3 + 2] * (1 - fric) + pz * fric;
        }
      }

      // B. Exact morphed body + underlayer surface spatial-hash push-out
      const ix = Math.floor(px / cs);
      const iy = Math.floor(py / cs);
      const iz = Math.floor(pz / cs);
      let bestDist2 = 0.0055; // ~7.4cm search radius
      let bestIdx = -1;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let oz = -1; oz <= 1; oz++) {
            const list = col.buckets.get(hashCell(ix + ox, iy + oy, iz + oz));
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const bi = list[k];
              const bi3 = bi * 3;
              const dx = px - bVerts[bi3];
              const dy = py - bVerts[bi3 + 1];
              const dz = pz - bVerts[bi3 + 2];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < bestDist2) {
                bestDist2 = d2;
                bestIdx = bi;
              }
            }
          }
        }
      }

      if (bestIdx >= 0) {
        const bi3 = bestIdx * 3;
        const nx = bNrms[bi3];
        const ny = bNrms[bi3 + 1];
        const nz = bNrms[bi3 + 2];
        const sd = (px - bVerts[bi3]) * nx + (py - bVerts[bi3 + 1]) * ny + (pz - bVerts[bi3 + 2]) * nz;
        if (sd < clearance) {
          const push = clearance - sd;
          px += nx * push;
          py += ny * push;
          pz += nz * push;
          // Strong fabric-on-skin static friction on shoulders/clavicles so garments stay anchored!
          const fric = ny > 0.25 ? 0.88 : 0.68;
          prev[i3] = prev[i3] * (1 - fric) + px * fric;
          prev[i3 + 1] = prev[i3 + 1] * (1 - fric) + py * fric;
          prev[i3 + 2] = prev[i3 + 2] * (1 - fric) + pz * fric;
        }
      }

      pos[i3] = px;
      pos[i3 + 1] = py;
      pos[i3 + 2] = pz;
    }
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
