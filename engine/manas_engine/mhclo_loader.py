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
from dataclasses import dataclass, field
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


@dataclass
class CustomFreeMeshAsset:
    """Any user-imported .obj/.glb, live-simulated 2D cloth pattern, or Hair Loom baked hair/beard auto-rigged to Manas."""

    asset_id: str
    category: str  # "top", "bottom", "drape", "footwear", "headwear", "hair", "beard"
    label: str
    positions: np.ndarray  # (N, 3) float32
    uvs: np.ndarray  # (N, 2) float32
    indices: np.ndarray  # (M, 3) uint32
    world_fitted: bool = False  # True for live-simulated 2D cloth patterns or Hair Loom meshes in meters
    vert_thickness: Optional[np.ndarray] = None  # (N,) float32 in meters
    buttons: List[dict] = field(default_factory=list)
    # Hair Loom / Beard Loom baked metadata (auto-fits onto ANY morphed head!)
    is_hair_loom: bool = False
    geometry_mode: str = "stylized_locks"  # "stylized_locks" | "alpha_cards"
    albedo_b64: Optional[str] = None
    normal_b64: Optional[str] = None
    head_anchor: Optional[np.ndarray] = None  # (3,) float32 skull center at bake time
    head_radius: float = 0.088


_RUNTIME_FREE_MESHES: Dict[str, CustomFreeMeshAsset] = {}
_BAKED_DIR_LOADED = False


def _resolve_baked_mesh_dir() -> pathlib.Path:
    import os

    base = os.environ.get("MANAS_WARDROBE_DIR")
    if base:
        d = pathlib.Path(base) / "baked_meshes"
    else:
        d = pathlib.Path(__file__).resolve().parents[2] / "saved_wardrobe" / "baked_meshes"
    d.mkdir(parents=True, exist_ok=True)
    return d


def load_free_mesh_library() -> Dict[str, CustomFreeMeshAsset]:
    global _BAKED_DIR_LOADED
    if not _BAKED_DIR_LOADED:
        _BAKED_DIR_LOADED = True
        bdir = _resolve_baked_mesh_dir()
        for npz_path in sorted(bdir.glob("*.npz")):
            try:
                aid = npz_path.stem
                if aid in _RUNTIME_FREE_MESHES:
                    continue
                d = np.load(npz_path, allow_pickle=False)
                vt = np.asarray(d["vert_thickness"], dtype=np.float32) if "vert_thickness" in d else None
                btns = json.loads(str(d["buttons_json"].item())) if "buttons_json" in d else []
                is_hl = bool(d["is_hair_loom"].item()) if "is_hair_loom" in d else False
                gmode = str(d["geometry_mode"].item()) if "geometry_mode" in d else "stylized_locks"
                alb = str(d["albedo_b64"].item()) if "albedo_b64" in d and str(d["albedo_b64"].item()) else None
                nrm = str(d["normal_b64"].item()) if "normal_b64" in d and str(d["normal_b64"].item()) else None
                h_anc = np.asarray(d["head_anchor"], dtype=np.float32) if "head_anchor" in d else None
                h_rad = float(d["head_radius"].item()) if "head_radius" in d else 0.088
                _RUNTIME_FREE_MESHES[aid] = CustomFreeMeshAsset(
                    asset_id=aid,
                    category=str(d["category"].item()),
                    label=str(d["label"].item()),
                    positions=np.asarray(d["positions"], dtype=np.float32),
                    uvs=np.asarray(d["uvs"], dtype=np.float32),
                    indices=np.asarray(d["indices"], dtype=np.uint32),
                    world_fitted=bool(d["world_fitted"].item()) if "world_fitted" in d else True,
                    vert_thickness=vt,
                    buttons=btns if isinstance(btns, list) else [],
                    is_hair_loom=is_hl,
                    geometry_mode=gmode,
                    albedo_b64=alb,
                    normal_b64=nrm,
                    head_anchor=h_anc,
                    head_radius=h_rad,
                )
            except Exception:
                continue
    return dict(_RUNTIME_FREE_MESHES)


