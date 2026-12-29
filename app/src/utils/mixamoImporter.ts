import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BoneKeyframe, BoneTrack, CustomAnimationClip } from '../types';

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

// Comprehensive Mixamo / Blender / Godot bone name normalization map -> Manas canonical Godot Humanoid names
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
  // All 30 finger bones!
  lefthandthumb1: 'LeftThumbMetacarpal',
  leftthumbmetacarpal: 'LeftThumbMetacarpal',
  lefthandthumb2: 'LeftThumbProximal',
  leftthumbproximal: 'LeftThumbProximal',
  lefthandthumb3: 'LeftThumbDistal',
  leftthumbdistal: 'LeftThumbDistal',
  lefthandindex1: 'LeftIndexProximal',
  leftindexproximal: 'LeftIndexProximal',
  lefthandindex2: 'LeftIndexIntermediate',
  leftindexintermediate: 'LeftIndexIntermediate',
  lefthandindex3: 'LeftIndexDistal',
  leftindexdistal: 'LeftIndexDistal',
  lefthandmiddle1: 'LeftMiddleProximal',
  leftmiddleproximal: 'LeftMiddleProximal',
  lefthandmiddle2: 'LeftMiddleIntermediate',
  leftmiddleintermediate: 'LeftMiddleIntermediate',
  lefthandmiddle3: 'LeftMiddleDistal',
  leftmiddledistal: 'LeftMiddleDistal',
  lefthandring1: 'LeftRingProximal',
  leftringproximal: 'LeftRingProximal',
  lefthandring2: 'LeftRingIntermediate',
  leftringintermediate: 'LeftRingIntermediate',
  lefthandring3: 'LeftRingDistal',
  leftringdistal: 'LeftRingDistal',
  lefthandpinky1: 'LeftLittleProximal',
  leftlittleproximal: 'LeftLittleProximal',
  lefthandpinky2: 'LeftLittleIntermediate',
  leftlittleintermediate: 'LeftLittleIntermediate',
  lefthandpinky3: 'LeftLittleDistal',
  leftlittledistal: 'LeftLittleDistal',
  righthandthumb1: 'RightThumbMetacarpal',
  rightthumbmetacarpal: 'RightThumbMetacarpal',
  righthandthumb2: 'RightThumbProximal',
  rightthumbproximal: 'RightThumbProximal',
  righthandthumb3: 'RightThumbDistal',
  rightthumbdistal: 'RightThumbDistal',
  righthandindex1: 'RightIndexProximal',
  rightindexproximal: 'RightIndexProximal',
  righthandindex2: 'RightIndexIntermediate',
  rightindexintermediate: 'RightIndexIntermediate',
  righthandindex3: 'RightIndexDistal',
  rightindexdistal: 'RightIndexDistal',
  righthandmiddle1: 'RightMiddleProximal',
  rightmiddleproximal: 'RightMiddleProximal',
  righthandmiddle2: 'RightMiddleIntermediate',
  rightmiddleintermediate: 'RightMiddleIntermediate',
  righthandmiddle3: 'RightMiddleDistal',
  rightmiddledistal: 'RightMiddleDistal',
  righthandring1: 'RightRingProximal',
  rightringproximal: 'RightRingProximal',
  righthandring2: 'RightRingIntermediate',
  rightringintermediate: 'RightRingIntermediate',
  righthandring3: 'RightRingDistal',
  rightringdistal: 'RightRingDistal',
  righthandpinky1: 'RightLittleProximal',
  rightlittleproximal: 'RightLittleProximal',
  righthandpinky2: 'RightLittleIntermediate',
  rightlittleintermediate: 'RightLittleIntermediate',
  righthandpinky3: 'RightLittleDistal',
  rightlittledistal: 'RightLittleDistal',
};

