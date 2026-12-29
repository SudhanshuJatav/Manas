"""
High-resolution, anti-clipping parametric clothing & Saree engine for Manas v2.

Key upgrades:
- Automatic body-surface clearance enforcement (`_enforce_body_clearance`) via KDTree so
  clothes & saree drapes NEVER clip through skin on any body shape/weight/belly!
- Smooth subdivision on Saree skirts, Dhotis, Lungis, and long Kurta flares (no more jagged low-poly!).
- Deep geometry customization beyond colors: neckline shapes, neck depth, hem length, sleeve length,
  fit/ease, A-line flare, waist rise, pleat count & depth, and 3 Saree pallu styles
  (`saree_pallu_pleated`, `saree_pallu_flowing`, `saree_pallu_front`) + width & drop length!
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.spatial import cKDTree

from .assets import ManasAssets
from .mesh_ops import (
    MeshPart,
    build_parametric_tube,
    compute_smooth_normals,
    extract_submesh_from_makehuman,
    merge_mesh_parts,
    subdivide_mesh_part,
)
from .schema import CharacterSpec


@dataclass
class ClothingBuildResult:
    parts: List[MeshPart]
    hidden_body_face_mask: np.ndarray
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]]


def _bone_pos(assets: ManasAssets, verts: np.ndarray, bone_name: str, which: str = "head") -> np.ndarray:
    b = assets.rig_bones[assets.bone_name_to_idx[bone_name]]
    idxs = b["head_verts"] if which == "head" else b["tail_verts"]
    return verts[idxs].mean(axis=0).astype(np.float32)


def _body_surface_tree(assets: ManasAssets, verts: np.ndarray):
    body_grp = assets.groups["body"]
    b_idx = body_grp["verts"]
    b_pos = verts[b_idx].astype(np.float32)
    # Welded body normals
    b_tris = body_grp["tris_v"]
    v_map = np.searchsorted(b_idx, b_tris)
    b_nrm = compute_smooth_normals(b_pos, v_map.astype(np.uint32))
    return cKDTree(b_pos), b_pos, b_nrm


def _enforce_body_clearance(
    part: MeshPart,
    body_tree: cKDTree,
    body_pos: np.ndarray,
    body_nrm: np.ndarray,
    min_clearance: float = 0.011,
) -> MeshPart:
    """Guarantee every garment vertex sits at least `min_clearance` meters outside the actual morphed body skin!"""
    if len(part.positions) == 0:
        return part
    pos = part.positions.copy()
    dists, nn = body_tree.query(pos, k=1)
    p_b = body_pos[nn]
    n_b = body_nrm[nn]
    delta = pos - p_b
    signed_d = np.sum(delta * n_b, axis=1)
    # Push out any vertex inside or too close to the skin surface
    too_close = (signed_d < min_clearance) & (dists < 0.065)
    if np.any(too_close):
        push = (min_clearance - signed_d[too_close])[:, None] * n_b[too_close]
        pos[too_close] += push
    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=pos.astype(np.float32),
        normals=compute_smooth_normals(pos, part.indices),
        uvs=part.uvs,
        indices=part.indices,
        joints=part.joints,
        weights=part.weights,
        morph_deltas=part.morph_deltas,
        double_sided=part.double_sided,
    )


def _inflate_along_normals(
    part: MeshPart,
    offset_m: float,
    radial_flare: float = 0.0,
    flare_y_start: float = 0.0,
    flare_y_end: float = 0.0,
) -> MeshPart:
    if len(part.positions) == 0:
        return part
    pos = part.positions.copy()
    nrm = compute_smooth_normals(pos, part.indices)
    pos += nrm * float(offset_m)
    if abs(radial_flare) > 1e-5 and flare_y_start > flare_y_end:
        t = np.clip((flare_y_start - pos[:, 1]) / max(flare_y_start - flare_y_end, 1e-4), 0.0, 1.0)
        cz = float(np.median(pos[:, 2]))
        pos[:, 0] += pos[:, 0] * (radial_flare * t)
        pos[:, 2] += (pos[:, 2] - cz) * (radial_flare * t)
    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=pos.astype(np.float32),
        normals=compute_smooth_normals(pos, part.indices),
        uvs=part.uvs,
        indices=part.indices,
        joints=part.joints,
        weights=part.weights,
        morph_deltas=part.morph_deltas,
        double_sided=part.double_sided,
    )


def _cylindrical_uv(positions: np.ndarray, y_min: float, y_max: float) -> np.ndarray:
    if len(positions) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    cz = float(np.median(positions[:, 2]))
    angles = np.arctan2(positions[:, 0], positions[:, 2] - cz)
    u = (angles / (2.0 * np.pi) + 0.5) % 1.0
    v = np.clip((y_max - positions[:, 1]) / max(y_max - y_min, 1e-4), 0.0, 1.0)
    return np.stack([u, v], axis=1).astype(np.float32)


def _classify_tights_faces(assets: ManasAssets, verts: np.ndarray):
    grp = assets.groups["helper_tights"]
    tris_v = grp["tris_v"]
    centroids = verts[tris_v].mean(axis=1)

    neck = _bone_pos(assets, verts, "neck_01", "head")
    pelvis = _bone_pos(assets, verts, "pelvis", "head")
    spine1 = _bone_pos(assets, verts, "spine_01", "head")
    spine2 = _bone_pos(assets, verts, "spine_02", "head")
    spine3 = _bone_pos(assets, verts, "spine_03", "head")
    sh_l = _bone_pos(assets, verts, "upperarm_l", "head")
    hand_l = _bone_pos(assets, verts, "hand_l", "head")
    knee_l = _bone_pos(assets, verts, "calf_l", "head")
    ankle_l = _bone_pos(assets, verts, "foot_l", "head")

    b_idx = assets.bone_name_to_idx
    arm_bones = {
        b_idx["upperarm_l"], b_idx["upperarm_r"],
        b_idx["lowerarm_l"], b_idx["lowerarm_r"],
        b_idx["hand_l"], b_idx["hand_r"],
    }
    dom_bone = assets.joints[tris_v[:, 0], 0]
    is_arm = np.isin(dom_bone, list(arm_bones))

    arm_dist = np.abs(centroids[:, 0]) - abs(float(sh_l[0]))
    arm_t = np.clip(arm_dist / max(float(abs(hand_l[0]) - abs(sh_l[0])), 0.12), 0.0, 1.0)

    return {
        "centroids": centroids,
        "is_arm": is_arm,
        "arm_t": arm_t,
        "y_neck": float(neck[1]),
        "y_chest": float(spine3[1]),
        "y_underbust": float(spine2[1]),
        "y_waist": float(spine1[1]),
        "y_pelvis": float(pelvis[1]),
        "y_knee": float(knee_l[1]),
        "y_ankle": float(ankle_l[1]),
        "sh_x": abs(float(sh_l[0])),
    }


def _build_top(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    body_tree,
    body_pos,
    body_nrm,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float]:
    """Build deeply customizable Top (neckline, hem length, sleeves, ease, flare, mandarin collar)."""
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
    hem_t = float(spec.clothing.top_hem_length)  # 0=crop(underbust), 0.4=hip, 0.7=mid-thigh, 1.0=knee
    flare_param = float(spec.clothing.top_flare)
    neck_style = spec.clothing.top_neckline
    neck_depth = float(spec.clothing.top_neck_depth)

    # Map hem_length continuously from crop blouse (y_underbust) down to below knee!
    if top in ("saree_blouse", "choli_blouse"):
        y_hem = y_underbust + 0.03 - hem_t * 0.14
        use_skirt_extension = False
        offset = 0.008 + 0.006 * ease
        flare = 0.0
    elif top == "nehru_jacket":
        y_hem = y_pelvis - 0.02 - hem_t * 0.10
        use_skirt_extension = False
        offset = 0.018 + 0.008 * ease
        flare = 0.06 * flare_param
        sleeve_len = 0.0
    else:
        # Full continuous hem slider: 0 -> waist/crop, 0.45 -> hip, 0.75 -> mid-thigh, 1.0 -> knee!
        y_hem = y_waist - hem_t * (y_waist - (y_knee - 0.02))
        use_skirt_extension = y_hem < (y_pelvis - 0.03)
        offset = (0.015 if top == "sherwani" else 0.011) + 0.011 * ease
        flare = (0.05 + 0.22 * flare_param) if use_skirt_extension else 0.04 * flare_param

    # Neckline shaping
    collar_h = 0.028 if neck_style == "mandarin_collar" else (0.022 if neck_style == "collared_open" else 0.004)
    y_top_max = y_neck + collar_h
    y_tights_bottom = y_pelvis if use_skirt_extension else y_hem

    # Parametric neckline cutout in front (+Z)
    abs_x = np.abs(c[:, 0])
    is_front = c[:, 2] > 0.025
    d_depth = 0.020 + 0.095 * neck_depth
    if neck_style == "v_neck":
        neck_cut = is_front & (y > (y_neck - d_depth * np.clip(1.0 - abs_x / 0.085, 0.0, 1.0))) & (abs_x < 0.085)
    elif neck_style == "boat_neck":
        neck_cut = is_front & (y > (y_neck - 0.028 - 0.025 * neck_depth)) & (abs_x < 0.105)
    elif neck_style == "scoop":
        neck_cut = is_front & (y > (y_neck - d_depth * np.sqrt(np.clip(1.0 - (abs_x / 0.092) ** 2, 0.0, 1.0)))) & (abs_x < 0.092)
    elif neck_style == "collared_open":
        neck_cut = is_front & (y > (y_neck - (0.055 + 0.05 * neck_depth) * np.clip(1.0 - abs_x / 0.055, 0.0, 1.0))) & (abs_x < 0.055)
    elif neck_style == "mandarin_collar":
        # Crisp narrow front placket slit
        neck_cut = is_front & (y > y_neck - 0.02) & (abs_x < 0.022)
    else:  # round
        neck_cut = is_front & (y > (y_neck - (0.025 + 0.05 * neck_depth) * np.sqrt(np.clip(1.0 - (abs_x / 0.078) ** 2, 0.0, 1.0)))) & (abs_x < 0.078)

    torso_mask = (~is_arm) & (y >= y_tights_bottom) & (y <= y_top_max) & (~neck_cut)
    arm_mask = is_arm & (arm_t <= sleeve_len) & (y <= y_top_max) if sleeve_len > 0.03 else np.zeros_like(torso_mask)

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
        face_mask=torso_mask | arm_mask,
        morph_deltas_full=morph_deltas_full,
        double_sided=True,
    )
    upper_part = _inflate_along_normals(upper_part, offset_m=offset, radial_flare=flare * 0.35, flare_y_start=y_waist, flare_y_end=y_tights_bottom)
    parts_to_combine = [upper_part]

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
        # Subdivide coarse helper_skirt in mid-poly/high-detail for smooth flowing Kurta/Sherwani hem!
        if spec.style_mode != "stylized_lowpoly" and len(lower_part.indices) > 0:
            lower_part = subdivide_mesh_part(lower_part, smooth_alpha=0.22)
        lower_part = _inflate_along_normals(lower_part, offset_m=offset + 0.011, radial_flare=flare, flare_y_start=y_waist + 0.05, flare_y_end=y_hem)
        if len(lower_part.positions) > 0:
            near_hem = lower_part.positions[:, 1] < (y_hem + 0.025)
            lower_part.positions[near_hem, 1] = np.maximum(lower_part.positions[near_hem, 1], y_hem)
        parts_to_combine.append(lower_part)

    merged = merge_mesh_parts(parts_to_combine, name="Top", material_name="Top")
    if len(merged.positions) > 0:
        # Enforce zero skin clipping!
        merged = _enforce_body_clearance(merged, body_tree, body_pos, body_nrm, min_clearance=0.010 + 0.008 * ease)
        merged.uvs = _cylindrical_uv(merged.positions, y_min=y_hem, y_max=y_top_max)
        merged.double_sided = True
    return merged, y_hem, sleeve_len


def _build_bottom(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    body_tree,
    body_pos,
    body_nrm,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float]:
    """
    Build smooth, high-res, non-clipping bottoms:
    Saree Skirt (subdivided with customizable pleat count & depth!), Dhoti, Lungi,
    Salwar, Churidar, Pajama, Trousers, Jeans, Shorts.
    """
    bot = spec.clothing.bottom
    if bot == "none":
        return None, -1.0, 99.0

    y_waist = tinfo["y_waist"]
    y_pelvis = tinfo["y_pelvis"]
    y_knee = tinfo["y_knee"]
    y_ankle = tinfo["y_ankle"]

    ease = float(spec.clothing.bottom_ease)
    rise = float(spec.clothing.bottom_waist_rise)  # 0=low, 0.55=natural waist, 1=high waist
    length_t = float(spec.clothing.bottom_length)  # 0.15=shorts -> 1.0=floor/ankle
    pleat_n = int(spec.clothing.bottom_pleat_count)
    pleat_d = float(spec.clothing.bottom_pleat_depth)

    y_top = y_pelvis + 0.04 + rise * (y_waist - y_pelvis + 0.05)

    if bot in ("dhoti", "lungi", "saree_skirt"):
        grp_s = assets.groups["helper_skirt"]
        sc = verts[grp_s["tris_v"]].mean(axis=1)
        y_bot = y_waist - length_t * (y_waist - (y_ankle + 0.005))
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
        # ALWAYS subdivide Saree/Dhoti/Lungi once (in Mid-Poly & High Detail) so pleats look lush & silky!
        if len(part.indices) > 0:
            if spec.style_mode != "stylized_lowpoly":
                part = subdivide_mesh_part(part, smooth_alpha=0.25)

            pos = part.positions.copy()
            cz = float(np.median(pos[:, 2]))
            angles = np.arctan2(pos[:, 0], pos[:, 2] - cz)
            t_down = np.clip((y_top - pos[:, 1]) / max(y_top - y_bot, 0.1), 0.0, 1.0)
            nrm = compute_smooth_normals(pos, part.indices)

            if bot == "saree_skirt":
                # Smooth front pleated panel (controllable pleat count & depth!) + graceful floor flare
                front_weight = np.exp(-((angles / 0.48) ** 2))
                pleat_freq = max(1, pleat_n) * 4.5
                pleat_wave = np.sin(angles * pleat_freq) * (0.014 * pleat_d) * front_weight * (0.25 + 0.75 * t_down)
                pos += nrm * (0.014 + 0.008 * ease + pleat_wave)[:, None]
                pos[:, 0] *= 1.0 + (0.06 + 0.08 * ease) * t_down
                pos[:, 2] += (pos[:, 2] - cz) * (0.05 + 0.06 * ease) * t_down
            elif bot == "dhoti":
                front_fold = np.exp(-((angles / 0.40) ** 2)) * np.cos(angles * max(1, pleat_n) * 3.5) * (0.014 * pleat_d) * t_down
                side_billow = np.sin(t_down * np.pi) * (0.018 + 0.014 * ease)
                pos += nrm * (0.014 + side_billow + front_fold)[:, None]
            elif bot == "lungi":
                overlap = np.exp(-(((angles - 0.25) / 0.14) ** 2)) * 0.009
                pos += nrm * (0.014 + 0.009 * ease + overlap)[:, None]

            near_bot = pos[:, 1] < (y_bot + 0.020)
            pos[near_bot, 1] = np.maximum(pos[near_bot, 1], y_bot)

            part.positions = pos.astype(np.float32)
            part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.012)
            part.uvs = _cylindrical_uv(part.positions, y_min=y_bot, y_max=y_top)
            part.double_sided = True
        return part, y_top, y_bot

    # Fitted / tailored trousers from helper_tights
    c = tinfo["centroids"]
    y = c[:, 1]
    is_arm = tinfo["is_arm"]
    tuck_under = 0.028 if spec.clothing.top in ("kurta_long", "sherwani", "kurta_short") else 0.0
    y_top_eff = y_top - tuck_under

    if bot == "shorts":
        y_bot = y_knee + 0.06
        offset = 0.009 + 0.008 * ease
    else:
        y_bot = y_waist - length_t * (y_waist - (y_ankle + 0.008))
        offset = (0.008 if bot in ("jeans", "churidar") else 0.011) + 0.009 * ease

    b_mask = (~is_arm) & (y >= y_bot) & (y <= y_top_eff)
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
            billow = np.sin(t_leg * np.pi) * (0.024 + 0.018 * ease)
            pos += nrm * (offset + billow)[:, None]
        elif bot == "churidar":
            gather = np.where(t_leg > 0.70, np.sin(t_leg * 65.0) * 0.0045 + 0.003, 0.0)
            pos += nrm * (offset + gather)[:, None]
        else:
            pos += nrm * float(offset)

        near_bot = pos[:, 1] < (y_bot + 0.020)
        pos[near_bot, 1] = np.maximum(pos[near_bot, 1], y_bot)

        part.positions = pos.astype(np.float32)
        part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.009)
        part.uvs = _cylindrical_uv(part.positions, y_min=y_bot, y_max=y_top_eff)
        part.double_sided = True

    return part, y_top_eff, y_bot


def _catmull_rom_resample(pts: np.ndarray, n_samples: int) -> np.ndarray:
    """Smooth Catmull-Rom spline resampling for silky cloth drape curves."""
    n = len(pts)
    if n < 2:
        return pts
    # Pad endpoints
    p = np.vstack([pts[0] * 2 - pts[1], pts, pts[-1] * 2 - pts[-2]])
    out = []
    segs = n - 1
    for i in range(n_samples):
        u = (i / float(n_samples - 1)) * segs
        seg = min(int(u), segs - 1)
        t = u - seg
        p0, p1, p2, p3 = p[seg], p[seg + 1], p[seg + 2], p[seg + 3]
        t2, t3 = t * t, t * t * t
        val = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out.append(val)
    return np.asarray(out, dtype=np.float32)


def _build_smooth_drape_ribbon(
    name: str,
    material_name: str,
    ctrl_pts: np.ndarray,
    ctrl_widths: np.ndarray,
    ctrl_nhints: np.ndarray,
    ctrl_bones: List[Tuple[List[int], List[float]]],
    n_len_samples: int,
    width_segs: int,
    pleat_count: int,
    pleat_amp: float,
    body_tree: cKDTree,
    body_pos: np.ndarray,
    body_nrm: np.ndarray,
) -> MeshPart:
    """Build a silky-smooth Catmull-Rom cloth drape projected cleanly outside the body mesh (ZERO clipping!)."""
    spine = _catmull_rom_resample(ctrl_pts, n_len_samples)
    t_ctrl = np.linspace(0.0, 1.0, len(ctrl_pts))
    t_samp = np.linspace(0.0, 1.0, n_len_samples)
    widths = np.interp(t_samp, t_ctrl, ctrl_widths).astype(np.float32)

    nhints = np.stack([np.interp(t_samp, t_ctrl, ctrl_nhints[:, c]) for c in range(3)], axis=1).astype(np.float32)
    nh_len = np.linalg.norm(nhints, axis=1, keepdims=True)
    nhints /= np.where(nh_len < 1e-6, 1.0, nh_len)

    # Map bone weights smoothly along length
    j_arr = np.zeros((n_len_samples, 4), dtype=np.uint8)
    w_arr = np.zeros((n_len_samples, 4), dtype=np.float32)
    for i, ts in enumerate(t_samp):
        ci = min(len(ctrl_bones) - 1, int(round(ts * (len(ctrl_bones) - 1))))
        j_arr[i] = ctrl_bones[ci][0]
        w_arr[i] = ctrl_bones[ci][1]

    positions, uvs, joints, weights = [], [], [], []
    for i in range(n_len_samples):
        if i == 0:
            tang = spine[1] - spine[0]
        elif i == n_len_samples - 1:
            tang = spine[-1] - spine[-2]
        else:
            tang = spine[i + 1] - spine[i - 1]
        tang /= max(float(np.linalg.norm(tang)), 1e-6)

        n_h = nhints[i]
        side = np.cross(tang, n_h)
        s_len = float(np.linalg.norm(side))
        side = (side / s_len) if s_len > 1e-5 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
        out_n = np.cross(side, tang)
        out_n /= max(float(np.linalg.norm(out_n)), 1e-6)

        v_coord = i / max(n_len_samples - 1, 1)
        w_half = widths[i] * 0.5
        for j in range(width_segs + 1):
            u_coord = j / float(width_segs)
            s_val = (u_coord - 0.5) * 2.0
            ripple = np.cos(u_coord * np.pi * max(2, pleat_count * 2)) * pleat_amp
            arch = (1.0 - s_val * s_val) * 0.008
            p = spine[i] + side * (s_val * w_half) + out_n * (ripple + arch)
            positions.append(p)
            uvs.append([u_coord, v_coord])
            joints.append(j_arr[i])
            weights.append(w_arr[i])

    stride = width_segs + 1
    tris = []
    for i in range(n_len_samples - 1):
        for j in range(width_segs):
            a = i * stride + j
            b = a + 1
            c = (i + 1) * stride + j
            d = c + 1
            tris.append([a, c, b])
            tris.append([b, c, d])

    pos_arr = np.asarray(positions, dtype=np.float32)
    tri_arr = np.asarray(tris, dtype=np.uint32)
    part = MeshPart(
        name=name,
        material_name=material_name,
        positions=pos_arr,
        normals=compute_smooth_normals(pos_arr, tri_arr),
        uvs=np.asarray(uvs, dtype=np.float32),
        indices=tri_arr,
        joints=np.asarray(joints, dtype=np.uint8),
        weights=np.asarray(weights, dtype=np.float32),
        double_sided=True,
    )
    # Guarantee ZERO chest/shoulder/back clipping!
    return _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.022)


def _build_drape(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    body_tree,
    body_pos,
    body_nrm,
    next_spring_bone_idx: int,
) -> Tuple[Optional[MeshPart], Dict[str, List[Tuple[str, np.ndarray]]]]:
    """Build customizable Saree Pallu (3 styles!), Dupatta, Gamcha, or Shawl with spring bones."""
    drape = spec.clothing.drape
    if drape == "none":
        return None, {}

    pelvis = _bone_pos(assets, verts, "pelvis", "head")
    spine2 = _bone_pos(assets, verts, "spine_02", "head")
    spine3 = _bone_pos(assets, verts, "spine_03", "head")
    neck = _bone_pos(assets, verts, "neck_01", "head")
    sh_l = _bone_pos(assets, verts, "upperarm_l", "head")
    sh_r = _bone_pos(assets, verts, "upperarm_r", "head")

    body_v = verts[assets.groups["body"]["verts"]]
    torso_band = body_v[(body_v[:, 1] > pelvis[1]) & (body_v[:, 1] < neck[1]) & (np.abs(body_v[:, 0]) < abs(sh_l[0]) * 0.90)]
    z_front = float(np.percentile(torso_band[:, 2], 99)) + 0.030 if len(torso_band) else 0.18
    z_back = float(np.percentile(torso_band[:, 2], 1)) - 0.030 if len(torso_band) else -0.13
    x_hip_r = -abs(float(sh_r[0])) * 0.96
    x_sh_l = abs(float(sh_l[0])) * 0.74
    x_sh_r = -abs(float(sh_r[0])) * 0.74

    w_scale = 0.65 + 0.85 * float(spec.clothing.drape_width)
    drop_extra = 0.10 + 0.34 * float(spec.clothing.drape_length)

    b_idx = assets.bone_name_to_idx
    use_spring = spec.export.include_spring_bones
    sp1 = next_spring_bone_idx if use_spring else b_idx["spine_03"]
    sp2 = (next_spring_bone_idx + 1) if use_spring else b_idx["spine_02"]
    sp3 = (next_spring_bone_idx + 2) if use_spring else b_idx["spine_01"]

    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}
    is_low = spec.style_mode == "stylized_lowpoly"
    n_len = 22 if is_low else 34
    w_segs = 8 if is_low else 12

    if drape in ("saree_pallu_pleated", "saree_pallu_flowing"):
        is_flow = drape == "saree_pallu_flowing"
        ctrl = np.array(
            [
                [x_hip_r, pelvis[1] + 0.01, z_front * 0.68],
                [x_hip_r * 0.42, spine2[1] - 0.01, z_front + 0.016],
                [0.03, spine3[1] + 0.02, z_front + 0.022],
                [x_sh_l * 0.84, sh_l[1] + 0.060, z_front * 0.52],
                [x_sh_l * 0.92, sh_l[1] + 0.082, 0.0],
                [x_sh_l * 0.90, sh_l[1] + 0.02, z_back - 0.014],
                [x_sh_l * 0.80, spine2[1], z_back - 0.032],
                [x_sh_l * 0.70, pelvis[1] - drop_extra * 0.45, z_back - 0.048],
                [x_sh_l * 0.62, pelvis[1] - drop_extra, z_back - 0.062],
            ],
            dtype=np.float32,
        )
        base_w = np.array([0.24, 0.30, 0.32, 0.22, 0.16, 0.22, 0.30, 0.35, 0.38], dtype=np.float32) if is_flow else np.array([0.20, 0.23, 0.22, 0.15, 0.12, 0.16, 0.22, 0.26, 0.28], dtype=np.float32)
        widths = base_w * w_scale
        nhints = np.array([[0,0,1],[0,0,1],[0,0.15,1],[0,0.5,0.8],[0,1,0],[0,0.2,-1],[0,0,-1],[0,0,-1],[0,0,-1]], dtype=np.float32)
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
        part = _build_smooth_drape_ribbon(
            "Drape", "Drape", ctrl, widths, nhints, bones, n_len, w_segs,
            pleat_count=4 if not is_flow else 2, pleat_amp=0.0055 if not is_flow else 0.0035,
            body_tree=body_tree, body_pos=body_pos, body_nrm=body_nrm,
        )
        return part, spring_chains

    elif drape == "saree_pallu_front":
        # Classic Seedha / Gujarati Front Pallu: sweeps up the back -> over RIGHT shoulder -> fans across front!
        ctrl = np.array(
            [
                [x_sh_l * 0.90, pelvis[1] + 0.01, z_back * 0.72],
                [0.02, spine2[1], z_back - 0.018],
                [x_sh_r * 0.85, sh_r[1] + 0.02, z_back - 0.010],
                [x_sh_r * 0.92, sh_r[1] + 0.082, 0.0],
                [x_sh_r * 0.84, sh_r[1] + 0.045, z_front * 0.65],
                [x_sh_r * 0.48, spine3[1] - 0.01, z_front + 0.024],
                [0.02, spine2[1] - 0.04, z_front + 0.028],
                [x_sh_l * 0.35, pelvis[1] - drop_extra * 0.45, z_front + 0.026],
            ],
            dtype=np.float32,
        )
        widths = np.array([0.22, 0.24, 0.20, 0.15, 0.20, 0.28, 0.34, 0.36], dtype=np.float32) * w_scale
        nhints = np.array([[0,0,-1],[0,0,-1],[0,0.2,-1],[0,1,0],[0,0.4,0.8],[0,0,1],[0,0,1],[0,0,1]], dtype=np.float32)
        bones = [
            ([b_idx["pelvis"], b_idx["spine_01"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_02"], b_idx["spine_03"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["clavicle_r"], 0, 0], [0.5, 0.5, 0.0, 0.0]),
            ([b_idx["clavicle_r"], b_idx["spine_03"], 0, 0], [0.7, 0.3, 0.0, 0.0]),
            ([b_idx["spine_03"], b_idx["spine_02"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_02"], b_idx["spine_01"], 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([b_idx["spine_01"], sp1, 0, 0], [0.6, 0.4, 0.0, 0.0]),
            ([sp1, sp2, 0, 0], [0.5, 0.5, 0.0, 0.0]),
        ]
        if use_spring:
            spring_chains["Drape"] = [
                ("Drape_Spring_01", ctrl[6]),
                ("Drape_Spring_02", ctrl[7]),
                ("Drape_Spring_03", ctrl[7] + np.array([0.0, -0.10, 0.0], dtype=np.float32)),
            ]
        part = _build_smooth_drape_ribbon(
            "Drape", "Drape", ctrl, widths, nhints, bones, n_len, w_segs,
            pleat_count=4, pleat_amp=0.005,
            body_tree=body_tree, body_pos=body_pos, body_nrm=body_nrm,
        )
        return part, spring_chains

    elif drape in ("dupatta_shoulder", "gamcha_shoulder"):
        w_base = (0.14 if drape == "gamcha_shoulder" else 0.19) * w_scale
        y_drop = pelvis[1] - (0.04 if drape == "gamcha_shoulder" else drop_extra * 0.72)
        ctrl = np.array(
            [
                [x_sh_l * 0.85, y_drop, z_front + 0.022],
                [x_sh_l * 0.88, spine2[1], z_front + 0.024],
                [x_sh_l * 0.90, spine3[1] + 0.04, z_front + 0.018],
                [x_sh_l * 0.90, sh_l[1] + 0.082, 0.01],
                [x_sh_l * 0.88, sh_l[1] + 0.01, z_back - 0.018],
                [x_sh_l * 0.84, spine2[1], z_back - 0.032],
                [x_sh_l * 0.78, y_drop, z_back - 0.046],
            ],
            dtype=np.float32,
        )
        widths = np.array([w_base * 1.1, w_base, w_base * 0.9, w_base * 0.85, w_base * 0.95, w_base * 1.05, w_base * 1.15], dtype=np.float32)
        nhints = np.array([[0,0,1],[0,0,1],[0,0.2,1],[0,1,0],[0,0.2,-1],[0,0,-1],[0,0,-1]], dtype=np.float32)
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
        part = _build_smooth_drape_ribbon(
            "Drape", "Drape", ctrl, widths, nhints, bones, n_len, w_segs,
            pleat_count=3, pleat_amp=0.004,
            body_tree=body_tree, body_pos=body_pos, body_nrm=body_nrm,
        )
        return part, spring_chains

    else:  # dupatta_neck or shawl
        w_base = (0.24 if drape == "shawl" else 0.16) * w_scale
        y_dip = spine2[1] - (0.04 if drape == "shawl" else 0.01)
        ctrl = np.array(
            [
                [x_sh_r * 0.88, pelvis[1] - drop_extra * 0.4, z_back - 0.036],
                [x_sh_r * 0.90, spine2[1], z_back - 0.022],
                [x_sh_r * 0.92, sh_r[1] + 0.080, 0.01],
                [x_sh_r * 0.72, spine3[1] + 0.01, z_front + 0.024],
                [0.0, y_dip, z_front + 0.032],
                [x_sh_l * 0.72, spine3[1] + 0.01, z_front + 0.024],
                [x_sh_l * 0.92, sh_l[1] + 0.080, 0.01],
                [x_sh_l * 0.90, spine2[1], z_back - 0.022],
                [x_sh_l * 0.88, pelvis[1] - drop_extra * 0.4, z_back - 0.036],
            ],
            dtype=np.float32,
        )
        widths = np.full(len(ctrl), w_base, dtype=np.float32)
        nhints = np.array([[0,0,-1],[0,0,-1],[0,1,0],[0,0,1],[0,0,1],[0,0,1],[0,1,0],[0,0,-1],[0,0,-1]], dtype=np.float32)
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
                ("Drape_Spring_01", np.array([0.0, sh_l[1], z_back - 0.020], dtype=np.float32)),
                ("Drape_Spring_02", np.array([0.0, spine2[1], z_back - 0.030], dtype=np.float32)),
                ("Drape_Spring_03", np.array([0.0, pelvis[1] - 0.08, z_back - 0.042], dtype=np.float32)),
            ]
        part = _build_smooth_drape_ribbon(
            "Drape", "Drape", ctrl, widths, nhints, bones, n_len, w_segs,
            pleat_count=3, pleat_amp=0.004,
            body_tree=body_tree, body_pos=body_pos, body_nrm=body_nrm,
        )
        return part, spring_chains


def _build_footwear(assets: ManasAssets, verts: np.ndarray, spec: CharacterSpec) -> Optional[MeshPart]:
    """Build cleanly proportioned, non-squashing footwear fitted accurately around the real morphed feet!"""
    fw = spec.clothing.footwear
    if fw == "barefoot":
        return None

    b_idx = assets.bone_name_to_idx
    body_v = verts[assets.groups["body"]["verts"]]
    parts: List[MeshPart] = []

    for side in ("l", "r"):
        foot_h = _bone_pos(assets, verts, f"foot_{side}", "head")
        ball_h = _bone_pos(assets, verts, f"ball_{side}", "head")
        sign = 1.0 if side == "l" else -1.0
        foot_pts = body_v[(body_v[:, 1] < foot_h[1] + 0.015) & (body_v[:, 0] * sign > 0.01)]
        if len(foot_pts) == 0:
            continue

        x_center = float(np.mean(foot_pts[:, 0]))
        half_w = max(0.040, float((foot_pts[:, 0].max() - foot_pts[:, 0].min()) * 0.54))
        z_heel = float(foot_pts[:, 2].min()) - 0.010
        z_toe = float(foot_pts[:, 2].max()) + (0.024 if fw == "mojari" else 0.014)
        y_sole = float(foot_pts[:, 1].min())
        foot_h_max = float(np.percentile(foot_pts[:, 1], 95))

        fb = b_idx[f"foot_{side}"]
        bb = b_idx[f"ball_{side}"]

        if fw == "chappal":
            # Flat anatomical sole sitting cleanly UNDER the foot + leather instep band
            centers = np.array(
                [
                    [x_center, y_sole + 0.004, z_heel],
                    [x_center, y_sole + 0.004, (z_heel + ball_h[2]) * 0.5],
                    [x_center, y_sole + 0.004, ball_h[2]],
                    [x_center, y_sole + 0.005, z_toe],
                ],
                dtype=np.float32,
            )
            rx = np.array([half_w * 0.80, half_w * 0.90, half_w * 1.04, half_w * 0.78], dtype=np.float32)
            rz = np.array([0.006, 0.006, 0.006, 0.005], dtype=np.float32)
            jb = np.array([[fb, 0, 0, 0], [fb, 0, 0, 0], [fb, bb, 0, 0], [bb, 0, 0, 0]], dtype=np.uint8)
            wb = np.array([[1, 0, 0, 0], [1, 0, 0, 0], [0.5, 0.5, 0, 0], [1, 0, 0, 0]], dtype=np.float32)
            parts.append(build_parametric_tube(f"Chappal_Sole_{side}", "Footwear", centers, rx, rz, 10, jb, wb, cap_start=True, cap_end=True))

            strap_y = max(y_sole + 0.044, foot_h_max * 0.82)
            strap_c = np.array(
                [
                    [x_center - half_w * 0.96, y_sole + 0.010, ball_h[2] - 0.022],
                    [x_center, strap_y + 0.006, ball_h[2] - 0.006],
                    [x_center + half_w * 0.96, y_sole + 0.010, ball_h[2] - 0.022],
                ],
                dtype=np.float32,
            )
            parts.append(
                build_parametric_tube(
                    f"Chappal_Strap_{side}", "Footwear", strap_c,
                    np.array([0.009, 0.012, 0.009], dtype=np.float32),
                    np.array([0.005, 0.005, 0.005], dtype=np.float32),
                    6, np.array([fb, fb, fb], dtype=np.uint8), cap_start=True, cap_end=True,
                )
            )
        else:
            # Roomy sculpted shoe wrapping cleanly OUTSIDE the full foot height (never squashed!)
            shoe_h = max(0.044, (foot_h_max - y_sole) * 0.62)
            toe_lift = 0.024 if fw == "mojari" else 0.006
            toe_w = half_w * (0.45 if fw == "mojari" else (0.90 if fw == "sneakers" else 0.72))
            centers = np.array(
                [
                    [x_center, y_sole + shoe_h * 0.95, z_heel],
                    [x_center, y_sole + shoe_h * 0.98, (z_heel + ball_h[2]) * 0.5],
                    [x_center, y_sole + shoe_h * 0.78, ball_h[2]],
                    [x_center, y_sole + shoe_h * 0.52, (ball_h[2] + z_toe) * 0.5],
                    [x_center, y_sole + shoe_h * 0.36 + toe_lift, z_toe],
                ],
                dtype=np.float32,
            )
            rx = np.array([half_w * 0.92, half_w * 1.04, half_w * 1.12, half_w * 0.96, toe_w], dtype=np.float32)
            rz = np.array([shoe_h * 0.95, shoe_h * 0.98, shoe_h * 0.78, shoe_h * 0.54, shoe_h * 0.34], dtype=np.float32)
            jb = np.array([[fb, 0, 0, 0], [fb, 0, 0, 0], [fb, bb, 0, 0], [bb, fb, 0, 0], [bb, 0, 0, 0]], dtype=np.uint8)
            wb = np.array([[1, 0, 0, 0], [1, 0, 0, 0], [0.55, 0.45, 0, 0], [0.75, 0.25, 0, 0], [1, 0, 0, 0]], dtype=np.float32)
            parts.append(build_parametric_tube(f"Shoe_{side}", "Footwear", centers, rx, rz, 12, jb, wb, cap_start=True, cap_end=True))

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
    """Build all enabled clothing, saree/drapes, and footwear with anti-clipping body clearance."""
    tinfo = _classify_tights_faces(assets, verts)
    body_tree, body_pos, body_nrm = _body_surface_tree(assets, verts)

    parts: List[MeshPart] = []
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}

    top_part, top_y_hem, top_sleeve_t = _build_top(assets, verts, spec, tinfo, body_tree, body_pos, body_nrm, morph_deltas_full)
    if top_part is not None and len(top_part.positions) > 0:
        parts.append(top_part)

    bot_part, bot_y_top, bot_y_bot = _build_bottom(assets, verts, spec, tinfo, body_tree, body_pos, body_nrm, morph_deltas_full)
    if bot_part is not None and len(bot_part.positions) > 0:
        parts.append(bot_part)

    drape_part, d_springs = _build_drape(assets, verts, spec, body_tree, body_pos, body_nrm, next_spring_bone_idx)
    if drape_part is not None and len(drape_part.positions) > 0:
        parts.append(drape_part)
        spring_chains.update(d_springs)

    fw_part = _build_footwear(assets, verts, spec)
    if fw_part is not None and len(fw_part.positions) > 0:
        parts.append(fw_part)

    # Conservative hidden-body face culling (NEVER cull hands/fingers or visible ankles/feet!)
    body_tris = assets.groups["body"]["tris_v"]
    body_c = verts[body_tris].mean(axis=1)
    by = body_c[:, 1]
    hidden = np.zeros(len(body_tris), dtype=bool)

    if spec.clothing.cull_hidden_body:
        b_idx = assets.bone_name_to_idx
        dom_b = assets.joints[body_tris[:, 0], 0]
        hand_bones = {
            b_idx[n] for n in b_idx if any(k in n for k in ("hand_", "thumb_", "index_", "middle_", "ring_", "pinky_"))
        }
        arm_bones = {b_idx["upperarm_l"], b_idx["upperarm_r"], b_idx["lowerarm_l"], b_idx["lowerarm_r"]}
        foot_bones = {b_idx["foot_l"], b_idx["foot_r"], b_idx["ball_l"], b_idx["ball_r"]}

        is_hand = np.isin(dom_b, list(hand_bones))
        is_arm = np.isin(dom_b, list(arm_bones))
        is_foot = np.isin(dom_b, list(foot_bones))

        if spec.clothing.top != "none":
            y_top_safe = tinfo["y_neck"] - 0.11
            y_bot_safe = top_y_hem + 0.055
            if y_top_safe > y_bot_safe:
                hidden |= (~is_arm) & (~is_hand) & (~is_foot) & (by >= y_bot_safe) & (by <= y_top_safe)
            if top_sleeve_t > 0.30:
                sh_x = tinfo["sh_x"]
                hand_x = abs(float(_bone_pos(assets, verts, "hand_l", "head")[0]))
                arm_t_b = np.clip((np.abs(body_c[:, 0]) - sh_x) / max(hand_x - sh_x, 0.12), 0.0, 1.0)
                hidden |= is_arm & (~is_hand) & (arm_t_b > 0.08) & (arm_t_b < top_sleeve_t - 0.14)

        if spec.clothing.bottom != "none":
            y_top_safe = bot_y_top - 0.045
            y_bot_safe = bot_y_bot + 0.065
            if y_top_safe > y_bot_safe:
                hidden |= (~is_arm) & (~is_hand) & (~is_foot) & (by >= y_bot_safe) & (by <= y_top_safe)

        # Only cull toes/lower-sole strictly inside enclosed shoes (never cull ankles!)
        if spec.clothing.footwear in ("mojari", "sneakers", "formal_shoes"):
            foot_y = float(_bone_pos(assets, verts, "foot_l", "head")[1]) - 0.030
            hidden |= is_foot & (by < foot_y)

    return ClothingBuildResult(parts=parts, hidden_body_face_mask=hidden, spring_chains=spring_chains)
