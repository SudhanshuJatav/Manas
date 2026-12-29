"""
Reworked game-ready Hair, Facial Hair, Indian Headwear (Pagdi/Topi), and Eyewear generator.

Fixes MakeHuman's biggest indie-game pain point:
- No glitchy alpha-cutout planes; supports BOTH Stylized Solid Sculpted Volumes
  AND Layered Tapered Hair Strands.
- Conforms dynamically to the morphed head, forehead, cheeks, lips, and jaw vertices.
- Includes Indian-specific styles: Braid/Plait (with spring bones), Juda Bun + Jasmine Gajra,
  Receding Uncle Hair, Oiled Side-Part, Handlebar & Chevron Mustaches, Full/Sikh Beards,
  Sikh Dastar/Pagdi, Rajasthani Safa/Pagdi, Gandhi Topi, and Glasses.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np

from .assets import ManasAssets
from .mesh_ops import (
    MeshPart,
    build_parametric_tube,
    compute_smooth_normals,
    merge_mesh_parts,
)
from .schema import CharacterSpec


@dataclass
class HairBuildResult:
    parts: List[MeshPart]
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]]


def _head_landmarks(assets: ManasAssets, verts: np.ndarray) -> dict:
    """Measure exact morphed cranium, eye, nose, lip, and jaw coordinates in meters."""
    b_idx = assets.bone_name_to_idx
    head_b = assets.rig_bones[b_idx["head"]]
    neck_b = assets.rig_bones[b_idx["neck_01"]]
    head_base = verts[head_b["head_verts"]].mean(axis=0).astype(np.float32)
    head_top = verts[head_b["tail_verts"]].mean(axis=0).astype(np.float32)
    neck_base = verts[neck_b["head_verts"]].mean(axis=0).astype(np.float32)

    l_eye = verts[assets.groups["helper_l_eye"]["verts"]].mean(axis=0).astype(np.float32)
    r_eye = verts[assets.groups["helper_r_eye"]["verts"]].mean(axis=0).astype(np.float32)
    eye_mid = 0.5 * (l_eye + r_eye)
    eye_span = float(np.linalg.norm(l_eye - r_eye))

    body_v = verts[assets.groups["body"]["verts"]]
    head_v = body_v[body_v[:, 1] > neck_base[1] + 0.02]

    crown_y = float(head_v[:, 1].max())
    skull_rx = float((head_v[:, 0].max() - head_v[:, 0].min()) * 0.48)
    skull_z_back = float(head_v[:, 2].min())
    skull_z_front = float(np.percentile(head_v[head_v[:, 1] > eye_mid[1] + 0.015, 2], 95))
    skull_center = np.array(
        [0.0, (eye_mid[1] + crown_y) * 0.48 + 0.005, (skull_z_back + skull_z_front) * 0.5],
        dtype=np.float32,
    )
    skull_rz = max(0.085, (skull_z_front - skull_z_back) * 0.52)
    skull_ry = max(0.085, crown_y - skull_center[1])

    # Chin and mouth approximations directly from front lower head vertices
    front_lower = head_v[(head_v[:, 2] > eye_mid[2] - 0.01) & (head_v[:, 1] < eye_mid[1] - 0.03) & (np.abs(head_v[:, 0]) < 0.055)]
    chin_y = float(front_lower[:, 1].min()) if len(front_lower) else float(eye_mid[1] - 0.105)
    chin_z = float(np.percentile(front_lower[:, 2], 85)) if len(front_lower) else float(eye_mid[2] + 0.025)
    mouth_y = eye_mid[1] - (eye_mid[1] - chin_y) * 0.62
    mouth_z = float(np.percentile(front_lower[front_lower[:, 1] > mouth_y - 0.015, 2], 95)) if len(front_lower) else chin_z + 0.01

    return {
        "head_bone_idx": b_idx["head"],
        "neck_bone_idx": b_idx["neck_01"],
        "spine3_bone_idx": b_idx["spine_03"],
        "head_base": head_base,
        "head_top": head_top,
        "neck_base": neck_base,
        "l_eye": l_eye,
        "r_eye": r_eye,
        "eye_mid": eye_mid,
        "eye_span": eye_span,
        "crown_y": crown_y,
        "skull_center": skull_center,
        "skull_rx": skull_rx,
        "skull_ry": skull_ry,
        "skull_rz": skull_rz,
        "skull_z_back": skull_z_back,
        "skull_z_front": skull_z_front,
        "chin_y": chin_y,
        "chin_z": chin_z,
        "mouth_y": mouth_y,
        "mouth_z": mouth_z,
        "head_v": head_v,
    }


def _build_scalp_cap(
    lm: dict,
    spec: CharacterSpec,
    receding: float = 0.0,
    thickness: float = 0.016,
    drop_back: float = 0.0,
    curly_amp: float = 0.0,
    part_offset: float = 0.0,
) -> MeshPart:
    """
    Generate a clean, sculpted, closed-volume hair cap fitted around the morphed cranium
    with organic temple cutouts, nape taper, and optional curl/parting sculpture.
    """
    head_bone = lm["head_bone_idx"]
    cx, cy, cz = lm["skull_center"]
    rx = lm["skull_rx"] + thickness
    ry = lm["skull_ry"] + thickness * 1.15
    rz = lm["skull_rz"] + thickness

    is_low = spec.style_mode == "stylized_lowpoly"
    n_u = 18 if is_low else 28  # azimuth around head
    n_v = 10 if is_low else 16  # crown (0) down to hairline/nape (1)

    positions = []
    uvs = []
    joints = []
    weights = []

    for iv in range(n_v + 1):
        v = iv / n_v  # 0 at top crown, 1 at rim
        # Elevation angle from top (+pi/2) downward
        for iu in range(n_u + 1):
            u = iu / n_u
            az = u * 2.0 * np.pi  # 0 = +Z (front forehead), pi = -Z (back nape)
            # Determine how far down this azimuth reaches:
            # Front forehead stops higher (above eyebrows); sides stop at ears; back drops to nape or longer
            front_factor = max(0.0, float(np.cos(az)))  # 1 at front, 0 at sides/back
            back_factor = max(0.0, float(-np.cos(az)))  # 1 at back
            side_factor = abs(float(np.sin(az)))

            # Temple recession (for receding_uncle or mature hairline)
            temple_recede = receding * 0.28 * np.exp(-(((abs(az - 0.55) if az < np.pi else abs((2 * np.pi - az) - 0.55)) / 0.35) ** 2))
            max_theta = (
                0.98
                - 0.30 * front_factor
                - temple_recede
                + 0.38 * back_factor
                + 0.14 * side_factor
            )
            theta = v * max_theta  # 0 = crown zenith, pi/2 = equator, >pi/2 = below equator

            sin_t = float(np.sin(theta))
            cos_t = float(np.cos(theta))
            sin_a = float(np.sin(az))
            cos_a = float(np.cos(az))

            # Hair volume & stylized parting contour
            part_groove = 0.0
            if abs(part_offset) > 1e-3 and v < 0.7:
                # Subtle crease at chosen side-part azimuth
                d_part = abs(sin_a - part_offset)
                part_groove = -0.006 * np.exp(-((d_part / 0.12) ** 2)) * (1.0 - v)

            curl = 0.0
            if curly_amp > 1e-4:
                curl = curly_amp * (
                    0.6 * np.sin(az * 9.0 + v * 7.0)
                    + 0.4 * np.cos(az * 15.0 - v * 11.0)
                ) * (0.25 + 0.75 * v)

            # Rim tuck inward slightly on last ring so cap doesn't float off skull
            rim_tuck = 1.0 - (0.06 if iv == n_v else 0.0)
            rad_scale = (1.0 + part_groove / max(rx, 0.08) + curl / max(rx, 0.08)) * rim_tuck

            px = cx + sin_t * sin_a * rx * rad_scale
            py = cy + cos_t * ry * rad_scale
            pz = cz + sin_t * cos_a * rz * rad_scale

            # Extend downward at back/sides for medium/long styles
            if drop_back > 1e-4 and v > 0.55:
                t_drop = ((v - 0.55) / 0.45) ** 1.3
                side_back = np.clip(1.0 - front_factor * 1.4, 0.0, 1.0)
                py -= drop_back * t_drop * side_back
                # Slight flare outward over shoulders
                pz -= 0.018 * t_drop * back_factor
                px *= 1.0 + 0.12 * t_drop * side_factor

            # Ensure hairline stays cleanly above eyes in front
            if front_factor > 0.45:
                min_front_y = lm["eye_mid"][1] + 0.024 + receding * 0.022
                if py < min_front_y:
                    py = min_front_y

            positions.append([px, py, pz])
            uvs.append([u, v])
            # Blend lower long hair subtly with neck/spine so long hair doesn't rigidly poke through shoulders
            if drop_back > 0.12 and v > 0.75:
                w_neck = float(np.clip((v - 0.75) / 0.25 * 0.55, 0.0, 0.55))
                joints.append([head_bone, lm["neck_bone_idx"], 0, 0])
                weights.append([1.0 - w_neck, w_neck, 0.0, 0.0])
            else:
                joints.append([head_bone, 0, 0, 0])
                weights.append([1.0, 0.0, 0.0, 0.0])

    stride = n_u + 1
    tris = []
    for iv in range(n_v):
        for iu in range(n_u):
            a = iv * stride + iu
            b = a + 1
            c = (iv + 1) * stride + iu
            d = c + 1
            tris.append([a, b, c])
            tris.append([b, d, c])

    pos_arr = np.asarray(positions, dtype=np.float32)
    tri_arr = np.asarray(tris, dtype=np.uint32)
    nrm_arr = compute_smooth_normals(pos_arr, tri_arr)
    return MeshPart(
        name="Hair_Cap",
        material_name="Hair",
        positions=pos_arr,
        normals=nrm_arr,
        uvs=np.asarray(uvs, dtype=np.float32),
        indices=tri_arr,
        joints=np.asarray(joints, dtype=np.uint8),
        weights=np.asarray(weights, dtype=np.float32),
        double_sided=True,
    )


def _build_strand_locks(
    lm: dict,
    spec: CharacterSpec,
    n_locks: int,
    length_m: float,
    curl_amp: float = 0.0,
    part_x: float = 0.02,
    start_front: bool = True,
) -> MeshPart:
    """
    Generate layered, tapered, sculptural hair locks/ribbons curving over the skull!
    Used in BOTH `layered_strands` mode (dense overlapping locks) and as stylized accent locks in `stylized_solid`.
    """
    rng = np.random.default_rng(spec.seed + 555)
    head_bone = lm["head_bone_idx"]
    neck_bone = lm["neck_bone_idx"]
    cx, cy, cz = lm["skull_center"]
    rx = lm["skull_rx"] + 0.015 + 0.012 * spec.hair.volume
    ry = lm["skull_ry"] + 0.018 + 0.012 * spec.hair.volume
    rz = lm["skull_rz"] + 0.015 + 0.012 * spec.hair.volume

    parts: List[MeshPart] = []
    segs = 6 if spec.style_mode == "stylized_lowpoly" else 8
    sides = 4 if spec.hair.render_mode == "stylized_solid" else 3

    for k in range(n_locks):
        # Distribute azimuth around head (skipping direct face front if !start_front)
        az = (k / float(n_locks)) * 2.0 * np.pi + rng.uniform(-0.08, 0.08)
        front_f = max(0.0, float(np.cos(az)))
        if not start_front and front_f > 0.65:
            continue
        # Shorter bangs in front, full length on sides & back
        lock_len = length_m * (0.38 if front_f > 0.55 else (0.78 if front_f > 0.1 else 1.0)) * rng.uniform(0.88, 1.12)
        if lock_len < 0.03:
            continue

        centers = []
        r_x = []
        r_z = []
        b_idx = []
        b_wgt = []

        # Root near top-crown offset slightly toward parting
        start_theta = 0.25 + rng.uniform(0.0, 0.22)
        for s in range(segs):
            t = s / float(segs - 1)
            theta = start_theta + t * 1.15
            wave = curl_amp * np.sin(t * np.pi * 4.0 + k * 1.3)
            sin_t = float(np.sin(min(theta, 1.65)))
            cos_t = float(np.cos(min(theta, 1.65)))

            px = cx + sin_t * float(np.sin(az)) * (rx + 0.008 * t) + wave * float(np.cos(az))
            py = cy + cos_t * ry - max(0.0, t - 0.35) * lock_len
            pz = cz + sin_t * float(np.cos(az)) * (rz + 0.008 * t) - (0.015 * t if front_f < 0.1 else 0.0) + wave * 0.6

            # Keep front fringe above eyes
            if front_f > 0.5:
                py = max(py, float(lm["eye_mid"][1]) + 0.018)

            centers.append([px, py, pz])
            # Tapered lock profile: plump mid-body, sharp tapered tip
            w_prof = np.sin(np.clip(t * 0.92 + 0.08, 0.0, 1.0) * np.pi)
            lock_w = (0.018 + 0.009 * spec.hair.volume) * (0.35 + 0.85 * w_prof)
            r_x.append(lock_w)
            r_z.append(lock_w * (0.58 if spec.hair.render_mode == "stylized_solid" else 0.28))

            w_n = float(np.clip((t - 0.6) * 1.1, 0.0, 0.5)) if lock_len > 0.16 else 0.0
            b_idx.append([head_bone, neck_bone, 0, 0])
            b_wgt.append([1.0 - w_n, w_n, 0.0, 0.0])

        parts.append(
            build_parametric_tube(
                name=f"Lock_{k}",
                material_name="Hair",
                centers=np.asarray(centers, dtype=np.float32),
                radii_x=np.asarray(r_x, dtype=np.float32),
                radii_z=np.asarray(r_z, dtype=np.float32),
                n_sides=sides,
                bone_indices=np.asarray(b_idx, dtype=np.uint8),
                bone_weights=np.asarray(b_wgt, dtype=np.float32),
                cap_start=False,
                cap_end=True,
                double_sided=True,
            )
        )

    return merge_mesh_parts(parts, name="Hair_Strands", material_name="Hair")


def _build_braid_and_bun(
    lm: dict, spec: CharacterSpec, next_spring_idx: int
) -> Tuple[List[MeshPart], Dict[str, List[Tuple[str, np.ndarray]]]]:
    """Build Indian Braid/Plait (with SpringBones!) or Juda Bun (+ optional white jasmine Gajra!)."""
    style = spec.hair.style
    parts: List[MeshPart] = []
    springs: Dict[str, List[Tuple[str, np.ndarray]]] = {}
    head_b = lm["head_bone_idx"]
    cx, cy, cz = lm["skull_center"]
    z_back = lm["skull_z_back"] - 0.015

    if style == "braid_plait":
        braid_len = 0.24 + 0.26 * float(spec.hair.length)
        n_rings = 14 if spec.style_mode == "stylized_lowpoly" else 20
        use_spring = spec.export.include_spring_bones
        sp1 = next_spring_idx if use_spring else lm["neck_bone_idx"]
        sp2 = (next_spring_idx + 1) if use_spring else lm["spine3_bone_idx"]
        sp3 = (next_spring_idx + 2) if use_spring else lm["spine3_bone_idx"]

        centers = []
        rx = []
        rz = []
        b_idx = []
        b_wgt = []
        start_y = lm["neck_base"][1] + 0.08
        for i in range(n_rings):
            t = i / float(n_rings - 1)
            # Alternating woven plait scallop!
            plait_x = 0.004 * np.sin(t * np.pi * 11.0)
            plait_r = 1.0 + 0.16 * np.cos(t * np.pi * 16.0)
            base_r = (0.024 - 0.015 * (t ** 1.2)) * (0.85 + 0.35 * spec.hair.volume) * plait_r
            py = start_y - t * braid_len
            pz = z_back - 0.015 - 0.032 * np.sin(t * np.pi * 0.7)
            centers.append([cx + plait_x, py, pz])
            rx.append(base_r)
            rz.append(base_r * 0.78)
            if t < 0.25:
                b_idx.append([head_b, sp1, 0, 0])
                b_wgt.append([1.0 - t * 2.0, t * 2.0, 0.0, 0.0])
            elif t < 0.65:
                u = (t - 0.25) / 0.40
                b_idx.append([sp1, sp2, 0, 0])
                b_wgt.append([1.0 - u, u, 0.0, 0.0])
            else:
                u = (t - 0.65) / 0.35
                b_idx.append([sp2, sp3, 0, 0])
                b_wgt.append([1.0 - u, u, 0.0, 0.0])

        c_arr = np.asarray(centers, dtype=np.float32)
        parts.append(
            build_parametric_tube(
                "Hair_Braid",
                "Hair",
                c_arr,
                np.asarray(rx, dtype=np.float32),
                np.asarray(rz, dtype=np.float32),
                7 if spec.style_mode == "stylized_lowpoly" else 10,
                np.asarray(b_idx, dtype=np.uint8),
                np.asarray(b_wgt, dtype=np.float32),
                cap_start=True,
                cap_end=True,
            )
        )
        if use_spring:
            springs["Braid"] = [
                ("Braid_Spring_01", c_arr[n_rings // 4]),
                ("Braid_Spring_02", c_arr[n_rings // 2]),
                ("Braid_Spring_03", c_arr[-1]),
            ]

    elif style in ("juda_bun", "juda_gajra"):
        bun_r = 0.044 + 0.018 * float(spec.hair.volume)
        bun_center = np.array([cx, cy - 0.015, z_back - bun_r * 0.55], dtype=np.float32)
        # Sculpted oblate spheroid bun built as a smooth tube along Z
        n_r = 7
        zs = np.linspace(-bun_r * 0.72, bun_r * 0.72, n_r, dtype=np.float32)
        centers = np.stack([np.full(n_r, bun_center[0]), np.full(n_r, bun_center[1]), bun_center[2] + zs], axis=1).astype(np.float32)
        prof = np.sqrt(np.clip(1.0 - (zs / (bun_r * 0.76)) ** 2, 0.06, 1.0)) * bun_r
        parts.append(
            build_parametric_tube(
                "Hair_JudaBun",
                "Hair",
                centers,
                prof,
                prof,
                10 if spec.style_mode == "stylized_lowpoly" else 14,
                np.full(n_r, head_b, dtype=np.uint8),
                cap_start=True,
                cap_end=True,
            )
        )

        if style == "juda_gajra":
            # Jasmine flower garland ring around the base of the bun!
            n_ring = 14
            ang = np.linspace(0, 2.0 * np.pi, n_ring + 1, dtype=np.float32)
            ring_r = bun_r * 0.96
            g_centers = np.stack(
                [
                    bun_center[0] + np.cos(ang) * ring_r,
                    bun_center[1] + np.sin(ang) * ring_r,
                    np.full(n_ring + 1, bun_center[2] + bun_r * 0.25),
                ],
                axis=1,
            ).astype(np.float32)
            # Scalloped floral garland radius
            flower_r = 0.010 + 0.004 * np.abs(np.sin(ang * 7.0))
            parts.append(
                build_parametric_tube(
                    "Hair_Gajra",
                    "Gajra",
                    g_centers,
                    flower_r.astype(np.float32),
                    flower_r.astype(np.float32),
                    6,
                    np.full(n_ring + 1, head_b, dtype=np.uint8),
                    cap_start=False,
                    cap_end=False,
                )
            )

    return parts, springs


def _build_facial_hair(lm: dict, spec: CharacterSpec) -> Optional[MeshPart]:
    """Build jaw-conformed mustache & beard meshes (chevron, handlebar, trimmed, full, Sikh beard)."""
    fh = spec.hair.facial_hair
    if fh in ("none", "stubble"):
        return None

    head_b = lm["head_bone_idx"]
    mouth_y = float(lm["mouth_y"])
    mouth_z = float(lm["mouth_z"])
    chin_y = float(lm["chin_y"])
    chin_z = float(lm["chin_z"])
    skull_rx = float(lm["skull_rx"])
    density = 0.65 + 0.60 * float(spec.hair.facial_hair_density)
    parts: List[MeshPart] = []

    # 1. Mustache (all mustache + beard styles include an upper-lip mustache)
    if fh in ("chevron_mustache", "handlebar_mustache", "trimmed_beard", "full_beard", "sikh_beard"):
        is_handlebar = fh == "handlebar_mustache"
        half_w = 0.036 if not is_handlebar else 0.056
        n_pts = 9 if not is_handlebar else 13
        ts = np.linspace(-1.0, 1.0, n_pts, dtype=np.float32)
        mc = []
        rx = []
        rz = []
        for t in ts:
            at = abs(float(t))
            px = t * half_w
            py = mouth_y + 0.011 - 0.008 * (at ** 1.5)
            if is_handlebar and at > 0.68:
                curl_t = (at - 0.68) / 0.32
                py += 0.016 * (curl_t ** 1.6)
            pz = mouth_z + 0.005 - 0.016 * (at ** 2)
            thick = (0.0068 if fh != "trimmed_beard" else 0.0045) * density * (1.0 - 0.55 * (at ** 2))
            mc.append([px, py, pz])
            rx.append(max(0.0018, thick))
            rz.append(max(0.0015, thick * 0.72))
        parts.append(
            build_parametric_tube(
                "Mustache",
                "Hair",
                np.asarray(mc, dtype=np.float32),
                np.asarray(rx, dtype=np.float32),
                np.asarray(rz, dtype=np.float32),
                6,
                np.full(n_pts, head_b, dtype=np.uint8),
                cap_start=True,
                cap_end=True,
            )
        )

    # 2. Beard (trimmed, full, Sikh)
    if fh in ("trimmed_beard", "full_beard", "sikh_beard"):
        jaw_w = skull_rx * 0.78
        drop = 0.010 if fh == "trimmed_beard" else (0.042 if fh == "full_beard" else 0.075)
        thick_base = (0.010 if fh == "trimmed_beard" else (0.018 if fh == "full_beard" else 0.025)) * density

        # Build layered curved U-bands from sideburns down around the chin
        n_layers = 2 if fh == "trimmed_beard" else 4
        for layer in range(n_layers):
            lt = layer / max(n_layers - 1, 1)
            n_pts = 11
            ts = np.linspace(-1.0, 1.0, n_pts, dtype=np.float32)
            bc = []
            brx = []
            brz = []
            for t in ts:
                at = abs(float(t))
                # Sideburns start near cheeks (at=1), sweep down to chin center (at=0)
                px = t * jaw_w * (1.0 - 0.22 * lt)
                py_top = mouth_y + 0.018 - (mouth_y + 0.018 - chin_y) * (1.0 - at ** 1.7)
                py = py_top - drop * (1.0 - 0.75 * at) * lt
                pz = chin_z + 0.006 - 0.068 * (at ** 1.8) + 0.008 * lt * (1.0 - at)
                r_val = thick_base * (1.0 - 0.45 * at) * (1.0 - 0.25 * lt)
                bc.append([px, py, pz])
                brx.append(max(0.004, r_val))
                brz.append(max(0.004, r_val * 0.85))
            parts.append(
                build_parametric_tube(
                    f"Beard_L{layer}",
                    "Hair",
                    np.asarray(bc, dtype=np.float32),
                    np.asarray(brx, dtype=np.float32),
                    np.asarray(brz, dtype=np.float32),
                    6,
                    np.full(n_pts, head_b, dtype=np.uint8),
                    cap_start=True,
                    cap_end=True,
                )
            )

    if not parts:
        return None
    return merge_mesh_parts(parts, name="FacialHair", material_name="Hair")


def _build_headwear(lm: dict, spec: CharacterSpec) -> Optional[MeshPart]:
    """Build Indian & casual headwear (Sikh Pagdi/Dastar, Rajasthani Pagdi, Gandhi Topi, Baseball Cap)."""
    hw = spec.hair.headwear
    if hw == "none":
        return None

    head_b = lm["head_bone_idx"]
    cx, cy, cz = lm["skull_center"]
    rx = lm["skull_rx"]
    ry = lm["skull_ry"]
    rz = lm["skull_rz"]
    crown_y = lm["crown_y"]
    is_low = spec.style_mode == "stylized_lowpoly"

    if hw in ("sikh_pagdi", "rajasthani_pagdi"):
        # Sculpted multi-wrap turban dome with authentic folded ridges & Sikh triangular forehead peak
        n_u = 20 if is_low else 30
        n_v = 12 if is_low else 18
        positions, uvs, joints, weights = [], [], [], []
        extra_h = 0.068 if hw == "sikh_pagdi" else 0.055
        extra_r = 0.036 if hw == "sikh_pagdi" else 0.044

        for iv in range(n_v + 1):
            v = iv / n_v  # 0 top -> 1 brow rim
            theta = v * (np.pi * 0.62)
            sin_t = float(np.sin(theta))
            cos_t = float(np.cos(theta))
            for iu in range(n_u + 1):
                u = iu / n_u
                az = u * 2.0 * np.pi
                sin_a = float(np.sin(az))
                cos_a = float(np.cos(az))
                front = max(0.0, cos_a)

                # Layered cloth wrap ridges (5 diagonal folds)
                fold = 0.0045 * np.sin((v * 5.0 + 0.35 * abs(sin_a)) * 2.0 * np.pi)
                # Sikh Dastar signature triangular V-arch at center forehead
                sikh_peak = 0.0
                if hw == "sikh_pagdi":
                    sikh_peak = 0.020 * front * np.exp(-((sin_a / 0.35) ** 2)) * (1.0 - 0.5 * v)

                px = cx + sin_t * sin_a * (rx + extra_r + fold)
                py = (cy + 0.022) + cos_t * (ry + extra_h) + sikh_peak * 0.4
                # Lift slightly at center forehead for triangular brow line
                if v > 0.7 and front > 0.5:
                    py += 0.018 * (v - 0.7) / 0.3 * np.exp(-((sin_a / 0.32) ** 2))
                pz = cz + sin_t * cos_a * (rz + extra_r + fold + sikh_peak)

                positions.append([px, py, pz])
                uvs.append([u, v])
                joints.append([head_b, 0, 0, 0])
                weights.append([1.0, 0.0, 0.0, 0.0])

        stride = n_u + 1
        tris = []
        for iv in range(n_v):
            for iu in range(n_u):
                a = iv * stride + iu
                b = a + 1
                c = (iv + 1) * stride + iu
                d = c + 1
                tris.append([a, b, c])
                tris.append([b, d, c])

        pos_arr = np.asarray(positions, dtype=np.float32)
        tri_arr = np.asarray(tris, dtype=np.uint32)
        turban = MeshPart(
            name="Headwear",
            material_name="Headwear",
            positions=pos_arr,
            normals=compute_smooth_normals(pos_arr, tri_arr),
            uvs=np.asarray(uvs, dtype=np.float32),
            indices=tri_arr,
            joints=np.asarray(joints, dtype=np.uint8),
            weights=np.asarray(weights, dtype=np.float32),
            double_sided=True,
        )

        if hw == "rajasthani_pagdi":
            # Add festive trailing cloth tail on the back-right side
            tail_c = np.array(
                [
                    [cx - rx * 0.65, cy + 0.01, lm["skull_z_back"] - 0.02],
                    [cx - rx * 0.75, cy - 0.08, lm["skull_z_back"] - 0.045],
                    [cx - rx * 0.80, cy - 0.19, lm["skull_z_back"] - 0.06],
                ],
                dtype=np.float32,
            )
            tail = build_parametric_tube(
                "Pagdi_Tail",
                "Headwear",
                tail_c,
                np.array([0.024, 0.032, 0.038], dtype=np.float32),
                np.array([0.008, 0.007, 0.006], dtype=np.float32),
                6,
                np.array([head_b, head_b, head_b], dtype=np.uint8),
                cap_start=True,
                cap_end=True,
            )
            return merge_mesh_parts([turban, tail], name="Headwear", material_name="Headwear")
        return turban

    elif hw == "gandhi_topi":
        # Classic folded white boat-shaped Indian Gandhi / Nehru cap
        n_pts = 8
        zs = np.linspace(lm["skull_z_back"] - 0.01, lm["skull_z_front"] + 0.015, n_pts, dtype=np.float32)
        t_z = np.linspace(-1.0, 1.0, n_pts, dtype=np.float32)
        centers = np.stack(
            [np.full(n_pts, cx), np.full(n_pts, crown_y + 0.018) - 0.010 * (t_z ** 2), zs], axis=1
        ).astype(np.float32)
        w_prof = (rx * 0.75) * np.sqrt(np.clip(1.0 - 0.78 * (t_z ** 2), 0.08, 1.0))
        h_prof = np.full(n_pts, 0.044, dtype=np.float32) * (1.0 - 0.20 * (t_z ** 2))
        return build_parametric_tube(
            "Headwear",
            "Headwear",
            centers,
            w_prof.astype(np.float32),
            h_prof,
            8,
            np.full(n_pts, head_b, dtype=np.uint8),
            cap_start=True,
            cap_end=True,
        )

    elif hw == "baseball_cap":
        cap = _build_scalp_cap(lm, spec, receding=0.1, thickness=0.014, drop_back=0.0)
        cap.material_name = "Headwear"
        cap.name = "Cap_Crown"
        # Visor brim extending forward above eyes
        ey = lm["eye_mid"][1] + 0.032
        zf = lm["skull_z_front"] + 0.005
        visor_c = np.array(
            [
                [cx, ey, zf],
                [cx, ey - 0.004, zf + 0.042],
                [cx, ey - 0.010, zf + 0.078],
            ],
            dtype=np.float32,
        )
        visor = build_parametric_tube(
            "Cap_Visor",
            "Headwear",
            visor_c,
            np.array([rx * 0.85, rx * 0.76, rx * 0.56], dtype=np.float32),
            np.array([0.005, 0.004, 0.003], dtype=np.float32),
            8,
            np.array([head_b, head_b, head_b], dtype=np.uint8),
            cap_start=True,
            cap_end=True,
        )
        return merge_mesh_parts([cap, visor], name="Headwear", material_name="Headwear")

    return None


def _build_glasses(lm: dict, spec: CharacterSpec) -> Optional[MeshPart]:
    """Build clean rigged glasses frames anchored to the morphed eye centers."""
    g = spec.skin.glasses
    if g == "none":
        return None

    head_b = lm["head_bone_idx"]
    l_eye = lm["l_eye"]
    r_eye = lm["r_eye"]
    eye_mid = lm["eye_mid"]
    z_frame = float(lm["skull_z_front"]) + 0.014
    r_lens = max(0.017, lm["eye_span"] * 0.30)
    parts: List[MeshPart] = []

    n_seg = 12 if g == "round" else 4
    for eye_p in (l_eye, r_eye):
        angs = np.linspace(0, 2.0 * np.pi, n_seg + 1, dtype=np.float32) + (np.pi / 4.0 if g == "rectangular" else 0.0)
        sx = r_lens * (1.22 if g in ("rectangular", "aviator") else 1.0)
        sy = r_lens * (0.82 if g == "rectangular" else (1.05 if g == "aviator" else 1.0))
        pts = np.stack(
            [
                eye_p[0] + np.cos(angs) * sx,
                eye_p[1] + np.sin(angs) * sy,
                np.full(n_seg + 1, z_frame),
            ],
            axis=1,
        ).astype(np.float32)
        parts.append(
            build_parametric_tube(
                "Rim",
                "Glasses",
                pts,
                np.full(n_seg + 1, 0.0024, dtype=np.float32),
                np.full(n_seg + 1, 0.0024, dtype=np.float32),
                5,
                np.full(n_seg + 1, head_b, dtype=np.uint8),
            )
        )

    # Nose bridge
    bridge = np.array(
        [[r_eye[0] + r_lens * 0.85, eye_mid[1] + 0.003, z_frame], [l_eye[0] - r_lens * 0.85, eye_mid[1] + 0.003, z_frame]],
        dtype=np.float32,
    )
    parts.append(
        build_parametric_tube(
            "Bridge", "Glasses", bridge, np.array([0.0022, 0.0022], dtype=np.float32), np.array([0.0022, 0.0022], dtype=np.float32), 5, np.array([head_b, head_b], dtype=np.uint8)
        )
    )
    # Temples going back to ears
    for side_sign, eye_p in ((1.0, l_eye), (-1.0, r_eye)):
        tx = eye_p[0] + side_sign * r_lens * 1.15
        ear_x = side_sign * (lm["skull_rx"] + 0.004)
        temple = np.array(
            [
                [tx, eye_mid[1] + 0.004, z_frame],
                [ear_x, eye_mid[1] + 0.006, lm["skull_center"][2] + 0.01],
                [ear_x, eye_mid[1] - 0.015, lm["skull_center"][2] - 0.025],
            ],
            dtype=np.float32,
        )
        parts.append(
            build_parametric_tube(
                "Temple", "Glasses", temple, np.full(3, 0.0022, dtype=np.float32), np.full(3, 0.0022, dtype=np.float32), 5, np.full(3, head_b, dtype=np.uint8)
            )
        )

    return merge_mesh_parts(parts, name="Glasses", material_name="Glasses")


def build_hair_and_accessories(
    assets: ManasAssets,
    verts: np.ndarray,
    spec: CharacterSpec,
    next_spring_bone_idx: int = 53,
) -> HairBuildResult:
    """Build scalp hair (both solid & strand modes), braids/buns/gajra, facial hair, headwear, and glasses."""
    lm = _head_landmarks(assets, verts)
    parts: List[MeshPart] = []
    spring_chains: Dict[str, List[Tuple[str, np.ndarray]]] = {}

    style = spec.hair.style
    vol = float(spec.hair.volume)
    hlen = float(spec.hair.length)
    is_strands = spec.hair.render_mode == "layered_strands"

    # Skip big scalp hair if wearing full Sikh/Rajasthani pagdi (keep neat under-cap / side hair)
    under_turban = spec.hair.headwear in ("sikh_pagdi", "rajasthani_pagdi")

    if style != "bald" and not under_turban:
        hair_subparts: List[MeshPart] = []

        if style == "short_crop":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.012 + 0.010 * vol))
            if is_strands:
                hair_subparts.append(_build_strand_locks(lm, spec, n_locks=20, length_m=0.04 + 0.03 * hlen))
        elif style == "side_part":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.015 + 0.012 * vol, part_offset=0.42))
            hair_subparts.append(_build_strand_locks(lm, spec, n_locks=24 if is_strands else 10, length_m=0.05 + 0.04 * hlen))
        elif style == "oiled_slick":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.009 + 0.006 * vol, part_offset=-0.45))
        elif style == "curly_wavy":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.022 + 0.018 * vol, drop_back=0.04 + 0.08 * hlen, curly_amp=0.014))
            hair_subparts.append(_build_strand_locks(lm, spec, n_locks=28 if is_strands else 14, length_m=0.08 + 0.10 * hlen, curl_amp=0.012))
        elif style == "receding_uncle":
            hair_subparts.append(_build_scalp_cap(lm, spec, receding=0.95, thickness=0.010 + 0.008 * vol))
        elif style == "medium_bob":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.015 + 0.012 * vol, drop_back=0.10 + 0.08 * hlen))
            hair_subparts.append(_build_strand_locks(lm, spec, n_locks=28 if is_strands else 14, length_m=0.12 + 0.08 * hlen))
        elif style == "long_straight":
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.014 + 0.010 * vol, drop_back=0.22 + 0.22 * hlen))
            hair_subparts.append(_build_strand_locks(lm, spec, n_locks=32 if is_strands else 16, length_m=0.24 + 0.22 * hlen, start_front=False))
        elif style in ("braid_plait", "juda_bun", "juda_gajra"):
            hair_subparts.append(_build_scalp_cap(lm, spec, thickness=0.011 + 0.008 * vol, part_offset=0.02))
            if is_strands:
                hair_subparts.append(_build_strand_locks(lm, spec, n_locks=16, length_m=0.06, start_front=True))
            bb_parts, bb_springs = _build_braid_and_bun(lm, spec, next_spring_bone_idx)
            spring_chains.update(bb_springs)
            for bp in bb_parts:
                if bp.material_name == "Hair":
                    hair_subparts.append(bp)
                else:
                    parts.append(bp)  # e.g. white Jasmine Gajra!

        if hair_subparts:
            parts.append(merge_mesh_parts(hair_subparts, name="Hair", material_name="Hair"))

    # Facial hair
    fh_part = _build_facial_hair(lm, spec)
    if fh_part is not None:
        parts.append(fh_part)

    # Headwear
    hw_part = _build_headwear(lm, spec)
    if hw_part is not None:
        parts.append(hw_part)

    # Glasses
    gl_part = _build_glasses(lm, spec)
    if gl_part is not None:
        parts.append(gl_part)

    return HairBuildResult(parts=parts, spring_chains=spring_chains)
