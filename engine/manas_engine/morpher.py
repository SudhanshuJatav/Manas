"""Parametric MakeHuman morph engine with Indian regional presets and stylized proportion modes."""

from __future__ import annotations

from typing import Dict, Tuple
import numpy as np

from .assets import ManasAssets
from .schema import CharacterSpec, RegionPreset


# Regional phenotypic baseline blends (Caucasian, Asian, African MakeHuman basis + subtle facial bias)
REGION_ETHNIC_WEIGHTS: Dict[RegionPreset, Tuple[float, float, float]] = {
    "north_indian": (0.62, 0.30, 0.08),
    "west_indian": (0.50, 0.36, 0.14),
    "central_indian": (0.45, 0.38, 0.17),
    "east_indian": (0.38, 0.46, 0.16),
    "south_indian": (0.32, 0.36, 0.32),
    "northeast_indian": (0.14, 0.82, 0.04),
    "custom": (0.45, 0.38, 0.17),
}


def _apply_target(verts: np.ndarray, assets: ManasAssets, key: str, weight: float) -> None:
    if abs(weight) < 1e-4:
        return
    t = assets.targets.get(key)
    if t is None:
        return
    idxs, deltas = t
    if len(idxs) == 0:
        return
    verts[idxs] += deltas * float(weight)


def _apply_pair(
    verts: np.ndarray, assets: ManasAssets, pos_key: str, neg_key: str, value: float, scale: float = 1.0
) -> None:
    v = float(value) * scale
    if v > 1e-4:
        _apply_target(verts, assets, pos_key, v)
    elif v < -1e-4:
        _apply_target(verts, assets, neg_key, -v)


def _apply_bilateral(
    verts: np.ndarray, assets: ManasAssets, left_key: str, right_key: str, weight: float
) -> None:
    if abs(weight) < 1e-4:
        return
    _apply_target(verts, assets, left_key, weight)
    _apply_target(verts, assets, right_key, weight)


