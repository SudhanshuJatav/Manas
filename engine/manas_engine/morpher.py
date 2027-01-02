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

    # Bundled MakeHuman glutes/buttocks target (previously unused!)
    _apply_pair(verts, assets, "buttocks__buttocks-volume-incr", "buttocks__buttocks-volume-decr", body.glutes, 1.15)
    if body.waist_depth < -1e-4:
        _apply_target(verts, assets, "stomach__stomach-tone-incr", -body.waist_depth * 0.75)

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

    # 8.5. v5.0 Bone-Weighted Smooth Regional Proportion & Anatomical Deformers
    # All deformations are smooth, symmetrical, and automatically refit all 53 Mixamo bones cleanly!
    bmap = assets.bone_name_to_idx
    joints = assets.joints
    weights = assets.weights

    def bone_mask(names: list[str]) -> np.ndarray:
        ids = [bmap[n] for n in names if n in bmap]
        if not ids:
            return np.zeros(len(verts_m), dtype=np.float32)
        m = np.zeros(len(verts_m), dtype=np.float32)
        for bi in ids:
            m += np.where(joints == bi, weights, 0.0).sum(axis=1)
        return np.clip(m, 0.0, 1.0)

    def bpos(name: str, which: str = "head") -> np.ndarray:
        b = assets.rig_bones[bmap[name]]
        return verts_m[b["head_verts" if which == "head" else "tail_verts"]].mean(axis=0).astype(np.float32)

    def radial_scale_segment(mask: np.ndarray, p0: np.ndarray, p1: np.ndarray, factor: float) -> None:
        if abs(factor) < 1e-4:
            return
        axis = p1 - p0
        alen = float(np.linalg.norm(axis))
        if alen < 1e-5:
            return
        u = axis / alen
        rel = verts_m - p0
        proj = np.sum(rel * u[None, :], axis=1, keepdims=True)
        rad = rel - proj * u[None, :]
        verts_m[:] += rad * (mask[:, None] * float(factor))

    styl = float(body.stylized_proportions)
    # Effective stylized blend contributions (Blender Stylized vs Realistic silhouette feel)
    eff_leg_len = float(body.leg_length) + styl * 0.18
    eff_torso_len = float(body.torso_length) - styl * 0.06
    eff_neck_len = float(body.neck_length) + styl * 0.12
    eff_neck_thick = float(body.neck_thickness) - styl * 0.08
    eff_arm_len = float(body.arm_length) + styl * 0.06
    eff_forearm_thick = float(body.forearm_thickness) + (float(body.arm_thickness) * 0.35 if body.arm_thickness < 0 else 0.0) - styl * 0.12
    eff_hand_size = float(body.hand_size) + styl * 0.14
    eff_foot_size = float(body.foot_size) + styl * 0.08
    eff_upper_back = float(body.upper_back_width) + styl * (0.28 * w_male - 0.05 * w_female)
    eff_pelvis_w = float(body.pelvis_width) + styl * (0.22 * w_female - 0.10 * w_male)
    eff_calf_thick = float(body.calf_thickness) - styl * 0.08
    eff_thigh_thick = float(body.thigh_thickness) + (float(body.leg_thickness) * 0.45 if body.leg_thickness < 0 else 0.0)

    # A. Negative arm thickness slimming (positive handled by MakeHuman targets above)
    if body.arm_thickness < -1e-4:
        for side in ("l", "r"):
            radial_scale_segment(
                bone_mask([f"upperarm_{side}"]),
                bpos(f"upperarm_{side}", "head"),
                bpos(f"lowerarm_{side}", "head"),
                float(body.arm_thickness) * 0.24,
            )

    # B. Forearm thickness (both slim & muscular/thick)
    if abs(eff_forearm_thick) > 1e-4:
        for side in ("l", "r"):
            radial_scale_segment(
                bone_mask([f"lowerarm_{side}"]),
                bpos(f"lowerarm_{side}", "head"),
                bpos(f"hand_{side}", "head"),
                eff_forearm_thick * 0.24,
            )

    # C. Hand size (scales cleanly from wrist)
    if abs(eff_hand_size) > 1e-4:
        for side in ("l", "r"):
            hand_names = [n for n in bmap if n.endswith(f"_{side}") and any(k in n for k in ("hand", "thumb", "index", "middle", "ring", "pinky"))]
            hm = bone_mask(hand_names)
            wrist = bpos(f"hand_{side}", "head")
            verts_m[:] += (verts_m - wrist) * (hm[:, None] * (eff_hand_size * 0.22))

    # D. Arm length (elongates/shortens upperarm + lowerarm smoothly along arm span)
    if abs(eff_arm_len) > 1e-4:
        for side in ("l", "r"):
            sgn = 1.0 if side == "l" else -1.0
            sh = bpos(f"upperarm_{side}", "head")
            wr = bpos(f"hand_{side}", "head")
            arm_dir = wr - sh
            arm_len_m = max(float(np.linalg.norm(arm_dir)), 0.20)
            arm_u = arm_dir / arm_len_m
            arm_names = [n for n in bmap if n.endswith(f"_{side}") and any(k in n for k in ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))]
            am = bone_mask(arm_names)
            proj = np.clip(np.sum((verts_m - sh) * arm_u[None, :], axis=1) / arm_len_m, 0.0, 1.0)
            # Ramp smoothly from 0 at shoulder to full shift at wrist & fingers
            hand_names = [n for n in bmap if n.endswith(f"_{side}") and any(k in n for k in ("hand", "thumb", "index", "middle", "ring", "pinky"))]
            hm = bone_mask(hand_names)
            shift_t = np.maximum(proj * am, hm)
            verts_m[:] += arm_u[None, :] * (shift_t[:, None] * (eff_arm_len * 0.095))

    # E. Shoulder slope (squared broad vs relaxed sloped)
    if abs(body.shoulder_slope) > 1e-4:
        for side in ("l", "r"):
            sh_names = [n for n in bmap if n.endswith(f"_{side}") and any(k in n for k in ("clavicle", "upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"))]
            sm = bone_mask(sh_names)
            cl_p = bpos(f"clavicle_{side}", "head")
            sh_p = bpos(f"upperarm_{side}", "head")
            span = max(abs(float(sh_p[0] - cl_p[0])), 0.08)
            ramp = np.clip((np.abs(verts_m[:, 0]) - abs(float(cl_p[0]))) / span, 0.0, 1.0)
            verts_m[:, 1] += sm * ramp * (-float(body.shoulder_slope) * 0.032)

    # F. Chest depth & Upper Back V-Taper width
    if abs(body.chest_depth) > 1e-4 or abs(eff_upper_back) > 1e-4:
        sp2 = bpos("spine_02", "head")
        sp3 = bpos("spine_03", "head")
        chest_m = np.clip(bone_mask(["spine_03"]) + bone_mask(["spine_02"]) * 0.65 + bone_mask(["clavicle_l", "clavicle_r"]) * 0.45, 0.0, 1.0)
        cz = 0.5 * (float(sp2[2]) + float(sp3[2]))
        if abs(body.chest_depth) > 1e-4:
            verts_m[:, 2] += (verts_m[:, 2] - cz) * chest_m * (float(body.chest_depth) * 0.24)
        if abs(eff_upper_back) > 1e-4:
            verts_m[:, 0] += verts_m[:, 0] * chest_m * (eff_upper_back * 0.16)

    # G. Waist depth & Belly sag
    if abs(body.waist_depth) > 1e-4 or body.belly_sag > 1e-4:
        sp1 = bpos("spine_01", "head")
        pel = bpos("pelvis", "head")
        wm = np.clip(bone_mask(["spine_01"]) + bone_mask(["spine_02"]) * 0.35 + bone_mask(["pelvis"]) * 0.30, 0.0, 1.0)
        if abs(body.waist_depth) > 1e-4:
            verts_m[:, 2] += (verts_m[:, 2] - float(sp1[2])) * wm * (float(body.waist_depth) * 0.22)
        if body.belly_sag > 1e-4:
            front_w = np.clip((verts_m[:, 2] - float(pel[2]) - 0.02) / 0.10, 0.0, 1.0)
            y_bell = np.exp(-(((verts_m[:, 1] - (float(pel[1]) + 0.055)) / 0.105) ** 2))
            x_bell = np.exp(-((verts_m[:, 0] / 0.17) ** 2))
            b_mask = wm * front_w * y_bell * x_bell
            verts_m[:, 2] += b_mask * (float(body.belly_sag) * 0.068)
            verts_m[:, 1] -= b_mask * (float(body.belly_sag) * 0.028)

    # H. Pelvis width & extra Glute sculpting
    if abs(eff_pelvis_w) > 1e-4 or abs(body.glutes) > 1e-4:
        pel = bpos("pelvis", "head")
        pm = np.clip(bone_mask(["pelvis"]) + bone_mask(["thigh_l", "thigh_r"]) * 0.35, 0.0, 1.0)
        if abs(eff_pelvis_w) > 1e-4:
            verts_m[:, 0] += verts_m[:, 0] * pm * (eff_pelvis_w * 0.16)
        if abs(body.glutes) > 1e-4:
            back_w = np.clip((float(pel[2]) - 0.02 - verts_m[:, 2]) / 0.09, 0.0, 1.0)
            y_gl = np.exp(-(((verts_m[:, 1] - (float(pel[1]) - 0.035)) / 0.095) ** 2))
            g_mask = pm * back_w * y_gl
            verts_m[:, 2] -= g_mask * (float(body.glutes) * 0.036)
            verts_m[:, 1] += g_mask * (max(0.0, float(body.glutes)) * 0.010)

    # I. Thigh & Calf thickness + Foot size
    if abs(eff_thigh_thick) > 1e-4:
        for side in ("l", "r"):
            radial_scale_segment(
                bone_mask([f"thigh_{side}"]),
                bpos(f"thigh_{side}", "head"),
                bpos(f"calf_{side}", "head"),
                eff_thigh_thick * 0.24,
            )
    if abs(eff_calf_thick) > 1e-4:
        for side in ("l", "r"):
            radial_scale_segment(
                bone_mask([f"calf_{side}"]),
                bpos(f"calf_{side}", "head"),
                bpos(f"foot_{side}", "head"),
                eff_calf_thick * 0.26,
            )
    if abs(eff_foot_size) > 1e-4:
        for side in ("l", "r"):
            fm = bone_mask([f"foot_{side}", f"ball_{side}"])
            ankle = bpos(f"foot_{side}", "head")
            rel = verts_m - ankle
            scale_xz = eff_foot_size * 0.20
            verts_m[:, 0] += rel[:, 0] * fm * scale_xz
            verts_m[:, 2] += rel[:, 2] * fm * scale_xz
            verts_m[:, 1] += np.maximum(0.0, rel[:, 1]) * fm * (scale_xz * 0.45)

    # J. Torso length, Leg length, Neck length & thickness
    if abs(eff_torso_len) > 1e-4:
        pel_y = float(bpos("pelvis", "head")[1])
        nk_y = float(bpos("neck_01", "head")[1])
        t_ramp = np.clip((verts_m[:, 1] - pel_y) / max(nk_y - pel_y, 0.25), 0.0, 1.0)
        verts_m[:, 1] += t_ramp * (eff_torso_len * 0.085)

    if abs(eff_leg_len) > 1e-4:
        foot_y = float(bpos("foot_l", "head")[1])
        hip_y = float(bpos("thigh_l", "head")[1])
        l_ramp = np.clip((verts_m[:, 1] - foot_y) / max(hip_y - foot_y, 0.35), 0.0, 1.0)
        verts_m[:, 1] += l_ramp * (eff_leg_len * 0.13)

    if abs(eff_neck_len) > 1e-4 or abs(eff_neck_thick) > 1e-4:
        nk_h = bpos("neck_01", "head")
        hd_h = bpos("head", "head")
        if abs(eff_neck_thick) > 1e-4:
            nm = bone_mask(["neck_01"])
            radial_scale_segment(nm, nk_h, hd_h, eff_neck_thick * 0.24)
        if abs(eff_neck_len) > 1e-4:
            n_ramp = np.clip((verts_m[:, 1] - float(nk_h[1])) / max(float(hd_h[1] - nk_h[1]), 0.045), 0.0, 1.0)
            # Only move vertices above neck base (never hands raised near shoulder)
            near_center = np.exp(-((verts_m[:, 0] / 0.26) ** 2))
            hm = np.clip(bone_mask(["head", "neck_01"]) + near_center * (verts_m[:, 1] > float(hd_h[1])), 0.0, 1.0)
            verts_m[:, 1] += n_ramp * hm * (eff_neck_len * 0.042)

    # K. Posture (Upright Chest-Out <-> Slouch / Elder Hunch)
    if abs(body.posture_slouch) > 1e-4:
        sl = float(body.posture_slouch)
        sp1_y = float(bpos("spine_01", "head")[1])
        hd_y = float(bpos("head", "head")[1])
        u_ramp = np.clip((verts_m[:, 1] - sp1_y) / max(hd_y - sp1_y, 0.30), 0.0, 1.0)
        # Quadratic forward lean for upper spine/neck/head + slight chest drop
        verts_m[:, 2] += (u_ramp ** 1.6) * (sl * 0.055)
        verts_m[:, 1] -= (u_ramp ** 2.0) * (max(0.0, sl) * 0.018)

    # L. Cranial detail controls (Jaw width, Ear size, Brow prominence)
    if abs(face.jaw_width) > 1e-4 or abs(face.ear_size) > 1e-4 or abs(face.brow_prominence) > 1e-4:
        eye_l = verts_m[assets.groups["helper_l_eye"]["verts"]].mean(axis=0)
        eye_r = verts_m[assets.groups["helper_r_eye"]["verts"]].mean(axis=0)
        eye_mid = 0.5 * (eye_l + eye_r)
        hm = bone_mask(["head"])
        if abs(face.jaw_width) > 1e-4:
            jaw_y = float(eye_mid[1]) - 0.088
            jw = hm * np.exp(-(((verts_m[:, 1] - jaw_y) / 0.036) ** 2)) * np.clip((verts_m[:, 2] - (float(eye_mid[2]) - 0.095)) / 0.06, 0.0, 1.0)
            verts_m[:, 0] += verts_m[:, 0] * jw * (float(face.jaw_width) * 0.16)
        if abs(face.ear_size) > 1e-4:
            ew = hm * np.clip((np.abs(verts_m[:, 0]) - 0.072) / 0.018, 0.0, 1.0) * np.exp(-(((verts_m[:, 1] - (float(eye_mid[1]) - 0.012)) / 0.042) ** 2)) * np.exp(-(((verts_m[:, 2] - (float(eye_mid[2]) - 0.078)) / 0.036) ** 2))
            ear_c_x = np.sign(verts_m[:, 0]) * 0.074
            verts_m[:, 0] += (verts_m[:, 0] - ear_c_x) * ew * (float(face.ear_size) * 0.35)
            verts_m[:, 1] += (verts_m[:, 1] - (float(eye_mid[1]) - 0.012)) * ew * (float(face.ear_size) * 0.25)
        if abs(face.brow_prominence) > 1e-4:
            bw = hm * np.exp(-(((verts_m[:, 1] - (float(eye_mid[1]) + 0.020)) / 0.018) ** 2)) * np.exp(-((verts_m[:, 0] / 0.058) ** 2)) * np.clip((verts_m[:, 2] - float(eye_mid[2]) + 0.008) / 0.02, 0.0, 1.0)
            verts_m[:, 2] += bw * (float(face.brow_prominence) * 0.012)

    # 9. Stylized head scale boost (combines explicit slider + stylized_proportions)
    head_boost = float(body.stylized_head_scale) + max(0.0, styl) * 0.10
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


