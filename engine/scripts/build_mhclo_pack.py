"""
Build compact, 100% CC0 MakeHuman `.mhclo` clothing & footwear pack for Manas v3.

Reads verified CC0 MakeHuman Community asset packs from `/tmp/mh_cc0_packs/`
and compiles curated artist-modeled shoes, tops, bottoms, and skirts into:
  - assets/makehuman_cc0/mhclo_pack.npz
  - assets/makehuman_cc0/mhclo_index.json
"""

from __future__ import annotations

import json
import pathlib
import sys
import zipfile

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from manas_engine.mhclo_loader import parse_mhclo_and_obj

PACK_DIR = pathlib.Path("/tmp/mh_cc0_packs")
OUT_DIR = pathlib.Path(__file__).resolve().parents[2] / "assets" / "makehuman_cc0"

# Curated 100% CC0 MakeHuman assets (every entry verified CC0 in official MakeHuman asset packs!)
CURATED_ASSETS = [
    # --- Footwear (CC0) ---
    ("mh_sneakers", "footwear", "Sneakers (MakeHuman CC0)", "system_cc0.zip", "clothes/shoes05/shoes05.mhclo"),
    ("mh_formal_oxford", "footwear", "Formal Oxfords (MakeHuman CC0)", "system_cc0.zip", "clothes/shoes01/shoes01.mhclo"),
    ("mh_boots", "footwear", "Ankle Boots (MakeHuman CC0)", "shoes01_cc0.zip", "clothes/toigo_ankle_boots_male/toigo_ankle_boots_male.mhclo"),
    ("mh_flats", "footwear", "Slip-On Flats / Jutti (MakeHuman CC0)", "shoes01_cc0.zip", "clothes/toigo_ballet_flats/toigo_ballet_flats.mhclo"),
    ("mh_cloth_shoes", "footwear", "Strap Cloth Shoes (MakeHuman CC0)", "shoes01_cc0.zip", "clothes/toigo_mj_cloth_shoes/toigo_mj_cloth_shoes.mhclo"),
    ("mh_sandals", "footwear", "T-Bar Sandals (MakeHuman CC0)", "shoes01_cc0.zip", "clothes/cortu_t-bar/cortu_t-bar.mhclo"),
    # --- Tops (CC0) ---
    ("mh_tshirt", "top", "Tailored T-Shirt (MakeHuman CC0)", "shirts01_cc0.zip", "clothes/toigo_basic_tucked_t-shirt/toigo_basic_tucked_t-shirt.mhclo"),
    ("mh_relaxed_tee", "top", "Relaxed Untucked T-Shirt (MakeHuman CC0)", "shirts01_cc0.zip", "clothes/elvs_crude_t-shirt_male/elvs_crude_t-shirt_male.mhclo"),
    ("mh_polo", "top", "Collared Polo Shirt (MakeHuman CC0)", "shirts01_cc0.zip", "clothes/namuhekam_male_polo_shirt/namuhekam_male_polo_shirt.mhclo"),
    ("mh_sweater", "top", "Long-Sleeve Pullover (MakeHuman CC0)", "shirts01_cc0.zip", "clothes/toigo_fisherman_sweater/toigo_fisherman_sweater.mhclo"),
    ("mh_bodice", "top", "Fitted Blouse / Bodice (MakeHuman CC0)", "shirts01_cc0.zip", "clothes/toigo_bodice-style_top/toigo_bodice-style_top.mhclo"),
    # --- Bottoms & Skirts (CC0) ---
    ("mh_trousers", "bottom", "Tailored Trousers (MakeHuman CC0)", "pants01_cc0.zip", "clothes/toigo_wool_pants/toigo_wool_pants.mhclo"),
    ("mh_jeans", "bottom", "Straight Jeans / Cargo (MakeHuman CC0)", "pants01_cc0.zip", "clothes/cortu_cargo_pants/cortu_cargo_pants.mhclo"),
    ("mh_salwar", "bottom", "Billowing Harem / Salwar (MakeHuman CC0)", "pants01_cc0.zip", "clothes/toigo_harem_pants/toigo_harem_pants.mhclo"),
    ("mh_shorts", "bottom", "Tailored Shorts (MakeHuman CC0)", "pants01_cc0.zip", "clothes/cortu_jeans_shorts/cortu_jeans_shorts.mhclo"),
    ("mh_long_skirt", "bottom", "Full Pleated Skirt / Lehenga (MakeHuman CC0)", "skirts01_cc0.zip", "clothes/toigo_long_full_skirt/toigo_long_full_skirt.mhclo"),
    # --- Sculpted Solid 3D Hairstyles (100% CC0 — Zero Alpha-Sorting Artifacts!) ---
    ("mh_hair_short_crop", "hair", "Short Crop (MakeHuman CC0)", "system_cc0.zip", "hair/short01/short01.mhclo"),
    ("mh_hair_side_part", "hair", "Classic Side Part (MakeHuman CC0)", "system_cc0.zip", "hair/short02/short02.mhclo"),
    ("mh_hair_parted_mid", "hair", "Parted Swept (MakeHuman CC0)", "system_cc0.zip", "hair/short03/short03.mhclo"),
    ("mh_hair_slick", "hair", "Slick Back Volume (MakeHuman CC0)", "hair01_cc0.zip", "hair/culturalibre_hair_02/culturalibre_hair_02.mhclo"),
    ("mh_hair_curly", "hair", "Curly Volume (MakeHuman CC0)", "system_cc0.zip", "hair/afro01/afro01.mhclo"),
    ("mh_hair_bob", "hair", "Layered Bob (MakeHuman CC0)", "system_cc0.zip", "hair/bob01/bob01.mhclo"),
    ("mh_hair_blunt_bob", "hair", "Blunt Bob (MakeHuman CC0)", "hair01_cc0.zip", "hair/toigo_blunt_bob/toigo_blunt_bob.mhclo"),
    ("mh_hair_stylized_bob", "hair", "Stylized Bob Cut (MakeHuman CC0)", "hair01_cc0.zip", "hair/littleright_bobcut_hair/littleright_bobcut_hair.mhclo"),
    ("mh_hair_long", "hair", "Long Flowing (MakeHuman CC0)", "hair01_cc0.zip", "hair/sonntag78_junglebook_hair/sonntag78_junglebook_hair.mhclo"),
    ("mh_hair_wavy_long", "hair", "Long Layered Waves (MakeHuman CC0)", "hair01_cc0.zip", "hair/faydaen_hair_1/faydaen_hair_1.mhclo"),
    ("mh_hair_braid", "hair", "Long Braid / Plait (MakeHuman CC0)", "system_cc0.zip", "hair/braid01/braid01.mhclo"),
    ("mh_hair_bun", "hair", "Sculpted Juda Bun (MakeHuman CC0)", "hair01_cc0.zip", "hair/rehmanpolanski_hair_bun_brown/rehmanpolanski_hair_bun_brown.mhclo"),
]


