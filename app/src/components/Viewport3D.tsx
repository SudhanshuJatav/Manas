import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  RotateCw,
  Grid,
  Bone,
  Camera,
  Loader2,
  Layers,
  Box,
  Move3D,
} from 'lucide-react';
import type { BonePose, CharacterStats, CustomAnimationClip, ShadingMode, StyleMode } from '../types';

export const POSEABLE_BONES: { id: string; label: string; group: string }[] = [
  { id: 'Hips', label: 'Hips (Root Move)', group: 'Torso & Head' },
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

// Map Godot Humanoid names to alternative rig names (Mixamo / GameEngine) so Pose Mode works in ALL rig modes!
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
};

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
        const u = (t - a.time) / Math.max(b.time - a.time, 1e-5);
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
  styleMode: StyleMode;
  shadingMode: ShadingMode;
  poseMode: boolean;
  onPoseModeChange: (v: boolean) => void;
  bonePoses: Record<string, BonePose>;
  activeClip: string;
  customClips: CustomAnimationClip[];
  playing: boolean;
  animSpeed: number;
  scrubTime: number | null;
  onTimeUpdate: (t: number, duration: number) => void;
  onBuiltInClipsLoaded: (names: string[]) => void;
  captureRequestRef: React.MutableRefObject<(() => Record<string, BonePose>) | null>;
  onStyleModeChange: (m: StyleMode) => void;
  onShadingModeChange: (s: ShadingMode) => void;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  glbBuffer,
  stats,
  loading,
  styleMode,
  shadingMode,
  poseMode,
  onPoseModeChange,
  bonePoses,
  activeClip,
  customClips,
  playing,
  animSpeed,
  scrubTime,
  onTimeUpdate,
  onBuiltInClipsLoaded,
  captureRequestRef,
  onStyleModeChange,
  onShadingModeChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsRef = useRef<THREE.AnimationClip[]>([]);
  const bonesMapRef = useRef<Record<string, THREE.Object3D>>({});
  const restPosMapRef = useRef<Record<string, THREE.Vector3>>({});
  const customClockRef = useRef<number>(0);

  const [wireframe, setWireframe] = useState(false);
  const [solidClay, setSolidClay] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);

  const stateRef = useRef({
    poseMode,
    bonePoses,
    activeClip,
    customClips,
    playing,
    animSpeed,
    autoRotate,
    scrubTime,
  });
  stateRef.current = {
    poseMode,
    bonePoses,
    activeClip,
    customClips,
    playing,
    animSpeed,
    autoRotate,
    scrubTime,
  };

  const applyPoseToBones = (poses: Record<string, BonePose>) => {
    const bmap = bonesMapRef.current;
    const rpos = restPosMapRef.current;
    for (const def of POSEABLE_BONES) {
      const node = bmap[def.id];
      if (!node) continue;
      const p = poses[def.id];
      if (p) {
        node.rotation.set(p.rx * DEG2RAD, p.ry * DEG2RAD, p.rz * DEG2RAD, 'XYZ');
        const rp = rpos[def.id];
        if (rp) {
          node.position.set(rp.x + (p.tx ?? 0), rp.y + (p.ty ?? 0), rp.z + (p.tz ?? 0));
        }
      } else {
        node.rotation.set(0, 0, 0, 'XYZ');
        const rp = rpos[def.id];
        if (rp) node.position.copy(rp);
      }
    }
  };

  // Expose live pose capture (freeze current built-in animation frame into editable Pose Mode!)
  useEffect(() => {
    captureRequestRef.current = () => {
      const captured: Record<string, BonePose> = {};
      const bmap = bonesMapRef.current;
      const rpos = restPosMapRef.current;
      const eul = new THREE.Euler(0, 0, 0, 'XYZ');
      for (const def of POSEABLE_BONES) {
        const node = bmap[def.id];
        if (!node) continue;
        eul.setFromQuaternion(node.quaternion, 'XYZ');
        const rp = rpos[def.id];
        captured[def.id] = {
          rx: Math.round(eul.x * RAD2DEG * 10) / 10,
          ry: Math.round(eul.y * RAD2DEG * 10) / 10,
          rz: Math.round(eul.z * RAD2DEG * 10) / 10,
          tx: rp ? Math.round((node.position.x - rp.x) * 1000) / 1000 : 0,
          ty: rp ? Math.round((node.position.y - rp.y) * 1000) / 1000 : 0,
          tz: rp ? Math.round((node.position.z - rp.z) * 1000) / 1000 : 0,
        };
      }
      return captured;
    };
  }, [captureRequestRef]);

  // Initialize Blender-style 3D Viewport scene once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#232528');
    scene.fog = new THREE.Fog('#232528', 8.0, 20.0);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, el.clientWidth / el.clientHeight, 0.05, 60);
    camera.position.set(0.45, 1.05, 3.55);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.94, 0);
    controls.minDistance = 0.35;
    controls.maxDistance = 8.0;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.update();
    controlsRef.current = controls;

    // 3-Point Studio Lighting
    scene.add(new THREE.HemisphereLight('#f5ece0', '#2a2f3a', 0.92));

    const keyLight = new THREE.DirectionalLight('#fff4e6', 2.15);
    keyLight.position.set(2.4, 3.8, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#b7d1f5', 0.85);
    fillLight.position.set(-2.6, 1.9, 1.7);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffd2a1', 1.05);
    rimLight.position.set(-0.5, 2.4, -2.8);
    scene.add(rimLight);

    // Classic Blender World Grid + X (Red) & Z (Blue/Green) axis lines
    const grid = new THREE.GridHelper(10, 20, '#3e4249', '#2e3137');
    scene.add(grid);

    const xAxisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-5, 0.002, 0), new THREE.Vector3(5, 0.002, 0)]);
    scene.add(new THREE.Line(xAxisGeo, new THREE.LineBasicMaterial({ color: '#993d3d' })));
    const zAxisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.002, -5), new THREE.Vector3(0, 0.002, 5)]);
    scene.add(new THREE.Line(zAxisGeo, new THREE.LineBasicMaterial({ color: '#3d7a3d' })));

    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.32 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const clock = new THREE.Clock();
    let rafId = 0;
    let uiEmitAccum = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const st = stateRef.current;

      const activeCustom = st.customClips.find((c) => c.name === st.activeClip);

      if (st.poseMode) {
        // Direct live Bone Pose manipulation (60 FPS!)
        applyPoseToBones(st.bonePoses);
      } else if (activeCustom) {
        if (st.scrubTime !== null) {
          customClockRef.current = st.scrubTime;
        } else if (st.playing) {
          customClockRef.current = (customClockRef.current + dt * st.animSpeed) % Math.max(activeCustom.duration, 0.1);
        }
        const sampled = sampleCustomClipPose(activeCustom, customClockRef.current);
        applyPoseToBones(sampled);
        uiEmitAccum += dt;
        if (uiEmitAccum > 0.05 && st.scrubTime === null) {
          uiEmitAccum = 0;
          onTimeUpdate(customClockRef.current, activeCustom.duration);
        }
      } else if (st.activeClip === 'BindPose') {
        applyPoseToBones({});
      } else if (mixerRef.current) {
        const clip = clipsRef.current.find((c) => c.name === st.activeClip);
        if (st.scrubTime !== null && clip) {
          mixerRef.current.setTime(st.scrubTime);
        } else if (st.playing) {
          mixerRef.current.update(dt * st.animSpeed);
          uiEmitAccum += dt;
          if (uiEmitAccum > 0.05 && clip) {
            uiEmitAccum = 0;
            onTimeUpdate(mixerRef.current.time % Math.max(clip.duration, 0.1), clip.duration);
          }
        }
      }

      if (modelGroupRef.current && st.autoRotate) {
        modelGroupRef.current.rotation.y += dt * 0.55;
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
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  // Load new GLB buffer
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !glbBuffer) return;

    const loader = new GLTFLoader();
    loader.parse(
      glbBuffer,
      '',
      (gltf) => {
        if (modelGroupRef.current) {
          scene.remove(modelGroupRef.current);
          modelGroupRef.current.traverse((obj: any) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              mats.forEach((m: any) => {
                m.map?.dispose();
                m.roughnessMap?.dispose();
                m.aoMap?.dispose();
                m.dispose();
              });
            }
          });
        }
        if (skeletonHelperRef.current) {
          scene.remove(skeletonHelperRef.current);
          skeletonHelperRef.current = null;
        }

        const group = new THREE.Group();
        group.add(gltf.scene);

        // Index all rig bones for live Pose Mode & Custom Keyframes
        const byRawName: Record<string, THREE.Object3D> = {};
        gltf.scene.traverse((obj: any) => {
          if (obj.isBone || obj.type === 'Bone') {
            byRawName[obj.name] = obj;
          }
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
            if (obj.material) {
              obj.userData.origMaterial = obj.material;
              obj.material.wireframe = wireframe;
            }
          }
        });

        const mapped: Record<string, THREE.Object3D> = {};
        const restPos: Record<string, THREE.Vector3> = {};
        for (const [canon, aliases] of Object.entries(BONE_ALIASES)) {
          for (const al of aliases) {
            if (byRawName[al]) {
              mapped[canon] = byRawName[al];
              restPos[canon] = byRawName[al].position.clone();
              break;
            }
          }
        }
        bonesMapRef.current = mapped;
        restPosMapRef.current = restPos;

        scene.add(group);
        modelGroupRef.current = group;

        const helper = new THREE.SkeletonHelper(gltf.scene);
        helper.visible = showSkeleton || stateRef.current.poseMode;
        scene.add(helper);
        skeletonHelperRef.current = helper;

        const mixer = new THREE.AnimationMixer(gltf.scene);
        mixerRef.current = mixer;
        clipsRef.current = gltf.animations || [];
        onBuiltInClipsLoaded(clipsRef.current.map((c) => c.name));

        const st = stateRef.current;
        if (!st.poseMode && st.activeClip !== 'BindPose' && !st.customClips.some((c) => c.name === st.activeClip)) {
          const target = clipsRef.current.find((c) => c.name === st.activeClip) || clipsRef.current[0];
          if (target) {
            mixer.clipAction(target).reset().play();
          }
        }
      },
      (err) => console.error('GLTFLoader error:', err)
    );
  }, [glbBuffer]);

  // Switch active built-in clip on mixer when activeClip changes
  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    mixer.stopAllAction();
    if (poseMode || activeClip === 'BindPose' || customClips.some((c) => c.name === activeClip)) {
      return;
    }
    const clip = clipsRef.current.find((c) => c.name === activeClip);
    if (clip) {
      mixer.clipAction(clip).reset().play();
    }
  }, [activeClip, poseMode, customClips]);

  // Live shading/wireframe/clay toggles
  useEffect(() => {
    if (!modelGroupRef.current) return;
    const clayMat = new THREE.MeshStandardMaterial({ color: '#9e9b97', roughness: 0.68, metalness: 0.05, wireframe });
    modelGroupRef.current.traverse((obj: any) => {
      if (obj.isMesh) {
        if (solidClay) {
          obj.material = clayMat;
        } else if (obj.userData.origMaterial) {
          obj.material = obj.userData.origMaterial;
          obj.material.wireframe = wireframe;
        }
      }
    });
  }, [wireframe, solidClay]);

  useEffect(() => {
    if (skeletonHelperRef.current) {
      skeletonHelperRef.current.visible = showSkeleton || poseMode;
    }
  }, [showSkeleton, poseMode]);

  const setCameraPreset = (preset: 'full' | 'front' | 'side' | 'back' | 'face' | 'hands') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const h = stats?.height_m ?? 1.72;
    if (preset === 'full' || preset === 'front') {
      cam.position.set(0.0, h * 0.56, h * 2.02);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'side') {
      cam.position.set(h * 1.95, h * 0.56, 0.0);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'back') {
      cam.position.set(0.0, h * 0.56, -h * 2.02);
      ctrl.target.set(0, h * 0.50, 0);
    } else if (preset === 'face') {
      cam.position.set(0.05, h * 0.90, 0.68);
      ctrl.target.set(0, h * 0.87, 0.05);
    } else if (preset === 'hands') {
      cam.position.set(0.42, h * 0.58, 0.72);
      ctrl.target.set(0.32, h * 0.56, 0.14);
    }
    ctrl.update();
  };

  return (
    <div className="relative flex flex-1 flex-col bg-[#232528]">
      {/* Blender-Style 3D Viewport Top Header Strip */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#383838] bg-[#2a2a2a] px-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          {/* Object Mode vs Pose Mode Switcher (classic Blender top-left dropdown feel!) */}
          <div className="flex overflow-hidden rounded border border-[#444] bg-[#1e1e1e]">
            <button
              onClick={() => onPoseModeChange(false)}
              className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium ${
                !poseMode ? 'bg-[#4772b3] text-white' : 'text-[#bbb] hover:text-white'
              }`}
            >
              <Box className="h-3 w-3" /> Object Mode
            </button>
            <button
              onClick={() => onPoseModeChange(true)}
              className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium ${
                poseMode ? 'bg-[#e87a24] text-black' : 'text-[#bbb] hover:text-white'
              }`}
            >
              <Move3D className="h-3 w-3" /> Pose Mode
            </button>
          </div>

          <div className="mx-1 h-4 w-px bg-[#444]" />

          {/* Camera Numpad Presets */}
          {(['front', 'side', 'back', 'face', 'hands'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setCameraPreset(v)}
              className="rounded px-1.5 py-0.5 text-[10px] capitalize text-[#c8c8c8] hover:bg-[#3a3a3a] hover:text-white"
            >
              {v === 'front' ? 'Front [1]' : v === 'side' ? 'Side [3]' : v}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Style Detail Mode */}
          <div className="flex overflow-hidden rounded border border-[#444] bg-[#1e1e1e]">
            {([
              ['stylized_lowpoly', 'Low-Poly'],
              ['semi_realistic_midpoly', 'Mid-Poly'],
              ['high_detail', 'High'],
            ] as [StyleMode, string][]).map(([m, lbl]) => (
              <button
                key={m}
                onClick={() => onStyleModeChange(m)}
                className={`px-2 py-0.5 text-[10px] font-medium ${
                  styleMode === m ? 'bg-[#4772b3] text-white' : 'text-[#aaa] hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="mx-0.5 h-4 w-px bg-[#444]" />

          {/* Blender Viewport Shading & Overlays */}
          <button
            onClick={() => setWireframe((w) => !w)}
            title="Wireframe Overlay"
            className={`rounded p-1 ${wireframe ? 'bg-[#4772b3] text-white' : 'text-[#bbb] hover:bg-[#3a3a3a]'}`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setSolidClay((s) => !s)}
            title="Solid Clay Shading (Inspect Mesh & Topology)"
            className={`rounded px-1.5 py-0.5 text-[10px] ${solidClay ? 'bg-[#4772b3] text-white' : 'text-[#bbb] hover:bg-[#3a3a3a]'}`}
          >
            Clay
          </button>
          <button
            onClick={() => onShadingModeChange(shadingMode === 'flat_faceted' ? 'smooth' : 'flat_faceted')}
            title="Toggle Flat Faceted vs Smooth Shading"
            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${
              shadingMode === 'flat_faceted' ? 'bg-[#e87a24] text-black font-medium' : 'text-[#bbb] hover:bg-[#3a3a3a]'
            }`}
          >
            <Layers className="h-3 w-3" /> {shadingMode === 'flat_faceted' ? 'Flat' : 'Smooth'}
          </button>
          <button
            onClick={() => setShowSkeleton((s) => !s)}
            title="Toggle Armature Bones Overlay"
            className={`rounded p-1 ${showSkeleton || poseMode ? 'bg-[#4772b3] text-white' : 'text-[#bbb] hover:bg-[#3a3a3a]'}`}
          >
            <Bone className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setAutoRotate((r) => !r)}
            title="Turntable Rotate"
            className={`rounded p-1 ${autoRotate ? 'bg-[#4772b3] text-white' : 'text-[#bbb] hover:bg-[#3a3a3a]'}`}
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main 3D Canvas Area */}
      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} className="h-full w-full" />

        {/* Classic Blender Top-Left Viewport Statistics Overlay */}
        {stats && (
          <div className="pointer-events-none absolute left-3 top-2.5 space-y-0.5 font-mono text-[10px] text-[#d0d4dc] drop-shadow">
            <div>
              {poseMode ? (
                <span className="font-semibold text-[#f3a847]">Pose Mode (Live 60 FPS Rig Edit)</span>
              ) : (
                <span>User Perspective • {activeClip}</span>
              )}
            </div>
            <div>Triangles: {stats.triangles.toLocaleString()}</div>
            <div>Vertices: {stats.vertices.toLocaleString()}</div>
            <div>
              Bones: {stats.bones}
              {stats.spring_bones > 0 ? ` (+${stats.spring_bones} spring)` : ''}
            </div>
            <div>Height: {stats.height_m.toFixed(2)} m</div>
          </div>
        )}

        {/* Quick Camera Reset Badge */}
        <button
          onClick={() => setCameraPreset('full')}
          className="absolute bottom-2.5 right-3 flex items-center gap-1 rounded border border-[#444] bg-[#2a2a2a]/90 px-2 py-1 text-[10px] text-[#ccc] hover:bg-[#3a3a3a] hover:text-white"
        >
          <Camera className="h-3 w-3" /> Reset View
        </button>

        {loading && (
          <div className="pointer-events-none absolute right-3 top-2.5 flex items-center gap-1.5 rounded border border-[#4772b3] bg-[#22252b]/90 px-2.5 py-1 text-[11px] text-[#c7dcf7]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4772b3]" />
            Updating mesh...
          </div>
        )}
      </div>
    </div>
  );
};