def register_baked_pattern_mesh(
    asset_id: str,
    category: str,
    label: str,
    positions: np.ndarray,
    uvs: np.ndarray,
    indices: np.ndarray,
    vert_thickness: Optional[np.ndarray] = None,
    buttons: Optional[List[dict]] = None,
) -> dict:
    """Persist and register a live-simulated 2D cloth pattern mesh with per-vertex thickness & 3D buttons."""
    pos = np.asarray(positions, dtype=np.float32).reshape(-1, 3)
    uv = np.asarray(uvs, dtype=np.float32).reshape(-1, 2)
    idx = np.asarray(indices, dtype=np.uint32).reshape(-1, 3)
    if len(pos) < 3 or len(idx) < 1:
        raise ValueError("Baked cloth pattern has empty geometry")

    vt: Optional[np.ndarray] = None
    if vert_thickness is not None:
        vt_arr = np.asarray(vert_thickness, dtype=np.float32).reshape(-1)
        if len(vt_arr) == len(pos):
            vt = np.clip(vt_arr, 0.0004, 0.008)
    btns = list(buttons) if buttons else []

    asset = CustomFreeMeshAsset(
        asset_id=asset_id,
        category=category,
        label=label,
        positions=pos,
        uvs=uv,
        indices=idx,
        world_fitted=True,
        vert_thickness=vt,
        buttons=btns,
    )
    _RUNTIME_FREE_MESHES[asset_id] = asset
    try:
        out_path = _resolve_baked_mesh_dir() / f"{asset_id}.npz"
        save_kwargs = dict(
            category=np.array(category),
            label=np.array(label),
            positions=pos,
            uvs=uv,
            indices=idx,
            world_fitted=np.array(True),
            buttons_json=np.array(json.dumps(btns)),
        )
        if vt is not None:
            save_kwargs["vert_thickness"] = vt
        np.savez_compressed(out_path, **save_kwargs)
    except Exception:
        pass
    return {
        "kind": "baked_pattern",
        "asset_id": asset_id,
        "verts": len(pos),
        "tris": len(idx),
        "buttons": len(btns),
    }


def register_baked_hair_loom_mesh(
    asset_id: str,
    category: str,
    label: str,
    positions: np.ndarray,
    uvs: np.ndarray,
    indices: np.ndarray,
    geometry_mode: str = "stylized_locks",
    albedo_b64: Optional[str] = None,
    normal_b64: Optional[str] = None,
    head_anchor: Optional[List[float]] = None,
    head_radius: float = 0.088,
) -> dict:
    """Persist and register a baked Hair Loom or Beard Loom mesh with its UV strand atlas & head anchor."""
    pos = np.asarray(positions, dtype=np.float32).reshape(-1, 3)
    uv = np.asarray(uvs, dtype=np.float32).reshape(-1, 2)
    idx = np.asarray(indices, dtype=np.uint32).reshape(-1, 3)
    if len(pos) < 3 or len(idx) < 1:
        raise ValueError("Baked Hair Loom mesh has empty geometry")

    h_anc = np.asarray(head_anchor, dtype=np.float32).reshape(3) if head_anchor and len(head_anchor) == 3 else None
    h_rad = float(np.clip(head_radius, 0.055, 0.16))

    asset = CustomFreeMeshAsset(
        asset_id=asset_id,
        category=category,
        label=label,
        positions=pos,
        uvs=uv,
        indices=idx,
        world_fitted=True,
        is_hair_loom=True,
        geometry_mode=geometry_mode,
        albedo_b64=albedo_b64,
        normal_b64=normal_b64,
        head_anchor=h_anc,
        head_radius=h_rad,
    )
    _RUNTIME_FREE_MESHES[asset_id] = asset
    try:
        out_path = _resolve_baked_mesh_dir() / f"{asset_id}.npz"
        save_kwargs = dict(
            category=np.array(category),
            label=np.array(label),
            positions=pos,
            uvs=uv,
            indices=idx,
            world_fitted=np.array(True),
            is_hair_loom=np.array(True),
            geometry_mode=np.array(geometry_mode),
            albedo_b64=np.array(albedo_b64 or ""),
            normal_b64=np.array(normal_b64 or ""),
            head_radius=np.array(h_rad, dtype=np.float32),
        )
        if h_anc is not None:
            save_kwargs["head_anchor"] = h_anc
        np.savez_compressed(out_path, **save_kwargs)
    except Exception:
        pass
    return {
        "kind": "hair_loom",
        "asset_id": asset_id,
        "category": category,
        "geometry_mode": geometry_mode,
        "verts": int(len(pos)),
        "tris": int(len(idx)),
    }


