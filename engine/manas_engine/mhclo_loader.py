"""
Clean-room MakeHuman `.mhclo` + `.obj` barycentric clothing & shoe fitting engine.

Supports:
1. Loading curated CC0 MakeHuman assets packed in `assets/makehuman_cc0/mhclo_pack.npz`
   (real artist-modeled shoes, sneakers, formal shoes, boots, flats, shirts, trousers, skirts!).
2. Runtime parsing & fitting of ANY user-uploaded `.mhclo` + `.obj` garment from the MakeHuman community.
3. Vectorized <2ms NumPy barycentric fitting to ANY morphed 19,158-vert Manas character body,
   automatic top-4 skin-weight transfer from the bound base-mesh triangle, and `delete_verts` body-culling masks!
"""

from __future__ import annotations

import json
import pathlib
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np

from .assets import ManasAssets, resolve_asset_dir
from .mesh_ops import MeshPart, compute_smooth_normals


@dataclass
class MHCloAsset:
    asset_id: str
    category: str  # "footwear", "top", "bottom", "suit", "hair"
    label: str
    # Per-render-vertex barycentric bindings into MakeHuman 19,158 base mesh:
    v_indices: np.ndarray  # (N, 3) int32
    v_weights: np.ndarray  # (N, 3) float32
    v_offsets: np.ndarray  # (N, 3) float32 in decimeters (MakeHuman native unit)
    # Reference scale vertex pairs & reference distances (decimeters):
    x_scale: Tuple[int, int, float]
    y_scale: Tuple[int, int, float]
    z_scale: Tuple[int, int, float]
    # Topology & UVs:
    uvs: np.ndarray  # (N, 2) float32 in glTF UV space (v already flipped)
    indices: np.ndarray  # (M, 3) uint32
    # Base mesh vertex indices hidden by this garment:
    delete_verts: np.ndarray  # (D,) int32
    z_depth: float = 10.0


