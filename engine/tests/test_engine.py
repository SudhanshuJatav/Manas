"""Automated tests validating the Manas engine: morphing, clothing, hair, animations, GLB spec, and batch factory."""

from __future__ import annotations

import pathlib
import sys
import tempfile

import pygltflib as gltf

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from manas_engine.assets import load_assets
from manas_engine.batch import generate_batch_crowd
from manas_engine.glb_exporter import assemble_character, export_character_package, export_glb_bytes
from manas_engine.presets import get_presets, randomize_indian_character
from manas_engine.schema import BatchSpec, CharacterSpec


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


def test_all_presets_both_poly_modes():
    assets = load_assets()
    presets = get_presets()
    assert len(presets) >= 8

    for name, spec in presets.items():
        # Test Stylized Low-Poly + Flat Faceted
        s_low = spec.model_copy(deep=True)
        s_low.style_mode = "stylized_lowpoly"
        s_low.shading_mode = "flat_faceted"
        asm_low = assemble_character(s_low, assets=assets, for_preview=False)
        glb_low = export_glb_bytes(asm_low)
        _assert_valid_glb(glb_low)
        assert asm_low.stats["triangles"] <= 7500, f"{name} low-poly too heavy: {asm_low.stats['triangles']}"

        # Test Semi-Realistic Mid-Poly + Smooth
        s_mid = spec.model_copy(deep=True)
        s_mid.style_mode = "semi_realistic_midpoly"
        s_mid.shading_mode = "smooth"
        asm_mid = assemble_character(s_mid, assets=assets, for_preview=False)
        glb_mid = export_glb_bytes(asm_mid)
        _assert_valid_glb(glb_mid)
        print(
            f"  [OK] {name:18s} | low={asm_low.stats['triangles']:5d} tris, mid={asm_mid.stats['triangles']:5d} tris, "
            f"bones={asm_mid.stats['bones']}, spring={asm_mid.stats['spring_bones']}, culled={asm_mid.stats['hidden_body_tris_culled']}"
        )


def test_rig_modes_and_export_both():
    assets = load_assets()
    base_spec = get_presets()["meera_saree"]

    for rig_type, expected_bone in [
        ("godot_humanoid", "Hips"),
        ("mixamo", "mixamorig:Hips"),
        ("game_engine", "pelvis"),
    ]:
        spec = base_spec.model_copy(deep=True)
        spec.export.rig_type = rig_type  # type: ignore
        spec.export.export_mode = "both"
        spec.export.animation_export_mode = "both"
        spec.export.generate_lods = True
        spec.export.include_blendshapes = True
        spec.hair.render_mode = "layered_strands"

        with tempfile.TemporaryDirectory() as tmp:
            res = export_character_package(spec, pathlib.Path(tmp), assets=assets)
            files = [pathlib.Path(f) for f in res["files"]]
            glb_names = [f.name for f in files if f.suffix == ".glb"]
            assert any("LOD0" in n for n in glb_names)
            assert any("LOD1" in n for n in glb_names)
            assert any("LOD2" in n for n in glb_names)
            assert any("baked_single" in n for n in glb_names)
            assert any("modular_parts" in n for n in glb_names)
            assert any("AnimationLibrary" in n for n in glb_names)

            baked_glb = next(f for f in files if "baked_single_LOD0.glb" in f.name)
            doc = _assert_valid_glb(baked_glb.read_bytes())
            node_names = [n.name for n in doc.nodes]
            assert expected_bone in node_names, f"Missing {expected_bone} for {rig_type}"
            assert "Drape_Spring_01" in node_names, "Missing saree pallu spring bone!"
            # Verify runtime blendshapes were written
            assert doc.meshes[0].extras and "Smile" in doc.meshes[0].extras["targetNames"]

            anim_glb = next(f for f in files if "AnimationLibrary.glb" in f.name)
            _assert_valid_glb(anim_glb.read_bytes(), expect_meshes=False, expect_anims=True)
            print(f"  [OK] Rig={rig_type:15s} | files={len(files)} | verified {expected_bone} + SpringBones + BlendShapes + LODs")


def test_all_animations():
    assets = load_assets()
    spec = CharacterSpec()
    spec.export.animations = [
        "idle", "walk", "run", "sit_chair", "sit_crosslegged",
        "squat", "namaste", "head_wobble", "talk_gesture", "wave", "celebrate",
    ]
    asm = assemble_character(spec, assets=assets, for_preview=True)
    doc = _assert_valid_glb(export_glb_bytes(asm))
    assert len(doc.animations) == 11
    print(f"  [OK] All 11 animations synthesized & validated: {[a.name for a in doc.animations]}")


def test_batch_npc_factory():
    with tempfile.TemporaryDirectory() as tmp:
        batch = BatchSpec(
            count=4,
            base_seed=500,
            style_mode="stylized_lowpoly",
            wardrobe_theme="mixed_indian",
        )
        batch.export.animation_export_mode = "separate_library"
        res = generate_batch_crowd(batch, pathlib.Path(tmp))
        assert res["count"] == 4
        assert pathlib.Path(res["manifest"]).exists()
        assert pathlib.Path(res["shared_animation_library"]).exists()
        print(f"  [OK] Batch factory generated {res['count']} NPCs + shared AnimationLibrary")


if __name__ == "__main__":
    print("Running Manas Engine Verification Suite...")
    test_all_presets_both_poly_modes()
    test_rig_modes_and_export_both()
    test_all_animations()
    test_batch_npc_factory()
    print("ALL ENGINE TESTS PASSED!")