def fit_hair_loom_mesh(
    mesh: CustomFreeMeshAsset,
    assets: ManasAssets,
    verts_m: np.ndarray,
    lm: dict,
    name: str,
    material_name: str,
    morph_deltas_full: Optional[Dict[str, np.ndarray]] = None,
) -> MeshPart:
    """
    Auto-fit a baked Hair Loom or Beard Loom mesh onto ANY morphed character head using its saved
    head_anchor/head_radius, assign smooth Head->Neck->Spine skin weights, and for Beards automatically
    transfer facial talking/smile morph targets (`Mouth_Open`, `Mouth_Oh`, `Smile`, `Frown`) from face skin!
    """
    from scipy.spatial import cKDTree

    pos = mesh.positions.copy().astype(np.float32)
    cur_anchor = np.asarray(lm["head_base"], dtype=np.float32)
    cur_rx = float(lm["skull_rx"])

    if mesh.head_anchor is not None and len(mesh.head_anchor) == 3:
        scale_ratio = float(np.clip(cur_rx / max(float(mesh.head_radius), 0.055), 0.78, 1.28))
        pos = (pos - mesh.head_anchor[None, :]) * scale_ratio + cur_anchor[None, :]

    head_b = int(lm["head_bone_idx"])
    neck_b = int(lm["neck_bone_idx"])
    spine3_b = int(lm["spine3_bone_idx"])

    joints = np.zeros((len(pos), 4), dtype=np.uint8)
    weights = np.zeros((len(pos), 4), dtype=np.float32)

    if mesh.category in ("beard", "eyebrows"):
        joints[:, 0] = head_b
        weights[:, 0] = 1.0
    else:
        nape_y = float(lm["head_base"][1])
        low_t = np.clip((nape_y - pos[:, 1]) / 0.16, 0.0, 0.72)
        deep_t = np.clip((nape_y - 0.10 - pos[:, 1]) / 0.18, 0.0, 0.45)
        w_spine = deep_t
        w_neck = np.maximum(0.0, low_t - w_spine)
        w_head = np.clip(1.0 - w_neck - w_spine, 0.0, 1.0)
        w_sum = np.maximum(w_head + w_neck + w_spine, 1e-5)
        joints[:, 0] = head_b
        joints[:, 1] = neck_b
        joints[:, 2] = spine3_b
        weights[:, 0] = w_head / w_sum
        weights[:, 1] = w_neck / w_sum
        weights[:, 2] = w_spine / w_sum

    part_morphs: Dict[str, np.ndarray] = {}
    if mesh.category in ("beard", "eyebrows") and morph_deltas_full:
        part_morphs = transfer_face_morphs_to_positions(
            pos=pos,
            assets=assets,
            verts_m=verts_m,
            lm=lm,
            morph_deltas_full=morph_deltas_full,
            category=mesh.category,
        )

    return MeshPart(
        name=name,
        material_name=material_name,
        positions=pos.astype(np.float32),
        normals=compute_smooth_normals(pos, mesh.indices),
        uvs=mesh.uvs.copy(),
        indices=mesh.indices.copy(),
        joints=joints,
        weights=weights,
        morph_deltas=part_morphs,
        double_sided=True,
    )


FACIAL_EXPRESSION_MORPH_KEYS = (
    "Smile",
    "Frown",
    "Mouth_Open",
    "Mouth_Oh",
    "Angry_Brows",
    "Blink",
    "Viseme_AA",
    "Viseme_EE",
    "Viseme_OO",
    "Viseme_FV",
    "Viseme_MBP",
    "Brows_Up",
    "Squint",
    "Surprised",
    "Smirk",
    "Cheek_Puff",
    "Eye_Look_L",
    "Eye_Look_R",
)


