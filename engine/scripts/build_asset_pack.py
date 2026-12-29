#!/usr/bin/env python3
"""
Build compact binary CC0 asset pack for Manas from MakeHuman/MPFB2 CC0 data.

Reads:
  - 3dobjs/base.obj (19,158 verts, UVs, quad faces)
  - mesh_metadata/basemesh_vertex_groups.json (body, helper-tights, helper-skirt, helper-hair, eyes, joint-* cubes)
  - rigs/standard/rig.game_engine.json + weights.game_engine.json (53 bones, 100% vertex coverage)
  - targets/ (curated macrodetails + anatomical/facial targets)

Outputs into assets/makehuman_cc0/:
  - base_mesh.npz
  - targets_pack.npz + targets_index.json
  - rig_game_engine.json
  - weights_game_engine.npz
"""

from __future__ import annotations

import gzip
import json
import pathlib
import sys
from typing import Dict, List, Tuple

import numpy as np


def parse_obj(obj_path: pathlib.Path):
    """Parse MakeHuman base.obj preserving vertex indices, UVs, and quad/tri faces."""
    verts: List[List[float]] = []
    uvs: List[List[float]] = []
    faces_v: List[List[int]] = []
    faces_vt: List[List[int]] = []

    with open(obj_path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                parts = line.split()
                verts.append([float(parts[1]), float(parts[2]), float(parts[3])])
            elif line.startswith("vt "):
                parts = line.split()
                uvs.append([float(parts[1]), float(parts[2])])
            elif line.startswith("f "):
                parts = line.split()[1:]
                fv = []
                fvt = []
                for p in parts:
                    toks = p.split("/")
                    fv.append(int(toks[0]) - 1)
                    fvt.append(int(toks[1]) - 1 if len(toks) > 1 and toks[1] else 0)
                if len(fv) == 4:
                    faces_v.append(fv)
                    faces_vt.append(fvt)
                elif len(fv) == 3:
                    # Pad tri to quad-like with repeated last index? Better: store as tris directly!
                    faces_v.append([fv[0], fv[1], fv[2], fv[2]])
                    faces_vt.append([fvt[0], fvt[1], fvt[2], fvt[2]])

    return (
        np.array(verts, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(faces_v, dtype=np.int32),
        np.array(faces_vt, dtype=np.int32),
    )


def expand_ranges(ranges: List[List[int]]) -> np.ndarray:
    idxs = []
    for a, b in ranges:
        idxs.extend(range(a, b + 1))
    return np.array(idxs, dtype=np.int32)


def extract_group_tris(
    faces_v: np.ndarray, faces_vt: np.ndarray, group_verts: np.ndarray
) -> Tuple[np.ndarray, np.ndarray]:
    """Return triangulated faces (N, 3) vertex indices and UV indices fully inside group_verts."""
    mask = np.zeros(20000, dtype=bool)
    mask[group_verts] = True
    in_group = mask[faces_v[:, 0]] & mask[faces_v[:, 1]] & mask[faces_v[:, 2]] & mask[faces_v[:, 3]]
    gv = faces_v[in_group]
    gvt = faces_vt[in_group]

    tris_v = []
    tris_vt = []
    for fv, fvt in zip(gv, gvt):
        if fv[2] == fv[3]:
            tris_v.append([fv[0], fv[1], fv[2]])
            tris_vt.append([fvt[0], fvt[1], fvt[2]])
        else:
            tris_v.append([fv[0], fv[1], fv[2]])
            tris_v.append([fv[0], fv[2], fv[3]])
            tris_vt.append([fvt[0], fvt[1], fvt[2]])
            tris_vt.append([fvt[0], fvt[2], fvt[3]])
    return np.array(tris_v, dtype=np.int32), np.array(tris_vt, dtype=np.int32)


def load_target_gz(path: pathlib.Path) -> Tuple[np.ndarray, np.ndarray]:
    """Load a .target.gz file into (indices uint16, deltas float16)."""
    idxs = []
    deltas = []
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) >= 4:
                idxs.append(int(parts[0]))
                deltas.append([float(parts[1]), float(parts[2]), float(parts[3])])
    return np.array(idxs, dtype=np.uint16), np.array(deltas, dtype=np.float16)


# Godot 4 SkeletonProfileHumanoid bone names (exact spec from Godot 4)
GAME_ENGINE_TO_GODOT = {
    "Root": "Root",
    "pelvis": "Hips",
    "spine_01": "Spine",
    "spine_02": "Chest",
    "spine_03": "UpperChest",
    "neck_01": "Neck",
    "head": "Head",
    "clavicle_l": "LeftShoulder",
    "upperarm_l": "LeftUpperArm",
    "lowerarm_l": "LeftLowerArm",
    "hand_l": "LeftHand",
    "thumb_01_l": "LeftThumbMetacarpal",
    "thumb_02_l": "LeftThumbProximal",
    "thumb_03_l": "LeftThumbDistal",
    "index_01_l": "LeftIndexProximal",
    "index_02_l": "LeftIndexIntermediate",
    "index_03_l": "LeftIndexDistal",
    "middle_01_l": "LeftMiddleProximal",
    "middle_02_l": "LeftMiddleIntermediate",
    "middle_03_l": "LeftMiddleDistal",
    "ring_01_l": "LeftRingProximal",
    "ring_02_l": "LeftRingIntermediate",
    "ring_03_l": "LeftRingDistal",
    "pinky_01_l": "LeftLittleProximal",
    "pinky_02_l": "LeftLittleIntermediate",
    "pinky_03_l": "LeftLittleDistal",
    "clavicle_r": "RightShoulder",
    "upperarm_r": "RightUpperArm",
    "lowerarm_r": "RightLowerArm",
    "hand_r": "RightHand",
    "thumb_01_r": "RightThumbMetacarpal",
    "thumb_02_r": "RightThumbProximal",
    "thumb_03_r": "RightThumbDistal",
    "index_01_r": "RightIndexProximal",
    "index_02_r": "RightIndexIntermediate",
    "index_03_r": "RightIndexDistal",
    "middle_01_r": "RightMiddleProximal",
    "middle_02_r": "RightMiddleIntermediate",
    "middle_03_r": "RightMiddleDistal",
    "ring_01_r": "RightRingProximal",
    "ring_02_r": "RightRingIntermediate",
    "ring_03_r": "RightRingDistal",
    "pinky_01_r": "RightLittleProximal",
    "pinky_02_r": "RightLittleIntermediate",
    "pinky_03_r": "RightLittleDistal",
    "thigh_l": "LeftUpperLeg",
    "calf_l": "LeftLowerLeg",
    "foot_l": "LeftFoot",
    "ball_l": "LeftToes",
    "thigh_r": "RightUpperLeg",
    "calf_r": "RightLowerLeg",
    "foot_r": "RightFoot",
    "ball_r": "RightToes",
}

GAME_ENGINE_TO_MIXAMO = {
    "Root": "mixamorig:Root",
    "pelvis": "mixamorig:Hips",
    "spine_01": "mixamorig:Spine",
    "spine_02": "mixamorig:Spine1",
    "spine_03": "mixamorig:Spine2",
    "neck_01": "mixamorig:Neck",
    "head": "mixamorig:Head",
    "clavicle_l": "mixamorig:LeftShoulder",
    "upperarm_l": "mixamorig:LeftArm",
    "lowerarm_l": "mixamorig:LeftForeArm",
    "hand_l": "mixamorig:LeftHand",
    "thumb_01_l": "mixamorig:LeftHandThumb1",
    "thumb_02_l": "mixamorig:LeftHandThumb2",
    "thumb_03_l": "mixamorig:LeftHandThumb3",
    "index_01_l": "mixamorig:LeftHandIndex1",
    "index_02_l": "mixamorig:LeftHandIndex2",
    "index_03_l": "mixamorig:LeftHandIndex3",
    "middle_01_l": "mixamorig:LeftHandMiddle1",
    "middle_02_l": "mixamorig:LeftHandMiddle2",
    "middle_03_l": "mixamorig:LeftHandMiddle3",
    "ring_01_l": "mixamorig:LeftHandRing1",
    "ring_02_l": "mixamorig:LeftHandRing2",
    "ring_03_l": "mixamorig:LeftHandRing3",
    "pinky_01_l": "mixamorig:LeftHandPinky1",
    "pinky_02_l": "mixamorig:LeftHandPinky2",
    "pinky_03_l": "mixamorig:LeftHandPinky3",
    "clavicle_r": "mixamorig:RightShoulder",
    "upperarm_r": "mixamorig:RightArm",
    "lowerarm_r": "mixamorig:RightForeArm",
    "hand_r": "mixamorig:RightHand",
    "thumb_01_r": "mixamorig:RightHandThumb1",
    "thumb_02_r": "mixamorig:RightHandThumb2",
    "thumb_03_r": "mixamorig:RightHandThumb3",
    "index_01_r": "mixamorig:RightHandIndex1",
    "index_02_r": "mixamorig:RightHandIndex2",
    "index_03_r": "mixamorig:RightHandIndex3",
    "middle_01_r": "mixamorig:RightHandMiddle1",
    "middle_02_r": "mixamorig:RightHandMiddle2",
    "middle_03_r": "mixamorig:RightHandMiddle3",
    "ring_01_r": "mixamorig:RightHandRing1",
    "ring_02_r": "mixamorig:RightHandRing2",
    "ring_03_r": "mixamorig:RightHandRing3",
    "pinky_01_r": "mixamorig:RightHandPinky1",
    "pinky_02_r": "mixamorig:RightHandPinky2",
    "pinky_03_r": "mixamorig:RightHandPinky3",
    "thigh_l": "mixamorig:LeftUpLeg",
    "calf_l": "mixamorig:LeftLeg",
    "foot_l": "mixamorig:LeftFoot",
    "ball_l": "mixamorig:LeftToeBase",
    "thigh_r": "mixamorig:RightUpLeg",
    "calf_r": "mixamorig:RightLeg",
    "foot_r": "mixamorig:RightFoot",
    "ball_r": "mixamorig:RightToeBase",
}

# Curated high-impact targets for complete body, ethnicity, age, gender, and facial sculpting
CURATED_TARGETS = [
    # Macrodetails: ethnicity x gender x age (child, young, old)
    "macrodetails/asian-male-child.target.gz",
    "macrodetails/asian-male-young.target.gz",
    "macrodetails/asian-male-old.target.gz",
    "macrodetails/asian-female-child.target.gz",
    "macrodetails/asian-female-young.target.gz",
    "macrodetails/asian-female-old.target.gz",
    "macrodetails/caucasian-male-child.target.gz",
    "macrodetails/caucasian-male-young.target.gz",
    "macrodetails/caucasian-male-old.target.gz",
    "macrodetails/caucasian-female-child.target.gz",
    "macrodetails/caucasian-female-young.target.gz",
    "macrodetails/caucasian-female-old.target.gz",
    "macrodetails/african-male-child.target.gz",
    "macrodetails/african-male-young.target.gz",
    "macrodetails/african-male-old.target.gz",
    "macrodetails/african-female-child.target.gz",
    "macrodetails/african-female-young.target.gz",
    "macrodetails/african-female-old.target.gz",
    # Macrodetails: universal muscle & weight grid (young & old, male & female)
    "macrodetails/universal-male-young-minmuscle-minweight.target.gz",
    "macrodetails/universal-male-young-minmuscle-averageweight.target.gz",
    "macrodetails/universal-male-young-minmuscle-maxweight.target.gz",
    "macrodetails/universal-male-young-averagemuscle-minweight.target.gz",
    "macrodetails/universal-male-young-averagemuscle-averageweight.target.gz",
    "macrodetails/universal-male-young-averagemuscle-maxweight.target.gz",
    "macrodetails/universal-male-young-maxmuscle-minweight.target.gz",
    "macrodetails/universal-male-young-maxmuscle-averageweight.target.gz",
    "macrodetails/universal-male-young-maxmuscle-maxweight.target.gz",
    "macrodetails/universal-female-young-minmuscle-minweight.target.gz",
    "macrodetails/universal-female-young-minmuscle-averageweight.target.gz",
    "macrodetails/universal-female-young-minmuscle-maxweight.target.gz",
    "macrodetails/universal-female-young-averagemuscle-minweight.target.gz",
    "macrodetails/universal-female-young-averagemuscle-averageweight.target.gz",
    "macrodetails/universal-female-young-averagemuscle-maxweight.target.gz",
    "macrodetails/universal-female-young-maxmuscle-minweight.target.gz",
    "macrodetails/universal-female-young-maxmuscle-averageweight.target.gz",
    "macrodetails/universal-female-young-maxmuscle-maxweight.target.gz",
    "macrodetails/universal-male-old-averagemuscle-minweight.target.gz",
    "macrodetails/universal-male-old-averagemuscle-averageweight.target.gz",
    "macrodetails/universal-male-old-averagemuscle-maxweight.target.gz",
    "macrodetails/universal-female-old-averagemuscle-minweight.target.gz",
    "macrodetails/universal-female-old-averagemuscle-averageweight.target.gz",
    "macrodetails/universal-female-old-averagemuscle-maxweight.target.gz",
    "macrodetails/universal-male-child-averagemuscle-averageweight.target.gz",
    "macrodetails/universal-female-child-averagemuscle-averageweight.target.gz",
    # Height
    "macrodetails/height/male-young-averagemuscle-averageweight-minheight.target.gz",
    "macrodetails/height/male-young-averagemuscle-averageweight-maxheight.target.gz",
    "macrodetails/height/female-young-averagemuscle-averageweight-minheight.target.gz",
    "macrodetails/height/female-young-averagemuscle-averageweight-maxheight.target.gz",
    # Torso, stomach, hip, shoulders, bust
    "torso/measure-shoulder-dist-incr.target.gz",
    "torso/measure-shoulder-dist-decr.target.gz",
    "torso/measure-waist-circ-incr.target.gz",
    "torso/measure-waist-circ-decr.target.gz",
    "torso/measure-hips-circ-incr.target.gz",
    "torso/measure-hips-circ-decr.target.gz",
    "torso/measure-bust-circ-incr.target.gz",
    "torso/measure-bust-circ-decr.target.gz",
    "torso/torso-scale-horiz-incr.target.gz",
    "torso/torso-scale-horiz-decr.target.gz",
    "torso/torso-muscle-pectoral-incr.target.gz",
    "stomach/stomach-pregnant-incr.target.gz",
    "stomach/stomach-tone-decr.target.gz",
    "stomach/stomach-tone-incr.target.gz",
    "hip/hip-scale-horiz-incr.target.gz",
    "hip/hip-scale-horiz-decr.target.gz",
    "buttocks/buttocks-volume-incr.target.gz",
    "buttocks/buttocks-volume-decr.target.gz",
    # Head & face shape
    "head/head-age-incr.target.gz",
    "head/head-fat-incr.target.gz",
    "head/head-fat-decr.target.gz",
    "head/head-round.target.gz",
    "head/head-oval.target.gz",
    "head/head-square.target.gz",
    "head/head-diamond.target.gz",
    "head/head-scale-horiz-incr.target.gz",
    "head/head-scale-horiz-decr.target.gz",
    "head/head-scale-vert-incr.target.gz",
    "head/head-scale-vert-decr.target.gz",
    # Cheeks, chin, forehead, neck
    "cheek/l-cheek-bones-incr.target.gz",
    "cheek/r-cheek-bones-incr.target.gz",
    "cheek/l-cheek-bones-decr.target.gz",
    "cheek/r-cheek-bones-decr.target.gz",
    "cheek/l-cheek-volume-incr.target.gz",
    "cheek/r-cheek-volume-incr.target.gz",
    "chin/chin-width-incr.target.gz",
    "chin/chin-width-decr.target.gz",
    "chin/chin-prominent-incr.target.gz",
    "chin/chin-prominent-decr.target.gz",
    "chin/chin-height-incr.target.gz",
    "chin/chin-height-decr.target.gz",
    "forehead/forehead-scale-vert-incr.target.gz",
    "forehead/forehead-scale-vert-decr.target.gz",
    "neck/neck-double-incr.target.gz",
    # Nose (critical for Indian regional diversity)
    "nose/nose-width1-incr.target.gz",
    "nose/nose-width1-decr.target.gz",
    "nose/nose-width2-incr.target.gz",
    "nose/nose-width2-decr.target.gz",
    "nose/nose-width3-incr.target.gz",
    "nose/nose-width3-decr.target.gz",
    "nose/nose-scale-vert-incr.target.gz",
    "nose/nose-scale-vert-decr.target.gz",
    "nose/nose-scale-depth-incr.target.gz",
    "nose/nose-scale-depth-decr.target.gz",
    "nose/nose-curve-convex.target.gz",
    "nose/nose-curve-concave.target.gz",
    "nose/nose-hump-incr.target.gz",
    "nose/nose-point-up.target.gz",
    "nose/nose-point-down.target.gz",
    "nose/nose-nostrils-width-incr.target.gz",
    "nose/nose-nostrils-width-decr.target.gz",
    # Eyes (including epicanthic fold for Northeast Indian diversity)
    "eyes/l-eye-scale-incr.target.gz",
    "eyes/r-eye-scale-incr.target.gz",
    "eyes/l-eye-scale-decr.target.gz",
    "eyes/r-eye-scale-decr.target.gz",
    "eyes/l-eye-epicanthus-in.target.gz",
    "eyes/r-eye-epicanthus-in.target.gz",
    "eyes/l-eye-corner2-up.target.gz",
    "eyes/r-eye-corner2-up.target.gz",
    "eyes/l-eye-corner2-down.target.gz",
    "eyes/r-eye-corner2-down.target.gz",
    "eyes/l-eye-bag-incr.target.gz",
    "eyes/r-eye-bag-incr.target.gz",
    # Mouth / Lips
    "mouth/mouth-scale-horiz-incr.target.gz",
    "mouth/mouth-scale-horiz-decr.target.gz",
    "mouth/mouth-upperlip-volume-incr.target.gz",
    "mouth/mouth-upperlip-volume-decr.target.gz",
    "mouth/mouth-lowerlip-volume-incr.target.gz",
    "mouth/mouth-lowerlip-volume-decr.target.gz",
    "mouth/mouth-angles-up.target.gz",
    "mouth/mouth-angles-down.target.gz",
    # Arms & Legs thickness/length
    "arms/l-upperarm-muscle-incr.target.gz",
    "arms/r-upperarm-muscle-incr.target.gz",
    "arms/l-upperarm-fat-incr.target.gz",
    "arms/r-upperarm-fat-incr.target.gz",
    "legs/l-upperleg-muscle-incr.target.gz",
    "legs/r-upperleg-muscle-incr.target.gz",
    "legs/l-upperleg-fat-incr.target.gz",
    "legs/r-upperleg-fat-incr.target.gz",
]


def main():
    src_data = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path("/tmp/mpfb2_assets/src/mpfb/data")
    out_dir = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path("/home/antigravity/Manas/assets/makehuman_cc0")
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"Loading MakeHuman CC0 data from {src_data} ...")
    verts, uvs, faces_v, faces_vt = parse_obj(src_data / "3dobjs/base.obj")
    print(f"  Parsed base.obj: {verts.shape[0]} verts, {uvs.shape[0]} UVs, {faces_v.shape[0]} faces")

    vg_raw = json.loads((src_data / "mesh_metadata/basemesh_vertex_groups.json").read_text())

    groups_to_save = [
        "body",
        "helper-tights",
        "helper-skirt",
        "helper-hair",
        "helper-l-eye",
        "helper-r-eye",
    ]
    mesh_payload = {
        "verts": verts,
        "uvs": uvs,
    }
    for g in groups_to_save:
        g_verts = expand_ranges(vg_raw[g])
        tris_v, tris_vt = extract_group_tris(faces_v, faces_vt, g_verts)
        key = g.replace("-", "_")
        mesh_payload[f"{key}_verts"] = g_verts
        mesh_payload[f"{key}_tris_v"] = tris_v
        mesh_payload[f"{key}_tris_vt"] = tris_vt
        print(f"  Group {g:14s}: {len(g_verts):5d} verts, {len(tris_v):5d} tris")

    # Save joint cube vertex indices
    joint_cubes: Dict[str, List[int]] = {}
    for k, ranges in vg_raw.items():
        if k.startswith("joint-"):
            joint_cubes[k] = expand_ranges(ranges).tolist()

    np.savez_compressed(out_dir / "base_mesh.npz", **mesh_payload)
    print(f"  Saved base_mesh.npz ({(out_dir / 'base_mesh.npz').stat().st_size / 1024:.1f} KB)")

    # Build clean rig_game_engine.json with topological bone ordering & Godot/Mixamo maps
    rig_raw = json.loads((src_data / "rigs/standard/rig.game_engine.json").read_text())

    # Topological sort of bones (parents before children)
    ordered_bones: List[str] = []
    remaining = set(rig_raw.keys())
    while remaining:
        progressed = False
        for b in sorted(remaining):
            parent = rig_raw[b]["parent"]
            if parent == "" or parent in ordered_bones:
                ordered_bones.append(b)
                remaining.remove(b)
                progressed = True
        if not progressed:
            raise RuntimeError(f"Cycle in rig hierarchy: {remaining}")

    bone_defs = []
    for idx, bname in enumerate(ordered_bones):
        b = rig_raw[bname]
        parent = b["parent"]
        parent_idx = ordered_bones.index(parent) if parent else -1

        def resolve_anchor(spec: dict) -> List[int]:
            strat = spec.get("strategy")
            if strat == "CUBE":
                return joint_cubes[spec["cube_name"]]
            elif strat == "MEAN":
                return [int(v) for v in spec["vertex_indices"]]
            elif strat == "VERTEX":
                return [int(spec["vertex_index"])]
            raise ValueError(f"Unknown anchor strategy: {spec}")

        bone_defs.append(
            {
                "index": idx,
                "name": bname,
                "godot_name": GAME_ENGINE_TO_GODOT[bname],
                "mixamo_name": GAME_ENGINE_TO_MIXAMO[bname],
                "parent": parent,
                "parent_index": parent_idx,
                "head_verts": resolve_anchor(b["head"]),
                "tail_verts": resolve_anchor(b["tail"]),
            }
        )

    rig_out = {
        "name": "manas_humanoid_53",
        "source": "MakeHuman/MPFB2 game_engine (CC0)",
        "bones": bone_defs,
    }
    (out_dir / "rig_game_engine.json").write_text(json.dumps(rig_out, indent=2))
    print(f"  Saved rig_game_engine.json ({len(bone_defs)} bones)")

    # Pack top-4 vertex weights into (19158, 4) uint8 joints + float32 weights
    weights_raw = json.loads((src_data / "rigs/standard/weights.game_engine.json").read_text())["weights"]
    n_verts = verts.shape[0]
    per_vert: List[List[Tuple[int, float]]] = [[] for _ in range(n_verts)]
    bone_to_idx = {b["name"]: b["index"] for b in bone_defs}
    for bname, pairs in weights_raw.items():
        if bname not in bone_to_idx:
            continue
        bidx = bone_to_idx[bname]
        for v_idx, w in pairs:
            if w > 1e-5 and 0 <= v_idx < n_verts:
                per_vert[v_idx].append((bidx, float(w)))

    joints_arr = np.zeros((n_verts, 4), dtype=np.uint8)
    weights_arr = np.zeros((n_verts, 4), dtype=np.float32)
    pelvis_idx = bone_to_idx["pelvis"]

    for v_idx, entries in enumerate(per_vert):
        if not entries:
            joints_arr[v_idx, 0] = pelvis_idx
            weights_arr[v_idx, 0] = 1.0
            continue
        entries.sort(key=lambda x: x[1], reverse=True)
        top = entries[:4]
        total = sum(w for _, w in top)
        if total <= 1e-8:
            joints_arr[v_idx, 0] = pelvis_idx
            weights_arr[v_idx, 0] = 1.0
        else:
            for k, (bidx, w) in enumerate(top):
                joints_arr[v_idx, k] = bidx
                weights_arr[v_idx, k] = w / total

    np.savez_compressed(out_dir / "weights_game_engine.npz", joints=joints_arr, weights=weights_arr)
    print(f"  Saved weights_game_engine.npz ({(out_dir / 'weights_game_engine.npz').stat().st_size / 1024:.1f} KB)")

    # Pack curated targets into one compressed npz
    targets_dir = src_data / "targets"
    t_payload = {}
    t_index = []
    missing = []
    for rel in CURATED_TARGETS:
        p = targets_dir / rel
        if not p.exists():
            missing.append(rel)
            continue
        key = rel.replace(".target.gz", "").replace("/", "__")
        idxs, deltas = load_target_gz(p)
        t_payload[f"{key}__i"] = idxs
        t_payload[f"{key}__d"] = deltas
        t_index.append({"key": key, "rel": rel, "count": int(len(idxs))})

    if missing:
        print("  WARNING missing targets:", missing)

    np.savez_compressed(out_dir / "targets_pack.npz", **t_payload)
    (out_dir / "targets_index.json").write_text(json.dumps(t_index, indent=2))
    print(
        f"  Saved targets_pack.npz ({len(t_index)} targets, "
        f"{(out_dir / 'targets_pack.npz').stat().st_size / 1024:.1f} KB)"
    )


if __name__ == "__main__":
    main()
