"""
Dynamic humanoid rig builder, biomechanically accurate Walk/Run/Idle/Gesture animations,
and user-authored custom keyframe animation compiler for Godot 4 glTF 2.0 export.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np

from .assets import ManasAssets
from .schema import AnimationClipName, CharacterSpec, CustomAnimationClip, RigType


@dataclass
class RigBone:
    index: int
    internal_name: str
    export_name: str
    parent_index: int
    world_pos: np.ndarray  # (3,) float32 meters
    local_pos: np.ndarray  # (3,) float32 meters relative to parent


@dataclass
class AnimationChannelData:
    bone_index: int
    path: str  # "rotation" or "translation"
    times: np.ndarray  # (K,) float32
    values: np.ndarray  # (K, 4) xyzw or (K, 3) xyz


@dataclass
class AnimationClipData:
    name: str
    duration: float
    channels: List[AnimationChannelData]


def quat_mul(q1: np.ndarray, q2: np.ndarray) -> np.ndarray:
    """Hamilton product q1 * q2 for glTF quaternions [x, y, z, w]."""
    x1, y1, z1, w1 = q1
    x2, y2, z2, w2 = q2
    q = np.array(
        [
            w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
            w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
            w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
            w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
        ],
        dtype=np.float32,
    )
    n = float(np.linalg.norm(q))
    return q / n if n > 1e-8 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float32)


def quat_axis_angle(axis: Tuple[float, float, float], angle_rad: float) -> np.ndarray:
    a = np.asarray(axis, dtype=np.float32)
    a = a / max(float(np.linalg.norm(a)), 1e-8)
    s = float(np.sin(angle_rad * 0.5))
    c = float(np.cos(angle_rad * 0.5))
    return np.array([a[0] * s, a[1] * s, a[2] * s, c], dtype=np.float32)


def euler_xyz_to_quat(rx: float, ry: float, rz: float) -> np.ndarray:
    """Convert Euler XYZ radians -> glTF quaternion [x, y, z, w] (Three.js 'XYZ' convention: qx * qy * qz)."""
    qx = quat_axis_angle((1.0, 0.0, 0.0), rx)
    qy = quat_axis_angle((0.0, 1.0, 0.0), ry)
    qz = quat_axis_angle((0.0, 0.0, 1.0), rz)
    return quat_mul(quat_mul(qx, qy), qz)


def _arm_swing_quat(side: str, pitch_x: float, yaw_y: float = 0.0, abduc_z: float = 0.0) -> np.ndarray:
    """
    Proper arm rotation from MakeHuman's 42-degree A-pose:
    1. First lowers the arm from A-pose cleanly down against the side (around Z).
    2. Then applies sagittal forward/back pitch (around X: negative = arm swings FORWARD toward +Z!)
       and optional yaw/abduction!
    """
    base_lower_z = -0.66 if side == "l" else 0.66
    q_lower = quat_axis_angle((0.0, 0.0, 1.0), base_lower_z + abduc_z)
    q_pitch = quat_axis_angle((1.0, 0.0, 0.0), pitch_x)
    q_yaw = quat_axis_angle((0.0, 1.0, 0.0), yaw_y)
    # Apply q_lower first (right), then q_pitch & q_yaw in world-aligned torso space!
    return quat_mul(quat_mul(q_yaw, q_pitch), q_lower)


def _ensure_quat_continuity(quats: np.ndarray) -> np.ndarray:
    """Flip quaternion signs where needed so slerp never takes the long 360-degree way around!"""
    out = quats.copy()
    for i in range(1, len(out)):
        if float(np.dot(out[i - 1], out[i])) < 0.0:
            out[i] = -out[i]
    return out


def build_rig_from_morphed_verts(
    assets: ManasAssets,
    verts: np.ndarray,
    rig_type: RigType,
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]],
    include_ik_helpers: bool = True,
) -> List[RigBone]:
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

    # Rigify-style non-deforming IK control targets & pole vectors (parented to Root = index 0!)
    if include_ik_helpers:
        bidx = assets.bone_name_to_idx
        root_pos = bones[0].world_pos
        pelvis_wp = world_positions[bidx["pelvis"]]
        hand_l_wp = world_positions[bidx["hand_l"]]
        hand_r_wp = world_positions[bidx["hand_r"]]
        elbow_l_wp = world_positions[bidx["lowerarm_l"]]
        elbow_r_wp = world_positions[bidx["lowerarm_r"]]
        foot_l_wp = world_positions[bidx["foot_l"]]
        foot_r_wp = world_positions[bidx["foot_r"]]
        knee_l_wp = world_positions[bidx["calf_l"]]
        knee_r_wp = world_positions[bidx["calf_r"]]

        ik_defs = [
            ("CTRL_COG", pelvis_wp),
            ("IK_Hand_L", hand_l_wp),
            ("IK_Hand_R", hand_r_wp),
            ("Pole_Elbow_L", elbow_l_wp + np.array([0.0, 0.0, -0.35], dtype=np.float32)),
            ("Pole_Elbow_R", elbow_r_wp + np.array([0.0, 0.0, -0.35], dtype=np.float32)),
            ("IK_Foot_L", foot_l_wp),
            ("IK_Foot_R", foot_r_wp),
            ("Pole_Knee_L", knee_l_wp + np.array([0.0, 0.0, 0.40], dtype=np.float32)),
            ("Pole_Knee_R", knee_r_wp + np.array([0.0, 0.0, 0.40], dtype=np.float32)),
            ("IK_HandGrip_L", hand_l_wp + np.array([0.06, -0.04, 0.02], dtype=np.float32)),
            ("IK_HandGrip_R", hand_r_wp + np.array([-0.06, -0.04, 0.02], dtype=np.float32)),
        ]
        for ik_name, wp in ik_defs:
            idx = len(bones)
            wp_arr = np.asarray(wp, dtype=np.float32)
            bones.append(
                RigBone(
                    index=idx,
                    internal_name=ik_name,
                    export_name=ik_name,
                    parent_index=0,  # Root space (standard Rigify IK target/pole convention!)
                    world_pos=wp_arr,
                    local_pos=(wp_arr - root_pos).astype(np.float32),
                )
            )

    # Pure leaf Godot 4 Prop Attachment Sockets (parented to hand/head/chest — zero impact on core 53 bones or Mixamo!)
    bidx = assets.bone_name_to_idx
    socket_defs = [
        (
            "Socket_Hand_R",
            bidx["hand_r"],
            world_positions[bidx["hand_r"]] + np.array([0.012, -0.055, 0.052], dtype=np.float32),
        ),
        (
            "Socket_Hand_L",
            bidx["hand_l"],
            world_positions[bidx["hand_l"]] + np.array([-0.012, -0.055, 0.052], dtype=np.float32),
        ),
        (
            "Socket_Head",
            bidx["head"],
            world_positions[bidx["head"]] + np.array([0.0, 0.165, 0.0], dtype=np.float32),
        ),
        (
            "Socket_Back",
            bidx["spine_03"],
            world_positions[bidx["spine_03"]] + np.array([0.0, 0.02, -0.145], dtype=np.float32),
        ),
    ]
    for s_name, p_idx, wp in socket_defs:
        idx = len(bones)
        wp_arr = np.asarray(wp, dtype=np.float32)
        bones.append(
            RigBone(
                index=idx,
                internal_name=s_name,
                export_name=s_name,
                parent_index=int(p_idx),
                world_pos=wp_arr,
                local_pos=(wp_arr - bones[int(p_idx)].world_pos).astype(np.float32),
            )
        )

    return bones


def _make_quat_channel(bone_idx: int, times: np.ndarray, quat_fn) -> AnimationChannelData:
    vals = np.array([quat_fn(float(t)) for t in times], dtype=np.float32)
    return AnimationChannelData(bone_index=bone_idx, path="rotation", times=times, values=_ensure_quat_continuity(vals))


def _make_rot_channel(bone_idx: int, times: np.ndarray, euler_fn) -> AnimationChannelData:
    vals = np.array([euler_xyz_to_quat(*euler_fn(float(t))) for t in times], dtype=np.float32)
    return AnimationChannelData(bone_index=bone_idx, path="rotation", times=times, values=_ensure_quat_continuity(vals))


def _make_trans_channel(bone_idx: int, base_local: np.ndarray, times: np.ndarray, offset_fn) -> AnimationChannelData:
    vals = np.array([base_local + np.asarray(offset_fn(float(t)), dtype=np.float32) for t in times], dtype=np.float32)
    return AnimationChannelData(bone_index=bone_idx, path="translation", times=times, values=vals)


def _cyclic_interp(phase_01: float, keys: List[Tuple[float, float]]) -> float:
    """Periodic cosine-eased keyframe interpolation on [0, 1) for crisp gait cycles."""
    u = phase_01 % 1.0
    pts = list(keys) + [(1.0, keys[0][1])]
    for i in range(len(pts) - 1):
        t0, v0 = pts[i]
        t1, v1 = pts[i + 1]
        if t0 <= u <= t1:
            local = (u - t0) / max(t1 - t0, 1e-6)
            s = local * local * (3.0 - 2.0 * local)
            return v0 + (v1 - v0) * s
    return keys[0][1]


def _slerp(q0: np.ndarray, q1: np.ndarray, t: float) -> np.ndarray:
    dot = float(np.dot(q0, q1))
    q1_use = -q1 if dot < 0.0 else q1
    dot = abs(dot)
    if dot > 0.9995:
        res = q0 + t * (q1_use - q0)
        return (res / max(float(np.linalg.norm(res)), 1e-8)).astype(np.float32)
    theta0 = np.arccos(np.clip(dot, -1.0, 1.0))
    sin0 = np.sin(theta0)
    w0 = np.sin((1.0 - t) * theta0) / sin0
    w1 = np.sin(t * theta0) / sin0
    return (w0 * q0 + w1 * q1_use).astype(np.float32)


def compile_custom_animations(
    bones: List[RigBone],
    custom_clips: List[CustomAnimationClip],
    assets: ManasAssets,
) -> List[AnimationClipData]:
    """
    Compile user-authored keyframed bone tracks from Manas Animation Studio into glTF AnimationClipData.
    Honors per-keyframe interpolation (`smooth` Hermite easing baked at 24fps, `linear`, or `step`).
    """
    lookup: Dict[str, RigBone] = {}
    for b in bones:
        lookup[b.internal_name] = b
        lookup[b.export_name] = b
    for bdef in assets.rig_bones:
        rb = bones[int(bdef["index"])]
        lookup[bdef["name"]] = rb
        lookup[bdef["godot_name"]] = rb
        lookup[bdef["mixamo_name"]] = rb

    compiled: List[AnimationClipData] = []
    for clip in custom_clips:
        channels: List[AnimationChannelData] = []
        for track in clip.tracks:
            bone = lookup.get(track.bone_name)
            if bone is None or not track.keyframes:
                continue
            kfs = sorted(track.keyframes, key=lambda k: k.time)
            if len(kfs) == 1:
                k0 = kfs[0]
                kfs = [k0, k0.model_copy(update={"time": max(clip.duration, k0.time + 0.1)})]

            has_trans = any(k.tx is not None or k.ty is not None or k.tz is not None for k in kfs)
            kf_quats = [euler_xyz_to_quat(np.deg2rad(k.rx), np.deg2rad(k.ry), np.deg2rad(k.rz)) for k in kfs]
            kf_trans = [bone.local_pos + np.array([k.tx or 0.0, k.ty or 0.0, k.tz or 0.0], dtype=np.float32) for k in kfs]

            out_times: List[float] = []
            out_quats: List[np.ndarray] = []
            out_trans: List[np.ndarray] = []

            for i in range(len(kfs) - 1):
                ka, kb = kfs[i], kfs[i + 1]
                dt = max(float(kb.time - ka.time), 1e-4)
                interp = getattr(ka, "interpolation", "smooth")
                if interp == "smooth":
                    steps = max(2, int(round(dt * 24.0)))
                    for s in range(steps):
                        u = s / float(steps)
                        su = u * u * (3.0 - 2.0 * u)
                        out_times.append(float(ka.time + u * dt))
                        out_quats.append(_slerp(kf_quats[i], kf_quats[i + 1], su))
                        if has_trans:
                            out_trans.append((1.0 - su) * kf_trans[i] + su * kf_trans[i + 1])
                elif interp == "step":
                    out_times.append(float(ka.time))
                    out_quats.append(kf_quats[i])
                    if has_trans:
                        out_trans.append(kf_trans[i])
                    if dt > 0.01:
                        out_times.append(float(kb.time - 0.005))
                        out_quats.append(kf_quats[i])
                        if has_trans:
                            out_trans.append(kf_trans[i])
                else:  # linear
                    out_times.append(float(ka.time))
                    out_quats.append(kf_quats[i])
                    if has_trans:
                        out_trans.append(kf_trans[i])

            # Final keyframe
            out_times.append(float(kfs[-1].time))
            out_quats.append(kf_quats[-1])
            if has_trans:
                out_trans.append(kf_trans[-1])

            times_arr = np.asarray(out_times, dtype=np.float32)
            channels.append(
                AnimationChannelData(
                    bone_index=bone.index,
                    path="rotation",
                    times=times_arr,
                    values=_ensure_quat_continuity(np.asarray(out_quats, dtype=np.float32)),
                )
            )
            if has_trans:
                channels.append(
                    AnimationChannelData(
                        bone_index=bone.index,
                        path="translation",
                        times=times_arr,
                        values=np.asarray(out_trans, dtype=np.float32),
                    )
                )
        if channels:
            compiled.append(AnimationClipData(name=clip.name, duration=float(clip.duration), channels=channels))
    return compiled


def generate_animations(
    bones: List[RigBone],
    clip_names: List[AnimationClipName],
    spec: CharacterSpec,
    assets: ManasAssets | None = None,
) -> List[AnimationClipData]:
    """Synthesize biomechanically accurate built-in animations + compile any user-authored custom clips."""
    bmap = {b.internal_name: b for b in bones}
    spring_bones = [b for b in bones if "Spring_" in b.internal_name]
    age_hunch = max(0.0, (spec.body.age - 0.55) / 0.45) * 0.12
    clips: List[AnimationClipData] = []

    def add_rot(ch: list, bname: str, times: np.ndarray, fn):
        if bname in bmap:
            ch.append(_make_rot_channel(bmap[bname].index, times, fn))

    def add_quat(ch: list, bname: str, times: np.ndarray, fn):
        if bname in bmap:
            ch.append(_make_quat_channel(bmap[bname].index, times, fn))

    def add_trans(ch: list, bname: str, times: np.ndarray, fn):
        if bname in bmap:
            b = bmap[bname]
            ch.append(_make_trans_channel(b.index, b.local_pos, times, fn))

    def add_spring_sway(ch: list, times: np.ndarray, freq_hz: float, amp_x: float, amp_z: float):
        for k, sb in enumerate(spring_bones):
            phase = k * 0.6
            add_rot(
                ch, sb.internal_name, times,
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
            add_trans(ch, "pelvis", ts, lambda t: (0.0, 0.005 * np.sin(w * t), 0.0))
            add_rot(ch, "spine_01", ts, lambda t: (age_hunch * 0.4 + 0.02 * np.sin(w * t), 0.018 * np.sin(w * t * 0.5), 0.01 * np.cos(w * t)))
            add_rot(ch, "spine_03", ts, lambda t: (age_hunch * 0.4 + 0.025 * np.sin(w * t - 0.3), 0.0, 0.0))
            add_rot(ch, "head", ts, lambda t: (-age_hunch * 0.35 + 0.025 * np.sin(w * t), 0.05 * np.sin(w * t), 0.02 * np.cos(w * t)))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", 0.03 * np.sin(w * t), 0.0, 0.02 * np.sin(w * t)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", 0.03 * np.sin(w * t), 0.0, -0.02 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.16, 0.0, 0.04))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.16, 0.0, -0.04))
            add_spring_sway(ch, ts, 1.0 / dur, 0.035, 0.025)
            clips.append(AnimationClipData(name="Idle", duration=dur, channels=ch))

        elif clip == "walk":
            # Biomechanically accurate 4-phase Walk Cycle:
            # 0.00 = Left Contact, 0.25 = Left Passing (Right Swing), 0.50 = Right Contact, 0.75 = Right Passing (Left Swing)
            dur = 1.08
            ts = np.linspace(0.0, dur, 33, dtype=np.float32)

            # Thigh X rotation: negative = forward, positive = backward
            thigh_keys = [(0.00, -0.40), (0.14, -0.22), (0.25, 0.02), (0.40, 0.32), (0.50, 0.34), (0.65, 0.08), (0.75, -0.28), (0.90, -0.46)]
            # Knee X rotation: positive = bend backward
            knee_keys = [(0.00, 0.06), (0.12, 0.22), (0.25, 0.08), (0.42, 0.14), (0.55, 0.52), (0.70, 0.88), (0.85, 0.38), (0.95, 0.08)]
            # Foot ankle X rotation: negative = toes up (heel strike), positive = toe push-off
            foot_keys = [(0.00, -0.18), (0.12, 0.04), (0.25, 0.0), (0.45, 0.24), (0.62, 0.12), (0.78, -0.10)]
            # Arm sagittal swing (negative = forward, positive = back): opposite to same-side leg!
            arm_keys = [(0.00, 0.32), (0.25, 0.0), (0.50, -0.36), (0.75, 0.0)]
            elbow_keys = [(0.00, -0.14), (0.25, -0.24), (0.50, -0.48), (0.75, -0.24)]

            add_trans(
                ch, "pelvis", ts,
                lambda t: (
                    0.016 * np.sin(2.0 * np.pi * (t / dur)),
                    -0.024 + 0.028 * (0.5 - 0.5 * np.cos(4.0 * np.pi * (t / dur))),
                    0.0,
                ),
            )
            add_rot(
                ch, "pelvis", ts,
                lambda t: (
                    0.03 + age_hunch * 0.2,
                    0.09 * np.cos(2.0 * np.pi * (t / dur)),
                    -0.035 * np.sin(2.0 * np.pi * (t / dur)),
                ),
            )
            add_rot(
                ch, "spine_02", ts,
                lambda t: (
                    0.03 + age_hunch * 0.4,
                    -0.11 * np.cos(2.0 * np.pi * (t / dur)),
                    0.025 * np.sin(2.0 * np.pi * (t / dur)),
                ),
            )
            add_rot(ch, "head", ts, lambda t: (-0.02 - age_hunch * 0.25, 0.03 * np.cos(2.0 * np.pi * (t / dur)), 0.0))

            # Left leg (phase u) & Right leg (phase u + 0.5)
            add_rot(ch, "thigh_l", ts, lambda t: (_cyclic_interp(t / dur, thigh_keys), 0.0, 0.015))
            add_rot(ch, "thigh_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, thigh_keys), 0.0, -0.015))
            add_rot(ch, "calf_l", ts, lambda t: (_cyclic_interp(t / dur, knee_keys), 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, knee_keys), 0.0, 0.0))
            add_rot(ch, "foot_l", ts, lambda t: (_cyclic_interp(t / dur, foot_keys), 0.0, 0.0))
            add_rot(ch, "foot_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, foot_keys), 0.0, 0.0))

            # Clean sagittal counter-swinging arms (lowered from A-pose FIRST, then swung forward/back!)
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", _cyclic_interp(t / dur, arm_keys)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", _cyclic_interp(t / dur + 0.5, arm_keys)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (_cyclic_interp(t / dur, elbow_keys), 0.0, 0.04))
            add_rot(ch, "lowerarm_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, elbow_keys), 0.0, -0.04))

            add_spring_sway(ch, ts, 2.0 / dur, 0.14, 0.08)
            clips.append(AnimationClipData(name="Walk", duration=dur, channels=ch))

        elif clip == "run":
            # Biomechanically accurate Athletic Run Cycle with proper knee drive, heel kick & pumping elbows!
            dur = 0.68
            ts = np.linspace(0.0, dur, 29, dtype=np.float32)

            thigh_keys = [(0.00, -0.68), (0.14, -0.32), (0.28, 0.18), (0.45, 0.56), (0.62, 0.20), (0.78, -0.58), (0.90, -0.82)]
            knee_keys = [(0.00, 0.22), (0.14, 0.52), (0.30, 0.20), (0.50, 0.78), (0.68, 1.52), (0.84, 0.85), (0.94, 0.28)]
            foot_keys = [(0.00, -0.15), (0.15, 0.05), (0.38, 0.35), (0.68, 0.20), (0.88, -0.10)]
            arm_keys = [(0.00, 0.68), (0.25, 0.05), (0.50, -0.78), (0.75, 0.05)]
            elbow_keys = [(0.00, -0.95), (0.25, -1.18), (0.50, -1.35), (0.75, -1.12)]

            add_trans(
                ch, "pelvis", ts,
                lambda t: (
                    0.015 * np.sin(2.0 * np.pi * (t / dur)),
                    -0.068 + 0.072 * (0.5 - 0.5 * np.cos(4.0 * np.pi * (t / dur) - 0.6)),
                    0.0,
                ),
            )
            add_rot(ch, "pelvis", ts, lambda t: (0.12, 0.14 * np.cos(2.0 * np.pi * (t / dur)), -0.04 * np.sin(2.0 * np.pi * (t / dur))))
            add_rot(ch, "spine_02", ts, lambda t: (0.14, -0.18 * np.cos(2.0 * np.pi * (t / dur)), 0.03 * np.sin(2.0 * np.pi * (t / dur))))
            add_rot(ch, "head", ts, lambda t: (-0.18, 0.05 * np.cos(2.0 * np.pi * (t / dur)), 0.0))

            add_rot(ch, "thigh_l", ts, lambda t: (_cyclic_interp(t / dur, thigh_keys), 0.0, 0.02))
            add_rot(ch, "thigh_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, thigh_keys), 0.0, -0.02))
            add_rot(ch, "calf_l", ts, lambda t: (_cyclic_interp(t / dur, knee_keys), 0.0, 0.0))
            add_rot(ch, "calf_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, knee_keys), 0.0, 0.0))
            add_rot(ch, "foot_l", ts, lambda t: (_cyclic_interp(t / dur, foot_keys), 0.0, 0.0))
            add_rot(ch, "foot_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, foot_keys), 0.0, 0.0))

            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", _cyclic_interp(t / dur, arm_keys), abduc_z=0.08))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", _cyclic_interp(t / dur + 0.5, arm_keys), abduc_z=-0.08))
            add_rot(ch, "lowerarm_l", ts, lambda t: (_cyclic_interp(t / dur, elbow_keys), -0.12, 0.06))
            add_rot(ch, "lowerarm_r", ts, lambda t: (_cyclic_interp(t / dur + 0.5, elbow_keys), 0.12, -0.06))

            add_spring_sway(ch, ts, 2.0 / dur, 0.26, 0.14)
            clips.append(AnimationClipData(name="Run", duration=dur, channels=ch))

        elif clip == "namaste":
            dur = 2.4
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)

            def env(t: float) -> float:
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
            add_rot(ch, "neck_01", ts, lambda t: (0.15 * bow_env(t), 0.0, 0.0))
            add_rot(ch, "head", ts, lambda t: (0.16 * bow_env(t), 0.0, 0.0))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.52 * env(t), yaw_y=-0.35 * env(t), abduc_z=0.22 * env(t)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.52 * env(t), yaw_y=0.35 * env(t), abduc_z=-0.22 * env(t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.18 - 1.10 * env(t), -0.95 * env(t), 0.25 * env(t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.18 - 1.10 * env(t), 0.95 * env(t), -0.25 * env(t)))
            add_rot(ch, "hand_l", ts, lambda t: (0.0, 0.0, 0.35 * env(t)))
            add_rot(ch, "hand_r", ts, lambda t: (0.0, 0.0, -0.35 * env(t)))
            add_spring_sway(ch, ts, 1.0 / dur, 0.05, 0.03)
            clips.append(AnimationClipData(name="Namaste", duration=dur, channels=ch))

        elif clip == "head_wobble":
            dur = 2.0
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "neck_01", ts, lambda t: (0.04 * np.sin(2.0 * w * t), 0.04 * np.sin(w * t), 0.16 * np.sin(w * t)))
            add_rot(ch, "head", ts, lambda t: (0.05 * np.cos(2.0 * w * t), 0.09 * np.sin(w * t - 0.4), 0.22 * np.sin(w * t - 0.25)))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", 0.02, 0.0, 0.02 * np.sin(w * t)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", 0.02, 0.0, -0.02 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.22, 0.0, 0.04))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.22, 0.0, -0.04))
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
            add_rot(ch, "spine_01", ts, lambda t: (0.05 + age_hunch * 0.4 + 0.02 * np.sin(w * t), 0.0, 0.0))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.22))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.22))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.75, -0.15, 0.06))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.75, 0.15, -0.06))
            clips.append(AnimationClipData(name="SitChair", duration=dur, channels=ch))

        elif clip == "sit_crosslegged":
            dur = 2.4
            ts = np.linspace(0.0, dur, 15, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, -0.68 + 0.004 * np.sin(w * t), 0.0))
            add_rot(ch, "thigh_l", ts, lambda t: (-1.35, -0.58, 0.55))
            add_rot(ch, "thigh_r", ts, lambda t: (-1.35, 0.58, -0.55))
            add_rot(ch, "calf_l", ts, lambda t: (1.95, 0.25, -0.20))
            add_rot(ch, "calf_r", ts, lambda t: (1.95, -0.25, 0.20))
            add_rot(ch, "spine_01", ts, lambda t: (0.04 + 0.02 * np.sin(w * t), 0.0, 0.0))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.18))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.18))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.65, -0.20, 0.08))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.65, 0.20, -0.08))
            clips.append(AnimationClipData(name="SitCrossLegged", duration=dur, channels=ch))

        elif clip == "squat":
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
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.52))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.52))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.55, -0.25, 0.0))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.55, 0.25, 0.0))
            clips.append(AnimationClipData(name="Squat", duration=dur, channels=ch))

        elif clip == "talk_gesture":
            dur = 2.4
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "spine_02", ts, lambda t: (0.04, 0.08 * np.sin(w * t), 0.02 * np.cos(w * t)))
            add_rot(ch, "head", ts, lambda t: (0.05 * np.sin(2 * w * t), 0.10 * np.sin(w * t), 0.08 * np.cos(w * t)))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.30 - 0.15 * np.sin(w * t), abduc_z=0.12 + 0.08 * np.cos(w * t)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.35 - 0.20 * np.cos(w * t), abduc_z=-0.12 - 0.08 * np.sin(w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.85 - 0.20 * np.sin(2 * w * t), -0.22, 0.08))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.95 - 0.25 * np.cos(2 * w * t), 0.22, -0.08))
            clips.append(AnimationClipData(name="TalkGesture", duration=dur, channels=ch))

        elif clip == "wave":
            dur = 1.8
            ts = np.linspace(0.0, dur, 25, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_rot(ch, "spine_02", ts, lambda t: (0.0, -0.06, -0.04))
            add_rot(ch, "head", ts, lambda t: (-0.04, 0.08, 0.05 * np.sin(2 * w * t)))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", 0.02))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.20, 0.0, 0.04))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.25, abduc_z=-1.65 + 0.08 * np.sin(3 * w * t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.25, 0.15, -0.65 + 0.35 * np.sin(3 * w * t)))
            add_rot(ch, "hand_r", ts, lambda t: (0.0, 0.0, 0.22 * np.sin(3 * w * t - 0.4)))
            clips.append(AnimationClipData(name="Wave", duration=dur, channels=ch))

        elif clip == "celebrate":
            dur = 1.6
            ts = np.linspace(0.0, dur, 21, dtype=np.float32)
            w = 2.0 * np.pi / dur
            add_trans(ch, "pelvis", ts, lambda t: (0.0, 0.06 * abs(np.sin(2 * w * t)), 0.0))
            add_rot(ch, "spine_02", ts, lambda t: (-0.06, 0.08 * np.sin(w * t), 0.06 * np.cos(w * t)))
            add_quat(ch, "upperarm_l", ts, lambda t: _arm_swing_quat("l", -0.20, abduc_z=1.75 + 0.18 * np.sin(2 * w * t)))
            add_quat(ch, "upperarm_r", ts, lambda t: _arm_swing_quat("r", -0.20, abduc_z=-1.75 - 0.18 * np.sin(2 * w * t)))
            add_rot(ch, "lowerarm_l", ts, lambda t: (-0.25, -0.10, 0.22 * np.cos(2 * w * t)))
            add_rot(ch, "lowerarm_r", ts, lambda t: (-0.25, 0.10, -0.22 * np.cos(2 * w * t)))
            add_spring_sway(ch, ts, 2.0 / dur, 0.22, 0.14)
            clips.append(AnimationClipData(name="Celebrate", duration=dur, channels=ch))

    # Append any user-authored custom keyframe animations!
    if spec.export.custom_animations and assets is not None:
        clips.extend(compile_custom_animations(bones, spec.export.custom_animations, assets))

    return clips