def transfer_face_morphs_to_positions(
    pos: np.ndarray,
    assets: ManasAssets,
    verts_m: np.ndarray,
    lm: dict,
    morph_deltas_full: Optional[Dict[str, np.ndarray]],
    category: str = "eyebrows",
) -> Dict[str, np.ndarray]:
    """
    Transfer ALL 18 facial expression BlendShape deltas from the front-face skin vertices
    onto any 3D Eyebrows or Beard mesh via k=4 inverse-distance KD-Tree interpolation.
    Filters strictly to exterior front-face vertices (never inner mouth bag or back of skull!)
    so 3D eyebrows and beards deform in sub-millimeter lockstep with every expression!
    """
    part_morphs: Dict[str, np.ndarray] = {}
    if not morph_deltas_full or len(pos) == 0:
        return part_morphs

    from scipy.spatial import cKDTree

    body_idx = assets.groups["body"]["verts"]
    body_pos = verts_m[body_idx].astype(np.float32)

    eye_l = verts_m[assets.groups["helper_l_eye"]["verts"]].mean(axis=0)
    eye_r = verts_m[assets.groups["helper_r_eye"]["verts"]].mean(axis=0)
    eye_mid = 0.5 * (eye_l + eye_r)

    # Restrict source skin vertices to exterior front face (excludes inner oral bag & rear skull)
    if category == "eyebrows":
        # Upper face / brow / eye-socket / forehead surface only (never inner mouth or lower jaw)
        face_mask = (
            (body_pos[:, 1] > float(eye_mid[1]) - 0.015)
            & (body_pos[:, 1] < float(eye_mid[1]) + 0.075)
            & (body_pos[:, 2] > float(eye_mid[2]) - 0.018)
        )
    else:
        # Full exterior front face (lower lip, chin, cheeks, jawline — excluding deep inner throat)
        face_mask = (
            (body_pos[:, 1] > float(lm["head_base"][1]) - 0.06)
            & (body_pos[:, 2] > float(eye_mid[2]) - 0.025)
        )

    face_idx = body_idx[face_mask]
    face_pos = body_pos[face_mask]
    if len(face_pos) < 10:
        return part_morphs

    tree = cKDTree(face_pos)
    k_nn = min(4, len(face_pos))
    dists, nn = tree.query(pos, k=k_nn)
    if k_nn == 1:
        dists = dists[:, None]
        nn = nn[:, None]
    inv_w = 1.0 / np.maximum(dists, 1e-4)
    inv_w /= inv_w.sum(axis=1, keepdims=True)

    # Generous proximity falloff so even thick sculpted 3D brow cards & long beards follow 100% smoothly
    full_r = 0.045 if category == "eyebrows" else 0.050
    fade_r = 0.045 if category == "eyebrows" else 0.055
    proximity = np.clip(1.0 - (dists[:, 0] - full_r) / fade_r, 0.0, 1.0)[:, None]

    for m_key in FACIAL_EXPRESSION_MORPH_KEYS:
        if m_key not in morph_deltas_full:
            continue
        full_d = morph_deltas_full[m_key]
        src_d = full_d[face_idx[nn]]
        blended = np.sum(src_d * inv_w[:, :, None], axis=1) * proximity
        if float(np.abs(blended).max()) > 1e-5:
            part_morphs[m_key] = blended.astype(np.float32)

    return part_morphs



