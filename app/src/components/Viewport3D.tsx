import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Play,
  Pause,
  RotateCw,
  Grid,
  Bone,
  Camera,
  Loader2,
  Layers,
} from 'lucide-react';
import type { CharacterStats, ShadingMode, StyleMode } from '../types';

interface Viewport3DProps {
  glbBuffer: ArrayBuffer | null;
  stats: CharacterStats | null;
  loading: boolean;
  styleMode: StyleMode;
  shadingMode: ShadingMode;
  onStyleModeChange: (m: StyleMode) => void;
  onShadingModeChange: (s: ShadingMode) => void;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  glbBuffer,
  stats,
  loading,
  styleMode,
  shadingMode,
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
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [clipNames, setClipNames] = useState<string[]>([]);
  const [activeClip, setActiveClip] = useState<string>('Idle');

  const playingRef = useRef(playing);
  const speedRef = useRef(animSpeed);
  const autoRotateRef = useRef(autoRotate);
  playingRef.current = playing;
  speedRef.current = animSpeed;
  autoRotateRef.current = autoRotate;

  // Initialize Three.js Studio Scene once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#10141d');
    scene.fog = new THREE.Fog('#10141d', 5.5, 14);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, el.clientWidth / el.clientHeight, 0.05, 50);
    camera.position.set(0.42, 1.08, 3.65);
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
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.96, 0);
    controls.minDistance = 0.45;
    controls.maxDistance = 7.0;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.update();
    controlsRef.current = controls;

    // 3-Point Warm Studio Lighting tailored to showcase Indian skin tones & zari textiles
    const hemi = new THREE.HemisphereLight('#f5e9da', '#1e2538', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2df', 2.2);
    keyLight.position.set(2.2, 3.6, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#a8c7f0', 0.85);
    fillLight.position.set(-2.5, 1.8, 1.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffbe78', 1.15);
    rimLight.position.set(-0.6, 2.5, -2.6);
    scene.add(rimLight);

    // Turntable floor & subtle studio grid
    const floorGeo = new THREE.CircleGeometry(2.6, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#171c28',
      roughness: 0.88,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.PolarGridHelper(2.2, 12, 6, 48, '#2b3448', '#1d2433');
    grid.position.y = 0.002;
    scene.add(grid);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (mixerRef.current && playingRef.current) {
        mixerRef.current.update(dt * speedRef.current);
      }
      if (modelGroupRef.current && autoRotateRef.current) {
        modelGroupRef.current.rotation.y += dt * 0.6;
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
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Load new GLB buffer whenever character updates
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !glbBuffer) return;

    const loader = new GLTFLoader();
    loader.parse(
      glbBuffer,
      '',
      (gltf) => {
        // Dispose old character & skeleton helper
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
        gltf.scene.traverse((obj: any) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
            if (obj.material) {
              obj.material.wireframe = wireframe;
            }
          }
        });
        scene.add(group);
        modelGroupRef.current = group;

        // Skeleton overlay helper
        const helper = new THREE.SkeletonHelper(gltf.scene);
        helper.visible = showSkeleton;
        scene.add(helper);
        skeletonHelperRef.current = helper;

        // Animations
        const mixer = new THREE.AnimationMixer(gltf.scene);
        mixerRef.current = mixer;
        clipsRef.current = gltf.animations || [];
        const names = clipsRef.current.map((c) => c.name);
        setClipNames(names);

        const targetClip =
          clipsRef.current.find((c) => c.name === activeClip) ||
          clipsRef.current.find((c) => c.name === 'Idle') ||
          clipsRef.current[0];

        if (targetClip && activeClip !== 'BindPose') {
          const action = mixer.clipAction(targetClip);
          action.reset().play();
          activeActionRef.current = action;
          setActiveClip(targetClip.name);
        } else {
          activeActionRef.current = null;
        }
      },
      (err) => {
        console.error('GLTFLoader parse failed:', err);
      }
    );
  }, [glbBuffer]);

  // Toggle wireframe live
  useEffect(() => {
    if (!modelGroupRef.current) return;
    modelGroupRef.current.traverse((obj: any) => {
      if (obj.isMesh && obj.material) {
        obj.material.wireframe = wireframe;
      }
    });
  }, [wireframe]);

  // Toggle skeleton helper live
  useEffect(() => {
    if (skeletonHelperRef.current) {
      skeletonHelperRef.current.visible = showSkeleton;
    }
  }, [showSkeleton]);

  // Switch active animation clip live
  const selectClip = (name: string) => {
    setActiveClip(name);
    const mixer = mixerRef.current;
    if (!mixer) return;
    mixer.stopAllAction();
    if (name === 'BindPose') {
      activeActionRef.current = null;
      return;
    }
    const clip = clipsRef.current.find((c) => c.name === name);
    if (clip) {
      const action = mixer.clipAction(clip);
      action.reset().fadeIn(0.15).play();
      activeActionRef.current = action;
      setPlaying(true);
    }
  };

  const setCameraPreset = (preset: 'full' | 'face' | 'back') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const h = stats?.height_m ?? 1.75;
    if (preset === 'full') {
      cam.position.set(0.42, h * 0.60, h * 2.02);
      ctrl.target.set(0, h * 0.52, 0);
    } else if (preset === 'face') {
      cam.position.set(0.08, h * 0.90, 0.72);
      ctrl.target.set(0, h * 0.87, 0.05);
    } else {
      cam.position.set(-0.42, h * 0.60, -h * 2.02);
      ctrl.target.set(0, h * 0.52, 0);
    }
    ctrl.update();
  };

  return (
    <div className="relative flex-1 bg-[#10141d]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top Left: Quick Style & Shading Switcher */}
      <div className="pointer-events-auto absolute left-4 top-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl border border-slate-700/80 bg-[#121620]/90 p-1 backdrop-blur">
          <button
            onClick={() => onStyleModeChange('stylized_lowpoly')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              styleMode === 'stylized_lowpoly'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Stylized Low-Poly
          </button>
          <button
            onClick={() => onStyleModeChange('semi_realistic_midpoly')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              styleMode === 'semi_realistic_midpoly'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Semi-Realistic Mid-Poly
          </button>
          <button
            onClick={() => onStyleModeChange('high_detail')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              styleMode === 'high_detail'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            High Detail
          </button>
        </div>

        <button
          onClick={() =>
            onShadingModeChange(shadingMode === 'flat_faceted' ? 'smooth' : 'flat_faceted')
          }
          title="Toggle Smooth vs Flat-Faceted Low-Poly Shading"
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium backdrop-blur transition ${
            shadingMode === 'flat_faceted'
              ? 'border-amber-500 bg-amber-500/20 text-amber-200'
              : 'border-slate-700/80 bg-[#121620]/90 text-slate-300 hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          {shadingMode === 'flat_faceted' ? 'Flat Faceted' : 'Smooth'}
        </button>
      </div>

      {/* Top Right: Viewport Inspection Tools & Live Godot Performance Stats */}
      <div className="pointer-events-auto absolute right-4 top-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#121620]/90 p-1 backdrop-blur">
          <button
            onClick={() => setCameraPreset('full')}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
            title="Full Body Camera"
          >
            <Camera className="h-3.5 w-3.5" /> Full
          </button>
          <button
            onClick={() => setCameraPreset('face')}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Face
          </button>
          <button
            onClick={() => setCameraPreset('back')}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            Back
          </button>
          <div className="mx-0.5 h-4 w-px bg-slate-700" />
          <button
            onClick={() => setWireframe((w) => !w)}
            className={`rounded-lg p-1.5 transition ${
              wireframe ? 'bg-amber-500/25 text-amber-300' : 'text-slate-400 hover:text-white'
            }`}
            title="Toggle Wireframe"
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setShowSkeleton((s) => !s)}
            className={`rounded-lg p-1.5 transition ${
              showSkeleton ? 'bg-amber-500/25 text-amber-300' : 'text-slate-400 hover:text-white'
            }`}
            title="Toggle Skeleton Overlay"
          >
            <Bone className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setAutoRotate((r) => !r)}
            className={`rounded-lg p-1.5 transition ${
              autoRotate ? 'bg-amber-500/25 text-amber-300' : 'text-slate-400 hover:text-white'
            }`}
            title="Turntable Rotate"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {stats && (
          <div className="flex flex-wrap justify-end gap-2 rounded-xl border border-slate-800/90 bg-[#0f131b]/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
            <span>
              <strong className="font-mono text-amber-400">{stats.triangles.toLocaleString()}</strong> tris
            </span>
            <span className="text-slate-600">•</span>
            <span>
              <strong className="font-mono text-emerald-400">{stats.bones}</strong> bones
              {stats.spring_bones > 0 && (
                <span className="text-emerald-300/80"> (+{stats.spring_bones} spring)</span>
              )}
            </span>
            <span className="text-slate-600">•</span>
            <span>
              <strong className="font-mono text-sky-400">{stats.height_m.toFixed(2)}m</strong>
            </span>
            {stats.hidden_body_tris_culled > 0 && (
              <>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">
                  {stats.hidden_body_tris_culled.toLocaleString()} culled
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Loading Indicator */}
      {loading && (
        <div className="pointer-events-none absolute left-1/2 top-16 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/40 bg-[#141821]/90 px-3.5 py-1.5 text-xs text-amber-200 shadow-lg backdrop-blur">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
          Rebuilding mesh & rig...
        </div>
      )}

      {/* Bottom Floating Animation Dock */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-slate-700/90 bg-[#0b0e16]/95 px-3 py-1.5 shadow-2xl backdrop-blur-md">
        <button
          onClick={() => setPlaying((p) => !p)}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-slate-950 transition hover:bg-amber-400"
          title={playing ? 'Pause Animation' : 'Play Animation'}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>

        <div className="flex max-w-[480px] items-center gap-1 overflow-x-auto px-1">
          <button
            onClick={() => selectClip('BindPose')}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              activeClip === 'BindPose'
                ? 'bg-slate-700 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Bind Pose
          </button>
          {clipNames.map((name) => (
            <button
              key={name}
              onClick={() => selectClip(name)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                activeClip === name
                  ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/60'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="hidden items-center gap-1.5 border-l border-slate-700 pl-2.5 sm:flex">
          <span className="text-[10px] text-slate-400">Speed</span>
          <input
            type="range"
            min={0.2}
            max={2.0}
            step={0.1}
            value={animSpeed}
            onChange={(e) => setAnimSpeed(parseFloat(e.target.value))}
            className="w-16"
          />
          <span className="w-7 font-mono text-[10px] text-slate-300">{animSpeed.toFixed(1)}x</span>
        </div>
      </div>
    </div>
  );
};