def compute_morphed_vertices(assets: ManasAssets, spec: CharacterSpec) -> Tuple[np.ndarray, float]:
    """
    Evaluate all MakeHuman macrodetails + fine anatomical morphs and return:
      - verts_m: (19158, 3) float32 in METERS, Y-up, +Z forward, feet grounded at Y = 0.0
      - ground_shift_m: vertical offset applied in meters
    """
    verts = assets.base_verts.copy()
    body = spec.body
    face = spec.face
    eth = spec.ethnicity

    # 1. Gender weights (0 = female, 1 = male)
    w_male = float(np.clip(body.gender, 0.0, 1.0))
    w_female = 1.0 - w_male

    # 2. Age weights: 0.0 = child/teen, 0.45 = young adult, 1.0 = old
    age = float(np.clip(body.age, 0.0, 1.0))
    if age <= 0.45:
        t = age / 0.45
        w_child = (1.0 - t) * 0.65  # Keep teen/youth playable (not infant)
        w_young = 1.0 - w_child
        w_old = 0.0
    else:
        t = (age - 0.45) / 0.55
        w_child = 0.0
        w_young = 1.0 - t
        w_old = t

    # 3. Ethnic basis normalization (driven by region unless custom)
    if eth.region != "custom":
        e_cauc, e_asian, e_afr = REGION_ETHNIC_WEIGHTS[eth.region]
    else:
        s = eth.caucasian_mix + eth.asian_mix + eth.african_mix
        if s <= 1e-5:
            e_cauc, e_asian, e_afr = (0.45, 0.38, 0.17)
        else:
            e_cauc, e_asian, e_afr = eth.caucasian_mix / s, eth.asian_mix / s, eth.african_mix / s

    # Apply ethnicity x gender x age macrodetails
    for g_name, g_w in (("male", w_male), ("female", w_female)):
        if g_w < 1e-4:
            continue
        for a_name, a_w in (("child", w_child), ("young", w_young), ("old", w_old)):
            if a_w < 1e-4:
                continue
            ga = g_w * a_w
            for e_name, e_w in (("caucasian", e_cauc), ("asian", e_asian), ("african", e_afr)):
                _apply_target(verts, assets, f"macrodetails__{e_name}-{g_name}-{a_name}", ga * e_w)

    # 4. Muscle & Weight 3x3 bilinear grid (min=0, avg=0.5, max=1)
    def tri_weights(val: float):
        v = float(np.clip(val, 0.0, 1.0))
        if v <= 0.5:
            t = v / 0.5
            return [("min", 1.0 - t), ("average", t), ("max", 0.0)]
        t = (v - 0.5) / 0.5
        return [("min", 0.0), ("average", 1.0 - t), ("max", t)]

    m_weights = tri_weights(body.muscle)
    wt_weights = tri_weights(body.weight)

    for g_name, g_w in (("male", w_male), ("female", w_female)):
        if g_w < 1e-4:
            continue
        # Young adult grid (full 3x3)
        if w_young > 1e-4:
            for m_lbl, m_w in m_weights:
                if m_w < 1e-4:
                    continue
                for wt_lbl, wt_w in wt_weights:
                    if wt_w < 1e-4:
                        continue
                    key = f"macrodetails__universal-{g_name}-young-{m_lbl}muscle-{wt_lbl}weight"
                    _apply_target(verts, assets, key, g_w * w_young * m_w * wt_w)
        # Old grid (weight axis)
        if w_old > 1e-4:
            for wt_lbl, wt_w in wt_weights:
                if wt_w < 1e-4:
                    continue
                key = f"macrodetails__universal-{g_name}-old-averagemuscle-{wt_lbl}weight"
                _apply_target(verts, assets, key, g_w * w_old * wt_w)
        # Child baseline
        if w_child > 1e-4:
            key = f"macrodetails__universal-{g_name}-child-averagemuscle-averageweight"
            _apply_target(verts, assets, key, g_w * w_child)

    # 5. Height morph (calibrated to realistic human range ~1.48m - 1.92m)
    h_val = (float(np.clip(body.height, 0.0, 1.0)) - 0.5) * 1.1  # -0.55..+0.55
    for g_name, g_w in (("male", w_male), ("female", w_female)):
        if g_w < 1e-4:
            continue
        if h_val > 1e-4:
            _apply_target(
                verts,
                assets,
                f"macrodetails__height__{g_name}-young-averagemuscle-averageweight-maxheight",
                g_w * h_val,
            )
        elif h_val < -1e-4:
            _apply_target(
                verts,
                assets,
                f"macrodetails__height__{g_name}-young-averagemuscle-averageweight-minheight",
                g_w * (-h_val),
            )

    # 6. Fine body proportions (shoulders, waist, hips, belly, bust/chest, limbs)
    _apply_pair(verts, assets, "torso__measure-shoulder-dist-incr", "torso__measure-shoulder-dist-decr", body.shoulders, 0.85)
    _apply_pair(verts, assets, "torso__measure-waist-circ-incr", "torso__measure-waist-circ-decr", body.waist, 0.85)
    _apply_pair(verts, assets, "torso__measure-hips-circ-incr", "torso__measure-hips-circ-decr", body.hips, 0.85)
    _apply_pair(verts, assets, "hip__hip-scale-horiz-incr", "hip__hip-scale-horiz-decr", body.hips, 0.45)

    if body.belly > 1e-4:
        _apply_target(verts, assets, "stomach__stomach-pregnant-incr", body.belly * 0.75)
        _apply_target(verts, assets, "stomach__stomach-tone-decr", body.belly * 0.65)
        _apply_target(verts, assets, "torso__measure-waist-circ-incr", body.belly * 0.45)

    if body.chest_bust > 1e-4:
        _apply_target(verts, assets, "torso__measure-bust-circ-incr", body.chest_bust * (0.4 + 0.6 * w_female))
        _apply_target(verts, assets, "torso__torso-muscle-pectoral-incr", body.chest_bust * w_male * 0.7)
    elif body.chest_bust < -1e-4:
        _apply_target(verts, assets, "torso__measure-bust-circ-decr", -body.chest_bust * 0.75)

    if body.arm_thickness > 1e-4:
        _apply_bilateral(verts, assets, "arms__l-upperarm-muscle-incr", "arms__r-upperarm-muscle-incr", body.arm_thickness * 0.6)
        _apply_bilateral(verts, assets, "arms__l-upperarm-fat-incr", "arms__r-upperarm-fat-incr", body.arm_thickness * 0.45)
    if body.leg_thickness > 1e-4:
        _apply_bilateral(verts, assets, "legs__l-upperleg-muscle-incr", "legs__r-upperleg-muscle-incr", body.leg_thickness * 0.6)
        _apply_bilateral(verts, assets, "legs__l-upperleg-fat-incr", "legs__r-upperleg-fat-incr", body.leg_thickness * 0.45)

    # 7. Facial anatomy morphs
    _apply_pair(verts, assets, "head__head-scale-horiz-incr", "head__head-scale-horiz-decr", face.face_width, 0.75)
    _apply_pair(verts, assets, "head__head-round", "head__head-square", face.face_roundness, 0.65)
    _apply_pair(verts, assets, "head__head-fat-incr", "head__head-fat-decr", face.face_fat, 0.8)

    if face.cheekbones > 1e-4:
        _apply_bilateral(verts, assets, "cheek__l-cheek-bones-incr", "cheek__r-cheek-bones-incr", face.cheekbones * 0.85)
    elif face.cheekbones < -1e-4:
        _apply_bilateral(verts, assets, "cheek__l-cheek-bones-decr", "cheek__r-cheek-bones-decr", -face.cheekbones * 0.85)

    _apply_pair(verts, assets, "chin__chin-width-incr", "chin__chin-width-decr", face.chin_width, 0.8)
    _apply_pair(verts, assets, "chin__chin-prominent-incr", "chin__chin-prominent-decr", face.chin_prominence, 0.8)
    _apply_pair(verts, assets, "forehead__forehead-scale-vert-incr", "forehead__forehead-scale-vert-decr", face.forehead_height, 0.7)

    # Nose
    _apply_pair(verts, assets, "nose__nose-width2-incr", "nose__nose-width2-decr", face.nose_width, 0.85)
    _apply_pair(verts, assets, "nose__nose-nostrils-width-incr", "nose__nose-nostrils-width-decr", face.nose_width, 0.6)
    _apply_pair(verts, assets, "nose__nose-scale-vert-incr", "nose__nose-scale-vert-decr", face.nose_length, 0.75)
    _apply_pair(verts, assets, "nose__nose-scale-depth-incr", "nose__nose-scale-depth-decr", face.nose_depth, 0.8)
    _apply_pair(verts, assets, "nose__nose-curve-convex", "nose__nose-curve-concave", face.nose_bridge_curve, 0.8)
    _apply_pair(verts, assets, "nose__nose-point-up", "nose__nose-point-down", face.nose_tip_angle, 0.75)

    # Eyes
    if face.eye_size > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-scale-incr", "eyes__r-eye-scale-incr", face.eye_size * 0.8)
    elif face.eye_size < -1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-scale-decr", "eyes__r-eye-scale-decr", -face.eye_size * 0.8)

    if face.eye_epicanthus > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-epicanthus-in", "eyes__r-eye-epicanthus-in", face.eye_epicanthus * 0.9)

    if face.eye_tilt > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-corner2-up", "eyes__r-eye-corner2-up", face.eye_tilt * 0.8)
    elif face.eye_tilt < -1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-corner2-down", "eyes__r-eye-corner2-down", -face.eye_tilt * 0.8)

    if face.eye_bags > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-bag-incr", "eyes__r-eye-bag-incr", face.eye_bags * 0.8)

    # Mouth
    _apply_pair(verts, assets, "mouth__mouth-scale-horiz-incr", "mouth__mouth-scale-horiz-decr", face.mouth_width, 0.75)
    _apply_pair(verts, assets, "mouth__mouth-upperlip-volume-incr", "mouth__mouth-upperlip-volume-decr", face.lip_fullness, 0.8)
    _apply_pair(verts, assets, "mouth__mouth-lowerlip-volume-incr", "mouth__mouth-lowerlip-volume-decr", face.lip_fullness, 0.8)
    _apply_pair(verts, assets, "mouth__mouth-angles-up", "mouth__mouth-angles-down", face.smile, 0.7)

    # Face aging + double chin for older heavier characters
    if spec.skin.face_aging > 0.15:
        _apply_target(verts, assets, "head__head-age-incr", spec.skin.face_aging * 0.65)
    if age > 0.55 and (body.weight > 0.6 or body.belly > 0.4):
        _apply_target(verts, assets, "neck__neck-double-incr", min(1.0, (age - 0.5) * 1.2))

    # 8. Convert from MakeHuman decimeters -> meters (0.1 scale)
    verts_m = verts * 0.1

    # 9. Stylized proportion adjustment (optional subtle stylized head/eye boost in stylized_lowpoly mode)
    head_boost = float(body.stylized_head_scale)
    if spec.style_mode == "stylized_lowpoly" and abs(head_boost) < 1e-4:
        head_boost = 0.08  # Subtle appealing indie-stylized silhouette

    if abs(head_boost) > 1e-4:
        neck_bone = assets.rig_bones[assets.bone_name_to_idx["neck_01"]]
        neck_pos = verts_m[neck_bone["head_verts"]].mean(axis=0)
        head_mask = verts_m[:, 1] > neck_pos[1]
        # Smooth ramp above neck to avoid harsh seam
        dy = np.clip((verts_m[:, 1] - neck_pos[1]) / 0.12, 0.0, 1.0)
        scale_v = 1.0 + head_boost * dy
        delta = verts_m - neck_pos
        verts_m[head_mask] = neck_pos + delta[head_mask] * scale_v[head_mask, None]

    # 10. Ground the character precisely so lowest body foot vertex sits at Y = 0.0
    body_verts_idx = assets.groups["body"]["verts"]
    min_y = float(verts_m[body_verts_idx, 1].min())
    verts_m[:, 1] -= min_y

    return verts_m.astype(np.float32), -min_y