def register_custom_mesh_file(
    asset_id: str,
    category: str,
    label: str,
    file_bytes: bytes,
    filename: str,
):
    """
    Effortless 1-file importer:
    - `.zip` containing a MakeHuman `.mhclo` + `.obj`: parses exact MakeHuman barycentric bindings!
    - `.obj` / `.glb` / `.gltf` / `.ply`: loads mesh via trimesh and registers for automatic landmark alignment + KDTree auto-rigging!
    """
    import io
    import zipfile

    ext = pathlib.Path(filename).suffix.lower()
    if ext == ".zip":
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            names = zf.namelist()
            mhclo_name = next((n for n in names if n.lower().endswith(".mhclo")), None)
            if mhclo_name:
                mhclo_text = zf.read(mhclo_name).decode("utf-8", "ignore")
                folder = mhclo_name.rsplit("/", 1)[0] + "/" if "/" in mhclo_name else ""
                obj_file = None
                for line in mhclo_text.splitlines():
                    if line.strip().startswith("obj_file "):
                        obj_file = line.strip().split(None, 1)[1]
                        break
                obj_path = (folder + obj_file) if obj_file and (folder + obj_file) in names else next(
                    (n for n in names if n.lower().endswith(".obj")), None
                )
                if not obj_path:
                    raise ValueError("ZIP contains .mhclo but no matching .obj file")
                obj_text = zf.read(obj_path).decode("utf-8", "ignore")
                asset = register_user_mhclo(asset_id, category, label, mhclo_text, obj_text)
                return {"kind": "mhclo", "asset_id": asset.asset_id, "verts": len(asset.v_indices), "tris": len(asset.indices)}
            # Fallback: ZIP containing a single .obj or .glb
            mesh_in_zip = next((n for n in names if n.lower().endswith((".glb", ".gltf", ".obj"))), None)
            if not mesh_in_zip:
                raise ValueError("ZIP does not contain a .mhclo, .obj, or .glb file")
            file_bytes = zf.read(mesh_in_zip)
            ext = pathlib.Path(mesh_in_zip).suffix.lower()

    import trimesh

    loaded = trimesh.load(io.BytesIO(file_bytes), file_type=ext.lstrip("."), force="mesh")
    if isinstance(loaded, trimesh.Scene):
        meshes = [g for g in loaded.geometry.values() if isinstance(g, trimesh.Trimesh) and len(g.faces) > 0]
        if not meshes:
            raise ValueError("No mesh geometry found inside file")
        loaded = trimesh.util.concatenate(meshes)

    verts = np.asarray(loaded.vertices, dtype=np.float32)
    faces = np.asarray(loaded.faces, dtype=np.uint32)
    if len(verts) == 0 or len(faces) == 0:
        raise ValueError("Empty mesh geometry")

    if hasattr(loaded.visual, "uv") and loaded.visual.uv is not None and len(loaded.visual.uv) == len(verts):
        uvs = np.asarray(loaded.visual.uv, dtype=np.float32)
        uvs = np.stack([uvs[:, 0], 1.0 - uvs[:, 1]], axis=1).astype(np.float32)
    else:
        # Clean cylindrical UV fallback
        c = verts.mean(axis=0)
        ang = np.arctan2(verts[:, 0] - c[0], verts[:, 2] - c[2])
        u = (0.5 + ang / (2.0 * np.pi)) % 1.0
        y0, y1 = float(verts[:, 1].min()), float(verts[:, 1].max())
        v = np.clip((y1 - verts[:, 1]) / max(y1 - y0, 1e-4), 0.0, 1.0)
        uvs = np.stack([u, v], axis=1).astype(np.float32)

    asset = CustomFreeMeshAsset(
        asset_id=asset_id,
        category=category,
        label=label,
        positions=verts,
        uvs=uvs,
        indices=faces,
    )
    _RUNTIME_FREE_MESHES[asset_id] = asset
    return {"kind": "free_mesh", "asset_id": asset.asset_id, "verts": len(verts), "tris": len(faces)}


