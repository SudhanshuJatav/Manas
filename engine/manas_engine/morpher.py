"""Parametric MakeHuman morph engine with neutral cranial structure blending and strong expressive facial sculpts."""

from __future__ import annotations

from typing import Dict, Tuple
import numpy as np

from .assets import ManasAssets
from .schema import CharacterSpec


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
    Evaluate all MakeHuman macrodetails + expressive anatomical facial morphs and return:
      - verts_m: (19158, 3) float32 in METERS, Y-up, +Z forward, feet grounded at Y = 0.0
      - ground_shift_m: vertical offset applied in meters
    """
    verts = assets.base_verts.copy()
    body = spec.body
    face = spec.face
    struct = spec.structure

    # 1. Gender weights (0 = feminine, 1 = masculine)
    w_male = float(np.clip(body.gender, 0.0, 1.0))
    w_female = 1.0 - w_male

    # 2. Age weights: 0.0 = youth, 0.45 = adult, 1.0 = elder
    age = float(np.clip(body.age, 0.0, 1.0))
    if age <= 0.45:
        t = age / 0.45
        w_child = (1.0 - t) * 0.55
        w_young = 1.0 - w_child
        w_old = 0.0
    else:
        t = (age - 0.45) / 0.55
        w_child = 0.0
        w_young = 1.0 - t
        w_old = t

    # 3. Neutral cranial basis normalization
    s_sum = struct.basis_a + struct.basis_b + struct.basis_c
    if s_sum <= 1e-5:
        ba, bb, bc = (0.46, 0.36, 0.18)
    else:
        ba, bb, bc = struct.basis_a / s_sum, struct.basis_b / s_sum, struct.basis_c / s_sum

    for g_name, g_w in (("male", w_male), ("female", w_female)):
        if g_w < 1e-4:
            continue
        for a_name, a_w in (("child", w_child), ("young", w_young), ("old", w_old)):
            if a_w < 1e-4:
                continue
            ga = g_w * a_w
            for e_name, e_w in (("caucasian", ba), ("asian", bb), ("african", bc)):
                _apply_target(verts, assets, f"macrodetails__{e_name}-{g_name}-{a_name}", ga * e_w)

    # 4. Muscle & Weight 3x3 bilinear grid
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
        if w_young > 1e-4:
            for m_lbl, m_w in m_weights:
                if m_w < 1e-4:
                    continue
                for wt_lbl, wt_w in wt_weights:
                    if wt_w < 1e-4:
                        continue
                    key = f"macrodetails__universal-{g_name}-young-{m_lbl}muscle-{wt_lbl}weight"
                    _apply_target(verts, assets, key, g_w * w_young * m_w * wt_w)
        if w_old > 1e-4:
            for wt_lbl, wt_w in wt_weights:
                if wt_w < 1e-4:
                    continue
                key = f"macrodetails__universal-{g_name}-old-averagemuscle-{wt_lbl}weight"
                _apply_target(verts, assets, key, g_w * w_old * wt_w)
        if w_child > 1e-4:
            key = f"macrodetails__universal-{g_name}-child-averagemuscle-averageweight"
            _apply_target(verts, assets, key, g_w * w_child)

    # 5. Height morph (calibrated to realistic range ~1.50m - 1.90m)
    h_val = (float(np.clip(body.height, 0.0, 1.0)) - 0.5) * 1.05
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

    # 6. Body proportions
    _apply_pair(verts, assets, "torso__measure-shoulder-dist-incr", "torso__measure-shoulder-dist-decr", body.shoulders, 0.95)
    _apply_pair(verts, assets, "torso__measure-waist-circ-incr", "torso__measure-waist-circ-decr", body.waist, 0.95)
    _apply_pair(verts, assets, "torso__measure-hips-circ-incr", "torso__measure-hips-circ-decr", body.hips, 0.95)
    _apply_pair(verts, assets, "hip__hip-scale-horiz-incr", "hip__hip-scale-horiz-decr", body.hips, 0.55)

    if body.belly > 1e-4:
        _apply_target(verts, assets, "stomach__stomach-pregnant-incr", body.belly * 0.8)
        _apply_target(verts, assets, "stomach__stomach-tone-decr", body.belly * 0.7)
        _apply_target(verts, assets, "torso__measure-waist-circ-incr", body.belly * 0.45)

    if body.chest_bust > 1e-4:
        _apply_target(verts, assets, "torso__measure-bust-circ-incr", body.chest_bust * (0.4 + 0.6 * w_female))
        _apply_target(verts, assets, "torso__torso-muscle-pectoral-incr", body.chest_bust * w_male * 0.8)
    elif body.chest_bust < -1e-4:
        _apply_target(verts, assets, "torso__measure-bust-circ-decr", -body.chest_bust * 0.8)

    if body.arm_thickness > 1e-4:
        _apply_bilateral(verts, assets, "arms__l-upperarm-muscle-incr", "arms__r-upperarm-muscle-incr", body.arm_thickness * 0.7)
        _apply_bilateral(verts, assets, "arms__l-upperarm-fat-incr", "arms__r-upperarm-fat-incr", body.arm_thickness * 0.5)
    if body.leg_thickness > 1e-4:
        _apply_bilateral(verts, assets, "legs__l-upperleg-muscle-incr", "legs__r-upperleg-muscle-incr", body.leg_thickness * 0.7)
        _apply_bilateral(verts, assets, "legs__l-upperleg-fat-incr", "legs__r-upperleg-fat-incr", body.leg_thickness * 0.5)

    # 7. Amplified, visibly distinct facial anatomy morphs!
    _apply_pair(verts, assets, "head__head-scale-horiz-incr", "head__head-scale-horiz-decr", face.face_width, 1.35)
    _apply_pair(verts, assets, "head__head-scale-vert-incr", "head__head-scale-vert-decr", face.face_height, 1.25)
    _apply_pair(verts, assets, "head__head-round", "head__head-square", face.face_roundness, 1.25)
    if face.face_diamond > 1e-4:
        _apply_target(verts, assets, "head__head-diamond", face.face_diamond * 1.15)
    _apply_pair(verts, assets, "head__head-fat-incr", "head__head-fat-decr", face.face_fat, 1.25)

    if face.cheekbones > 1e-4:
        _apply_bilateral(verts, assets, "cheek__l-cheek-bones-incr", "cheek__r-cheek-bones-incr", face.cheekbones * 1.4)
    elif face.cheekbones < -1e-4:
        _apply_bilateral(verts, assets, "cheek__l-cheek-bones-decr", "cheek__r-cheek-bones-decr", -face.cheekbones * 1.3)

    if face.cheek_fullness > 1e-4:
        _apply_bilateral(verts, assets, "cheek__l-cheek-volume-incr", "cheek__r-cheek-volume-incr", face.cheek_fullness * 1.3)

    _apply_pair(verts, assets, "chin__chin-width-incr", "chin__chin-width-decr", face.chin_width, 1.35)
    _apply_pair(verts, assets, "chin__chin-height-incr", "chin__chin-height-decr", face.chin_height, 1.25)
    _apply_pair(verts, assets, "chin__chin-prominent-incr", "chin__chin-prominent-decr", face.chin_prominence, 1.35)
    _apply_pair(verts, assets, "forehead__forehead-scale-vert-incr", "forehead__forehead-scale-vert-decr", face.forehead_height, 1.2)

    # Nose (distinct silhouettes!)
    _apply_pair(verts, assets, "nose__nose-width1-incr", "nose__nose-width1-decr", face.nose_width, 1.1)
    _apply_pair(verts, assets, "nose__nose-width2-incr", "nose__nose-width2-decr", face.nose_width, 1.35)
    _apply_pair(verts, assets, "nose__nose-nostrils-width-incr", "nose__nose-nostrils-width-decr", face.nose_width, 1.2)
    _apply_pair(verts, assets, "nose__nose-scale-vert-incr", "nose__nose-scale-vert-decr", face.nose_length, 1.3)
    _apply_pair(verts, assets, "nose__nose-scale-depth-incr", "nose__nose-scale-depth-decr", face.nose_depth, 1.35)
    _apply_pair(verts, assets, "nose__nose-curve-convex", "nose__nose-curve-concave", face.nose_bridge_curve, 1.3)
    if face.nose_hump > 1e-4:
        _apply_target(verts, assets, "nose__nose-hump-incr", face.nose_hump * 1.25)
    _apply_pair(verts, assets, "nose__nose-point-up", "nose__nose-point-down", face.nose_tip_angle, 1.25)

    # Eyes
    if face.eye_size > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-scale-incr", "eyes__r-eye-scale-incr", face.eye_size * 1.35)
    elif face.eye_size < -1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-scale-decr", "eyes__r-eye-scale-decr", -face.eye_size * 1.25)

    if face.eye_epicanthus > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-epicanthus-in", "eyes__r-eye-epicanthus-in", face.eye_epicanthus * 1.25)

    if face.eye_tilt > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-corner2-up", "eyes__r-eye-corner2-up", face.eye_tilt * 1.3)
    elif face.eye_tilt < -1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-corner2-down", "eyes__r-eye-corner2-down", -face.eye_tilt * 1.3)

    if face.eye_bags > 1e-4:
        _apply_bilateral(verts, assets, "eyes__l-eye-bag-incr", "eyes__r-eye-bag-incr", face.eye_bags * 1.2)

    # Mouth & Lips
    _apply_pair(verts, assets, "mouth__mouth-scale-horiz-incr", "mouth__mouth-scale-horiz-decr", face.mouth_width, 1.3)
    _apply_pair(verts, assets, "mouth__mouth-upperlip-volume-incr", "mouth__mouth-upperlip-volume-decr", face.lip_fullness, 1.35)
    _apply_pair(verts, assets, "mouth__mouth-lowerlip-volume-incr", "mouth__mouth-lowerlip-volume-decr", face.lip_fullness, 1.35)
    _apply_pair(verts, assets, "mouth__mouth-angles-up", "mouth__mouth-angles-down", face.smile, 1.0)

    if spec.skin.face_aging > 0.15:
        _apply_target(verts, assets, "head__head-age-incr", spec.skin.face_aging * 0.9)
    if age > 0.55 and (body.weight > 0.6 or body.belly > 0.4):
        _apply_target(verts, assets, "neck__neck-double-incr", min(1.0, (age - 0.5) * 1.2))

    # 8. Decimeters -> meters
    verts_m = verts * 0.1

    # 9. Stylized head scale boost
    head_boost = float(body.stylized_head_scale)
    if spec.style_mode == "stylized_lowpoly" and abs(head_boost) < 1e-4:
        head_boost = 0.06

    if abs(head_boost) > 1e-4:
        neck_bone = assets.rig_bones[assets.bone_name_to_idx["neck_01"]]
        neck_pos = verts_m[neck_bone["head_verts"]].mean(axis=0)
        head_mask = verts_m[:, 1] > neck_pos[1]
        dy = np.clip((verts_m[:, 1] - neck_pos[1]) / 0.12, 0.0, 1.0)
        scale_v = 1.0 + head_boost * dy
        delta = verts_m - neck_pos
        verts_m[head_mask] = neck_pos + delta[head_mask] * scale_v[head_mask, None]

    # 10. Ground precisely so lowest body foot sits at Y = 0.0
    body_verts_idx = assets.groups["body"]["verts"]
    min_y = float(verts_m[body_verts_idx, 1].min())
    verts_m[:, 1] -= min_y

    return verts_m.astype(np.float32), -min_y


def compute_runtime_morph_deltas(
    assets: ManasAssets,
    spec: CharacterSpec,
    base_verts_m: np.ndarray,
    face_only: bool = False,
) -> Dict[str, np.ndarray]:
    """Generate expressive facial & body runtime BlendShapes for Godot 4 (talking, yelling, blink, smile, body)."""
    deltas_out: Dict[str, np.ndarray] = {}

    def make_delta(targets_weights: list[tuple[str, float]]) -> np.ndarray:
        d = np.zeros_like(base_verts_m, dtype=np.float32)
        for key, w in targets_weights:
            t = assets.targets.get(key)
            if t is not None:
                idxs, td = t
                if len(idxs) > 0:
                    d[idxs] += td * float(w) * 0.1
        return d

    # Compute exact morphed facial landmarks for clean anatomical Mouth_Open, Mouth_Oh, Angry_Brows, Blink
    eye_l = base_verts_m[assets.groups["helper_l_eye"]["verts"]].mean(axis=0)
    eye_r = base_verts_m[assets.groups["helper_r_eye"]["verts"]].mean(axis=0)
    eye_mid = 0.5 * (eye_l + eye_r)
    head_v = base_verts_m[assets.rig_bones[assets.bone_name_to_idx["head"]]["head_verts"]].mean(axis=0)
    body_idx = assets.groups["body"]["verts"]
    bv = base_verts_m[body_idx]

    # Mouth center sits ~0.062m below eye midpoint, front of face (+Z > eye_mid.z - 0.015)
    mouth_y = float(eye_mid[1]) - 0.063
    mouth_z = float(eye_mid[2]) + 0.018
    front_face = bv[:, 2] > float(eye_mid[2]) - 0.025

    # 1. Smile & Frown (MakeHuman morph targets)
    deltas_out["Smile"] = make_delta([("mouth__mouth-angles-up", 1.0)])
    deltas_out["Frown"] = make_delta([("mouth__mouth-angles-down", 0.95)])

    # 2. Mouth_Open (Talking / Yelling jaw + lower lip hinge drop)
    d_open = np.zeros_like(base_verts_m, dtype=np.float32)
    dx_m = np.abs(bv[:, 0] - float(eye_mid[0]))
    dy_lower = bv[:, 1] - mouth_y
    lower_lip_w = np.exp(-((dx_m / 0.042) ** 2)) * np.exp(-(((dy_lower + 0.014) / 0.024) ** 2)) * front_face
    lower_lip_w *= np.clip((mouth_y + 0.002 - bv[:, 1]) / 0.008, 0.0, 1.0)
    upper_lip_w = np.exp(-((dx_m / 0.032) ** 2)) * np.exp(-(((dy_lower - 0.007) / 0.009) ** 2)) * front_face
    upper_lip_w *= np.clip((bv[:, 1] - mouth_y) / 0.006, 0.0, 1.0)
    d_open[body_idx, 1] += (-0.024 * lower_lip_w + 0.0045 * upper_lip_w).astype(np.float32)
    d_open[body_idx, 2] += (-0.005 * lower_lip_w + 0.002 * upper_lip_w).astype(np.float32)
    deltas_out["Mouth_Open"] = d_open

    # 3. Mouth_Oh (Rounded talking vowel viseme)
    d_oh = make_delta([("mouth__mouth-scale-horiz-decr", 0.9)])
    d_oh[body_idx, 1] += (-0.014 * lower_lip_w + 0.003 * upper_lip_w).astype(np.float32)
    d_oh[body_idx, 2] += (0.006 * (lower_lip_w + upper_lip_w)).astype(np.float32)
    deltas_out["Mouth_Oh"] = d_oh

    # 4. Angry_Brows (Impatient / Yelling furrowed inner eyebrows + slight frown)
    d_angry = make_delta([("mouth__mouth-angles-down", 0.55)])
    brow_y = float(eye_mid[1]) + 0.020
    brow_w = (
        np.exp(-((dx_m / 0.028) ** 2))
        * np.exp(-(((bv[:, 1] - brow_y) / 0.014) ** 2))
        * (bv[:, 2] > float(eye_mid[2]) - 0.005)
    )
    sign_x = np.sign(bv[:, 0] - float(eye_mid[0]))
    d_angry[body_idx, 1] += (-0.011 * brow_w).astype(np.float32)
    d_angry[body_idx, 0] += (-0.004 * sign_x * brow_w).astype(np.float32)
    d_angry[body_idx, 2] += (0.003 * brow_w).astype(np.float32)
    deltas_out["Angry_Brows"] = d_angry

    # 5. Blink (Smooth upper eyelid closure over both eyeballs)
    d_blink = np.zeros_like(base_verts_m, dtype=np.float32)
    for ec in (eye_l, eye_r):
        ex = bv[:, 0] - float(ec[0])
        ey = bv[:, 1] - (float(ec[1]) + 0.005)
        ez = bv[:, 2] - float(ec[2])
        lid_w = (
            np.exp(-((ex / 0.015) ** 2))
            * np.exp(-((ey / 0.0065) ** 2))
            * (ez > -0.002)
            * np.clip((bv[:, 1] - (float(ec[1]) - 0.001)) / 0.005, 0.0, 1.0)
        )
        d_blink[body_idx, 1] += (-0.011 * lid_w).astype(np.float32)
        d_blink[body_idx, 2] += (0.0025 * lid_w).astype(np.float32)
    deltas_out["Blink"] = d_blink

    if face_only:
        return deltas_out

    deltas_out["Heavier"] = make_delta(
        [
            ("torso__measure-waist-circ-incr", 0.85),
            ("stomach__stomach-pregnant-incr", 0.55),
            ("head__head-fat-incr", 0.55),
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
            ("head__head-age-incr", 0.85),
            ("eyes__l-eye-bag-incr", 0.75),
            ("eyes__r-eye-bag-incr", 0.75),
            ("neck__neck-double-incr", 0.5),
        ]
    )
    return deltas_out