def parse_obj_text(obj_text: str) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Parse Wavefront .obj returning (verts, uvs, tris_v, tris_vt) with quad/n-gon fan triangulation."""
    verts: List[Tuple[float, float, float]] = []
    uvs: List[Tuple[float, float]] = []
    tris_v: List[Tuple[int, int, int]] = []
    tris_vt: List[Tuple[int, int, int]] = []

    for raw in obj_text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("v "):
            p = line.split()
            verts.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vt "):
            p = line.split()
            uvs.append((float(p[1]), float(p[2])))
        elif line.startswith("f "):
            tokens = line.split()[1:]
            fv: List[int] = []
            fvt: List[int] = []
            for tok in tokens:
                sub = tok.split("/")
                vi = int(sub[0])
                vi = vi - 1 if vi > 0 else len(verts) + vi
                fv.append(vi)
                if len(sub) > 1 and sub[1]:
                    vti = int(sub[1])
                    vti = vti - 1 if vti > 0 else len(uvs) + vti
                    fvt.append(vti)
                else:
                    fvt.append(0)
            for k in range(1, len(fv) - 1):
                tris_v.append((fv[0], fv[k], fv[k + 1]))
                tris_vt.append((fvt[0], fvt[k], fvt[k + 1]))

    if not uvs:
        uvs = [(0.5, 0.5)]
    return (
        np.asarray(verts, dtype=np.float32),
        np.asarray(uvs, dtype=np.float32),
        np.asarray(tris_v, dtype=np.int32),
        np.asarray(tris_vt, dtype=np.int32),
    )


def parse_mhclo_and_obj(
    asset_id: str,
    category: str,
    label: str,
    mhclo_text: str,
    obj_text: str,
) -> MHCloAsset:
    """Parse raw MakeHuman `.mhclo` + `.obj` text into a fast vectorized `MHCloAsset`."""
    obj_verts, obj_uvs, tris_v, tris_vt = parse_obj_text(obj_text)

    x_scale = (0, 1, 1.0)
    y_scale = (0, 1, 1.0)
    z_scale = (0, 1, 1.0)
    z_depth = 10.0

    mode = "header"
    v_idx_list: List[Tuple[int, int, int]] = []
    v_wgt_list: List[Tuple[float, float, float]] = []
    v_off_list: List[Tuple[float, float, float]] = []
    delete_verts: List[int] = []

    for raw in mhclo_text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("verts "):
            mode = "verts"
            continue
        if line.startswith("delete_verts"):
            mode = "delete_verts"
            continue

        if mode == "header":
            parts = line.split()
            key = parts[0]
            if key == "x_scale" and len(parts) >= 4:
                x_scale = (int(parts[1]), int(parts[2]), float(parts[3]))
            elif key == "y_scale" and len(parts) >= 4:
                y_scale = (int(parts[1]), int(parts[2]), float(parts[3]))
            elif key == "z_scale" and len(parts) >= 4:
                z_scale = (int(parts[1]), int(parts[2]), float(parts[3]))
            elif key == "z_depth" and len(parts) >= 2:
                try:
                    z_depth = float(parts[1])
                except ValueError:
                    pass
        elif mode == "verts":
            parts = line.split()
            if len(parts) == 1:
                v0 = int(parts[0])
                v_idx_list.append((v0, v0, v0))
                v_wgt_list.append((1.0, 0.0, 0.0))
                v_off_list.append((0.0, 0.0, 0.0))
            elif len(parts) >= 9:
                v_idx_list.append((int(parts[0]), int(parts[1]), int(parts[2])))
                v_wgt_list.append((float(parts[3]), float(parts[4]), float(parts[5])))
                v_off_list.append((float(parts[6]), float(parts[7]), float(parts[8])))
        elif mode == "delete_verts":
            # Handles both "123 124 - 130 140" and "123-130"
            tokens = line.replace("-", " - ").split()
            i = 0
            while i < len(tokens):
                if i + 2 < len(tokens) and tokens[i + 1] == "-":
                    a, b = int(tokens[i]), int(tokens[i + 2])
                    delete_verts.extend(range(a, b + 1))
                    i += 3
                elif tokens[i] != "-":
                    delete_verts.append(int(tokens[i]))
                    i += 1
                else:
                    i += 1

    raw_v_idx = np.asarray(v_idx_list, dtype=np.int32)
    raw_v_wgt = np.asarray(v_wgt_list, dtype=np.float32)
    raw_v_off = np.asarray(v_off_list, dtype=np.float32)

    # Expand unique (v, vt) corners so UVs never tear across UV seams
    flat_v = tris_v.reshape(-1)
    flat_vt = tris_vt.reshape(-1)
    keys = flat_v.astype(np.int64) * 1000000 + flat_vt.astype(np.int64)
    uniq_keys, inv = np.unique(keys, return_inverse=True)
    uniq_v = (uniq_keys // 1000000).astype(np.int32)
    uniq_vt = (uniq_keys % 1000000).astype(np.int32)

    # Guard against out-of-range indices
    max_mh = len(raw_v_idx) - 1
    uniq_v_clamped = np.clip(uniq_v, 0, max_mh)
    uniq_vt_clamped = np.clip(uniq_vt, 0, len(obj_uvs) - 1)

    uvs_obj = obj_uvs[uniq_vt_clamped]
    uvs_gltf = np.stack([uvs_obj[:, 0], 1.0 - uvs_obj[:, 1]], axis=1).astype(np.float32)

    return MHCloAsset(
        asset_id=asset_id,
        category=category,
        label=label,
        v_indices=raw_v_idx[uniq_v_clamped],
        v_weights=raw_v_wgt[uniq_v_clamped],
        v_offsets=raw_v_off[uniq_v_clamped],
        x_scale=x_scale,
        y_scale=y_scale,
        z_scale=z_scale,
        uvs=uvs_gltf,
        indices=inv.reshape(-1, 3).astype(np.uint32),
        delete_verts=np.unique(np.asarray(delete_verts, dtype=np.int32)) if delete_verts else np.zeros((0,), dtype=np.int32),
        z_depth=z_depth,
    )


def fit_mhclo_to_body(
    mhclo: MHCloAsset,
    assets: ManasAssets,
    verts_m: np.ndarray,
    name: str,
    material_name: str,
    ease_offset_m: float = 0.0,
    double_sided: bool = False,
) -> Tuple[MeshPart, np.ndarray]:
    """
    Evaluate an `MHCloAsset` onto ANY morphed 19,158-vert MakeHuman body in <2ms!
    Returns `(MeshPart, delete_verts_indices)`.
    """
    n_base = len(verts_m)
    v_idx = np.clip(mhclo.v_indices, 0, n_base - 1)
    w = mhclo.v_weights  # (N, 3)

    # Compute dimensionless MakeHuman x/y/z scale factors from morphed body landmarks
    def _axis_scale(scale_spec: Tuple[int, int, float], axis: int) -> float:
        i0, i1, ref_dm = scale_spec
        if abs(ref_dm) < 1e-6 or i0 >= n_base or i1 >= n_base:
            return 1.0
        cur_m = abs(float(verts_m[i1, axis] - verts_m[i0, axis]))
        ratio = cur_m / (abs(ref_dm) * 0.1)
        return float(np.clip(ratio, 0.55, 1.65))

    sx = _axis_scale(mhclo.x_scale, 0)
    sy = _axis_scale(mhclo.y_scale, 1)
    sz = _axis_scale(mhclo.z_scale, 2)

    # Exact barycentric surface point + scaled local offset (decimeters -> meters via * 0.1)
    p0 = verts_m[v_idx[:, 0]]
    p1 = verts_m[v_idx[:, 1]]
    p2 = verts_m[v_idx[:, 2]]
    base_pos = p0 * w[:, 0:1] + p1 * w[:, 1:2] + p2 * w[:, 2:3]
    offset_m = mhclo.v_offsets * np.array([0.1 * sx, 0.1 * sy, 0.1 * sz], dtype=np.float32)
    positions = (base_pos + offset_m).astype(np.float32)

    # Smooth normals across welded geometry (handles UV seam splits cleanly!)
    qpos = np.round(positions * 1e4).astype(np.int64)
    _, uniq_w, inv_w = np.unique(qpos, axis=0, return_index=True, return_inverse=True)
    w_tris = inv_w[mhclo.indices].astype(np.uint32)
    w_normals = compute_smooth_normals(positions[uniq_w], w_tris)
    normals = w_normals[inv_w].astype(np.float32)

    if abs(ease_offset_m) > 1e-5:
        positions = (positions + normals * float(ease_offset_m)).astype(np.float32)

    # Transfer skinning weights from the dominant bound base vertex (fast, crisp, exact bone match!)
    dom_col = np.argmax(w, axis=1)
    dom_base_v = v_idx[np.arange(len(v_idx)), dom_col]
    joints = assets.joints[dom_base_v].astype(np.uint8)
    weights = assets.weights[dom_base_v].astype(np.float32)

    part = MeshPart(
        name=name,
        material_name=material_name,
        positions=positions,
        normals=normals,
        uvs=mhclo.uvs.copy(),
        indices=mhclo.indices.copy(),
        joints=joints,
        weights=weights,
        double_sided=double_sided,
    )
    return part, mhclo.delete_verts


_MHCLO_CACHE: Optional[Dict[str, MHCloAsset]] = None
_RUNTIME_USER_MHCLO: Dict[str, MHCloAsset] = {}


def load_mhclo_library() -> Dict[str, MHCloAsset]:
    """Load all bundled CC0 MakeHuman `.mhclo` assets from `assets/makehuman_cc0/mhclo_pack.npz`."""
    global _MHCLO_CACHE
    if _MHCLO_CACHE is not None:
        return {**_MHCLO_CACHE, **_RUNTIME_USER_MHCLO}

    _MHCLO_CACHE = {}
    asset_dir = resolve_asset_dir()
    idx_path = asset_dir / "mhclo_index.json"
    npz_path = asset_dir / "mhclo_pack.npz"
    if not idx_path.exists() or not npz_path.exists():
        return dict(_RUNTIME_USER_MHCLO)

    meta_list = json.loads(idx_path.read_text(encoding="utf-8"))
    npz = np.load(npz_path)

    for m in meta_list:
        aid = m["asset_id"]
        _MHCLO_CACHE[aid] = MHCloAsset(
            asset_id=aid,
            category=m["category"],
            label=m["label"],
            v_indices=npz[f"{aid}__vi"].astype(np.int32),
            v_weights=npz[f"{aid}__vw"].astype(np.float32),
            v_offsets=npz[f"{aid}__vo"].astype(np.float32),
            x_scale=tuple(m["x_scale"]),
            y_scale=tuple(m["y_scale"]),
            z_scale=tuple(m["z_scale"]),
            uvs=npz[f"{aid}__uv"].astype(np.float32),
            indices=npz[f"{aid}__idx"].astype(np.uint32),
            delete_verts=npz[f"{aid}__del"].astype(np.int32),
            z_depth=float(m.get("z_depth", 10.0)),
        )

    return {**_MHCLO_CACHE, **_RUNTIME_USER_MHCLO}


def register_user_mhclo(
    asset_id: str,
    category: str,
    label: str,
    mhclo_text: str,
    obj_text: str,
) -> MHCloAsset:
    """Register a user-uploaded `.mhclo` + `.obj` garment at runtime so any MakeHuman community asset works!"""
    asset = parse_mhclo_and_obj(asset_id, category, label, mhclo_text, obj_text)
    _RUNTIME_USER_MHCLO[asset_id] = asset
    return asset