def compute_runtime_morph_deltas(
    assets: ManasAssets, spec: CharacterSpec, base_verts_m: np.ndarray
) -> Dict[str, np.ndarray]:
    """
    Generate key runtime blendshapes (deltas in meters on the 19158-vert mesh)
    so Godot users can animate expressions or tweak body build at runtime!
    """
    deltas_out: Dict[str, np.ndarray] = {}

    def make_delta(targets_weights: list[tuple[str, float]]) -> np.ndarray:
        d = np.zeros_like(base_verts_m, dtype=np.float32)
        for key, w in targets_weights:
            t = assets.targets.get(key)
            if t is not None:
                idxs, td = t
                d[idxs] += td * float(w) * 0.1
        return d

    deltas_out["Smile"] = make_delta([("mouth__mouth-angles-up", 0.9)])
    deltas_out["Frown"] = make_delta([("mouth__mouth-angles-down", 0.85)])
    deltas_out["Heavier"] = make_delta(
        [
            ("torso__measure-waist-circ-incr", 0.85),
            ("stomach__stomach-pregnant-incr", 0.55),
            ("head__head-fat-incr", 0.5),
            ("arms__l-upperarm-fat-incr", 0.5),
            ("arms__r-upperarm-fat-incr", 0.5),
            ("legs__l-upperleg-fat-incr", 0.5),
            ("legs__r-upperleg-fat-incr", 0.5),
        ]
    )
    deltas_out["Muscular"] = make_delta(
        [
            ("torso__measure-shoulder-dist-incr", 0.65),
            ("torso__torso-muscle-pectoral-incr", 0.75),
            ("arms__l-upperarm-muscle-incr", 0.8),
            ("arms__r-upperarm-muscle-incr", 0.8),
            ("legs__l-upperleg-muscle-incr", 0.75),
            ("legs__r-upperleg-muscle-incr", 0.75),
        ]
    )
    deltas_out["Older"] = make_delta(
        [
            ("head__head-age-incr", 0.75),
            ("eyes__l-eye-bag-incr", 0.7),
            ("eyes__r-eye-bag-incr", 0.7),
            ("neck__neck-double-incr", 0.5),
        ]
    )
    return deltas_out
