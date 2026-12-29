"""
Parametric Indian & everyday clothing generator built on MakeHuman's morphed helper shells
(helper_tights + helper_skirt) + sculpted draped layers (saree pallu, dupatta, gamcha, shawl)
+ footwear (chappal, mojari, sneakers, formal shoes) + hidden-body culling.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np

from .assets import ManasAssets
from .mesh_ops import MeshPart, build_parametric_tube, compute_smooth_normals, extract_submesh_from_makehuman
from .schema import CharacterSpec


@dataclass
class ClothingBuildResult:
    parts: List[MeshPart]
    hidden_body_face_mask: np.ndarray  # bool mask over body tris (True = hidden, cullable)
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]]  # chain_name -> [(bone_name, head_pos), ...]


def _bone_pos(assets: ManasAssets, verts: np.ndarray, bone_name: str, which: str = "head") -> np.ndarray:
    b = assets.rig_bones[assets.bone_name_to_idx[bone_name]]
    idxs = b["head_verts"] if which == "head" else b["tail_verts"]
    return verts[idxs].mean(axis=0).astype(np.float32)


def _inflate_along_normals(part: MeshPart, offset_m: float, radial_flare: float = 0.0, flare_y_start: float = 0.0, flare_y_end: float = 0.0) -> MeshPart:
    if len(part.positions) == 0:
        return part
    pos = part.positions.copy()
    nrm = compute_smooth_normals(pos, part.indices)
    pos += nrm * float(offset_m)
    if abs(radial_flare) > 1e-5 and flare_y_start > flare_y_end:
        t = np.clip((flare_y_start - pos[:, 1]) / max(flare_y_start - flare_y_end, 1e-4), 0.0, 1.0)
        cx = 0.0
        cz = float(np.median(pos[:, 2]))
        dx = pos[:, 0] - cx
        dz = pos[:, 2] - cz
        pos[:, 0] += dx * (radial_flare * t)
        pos[:, 2] += dz * (radial_flare * t)
    new_nrm = compute_smooth_normals(pos, part.indices)
    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=pos.astype(np.float32),
        normals=new_nrm,
        uvs=part.uvs,
        indices=part.indices,
        joints=part.joints,
        weights=part.weights,
        morph_deltas=part.morph_deltas,
        double_sided=part.double_sided,
    )


def _cylindrical_uv(positions: np.ndarray, y_min: float, y_max: float) -> np.ndarray:
    """Clean cylindrical UV mapping (U wraps around torso/legs, V runs 0 at top -> 1 at hem so zari borders sit cleanly at hem!)."""
    if len(positions) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    cz = float(np.median(positions[:, 2]))
    angles = np.arctan2(positions[:, 0], positions[:, 2] - cz)  # -pi..pi
    u = (angles / (2.0 * np.pi) + 0.5) % 1.0
    v = np.clip((y_max - positions[:, 1]) / max(y_max - y_min, 1e-4), 0.0, 1.0)
    return np.stack([u, v], axis=1).astype(np.float32)


def _classify_tights_faces(assets: ManasAssets, verts: np.ndarray):
    """Compute per-triangle anatomical metrics on helper_tights."""
    grp = assets.groups["helper_tights"]
    tris_v = grp["tris_v"]
    centroids = verts[tris_v].mean(axis=1)  # (F, 3)

    neck = _bone_pos(assets, verts, "neck_01", "head")
    pelvis = _bone_pos(assets, verts, "pelvis", "head")
    spine1 = _bone_pos(assets, verts, "spine_01", "head")
    spine2 = _bone_pos(assets, verts, "spine_02", "head")
    spine3 = _bone_pos(assets, verts, "spine_03", "head")
    sh_l = _bone_pos(assets, verts, "upperarm_l", "head")
    el_l = _bone_pos(assets, verts, "lowerarm_l", "head")
    hand_l = _bone_pos(assets, verts, "hand_l", "head")
    knee_l = _bone_pos(assets, verts, "calf_l", "head")
    ankle_l = _bone_pos(assets, verts, "foot_l", "head")

    # Determine if each face belongs to arms using dominant bone weights
    b_idx = assets.bone_name_to_idx
    arm_bones = {
        b_idx["upperarm_l"], b_idx["upperarm_r"],
        b_idx["lowerarm_l"], b_idx["lowerarm_r"],
        b_idx["hand_l"], b_idx["hand_r"],
    }
    leg_bones = {
        b_idx["thigh_l"], b_idx["thigh_r"],
        b_idx["calf_l"], b_idx["calf_r"],
        b_idx["foot_l"], b_idx["foot_r"],
        b_idx["ball_l"], b_idx["ball_r"],
    }

    dom_bone = assets.joints[tris_v[:, 0], 0]
    is_arm = np.isin(dom_bone, list(arm_bones))
    is_leg = np.isin(dom_bone, list(leg_bones))

    # Normalized distance along arm from shoulder (0.0) to wrist (1.0)
    arm_len = float(np.linalg.norm(el_l - sh_l) + np.linalg.norm(hand_l - el_l))
    arm_dist = np.abs(centroids[:, 0]) - abs(float(sh_l[0]))
    arm_t = np.clip(arm_dist / max(float(abs(hand_l[0]) - abs(sh_l[0])), 0.12), 0.0, 1.0)

    return {
        "centroids": centroids,
        "is_arm": is_arm,
        "is_leg": is_leg,
        "arm_t": arm_t,
        "y_neck": float(neck[1]),
        "y_chest": float(spine3[1]),
        "y_underbust": float(spine2[1]),
        "y_waist": float(spine1[1]),
        "y_pelvis": float(pelvis[1]),
        "y_knee": float(knee_l[1]),
        "y_ankle": float(ankle_l[1]),
        "sh_x": abs(float(sh_l[0])),
        "arm_len": arm_len,
    }


def _build_top(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float]:
    """
    Build parametric top garment (kurta_long, kurta_short, tshirt, collared_shirt,
    nehru_jacket, choli_blouse, saree_blouse, sherwani).
    Returns (MeshPart, y_hem, sleeve_cutoff_t).
    """
    top = spec.clothing.top
    if top == "none":
        return None, 99.0, -1.0

    c = tinfo["centroids"]
    y = c[:, 1]
    is_arm = tinfo["is_arm"]
    arm_t = tinfo["arm_t"]

    y_neck = tinfo["y_neck"]
    y_waist = tinfo["y_waist"]
    y_pelvis = tinfo["y_pelvis"]
    y_knee = tinfo["y_knee"]
    y_underbust = tinfo["y_underbust"]

    sleeve_len = float(spec.clothing.top_sleeve_length)
    ease = float(spec.clothing.top_ease)

    # Configure silhouette parameters per top style
    use_skirt_extension = False
    collar_height = 0.0
    if top == "kurta_long":
        y_hem = y_knee + (y_pelvis - y_knee) * 0.22
        offset = 0.011 + 0.010 * ease
        flare = 0.14 + 0.08 * ease
        use_skirt_extension = True
        collar_height = 0.024
    elif top == "sherwani":
        y_hem = y_knee + (y_pelvis - y_knee) * 0.12
        offset = 0.015 + 0.010 * ease
        flare = 0.16 + 0.06 * ease
        use_skirt_extension = True
        collar_height = 0.032
        sleeve_len = max(sleeve_len, 0.85)
    elif top == "kurta_short":
        y_hem = y_pelvis - 0.06
        offset = 0.010 + 0.009 * ease
        flare = 0.08 + 0.06 * ease
        collar_height = 0.020
    elif top == "tshirt":
        y_hem = y_pelvis - 0.02
        offset = 0.008 + 0.008 * ease
        flare = 0.03
        sleeve_len = min(sleeve_len, 0.45) if sleeve_len > 0.5 else sleeve_len
    elif top == "collared_shirt":
        y_hem = y_pelvis - 0.04
        offset = 0.009 + 0.008 * ease
        flare = 0.04
        collar_height = 0.026
    elif top == "nehru_jacket":
        y_hem = y_pelvis - 0.04
        offset = 0.016 + 0.007 * ease
        flare = 0.05
        sleeve_len = 0.0
        collar_height = 0.028
    elif top in ("choli_blouse", "saree_blouse"):
        y_hem = y_underbust - 0.015
        offset = 0.006 + 0.004 * ease
        flare = 0.0
        sleeve_len = min(sleeve_len, 0.48)
    else:
        return None, 99.0, -1.0

    # Upper torso & sleeves from helper_tights
    y_tights_bottom = y_pelvis if use_skirt_extension else y_hem
    y_top_max = y_neck + collar_height

    # Neck scoop cutout in front (deeper for saree_blouse / tshirt, tighter for mandarin kurta/sherwani)
    front_scoop = 0.055 if top in ("choli_blouse", "saree_blouse") else (0.032 if top == "tshirt" else 0.012)
    neck_cut = (y > (y_neck - front_scoop)) & (c[:, 2] > 0.035) & (np.abs(c[:, 0]) < 0.068)

    torso_mask = (~is_arm) & (y >= y_tights_bottom) & (y <= y_top_max) & (~neck_cut)
    if sleeve_len > 0.03:
        arm_mask = is_arm & (arm_t <= sleeve_len) & (y <= y_top_max)
    else:
        arm_mask = np.zeros_like(torso_mask)

    face_mask = torso_mask | arm_mask
    grp_t = assets.groups["helper_tights"]
    upper_part = extract_submesh_from_makehuman(
        name="Top_Upper",
        material_name="Top",
        all_verts=verts,
        all_uvs=assets.base_uvs,
        all_joints=assets.joints,
        all_weights=assets.weights,
        tris_v=grp_t["tris_v"],
        tris_vt=grp_t["tris_vt"],
        face_mask=face_mask,
        morph_deltas_full=morph_deltas_full,
        double_sided=True,
    )
    upper_part = _inflate_along_normals(upper_part, offset_m=offset, radial_flare=flare * 0.4, flare_y_start=y_waist, flare_y_end=y_tights_bottom)

    parts_to_combine = [upper_part]

    # Long Kurta / Sherwani lower skirt flare from helper_skirt (eliminates leg-crotch tightness!)
    if use_skirt_extension:
        grp_s = assets.groups["helper_skirt"]
        sc = verts[grp_s["tris_v"]].mean(axis=1)
        s_mask = (sc[:, 1] >= y_hem) & (sc[:, 1] <= y_waist + 0.065)
        lower_part = extract_submesh_from_makehuman(
            name="Top_Lower",
            material_name="Top",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=grp_s["tris_v"],
            tris_vt=grp_s["tris_vt"],
            face_mask=s_mask,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        lower_part = _inflate_along_normals(lower_part, offset_m=offset + 0.010, radial_flare=flare, flare_y_start=y_waist + 0.05, flare_y_end=y_hem)
        # Clean tailored straight hem (smooths sawtooth triangulation edge)
        if len(lower_part.positions) > 0:
            near_hem = lower_part.positions[:, 1] < (y_hem + 0.032)
            lower_part.positions[near_hem, 1] = np.maximum(lower_part.positions[near_hem, 1], y_hem)
        parts_to_combine.append(lower_part)

    # Combine upper + lower and assign clean cylindrical UVs so zari hem borders align perfectly!
    from .mesh_ops import merge_mesh_parts
    merged = merge_mesh_parts(parts_to_combine, name="Top", material_name="Top")
    if len(merged.positions) > 0:
        merged.uvs = _cylindrical_uv(merged.positions, y_min=y_hem, y_max=y_top_max)
        merged.double_sided = True
    return merged, y_hem, sleeve_len


def _build_bottom(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float]:
    """
    Build parametric bottom garment:
    jeans, trousers, pajama, salwar, churidar, shorts (from helper_tights)
    dhoti, lungi, saree_skirt (from helper_skirt with sculptural pleats & folds!).
    Returns (MeshPart, y_top, y_bottom).
    """
    bot = spec.clothing.bottom
    if bot == "none":
        return None, -1.0, 99.0

    y_waist = tinfo["y_waist"]
    y_pelvis = tinfo["y_pelvis"]
    y_knee = tinfo["y_knee"]
    y_ankle = tinfo["y_ankle"]
    ease = float(spec.clothing.bottom_ease)

    if bot in ("dhoti", "lungi", "saree_skirt"):
        grp_s = assets.groups["helper_skirt"]
        sc = verts[grp_s["tris_v"]].mean(axis=1)
        y_top = y_waist + 0.015
        y_bot = y_ankle + (0.04 if bot == "dhoti" else 0.01)
        s_mask = (sc[:, 1] >= y_bot) & (sc[:, 1] <= y_top)
        part = extract_submesh_from_makehuman(
            name="Bottom",
            material_name="Bottom",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=grp_s["tris_v"],
            tris_vt=grp_s["tris_vt"],
            face_mask=s_mask,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        if len(part.positions) > 0:
            pos = part.positions.copy()
            cz = float(np.median(pos[:, 2]))
            angles = np.arctan2(pos[:, 0], pos[:, 2] - cz)
            t_down = np.clip((y_top - pos[:, 1]) / max(y_top - y_bot, 0.1), 0.0, 1.0)
            nrm = compute_smooth_normals(pos, part.indices)

            if bot == "saree_skirt":
                # Sculpted front vertical pleats around angle ~ 0 (+Z)
                front_weight = np.exp(-((angles / 0.42) ** 2))
                pleat_wave = np.sin(angles * 28.0) * 0.0085 * front_weight * (0.3 + 0.7 * t_down)
                pos += nrm * (0.010 + 0.005 * ease + pleat_wave)[:, None]
                # Slight graceful flare near ankles
                pos[:, 0] *= 1.0 + 0.08 * t_down
            elif bot == "dhoti":
                # Center-front tucked dhoti pleat + side drape volume
                front_fold = np.exp(-((angles / 0.35) ** 2)) * np.cos(angles * 18.0) * 0.010 * t_down
                side_billow = np.sin(t_down * np.pi) * 0.016 * (0.4 + 0.6 * ease)
                pos += nrm * (0.012 + side_billow + front_fold)[:, None]
            elif bot == "lungi":
                # Straight wrapped tube with subtle front overlap ridge
                overlap = np.exp(-(((angles - 0.25) / 0.12) ** 2)) * 0.007
                pos += nrm * (0.012 + 0.007 * ease + overlap)[:, None]

            part.positions = pos.astype(np.float32)
            part.normals = compute_smooth_normals(part.positions, part.indices)
            part.uvs = _cylindrical_uv(part.positions, y_min=y_bot, y_max=y_top)
            part.double_sided = True
        return part, y_top, y_bot

    # Fitted / tailored trousers from helper_tights
    c = tinfo["centroids"]
    y = c[:, 1]
    is_arm = tinfo["is_arm"]
    tuck_under = 0.025 if spec.clothing.top in ("kurta_long", "sherwani", "kurta_short") else 0.0
    y_top = y_waist + 0.01 - tuck_under
    if bot == "shorts":
        y_bot = y_knee + 0.05
        offset = 0.008 + 0.008 * ease
    elif bot == "jeans":
        y_bot = y_ankle + 0.01
        offset = 0.007 + 0.005 * ease
    elif bot == "trousers":
        y_bot = y_ankle + 0.005
        offset = 0.009 + 0.007 * ease
    elif bot == "pajama":
        y_bot = y_ankle + 0.01
        offset = 0.010 + 0.008 * ease
    elif bot == "salwar":
        y_bot = y_ankle + 0.015
        offset = 0.013 + 0.011 * ease
    elif bot == "churidar":
        y_bot = y_ankle + 0.005
        offset = 0.005 + 0.003 * ease
    else:
        return None, -1.0, 99.0

    b_mask = (~is_arm) & (y >= y_bot) & (y <= y_top)
    grp_t = assets.groups["helper_tights"]
    part = extract_submesh_from_makehuman(
        name="Bottom",
        material_name="Bottom",
        all_verts=verts,
        all_uvs=assets.base_uvs,
        all_joints=assets.joints,
        all_weights=assets.weights,
        tris_v=grp_t["tris_v"],
        tris_vt=grp_t["tris_vt"],
        face_mask=b_mask,
        morph_deltas_full=morph_deltas_full,
        double_sided=True,
    )
    if len(part.positions) > 0:
        pos = part.positions.copy()
        nrm = compute_smooth_normals(pos, part.indices)
        t_leg = np.clip((y_pelvis - pos[:, 1]) / max(y_pelvis - y_bot, 0.1), 0.0, 1.0)

        if bot == "salwar":
            # Full airy thigh/knee balloon tapering neatly at ankle!
            billow = np.sin(t_leg * np.pi) * (0.022 + 0.014 * ease)
            pos += nrm * (offset + billow)[:, None]
        elif bot == "churidar":
            # Snug leg with gathered horizontal bangle rings near ankle (t_leg > 0.72)
            gather = np.where(t_leg > 0.70, np.sin(t_leg * 65.0) * 0.0045 + 0.003, 0.0)
            pos += nrm * (offset + gather)[:, None]
        else:
            pos += nrm * float(offset)

        # Clean ankle hem alignment
        near_bot = pos[:, 1] < (y_bot + 0.022)
        pos[near_bot, 1] = np.maximum(pos[near_bot, 1], y_bot)

        part.positions = pos.astype(np.float32)
        part.normals = compute_smooth_normals(part.positions, part.indices)
        part.uvs = _cylindrical_uv(part.positions, y_min=y_bot, y_max=y_top)
        part.double_sided = True

    return part, y_top, y_bot


def _build_ribbon_mesh(
    name: str,
    material_name: str,
    spine_pts: np.ndarray,
    widths: np.ndarray,
    normals_hint: np.ndarray,
    bone_indices: np.ndarray,
    bone_weights: np.ndarray,
    width_segs: int = 5,
) -> MeshPart:
    """Build a sculpted draped fabric ribbon mesh (saree pallu, dupatta, gamcha, shawl)."""
    n_len = len(spine_pts)
    positions = []
    uvs = []
    joints = []
    weights = []

    for i in range(n_len):
        if i == 0:
            tang = spine_pts[1] - spine_pts[0]
        elif i == n_len - 1:
            tang = spine_pts[-1] - spine_pts[-2]
        else:
            tang = spine_pts[i + 1] - spine_pts[i - 1]
        tang /= max(float(np.linalg.norm(tang)), 1e-6)

        n_h = normals_hint[i]
        side = np.cross(tang, n_h)
        s_len = float(np.linalg.norm(side))
        if s_len < 1e-5:
            side = np.array([1.0, 0.0, 0.0], dtype=np.float32)
        else:
            side /= s_len
        out_n = np.cross(side, tang)
        out_n /= max(float(np.linalg.norm(out_n)), 1e-6)

        v_coord = i / max(n_len - 1, 1)
        w_half = widths[i] * 0.5
        for j in range(width_segs + 1):
            u_coord = j / width_segs
            s_val = (u_coord - 0.5) * 2.0  # -1..+1
            # Subtle cloth pleat ripple across width
            ripple = np.cos(u_coord * np.pi * 4.0) * 0.0035
            curve = (1.0 - s_val * s_val) * 0.006
            p = spine_pts[i] + side * (s_val * w_half) + out_n * (ripple + curve)
            positions.append(p)
            uvs.append([u_coord, v_coord])
            joints.append(bone_indices[i])
            weights.append(bone_weights[i])

    stride = width_segs + 1
    tris = []
    for i in range(n_len - 1):
        for j in range(width_segs):
            a = i * stride + j
            b = a + 1
            c = (i + 1) * stride + j
            d = c + 1
            tris.append([a, c, b])
            tris.append([b, c, d])

    pos_arr = np.asarray(positions, dtype=np.float32)
    tri_arr = np.asarray(tris, dtype=np.uint32)
    nrm_arr = compute_smooth_normals(pos_arr, tri_arr)
    return MeshPart(
        name=name,
        material_name=material_name,
        positions=pos_arr,
        normals=nrm_arr,
        uvs=np.asarray(uvs, dtype=np.float32),
        indices=tri_arr,
        joints=np.asarray(joints, dtype=np.uint8),
        weights=np.asarray(weights, dtype=np.float32),
        double_sided=True,
    )


def _build_drape(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    next_spring_bone_idx: int,
) -> Tuple[Optional[MeshPart], Dict[str, List[Tuple[str, np.ndarray]]]]:
    """
    Build sculpted Indian drapes (saree_pallu, dupatta_shoulder, dupatta_neck, gamcha_shoulder, shawl)
    with trailing vertices optionally skinned to Godot SpringBoneSimulator3D bone chains!
    """
    drape = spec.clothing.drape
    if drape == "none":
        return None, {}

    pelvis = _bone_pos(assets, verts, "pelvis", "head")
    spine2 = _bone_pos(assets, verts, "spine_02", "head")
    spine3 = _bone_pos(assets, verts, "spine_03", "head")
    neck = _bone_pos(assets, verts, "neck_01", "head")
    sh_l = _bone_pos(assets, verts, "upperarm_l", "head")
    sh_r = _bone_pos(assets, verts, "upperarm_r", "head")

    # Estimate torso front/back surface offsets dynamically from morphed body vertices!
    body_v = verts[assets.groups["body"]["verts"]]
    torso_band = body_v[(body_v[:, 1] > pelvis[1]) & (body_v[:, 1] < neck[1]) & (np.abs(body_v[:, 0]) < abs(sh_l[0]) * 0.85)]
    z_front = float(np.percentile(torso_band[:, 2], 98)) + 0.024 if len(torso_band) else 0.16
    z_back = float(np.percentile(torso_band[:, 2], 2)) - 0.024 if len(torso_band) else -0.11
    x_hip_r = -abs(float(sh_r[0])) * 0.92
    x_sh_l = abs(float(sh_l[0])) * 0.72
    x_sh_r = -abs(float(sh_r[0])) * 0.72

    b_idx = assets.bone_name_to_idx
    use_spring = spec.export.include_spring_bones
    sp1 = next_spring_bone_idx if use_spring else b_idx["spine_03"]
    sp2 = (next_spring_bone_idx + 1) if use_spring else b_idx["spine_02"]
    sp3 = (next_spring_bone_idx + 2) if use_spring else b_idx["spine_01"]

    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}

    if drape == "saree_pallu":
        # Sweeps from right waist/hip diagonally across chest -> over left shoulder -> cascades down back!
        ctrl = np.array(
            [
                [x_hip_r, pelvis[1] + 0.02, z_front * 0.65],
                [x_hip_r * 0.45, spine2[1] - 0.02, z_front + 0.012],
                [0.02, spine3[1] + 0.02, z_front + 0.018],
                [x_sh_l * 0.82, sh_l[1] + 0.055, z_front * 0.55],
                [x_sh_l * 0.92, sh_l[1] + 0.072, 0.0],
                [x_sh_l * 0.92, sh_l[1] + 0.02, z_back - 0.008],
                [x_sh_l * 0.82, spine2[1], z_back - 0.025],
                [x_sh_l * 0.70, pelvis[1] - 0.04, z_back - 0.042],
                [x_sh_l * 0.62, pelvis[1] - 0.24, z_back - 0.055],
            ],
            dtype=np.float32,
        )
        widths = np.array([0.22, 0.25, 0.26, 0.19, 0.16, 0.20, 0.26, 0.30, 0.32], dtype=np.float32)
        nhints = np.array(
            [
                [0.0, 0.0, 1.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.15, 1.0],
                [0.0, 0.5, 0.8],
                [0.0, 1.0, 0.0],
                [0.0, 0.2, -1.0],
                [0.0, 0.0, -1.0],
                [0.0, 0.0, -1.0],
                [0.0, 0.0, -1.0],
            ],
            dtype=np.float32,
        )
        bones = [
            ([b_idx["pelvis"], b_idx["spine_01"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_01"], b_idx["spine_02"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["spine_02"], b_idx["spine_03"], 0, 0], [0.4, 0.6, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["clavicle_l"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["clavicle_l"], b_idx["spine_03"], 0, 0], [0.7, 0.3, 0.0, 0.0]),
            ([b_idx["spine_03"], sp1, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([sp1, sp2, 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([sp2, sp3, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([sp3, 0, 0, 0], [1.0, 0.0, 0.0, 0.0]),
        ]
        if use_spring:
            spring_chains["Drape"] = [
                ("Drape_Spring_01", ctrl[5]),
                ("Drape_Spring_02", ctrl[7]),
                ("Drape_Spring_03", ctrl[8]),
            ]

    elif drape in ("dupatta_shoulder", "gamcha_shoulder"):
        w_base = 0.14 if drape == "gamcha_shoulder" else 0.19
        y_drop = pelvis[1] - (0.04 if drape == "gamcha_shoulder" else 0.18)
        ctrl = np.array(
            [
                [x_sh_l * 0.85, y_drop, z_front + 0.015],
                [x_sh_l * 0.88, spine2[1], z_front + 0.016],
                [x_sh_l * 0.90, spine3[1] + 0.04, z_front + 0.012],
                [x_sh_l * 0.90, sh_l[1] + 0.075, 0.01],
                [x_sh_l * 0.88, sh_l[1] + 0.01, z_back - 0.012],
                [x_sh_l * 0.84, spine2[1], z_back - 0.025],
                [x_sh_l * 0.78, y_drop, z_back - 0.040],
            ],
            dtype=np.float32,
        )
        widths = np.array([w_base * 1.1, w_base, w_base * 0.9, w_base * 0.85, w_base * 0.95, w_base * 1.05, w_base * 1.15], dtype=np.float32)
        nhints = np.array(
            [
                [0.0, 0.0, 1.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.2, 1.0],
                [0.0, 1.0, 0.0],
                [0.0, 0.2, -1.0],
                [0.0, 0.0, -1.0],
                [0.0, 0.0, -1.0],
            ],
            dtype=np.float32,
        )
        bones = [
            ([b_idx["spine_01"], b_idx["spine_02"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_02"], b_idx["spine_03"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["clavicle_l"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["clavicle_l"], b_idx["spine_03"], 0, 0], [0.7, 0.3, 0.0, 0.0]),
            ([b_idx["spine_03"], sp1, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([sp1, sp2, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([sp2, sp3, 0, 0], [0.4, 0.6, 0.0, 0.0]),
        ]
        if use_spring:
            spring_chains["Drape"] = [
                ("Drape_Spring_01", ctrl[4]),
                ("Drape_Spring_02", ctrl[5]),
                ("Drape_Spring_03", ctrl[6]),
            ]

    else:  # dupatta_neck or shawl — U-draped across front chest & over both shoulders
        w_base = 0.24 if drape == "shawl" else 0.16
        y_dip = spine2[1] - (0.04 if drape == "shawl" else 0.01)
        ctrl = np.array(
            [
                [x_sh_r * 0.88, pelvis[1] - 0.08, z_back - 0.032],
                [x_sh_r * 0.90, spine2[1], z_back - 0.018],
                [x_sh_r * 0.92, sh_r[1] + 0.072, 0.01],
                [x_sh_r * 0.72, spine3[1] + 0.01, z_front + 0.018],
                [0.0, y_dip, z_front + 0.028],
                [x_sh_l * 0.72, spine3[1] + 0.01, z_front + 0.018],
                [x_sh_l * 0.92, sh_l[1] + 0.072, 0.01],
                [x_sh_l * 0.90, spine2[1], z_back - 0.018],
                [x_sh_l * 0.88, pelvis[1] - 0.08, z_back - 0.032],
            ],
            dtype=np.float32,
        )
        widths = np.full(len(ctrl), w_base, dtype=np.float32)
        nhints = np.array(
            [
                [0.0, 0.0, -1.0],
                [0.0, 0.0, -1.0],
                [0.0, 1.0, 0.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.0, 1.0],
                [0.0, 0.0, 1.0],
                [0.0, 1.0, 0.0],
                [0.0, 0.0, -1.0],
                [0.0, 0.0, -1.0],
            ],
            dtype=np.float32,
        )
        bones = [
            ([sp2, sp3, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["spine_03"], sp1, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["clavicle_r"], b_idx["spine_03"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["spine_02"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_02"], b_idx["spine_03"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["spine_02"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["clavicle_l"], b_idx["spine_03"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_03"], sp1, 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([sp2, sp3, 0, 0], [0.5, 0.5, 0.0, 0.0]),
        ]
        if use_spring:
            spring_chains["Drape"] = [
                ("Drape_Spring_01", np.array([0.0, sh_l[1], z_back - 0.015], dtype=np.float32)),
                ("Drape_Spring_02", np.array([0.0, spine2[1], z_back - 0.025], dtype=np.float32)),
                ("Drape_Spring_03", np.array([0.0, pelvis[1] - 0.08, z_back - 0.035], dtype=np.float32)),
            ]

    b_idx_arr = np.asarray([b[0] for b in bones], dtype=np.uint8)
    b_wgt_arr = np.asarray([b[1] for b in bones], dtype=np.float32)
    part = _build_ribbon_mesh(
        name="Drape",
        material_name="Drape",
        spine_pts=ctrl,
        widths=widths,
        normals_hint=nhints,
        bone_indices=b_idx_arr,
        bone_weights=b_wgt_arr,
        width_segs=4 if spec.style_mode == "stylized_lowpoly" else 6,
    )
    return part, spring_chains


def _build_footwear(assets: ManasAssets, verts: np.ndarray, spec: CharacterSpec) -> Optional[MeshPart]:
    """Build rigged footwear (chappal/sandal, traditional mojari/jutti, sneakers, formal shoes)."""
    fw = spec.clothing.footwear
    if fw == "barefoot":
        return None

    from .mesh_ops import merge_mesh_parts
    b_idx = assets.bone_name_to_idx
    body_v = verts[assets.groups["body"]["verts"]]
    parts: List[MeshPart] = []

    for side in ("l", "r"):
        foot_h = _bone_pos(assets, verts, f"foot_{side}", "head")
        ball_h = _bone_pos(assets, verts, f"ball_{side}", "head")
        ball_t = _bone_pos(assets, verts, f"ball_{side}", "tail")

        # Measure actual morphed foot bounds on this side
        sign = 1.0 if side == "l" else -1.0
        foot_pts = body_v[(body_v[:, 1] < foot_h[1] + 0.02) & (body_v[:, 0] * sign > 0.01)]
        if len(foot_pts) == 0:
            continue
        x_center = float(np.mean(foot_pts[:, 0]))
        half_w = max(0.036, float((foot_pts[:, 0].max() - foot_pts[:, 0].min()) * 0.54))
        z_heel = float(foot_pts[:, 2].min()) - 0.008
        z_toe = float(foot_pts[:, 2].max()) + (0.022 if fw == "mojari" else 0.010)
        y_sole = float(foot_pts[:, 1].min())

        fb = b_idx[f"foot_{side}"]
        bb = b_idx[f"ball_{side}"]

        if fw == "chappal":
            # Sole slab + V-strap across instep
            centers = np.array(
                [
                    [x_center, y_sole + 0.005, z_heel],
                    [x_center, y_sole + 0.005, (z_heel + ball_h[2]) * 0.5],
                    [x_center, y_sole + 0.005, ball_h[2]],
                    [x_center, y_sole + 0.006, z_toe],
                ],
                dtype=np.float32,
            )
            rx = np.array([half_w * 0.78, half_w * 0.88, half_w * 1.02, half_w * 0.72], dtype=np.float32)
            rz = np.array([0.009, 0.009, 0.009, 0.008], dtype=np.float32)
            jb = np.array([[fb, 0, 0, 0], [fb, 0, 0, 0], [fb, bb, 0, 0], [bb, 0, 0, 0]], dtype=np.uint8)
            wb = np.array([[1, 0, 0, 0], [1, 0, 0, 0], [0.5, 0.5, 0, 0], [1, 0, 0, 0]], dtype=np.float32)
            parts.append(build_parametric_tube(f"Chappal_Sole_{side}", "Footwear", centers, rx, rz, 8, jb, wb, cap_start=True, cap_end=True))

            # Cross-band strap over instep
            strap_c = np.array(
                [
                    [x_center - half_w * 0.92, y_sole + 0.012, ball_h[2] - 0.025],
                    [x_center, y_sole + 0.048, ball_h[2] - 0.008],
                    [x_center + half_w * 0.92, y_sole + 0.012, ball_h[2] - 0.025],
                ],
                dtype=np.float32,
            )
            parts.append(
                build_parametric_tube(
                    f"Chappal_Strap_{side}",
                    "Footwear",
                    strap_c,
                    np.array([0.008, 0.011, 0.008], dtype=np.float32),
                    np.array([0.006, 0.006, 0.006], dtype=np.float32),
                    6,
                    np.array([fb, fb, fb], dtype=np.uint8),
                    cap_start=True,
                    cap_end=True,
                )
            )
        else:
            # Enclosed shoe (mojari has upturned pointed toe; sneakers slightly chunkier; formal sleek)
            toe_lift = 0.026 if fw == "mojari" else 0.006
            height_h = 0.036 if fw == "sneakers" else (0.026 if fw == "mojari" else 0.030)
            toe_w = half_w * (0.42 if fw == "mojari" else (0.85 if fw == "sneakers" else 0.65))
            centers = np.array(
                [
                    [x_center, y_sole + height_h * 0.9, z_heel],
                    [x_center, y_sole + height_h * 0.95, (z_heel + ball_h[2]) * 0.5],
                    [x_center, y_sole + height_h * 0.72, ball_h[2]],
                    [x_center, y_sole + height_h * 0.45, (ball_h[2] + z_toe) * 0.5],
                    [x_center, y_sole + height_h * 0.30 + toe_lift, z_toe],
                ],
                dtype=np.float32,
            )
            rx = np.array([half_w * 0.85, half_w * 0.98, half_w * 1.08, half_w * 0.90, toe_w], dtype=np.float32)
            rz = np.array([height_h * 0.95, height_h * 0.98, height_h * 0.75, height_h * 0.50, height_h * 0.32], dtype=np.float32)
            jb = np.array(
                [[fb, 0, 0, 0], [fb, 0, 0, 0], [fb, bb, 0, 0], [bb, fb, 0, 0], [bb, 0, 0, 0]],
                dtype=np.uint8,
            )
            wb = np.array(
                [[1, 0, 0, 0], [1, 0, 0, 0], [0.55, 0.45, 0, 0], [0.75, 0.25, 0, 0], [1, 0, 0, 0]],
                dtype=np.float32,
            )
            n_sides = 8 if spec.style_mode == "stylized_lowpoly" else 12
            parts.append(build_parametric_tube(f"Shoe_{side}", "Footwear", centers, rx, rz, n_sides, jb, wb, cap_start=True, cap_end=True))

    if not parts:
        return None
    return merge_mesh_parts(parts, name="Footwear", material_name="Footwear")


def build_clothing(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    morph_deltas_full: Optional[Dict[str, np.ndarray]] = None,
    next_spring_bone_idx: int = 53,
) -> ClothingBuildResult:
    """Build all enabled clothing, drape, and footwear meshes + compute hidden-body face culling mask."""
    tinfo = _classify_tights_faces(assets, verts)
    parts: List[MeshPart] = []
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}

    top_part, top_y_hem, top_sleeve_t = _build_top(assets, verts, spec, tinfo, morph_deltas_full)
    if top_part is not None and len(top_part.positions) > 0:
        parts.append(top_part)

    bot_part, bot_y_top, bot_y_bot = _build_bottom(assets, verts, spec, tinfo, morph_deltas_full)
    if bot_part is not None and len(bot_part.positions) > 0:
        parts.append(bot_part)

    drape_part, d_springs = _build_drape(assets, verts, spec, next_spring_bone_idx)
    if drape_part is not None and len(drape_part.positions) > 0:
        parts.append(drape_part)
        spring_chains.update(d_springs)

    fw_part = _build_footwear(assets, verts, spec)
    if fw_part is not None and len(fw_part.positions) > 0:
        parts.append(fw_part)

    # Compute hidden-body face mask (safely conservative with margin so hems/collars never show gaps!)
    body_tris = assets.groups["body"]["tris_v"]
    body_c = verts[body_tris].mean(axis=1)
    by = body_c[:, 1]
    hidden = np.zeros(len(body_tris), dtype=bool)

    if spec.clothing.cull_hidden_body:
        b_idx = assets.bone_name_to_idx
        dom_b = assets.joints[body_tris[:, 0], 0]
        is_body_arm = np.isin(
            dom_b,
            [b_idx["upperarm_l"], b_idx["upperarm_r"], b_idx["lowerarm_l"], b_idx["lowerarm_r"], b_idx["hand_l"], b_idx["hand_r"]],
        )
        # Body faces safely covered by Top
        if spec.clothing.top != "none":
            margin = 0.045
            y_top_safe = tinfo["y_neck"] - 0.075
            y_bot_safe = top_y_hem + margin
            if y_top_safe > y_bot_safe:
                hidden |= (~is_body_arm) & (by >= y_bot_safe) & (by <= y_top_safe)
            if top_sleeve_t > 0.25:
                sh_x = tinfo["sh_x"]
                hand_x = abs(float(_bone_pos(assets, verts, "hand_l", "head")[0]))
                arm_t_b = np.clip((np.abs(body_c[:, 0]) - sh_x) / max(hand_x - sh_x, 0.12), 0.0, 1.0)
                hidden |= is_body_arm & (arm_t_b > 0.05) & (arm_t_b < top_sleeve_t - 0.12)

        # Body faces safely covered by Bottom
        if spec.clothing.bottom != "none":
            y_top_safe = bot_y_top - 0.035
            y_bot_safe = bot_y_bot + 0.045
            if y_top_safe > y_bot_safe:
                hidden |= (~is_body_arm) & (by >= y_bot_safe) & (by <= y_top_safe)

        # Body faces covered by enclosed shoes (not chappals)
        if spec.clothing.footwear in ("mojari", "sneakers", "formal_shoes"):
            foot_y = float(_bone_pos(assets, verts, "foot_l", "head")[1]) - 0.025
            hidden |= by < foot_y

    return ClothingBuildResult(parts=parts, hidden_body_face_mask=hidden, spring_chains=spring_chains)
