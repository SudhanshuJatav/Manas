"""
Dynamic humanoid rig builder (Godot 4 SkeletonProfileHumanoid / Mixamo / GameEngine),
spring-bone attachment, and procedural keyframe animation synthesizer
(including Indian-specific gestures: Namaste, Head Wobble, Floor Cross-Legged Sit, Squat).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np

from .assets import ManasAssets
from .schema import AnimationClipName, CharacterSpec, RigType


@dataclass
class RigBone:
    index: int
    internal_name: str  # MakeHuman game_engine key (e.g., 'pelvis', 'upperarm_l')
    export_name: str    # Godot Humanoid / Mixamo / GameEngine name
    parent_index: int
    world_pos: np.ndarray  # (3,) float32 meters
    local_pos: np.ndarray  # (3,) float32 meters relative to parent


@dataclass
class AnimationChannelData:
    bone_index: int
    path: str  # "rotation" or "translation"
    times: np.ndarray  # (K,) float32
    values: np.ndarray  # (K, 4) for rotation xyzw, or (K, 3) for translation


@dataclass
class AnimationClipData:
    name: str
    duration: float
    channels: List[AnimationChannelData]


def euler_xyz_to_quat(rx: float, ry: float, rz: float) -> np.ndarray:
    """Convert Euler XYZ radians -> glTF quaternion [x, y, z, w]."""
    cx, sx = np.cos(rx * 0.5), np.sin(rx * 0.5)
    cy, sy = np.cos(ry * 0.5), np.sin(ry * 0.5)
    cz, sz = np.cos(rz * 0.5), np.sin(rz * 0.5)
    # q = qz * qy * qx (intrinsic XYZ)
    qx = sx * cy * cz - cx * sy * sz
    qy = cx * sy * cz + sx * cy * sz
    qz = cx * cy * sz - sx * sy * cz
    qw = cx * cy * cz + sx * sy * sz
    q = np.array([qx, qy, qz, qw], dtype=np.float32)
    n = float(np.linalg.norm(q))
    return q / n if n > 1e-8 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float32)


def build_rig_from_morphed_verts(
    assets: ManasAssets,
    verts: np.ndarray,
    rig_type: RigType,
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]],
) -> List[RigBone]:
    """
    Compute exact joint world & local rest positions from the morphed MakeHuman joint cubes,
    plus attach any procedural spring-bone chains (Drape_Spring_*, Braid_Spring_*).
    """
    bones: List[RigBone] = []
    name_key = {
        "godot_humanoid": "godot_name",
        "mixamo": "mixamo_name",
        "game_engine": "name",
    }[rig_type]

    world_positions: List[np.ndarray] = []
    for b in assets.rig_bones:
        if b["name"] == "Root":
            wp = np.array([0.0, 0.0, 0.0], dtype=np.float32)
        else:
            wp = verts[b["head_verts"]].mean(axis=0).astype(np.float32)
        world_positions.append(wp)

    for b, wp in zip(assets.rig_bones, world_positions):
        pidx = int(b["parent_index"])
        lp = wp.copy() if pidx < 0 else (wp - world_positions[pidx]).astype(np.float32)
        bones.append(
            RigBone(
                index=int(b["index"]),
                internal_name=b["name"],
                export_name=b[name_key],
                parent_index=pidx,
                world_pos=wp,
                local_pos=lp,
            )
        )

    # Append spring bone chains (Drape attached to spine_03, Braid attached to head)
    parent_map = {
        "Drape": assets.bone_name_to_idx["spine_03"],
        "Braid": assets.bone_name_to_idx["head"],
    }
    for chain_key, chain_nodes in spring_chains.items():
        parent_idx = parent_map.get(chain_key, assets.bone_name_to_idx["spine_03"])
        for sb_name, sb_pos in chain_nodes:
            idx = len(bones)
            wp = np.asarray(sb_pos, dtype=np.float32)
            lp = (wp - bones[parent_idx].world_pos).astype(np.float32)
            bones.append(
                RigBone(
                    index=idx,
                    internal_name=sb_name,
                    export_name=sb_name,
                    parent_index=parent_idx,
                    world_pos=wp,
                    local_pos=lp,
                )
            )
            parent_idx = idx

    return bones


def _make_rot_channel(bone_idx: int, times: np.ndarray, euler_fn) -> AnimationChannelData:
    vals = np.array([euler_xyz_to_quat(*euler_fn(float(t))) for t in times], dtype=np.float32)
    return AnimationChannelData(bone_index=bone_idx, path="rotation", times=times, values=vals)


def _make_trans_channel(bone_idx: int, base_local: np.ndarray, times: np.ndarray, offset_fn) -> AnimationChannelData:
    vals = np.array([base_local + np.asarray(offset_fn(float(t)), dtype=np.float32) for t in times], dtype=np.float32)
    return AnimationChannelData(bone_index=bone_idx, path="translation", times=times, values=vals)


def generate_animations(
    bones: List[RigBone],
    clip_names: List[AnimationClipName],
    spec: CharacterSpec,
) -> List[AnimationClipData]:
    """Synthesize clean, looping, game-ready animations tailored to the character's rig & spring bones."""
    bmap = {b.internal_name: b for b in bones}
    spring_bones = [b for b in bones if "Spring_" in b.internal_name]

    # Subtle posture personality from age (elders lean slightly forward!)
    age_hunch = max(0.0, (spec.body.age - 0.55) / 0.45) * 0.14

    clips: List[AnimationClipData] = []

    def add_rot(ch: list, bname: str, times: np.ndarray, fn):
        if bname in bmap:
            ch.append(_make_rot_channel(bmap[bname].index, times, fn))

    def add_trans(ch: list, bname: str, times: np.ndarray, fn):
        if bname in bmap:
            b = bmap[bname]
            ch.append(_make_trans_channel(b.index, b.local_pos, times, fn))

    def add_spring_sway(ch: list, times: np.ndarray, freq_hz: float, amp_x: float, amp_z: float):
        for k, sb in enumerate(spring_bones):
            phase = k * 0.6
            add_rot(
                ch,
                sb.internal_name,
                times,
                lambda t, ph=phase: (
                    amp_x * np.sin(2.0 * np.pi * freq_hz * t - ph),
                    0.0,
                    amp_z * np.cos(2.0 * np.pi * freq_hz * t - ph),
                ),
            )

    for clip in clip_names:
        ch: List[AnimationChannelData] = []

        if clip == "idle":
            dur = 2.6
            ts = np.linspace(0.0, dur, 27, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, 0.006 * np.sin(w * t), 0.0))
            add_rot(ch, "spine_01", ts, lambda t: (age_hunch * 0.5 + 0.025 * np.sin(w * t), 0.02 * np.sin(w * t * 0.5), 0.012 * np.cos(w * t)))
            add_rot(ch, "spine_03", ts, lambda t: (age_hunch * 0.5 + 0.03 * np.sin(w * t - 0.3), 0.0, 0.0))
            add_rot(ch, "head", ts, lambda t: (-age_hunch * 0.4 + 0.03 * np.sin(w * t), 0.05 * np.sin(w * t), 0.02 * np.cos(w * t)))
            # Relax arms down from A-pose toward sides
            add_rot(ch, "upperarm_l", ts, lambda t: (0.04 * np.sin(w * t), -0.05, -0.48 + 0.025 * np.sin(w * t)))
            add_rot(ch, "upperarm_r", ts, lambda t: (0.04 * np.sin(w * t), 0.05, 0.48 - 0.025 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.18, -0.10, 0.06))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.18, 0.10, -0.06))
            add_spring_sway(ch, ts, 1.0 / dur, 0.04, 0.03)
            clips.append(AnimationClipData(name="Idle", duration=dur, channels=ch))

        elif clip == "walk":
            dur = 1.05
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.014 * np.sin(w * t), -0.022 + 0.022 * abs(np.sin(w * t)), 0.0))
            add_rot(ch, "pelvis", ts, lambda t: (0.04 + age_hunch * 0.3, 0.11 * np.sin(w * t), 0.04 * np.sin(w * t)))
            add_rot(ch, "spine_02", ts, lambda t: (0.04 + age_hunch * 0.5, -0.12 * np.sin(w * t), -0.03 * np.sin(w * t)))
            add_rot(ch, "head", ts, lambda t: (-0.03 - age_hunch * 0.3, 0.03 * np.sin(w * t), 0.0))

            # Legs: negative X swings thigh forward, positive X bends knee backward
            add_rot(ch, "thigh_l", ts, lambda t: (-0.42 * np.sin(w * t), 0.0, 0.02))
            add_rot(ch, "thigh_r", ts, lambda t: (0.42 * np.sin(w * t), 0.0, -0.02))
            add_rot(ch, "calf_l", ts, lambda t: (0.06 + 0.52 * max(0.0, -np.cos(w * t)), 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (0.06 + 0.52 * max(0.0, np.cos(w * t)), 0.0, 0.0))
            add_rot(ch, "foot_l", ts, lambda t: (0.14 * np.sin(w * t + 0.5), 0.0, 0.0))
            add_rot(ch, "foot_r", ts, lambda t: (-0.14 * np.sin(w * t + 0.5), 0.0, 0.0))

            # Counter-swinging arms (lowered from A-pose)
            add_rot(ch, "upperarm_l", ts, lambda t: (0.38 * np.sin(w * t), -0.08, -0.52))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.38 * np.sin(w * t), 0.08, 0.52))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.32 - 0.22 * max(0.0, -np.sin(w * t)), -0.10, 0.05))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.32 - 0.22 * max(0.0, np.sin(w * t)), 0.10, -0.05))
            add_spring_sway(ch, ts, 2.0 / dur, 0.14, 0.09)
            clips.append(AnimationClipData(name="Walk", duration=dur, channels=ch))

        elif clip == "run":
            dur = 0.68
            ts = np.linspace(0.0, dur, 21, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.015 * np.sin(w * t), -0.055 + 0.048 * abs(np.sin(w * t)), 0.0))
            add_rot(ch, "pelvis", ts, lambda t: (0.16, 0.16 * np.sin(w * t), 0.05 * np.sin(w * t)))
            add_rot(ch, "spine_02", ts, lambda t: (0.14, -0.18 * np.sin(w * t), -0.04 * np.sin(w * t)))
            add_rot(ch, "head", ts, lambda t: (-0.18, 0.04 * np.sin(w * t), 0.0))

            add_rot(ch, "thigh_l", ts, lambda t: (-0.78 * np.sin(w * t) - 0.15, 0.0, 0.02))
            add_rot(ch, "thigh_r", ts, lambda t: (0.78 * np.sin(w * t) - 0.15, 0.0, -0.02))
            add_rot(ch, "calf_l", ts, lambda t: (0.18 + 1.05 * max(0.0, -np.cos(w * t - 0.2)), 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (0.18 + 1.05 * max(0.0, np.cos(w * t - 0.2)), 0.0, 0.0))

            add_rot(ch, "upperarm_l", ts, lambda t: (0.75 * np.sin(w * t), -0.12, -0.48))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.75 * np.sin(w * t), 0.12, 0.48))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-1.10, -0.18, 0.05))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-1.10, 0.18, -0.05))
            add_spring_sway(ch, ts, 2.0 / dur, 0.28, 0.15)
            clips.append(AnimationClipData(name="Run", duration=dur, channels=ch))

        elif clip == "namaste":
            # Authentic Indian Namaste greeting: palms pressed together at chest + respectful head/torso bow
            dur = 2.4
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)

            def env(t: float) -> float:
                # Smooth ease-in -> hold -> ease-out
                u = t / dur
                if u < 0.25:
                    return 0.5 - 0.5 * np.cos(np.pi * (u / 0.25))
                if u < 0.72:
                    return 1.0
                return 0.5 + 0.5 * np.cos(np.pi * ((u - 0.72) / 0.28))

            def bow_env(t: float) -> float:
                u = t / dur
                if u < 0.30 or u > 0.78:
                    return 0.0
                return float(np.sin(np.pi * ((u - 0.30) / 0.48)))

            add_rot(ch, "spine_02", ts, lambda t: (0.14 * bow_env(t) + age_hunch * 0.4, 0.0, 0.0))
            add_rot(ch, "neck_01", ts, lambda t: (0.16 * bow_env(t), 0.0, 0.0))
            add_rot(ch, "head", ts, lambda t: (0.18 * bow_env(t), 0.0, 0.0))
            # Bring both arms forward & inward to press palms together in front of chest
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.42 * env(t), -0.55 * env(t), -0.48 + 0.18 * env(t)))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.42 * env(t), 0.55 * env(t), 0.48 - 0.18 * env(t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.18 - 0.85 * env(t), -0.95 * env(t), 0.25 * env(t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.18 - 0.85 * env(t), 0.95 * env(t), -0.25 * env(t)))
            add_rot(ch, "hand_l", ts, lambda t: (0.0, 0.0, 0.35 * env(t)))
            add_rot(ch, "hand_r", ts, lambda t: (0.0, 0.0, -0.35 * env(t)))
            add_spring_sway(ch, ts, 1.0 / dur, 0.06, 0.03)
            clips.append(AnimationClipData(name="Namaste", duration=dur, channels=ch))

        elif clip == "head_wobble":
            # Classic expressive Indian head wobble / bobble (figure-8 side tilt + gentle nod)
            dur = 2.0
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "neck_01", ts, lambda t: (0.04 * np.sin(2.0 * w * t), 0.04 * np.sin(w * t), 0.16 * np.sin(w * t)))
            add_rot(ch, "head", ts, lambda t: (0.05 * np.cos(2.0 * w * t), 0.09 * np.sin(w * t - 0.4), 0.22 * np.sin(w * t - 0.25)))
            add_rot(ch, "upperarm_l", ts, lambda t: (0.02, -0.05, -0.48 + 0.03 * np.sin(w * t)))
            add_rot(ch, "upperarm_r", ts, lambda t: (0.02, 0.05, 0.48 - 0.03 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.24, -0.10, 0.05))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.24, 0.10, -0.05))
            add_spring_sway(ch, ts, 1.0 / dur, 0.03, 0.06)
            clips.append(AnimationClipData(name="HeadWobble", duration=dur, channels=ch))

        elif clip == "sit_chair":
            dur = 2.2
            ts = np.linspace(0.0, dur, 15, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, -0.38 + 0.004 * np.sin(w * t), -0.05))
            add_rot(ch, "thigh_l", ts, lambda t: (-1.48, 0.08, 0.08))
            add_rot(ch, "thigh_r", ts, lambda t: (-1.48, -0.08, -0.08))
            add_rot(ch, "calf_l", ts, lambda t: (1.48, 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (1.48, 0.0, 0.0))
            add_rot(ch, "spine_01", ts, lambda t: (0.06 + age_hunch * 0.4 + 0.02 * np.sin(w * t), 0.0, 0.0))
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.24, -0.12, -0.45))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.24, 0.12, 0.45))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.75, -0.18, 0.08))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.75, 0.18, -0.08))
            clips.append(AnimationClipData(name="SitChair", duration=dur, channels=ch))

        elif clip == "sit_crosslegged":
            # Traditional Indian floor sit (cross-legged / Sukhasana)
            dur = 2.4
            ts = np.linspace(0.0, dur, 15, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, -0.68 + 0.004 * np.sin(w * t), 0.0))
            add_rot(ch, "thigh_l", ts, lambda t: (-1.35, -0.58, 0.55))
            add_rot(ch, "thigh_r", ts, lambda t: (-1.35, 0.58, -0.55))
            add_rot(ch, "calf_l", ts, lambda t: (1.95, 0.25, -0.20))
            add_rot(ch, "calf_r", ts, lambda t: (1.95, -0.25, 0.20))
            add_rot(ch, "spine_01", ts, lambda t: (0.04 + 0.02 * np.sin(w * t), 0.0, 0.0))
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.20, -0.12, -0.42))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.20, 0.12, 0.42))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.65, -0.25, 0.10))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.65, 0.25, -0.10))
            clips.append(AnimationClipData(name="SitCrossLegged", duration=dur, channels=ch))

        elif clip == "squat":
            # Everyday Indian deep resting squat (chai stall / street vendor / village posture)
            dur = 2.2
            ts = np.linspace(0.0, dur, 15, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, -0.50 + 0.006 * np.sin(w * t), -0.06))
            add_rot(ch, "thigh_l", ts, lambda t: (-1.95, -0.18, 0.22))
            add_rot(ch, "thigh_r", ts, lambda t: (-1.95, 0.18, -0.22))
            add_rot(ch, "calf_l", ts, lambda t: (2.15, 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (2.15, 0.0, 0.0))
            add_rot(ch, "foot_l", ts, lambda t: (-0.22, 0.0, 0.0))
            add_rot(ch, "foot_r", ts, lambda t: (-0.22, 0.0, 0.0))
            add_rot(ch, "spine_01", ts, lambda t: (0.28 + 0.02 * np.sin(w * t), 0.0, 0.0))
            add_rot(ch, "head", ts, lambda t: (-0.22, 0.0, 0.0))
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.55, -0.15, -0.40))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.55, 0.15, 0.40))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.55, -0.30, 0.0))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.55, 0.30, 0.0))
            clips.append(AnimationClipData(name="Squat", duration=dur, channels=ch))

        elif clip == "talk_gesture":
            dur = 2.4
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "spine_02", ts, lambda t: (0.04, 0.08 * np.sin(w * t), 0.02 * np.cos(w * t)))
            add_rot(ch, "head", ts, lambda t: (0.05 * np.sin(2 * w * t), 0.10 * np.sin(w * t), 0.08 * np.cos(w * t)))
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.30 - 0.15 * np.sin(w * t), -0.20, -0.42 + 0.08 * np.cos(w * t)))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.35 - 0.20 * np.cos(w * t), 0.22, 0.42 - 0.10 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.85 - 0.20 * np.sin(2 * w * t), -0.25, 0.10))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.95 - 0.25 * np.cos(2 * w * t), 0.25, -0.10))
            clips.append(AnimationClipData(name="TalkGesture", duration=dur, channels=ch))

        elif clip == "wave":
            dur = 1.8
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "spine_02", ts, lambda t: (0.0, -0.06, -0.04))
            add_rot(ch, "head", ts, lambda t: (-0.04, 0.08, 0.05 * np.sin(2 * w * t)))
            add_rot(ch, "upperarm_l", ts, lambda t: (0.02, -0.05, -0.48))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.22, -0.10, 0.05))
            # Right arm raised waving happily
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.25, 0.15, -0.85 + 0.08 * np.sin(3 * w * t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.15, 0.15, -0.75 + 0.35 * np.sin(3 * w * t)))
            add_rot(ch, "hand_r", ts, lambda t: (0.0, 0.0, 0.22 * np.sin(3 * w * t - 0.4)))
            clips.append(AnimationClipData(name="Wave", duration=dur, channels=ch))

        elif clip == "celebrate":
            dur = 1.6
            ts = np.linspace(0.0, dur, 21, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, 0.06 * abs(np.sin(2 * w * t)), 0.0))
            add_rot(ch, "spine_02", ts, lambda t: (-0.06, 0.08 * np.sin(w * t), 0.06 * np.cos(w * t)))
            add_rot(ch, "upperarm_l", ts, lambda t: (-0.20, -0.10, 0.95 + 0.18 * np.sin(2 * w * t)))
            add_rot(ch, "upperarm_r", ts, lambda t: (-0.20, 0.10, -0.95 - 0.18 * np.sin(2 * w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.25, -0.10, 0.25 * np.cos(2 * w * t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.25, 0.10, -0.25 * np.cos(2 * w * t)))
            add_spring_sway(ch, ts, 2.0 / dur, 0.22, 0.14)
            clips.append(AnimationClipData(name="Celebrate", duration=dur, channels=ch))

    return clips
