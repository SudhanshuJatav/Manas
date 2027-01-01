"""
Manas v3 Hybrid Clothing & Footwear Engine:
1. Official MakeHuman CC0 artist-modeled `.mhclo` garments & shoes (sneakers, formal oxfords,
   ankle boots, flats/mojari, T-bar sandals, cloth shoes, T-shirts, polo shirts, sweaters,
   bodices, tailored trousers, salwar/harem pants, shorts, full pleated skirts) + user-uploaded `.mhclo`!
2. Razor-straight geometric plane-clipped (`clip_mesh_by_scalar_field`) + hem-solidified
   (`add_hem_thickness`) parametric Indian garments (Kurta, Sherwani, Nehru Jacket, Saree Blouse,
   Saree Skirt, Dhoti, Lungi, Pajama, Churidar, Jeans) — ZERO jagged sawtooth edges!
3. Anatomically contoured Kolhapuri Chappal fitted strictly beneath the morphed foot sole.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.spatial import cKDTree

from .assets import ManasAssets
from .mesh_ops import (
    MeshPart,
    add_hem_thickness,
    clip_mesh_by_scalar_field,
    compute_smooth_normals,
    extract_submesh_from_makehuman,
    merge_mesh_parts,
    subdivide_mesh_part,
)
from .mhclo_loader import fit_custom_free_mesh, fit_mhclo_to_body, load_free_mesh_library, load_mhclo_library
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
    """Guarantee every garment vertex sits outside the actual morphed body skin."""
    if len(part.positions) == 0:
        return part
    pos = part.positions.copy()
    dists, nn = body_tree.query(pos, k=1)
    p_b = body_pos[nn]
    n_b = body_nrm[nn]
    delta = pos - p_b
    signed_d = np.sum(delta * n_b, axis=1)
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


def _front_centered_uv(positions: np.ndarray, y_min: float, y_max: float) -> np.ndarray:
    """
    Cylindrical UV unwrap where `u = 0.5` is ALWAYS dead-center front (+Z)!
    This ensures custom clip art & decals placed at `x=0.5, y=0.35` land squarely on the front chest/garment!
    """
    if len(positions) == 0:
        return np.zeros((0, 2), dtype=np.float32)
    cz = float(np.median(positions[:, 2]))
    # atan2(x, z - cz): 0 at front (+Z), +pi/2 at left (+X), -pi/2 at right (-X), ±pi at back (-Z)
    angles = np.arctan2(positions[:, 0], positions[:, 2] - cz)
    u = np.clip(0.5 + angles / (2.0 * np.pi), 0.0, 1.0)
    v = np.clip((y_max - positions[:, 1]) / max(y_max - y_min, 1e-4), 0.0, 1.0)
    return np.stack([u, v], axis=1).astype(np.float32)


def _classify_tights_info(assets: ManasAssets, verts: np.ndarray):
    neck = _bone_pos(assets, verts, "neck_01", "head")
    pelvis = _bone_pos(assets, verts, "pelvis", "head")
    spine1 = _bone_pos(assets, verts, "spine_01", "head")
    spine2 = _bone_pos(assets, verts, "spine_02", "head")
    spine3 = _bone_pos(assets, verts, "spine_03", "head")
    sh_l = _bone_pos(assets, verts, "upperarm_l", "head")
    sh_r = _bone_pos(assets, verts, "upperarm_r", "head")
    hand_l = _bone_pos(assets, verts, "hand_l", "head")
    hand_r = _bone_pos(assets, verts, "hand_r", "head")
    knee_l = _bone_pos(assets, verts, "calf_l", "head")
    ankle_l = _bone_pos(assets, verts, "foot_l", "head")

    dir_l = hand_l - sh_l
    len_l = max(float(np.linalg.norm(dir_l)), 0.15)
    dir_l = dir_l / len_l

    dir_r = hand_r - sh_r
    len_r = max(float(np.linalg.norm(dir_r)), 0.15)
    dir_r = dir_r / len_r

    return {
        "y_neck": float(neck[1]),
        "y_chest": float(spine3[1]),
        "y_underbust": float(spine2[1]),
        "y_waist": float(spine1[1]),
        "y_pelvis": float(pelvis[1]),
        "y_knee": float(knee_l[1]),
        "y_ankle": float(ankle_l[1]),
        "sh_l": sh_l,
        "sh_r": sh_r,
        "dir_l": dir_l,
        "len_l": len_l,
        "dir_r": dir_r,
        "len_r": len_r,
        "sh_x": abs(float(sh_l[0])),
    }


def _compute_arm_progress(positions: np.ndarray, tinfo: dict) -> np.ndarray:
    """
    Smooth per-vertex scalar along the true shoulder -> wrist axis!
    0.0 at shoulder joint, 1.0 at wrist. Negative on the torso (< 0).
    Using this as a clipping field cuts sleeves along a razor-clean perpendicular cuff plane!
    """
    pos = positions
    left_side = pos[:, 0] >= 0.0
    t_arm = np.full(len(pos), -1.0, dtype=np.float32)

    if np.any(left_side):
        rel_l = pos[left_side] - tinfo["sh_l"]
        proj_l = np.sum(rel_l * tinfo["dir_l"], axis=1) / tinfo["len_l"]
        # Only treat vertices above armpit height / outside torso core as arm
        radial_l = np.linalg.norm(rel_l - (proj_l * tinfo["len_l"])[:, None] * tinfo["dir_l"], axis=1)
        is_arm_v = (proj_l > -0.04) & (radial_l < 0.14) & (pos[left_side, 1] > tinfo["y_waist"] + 0.02)
        t_arm[left_side] = np.where(is_arm_v, proj_l, -1.0)

    if np.any(~left_side):
        rel_r = pos[~left_side] - tinfo["sh_r"]
        proj_r = np.sum(rel_r * tinfo["dir_r"], axis=1) / tinfo["len_r"]
        radial_r = np.linalg.norm(rel_r - (proj_r * tinfo["len_r"])[:, None] * tinfo["dir_r"], axis=1)
        is_arm_v = (proj_r > -0.04) & (radial_r < 0.14) & (pos[~left_side, 1] > tinfo["y_waist"] + 0.02)
        t_arm[~left_side] = np.where(is_arm_v, proj_r, -1.0)

    return t_arm


def _build_top(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    body_tree,
    body_pos,
    body_nrm,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float, np.ndarray]:
    """
    Build Top garment:
    - MakeHuman CC0 artist-modeled tops (`tshirt`, `mh_tshirt`, `mh_polo`, `collared_shirt`, `mh_sweater`, `mh_bodice`, or user `.mhclo`)
    - OR razor-straight plane-clipped + hem-solidified parametric Indian tops (`kurta_long`, `kurta_short`, `sherwani`, `nehru_jacket`, `saree_blouse`, `choli_blouse`).
    """
    top = spec.clothing.top
    empty_del = np.zeros((0,), dtype=np.int32)
    if top == "none" and not spec.clothing.top_custom_mhclo:
        return None, 99.0, -1.0, empty_del

    # Physics-Based 2D Pattern Cloth Sewing & XPBD Draping!
    if top.startswith("sewn_") and not spec.clothing.top_custom_mhclo:
        from .cloth_sewing import build_sewn_top

        part = build_sewn_top(assets, verts, spec)
        y_lo = float(part.positions[:, 1].min()) if len(part.positions) else tinfo["y_pelvis"]
        sl_est = 0.0 if top in ("sewn_vest", "sewn_apron") else float(spec.clothing.top_sleeve_length)
        return part, y_lo, sl_est, empty_del

    mh_lib = load_mhclo_library()
    mh_map = {
        "tshirt": "mh_relaxed_tee",
        "mh_tshirt": "mh_tshirt",
        "mh_polo": "mh_polo",
        "collared_shirt": "mh_polo",
        "mh_sweater": "mh_sweater",
        "mh_bodice": "mh_bodice",
    }
    chosen_mh = spec.clothing.top_custom_mhclo or mh_map.get(top)
    free_lib = load_free_mesh_library()
    if chosen_mh and chosen_mh in free_lib:
        adj = spec.clothing.top_custom_adjust
        part = fit_custom_free_mesh(
            free_lib[chosen_mh], assets, verts, "Top", "Top",
            scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z, auto_conform=adj.auto_conform,
        )
        y_lo = float(part.positions[:, 1].min()) if len(part.positions) else tinfo["y_pelvis"]
        return part, y_lo, 0.45, empty_del

    if chosen_mh and chosen_mh in mh_lib:
        ease_m = (float(spec.clothing.top_ease) - 0.45) * 0.010
        part, del_v = fit_mhclo_to_body(
            mh_lib[chosen_mh],
            assets,
            verts,
            name="Top",
            material_name="Top",
            ease_offset_m=ease_m,
            double_sided=True,
        )
        part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.008 + max(0.0, ease_m))
        if len(part.positions) > 0:
            y_lo = float(part.positions[:, 1].min())
            y_hi = float(part.positions[:, 1].max())
            part.uvs = _front_centered_uv(part.positions, y_min=y_lo, y_max=y_hi)
            sleeve_est = 0.85 if chosen_mh == "mh_sweater" else (0.0 if chosen_mh == "mh_bodice" else 0.38)
            return part, y_lo, sleeve_est, del_v
        return part, tinfo["y_pelvis"], 0.35, del_v

    # --- Plane-Clipped, Hem-Solidified Parametric Indian Tops ---
    y_neck = tinfo["y_neck"]
    y_waist = tinfo["y_waist"]
    y_pelvis = tinfo["y_pelvis"]
    y_knee = tinfo["y_knee"]
    y_underbust = tinfo["y_underbust"]

    sleeve_len = float(spec.clothing.top_sleeve_length)
    ease = float(spec.clothing.top_ease)
    hem_t = float(spec.clothing.top_hem_length)
    flare_param = float(spec.clothing.top_flare)
    neck_style = spec.clothing.top_neckline
    neck_depth = float(spec.clothing.top_neck_depth)

    if top in ("saree_blouse", "choli_blouse"):
        y_hem = y_underbust + 0.03 - hem_t * 0.14
        use_skirt_extension = False
        offset = 0.008 + 0.006 * ease
        flare = 0.0
    elif top == "nehru_jacket":
        y_hem = y_pelvis - 0.02 - hem_t * 0.10
        use_skirt_extension = False
        offset = 0.017 + 0.008 * ease
        flare = 0.06 * flare_param
        sleeve_len = 0.0
    else:
        y_hem = y_waist - hem_t * (y_waist - (y_knee - 0.02))
        use_skirt_extension = y_hem < (y_pelvis - 0.03)
        offset = (0.014 if top == "sherwani" else 0.010) + 0.010 * ease
        flare = (0.05 + 0.22 * flare_param) if use_skirt_extension else 0.04 * flare_param

    collar_h = 0.030 if neck_style == "mandarin_collar" else (0.022 if neck_style == "collared_open" else 0.004)
    y_top_max = y_neck + collar_h
    y_tights_bottom = y_pelvis if use_skirt_extension else y_hem

    # Extract padded upper region from helper_tights (generous margin so plane-clipping does ALL exact cuts!)
    grp_t = assets.groups["helper_tights"]
    tc = verts[grp_t["tris_v"]].mean(axis=1)
    padded_mask = (tc[:, 1] >= y_tights_bottom - 0.12) & (tc[:, 1] <= y_top_max + 0.08)
    upper_part = extract_submesh_from_makehuman(
        name="Top_Upper",
        material_name="Top",
        all_verts=verts,
        all_uvs=assets.base_uvs,
        all_joints=assets.joints,
        all_weights=assets.weights,
        tris_v=grp_t["tris_v"],
        tris_vt=grp_t["tris_vt"],
        face_mask=padded_mask,
        morph_deltas_full=morph_deltas_full,
        double_sided=True,
    )

    if len(upper_part.positions) > 0:
        # 1. Exact razor-straight horizontal bottom hem cut!
        upper_part = clip_mesh_by_scalar_field(upper_part, upper_part.positions[:, 1], threshold=y_tights_bottom, keep_ge=True)
        # 2. Exact razor-straight horizontal top collar cut!
        upper_part = clip_mesh_by_scalar_field(upper_part, upper_part.positions[:, 1], threshold=y_top_max, keep_ge=False)
        # 3. Exact perpendicular sleeve cuff cut along shoulder -> wrist axis!
        if len(upper_part.positions) > 0:
            arm_prog = _compute_arm_progress(upper_part.positions, tinfo)
            eff_sleeve = max(0.02, sleeve_len) if sleeve_len > 0.03 else -0.01
            upper_part = clip_mesh_by_scalar_field(upper_part, arm_prog, threshold=eff_sleeve, keep_ge=False)
        # 4. Exact smooth curved/V neckline cutout!
        if len(upper_part.positions) > 0:
            p = upper_part.positions
            abs_x = np.abs(p[:, 0])
            front_w = np.clip((p[:, 2] - 0.015) / 0.04, 0.0, 1.0)
            d_depth = 0.022 + 0.095 * neck_depth
            if neck_style == "v_neck":
                y_cut = y_neck - d_depth * np.clip(1.0 - abs_x / 0.085, 0.0, 1.0) * front_w
            elif neck_style == "boat_neck":
                y_cut = y_neck - (0.028 + 0.025 * neck_depth) * np.clip(1.0 - (abs_x / 0.115) ** 4, 0.0, 1.0) * front_w
            elif neck_style == "scoop":
                y_cut = y_neck - d_depth * np.sqrt(np.clip(1.0 - (abs_x / 0.092) ** 2, 0.0, 1.0)) * front_w
            elif neck_style == "collared_open":
                y_cut = y_neck - (0.055 + 0.050 * neck_depth) * np.clip(1.0 - abs_x / 0.055, 0.0, 1.0) * front_w
            elif neck_style == "mandarin_collar":
                y_cut = y_neck + collar_h - (collar_h + 0.032) * np.clip(1.0 - abs_x / 0.024, 0.0, 1.0) * front_w
            else:
                y_cut = y_neck - (0.026 + 0.048 * neck_depth) * np.sqrt(np.clip(1.0 - (abs_x / 0.080) ** 2, 0.0, 1.0)) * front_w
            # Keep vertices where y <= y_cut + (1 - front_w)*0.5 (never cut back!)
            neck_keep_scalar = (y_cut + (1.0 - front_w) * 0.25) - p[:, 1]
            upper_part = clip_mesh_by_scalar_field(upper_part, neck_keep_scalar, threshold=0.0, keep_ge=True)

        upper_part = _inflate_along_normals(
            upper_part, offset_m=offset, radial_flare=flare * 0.35, flare_y_start=y_waist, flare_y_end=y_tights_bottom
        )

    parts_to_combine = [upper_part]

    if use_skirt_extension:
        grp_s = assets.groups["helper_skirt"]
        sc = verts[grp_s["tris_v"]].mean(axis=1)
        s_pad = (sc[:, 1] >= y_hem - 0.14) & (sc[:, 1] <= y_waist + 0.14)
        lower_part = extract_submesh_from_makehuman(
            name="Top_Lower",
            material_name="Top",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=grp_s["tris_v"],
            tris_vt=grp_s["tris_vt"],
            face_mask=s_pad,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        if spec.style_mode != "stylized_lowpoly" and len(lower_part.indices) > 0:
            lower_part = subdivide_mesh_part(lower_part, smooth_alpha=0.22)
        if len(lower_part.positions) > 0:
            # Exact straight horizontal plane-clip at kurta hem and waist join!
            lower_part = clip_mesh_by_scalar_field(lower_part, lower_part.positions[:, 1], threshold=y_hem, keep_ge=True)
            lower_part = clip_mesh_by_scalar_field(lower_part, lower_part.positions[:, 1], threshold=y_waist + 0.055, keep_ge=False)
            lower_part = _inflate_along_normals(
                lower_part, offset_m=offset + 0.011, radial_flare=flare, flare_y_start=y_waist + 0.05, flare_y_end=y_hem
            )
            parts_to_combine.append(lower_part)

    merged = merge_mesh_parts(parts_to_combine, name="Top", material_name="Top")
    if len(merged.positions) > 0:
        merged = _enforce_body_clearance(merged, body_tree, body_pos, body_nrm, min_clearance=0.010 + 0.007 * ease)
        # Add real 4.5mm folded cloth hem/cuff/collar thickness!
        merged = add_hem_thickness(merged, thickness_m=0.0045)
        merged.uvs = _front_centered_uv(merged.positions, y_min=y_hem, y_max=y_top_max)
        merged.double_sided = True
    return merged, y_hem, sleeve_len, empty_del


def _build_bottom(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    body_tree,
    body_pos,
    body_nrm,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
) -> Tuple[Optional[MeshPart], float, float, np.ndarray]:
    """
    Build Bottom garment:
    - MakeHuman CC0 artist-modeled bottoms (`trousers`, `mh_trousers`, `salwar`, `shorts`, `mh_long_skirt`, or user `.mhclo`)
    - OR razor-straight plane-clipped + hem-solidified parametric Indian bottoms (`saree_skirt`, `dhoti`, `lungi`, `pajama`, `churidar`, `jeans`).
    """
    bot = spec.clothing.bottom
    empty_del = np.zeros((0,), dtype=np.int32)
    if bot == "none" and not spec.clothing.bottom_custom_mhclo:
        return None, -1.0, 99.0, empty_del

    if bot.startswith("sewn_") and not spec.clothing.bottom_custom_mhclo:
        from .cloth_sewing import build_sewn_bottom

        part = build_sewn_bottom(assets, verts, spec)
        y_hi = float(part.positions[:, 1].max()) if len(part.positions) else tinfo["y_waist"]
        y_lo = float(part.positions[:, 1].min()) if len(part.positions) else tinfo["y_ankle"]
        return part, y_hi, y_lo, empty_del

    mh_lib = load_mhclo_library()
    mh_map = {
        "trousers": "mh_trousers",
        "mh_trousers": "mh_trousers",
        "salwar": "mh_salwar",
        "shorts": "mh_shorts",
        "mh_long_skirt": "mh_long_skirt",
    }
    chosen_mh = spec.clothing.bottom_custom_mhclo or mh_map.get(bot)
    free_lib = load_free_mesh_library()
    if chosen_mh and chosen_mh in free_lib:
        adj = spec.clothing.bottom_custom_adjust
        part = fit_custom_free_mesh(
            free_lib[chosen_mh], assets, verts, "Bottom", "Bottom",
            scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z, auto_conform=adj.auto_conform,
        )
        y_lo = float(part.positions[:, 1].min()) if len(part.positions) else tinfo["y_ankle"]
        y_hi = float(part.positions[:, 1].max()) if len(part.positions) else tinfo["y_waist"]
        return part, y_hi, y_lo, empty_del

    if chosen_mh and chosen_mh in mh_lib:
        ease_m = (float(spec.clothing.bottom_ease) - 0.45) * 0.010
        part, del_v = fit_mhclo_to_body(
            mh_lib[chosen_mh],
            assets,
            verts,
            name="Bottom",
            material_name="Bottom",
            ease_offset_m=ease_m,
            double_sided=True,
        )
        part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.007 + max(0.0, ease_m))
        if len(part.positions) > 0:
            y_lo = float(part.positions[:, 1].min())
            y_hi = float(part.positions[:, 1].max())
            part.uvs = _front_centered_uv(part.positions, y_min=y_lo, y_max=y_hi)
            return part, y_hi, y_lo, del_v
        return part, tinfo["y_waist"], tinfo["y_ankle"], del_v

    # --- Plane-Clipped, Hem-Solidified Parametric Bottoms ---
    y_waist = tinfo["y_waist"]
    y_pelvis = tinfo["y_pelvis"]
    y_ankle = tinfo["y_ankle"]

    ease = float(spec.clothing.bottom_ease)
    rise = float(spec.clothing.bottom_waist_rise)
    length_t = float(spec.clothing.bottom_length)
    pleat_n = int(spec.clothing.bottom_pleat_count)
    pleat_d = float(spec.clothing.bottom_pleat_depth)

    y_top = y_pelvis + 0.04 + rise * (y_waist - y_pelvis + 0.05)

    if bot in ("dhoti", "lungi", "saree_skirt"):
        grp_s = assets.groups["helper_skirt"]
        sc = verts[grp_s["tris_v"]].mean(axis=1)
        y_bot = y_waist - length_t * (y_waist - (y_ankle + 0.008))
        s_pad = (sc[:, 1] >= y_bot - 0.14) & (sc[:, 1] <= y_top + 0.14)
        part = extract_submesh_from_makehuman(
            name="Bottom",
            material_name="Bottom",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=grp_s["tris_v"],
            tris_vt=grp_s["tris_vt"],
            face_mask=s_pad,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        if len(part.indices) > 0:
            if spec.style_mode != "stylized_lowpoly":
                part = subdivide_mesh_part(part, smooth_alpha=0.25)
            # Razor-straight horizontal waist and bottom hem cuts!
            part = clip_mesh_by_scalar_field(part, part.positions[:, 1], threshold=y_bot, keep_ge=True)
            part = clip_mesh_by_scalar_field(part, part.positions[:, 1], threshold=y_top, keep_ge=False)

            if len(part.positions) > 0:
                pos = part.positions.copy()
                cz = float(np.median(pos[:, 2]))
                angles = np.arctan2(pos[:, 0], pos[:, 2] - cz)
                t_down = np.clip((y_top - pos[:, 1]) / max(y_top - y_bot, 0.1), 0.0, 1.0)
                nrm = compute_smooth_normals(pos, part.indices)

                if bot == "saree_skirt":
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

                part.positions = pos.astype(np.float32)
                part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.012)
                part = add_hem_thickness(part, thickness_m=0.0045)
                part.uvs = _front_centered_uv(part.positions, y_min=y_bot, y_max=y_top)
                part.double_sided = True
        return part, y_top, y_bot, empty_del

    # Fitted / tailored parametric trousers (jeans, pajama, churidar) with exact plane-clipped cuffs!
    tuck_under = 0.025 if spec.clothing.top in ("kurta_long", "sherwani", "kurta_short") else 0.0
    y_top_eff = y_top - tuck_under
    y_bot = y_waist - length_t * (y_waist - (y_ankle + 0.012))
    offset = (0.008 if bot in ("jeans", "churidar") else 0.011) + 0.009 * ease

    grp_t = assets.groups["helper_tights"]
    tc = verts[grp_t["tris_v"]].mean(axis=1)
    # Exclude arms cleanly via dominant bone
    b_idx = assets.bone_name_to_idx
    arm_bones = {
        b_idx["upperarm_l"], b_idx["upperarm_r"],
        b_idx["lowerarm_l"], b_idx["lowerarm_r"],
        b_idx["hand_l"], b_idx["hand_r"],
    }
    is_arm = np.isin(assets.joints[grp_t["tris_v"][:, 0], 0], list(arm_bones))
    b_pad = (~is_arm) & (tc[:, 1] >= y_bot - 0.12) & (tc[:, 1] <= y_top_eff + 0.12)

    part = extract_submesh_from_makehuman(
        name="Bottom",
        material_name="Bottom",
        all_verts=verts,
        all_uvs=assets.base_uvs,
        all_joints=assets.joints,
        all_weights=assets.weights,
        tris_v=grp_t["tris_v"],
        tris_vt=grp_t["tris_vt"],
        face_mask=b_pad,
        morph_deltas_full=morph_deltas_full,
        double_sided=True,
    )
    if len(part.positions) > 0:
        # Exact razor-straight waistband and ankle cuff cuts!
        part = clip_mesh_by_scalar_field(part, part.positions[:, 1], threshold=y_bot, keep_ge=True)
        part = clip_mesh_by_scalar_field(part, part.positions[:, 1], threshold=y_top_eff, keep_ge=False)

        if len(part.positions) > 0:
            pos = part.positions.copy()
            nrm = compute_smooth_normals(pos, part.indices)
            t_leg = np.clip((y_pelvis - pos[:, 1]) / max(y_pelvis - y_bot, 0.1), 0.0, 1.0)
            if bot == "churidar":
                gather = np.where(t_leg > 0.70, np.sin(t_leg * 65.0) * 0.0045 + 0.003, 0.0)
                pos += nrm * (offset + gather)[:, None]
            else:
                pos += nrm * float(offset)
            part.positions = pos.astype(np.float32)
            part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.009)
            part = add_hem_thickness(part, thickness_m=0.0045)
            part.uvs = _front_centered_uv(part.positions, y_min=y_bot, y_max=y_top_eff)
            part.double_sided = True

    return part, y_top_eff, y_bot, empty_del


def _catmull_rom_resample(pts: np.ndarray, n_samples: int) -> np.ndarray:
    n = len(pts)
    if n < 2:
        return pts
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
    spine = _catmull_rom_resample(ctrl_pts, n_len_samples)
    t_ctrl = np.linspace(0.0, 1.0, len(ctrl_pts))
    t_samp = np.linspace(0.0, 1.0, n_len_samples)
    widths = np.interp(t_samp, t_ctrl, ctrl_widths).astype(np.float32)

    nhints = np.stack([np.interp(t_samp, t_ctrl, ctrl_nhints[:, c]) for c in range(3)], axis=1).astype(np.float32)
    nh_len = np.linalg.norm(nhints, axis=1, keepdims=True)
    nhints /= np.where(nh_len < 1e-6, 1.0, nh_len)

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
    drape = spec.clothing.drape
    if spec.clothing.drape_custom_mhclo:
        from .mhclo_loader import fit_custom_free_mesh, load_free_mesh_library

        free_lib = load_free_mesh_library()
        if spec.clothing.drape_custom_mhclo in free_lib:
            adj = spec.clothing.drape_custom_adjust
            part = fit_custom_free_mesh(
                free_lib[spec.clothing.drape_custom_mhclo],
                assets,
                verts,
                name="Sewn_CustomDrape",
                material_name="Drape",
                scale=adj.scale,
                offset_y=adj.offset_y,
                offset_z=adj.offset_z,
                auto_conform=adj.auto_conform,
            )
            return part, {}

    if drape == "none" and not spec.clothing.drape_custom_mhclo:
        return None, {}

    if drape.startswith("sewn_"):
        from .cloth_sewing import build_sewn_drape

        part = build_sewn_drape(assets, verts, spec)
        return part, {}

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


def _build_kolhapuri_chappal(assets: ManasAssets, verts: np.ndarray) -> Optional[MeshPart]:
    """
    Anatomical Kolhapuri Chappal sculpted directly from the morphed foot bottom contour!
    Flat beveled leather sole sits strictly UNDER the foot (`y_sole - 0.009` to `y_sole + 0.001`),
    with a crisp contoured forefoot leather band arching cleanly over the instep — NEVER covers or crushes toes!
    """
    b_idx = assets.bone_name_to_idx
    body_v = verts[assets.groups["body"]["verts"]]
    parts: List[MeshPart] = []

    for side in ("l", "r"):
        foot_h = _bone_pos(assets, verts, f"foot_{side}", "head")
        ball_h = _bone_pos(assets, verts, f"ball_{side}", "head")
        sign = 1.0 if side == "l" else -1.0
        foot_pts = body_v[(body_v[:, 1] < foot_h[1] + 0.015) & (body_v[:, 0] * sign > 0.01)]
        if len(foot_pts) < 20:
            continue

        y_sole = float(foot_pts[:, 1].min())
        z_heel = float(foot_pts[:, 2].min()) - 0.006
        z_toe = float(foot_pts[:, 2].max()) + 0.008
        fb = b_idx[f"foot_{side}"]
        bb = b_idx[f"ball_{side}"]

        # Sample exact foot silhouette width along Z slices from heel to toe!
        n_slices = 14
        z_slices = np.linspace(z_heel, z_toe, n_slices)
        left_x, right_x, mid_x = [], [], []
        for zs in z_slices:
            band = foot_pts[np.abs(foot_pts[:, 2] - zs) < 0.022]
            if len(band) >= 3:
                x_min = float(np.percentile(band[:, 0], 3)) - 0.004
                x_max = float(np.percentile(band[:, 0], 97)) + 0.004
            else:
                xc = float(np.mean(foot_pts[:, 0]))
                x_min, x_max = xc - 0.026, xc + 0.026
            left_x.append(x_min)
            right_x.append(x_max)
            mid_x.append(0.5 * (x_min + x_max))

        # Build crisp beveled footbed slab (top surface at y_sole, bottom at y_sole - 0.009)
        sole_thick = 0.009
        n_ring = 2 * n_slices - 2  # perimeter around sole
        perim_xz: List[Tuple[float, float]] = []
        # Heel -> toe along outer edge, then toe -> heel along inner edge
        for i in range(n_slices):
            perim_xz.append((right_x[i], float(z_slices[i])))
        for i in range(n_slices - 2, 0, -1):
            perim_xz.append((left_x[i], float(z_slices[i])))

        m = len(perim_xz)
        positions, uvs, joints, weights, tris = [], [], [], [], []
        # Top perimeter (0..m-1), Bottom perimeter (m..2m-1), Top center (2m), Bottom center (2m+1)
        for ring_i, y_val in enumerate([y_sole + 0.001, y_sole - sole_thick]):
            for px, pz in perim_xz:
                positions.append([px, y_val, pz])
                u = (pz - z_heel) / max(z_toe - z_heel, 0.05)
                uvs.append([u, 0.25 if ring_i == 0 else 0.75])
                if pz > ball_h[2] - 0.01:
                    joints.append([bb, fb, 0, 0])
                    weights.append([0.75, 0.25, 0.0, 0.0])
                else:
                    joints.append([fb, 0, 0, 0])
                    weights.append([1.0, 0.0, 0.0, 0.0])

        cx_m = float(np.mean(mid_x))
        cz_m = 0.5 * (z_heel + z_toe)
        top_c = len(positions)
        positions.append([cx_m, y_sole + 0.001, cz_m])
        uvs.append([0.5, 0.25])
        joints.append([fb, bb, 0, 0])
        weights.append([0.6, 0.4, 0.0, 0.0])

        bot_c = len(positions)
        positions.append([cx_m, y_sole - sole_thick, cz_m])
        uvs.append([0.5, 0.75])
        joints.append([fb, bb, 0, 0])
        weights.append([0.6, 0.4, 0.0, 0.0])

        for i in range(m):
            j = (i + 1) % m
            # Side wall
            tris.append([i, j, m + j])
            tris.append([i, m + j, m + i])
            # Top cap
            tris.append([top_c, j, i])
            # Bottom cap
            tris.append([bot_c, m + i, m + j])

        p_arr = np.asarray(positions, dtype=np.float32)
        t_arr = np.asarray(tris, dtype=np.uint32)
        parts.append(
            MeshPart(
                name=f"Chappal_Sole_{side}",
                material_name="Footwear",
                positions=p_arr,
                normals=compute_smooth_normals(p_arr, t_arr),
                uvs=np.asarray(uvs, dtype=np.float32),
                indices=t_arr,
                joints=np.asarray(joints, dtype=np.uint8),
                weights=np.asarray(weights, dtype=np.float32),
                double_sided=True,
            )
        )

        # Crisp arched leather forefoot strap sitting cleanly OVER the instep!
        z_strap_c = float(ball_h[2]) - 0.018
        strap_band = foot_pts[(foot_pts[:, 2] > z_strap_c - 0.026) & (foot_pts[:, 2] < z_strap_c + 0.026)]
        if len(strap_band) >= 6:
            sx_min = float(np.percentile(strap_band[:, 0], 2)) - 0.004
            sx_max = float(np.percentile(strap_band[:, 0], 98)) + 0.004
            sy_top = float(np.percentile(strap_band[:, 1], 99)) + 0.006
            n_u = 12
            n_v = 4
            s_pos, s_uv, s_j, s_w, s_tri = [], [], [], [], []
            for iv in range(n_v):
                vz = z_strap_c + ((iv / (n_v - 1)) - 0.5) * 0.044
                for iu in range(n_u):
                    u = iu / (n_u - 1)
                    ang = u * np.pi
                    x_s = 0.5 * (sx_min + sx_max) - 0.5 * (sx_max - sx_min) * np.cos(ang)
                    y_s = y_sole + (sy_top - y_sole) * (np.sin(ang) ** 0.72)
                    s_pos.append([x_s, y_s, vz])
                    s_uv.append([u, iv / (n_v - 1)])
                    s_j.append([fb, bb, 0, 0])
                    s_w.append([0.65, 0.35, 0.0, 0.0])
            for iv in range(n_v - 1):
                for iu in range(n_u - 1):
                    a = iv * n_u + iu
                    b = a + 1
                    c = (iv + 1) * n_u + iu
                    d = c + 1
                    s_tri.append([a, b, c])
                    s_tri.append([b, d, c])
            sp = np.asarray(s_pos, dtype=np.float32)
            st = np.asarray(s_tri, dtype=np.uint32)
            strap_part = MeshPart(
                name=f"Chappal_Strap_{side}",
                material_name="Footwear",
                positions=sp,
                normals=compute_smooth_normals(sp, st),
                uvs=np.asarray(s_uv, dtype=np.float32),
                indices=st,
                joints=np.asarray(s_j, dtype=np.uint8),
                weights=np.asarray(s_w, dtype=np.float32),
                double_sided=True,
            )
            parts.append(add_hem_thickness(strap_part, thickness_m=0.003))

    if not parts:
        return None
    return merge_mesh_parts(parts, name="Footwear", material_name="Footwear")


def _build_footwear(
    assets: ManasAssets, verts: np.ndarray, spec: CharacterSpec
) -> Tuple[Optional[MeshPart], np.ndarray]:
    """
    Build real artist-modeled MakeHuman CC0 shoes (sneakers, formal oxfords, boots,
    slip-on flats/mojari, strap cloth shoes, T-bar sandals) OR contoured Kolhapuri chappal!
    """
    fw = spec.clothing.footwear
    empty_del = np.zeros((0,), dtype=np.int32)
    if fw == "barefoot" and not spec.clothing.footwear_custom_mhclo:
        return None, empty_del

    mh_lib = load_mhclo_library()
    fw_mh_map = {
        "sneakers": "mh_sneakers",
        "formal_shoes": "mh_formal_oxford",
        "boots": "mh_boots",
        "mojari": "mh_flats",
        "cloth_shoes": "mh_cloth_shoes",
        "sandals": "mh_sandals",
    }
    chosen_mh = spec.clothing.footwear_custom_mhclo or fw_mh_map.get(fw)
    free_lib = load_free_mesh_library()
    if chosen_mh and chosen_mh in free_lib:
        adj = spec.clothing.footwear_custom_adjust
        part = fit_custom_free_mesh(
            free_lib[chosen_mh], assets, verts, "Footwear", "Footwear",
            scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z, auto_conform=False,
        )
        return part, empty_del

    if chosen_mh and chosen_mh in mh_lib:
        part, del_v = fit_mhclo_to_body(
            mh_lib[chosen_mh],
            assets,
            verts,
            name="Footwear",
            material_name="Footwear",
            ease_offset_m=0.001,
            double_sided=True,
        )
        # Keep footwear resting cleanly on ground (y >= 0.0) without clipping floor!
        if len(part.positions) > 0:
            min_y = float(part.positions[:, 1].min())
            if min_y < -0.001:
                part.positions[:, 1] -= min_y
                part.normals = compute_smooth_normals(part.positions, part.indices)
            if fw == "sneakers":
                # Map V cleanly from true 3D height so the rubber sole accent sits strictly on the bottom 18mm sole!
                y0 = float(part.positions[:, 1].min())
                y1 = float(part.positions[:, 1].max())
                v_h = 1.0 - np.clip((part.positions[:, 1] - y0) / max(y1 - y0, 0.05), 0.0, 1.0)
                part.uvs[:, 1] = v_h.astype(np.float32)
        return part, del_v

    if fw == "chappal":
        return _build_kolhapuri_chappal(assets, verts), empty_del

    return None, empty_del


def _build_modesty_underwear(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    tinfo: dict,
    body_tree,
    body_pos,
    body_nrm,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
    need_bottom: bool,
    need_top: bool,
) -> List[MeshPart]:
    """Build crisp, matte studio boxer-briefs (and feminine athletic bandeau) whenever undressed so crotch is always cleanly covered."""
    out: List[MeshPart] = []
    if not (need_bottom or need_top):
        return out

    tights = assets.groups["helper_tights"]
    tris_v = tights["tris_v"]
    tris_vt = tights["tris_vt"]
    fc = verts[tris_v].mean(axis=1)

    if need_bottom:
        y_top = tinfo["y_pelvis"] + (tinfo["y_waist"] - tinfo["y_pelvis"]) * 0.42
        y_bot = tinfo["y_pelvis"] - (tinfo["y_pelvis"] - tinfo["y_knee"]) * 0.36
        # Include a generous margin before exact plane clipping
        rough_mask = (fc[:, 1] >= y_bot - 0.06) & (fc[:, 1] <= y_top + 0.06)
        part = extract_submesh_from_makehuman(
            name="Modesty_Briefs",
            material_name="Modesty",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=tris_v,
            tris_vt=tris_vt,
            face_mask=rough_mask,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        if len(part.positions) > 0:
            part = clip_mesh_by_scalar_field(part, part.positions[:, 1] - y_bot, keep_ge=True)
        if len(part.positions) > 0:
            part = clip_mesh_by_scalar_field(part, y_top - part.positions[:, 1], keep_ge=True)
        if len(part.positions) > 0:
            part = _inflate_along_normals(part, offset_m=0.0055)
            part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.0072)
            part = add_hem_thickness(part, thickness_m=0.0018)
            part.uvs = _front_centered_uv(part.positions, y_bot, y_top)
            out.append(part)

    if need_top:
        y_bot = tinfo["y_underbust"] - 0.015
        y_top = tinfo["y_chest"] + (tinfo["y_neck"] - tinfo["y_chest"]) * 0.38
        rough_mask = (fc[:, 1] >= y_bot - 0.05) & (fc[:, 1] <= y_top + 0.05) & (np.abs(fc[:, 0]) < tinfo["sh_x"] + 0.05)
        part = extract_submesh_from_makehuman(
            name="Modesty_Top",
            material_name="Modesty",
            all_verts=verts,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=tris_v,
            tris_vt=tris_vt,
            face_mask=rough_mask,
            morph_deltas_full=morph_deltas_full,
            double_sided=True,
        )
        if len(part.positions) > 0:
            t_arm = _compute_arm_progress(part.positions, tinfo)
            part = clip_mesh_by_scalar_field(part, 0.02 - t_arm, keep_ge=True)
        if len(part.positions) > 0:
            part = clip_mesh_by_scalar_field(part, part.positions[:, 1] - y_bot, keep_ge=True)
        if len(part.positions) > 0:
            part = clip_mesh_by_scalar_field(part, y_top - part.positions[:, 1], keep_ge=True)
        if len(part.positions) > 0:
            part = _inflate_along_normals(part, offset_m=0.0045)
            part = _enforce_body_clearance(part, body_tree, body_pos, body_nrm, min_clearance=0.0055)
            part = add_hem_thickness(part, thickness_m=0.0028)
            part.uvs = _front_centered_uv(part.positions, y_bot, y_top)
            out.append(part)

    return out


def build_clothing(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    morph_deltas_full: Optional[Dict[str, np.ndarray]] = None,
    next_spring_bone_idx: int = 53,
) -> ClothingBuildResult:
    """Build all enabled clothing, saree/drapes, modesty cover, and real CC0 MakeHuman footwear."""
    tinfo = _classify_tights_info(assets, verts)
    body_tree, body_pos, body_nrm = _body_surface_tree(assets, verts)

    parts: List[MeshPart] = []
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}
    mh_delete_verts: List[np.ndarray] = []

    from .mhclo_loader import build_baked_pattern_hardware
    free_lib_hw = load_free_mesh_library()

    top_part, top_y_hem, top_sleeve_t, top_del = _build_top(
        assets, verts, spec, tinfo, body_tree, body_pos, body_nrm, morph_deltas_full
    )
    if top_part is not None and len(top_part.positions) > 0:
        parts.append(top_part)
        if spec.clothing.top_custom_mhclo and spec.clothing.top_custom_mhclo in free_lib_hw:
            adj = spec.clothing.top_custom_adjust
            hw = build_baked_pattern_hardware(
                free_lib_hw[spec.clothing.top_custom_mhclo], top_part, "Top_Hardware", "Top_Hardware",
                scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z,
            )
            if hw is not None:
                parts.append(hw)
        if len(top_del) > 0:
            mh_delete_verts.append(top_del)

    bot_part, bot_y_top, bot_y_bot, bot_del = _build_bottom(
        assets, verts, spec, tinfo, body_tree, body_pos, body_nrm, morph_deltas_full
    )
    if bot_part is not None and len(bot_part.positions) > 0:
        parts.append(bot_part)
        if spec.clothing.bottom_custom_mhclo and spec.clothing.bottom_custom_mhclo in free_lib_hw:
            adj = spec.clothing.bottom_custom_adjust
            hw = build_baked_pattern_hardware(
                free_lib_hw[spec.clothing.bottom_custom_mhclo], bot_part, "Bottom_Hardware", "Bottom_Hardware",
                scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z,
            )
            if hw is not None:
                parts.append(hw)
        if len(bot_del) > 0:
            mh_delete_verts.append(bot_del)

    # Automatic clean studio modesty cover when undressed (always covers crotch when bottom is none!)
    if spec.clothing.modesty_underwear:
        need_bot_modesty = bot_part is None or len(bot_part.positions) == 0
        need_top_modesty = (top_part is None or len(top_part.positions) == 0) and (spec.body.gender < 0.45)
        modesty_parts = _build_modesty_underwear(
            assets,
            verts,
            spec,
            tinfo,
            body_tree,
            body_pos,
            body_nrm,
            morph_deltas_full,
            need_bottom=need_bot_modesty,
            need_top=need_top_modesty,
        )
        parts.extend(modesty_parts)

    drape_part, d_springs = _build_drape(
        assets, verts, spec, body_tree, body_pos, body_nrm, next_spring_bone_idx
    )
    if drape_part is not None and len(drape_part.positions) > 0:
        parts.append(drape_part)
        if spec.clothing.drape_custom_mhclo and spec.clothing.drape_custom_mhclo in free_lib_hw:
            adj = spec.clothing.drape_custom_adjust
            hw = build_baked_pattern_hardware(
                free_lib_hw[spec.clothing.drape_custom_mhclo], drape_part, "Drape_Hardware", "Drape_Hardware",
                scale=adj.scale, offset_y=adj.offset_y, offset_z=adj.offset_z,
            )
            if hw is not None:
                parts.append(hw)
        spring_chains.update(d_springs)

    fw_part, fw_del = _build_footwear(assets, verts, spec)
    if fw_part is not None and len(fw_part.positions) > 0:
        parts.append(fw_part)
        if len(fw_del) > 0:
            mh_delete_verts.append(fw_del)

    # Conservative hidden-body face culling (NEVER cull hands/fingers or visible ankles/toes!)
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

        # Honor explicit MakeHuman .mhclo delete_verts safely (only when ALL 3 vertices of a body triangle are in delete_verts and never hands!)
        if mh_delete_verts:
            del_mask_v = np.zeros(len(verts), dtype=bool)
            for dv in mh_delete_verts:
                valid_dv = dv[(dv >= 0) & (dv < len(verts))]
                del_mask_v[valid_dv] = True
            tri_del = del_mask_v[body_tris[:, 0]] & del_mask_v[body_tris[:, 1]] & del_mask_v[body_tris[:, 2]]
            hidden |= tri_del & (~is_hand)

        if (
            spec.clothing.top != "none"
            and not spec.clothing.top.startswith("sewn_")
            and not (spec.clothing.top_custom_mhclo or "").startswith("pattern_")
        ):
            y_top_safe = tinfo["y_neck"] - 0.11
            y_bot_safe = top_y_hem + 0.055
            if y_top_safe > y_bot_safe:
                hidden |= (~is_arm) & (~is_hand) & (~is_foot) & (by >= y_bot_safe) & (by <= y_top_safe)
            if top_sleeve_t > 0.30:
                sh_x = tinfo["sh_x"]
                hand_x = abs(float(_bone_pos(assets, verts, "hand_l", "head")[0]))
                arm_t_b = np.clip((np.abs(body_c[:, 0]) - sh_x) / max(hand_x - sh_x, 0.12), 0.0, 1.0)
                hidden |= is_arm & (~is_hand) & (arm_t_b > 0.08) & (arm_t_b < top_sleeve_t - 0.14)

        if (
            spec.clothing.bottom != "none"
            and not spec.clothing.bottom.startswith("sewn_")
            and not (spec.clothing.bottom_custom_mhclo or "").startswith("pattern_")
        ):
            y_top_safe = bot_y_top - 0.045
            y_bot_safe = bot_y_bot + 0.065
            if y_top_safe > y_bot_safe:
                hidden |= (~is_arm) & (~is_hand) & (~is_foot) & (by >= y_bot_safe) & (by <= y_top_safe)

        # For enclosed shoes, cull only toes/lower foot inside the shoe box
        if spec.clothing.footwear in ("sneakers", "formal_shoes", "boots"):
            foot_y = float(_bone_pos(assets, verts, "foot_l", "head")[1]) - 0.025
            hidden |= is_foot & (by < foot_y)

    return ClothingBuildResult(parts=parts, hidden_body_face_mask=hidden, spring_chains=spring_chains)