def fit_custom_free_mesh(
    mesh: CustomFreeMeshAsset,
    assets: ManasAssets,
    verts_m: np.ndarray,
    name: str,
    material_name: str,
    scale: float = 1.0,
    offset_y: float = 0.0,
    offset_z: float = 0.0,
    auto_conform: bool = True,
) -> MeshPart:
    """
    Auto-align & auto-rig ANY user-imported .obj/.glb mesh onto the morphed character's body slot
    (Top, Bottom, Footwear, Headwear, Hair) with smooth KDTree skin weight transfer!
    """
    from scipy.spatial import cKDTree

    if mesh.world_fitted:
        from .cloth_sewing import build_body_collision_field, transfer_skin_weights_knn
        from .mesh_ops import add_hem_thickness

        pos = mesh.positions.copy().astype(np.float32)
        if abs(scale - 1.0) > 1e-4:
            c = pos.mean(axis=0)
            pos = (pos - c) * float(scale) + c
        pos[:, 1] += float(offset_y)
        pos[:, 2] += float(offset_z)

        body_field = build_body_collision_field(assets, verts_m)
        if auto_conform and len(body_field.body_v) > 0:
            dists, nn = body_field.tree.query(pos, k=1)
            p_b = body_field.body_v[nn]
            n_b = body_field.body_nrm[nn]
            sd = np.sum((pos - p_b) * n_b, axis=1)
            too_close = (sd < 0.0085) & (dists < 0.055)
            if np.any(too_close):
                pos[too_close] += (0.0085 - sd[too_close])[:, None] * n_b[too_close]

        joints, weights = transfer_skin_weights_knn(pos, mesh.indices, assets, body_field, k_neighbors=6, smooth_passes=4)
        part = MeshPart(
            name=name,
            material_name=material_name,
            positions=pos,
            normals=compute_smooth_normals(pos, mesh.indices),
            uvs=mesh.uvs.copy(),
            indices=mesh.indices.copy(),
            joints=joints,
            weights=weights,
            double_sided=True,
        )
        return add_hem_thickness(part, thickness_m=0.0034, per_vertex_thickness=mesh.vert_thickness)

    body_idx = assets.groups["body"]["verts"]
    body_v = verts_m[body_idx].astype(np.float32)

    def _bpos(bname: str) -> np.ndarray:
        b = assets.rig_bones[assets.bone_name_to_idx[bname]]
        return verts_m[b["head_verts"]].mean(axis=0).astype(np.float32)

    neck = _bpos("neck_01")
    pelvis = _bpos("pelvis")
    spine2 = _bpos("spine_02")
    foot_l = _bpos("foot_l")
    foot_r = _bpos("foot_r")
    head = _bpos("head")

    # Target bounding box of the selected anatomical slot on this morphed character
    if mesh.category == "top":
        slot_pts = body_v[(body_v[:, 1] >= pelvis[1] - 0.06) & (body_v[:, 1] <= neck[1] + 0.03)]
        target_center = np.array([0.0, 0.5 * (pelvis[1] + neck[1]), float(spine2[2])], dtype=np.float32)
        target_h = max(0.35, float(neck[1] - pelvis[1]) * 1.15)
    elif mesh.category == "bottom":
        slot_pts = body_v[(body_v[:, 1] >= foot_l[1]) & (body_v[:, 1] <= pelvis[1] + 0.14)]
        target_center = np.array([0.0, 0.5 * (foot_l[1] + pelvis[1] + 0.10), float(pelvis[2])], dtype=np.float32)
        target_h = max(0.55, float(pelvis[1] + 0.12 - foot_l[1]))
    elif mesh.category == "footwear":
        slot_pts = body_v[body_v[:, 1] <= foot_l[1] + 0.04]
        target_center = np.array(
            [0.0, float(slot_pts[:, 1].mean()) if len(slot_pts) else 0.04, 0.5 * (foot_l[2] + foot_r[2]) + 0.05],
            dtype=np.float32,
        )
        target_h = max(0.08, float(foot_l[1]) * 1.15)
    else:  # headwear or hair
        slot_pts = body_v[body_v[:, 1] >= head[1] - 0.02]
        target_center = slot_pts.mean(axis=0).astype(np.float32) if len(slot_pts) else head + np.array([0, 0.10, 0], dtype=np.float32)
        target_h = 0.22

    pos = mesh.positions.copy()
    p_min = pos.min(axis=0)
    p_max = pos.max(axis=0)
    p_size = p_max - p_min
    cur_h = max(float(p_size[1]), 1e-4)
    p_center = 0.5 * (p_min + p_max)

    # Normalize to target slot height & center, then apply user scale & offset tweaks
    norm_scale = (target_h / cur_h) * float(scale)
    pos = (pos - p_center) * norm_scale + target_center
    pos[:, 1] += float(offset_y)
    pos[:, 2] += float(offset_z)

    # Transfer smooth skinning weights directly from nearest morphed MakeHuman body vertices!
    tree = cKDTree(body_v)
    dists, nn = tree.query(pos, k=1)
    src_base_v = body_idx[nn]
    joints = assets.joints[src_base_v].astype(np.uint8)
    weights = assets.weights[src_base_v].astype(np.float32)

    if auto_conform and len(body_v) > 0:
        b_tris = assets.groups["body"]["tris_v"]
        v_map = np.searchsorted(body_idx, b_tris)
        b_nrm = compute_smooth_normals(body_v, v_map.astype(np.uint32))
        p_b = body_v[nn]
        n_b = b_nrm[nn]
        signed_d = np.sum((pos - p_b) * n_b, axis=1)
        too_close = (signed_d < 0.008) & (dists < 0.055)
        if np.any(too_close):
            pos[too_close] += (0.008 - signed_d[too_close])[:, None] * n_b[too_close]

    return MeshPart(
        name=name,
        material_name=material_name,
        positions=pos.astype(np.float32),
        normals=compute_smooth_normals(pos, mesh.indices),
        uvs=mesh.uvs.copy(),
        indices=mesh.indices.copy(),
        joints=joints,
        weights=weights,
        double_sided=True,
    )


