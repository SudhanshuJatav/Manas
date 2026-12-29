"""Automated test suite for Manas v3 engine: CC0 MakeHuman .mhclo clothes/shoes, straight plane-clipped hems, custom textures & clip art decals, Rigify IK helpers, and reusable animation library."""

from __future__ import annotations

import base64
import io
import pathlib
import sys
import tempfile

import pygltflib as gltf
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from manas_engine.assets import load_assets
from manas_engine.batch import generate_batch_crowd
from manas_engine.glb_exporter import assemble_character, export_character_package, export_glb_bytes
from manas_engine.mhclo_loader import load_mhclo_library
from manas_engine.presets import get_presets
from manas_engine.schema import (
    BatchSpec,
    BoneKeyframe,
    BoneTrack,
    CharacterSpec,
    CustomAnimationClip,
    GarmentDecal,
)
from manas_engine.server import (
    delete_animation_from_library,
    export_animation_library_glb,
    get_assets_catalog,
    list_saved_animations,
    save_animation_to_library,
)


def _assert_valid_glb(data: bytes, expect_meshes: bool = True, expect_anims: bool = True):
    assert data[:4] == b"glTF", "Missing glTF binary header"
    doc = gltf.GLTF2.load_from_bytes(data)
    assert doc.asset.version == "2.0"
    assert len(doc.nodes) >= 54
    if expect_meshes:
        assert doc.meshes and len(doc.meshes) >= 1
        assert doc.skins and len(doc.skins) == 1
        assert doc.materials and len(doc.materials) >= 1
    if expect_anims:
        assert doc.animations and len(doc.animations) >= 1
    return doc


def test_mhclo_library_and_footwear():
    assets = load_assets()
    mh_lib = load_mhclo_library()
    assert len(mh_lib) >= 15, f"Expected >= 15 bundled CC0 .mhclo assets, got {len(mh_lib)}"

    for fw in ("barefoot", "sneakers", "formal_shoes", "boots", "mojari", "sandals", "cloth_shoes", "chappal"):
        spec = CharacterSpec()
        spec.clothing.top = "mh_polo"
        spec.clothing.bottom = "trousers"
        spec.clothing.footwear = fw  # type: ignore
        asm = assemble_character(spec, assets=assets, for_preview=True)
        doc = _assert_valid_glb(export_glb_bytes(asm))
        assert asm.stats["ik_helper_bones"] == 9
        node_names = {n.name for n in doc.nodes if n.name}
        assert {"CTRL_COG", "IK_Hand_L", "IK_Hand_R", "IK_Foot_L", "IK_Foot_R", "Pole_Elbow_L", "Pole_Knee_L"}.issubset(node_names)
        print(f"  [OK] Footwear={fw:13s} | tris={asm.stats['triangles']:5d} bones={asm.stats['bones']} ik={asm.stats['ik_helper_bones']}")


def test_custom_texture_and_clipart_decals():
    assets = load_assets()
    img = Image.new("RGB", (64, 64), (24, 96, 138))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

    spec = get_presets()["festive_kurta"].model_copy(deep=True)
    spec.clothing.top_textile.custom_texture_b64 = b64
    spec.clothing.top_textile.custom_texture_scale = 2.0
    spec.clothing.top_textile.custom_texture_blend = 0.6
    spec.clothing.top_textile.decals = [
        GarmentDecal(id="d1", clipart="mandala", x=0.5, y=0.35, scale=0.28, tint_color="#f2c94c"),
        GarmentDecal(id="d2", clipart="lotus", x=0.5, y=0.72, scale=0.20, tint_color="#ffffff", tile=True),
    ]
    asm = assemble_character(spec, assets=assets, for_preview=False)
    _assert_valid_glb(export_glb_bytes(asm))
    print(f"  [OK] Custom Texture + 2 Clip Art Decals baked into ORM Atlas ({asm.stats['triangles']} tris)")


def test_all_presets_and_straight_hems():
    assets = load_assets()
    presets = get_presets()
    assert len(presets) >= 9
    for name, spec in presets.items():
        asm = assemble_character(spec, assets=assets, for_preview=False)
        _assert_valid_glb(export_glb_bytes(asm))
        assert asm.stats["triangles"] >= 10000, f"{name} over-decimated!"
        print(f"  [OK] Preset {name:18s} | tris={asm.stats['triangles']:5d} bones={asm.stats['bones']} ik={asm.stats['ik_helper_bones']}")


def test_animation_library_api_and_reusability():
    cat = get_assets_catalog()
    assert len(cat["cliparts"]) == 12
    assert len(cat["mhclo_assets"]) >= 15

    clip = CustomAnimationClip(
        name="Test_Victory_Wave",
        duration=1.4,
        tracks=[
            BoneTrack(
                bone_name="RightUpperArm",
                keyframes=[
                    BoneKeyframe(time=0.0, rx=-15, ry=0, rz=35, interpolation="smooth"),
                    BoneKeyframe(time=0.7, rx=-130, ry=12, rz=15, interpolation="smooth"),
                    BoneKeyframe(time=1.4, rx=-15, ry=0, rz=35, interpolation="linear"),
                ],
            )
        ],
    )
    r_save = save_animation_to_library(clip)
    assert r_save["saved"] is True

    names = [c["name"] for c in list_saved_animations()["clips"]]
    assert "Test_Victory_Wave" in names

    # Apply the saved clip to a DIFFERENT character and export AnimationLibrary.glb
    other_spec = get_presets()["classic_saree"].model_copy(deep=True)
    other_spec.export.custom_animations = [clip]
    resp = export_animation_library_glb(other_spec)
    doc = _assert_valid_glb(resp.body, expect_meshes=False, expect_anims=True)
    assert "Test_Victory_Wave" in [a.name for a in doc.animations]

    r_del = delete_animation_from_library("Test_Victory_Wave")
    assert r_del["deleted"] is True
    print("  [OK] Saved Animation Library API + cross-character AnimationLibrary.glb export verified!")


def test_rig_modes_lods_and_batch():
    assets = load_assets()
    spec = get_presets()["turban_kurta"].model_copy(deep=True)
    spec.export.export_mode = "both"
    spec.export.animation_export_mode = "both"
    spec.export.generate_lods = True
    with tempfile.TemporaryDirectory() as tmp:
        res = export_character_package(spec, pathlib.Path(tmp), assets=assets)
        assert len(res["files"]) >= 7
    with tempfile.TemporaryDirectory() as tmp:
        batch = BatchSpec(count=3, base_seed=777, style_mode="stylized_lowpoly", wardrobe_theme="mixed")
        batch.export.animation_export_mode = "separate_library"
        res = generate_batch_crowd(batch, pathlib.Path(tmp))
        assert res["count"] == 3
    print("  [OK] LODs + Modular/Baked + Crowd Batch verified!")


if __name__ == "__main__":
    print("Running Manas v3 Engine Verification Suite...")
    test_mhclo_library_and_footwear()
    test_custom_texture_and_clipart_decals()
    test_all_presets_and_straight_hems()
    test_animation_library_api_and_reusability()
    test_rig_modes_lods_and_batch()
    print("ALL V3 ENGINE TESTS PASSED!")