function mapBoneName(rawTrackName: string): { bone: string; prop: 'quaternion' | 'position' } | null {
  const dotIdx = rawTrackName.lastIndexOf('.');
  if (dotIdx < 0) return null;
  const prop = rawTrackName.slice(dotIdx + 1);
  if (prop !== 'quaternion' && prop !== 'position') return null;
  let b = rawTrackName.slice(0, dotIdx);
  // Strip hierarchy paths / mixamorig prefixes (e.g. "Armature/mixamorig1:LeftArm")
  if (b.includes('/')) b = b.slice(b.lastIndexOf('/') + 1);
  if (b.includes('|')) b = b.slice(b.lastIndexOf('|') + 1);
  b = b.replace(/^mixamorig\d*[:_]?/i, '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
  const canonical = MIXAMO_TO_CANONICAL[b];
  if (!canonical) return null;
  return { bone: canonical, prop };
}

function sampleQuaternionTrack(track: THREE.KeyframeTrack, t: number, outQ: THREE.Quaternion) {
  const times = track.times;
  const vals = track.values;
  if (times.length === 0) {
    outQ.identity();
    return;
  }
  if (t <= times[0] || times.length === 1) {
    outQ.set(vals[0], vals[1], vals[2], vals[3]).normalize();
    return;
  }
  const last = times.length - 1;
  if (t >= times[last]) {
    const o = last * 4;
    outQ.set(vals[o], vals[o + 1], vals[o + 2], vals[o + 3]).normalize();
    return;
  }
  // Binary search
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const u = (t - times[lo]) / Math.max(times[hi] - times[lo], 1e-6);
  const o0 = lo * 4;
  const o1 = hi * 4;
  const q0 = new THREE.Quaternion(vals[o0], vals[o0 + 1], vals[o0 + 2], vals[o0 + 3]).normalize();
  const q1 = new THREE.Quaternion(vals[o1], vals[o1 + 1], vals[o1 + 2], vals[o1 + 3]).normalize();
  outQ.copy(q0).slerp(q1, u);
}

function sampleVectorTrack(track: THREE.KeyframeTrack, t: number, outV: THREE.Vector3) {
  const times = track.times;
  const vals = track.values;
  if (times.length === 0) {
    outV.set(0, 0, 0);
    return;
  }
  if (t <= times[0] || times.length === 1) {
    outV.set(vals[0], vals[1], vals[2]);
    return;
  }
  const last = times.length - 1;
  if (t >= times[last]) {
    const o = last * 3;
    outV.set(vals[o], vals[o + 1], vals[o + 2]);
    return;
  }
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const u = (t - times[lo]) / Math.max(times[hi] - times[lo], 1e-6);
  const o0 = lo * 3;
  const o1 = hi * 3;
  outV.set(
    vals[o0] + (vals[o1] - vals[o0]) * u,
    vals[o0 + 1] + (vals[o1 + 1] - vals[o0 + 1]) * u,
    vals[o0 + 2] + (vals[o1 + 2] - vals[o0 + 2]) * u
  );
}

/**
 * Import ANY Mixamo animation file (`.fbx`, `.glb`, or `.gltf`) straight into Manas!
 * Automatically remaps Mixamo bone names (including all 30 finger bones!), retargets Mixamo T-Pose arms
 * cleanly onto Manas's A-Pose rig, and returns a reusable `CustomAnimationClip` ready for playback & Godot export!
 */
export async function importMixamoAnimationFile(file: File): Promise<CustomAnimationClip> {
  const buf = await file.arrayBuffer();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Mixamo_Anim';

  let clip: THREE.AnimationClip | null = null;
  let isFbx = false;

  if (ext === 'fbx') {
    isFbx = true;
    const loader = new FBXLoader();
    const group = loader.parse(buf, '');
    if (group.animations && group.animations.length > 0) {
      clip = group.animations[0];
    }
  } else if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    clip = await new Promise<THREE.AnimationClip | null>((resolve, reject) => {
      loader.parse(
        buf,
        '',
        (gltf) => resolve(gltf.animations && gltf.animations.length > 0 ? gltf.animations[0] : null),
        (err) => reject(err)
      );
    });
  } else {
    throw new Error('Please choose a Mixamo .fbx, .glb, or .gltf animation file.');
  }

  if (!clip || !clip.tracks.length) {
    throw new Error('No animation tracks found inside this file.');
  }

  const duration = Math.max(0.2, Math.min(30.0, Math.round(clip.duration * 100) / 100));
  const fps = 20;
  const nSamples = Math.max(2, Math.min(240, Math.ceil(duration * fps) + 1));
  const sampleTimes = Array.from({ length: nSamples }, (_, i) =>
    Math.round(((i / (nSamples - 1)) * duration) * 1000) / 1000
  );

  // Organize tracks by canonical Manas bone name
  const rotTracks = new Map<string, THREE.KeyframeTrack>();
  const posTracks = new Map<string, THREE.KeyframeTrack>();
  for (const tr of clip.tracks) {
    const mapped = mapBoneName(tr.name);
    if (!mapped) continue;
    if (mapped.prop === 'quaternion' && !rotTracks.has(mapped.bone)) {
      rotTracks.set(mapped.bone, tr);
    } else if (mapped.prop === 'position' && mapped.bone === 'Hips' && !posTracks.has('Hips')) {
      posTracks.set('Hips', tr);
    }
  }

  if (rotTracks.size === 0) {
    throw new Error('No recognized Mixamo / Humanoid bone tracks found in this animation.');
  }

  // Mixamo FBX is authored in T-Pose (arms horizontal); Manas bind pose is 40° A-Pose.
  // Adding a +38° / -38° Z pre-offset converts Mixamo shoulder space cleanly to Manas's A-Pose!
  const qTPoseToAL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 38 * DEG2RAD);
  const qTPoseToAR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -38 * DEG2RAD);

  const hipsPosTrack = posTracks.get('Hips');
  const hipsBase = new THREE.Vector3();
  if (hipsPosTrack) sampleVectorTrack(hipsPosTrack, 0, hipsBase);
  // Mixamo FBX positions are in centimeters (100x meters)
  const posScale = isFbx ? 0.01 : 1.0;

  const outTracks: BoneTrack[] = [];
  const qTmp = new THREE.Quaternion();
  const eulTmp = new THREE.Euler(0, 0, 0, 'XYZ');
  const vTmp = new THREE.Vector3();

  for (const [boneName, rTr] of rotTracks.entries()) {
    const kfs: BoneKeyframe[] = [];
    for (const t of sampleTimes) {
      sampleQuaternionTrack(rTr, t, qTmp);
      if (isFbx && boneName === 'LeftUpperArm') {
        qTmp.multiply(qTPoseToAL);
      } else if (isFbx && boneName === 'RightUpperArm') {
        qTmp.multiply(qTPoseToAR);
      }
      eulTmp.setFromQuaternion(qTmp, 'XYZ');
      const kf: BoneKeyframe = {
        time: t,
        rx: Math.round(eulTmp.x * RAD2DEG * 10) / 10,
        ry: Math.round(eulTmp.y * RAD2DEG * 10) / 10,
        rz: Math.round(eulTmp.z * RAD2DEG * 10) / 10,
        interpolation: 'linear',
      };
      if (boneName === 'Hips' && hipsPosTrack) {
        sampleVectorTrack(hipsPosTrack, t, vTmp);
        kf.tx = Math.round((vTmp.x - hipsBase.x) * posScale * 1000) / 1000;
        kf.ty = Math.round((vTmp.y - hipsBase.y) * posScale * 1000) / 1000;
        kf.tz = Math.round((vTmp.z - hipsBase.z) * posScale * 1000) / 1000;
      }
      kfs.push(kf);
    }
    outTracks.push({ bone_name: boneName, keyframes: kfs });
  }

  return {
    name: `Mixamo_${baseName}`,
    duration,
    description: `Imported from Mixamo (${file.name}, ${outTracks.length} tracks)`,
    tracks: outTracks,
  };
}