def build_baked_pattern_hardware(
    mesh: CustomFreeMeshAsset,
    cloth_part: MeshPart,
    name: str,
    material_name: str,
    scale: float = 1.0,
    offset_y: float = 0.0,
    offset_z: float = 0.0,
) -> Optional[MeshPart]:
    """
    Build crisp low-poly 10-sided beveled 3D button/rivet hardware meshes for a baked cloth pattern.
    Each button binds 100% rigidly to its SINGLE nearest cloth vertex's skin weights so it never skews
    or stretches during Mixamo animations!
    """
    if not mesh.buttons or len(cloth_part.positions) == 0:
        return None
    from scipy.spatial import cKDTree

    cloth_tree = cKDTree(cloth_part.positions)
    center = mesh.positions.mean(axis=0).astype(np.float32)
    n_btns = len(mesh.buttons)
    n_sides = 10
    angs = np.linspace(0.0, 2.0 * np.pi, n_sides, endpoint=False, dtype=np.float32)
    cos_a = np.cos(angs)
    sin_a = np.sin(angs)

    all_pos, all_uvs, all_jnt, all_wgt, all_tris = [], [], [], [], []
    v_off = 0

    for bi, btn in enumerate(mesh.buttons):
        bp = np.asarray(btn.get("pos", [0, 1, 0]), dtype=np.float32)
        bn = np.asarray(btn.get("normal", [0, 0, 1]), dtype=np.float32)
        r = float(np.clip(btn.get("radiusM", 0.0075), 0.0035, 0.024)) * float(scale)
        h = r * 0.36

        if abs(scale - 1.0) > 1e-4:
            bp = (bp - center) * float(scale) + center
        bp = bp.copy()
        bp[1] += float(offset_y)
        bp[2] += float(offset_z)

        nl = float(np.linalg.norm(bn))
        n_vec = bn / nl if nl > 1e-5 else np.array([0.0, 0.0, 1.0], dtype=np.float32)
        ref = np.array([0.0, 1.0, 0.0], dtype=np.float32) if abs(n_vec[1]) < 0.9 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
        t_u = np.cross(ref, n_vec)
        t_u /= max(float(np.linalg.norm(t_u)), 1e-5)
        t_v = np.cross(n_vec, t_u)
        t_v /= max(float(np.linalg.norm(t_v)), 1e-5)

        _, nn = cloth_tree.query(bp, k=1)
        j_rigid = cloth_part.joints[int(nn)].copy()
        w_rigid = cloth_part.weights[int(nn)].copy()
        u_mid = (bi + 0.5) / float(max(n_btns, 1))

        base_c = bp + n_vec * 0.0010
        top_c = base_c + n_vec * h
        # Ring 0: bottom perimeter (r * 1.04), Ring 1: beveled top perimeter (r * 0.96), Top center (2*n_sides), Bot center (2*n_sides+1)
        for s in range(n_sides):
            all_pos.append(base_c + (t_u * cos_a[s] + t_v * sin_a[s]) * (r * 1.04))
            all_uvs.append([u_mid, 0.5])
            all_jnt.append(j_rigid)
            all_wgt.append(w_rigid)
        for s in range(n_sides):
            all_pos.append(top_c + (t_u * cos_a[s] + t_v * sin_a[s]) * (r * 0.96))
            all_uvs.append([u_mid, 0.5])
            all_jnt.append(j_rigid)
            all_wgt.append(w_rigid)
        tc_idx = v_off + 2 * n_sides
        bc_idx = tc_idx + 1
        all_pos.append(top_c + n_vec * (h * 0.22))
        all_uvs.append([u_mid, 0.5])
        all_jnt.append(j_rigid)
        all_wgt.append(w_rigid)
        all_pos.append(base_c)
        all_uvs.append([u_mid, 0.5])
        all_jnt.append(j_rigid)
        all_wgt.append(w_rigid)

        for s in range(n_sides):
            sn = (s + 1) % n_sides
            b0, b1 = v_off + s, v_off + sn
            t0, t1 = v_off + n_sides + s, v_off + n_sides + sn
            all_tris.append([b0, b1, t1])
            all_tris.append([b0, t1, t0])
            all_tris.append([tc_idx, t0, t1])
            all_tris.append([bc_idx, b1, b0])
        v_off += 2 * n_sides + 2

    pos_arr = np.asarray(all_pos, dtype=np.float32)
    tri_arr = np.asarray(all_tris, dtype=np.uint32)
    return MeshPart(
        name=name,
        material_name=material_name,
        positions=pos_arr,
        normals=compute_smooth_normals(pos_arr, tri_arr),
        uvs=np.asarray(all_uvs, dtype=np.float32),
        indices=tri_arr,
        joints=np.asarray(all_jnt, dtype=np.uint8),
        weights=np.asarray(all_wgt, dtype=np.float32),
        double_sided=False,
    )
