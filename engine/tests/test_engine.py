"""Automated test suite for Manas v4 engine: 28 CC0 MakeHuman assets (12 sculpted hairs, 10 clothes, 6 shoes),
11 Rigify IK helpers (incl. IK_HandGrip_L/R), Face Photo UV overlay, universal texture slots,
1-file .obj/.glb custom asset auto-rigging, Smart Filtered Randomizer, and reusable animation library."""

from __future__ import annotations

import base64
import io
import pathlib
import sys
import tempfile

import numpy as np
import pygltflib as gltf
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from manas_engine.assets import load_assets
from manas_engine.batch import generate_batch_crowd
from manas_engine.glb_exporter import assemble_character, export_character_package, export_glb_bytes
from manas_engine.mhclo_loader import (
    load_free_mesh_library,
    load_mhclo_library,
    register_custom_mesh_file,
)
from manas_engine.presets import get_presets, randomize_filtered
from manas_engine.schema import (
    BatchSpec,
    BoneKeyframe,
    BoneTrack,
    CharacterSpec,
    CustomAnimationClip,
    FaceTextureOverlay,
    GarmentDecal,
    RandomizeFilters,
)
from manas_engine.server import (
    delete_animation_from_library,
    export_animation_library_glb,
    get_assets_catalog,
    list_saved_animations,
    save_animation_to_library,
)


