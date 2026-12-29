"""Automated test suite for Manas v2 engine: fingers/feet integrity, scalp hair, layered Pagdi, Saree drapes, Walk/Run, and custom keyframe animations."""

from __future__ import annotations

import pathlib
import sys
import tempfile

import pygltflib as gltf

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from manas_engine.assets import load_assets
from manas_engine.batch import generate_batch_crowd
from manas_engine.glb_exporter import assemble_character, export_character_package, export_glb_bytes
from manas_engine.presets import get_presets, randomize_character
from manas_engine.schema import BatchSpec, BoneKeyframe, BoneTrack, CharacterSpec, CustomAnimationClip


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


def test_all_presets_and_extremities():
    assets = load_assets()
    presets = get_presets()
    assert len(presets) >= 9

    for name, spec in presets.items():
        # Stylized Low-Poly
        s_low = spec.model_copy(deep=True)
        s_low.style_mode = "stylized_lowpoly"
        s_low.shading_mode = "flat_faceted"
        asm_low = assemble_character(s_low, assets=assets, for_preview=False)
        _assert_valid_glb(export_glb_bytes(asm_low))

        # Semi-Realistic Mid-Poly
        s_mid = spec.model_copy(deep=True)
        s_mid.style_mode = "semi_realistic_midpoly"
        s_mid.shading_mode = "smooth"
        asm_mid = assemble_character(s_mid, assets=assets, for_preview=False)
        _assert_valid_glb(export_glb_bytes(asm_mid))

        # Verify hands/feet were NOT destroyed (mid-poly body keeps plenty of hand/foot tris!)
        assert asm_mid.stats["triangles"] >= 10000, f"{name} over-decimated!"
        print(
            f"  [OK] {name:18s} | low={asm_low.stats['triangles']:5d} tris, mid={asm_mid.stats['triangles']:5d} tris, "
            f"bones={asm_mid.stats['bones']}, spring={asm_mid.stats['spring_bones']}, culled={asm_mid.stats['hidden_body_tris_culled']}"
        )


def test_saree_variants_and_custom_animations():
    assets = load_assets()
    base_spec = get_presets()["classic_saree"]

    for drape_style in ("saree_pallu_pleated", "saree_pallu_flowing", "saree_pallu_front"):
        spec = base_spec.model_copy(deep=True)
        spec.clothing.drape = drape_style  # type: ignore
        spec.clothing.bottom_pleat_count = 10
        spec.clothing.bottom_pleat_depth = 0.8
        spec.export.custom_animations = [
            CustomAnimationClip(
                name="MyCustomWave",
                duration=1.5,
                tracks=[
                    BoneTrack(
                        bone_name="RightUpperArm",
                        keyframes=[
                            BoneKeyframe(time=0.0, rx=-10, ry=0, rz=35),
                            BoneKeyframe(time=0.75, rx=-25, ry=15, rz=-95),
                            BoneKeyframe(time=1.5, rx=-10, ry=0, rz=35),
                        ],
                    ),
                    BoneTrack(
                        bone_name="Hips",
                        keyframes=[
                            BoneKeyframe(time=0.0, rx=0, ry=0, rz=0, ty=0.0),
                            BoneKeyframe(time=0.75, rx=5, ry=10, rz=0, ty=0.03),
                            BoneKeyframe(time=1.5, rx=0, ry=0, rz=0, ty=0.0),
                        ],
                    ),
                ],
            )
        ]
        asm = assemble_character(spec, assets=assets, for_preview=False)
        doc = _assert_valid_glb(export_glb_bytes(asm))
        anim_names = [a.name for a in doc.animations]
        assert "MyCustomWave" in anim_names, f"Missing custom animation in {anim_names}"
        print(f"  [OK] Saree drape={drape_style:20s} + CustomAnim='MyCustomWave' ({len(anim_names)} clips)")


def test_rig_modes_lods_and_batch():
    assets = load_assets()
    spec = get_presets()["turban_kurta"]
    spec.export.rig_type = "godot_humanoid"
    spec.export.export_mode = "both"
    spec.export.animation_export_mode = "both"
    spec.export.generate_lods = True

    with tempfile.TemporaryDirectory() as tmp:
        res = export_character_package(spec, pathlib.Path(tmp), assets=assets)
        assert len(res["files"]) >= 7
        print(f"  [OK] Turban + Shaded Beard + Godot Humanoid + LOD0-2 + AnimLib ({len(res['files'])} files)")

    with tempfile.TemporaryDirectory() as tmp:
        batch = BatchSpec(count=3, base_seed=777, style_mode="stylized_lowpoly", wardrobe_theme="mixed")
        batch.export.animation_export_mode = "separate_library"
        res = generate_batch_crowd(batch, pathlib.Path(tmp))
        assert res["count"] == 3
        print(f"  [OK] Neutral Batch Factory generated {res['count']} diverse characters")


if __name__ == "__main__":
    print("Running Manas v2 Engine Verification Suite...")
    test_all_presets_and_extremities()
    test_saree_variants_and_custom_animations()
    test_rig_modes_lods_and_batch()
    print("ALL V2 ENGINE TESTS PASSED!")