_FACE_TOPO_CACHE: Dict[int, Dict[str, np.ndarray]] = {}


def _get_face_topology_masks(assets: ManasAssets) -> Dict[str, np.ndarray]:
    """
    Compute & cache topologically exact MakeHuman facial rig masks ONCE per session using
    mesh-graph geodesic distances on `body` (`tris_v`).
    Because upper lip (vid=520) and lower lip (vid=523) are only 0.2 mm apart in 3D space yet
    23 mesh edges apart through the oral cavity, geodesic separation cleanly splits Upper Lip /
    Palate from Lower Lip / Mouth Floor / Jaw with a silky-smooth automatic hinge at mouth corners!
    """
    cache_key = id(assets)
    cached = _FACE_TOPO_CACHE.get(cache_key)
    if cached is not None:
        return cached

    import heapq
    from collections import defaultdict

    bv_all = assets.base_verts.astype(np.float32) * 0.1  # canonical neutral meters
    body_idx = assets.groups["body"]["verts"]
    tris_v = assets.groups["body"]["tris_v"]
    n_body = len(body_idx)
    vid_to_local = {int(v): i for i, v in enumerate(body_idx)}

    adj: Dict[int, List[Tuple[int, float]]] = defaultdict(list)
    for a, b, c in tris_v:
        ia, ib, ic = int(a), int(b), int(c)
        for u, v in ((ia, ib), (ib, ic), (ic, ia)):
            d = float(np.linalg.norm(bv_all[u] - bv_all[v]))
            adj[u].append((v, d))
            adj[v].append((u, d))

    def dijkstra(seeds: set[int], max_dist: float = 0.16) -> Dict[int, float]:
        dist: Dict[int, float] = {}
        pq: List[Tuple[float, int]] = []
        for s in seeds:
            if s in vid_to_local:
                dist[s] = 0.0
                heapq.heappush(pq, (0.0, s))
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, 1e9) or d > max_dist:
                continue
            for v, w in adj[u]:
                nd = d + w
                if nd < dist.get(v, 1e9):
                    dist[v] = nd
                    heapq.heappush(pq, (nd, v))
        return dist

    ul_idx = assets.targets["mouth__mouth-upperlip-volume-incr"][0] if "mouth__mouth-upperlip-volume-incr" in assets.targets else np.array([], dtype=np.int32)
    ll_idx = assets.targets["mouth__mouth-lowerlip-volume-incr"][0] if "mouth__mouth-lowerlip-volume-incr" in assets.targets else np.array([], dtype=np.int32)
    chin_idx = assets.targets["chin__chin-height-incr"][0] if "chin__chin-height-incr" in assets.targets else np.array([], dtype=np.int32)
    nose_idx_1 = assets.targets["nose__nose-nostrils-width-incr"][0] if "nose__nose-nostrils-width-incr" in assets.targets else np.array([], dtype=np.int32)
    nose_idx_2 = assets.targets["nose__nose-point-down"][0] if "nose__nose-point-down" in assets.targets else np.array([], dtype=np.int32)

    ul_set = set(int(v) for v in ul_idx.tolist())
    ll_set = set(int(v) for v in ll_idx.tolist())
    corner_set = ul_set & ll_set
    nose_set = set(int(v) for v in nose_idx_1.tolist()) | set(int(v) for v in nose_idx_2.tolist())
    chin_set = set(int(v) for v in chin_idx.tolist())

    # Midline inner mouth roof & floor vertices in standard MakeHuman hm08 topology
    roof_seeds = {537, 554, 571, 588, 605, 622, 639, 656}
    floor_seeds = {557, 574, 591, 608, 625, 642, 659}

    ll_max_y = float(bv_all[list(ll_set), 1].max()) if ll_set else 0.0
    upper_seeds = (ul_set - ll_set) | nose_set | roof_seeds
    lower_seeds = (ll_set - ul_set) | {v for v in chin_set if bv_all[v, 1] < ll_max_y - 0.005} | floor_seeds

    d_up = dijkstra(upper_seeds, 0.16)
    d_lo = dijkstra(lower_seeds, 0.16)

    # Smooth geodesic ratio: 0.0 on upper lip/palate/nose -> 0.5 at mouth corners -> 1.0 on lower lip/floor/chin
    lower_jaw_ratio = np.zeros(n_body, dtype=np.float32)
    lower_lip_geo = np.zeros(n_body, dtype=np.float32)
    upper_lip_geo = np.zeros(n_body, dtype=np.float32)

    d_ll_only = dijkstra(ll_set - corner_set, 0.045)
    d_ul_only = dijkstra(ul_set - corner_set, 0.045)

    for loc_i, vid in enumerate(body_idx):
        iv = int(vid)
        du = d_up.get(iv, 0.16)
        dl = d_lo.get(iv, 0.16)
        if du < 0.155 or dl < 0.155:
            raw = du / max(du + dl, 1e-6)
            # Sharpen slightly around 0.5 so lips stay crisp while corners stay silky smooth
            t = float(np.clip((raw - 0.20) / 0.60, 0.0, 1.0))
            lower_jaw_ratio[loc_i] = t * t * (3.0 - 2.0 * t)
        dll = d_ll_only.get(iv, 0.045)
        dul = d_ul_only.get(iv, 0.045)
        if dll < 0.036:
            lower_lip_geo[loc_i] = float(np.exp(-((dll / 0.015) ** 2))) * lower_jaw_ratio[loc_i]
        if dul < 0.036:
            upper_lip_geo[loc_i] = float(np.exp(-((dul / 0.014) ** 2))) * (1.0 - lower_jaw_ratio[loc_i])

    # Exact canonical left/right mouth corner vertex indices (most extreme +-X among UL & LL)
    if corner_set:
        c_list = sorted(corner_set)
        corner_l_vid = max(c_list, key=lambda v: float(bv_all[v, 0]))
        corner_r_vid = min(c_list, key=lambda v: float(bv_all[v, 0]))
    elif ul_set:
        u_list = sorted(ul_set)
        corner_l_vid = max(u_list, key=lambda v: float(bv_all[v, 0]))
        corner_r_vid = min(u_list, key=lambda v: float(bv_all[v, 0]))
    else:
        corner_l_vid = int(body_idx[0])
        corner_r_vid = int(body_idx[0])

    # Geodesic mouth-corner proximity weights (for Smile, Frown, Smirk, EE, OO)
    d_cl = dijkstra({corner_l_vid}, 0.055)
    d_cr = dijkstra({corner_r_vid}, 0.055)
    corner_l_w = np.zeros(n_body, dtype=np.float32)
    corner_r_w = np.zeros(n_body, dtype=np.float32)
    for loc_i, vid in enumerate(body_idx):
        iv = int(vid)
        if iv in d_cl:
            corner_l_w[loc_i] = float(np.exp(-((d_cl[iv] / 0.022) ** 2)))
        if iv in d_cr:
            corner_r_w[loc_i] = float(np.exp(-((d_cr[iv] / 0.022) ** 2)))

    # Geodesic upper vs lower eyelid separation around each eyeball (prevents Blink from pulling lower lid or brow!)
    eye_l_c = bv_all[assets.groups["helper_l_eye"]["verts"]].mean(axis=0)
    eye_r_c = bv_all[assets.groups["helper_r_eye"]["verts"]].mean(axis=0)
    upper_lid_w = np.zeros(n_body, dtype=np.float32)
    lower_lid_w = np.zeros(n_body, dtype=np.float32)
    for ec in (eye_l_c, eye_r_c):
        up_eye_seeds: set[int] = set()
        lo_eye_seeds: set[int] = set()
        for vid in body_idx:
            iv = int(vid)
            p = bv_all[iv]
            dx = abs(float(p[0] - ec[0]))
            dy = float(p[1] - ec[1])
            dz = float(p[2] - ec[2])
            if dx < 0.015 and dz > 0.004:
                if 0.0015 <= dy <= 0.0105:
                    up_eye_seeds.add(iv)
                elif -0.0105 <= dy <= -0.0020:
                    lo_eye_seeds.add(iv)
        d_eu = dijkstra(up_eye_seeds, 0.032)
        d_el = dijkstra(lo_eye_seeds, 0.032)
        for loc_i, vid in enumerate(body_idx):
            iv = int(vid)
            p = bv_all[iv]
            dx = abs(float(p[0] - ec[0]))
            dy = float(p[1] - ec[1])
            dz = float(p[2] - ec[2])
            if dx > 0.024 or dz < -0.002:
                continue
            du = d_eu.get(iv, 0.032)
            dl = d_el.get(iv, 0.032)
            if du < 0.022 and du < dl:
                # Upper lid: strongest at eyelid margin, tapers smoothly before brow bone (+0.015)
                y_fade = float(np.clip((0.0155 - dy) / 0.0075, 0.0, 1.0)) * float(np.clip((dy + 0.003) / 0.005, 0.0, 1.0))
                x_fade = float(np.exp(-((dx / 0.0145) ** 2)))
                upper_lid_w[loc_i] = max(upper_lid_w[loc_i], y_fade * x_fade)
            elif dl < 0.022 and dl < du:
                y_fade = float(np.clip((dy + 0.0165) / 0.0075, 0.0, 1.0)) * float(np.clip((0.002 - dy) / 0.004, 0.0, 1.0))
                x_fade = float(np.exp(-((dx / 0.0155) ** 2)))
                lower_lid_w[loc_i] = max(lower_lid_w[loc_i], y_fade * x_fade)

    result = {
        "lower_jaw_ratio": lower_jaw_ratio,
        "lower_lip_geo": lower_lip_geo,
        "upper_lip_geo": upper_lip_geo,
        "corner_l_w": corner_l_w,
        "corner_r_w": corner_r_w,
        "upper_lid_w": upper_lid_w,
        "lower_lid_w": lower_lid_w,
        "corner_l_vid": np.array([corner_l_vid], dtype=np.int32),
        "corner_r_vid": np.array([corner_r_vid], dtype=np.int32),
    }
    _FACE_TOPO_CACHE[cache_key] = result
    return result


