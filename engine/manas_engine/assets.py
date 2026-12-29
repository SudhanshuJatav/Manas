"""Fast in-memory loader for Manas CC0 MakeHuman asset packs."""

from __future__ import annotations

import json
import os
import pathlib
from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np


def resolve_asset_dir() -> pathlib.Path:
    """Locate assets/makehuman_cc0 relative to repo root or MANAS_ASSET_DIR."""
    env_dir = os.environ.get("MANAS_ASSET_DIR")
    if env_dir:
        p = pathlib.Path(env_dir)
        if p.exists():
            return p
    here = pathlib.Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "assets" / "makehuman_cc0"
        if candidate.exists():
            return candidate
    raise FileNotFoundError("Could not locate assets/makehuman_cc0 directory")


@dataclass
class ManasAssets:
    base_verts: np.ndarray  # (19158, 3) float32 in MakeHuman decimeters
    base_uvs: np.ndarray  # (21334, 2) float32 OBJ UV space
    groups: Dict[str, Dict[str, np.ndarray]]  # body, helper_tights, helper_skirt, helper_hair, helper_l_eye, helper_r_eye
    rig_bones: List[dict]  # 53 topologically ordered bones
    bone_name_to_idx: Dict[str, int]
    joints: np.ndarray  # (19158, 4) uint8
    weights: np.ndarray  # (19158, 4) float32
    targets: Dict[str, Tuple[np.ndarray, np.ndarray]]  # key -> (indices uint16, deltas float32)


_CACHE: ManasAssets | None = None


def load_assets() -> ManasAssets:
    global _CACHE
    if _CACHE is not None:
        return _CACHE

    asset_dir = resolve_asset_dir()

    mesh_npz = np.load(asset_dir / "base_mesh.npz")
    base_verts = mesh_npz["verts"].astype(np.float32)
    base_uvs = mesh_npz["uvs"].astype(np.float32)

    groups: Dict[str, Dict[str, np.ndarray]] = {}
    for key in ["body", "helper_tights", "helper_skirt", "helper_hair", "helper_l_eye", "helper_r_eye"]:
        groups[key] = {
            "verts": mesh_npz[f"{key}_verts"].astype(np.int32),
            "tris_v": mesh_npz[f"{key}_tris_v"].astype(np.int32),
            "tris_vt": mesh_npz[f"{key}_tris_vt"].astype(np.int32),
        }

    rig_json = json.loads((asset_dir / "rig_game_engine.json").read_text(encoding="utf-8"))
    rig_bones = rig_json["bones"]
    bone_name_to_idx = {b["name"]: b["index"] for b in rig_bones}

    weights_npz = np.load(asset_dir / "weights_game_engine.npz")
    joints = weights_npz["joints"].astype(np.uint8)
    weights = weights_npz["weights"].astype(np.float32)

    targets_index = json.loads((asset_dir / "targets_index.json").read_text(encoding="utf-8"))
    targets_npz = np.load(asset_dir / "targets_pack.npz")
    targets: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}
    for item in targets_index:
        k = item["key"]
        targets[k] = (
            targets_npz[f"{k}__i"].astype(np.int32),
            targets_npz[f"{k}__d"].astype(np.float32),
        )

    _CACHE = ManasAssets(
        base_verts=base_verts,
        base_uvs=base_uvs,
        groups=groups,
        rig_bones=rig_bones,
        bone_name_to_idx=bone_name_to_idx,
        joints=joints,
        weights=weights,
        targets=targets,
    )
    return _CACHE
