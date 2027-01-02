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


def compute_runtime_morph_deltas(
    assets: ManasAssets,
    spec: CharacterSpec,
    base_verts_m: np.ndarray,
    face_only: bool = False,
) -> Dict[str, np.ndarray]:
    """Generate expressive facial & modular body runtime BlendShapes for Godot 4 (talking, yelling, blink, smile, body)."""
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
    body_idx = assets.groups["body"]["verts"]
    bv = base_verts_m[body_idx]

    # Mouth center sits ~0.063m below eye midpoint, front of face (+Z > eye_mid.z - 0.025)
    mouth_y = float(eye_mid[1]) - 0.063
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

    # 6. Viseme_AA (Wide open "ah" vowel for dialogue lip-sync)
    d_aa = np.zeros_like(base_verts_m, dtype=np.float32)
    d_aa[body_idx, 1] += (-0.022 * lower_lip_w + 0.0055 * upper_lip_w).astype(np.float32)
    d_aa[body_idx, 2] += (-0.004 * lower_lip_w + 0.002 * upper_lip_w).astype(np.float32)
    deltas_out["Viseme_AA"] = d_aa

    # 7. Viseme_EE (Wide stretched "ee" vowel)
    d_ee = make_delta([("mouth__mouth-scale-horiz-incr", 0.85), ("mouth__mouth-angles-up", 0.35)])
    d_ee[body_idx, 1] += (-0.006 * lower_lip_w + 0.003 * upper_lip_w).astype(np.float32)
    deltas_out["Viseme_EE"] = d_ee

    # 8. Viseme_OO (Puckered narrow rounded "oo" vowel)
    d_oo = make_delta([("mouth__mouth-scale-horiz-decr", 1.0)])
    d_oo[body_idx, 1] += (-0.009 * lower_lip_w + 0.0025 * upper_lip_w).astype(np.float32)
    d_oo[body_idx, 2] += (0.010 * (lower_lip_w + upper_lip_w)).astype(np.float32)
    deltas_out["Viseme_OO"] = d_oo

    # 9. Viseme_FV (Lower lip tucked slightly under upper teeth for "f"/"v")
    d_fv = np.zeros_like(base_verts_m, dtype=np.float32)
    d_fv[body_idx, 1] += (0.0055 * lower_lip_w + 0.002 * upper_lip_w).astype(np.float32)
    d_fv[body_idx, 2] += (-0.007 * lower_lip_w + 0.0025 * upper_lip_w).astype(np.float32)
    deltas_out["Viseme_FV"] = d_fv

    # 10. Viseme_MBP (Pressed closed lips for "m"/"b"/"p")
    d_mbp = np.zeros_like(base_verts_m, dtype=np.float32)
    d_mbp[body_idx, 1] += (0.004 * lower_lip_w - 0.004 * upper_lip_w).astype(np.float32)
    d_mbp[body_idx, 2] += (-0.004 * (lower_lip_w + upper_lip_w)).astype(np.float32)
    deltas_out["Viseme_MBP"] = d_mbp

    # 11. Brows_Up (Raised eyebrows for curiosity / surprise)
    d_brows_up = np.zeros_like(base_verts_m, dtype=np.float32)
    brow_full_w = (
        np.exp(-((dx_m / 0.052) ** 2))
        * np.exp(-(((bv[:, 1] - brow_y) / 0.016) ** 2))
        * (bv[:, 2] > float(eye_mid[2]) - 0.008)
    )
    d_brows_up[body_idx, 1] += (0.011 * brow_full_w).astype(np.float32)
    d_brows_up[body_idx, 2] += (0.002 * brow_full_w).astype(np.float32)
    deltas_out["Brows_Up"] = d_brows_up

    # 12. Squint (Narrowed suspicious / sunlit eyes)
    d_squint = np.zeros_like(base_verts_m, dtype=np.float32)
    for ec in (eye_l, eye_r):
        ex = bv[:, 0] - float(ec[0])
        ey_u = bv[:, 1] - (float(ec[1]) + 0.006)
        ey_l = bv[:, 1] - (float(ec[1]) - 0.007)
        ez = bv[:, 2] - float(ec[2])
        uw = np.exp(-((ex / 0.017) ** 2)) * np.exp(-((ey_u / 0.006) ** 2)) * (ez > -0.003)
        lw = np.exp(-((ex / 0.018) ** 2)) * np.exp(-((ey_l / 0.007) ** 2)) * (ez > -0.003)
        d_squint[body_idx, 1] += (-0.0045 * uw + 0.0045 * lw).astype(np.float32)
    deltas_out["Squint"] = d_squint

    # 13. Surprised (Raised brows + open rounded mouth)
    deltas_out["Surprised"] = (d_brows_up * 1.05 + d_oh * 0.85).astype(np.float32)

    # 14. Smirk (Asymmetric right-corner confident smile)
    d_smirk = np.zeros_like(base_verts_m, dtype=np.float32)
    right_corner_w = (
        np.exp(-(((bv[:, 0] - (float(eye_mid[0]) + 0.024)) / 0.018) ** 2))
        * np.exp(-(((bv[:, 1] - mouth_y) / 0.015) ** 2))
        * front_face
    )
    d_smirk[body_idx, 1] += (0.009 * right_corner_w).astype(np.float32)
    d_smirk[body_idx, 0] += (0.004 * right_corner_w).astype(np.float32)
    d_smirk[body_idx, 2] += (-0.003 * right_corner_w).astype(np.float32)
    deltas_out["Smirk"] = d_smirk

    # 15. Cheek_Puff (Inflated cheeks for blowing hot tea / expressive cartoons)
    d_puff = np.zeros_like(base_verts_m, dtype=np.float32)
    cheek_y = mouth_y + 0.012
    for side_s in (-1.0, 1.0):
        cx = float(eye_mid[0]) + side_s * 0.042
        cw = (
            np.exp(-(((bv[:, 0] - cx) / 0.022) ** 2))
            * np.exp(-(((bv[:, 1] - cheek_y) / 0.022) ** 2))
            * front_face
        )
        d_puff[body_idx, 0] += (side_s * 0.011 * cw).astype(np.float32)
        d_puff[body_idx, 2] += (0.009 * cw).astype(np.float32)
    deltas_out["Cheek_Puff"] = d_puff

    # 16-17. Eye_Look_L / Eye_Look_R (Subtle orbital gaze shift for dialogue cutscenes)
    d_look_l = np.zeros_like(base_verts_m, dtype=np.float32)
    d_look_r = np.zeros_like(base_verts_m, dtype=np.float32)
    for ec in (eye_l, eye_r):
        ex = bv[:, 0] - float(ec[0])
        ey = bv[:, 1] - float(ec[1])
        ez = bv[:, 2] - float(ec[2])
        ew = np.exp(-((ex / 0.016) ** 2)) * np.exp(-((ey / 0.010) ** 2)) * (ez > -0.003)
        d_look_l[body_idx, 0] += (0.0032 * ew).astype(np.float32)
        d_look_r[body_idx, 0] += (-0.0032 * ew).astype(np.float32)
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
