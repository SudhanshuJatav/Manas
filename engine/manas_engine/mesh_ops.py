"""Mesh operations: UV-safe extraction, region-protected decimation (preserves fingers/feet/face!), subdivision, and merging."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set, Tuple

import numpy as np
from scipy.spatial import cKDTree

try:
    import fast_simplification
except ImportError:
    fast_simplification = None


@dataclass
class MeshPart:
    """Self-contained rigged mesh ready for Three.js preview or glTF 2.0 export."""

    name: str
    material_name: str
    positions: np.ndarray  # (N, 3) float32
    normals: np.ndarray  # (N, 3) float32
    uvs: np.ndarray  # (N, 2) float32 in glTF space (0,0 top-left)
    indices: np.ndarray  # (M, 3) uint32
    joints: np.ndarray  # (N, 4) uint8
    weights: np.ndarray  # (N, 4) float32
    morph_deltas: Dict[str, np.ndarray] = field(default_factory=dict)
    double_sided: bool = False


def compute_smooth_normals(positions: np.ndarray, indices: np.ndarray) -> np.ndarray:
    """Area-weighted smooth vertex normals."""
    normals = np.zeros_like(positions, dtype=np.float32)
    if len(indices) == 0:
        return normals
    v0 = positions[indices[:, 0]]
    v1 = positions[indices[:, 1]]
    v2 = positions[indices[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    np.add.at(normals, indices[:, 0], fn)
    np.add.at(normals, indices[:, 1], fn)
    np.add.at(normals, indices[:, 2], fn)
    lens = np.linalg.norm(normals, axis=1, keepdims=True)
    lens = np.where(lens < 1e-8, 1.0, lens)
    return (normals / lens).astype(np.float32)


def subdivide_mesh_part(part: MeshPart, smooth_alpha: float = 0.25) -> MeshPart:
    """
    1-to-4 midpoint triangle subdivision with gentle Laplacian smoothing so clothing
    garments (kurtas, sarees, dhotis, salwars) are silky-smooth and high-res!
    """
    if len(part.indices) == 0:
        return part

    pos = part.positions
    uvs = part.uvs
    jnt = part.joints
    wgt = part.weights
    tris = part.indices

    edge_map: Dict[Tuple[int, int], int] = {}
    new_pos = list(pos)
    new_uvs = list(uvs)
    new_jnt = list(jnt)
    new_wgt = list(wgt)
    new_morphs: Dict[str, List[np.ndarray]] = {k: list(v) for k, v in part.morph_deltas.items()}

    def midpoint(a: int, b: int) -> int:
        key = (a, b) if a < b else (b, a)
        existing = edge_map.get(key)
        if existing is not None:
            return existing
        idx = len(new_pos)
        edge_map[key] = idx
        new_pos.append(0.5 * (pos[a] + pos[b]))
        # Guard against UV wrap seam jump
        du = abs(float(uvs[a][0] - uvs[b][0]))
        if du > 0.45:
            new_uvs.append(uvs[a].copy())
        else:
            new_uvs.append(0.5 * (uvs[a] + uvs[b]))
        # Inherit dominant joint/weights smoothly
        new_jnt.append(jnt[a].copy())
        new_wgt.append(wgt[a].copy())
        for mk, mv in part.morph_deltas.items():
            new_morphs[mk].append(0.5 * (mv[a] + mv[b]))
        return idx

    out_tris = []
    for t in tris:
        a, b, c = int(t[0]), int(t[1]), int(t[2])
        ab = midpoint(a, b)
        bc = midpoint(b, c)
        ca = midpoint(c, a)
        out_tris.append([a, ab, ca])
        out_tris.append([ab, b, bc])
        out_tris.append([ca, bc, c])
        out_tris.append([ab, bc, ca])

    p_arr = np.asarray(new_pos, dtype=np.float32)
    t_arr = np.asarray(out_tris, dtype=np.uint32)

    # Gentle Taubin-style smoothing pass (preserves volume, removes faceted kinks!)
    if smooth_alpha > 1e-4 and len(p_arr) > 0:
        n = len(p_arr)
        nbr_sum = np.zeros_like(p_arr)
        nbr_cnt = np.zeros((n, 1), dtype=np.float32)
        for i0, i1 in ((0, 1), (1, 2), (2, 0)):
            a_i = t_arr[:, i0]
            b_i = t_arr[:, i1]
            np.add.at(nbr_sum, a_i, p_arr[b_i])
            np.add.at(nbr_cnt, a_i, 1.0)
            np.add.at(nbr_sum, b_i, p_arr[a_i])
            np.add.at(nbr_cnt, b_i, 1.0)
        avg = nbr_sum / np.maximum(nbr_cnt, 1.0)
        p_arr = p_arr + smooth_alpha * (avg - p_arr)

    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=p_arr.astype(np.float32),
        normals=compute_smooth_normals(p_arr, t_arr),
        uvs=np.asarray(new_uvs, dtype=np.float32),
        indices=t_arr,
        joints=np.asarray(new_jnt, dtype=np.uint8),
        weights=np.asarray(new_wgt, dtype=np.float32),
        morph_deltas={mk: np.asarray(mv, dtype=np.float32) for mk, mv in new_morphs.items()},
        double_sided=part.double_sided,
    )


def clip_mesh_by_scalar_field(
    part: MeshPart,
    vertex_scalars: np.ndarray,
    threshold: float = 0.0,
    keep_ge: bool = True,
) -> MeshPart:
    """
    Exact triangle-plane clipping along an arbitrary per-vertex scalar field `s(v)`.
    Keeps the region where `s(v) >= threshold` (if keep_ge=True) or `s(v) <= threshold`.
    Every triangle straddling the boundary is cleanly split right ON `s == threshold`,
    eliminating jagged sawtooth triangle edges at sleeves, necklines, and garment hems!
    """
    if len(part.indices) == 0 or len(part.positions) == 0:
        return part

    # Normalize so we always keep `val >= 0.0`
    vals = (vertex_scalars - threshold) if keep_ge else (threshold - vertex_scalars)
    vals = vals.astype(np.float64)

    pos = part.positions
    uvs = part.uvs
    jnt = part.joints
    wgt = part.weights
    tris = part.indices

    # Fast path: classify all triangles vectorized
    s0 = vals[tris[:, 0]]
    s1 = vals[tris[:, 1]]
    s2 = vals[tris[:, 2]]
    in0 = s0 >= -1e-7
    in1 = s1 >= -1e-7
    in2 = s2 >= -1e-7
    cnt = in0.astype(np.int32) + in1.astype(np.int32) + in2.astype(np.int32)

    if np.all(cnt == 3):
        return part
    if np.all(cnt == 0):
        return MeshPart(
            name=part.name,
            material_name=part.material_name,
            positions=np.zeros((0, 3), dtype=np.float32),
            normals=np.zeros((0, 3), dtype=np.float32),
            uvs=np.zeros((0, 2), dtype=np.float32),
            indices=np.zeros((0, 3), dtype=np.uint32),
            joints=np.zeros((0, 4), dtype=np.uint8),
            weights=np.zeros((0, 4), dtype=np.float32),
            morph_deltas={k: np.zeros((0, 3), dtype=np.float32) for k in part.morph_deltas},
            double_sided=part.double_sided,
        )

    new_pos = list(pos)
    new_uvs = list(uvs)
    new_jnt = list(jnt)
    new_wgt = list(wgt)
    new_morphs: Dict[str, List[np.ndarray]] = {k: list(v) for k, v in part.morph_deltas.items()}
    edge_cache: Dict[Tuple[int, int], int] = {}

    def split_edge(a: int, b: int) -> int:
        key = (a, b) if a < b else (b, a)
        hit = edge_cache.get(key)
        if hit is not None:
            return hit
        va, vb = vals[a], vals[b]
        denom = vb - va
        t = float(np.clip(-va / denom, 0.0, 1.0)) if abs(denom) > 1e-12 else 0.5
        idx = len(new_pos)
        edge_cache[key] = idx
        new_pos.append(((1.0 - t) * pos[a] + t * pos[b]).astype(np.float32))
        if abs(float(uvs[a][0] - uvs[b][0])) > 0.45:
            new_uvs.append(uvs[a].copy() if t < 0.5 else uvs[b].copy())
        else:
            new_uvs.append(((1.0 - t) * uvs[a] + t * uvs[b]).astype(np.float32))
        src = a if t < 0.5 else b
        new_jnt.append(jnt[src].copy())
        new_wgt.append(wgt[src].copy())
        for mk, mv in part.morph_deltas.items():
            new_morphs[mk].append(((1.0 - t) * mv[a] + t * mv[b]).astype(np.float32))
        return idx

    out_tris: List[List[int]] = []
    # Keep all fully-inside triangles directly
    keep_all = tris[cnt == 3]
    if len(keep_all) > 0:
        out_tris.extend(keep_all.tolist())

    # Process straddling triangles (cnt == 1 or cnt == 2)
    straddle_idx = np.where((cnt == 1) | (cnt == 2))[0]
    for ti in straddle_idx:
        v = [int(tris[ti, 0]), int(tris[ti, 1]), int(tris[ti, 2])]
        ins = [bool(in0[ti]), bool(in1[ti]), bool(in2[ti])]
        if cnt[ti] == 1:
            # Rotate so v[0] is the single inside vertex (preserves winding!)
            if ins[1]:
                v = [v[1], v[2], v[0]]
            elif ins[2]:
                v = [v[2], v[0], v[1]]
            p01 = split_edge(v[0], v[1])
            p02 = split_edge(v[0], v[2])
            if p01 != p02 and v[0] != p01 and v[0] != p02:
                out_tris.append([v[0], p01, p02])
        else:
            # cnt == 2: rotate so v[2] is the single outside vertex (preserves winding!)
            if not ins[0]:
                v = [v[1], v[2], v[0]]
            elif not ins[1]:
                v = [v[2], v[0], v[1]]
            p02 = split_edge(v[0], v[2])
            p12 = split_edge(v[1], v[2])
            if v[0] != v[1] and v[1] != p12 and v[0] != p12:
                out_tris.append([v[0], v[1], p12])
            if v[0] != p12 and p12 != p02 and v[0] != p02:
                out_tris.append([v[0], p12, p02])

    if not out_tris:
        return MeshPart(
            name=part.name,
            material_name=part.material_name,
            positions=np.zeros((0, 3), dtype=np.float32),
            normals=np.zeros((0, 3), dtype=np.float32),
            uvs=np.zeros((0, 2), dtype=np.float32),
            indices=np.zeros((0, 3), dtype=np.uint32),
            joints=np.zeros((0, 4), dtype=np.uint8),
            weights=np.zeros((0, 4), dtype=np.float32),
            morph_deltas={k: np.zeros((0, 3), dtype=np.float32) for k in part.morph_deltas},
            double_sided=part.double_sided,
        )

    p_all = np.asarray(new_pos, dtype=np.float32)
    uv_all = np.asarray(new_uvs, dtype=np.float32)
    j_all = np.asarray(new_jnt, dtype=np.uint8)
    w_all = np.asarray(new_wgt, dtype=np.float32)
    t_raw = np.asarray(out_tris, dtype=np.uint32)

    # Compact to only referenced vertices
    uniq, inv = np.unique(t_raw.reshape(-1), return_inverse=True)
    p_c = p_all[uniq]
    t_c = inv.reshape(-1, 3).astype(np.uint32)
    morph_c = {mk: np.asarray(mv, dtype=np.float32)[uniq] for mk, mv in new_morphs.items()}

    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=p_c,
        normals=compute_smooth_normals(p_c, t_c),
        uvs=uv_all[uniq],
        indices=t_c,
        joints=j_all[uniq],
        weights=w_all[uniq],
        morph_deltas=morph_c,
        double_sided=part.double_sided,
    )


def add_hem_thickness(
    part: MeshPart,
    thickness_m: float = 0.0045,
    per_vertex_thickness: Optional[np.ndarray] = None,
) -> MeshPart:
    """
    Extrude a crisp inward-turned tailored hem/cuff/collar rim along every open boundary edge
    so garments have real sewn fabric thickness instead of razor-thin paper edges!
    Supports per-vertex thickness arrays (0.5mm chiffon -> 6mm jacket/leather) and adds
    a 2-step rounded bevel rim when thickness >= 2.8mm.
    """
    has_pv = per_vertex_thickness is not None and len(per_vertex_thickness) == len(part.positions)
    if len(part.indices) == 0 or len(part.positions) == 0 or (not has_pv and thickness_m <= 1e-5):
        return part

    pos = part.positions
    tris = part.indices
    nrm = compute_smooth_normals(pos, tris)

    if has_pv:
        v_thick = np.clip(np.asarray(per_vertex_thickness, dtype=np.float32), 0.0004, 0.008)
    else:
        v_thick = np.full(len(pos), float(thickness_m), dtype=np.float32)

    # Weld geometrically close vertices (2mm) for accurate boundary edge detection across UV/center seams
    qpos = np.round(pos * 500.0).astype(np.int64)
    _, _, weld_inv = np.unique(qpos, axis=0, return_index=True, return_inverse=True)

    # Count undirected welded edges: boundary edges occur exactly once!
    e0 = np.stack([tris[:, 0], tris[:, 1]], axis=1)
    e1 = np.stack([tris[:, 1], tris[:, 2]], axis=1)
    e2 = np.stack([tris[:, 2], tris[:, 0]], axis=1)
    all_dir_edges = np.vstack([e0, e1, e2])
    w_edges = weld_inv[all_dir_edges]
    w_min = np.minimum(w_edges[:, 0], w_edges[:, 1])
    w_max = np.maximum(w_edges[:, 0], w_edges[:, 1])
    edge_keys = w_min.astype(np.int64) * 1000000 + w_max.astype(np.int64)

    uniq_k, counts = np.unique(edge_keys, return_counts=True)
    bnd_key_set = set(uniq_k[counts == 1].tolist())
    if not bnd_key_set:
        return part

    bnd_mask = np.array([k in bnd_key_set for k in edge_keys.tolist()], dtype=bool)
    bnd_edges = all_dir_edges[bnd_mask]
    if len(bnd_edges) == 0:
        return part

    # Create inward-offset rim vertices (plus optional mid-bevel ring for plush >=2.8mm rims!)
    bnd_verts = np.unique(bnd_edges.reshape(-1))
    use_bevel = bool(np.max(v_thick[bnd_verts]) >= 0.0028)
    n_orig = len(pos)
    vert_to_mid: Dict[int, int] = {}
    vert_to_inner: Dict[int, int] = {}

    extra_pos = []
    extra_uvs = []
    extra_jnt = []
    extra_wgt = []
    extra_morphs: Dict[str, List[np.ndarray]] = {k: [] for k in part.morph_deltas}

    next_idx = n_orig
    for vi in bnd_verts:
        v_idx = int(vi)
        t_val = float(v_thick[v_idx])
        if use_bevel:
            vert_to_mid[v_idx] = next_idx
            extra_pos.append(pos[v_idx] - nrm[v_idx] * (t_val * 0.48))
            extra_uvs.append(part.uvs[v_idx].copy())
            extra_jnt.append(part.joints[v_idx].copy())
            extra_wgt.append(part.weights[v_idx].copy())
            for mk, mv in part.morph_deltas.items():
                extra_morphs[mk].append(mv[v_idx].copy())
            next_idx += 1

        vert_to_inner[v_idx] = next_idx
        extra_pos.append(pos[v_idx] - nrm[v_idx] * t_val)
        extra_uvs.append(part.uvs[v_idx].copy())
        extra_jnt.append(part.joints[v_idx].copy())
        extra_wgt.append(part.weights[v_idx].copy())
        for mk, mv in part.morph_deltas.items():
            extra_morphs[mk].append(mv[v_idx].copy())
        next_idx += 1

    rim_tris = []
    for u, v in bnd_edges:
        u_i, v_i = int(u), int(v)
        ui = vert_to_inner[u_i]
        vi_in = vert_to_inner[v_i]
        if use_bevel:
            um = vert_to_mid[u_i]
            vm = vert_to_mid[v_i]
            rim_tris.append([u_i, vm, v_i])
            rim_tris.append([u_i, um, vm])
            rim_tris.append([um, vi_in, vm])
            rim_tris.append([um, ui, vi_in])
        else:
            rim_tris.append([u_i, vi_in, v_i])
            rim_tris.append([u_i, ui, vi_in])

    p_out = np.vstack([pos, np.asarray(extra_pos, dtype=np.float32)]).astype(np.float32)
    uv_out = np.vstack([part.uvs, np.asarray(extra_uvs, dtype=np.float32)]).astype(np.float32)
    j_out = np.vstack([part.joints, np.asarray(extra_jnt, dtype=np.uint8)]).astype(np.uint8)
    w_out = np.vstack([part.weights, np.asarray(extra_wgt, dtype=np.float32)]).astype(np.float32)
    t_out = np.vstack([tris, np.asarray(rim_tris, dtype=np.uint32)]).astype(np.uint32)
    m_out = {
        mk: np.vstack([mv, np.asarray(extra_morphs[mk], dtype=np.float32)]).astype(np.float32)
        for mk, mv in part.morph_deltas.items()
    }

    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=p_out,
        normals=compute_smooth_normals(p_out, t_out),
        uvs=uv_out,
        indices=t_out,
        joints=j_out,
        weights=w_out,
        morph_deltas=m_out,
        double_sided=part.double_sided,
    )


def convert_to_flat_faceted(part: MeshPart) -> MeshPart:
    """Split vertices per triangle with crisp flat-faceted normals (classic low-poly stylized look)."""
    tris = part.indices.reshape(-1)
    pos = part.positions[tris].copy()
    uvs = part.uvs[tris].copy()
    jnt = part.joints[tris].copy()
    wgt = part.weights[tris].copy()

    n_tris = len(part.indices)
    v0 = pos[0::3]
    v1 = pos[1::3]
    v2 = pos[2::3]
    fn = np.cross(v1 - v0, v2 - v0)
    lens = np.linalg.norm(fn, axis=1, keepdims=True)
    lens = np.where(lens < 1e-8, 1.0, lens)
    fn = (fn / lens).astype(np.float32)
    normals = np.repeat(fn, 3, axis=0)

    new_indices = np.arange(n_tris * 3, dtype=np.uint32).reshape(n_tris, 3)
    new_morphs = {k: v[tris].copy() for k, v in part.morph_deltas.items()}
    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=pos,
        normals=normals,
        uvs=uvs,
        indices=new_indices,
        joints=jnt,
        weights=wgt,
        morph_deltas=new_morphs,
        double_sided=part.double_sided,
    )


def extract_submesh_from_makehuman(
    name: str,
    material_name: str,
    all_verts: np.ndarray,
    all_uvs: np.ndarray,
    all_joints: np.ndarray,
    all_weights: np.ndarray,
    tris_v: np.ndarray,
    tris_vt: np.ndarray,
    face_mask: Optional[np.ndarray] = None,
    morph_deltas_full: Optional[Dict[str, np.ndarray]] = None,
    double_sided: bool = False,
) -> MeshPart:
    """Extract a UV-seam-correct submesh from MakeHuman's 19,158-vertex array."""
    if face_mask is not None:
        tris_v = tris_v[face_mask]
        tris_vt = tris_vt[face_mask]

    if len(tris_v) == 0:
        return MeshPart(
            name=name,
            material_name=material_name,
            positions=np.zeros((0, 3), dtype=np.float32),
            normals=np.zeros((0, 3), dtype=np.float32),
            uvs=np.zeros((0, 2), dtype=np.float32),
            indices=np.zeros((0, 3), dtype=np.uint32),
            joints=np.zeros((0, 4), dtype=np.uint8),
            weights=np.zeros((0, 4), dtype=np.float32),
            double_sided=double_sided,
        )

    flat_v = tris_v.reshape(-1)
    flat_vt = tris_vt.reshape(-1)
    keys = flat_v.astype(np.int64) * 100000 + flat_vt.astype(np.int64)
    uniq_keys, inv = np.unique(keys, return_inverse=True)
    uniq_v = (uniq_keys // 100000).astype(np.int32)
    uniq_vt = (uniq_keys % 100000).astype(np.int32)

    positions = all_verts[uniq_v].astype(np.float32)
    uvs_obj = all_uvs[uniq_vt].astype(np.float32)
    uvs = np.stack([uvs_obj[:, 0], 1.0 - uvs_obj[:, 1]], axis=1).astype(np.float32)
    joints = all_joints[uniq_v].astype(np.uint8)
    weights = all_weights[uniq_v].astype(np.float32)
    indices = inv.reshape(-1, 3).astype(np.uint32)

    welded_v, welded_inv = np.unique(flat_v, return_inverse=True)
    welded_pos = all_verts[welded_v].astype(np.float32)
    welded_tris = welded_inv.reshape(-1, 3).astype(np.uint32)
    welded_normals = compute_smooth_normals(welded_pos, welded_tris)
    v_to_welded = np.searchsorted(welded_v, uniq_v)
    normals = welded_normals[v_to_welded].astype(np.float32)

    morphs_sub: Dict[str, np.ndarray] = {}
    if morph_deltas_full:
        for mname, full_d in morph_deltas_full.items():
            morphs_sub[mname] = full_d[uniq_v].astype(np.float32)

    return MeshPart(
        name=name,
        material_name=material_name,
        positions=positions,
        normals=normals,
        uvs=uvs,
        indices=indices,
        joints=joints,
        weights=weights,
        morph_deltas=morphs_sub,
        double_sided=double_sided,
    )


def _extract_face_subset(part: MeshPart, tri_mask: np.ndarray, sub_name: str) -> MeshPart:
    sub_tris = part.indices[tri_mask]
    if len(sub_tris) == 0:
        return MeshPart(
            name=sub_name,
            material_name=part.material_name,
            positions=np.zeros((0, 3), dtype=np.float32),
            normals=np.zeros((0, 3), dtype=np.float32),
            uvs=np.zeros((0, 2), dtype=np.float32),
            indices=np.zeros((0, 3), dtype=np.uint32),
            joints=np.zeros((0, 4), dtype=np.uint8),
            weights=np.zeros((0, 4), dtype=np.float32),
            double_sided=part.double_sided,
        )
    uniq, inv = np.unique(sub_tris.reshape(-1), return_inverse=True)
    return MeshPart(
        name=sub_name,
        material_name=part.material_name,
        positions=part.positions[uniq].copy(),
        normals=part.normals[uniq].copy(),
        uvs=part.uvs[uniq].copy(),
        indices=inv.reshape(-1, 3).astype(np.uint32),
        joints=part.joints[uniq].copy(),
        weights=part.weights[uniq].copy(),
        morph_deltas={k: v[uniq].copy() for k, v in part.morph_deltas.items()},
        double_sided=part.double_sided,
    )


def simplify_mesh_part(
    part: MeshPart, target_tris: int, preserve_uv_seams: bool = True, aggressiveness: int = 5
) -> MeshPart:
    """Quadric decimation preserving skin weights, UVs, and runtime morph deltas."""
    cur_tris = len(part.indices)
    if fast_simplification is None or cur_tris <= target_tris or target_tris < 120:
        return part

    rounded = np.round(part.positions * 1e5).astype(np.int64)
    _, uniq_idx, inv = np.unique(rounded, axis=0, return_index=True, return_inverse=True)
    w_pos = part.positions[uniq_idx].astype(np.float32)
    w_tris = inv[part.indices].astype(np.int32)

    valid = (w_tris[:, 0] != w_tris[:, 1]) & (w_tris[:, 1] != w_tris[:, 2]) & (w_tris[:, 0] != w_tris[:, 2])
    w_tris = w_tris[valid]
    if len(w_tris) <= target_tris:
        return part

    reduction = float(np.clip(1.0 - (target_tris / float(len(w_tris))), 0.05, 0.88))
    new_pos, new_tris = fast_simplification.simplify(
        w_pos, w_tris, target_reduction=reduction, agg=aggressiveness
    )
    new_pos = np.asarray(new_pos, dtype=np.float32)
    new_tris = np.asarray(new_tris, dtype=np.uint32)

    if len(new_tris) == 0 or len(new_pos) == 0:
        return part

    tree_orig = cKDTree(part.positions)
    _, nn_idx = tree_orig.query(new_pos, k=1)

    new_joints = part.joints[nn_idx].astype(np.uint8)
    new_weights = part.weights[nn_idx].astype(np.float32)
    wsum = new_weights.sum(axis=1, keepdims=True)
    wsum = np.where(wsum < 1e-6, 1.0, wsum)
    new_weights = (new_weights / wsum).astype(np.float32)
    new_uvs = part.uvs[nn_idx].astype(np.float32)

    if preserve_uv_seams and len(new_tris) > 0:
        tri_u = new_uvs[new_tris, 0]
        seam_tri = (tri_u.max(axis=1) - tri_u.min(axis=1)) > 0.45
        if np.any(seam_tri):
            orig_centroids = part.positions[part.indices].mean(axis=1)
            tri_tree = cKDTree(orig_centroids)
            seam_ids = np.where(seam_tri)[0]
            seam_centroids = new_pos[new_tris[seam_ids]].mean(axis=1)
            _, orig_tri_nn = tri_tree.query(seam_centroids, k=1)

            extra_pos, extra_uvs, extra_jnt, extra_wgt = [], [], [], []
            extra_morphs: Dict[str, List[np.ndarray]] = {k: [] for k in part.morph_deltas}
            base_n = len(new_pos)

            for s_i, o_ti in zip(seam_ids, orig_tri_nn):
                o_tri = part.indices[o_ti]
                o_pos_tri = part.positions[o_tri]
                o_uv_tri = part.uvs[o_tri]
                for c in range(3):
                    vi = new_tris[s_i, c]
                    p = new_pos[vi]
                    d2 = np.sum((o_pos_tri - p) ** 2, axis=1)
                    best_c = int(np.argmin(d2))
                    extra_pos.append(p)
                    extra_uvs.append(o_uv_tri[best_c])
                    extra_jnt.append(new_joints[vi])
                    extra_wgt.append(new_weights[vi])
                    for mk, mv in part.morph_deltas.items():
                        extra_morphs[mk].append(mv[nn_idx[vi]])
                    new_tris[s_i, c] = base_n
                    base_n += 1

            new_pos = np.vstack([new_pos, np.asarray(extra_pos, dtype=np.float32)])
            new_uvs = np.vstack([new_uvs, np.asarray(extra_uvs, dtype=np.float32)])
            new_joints = np.vstack([new_joints, np.asarray(extra_jnt, dtype=np.uint8)])
            new_weights = np.vstack([new_weights, np.asarray(extra_wgt, dtype=np.float32)])
            new_morphs = {
                mk: np.vstack([mv[nn_idx], np.asarray(extra_morphs[mk], dtype=np.float32)]).astype(np.float32)
                for mk, mv in part.morph_deltas.items()
            }
        else:
            new_morphs = {mk: mv[nn_idx].astype(np.float32) for mk, mv in part.morph_deltas.items()}
    else:
        new_morphs = {mk: mv[nn_idx].astype(np.float32) for mk, mv in part.morph_deltas.items()}

    return MeshPart(
        name=part.name,
        material_name=part.material_name,
        positions=new_pos,
        normals=compute_smooth_normals(new_pos, new_tris),
        uvs=new_uvs,
        indices=new_tris,
        joints=new_joints,
        weights=new_weights,
        morph_deltas=new_morphs,
        double_sided=part.double_sided,
    )


def simplify_body_preserving_extremities(
    body_part: MeshPart,
    bone_name_to_idx: Dict[str, int],
    style_mode: str,
) -> MeshPart:
    """
    CRITICAL FIX: Never crush hands/fingers, feet, or facial features!
    - Semi-Realistic Mid-Poly & High Detail: Keep hands/fingers (100%), feet (100%), and face (100%) UNTOUCHED!
      Hidden torso/leg culling already cuts the body to ~10k–15k clean tris with perfect 5-finger hands & feet!
    - Stylized Low-Poly: Keep hands/fingers & feet intact (only very mild reduction on trunk/head) so
      characters stay stylized low-poly WITHOUT losing fingers or squashing feet!
    """
    if style_mode in ("high_detail", "semi_realistic_midpoly"):
        return body_part

    # Stylized Low-Poly: protect fingers & feet strictly while simplifying head & trunk cleanly!
    dom = body_part.joints[body_part.indices[:, 0], 0]
    extremity_bones: Set[int] = {
        bone_name_to_idx[n]
        for n in bone_name_to_idx
        if any(k in n for k in ("hand_", "thumb_", "index_", "middle_", "ring_", "pinky_", "foot_", "ball_"))
    }
    head_bones: Set[int] = {bone_name_to_idx["head"], bone_name_to_idx["neck_01"]}

    is_ext = np.isin(dom, list(extremity_bones))
    is_head = np.isin(dom, list(head_bones)) & (~is_ext)
    is_trunk = (~is_ext) & (~is_head)

    ext_part = _extract_face_subset(body_part, is_ext, "Body_HandsFeet")
    head_part = _extract_face_subset(body_part, is_head, "Body_Head")
    trunk_part = _extract_face_subset(body_part, is_trunk, "Body_Trunk")

    # Gentle per-region simplification: hands/feet keep >=55% so ALL 5 fingers & full feet remain distinct!
    if len(ext_part.indices) > 4800:
        ext_part = simplify_mesh_part(ext_part, target_tris=4600, aggressiveness=3)
    if len(head_part.indices) > 2600:
        head_part = simplify_mesh_part(head_part, target_tris=2600, aggressiveness=4)
    if len(trunk_part.indices) > 1400:
        trunk_part = simplify_mesh_part(trunk_part, target_tris=1400, aggressiveness=5)

    return merge_mesh_parts([ext_part, head_part, trunk_part], name=body_part.name, material_name=body_part.material_name)


def build_parametric_tube(
    name: str,
    material_name: str,
    centers: np.ndarray,
    radii_x: np.ndarray,
    radii_z: np.ndarray,
    n_sides: int,
    bone_indices: np.ndarray,
    bone_weights: Optional[np.ndarray] = None,
    cap_start: bool = False,
    cap_end: bool = False,
    double_sided: bool = False,
) -> MeshPart:
    """Utility to build clean UV-mapped rigged tubular/sculpted geometry."""
    n_rings = len(centers)
    angles = np.linspace(0, 2.0 * np.pi, n_sides + 1, dtype=np.float32)
    cos_a = np.cos(angles)
    sin_a = np.sin(angles)

    tangents = np.zeros_like(centers, dtype=np.float32)
    tangents[0] = centers[1] - centers[0]
    tangents[-1] = centers[-1] - centers[-2]
    if n_rings > 2:
        tangents[1:-1] = centers[2:] - centers[:-2]
    t_len = np.linalg.norm(tangents, axis=1, keepdims=True)
    tangents = tangents / np.where(t_len < 1e-6, 1.0, t_len)

    positions, uvs, joints, weights = [], [], [], []
    for r in range(n_rings):
        t = tangents[r]
        ref = np.array([0.0, 0.0, 1.0], dtype=np.float32) if abs(t[2]) < 0.9 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
        side = np.cross(t, ref)
        side /= max(float(np.linalg.norm(side)), 1e-6)
        fwd = np.cross(side, t)
        fwd /= max(float(np.linalg.norm(fwd)), 1e-6)

        v_coord = r / max(n_rings - 1, 1)
        for s in range(n_sides + 1):
            u_coord = s / n_sides
            p = centers[r] + side * (cos_a[s] * radii_x[r]) + fwd * (sin_a[s] * radii_z[r])
            positions.append(p)
            uvs.append([u_coord, v_coord])
            if bone_indices.ndim == 2:
                joints.append(bone_indices[r])
                weights.append(bone_weights[r])
            else:
                joints.append([int(bone_indices[r]), 0, 0, 0])
                weights.append([1.0, 0.0, 0.0, 0.0])

    stride = n_sides + 1
    tris = []
    for r in range(n_rings - 1):
        for s in range(n_sides):
            i0 = r * stride + s
            i1 = i0 + 1
            i2 = (r + 1) * stride + s
            i3 = i2 + 1
            tris.append([i0, i2, i1])
            tris.append([i1, i2, i3])

    if cap_start:
        c_idx = len(positions)
        positions.append(centers[0])
        uvs.append([0.5, 0.0])
        joints.append(joints[0])
        weights.append(weights[0])
        for s in range(n_sides):
            tris.append([c_idx, s, s + 1])

    if cap_end:
        c_idx = len(positions)
        last_base = (n_rings - 1) * stride
        positions.append(centers[-1])
        uvs.append([0.5, 1.0])
        joints.append(joints[last_base])
        weights.append(weights[last_base])
        for s in range(n_sides):
            tris.append([c_idx, last_base + s + 1, last_base + s])

    pos_arr = np.asarray(positions, dtype=np.float32)
    tri_arr = np.asarray(tris, dtype=np.uint32)
    return MeshPart(
        name=name,
        material_name=material_name,
        positions=pos_arr,
        normals=compute_smooth_normals(pos_arr, tri_arr),
        uvs=np.asarray(uvs, dtype=np.float32),
        indices=tri_arr,
        joints=np.asarray(joints, dtype=np.uint8),
        weights=np.asarray(weights, dtype=np.float32),
        double_sided=double_sided,
    )


def merge_mesh_parts(parts: List[MeshPart], name: str, material_name: str) -> MeshPart:
    """Merge multiple MeshParts into one single draw call."""
    parts = [p for p in parts if len(p.positions) > 0 and len(p.indices) > 0]
    if not parts:
        return MeshPart(
            name=name,
            material_name=material_name,
            positions=np.zeros((0, 3), dtype=np.float32),
            normals=np.zeros((0, 3), dtype=np.float32),
            uvs=np.zeros((0, 2), dtype=np.float32),
            indices=np.zeros((0, 3), dtype=np.uint32),
            joints=np.zeros((0, 4), dtype=np.uint8),
            weights=np.zeros((0, 4), dtype=np.float32),
        )

    pos_list, nrm_list, uv_list, idx_list, jnt_list, wgt_list = [], [], [], [], [], []
    all_morph_names = sorted({k for p in parts for k in p.morph_deltas.keys()})
    morph_lists: Dict[str, List[np.ndarray]] = {k: [] for k in all_morph_names}

    offset = 0
    any_double_sided = False
    for p in parts:
        pos_list.append(p.positions)
        nrm_list.append(p.normals)
        uv_list.append(p.uvs)
        idx_list.append(p.indices + offset)
        jnt_list.append(p.joints)
        wgt_list.append(p.weights)
        for mk in all_morph_names:
            if mk in p.morph_deltas:
                morph_lists[mk].append(p.morph_deltas[mk])
            else:
                morph_lists[mk].append(np.zeros_like(p.positions, dtype=np.float32))
        offset += len(p.positions)
        any_double_sided = any_double_sided or p.double_sided

    return MeshPart(
        name=name,
        material_name=material_name,
        positions=np.vstack(pos_list).astype(np.float32),
        normals=np.vstack(nrm_list).astype(np.float32),
        uvs=np.vstack(uv_list).astype(np.float32),
        indices=np.vstack(idx_list).astype(np.uint32),
        joints=np.vstack(jnt_list).astype(np.uint8),
        weights=np.vstack(wgt_list).astype(np.float32),
        morph_deltas={mk: np.vstack(vs).astype(np.float32) for mk, vs in morph_lists.items()},
        double_sided=any_double_sided,
    )