def _drop_tall_sock_components(parsed, base_verts: np.ndarray):
    """For MakeHuman system shoes01/shoes05, drop ONLY the 2 separate sock connected components (leaves shoes 100% intact!)."""
    n_v = len(parsed.v_indices)
    parent = list(range(n_v))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, c in parsed.indices:
        ra, rb, rc = find(int(a)), find(int(b)), find(int(c))
        parent[rb] = ra
        parent[rc] = ra

    # Compute exact barycentric positions in MakeHuman decimeters (no cross-component welding!)
    bv_min_y = float(base_verts[:13380, 1].min())
    w = parsed.v_weights
    vi = parsed.v_indices
    est_pos = (
        base_verts[vi[:, 0]] * w[:, 0:1]
        + base_verts[vi[:, 1]] * w[:, 1:2]
        + base_verts[vi[:, 2]] * w[:, 2:3]
        + parsed.v_offsets
    )

    comps = {}
    for i in range(n_v):
        comps.setdefault(find(i), []).append(i)

    # Keep only components whose max height is below 0.16m (shoes ~0.11m; socks ~0.23m!)
    keep_v = np.zeros(n_v, dtype=bool)
    for idxs in comps.values():
        y_m = (est_pos[idxs, 1] - bv_min_y) * 0.1
        if float(y_m.max()) < 0.16:
            keep_v[idxs] = True

    keep_t = keep_v[parsed.indices[:, 0]] & keep_v[parsed.indices[:, 1]] & keep_v[parsed.indices[:, 2]]
    sub_t = parsed.indices[keep_t]
    uniq, inv = np.unique(sub_t.reshape(-1), return_inverse=True)
    parsed.v_indices = parsed.v_indices[uniq]
    parsed.v_weights = parsed.v_weights[uniq]
    parsed.v_offsets = parsed.v_offsets[uniq]
    parsed.uvs = parsed.uvs[uniq]
    parsed.indices = inv.reshape(-1, 3).astype(np.uint32)
    if len(parsed.delete_verts) > 0:
        dv_y = (base_verts[np.clip(parsed.delete_verts, 0, len(base_verts) - 1), 1] - bv_min_y) * 0.1
        parsed.delete_verts = parsed.delete_verts[dv_y < 0.088]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    base_verts = np.load(OUT_DIR / "base_mesh.npz")["verts"]
    arrays = {}
    meta_list = []

    zips = {}
    try:
        for asset_id, category, label, zip_name, mhclo_rel in CURATED_ASSETS:
            if zip_name not in zips:
                zips[zip_name] = zipfile.ZipFile(PACK_DIR / zip_name, "r")
            zf = zips[zip_name]
            mhclo_text = zf.read(mhclo_rel).decode("utf-8", "ignore")

            # Find referenced obj_file in same directory
            obj_filename = None
            for line in mhclo_text.splitlines():
                if line.strip().startswith("obj_file "):
                    obj_filename = line.strip().split(None, 1)[1]
                    break
            assert obj_filename, f"No obj_file in {mhclo_rel}"
            folder = mhclo_rel.rsplit("/", 1)[0]
            obj_rel = f"{folder}/{obj_filename}"
            obj_text = zf.read(obj_rel).decode("utf-8", "ignore")

            parsed = parse_mhclo_and_obj(asset_id, category, label, mhclo_text, obj_text)

            if asset_id in ("mh_sneakers", "mh_formal_oxford"):
                _drop_tall_sock_components(parsed, base_verts)

            arrays[f"{asset_id}__vi"] = parsed.v_indices.astype(np.uint16)
            arrays[f"{asset_id}__vw"] = parsed.v_weights.astype(np.float16)
            arrays[f"{asset_id}__vo"] = parsed.v_offsets.astype(np.float16)
            arrays[f"{asset_id}__uv"] = parsed.uvs.astype(np.float16)
            arrays[f"{asset_id}__idx"] = parsed.indices.astype(np.uint16)
            arrays[f"{asset_id}__del"] = parsed.delete_verts.astype(np.uint16)

            meta_list.append(
                {
                    "asset_id": asset_id,
                    "category": category,
                    "label": label,
                    "x_scale": list(parsed.x_scale),
                    "y_scale": list(parsed.y_scale),
                    "z_scale": list(parsed.z_scale),
                    "z_depth": parsed.z_depth,
                    "verts": int(len(parsed.v_indices)),
                    "tris": int(len(parsed.indices)),
                    "license": "CC0",
                }
            )
            print(
                f"  Packed {asset_id:18s} ({category:8s}): {len(parsed.v_indices):5d} verts, "
                f"{len(parsed.indices):5d} tris, {len(parsed.delete_verts):4d} del_verts"
            )
    finally:
        for zf in zips.values():
            zf.close()

    npz_out = OUT_DIR / "mhclo_pack.npz"
    idx_out = OUT_DIR / "mhclo_index.json"
    np.savez_compressed(npz_out, **arrays)
    idx_out.write_text(json.dumps(meta_list, indent=2), encoding="utf-8")
    size_kb = npz_out.stat().st_size / 1024.0
    print(f"\nDONE! Saved {len(meta_list)} CC0 .mhclo assets -> {npz_out} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