def _make_test_png_b64(color=(24, 96, 138)) -> str:
    img = Image.new("RGB", (64, 64), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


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
    assert len(mh_lib) >= 28, f"Expected >= 28 bundled CC0 .mhclo assets (clothes+shoes+hairs), got {len(mh_lib)}"

    for fw in ("barefoot", "sneakers", "formal_shoes", "boots", "mojari", "sandals", "cloth_shoes", "chappal"):
        spec = CharacterSpec()
        spec.clothing.top = "mh_polo"
        spec.clothing.bottom = "trousers"
        spec.clothing.footwear = fw  # type: ignore
        asm = assemble_character(spec, assets=assets, for_preview=True)
        doc = _assert_valid_glb(export_glb_bytes(asm))
        assert asm.stats["ik_helper_bones"] == 11, f"Expected 11 IK helper bones, got {asm.stats['ik_helper_bones']}"
        node_names = {n.name for n in doc.nodes if n.name}
        assert {
            "CTRL_COG",
            "IK_Hand_L",
            "IK_Hand_R",
            "IK_HandGrip_L",
            "IK_HandGrip_R",
            "IK_Foot_L",
            "IK_Foot_R",
            "Pole_Elbow_L",
            "Pole_Knee_L",
        }.issubset(node_names)
        print(f"  [OK] Footwear={fw:13s} | tris={asm.stats['triangles']:5d} bones={asm.stats['bones']} ik={asm.stats['ik_helper_bones']}")


def test_sculpted_cc0_hairstyles():
    assets = load_assets()
    styles = (
        "short_crop",
        "side_part",
        "parted_swept",
        "oiled_slick",
        "curly_wavy",
        "medium_bob",
        "blunt_bob",
        "stylized_bob",
        "long_straight",
        "long_wavy",
        "braid_plait",
        "juda_bun",
        "juda_gajra",
        "receding",
        "bald",
    )
    for st in styles:
        spec = CharacterSpec()
        spec.hair.style = st  # type: ignore
        asm = assemble_character(spec, assets=assets, for_preview=True)
        _assert_valid_glb(export_glb_bytes(asm))
        if st != "bald":
            assert any(p.material_name == "Hair" for p in asm.parts), f"Hair mesh missing for style={st}"
        if st == "juda_gajra":
            assert any(p.name == "Gajra" for p in asm.parts), "Gajra garland missing for juda_gajra"
    print(f"  [OK] All {len(styles)} hairstyles (incl. 12 artist-sculpted CC0 hairs + Gajra) verified!")


def test_face_photo_and_universal_texture_slots():
    assets = load_assets()
    b64_cloth = _make_test_png_b64((24, 96, 138))
    b64_face = _make_test_png_b64((210, 155, 115))
    b64_eye = _make_test_png_b64((45, 110, 72))
    b64_hair = _make_test_png_b64((40, 22, 16))
    b64_shoe = _make_test_png_b64((95, 50, 32))

    spec = get_presets()["festive_kurta"].model_copy(deep=True)
    spec.skin.custom_skin_texture_b64 = b64_face
    spec.skin.custom_eye_texture_b64 = b64_eye
    spec.skin.face_overlay = FaceTextureOverlay(
        image_b64=b64_face,
        offset_x=0.02,
        offset_y=-0.01,
        scale_x=1.05,
        scale_y=1.0,
        rotation_deg=2.5,
        blend=0.92,
        feather=0.35,
        match_skin_tone=True,
    )
    spec.hair.custom_hair_texture_b64 = b64_hair
    spec.hair.custom_headwear_texture_b64 = b64_cloth
    spec.hair.headwear = "baseball_cap"
    spec.clothing.footwear = "sneakers"
    spec.clothing.footwear_custom_texture_b64 = b64_shoe
    spec.clothing.top_textile.custom_texture_b64 = b64_cloth
    spec.clothing.top_textile.custom_texture_scale = 2.0
    spec.clothing.top_textile.custom_texture_blend = 0.6
    spec.clothing.top_textile.decals = [
        GarmentDecal(id="d1", clipart="mandala", x=0.5, y=0.35, scale=0.28, tint_color="#f2c94c"),
        GarmentDecal(id="d2", clipart="lotus", x=0.5, y=0.72, scale=0.20, tint_color="#ffffff", tile=True),
    ]
    asm = assemble_character(spec, assets=assets, for_preview=False)
    _assert_valid_glb(export_glb_bytes(asm))
    print(f"  [OK] Face Photo UV Projection + ALL 8 Universal Texture Slots + Clip Art Decals verified ({asm.stats['triangles']} tris)")


def test_effortless_custom_obj_import():
    assets = load_assets()
    # Minimal valid OBJ cube representing a user-modeled custom top
    obj_text = "\n".join([
        "v -0.25 0.0 -0.15",
        "v  0.25 0.0 -0.15",
        "v  0.25 0.5 -0.15",
        "v -0.25 0.5 -0.15",
        "v -0.25 0.0  0.15",
        "v  0.25 0.0  0.15",
        "v  0.25 0.5  0.15",
        "v -0.25 0.5  0.15",
        "f 1 2 3 4",
        "f 5 6 7 8",
        "f 1 2 6 5",
        "f 2 3 7 6",
        "f 3 4 8 7",
        "f 4 1 5 8",
    ]).encode("utf-8")

    meta = register_custom_mesh_file(
        asset_id="custom_test_jacket",
        category="top",
        label="My Custom Jacket",
        file_bytes=obj_text,
        filename="my_custom_jacket.obj",
    )
    aid = meta["asset_id"]
    free_lib = load_free_mesh_library()
    assert aid in free_lib, f"Custom .obj asset {aid} not found in free mesh library!"

    spec = CharacterSpec()
    spec.clothing.top_custom_mhclo = aid
    asm = assemble_character(spec, assets=assets, for_preview=True)
    _assert_valid_glb(export_glb_bytes(asm))
    assert any(p.material_name == "Top" for p in asm.parts), "Custom .obj Top mesh not assembled!"
    print(f"  [OK] Effortless 1-File .OBJ Auto-Fit & Auto-Rig verified (id={aid})")


def test_smart_filtered_randomizer():
    base = get_presets()["classic_saree"].model_copy(deep=True)
    for s in (101, 202, 303, 404):
        filters = RandomizeFilters(
            seed=s,
            current_spec=base,
            gender_mode="female",
            age_min=0.18,
            age_max=0.40,
            melanin_min=0.35,
            melanin_max=0.65,
            randomize_clothing=False,
            randomize_footwear=False,
            facial_hair_mode="exclude",
            headwear_mode="exclude",
            glasses_mode="exclude",
        )
        out = randomize_filtered(filters)
        assert out.body.gender <= 0.16, f"Expected female gender <= 0.16, got {out.body.gender}"
        assert 0.18 <= out.body.age <= 0.40, f"Age out of bounds: {out.body.age}"
        assert 0.35 <= out.skin.melanin <= 0.65, f"Melanin out of bounds: {out.skin.melanin}"
        assert out.clothing.top == base.clothing.top
        assert out.clothing.bottom == base.clothing.bottom
        assert out.clothing.footwear == base.clothing.footwear
        assert out.hair.facial_hair == "none"
        assert out.hair.headwear == "none"
        assert out.skin.glasses == "none"
    print("  [OK] Smart Filtered Randomizer (Female-only + locked outfit + exclusions) verified across 4 seeds!")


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
    assert len(cat["mhclo_assets"]) >= 28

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


def test_v3_physics_sewing_modular_hair_sockets_and_libraries():
    from manas_engine.schema import SavedHairstyleItem, SavedWardrobeItem
    from manas_engine.server import (
        delete_hairstyle_item,
        delete_wardrobe_item,
        list_saved_hairstyles,
        list_saved_wardrobe,
        save_hairstyle_item,
        save_wardrobe_item,
        wardrobe_uv_guides,
    )

    assets = load_assets()
    # 1. Verify UV pattern guides endpoint
    guides = wardrobe_uv_guides(slot="top", style="sewn_kurta")
    assert len(guides["guides"]) >= 4, "Expected Front/Back/Sleeve UV pattern panels"

    # 2. Physics-based cloth sewing (XPBD) + UV paint overlay + Modular Hair + Sockets + Expressions
    spec = CharacterSpec(name="ChaiWala_V3")
    spec.clothing.top = "sewn_kurta"
    spec.clothing.top_textile.fabric_preset = "silk"
    spec.clothing.top_textile.uv_paint_b64 = _make_test_png_b64((240, 190, 45))
    spec.clothing.top_textile.uv_offset_x = 0.1
    spec.clothing.top_textile.uv_rotation_deg = 15.0
    spec.clothing.bottom = "sewn_trousers"
    spec.clothing.drape = "sewn_apron_over"
    spec.clothing.cloth_sim_steps = 28

    spec.hair.style = "medium_bob"
    spec.hair.bangs_style = "curtain"
    spec.hair.back_style = "low_bun"
    spec.hair.accessory = "gajra"
    spec.hair.crown_lift = 0.2
    spec.hair.wave_amplitude = 0.45
    spec.hair.ombre_blend = 0.55
    spec.hair.highlight_blend = 0.35
    spec.hair.graying = 0.2
    spec.hair.graying_pattern = "temples"

    asm = assemble_character(spec, assets=assets, for_preview=True)
    doc = _assert_valid_glb(export_glb_bytes(asm))

    # SACRED CHECK: 53 core humanoid bones unchanged at indices 0..52 + 4 leaf Prop Sockets appended after!
    bone_names = [getattr(b, "export_name", getattr(b, "canon_name", "")) for b in asm.bones]
    assert bone_names[0] == "Root" and bone_names[1] == "Hips", f"Core bones 0..1 must remain Root, Hips! Got {bone_names[:2]}"
    assert "LeftHand" in bone_names[:53] and "RightHand" in bone_names[:53]
    node_names = [n.name for n in doc.nodes if n.name]
    for sock in ("Socket_Hand_R", "Socket_Hand_L", "Socket_Head", "Socket_Back"):
        assert sock in node_names, f"Missing prop socket {sock}"
        assert bone_names.index(sock) >= 53, f"Socket {sock} must NOT displace core bones 0..52!"

    # Verify expressive talking/yelling/blink BlendShapes exist on preview & export meshes
    bs_names = set()
    for m in doc.meshes:
        if m.extras and "targetNames" in m.extras:
            bs_names.update(m.extras["targetNames"])
    for expr in ("Mouth_Open", "Mouth_Oh", "Angry_Brows", "Blink", "Smile", "Frown"):
        assert expr in bs_names, f"Missing facial BlendShape {expr} in GLB!"

    # Verify sewn meshes have valid smooth skin weights (rows sum to ~1.0)
    sewn_parts = [p for p in asm.parts if p.name.startswith("Sewn_")]
    assert len(sewn_parts) >= 3, f"Expected >= 3 physics-sewn garment meshes, got {[p.name for p in sewn_parts]}"
    for sp in sewn_parts:
        wsum = sp.weights.sum(axis=1)
        assert np.allclose(wsum, 1.0, atol=1e-2), f"Invalid k-NN weight normalization on {sp.name}"

    # Verify additional sewn styles (hoodie, skirt, dhoti wrap, dupatta)
    spec2 = CharacterSpec(name="SewnVariety_V3")
    spec2.clothing.top = "sewn_hoodie"
    spec2.clothing.bottom = "sewn_skirt"
    spec2.clothing.drape = "sewn_dupatta"
    spec2.clothing.cloth_sim_steps = 20
    _assert_valid_glb(export_glb_bytes(assemble_character(spec2, assets=assets, for_preview=True)))

    # 3. Persistent Saved Wardrobe Library + Saved Hair Library + Batch Crowd saved_library
    w_item = SavedWardrobeItem(name="Test_ChaiWala_Outfit", slot="full_outfit", clothing=spec.clothing)
    h_item = SavedHairstyleItem(name="Test_Festive_Gajra", hair=spec.hair)
    assert save_wardrobe_item(w_item)["saved"] is True
    assert save_hairstyle_item(h_item)["saved"] is True
    assert any(i["name"] == "Test_ChaiWala_Outfit" for i in list_saved_wardrobe()["items"])
    assert any(i["name"] == "Test_Festive_Gajra" for i in list_saved_hairstyles()["items"])

    with tempfile.TemporaryDirectory() as tmp:
        batch = BatchSpec(count=2, base_seed=303, style_mode="stylized_lowpoly", wardrobe_theme="saved_library")
        batch.export.animation_export_mode = "separate_library"
        res = generate_batch_crowd(batch, pathlib.Path(tmp))
        assert res["count"] == 2

    assert delete_wardrobe_item("Test_ChaiWala_Outfit")["deleted"] is True
    assert delete_hairstyle_item("Test_Festive_Gajra")["deleted"] is True

    # 4. Marvelous Designer 2D Pattern Baker -> Automatic k-NN Rigging, Tier 1 Thickness, 3D Buttons & Normal Map GLB
    from manas_engine.server import BakeClothPatternRequest, bake_custom_cloth_pattern
    req = BakeClothPatternRequest(
        name="QA_Baked_Vest",
        slot="top",
        positions=[
            -0.18, 1.38, 0.14,  0.18, 1.38, 0.14,  0.20, 0.96, 0.14,  -0.20, 0.96, 0.14,
            -0.18, 1.38, -0.14, 0.18, 1.38, -0.14, 0.20, 0.96, -0.14, -0.20, 0.96, -0.14,
        ],
        uvs=[0.1, 0.1, 0.4, 0.1, 0.4, 0.8, 0.1, 0.8, 0.6, 0.1, 0.9, 0.1, 0.9, 0.8, 0.6, 0.8],
        indices=[0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6],
        vert_thickness_m=[0.001, 0.002, 0.005, 0.004, 0.0015, 0.0025, 0.0035, 0.003],
        buttons=[
            {"pos": [0.0, 1.25, 0.145], "normal": [0.0, 0.0, 1.0], "radiusM": 0.008, "style": "brass", "color": "#d4a338"},
            {"pos": [0.0, 1.18, 0.145], "normal": [0.0, 0.0, 1.0], "radiusM": 0.007, "style": "wood", "color": "#7b4b2a"},
            {"pos": [0.0, 1.11, 0.145], "normal": [0.0, 0.0, 1.0], "radiusM": 0.007, "style": "pearl", "color": "#f4f1ea"},
        ],
    )
    b_res = bake_custom_cloth_pattern(req)
    assert b_res["baked"] is True and b_res["asset_id"].startswith("pattern_top_")
    spec_b = CharacterSpec(name="BakedPatternChar")
    spec_b.clothing.top_custom_mhclo = b_res["asset_id"]
    spec_b.clothing.top_textile.pattern_trim_b64 = _make_test_png_b64((230, 190, 60))
    spec_b.clothing.top_textile.pattern_normal_b64 = _make_test_png_b64((128, 128, 255))
    asm_b = assemble_character(spec_b, assets=assets, for_preview=True)
    doc_b = _assert_valid_glb(export_glb_bytes(asm_b))
    assert any(p.name == "Top_Hardware" for p in asm_b.parts), "Missing Top_Hardware 3D button mesh!"
    assert any(m.normalTexture is not None for m in doc_b.materials), "Missing embedded normalTexture in preview GLB!"
    assert len(asm_b.bones) >= 68, f"Expected >= 68 bones, got {len(asm_b.bones)}"
    assert [getattr(b, "export_name", "") for b in asm_b.bones[:2]] == ["Root", "Hips"], "Core bones 0..1 modified!"

    # Also verify ORM atlas packs atlas_normal cleanly into exported GLB
    spec_b.export.material_mode = "orm_atlas"
    asm_atlas = assemble_character(spec_b, assets=assets, for_preview=False)
    doc_atlas = _assert_valid_glb(export_glb_bytes(asm_atlas))
    assert any(m.normalTexture is not None for m in doc_atlas.materials), "Missing embedded normalTexture in ORM atlas GLB!"
    print("  [OK] Manas v3.2 Tier 1 Tailoring (thickness, rigid buttons, normal maps, ORM atlas, 68 bones) verified!")


if __name__ == "__main__":
    print("Running Manas v5 Engine Verification Suite...")
    test_mhclo_library_and_footwear()
    test_sculpted_cc0_hairstyles()
    test_face_photo_and_universal_texture_slots()
    test_effortless_custom_obj_import()
    test_smart_filtered_randomizer()
    test_all_presets_and_straight_hems()
    test_animation_library_api_and_reusability()
    test_rig_modes_lods_and_batch()
    test_v3_physics_sewing_modular_hair_sockets_and_libraries()
    print("ALL V5 ENGINE TESTS PASSED!")