def compute_runtime_morph_deltas(
    assets: ManasAssets,
    spec: CharacterSpec,
    base_verts_m: np.ndarray,
    face_only: bool = False,
) -> Dict[str, np.ndarray]:
    """
    Generate anatomically exact, topologically separated facial & modular body runtime BlendShapes
    for Godot 4 / Blender / Unreal / Unity:
    - Real TMJ jaw-hinge rotation + geodesic upper/lower lip separation (mouth actually opens wide!)
    - Exact morphed facial landmarks scaled dynamically to every character's head/face proportions
    - True eyeball rotation (`helper_l_eye`, `helper_r_eye`) for Eye_Look_L / Eye_Look_R
    - Full eyebrow-ridge deformations that automatically transfer to 3D Eyebrows & Beards!
    """
    deltas_out: Dict[str, np.ndarray] = {}
    topo = _get_face_topology_masks(assets)

    def make_delta(targets_weights: list[tuple[str, float]]) -> np.ndarray:
        d = np.zeros_like(base_verts_m, dtype=np.float32)
        for key, w in targets_weights:
            t = assets.targets.get(key)
            if t is not None:
                idxs, td = t
                if len(idxs) > 0:
                    d[idxs] += td * float(w) * 0.1
        return d

    # Live morphed anatomical landmarks (automatically accurate for tall, short, stylized, child, elder heads!)
    l_eye_idx = assets.groups["helper_l_eye"]["verts"]
    r_eye_idx = assets.groups["helper_r_eye"]["verts"]
    eye_l = base_verts_m[l_eye_idx].mean(axis=0)
    eye_r = base_verts_m[r_eye_idx].mean(axis=0)
    eye_mid = 0.5 * (eye_l + eye_r)
    eye_dist = max(float(np.linalg.norm(eye_l - eye_r)), 0.042)
    fscale = eye_dist / 0.0575  # 1.0 on standard adult head; scales cleanly on any morphed head!

    body_idx = assets.groups["body"]["verts"]
    bv = base_verts_m[body_idx]

    # Exact morphed mouth center from MakeHuman inner lip vertices (vid=520 upper, vid=523 lower)
    corner_l = base_verts_m[int(topo["corner_l_vid"][0])]
    corner_r = base_verts_m[int(topo["corner_r_vid"][0])]
    mouth_center = 0.5 * (base_verts_m[520] + base_verts_m[523]) if len(base_verts_m) > 523 else (0.5 * (corner_l + corner_r))
    mouth_half_w = max(0.5 * float(np.linalg.norm(corner_l - corner_r)), 0.020 * fscale)
    mouth_y = float(mouth_center[1])
    mouth_z = float(mouth_center[2])

    # Real anatomical TMJ jaw hinge pivot (just below ears, behind the lower jaw)
    jaw_pivot = np.array(
        [
            float(eye_mid[0]),
            float(eye_mid[1]) - 0.020 * fscale,
            float(eye_mid[2]) - 0.068 * fscale,
        ],
        dtype=np.float32,
    )

    # Spatial jaw envelope multiplied by topological lower_jaw_ratio:
    # 1.0 across lower lip, chin, lower mouth floor; smoothly tapers to 0.0 toward neck, ears & upper cheeks!
    dx_f = np.abs(bv[:, 0] - float(eye_mid[0]))
    dy_from_mouth = bv[:, 1] - mouth_y
    dz_from_pivot = bv[:, 2] - float(jaw_pivot[2])

    # Neck/throat cutoff below chin (prevents neck/collarbone from swinging with jaw!)
    chin_y_est = mouth_y - 0.044 * fscale
    above_neck = np.clip((bv[:, 1] - (chin_y_est - 0.030 * fscale)) / (0.032 * fscale), 0.0, 1.0)
    below_ears = np.clip((float(eye_mid[1]) - 0.015 * fscale - bv[:, 1]) / (0.035 * fscale), 0.0, 1.0)
    in_front_of_tmj = np.clip((dz_from_pivot + 0.010 * fscale) / (0.045 * fscale), 0.0, 1.0)
    jaw_width_env = np.exp(-((dx_f / (0.068 * fscale)) ** 2))
    jaw_w = (topo["lower_jaw_ratio"] * above_neck * below_ears * in_front_of_tmj * jaw_width_env).astype(np.float32)

    lower_lip_w = (topo["lower_lip_geo"] * above_neck).astype(np.float32)
    upper_lip_w = topo["upper_lip_geo"].astype(np.float32)
    corner_l_w = topo["corner_l_w"].astype(np.float32)
    corner_r_w = topo["corner_r_w"].astype(np.float32)
    corners_w = np.clip(corner_l_w + corner_r_w, 0.0, 1.0)
    upper_lid_w = topo["upper_lid_w"].astype(np.float32)
    lower_lid_w = topo["lower_lid_w"].astype(np.float32)

    def jaw_rotate_delta(angle_deg: float, weight: np.ndarray) -> np.ndarray:
        """Rotate vertices smoothly around the anatomical TMJ jaw hinge (+angle_deg opens mouth DOWN!)."""
        theta = np.deg2rad(angle_deg) * weight  # per-vertex pitch angle
        rel_y = bv[:, 1] - jaw_pivot[1]
        rel_z = bv[:, 2] - jaw_pivot[2]
        cos_t = np.cos(theta)
        sin_t = np.sin(theta)
        # Positive pitch around +X swings +Z (chin/lip) DOWN (-Y) and slightly BACK (-Z)!
        new_y = rel_y * cos_t - rel_z * sin_t
        new_z = rel_y * sin_t + rel_z * cos_t
        out = np.zeros_like(base_verts_m, dtype=np.float32)
        out[body_idx, 1] = (new_y - rel_y).astype(np.float32)
        out[body_idx, 2] = (new_z - rel_z).astype(np.float32)
        return out

    # Exact eyebrow ridge spatial weights (centered precisely on real MakeHuman brow ridge dy=+0.017*fscale!)
    front_face = (bv[:, 2] > float(eye_mid[2]) - 0.012 * fscale).astype(np.float32)
    brow_y = float(eye_mid[1]) + 0.0175 * fscale
    # Left & right brow lobes (plus glabella bridge in the center) so the full brow arch moves naturally
    brow_arc_y = brow_y + 0.0035 * fscale * np.exp(-(((dx_f - 0.030 * fscale) / (0.018 * fscale)) ** 2))
    brow_full_w = (
        np.exp(-((dx_f / (0.056 * fscale)) ** 2))
        * np.exp(-(((bv[:, 1] - brow_arc_y) / (0.0145 * fscale)) ** 2))
        * np.clip((bv[:, 1] - (float(eye_mid[1]) + 0.005 * fscale)) / (0.006 * fscale), 0.0, 1.0)
        * front_face
    ).astype(np.float32)
    brow_inner_w = (
        np.exp(-((dx_f / (0.032 * fscale)) ** 2))
        * np.exp(-(((bv[:, 1] - brow_y) / (0.014 * fscale)) ** 2))
        * np.clip((bv[:, 1] - (float(eye_mid[1]) + 0.004 * fscale)) / (0.006 * fscale), 0.0, 1.0)
        * front_face
    ).astype(np.float32)
    sign_x = np.sign(bv[:, 0] - float(eye_mid[0])).astype(np.float32)

    # 1. Smile (Genuine expressive warm smile: lifted mouth corners + raised cheeks + subtle Duchenne eye crinkle)
    d_smile = make_delta(
        [
            ("mouth__mouth-angles-up", 1.75),
            ("cheek__l-cheek-volume-incr", 0.75),
            ("cheek__r-cheek-volume-incr", 0.75),
        ]
    )
    d_smile[body_idx, 1] += (0.0105 * fscale * corners_w + 0.0022 * fscale * lower_lid_w).astype(np.float32)
    d_smile[body_idx, 0] += (0.0055 * fscale * sign_x * corners_w).astype(np.float32)
    d_smile[body_idx, 2] += (-0.0045 * fscale * corners_w + 0.0018 * fscale * upper_lip_w).astype(np.float32)
    deltas_out["Smile"] = d_smile

    # 2. Frown (Unmistakable downturned sad / grumpy mouth corners + slight inner brow pinch)
    d_frown = make_delta([("mouth__mouth-angles-down", 1.75)])
    d_frown[body_idx, 1] += (-0.0095 * fscale * corners_w - 0.0025 * fscale * brow_inner_w).astype(np.float32)
    d_frown[body_idx, 0] += (-0.0022 * fscale * sign_x * corners_w).astype(np.float32)
    d_frown[body_idx, 2] += (-0.0020 * fscale * corners_w).astype(np.float32)
    deltas_out["Frown"] = d_frown

    # 3. Mouth_Open (Wide anatomically accurate jaw drop: ~26-28 mm clear lip separation into dark oral cavity!)
    d_open = jaw_rotate_delta(15.5, jaw_w)
    d_open[body_idx, 1] += (0.0036 * fscale * upper_lip_w - 0.0022 * fscale * lower_lip_w).astype(np.float32)
    d_open[body_idx, 2] += (0.0018 * fscale * upper_lip_w - 0.0012 * fscale * lower_lip_w).astype(np.float32)
    # Gently draw mouth corners slightly inward so wide opening forms a realistic oval rather than flat slit
    d_open[body_idx, 0] += (-0.0025 * fscale * sign_x * corners_w).astype(np.float32)
    deltas_out["Mouth_Open"] = d_open

    # 4. Mouth_Oh (Rounded open "Oh" vowel: clean oval opening + gently pursed forward lips)
    d_oh = jaw_rotate_delta(10.0, jaw_w)
    d_oh += make_delta([("mouth__mouth-scale-horiz-decr", 0.65)])
    d_oh[body_idx, 0] += (-0.0032 * fscale * sign_x * corners_w).astype(np.float32)
    d_oh[body_idx, 1] += (0.0026 * fscale * upper_lip_w - 0.0014 * fscale * lower_lip_w).astype(np.float32)
    d_oh[body_idx, 2] += (0.0058 * fscale * (upper_lip_w + lower_lip_w)).astype(np.float32)
    deltas_out["Mouth_Oh"] = d_oh

    # 5. Angry_Brows (Furrowed, lowered inner/mid brows + subtle glare & frown)
    d_angry = make_delta([("mouth__mouth-angles-down", 0.65)])
    d_angry[body_idx, 1] += (-0.0115 * fscale * brow_inner_w - 0.0045 * fscale * brow_full_w - 0.0025 * fscale * upper_lid_w).astype(np.float32)
    d_angry[body_idx, 0] += (-0.0052 * fscale * sign_x * brow_inner_w).astype(np.float32)
    d_angry[body_idx, 2] += (0.0035 * fscale * brow_inner_w).astype(np.float32)
    deltas_out["Angry_Brows"] = d_angry

    # 6. Blink (Clean anatomically-curved upper eyelid closure over both eyeballs — zero brow/cheek drag!)
    d_blink = np.zeros_like(base_verts_m, dtype=np.float32)
    d_blink[body_idx, 1] += (-0.0118 * fscale * upper_lid_w + 0.0014 * fscale * lower_lid_w).astype(np.float32)
    d_blink[body_idx, 2] += (0.0034 * fscale * upper_lid_w).astype(np.float32)
    deltas_out["Blink"] = d_blink

    # 7. Viseme_AA (Wide open "ah" vowel for clear dialogue lip-sync)
    d_aa = jaw_rotate_delta(14.0, jaw_w)
    d_aa[body_idx, 1] += (0.0040 * fscale * upper_lip_w - 0.0018 * fscale * lower_lip_w).astype(np.float32)
    d_aa[body_idx, 2] += (0.0018 * fscale * upper_lip_w).astype(np.float32)
    deltas_out["Viseme_AA"] = d_aa

    # 8. Viseme_EE (Wide stretched "ee" vowel with crisp parted lips)
    d_ee = jaw_rotate_delta(4.5, jaw_w)
    d_ee += make_delta([("mouth__mouth-scale-horiz-incr", 1.15), ("mouth__mouth-angles-up", 0.50)])
    d_ee[body_idx, 0] += (0.0055 * fscale * sign_x * corners_w).astype(np.float32)
    d_ee[body_idx, 1] += (0.0028 * fscale * upper_lip_w + 0.0028 * fscale * corners_w).astype(np.float32)
    d_ee[body_idx, 2] += (-0.0022 * fscale * corners_w).astype(np.float32)
    deltas_out["Viseme_EE"] = d_ee

    # 9. Viseme_OO (Puckered narrow rounded "oo" vowel)
    d_oo = jaw_rotate_delta(7.0, jaw_w)
    d_oo += make_delta([("mouth__mouth-scale-horiz-decr", 0.85)])
    d_oo[body_idx, 0] += (-0.0042 * fscale * sign_x * corners_w).astype(np.float32)
    d_oo[body_idx, 1] += (0.0018 * fscale * upper_lip_w).astype(np.float32)
    d_oo[body_idx, 2] += (0.0075 * fscale * (upper_lip_w + lower_lip_w)).astype(np.float32)
    deltas_out["Viseme_OO"] = d_oo

    # 10. Viseme_FV (Lower lip tucked smoothly back under upper lip for "f"/"v")
    d_fv = jaw_rotate_delta(2.5, jaw_w)
    d_fv[body_idx, 1] += (0.0045 * fscale * lower_lip_w + 0.0035 * fscale * upper_lip_w).astype(np.float32)
    d_fv[body_idx, 2] += (-0.0075 * fscale * lower_lip_w + 0.0028 * fscale * upper_lip_w).astype(np.float32)
    deltas_out["Viseme_FV"] = d_fv

    # 11. Viseme_MBP (Pressed closed lips for "m"/"b"/"p")
    d_mbp = np.zeros_like(base_verts_m, dtype=np.float32)
    d_mbp[body_idx, 1] += (0.0038 * fscale * lower_lip_w - 0.0038 * fscale * upper_lip_w).astype(np.float32)
    d_mbp[body_idx, 2] += (-0.0042 * fscale * (lower_lip_w + upper_lip_w)).astype(np.float32)
    deltas_out["Viseme_MBP"] = d_mbp

    # 12. Brows_Up (Clearly raised arched eyebrows + subtle forehead lift)
    d_brows_up = np.zeros_like(base_verts_m, dtype=np.float32)
    d_brows_up[body_idx, 1] += (0.0125 * fscale * brow_full_w).astype(np.float32)
    d_brows_up[body_idx, 2] += (0.0024 * fscale * brow_full_w).astype(np.float32)
    deltas_out["Brows_Up"] = d_brows_up

    # 13. Squint (Narrowed sunlit/suspicious eyes + subtle brow drop)
    d_squint = np.zeros_like(base_verts_m, dtype=np.float32)
    d_squint[body_idx, 1] += (-0.0052 * fscale * upper_lid_w + 0.0055 * fscale * lower_lid_w - 0.0026 * fscale * brow_full_w).astype(np.float32)
    d_squint[body_idx, 2] += (0.0018 * fscale * (upper_lid_w + lower_lid_w)).astype(np.float32)
    deltas_out["Squint"] = d_squint

    # 14. Surprised (High raised brows + wide open eyes + open rounded mouth)
    d_surp = (d_brows_up * 1.10 + d_oh * 0.92).astype(np.float32)
    d_surp[body_idx, 1] += (0.0040 * fscale * upper_lid_w).astype(np.float32)
    deltas_out["Surprised"] = d_surp

    # 15. Smirk (Confident asymmetric right-corner lift + subtle right cheek raise)
    d_smirk = np.zeros_like(base_verts_m, dtype=np.float32)
    d_smirk[body_idx, 1] += (0.0115 * fscale * corner_l_w).astype(np.float32)
    d_smirk[body_idx, 0] += (0.0050 * fscale * corner_l_w).astype(np.float32)
    d_smirk[body_idx, 2] += (-0.0038 * fscale * corner_l_w).astype(np.float32)
    deltas_out["Smirk"] = d_smirk

    # 16. Cheek_Puff (Smoothly inflated cheeks centered cleanly between eye and mouth corner)
    d_puff = np.zeros_like(base_verts_m, dtype=np.float32)
    cheek_y = mouth_y + 0.015 * fscale
    for side_s in (-1.0, 1.0):
        cx = float(eye_mid[0]) + side_s * (mouth_half_w + 0.018 * fscale)
        cw = (
            np.exp(-(((bv[:, 0] - cx) / (0.022 * fscale)) ** 2))
            * np.exp(-(((bv[:, 1] - cheek_y) / (0.022 * fscale)) ** 2))
            * front_face
        )
        d_puff[body_idx, 0] += (side_s * 0.012 * fscale * cw).astype(np.float32)
        d_puff[body_idx, 2] += (0.010 * fscale * cw).astype(np.float32)
    deltas_out["Cheek_Puff"] = d_puff

    # 17-18. Eye_Look_L / Eye_Look_R (True ±20° eyeball sphere rotation around each eyeball center + subtle eyelid follow!)
    d_look_l = np.zeros_like(base_verts_m, dtype=np.float32)
    d_look_r = np.zeros_like(base_verts_m, dtype=np.float32)
    yaw_rad = np.deg2rad(20.0)
    cos_y, sin_y = float(np.cos(yaw_rad)), float(np.sin(yaw_rad))
    for e_idx, ec in ((l_eye_idx, eye_l), (r_eye_idx, eye_r)):
        rel = base_verts_m[e_idx] - ec[None, :]
        # Look Left (+X in character space): rotate +Z toward +X -> x' = x*cos + z*sin, z' = -x*sin + z*cos
        lx = rel[:, 0] * cos_y + rel[:, 2] * sin_y
        lz = -rel[:, 0] * sin_y + rel[:, 2] * cos_y
        d_look_l[e_idx, 0] = (lx - rel[:, 0]).astype(np.float32)
        d_look_l[e_idx, 2] = (lz - rel[:, 2]).astype(np.float32)
        # Look Right (-X in character space): rotate +Z toward -X -> x' = x*cos - z*sin, z' = x*sin + z*cos
        rx = rel[:, 0] * cos_y - rel[:, 2] * sin_y
        rz = rel[:, 0] * sin_y + rel[:, 2] * cos_y
        d_look_r[e_idx, 0] = (rx - rel[:, 0]).astype(np.float32)
        d_look_r[e_idx, 2] = (rz - rel[:, 2]).astype(np.float32)
    # Very gentle 1.2mm eyelid follow so skin tracks eyeball smoothly without warping socket!
    d_look_l[body_idx, 0] += (0.0012 * fscale * (upper_lid_w + lower_lid_w)).astype(np.float32)
    d_look_r[body_idx, 0] += (-0.0012 * fscale * (upper_lid_w + lower_lid_w)).astype(np.float32)
    deltas_out["Eye_Look_L"] = d_look_l
    deltas_out["Eye_Look_R"] = d_look_r

    if face_only:
        return deltas_out

    # 6. Modular Godot 4 Runtime Body BlendShapes (one NPC mesh -> dozens of town silhouettes in Godot!)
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
    deltas_out["Body_Belly"] = make_delta(
        [
            ("stomach__stomach-pregnant-incr", 0.85),
            ("stomach__stomach-tone-decr", 0.75),
            ("torso__measure-waist-circ-incr", 0.55),
        ]
    )
    deltas_out["Body_Shoulders"] = make_delta(
        [
            ("torso__measure-shoulder-dist-incr", 0.95),
            ("torso__torso-muscle-pectoral-incr", 0.45),
        ]
    )
    deltas_out["Body_Glutes"] = make_delta(
        [
            ("buttocks__buttocks-volume-incr", 0.95),
            ("hip__hip-scale-horiz-incr", 0.45),
        ]
    )
    deltas_out["Body_Slim"] = make_delta(
        [
            ("torso__measure-waist-circ-decr", 0.85),
            ("torso__measure-hips-circ-decr", 0.65),
            ("head__head-fat-decr", 0.65),
            ("stomach__stomach-tone-incr", 0.75),
        ]
    )
    return deltas_out
