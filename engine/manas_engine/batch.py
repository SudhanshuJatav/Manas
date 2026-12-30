"""Batch Indian NPC Crowd Factory: generates N Godot-ready .glb characters + shared AnimationLibrary + manifest."""

from __future__ import annotations

import json
import pathlib
import shutil
from typing import List

from .assets import load_assets
from .glb_exporter import assemble_character, export_character_package, export_glb_bytes
from .presets import randomize_indian_character
from .schema import BatchSpec


def generate_batch_crowd(batch: BatchSpec, output_dir: pathlib.Path) -> dict:
    """Generate a full folder of unique Indian NPCs + shared AnimationLibrary + Godot helper script."""
    assets = load_assets()
    output_dir.mkdir(parents=True, exist_ok=True)

    manifest_entries: List[dict] = []
    shared_anim_written = False

    # Load user's Saved Wardrobe Library outfits if requested for cohesive game crowds!
    saved_outfits = []
    if batch.wardrobe_theme == "saved_library":
        import os
        from .schema import SavedWardrobeItem

        w_dir = pathlib.Path(os.environ.get("MANAS_WARDROBE_DIR") or (pathlib.Path(__file__).resolve().parents[2] / "saved_wardrobe"))
        if w_dir.exists():
            for wp in sorted(w_dir.glob("*.json")):
                try:
                    item = SavedWardrobeItem.model_validate_json(wp.read_text(encoding="utf-8"))
                    if not batch.saved_wardrobe_names or item.name in batch.saved_wardrobe_names:
                        saved_outfits.append(item)
                except Exception:
                    continue

    for i in range(batch.count):
        seed = batch.base_seed + i
        theme_for_rand = "mixed" if batch.wardrobe_theme == "saved_library" else batch.wardrobe_theme
        spec = randomize_indian_character(
            seed=seed,
            style_mode=batch.style_mode,
            shading_mode=batch.shading_mode,
            gender_ratio_male=batch.gender_ratio_male,
            age_min=batch.age_min,
            age_max=batch.age_max,
            wardrobe_theme=theme_for_rand,
            name_prefix=f"Manas_Char_{i+1:03d}",
        )
        if saved_outfits:
            picked = saved_outfits[i % len(saved_outfits)]
            if picked.slot == "full_outfit":
                spec.clothing = picked.clothing.model_copy(deep=True)
            elif picked.slot == "top":
                spec.clothing.top = picked.clothing.top
                spec.clothing.top_textile = picked.clothing.top_textile.model_copy(deep=True)
                spec.clothing.top_neckline = picked.clothing.top_neckline
                spec.clothing.top_hem_length = picked.clothing.top_hem_length
                spec.clothing.top_sleeve_length = picked.clothing.top_sleeve_length
                spec.clothing.top_ease = picked.clothing.top_ease
                spec.clothing.top_flare = picked.clothing.top_flare
            elif picked.slot == "bottom":
                spec.clothing.bottom = picked.clothing.bottom
                spec.clothing.bottom_textile = picked.clothing.bottom_textile.model_copy(deep=True)
            elif picked.slot == "drape":
                spec.clothing.drape = picked.clothing.drape
                spec.clothing.drape_textile = picked.clothing.drape_textile.model_copy(deep=True)
            elif picked.slot == "footwear":
                spec.clothing.footwear = picked.clothing.footwear
                spec.clothing.footwear_color = picked.clothing.footwear_color
        spec.export = batch.export.model_copy(deep=True)
        # In batch mode, if separate_library is requested, write ONE shared AnimationLibrary.glb for the whole crowd!
        if spec.export.animation_export_mode in ("separate_library", "both") and not shared_anim_written:
            first_asm = assemble_character(spec, assets=assets, for_preview=False)
            lib_path = output_dir / "Manas_Shared_AnimationLibrary.glb"
            lib_path.write_bytes(export_glb_bytes(first_asm, include_meshes=False, include_animations=True))
            shared_anim_written = True

        orig_anim_mode = spec.export.animation_export_mode
        if orig_anim_mode == "both":
            spec.export.animation_export_mode = "embedded"
        elif orig_anim_mode == "separate_library":
            spec.export.animation_export_mode = "embedded"
            spec.export.animations = []

        res = export_character_package(spec, output_dir, assets=assets)
        manifest_entries.append(
            {
                "index": i,
                "name": spec.name,
                "seed": seed,
                "gender": round(spec.body.gender, 2),
                "age": round(spec.body.age, 2),
                "wardrobe": {
                    "top": spec.clothing.top,
                    "bottom": spec.clothing.bottom,
                    "drape": spec.clothing.drape,
                    "hair": spec.hair.style,
                    "headwear": spec.hair.headwear,
                },
                "stats": res["stats"],
                "files": [pathlib.Path(f).name for f in res["files"]],
            }
        )

    # Copy Godot 4 helper script into the exported batch directory if available
    repo_godot = pathlib.Path(__file__).resolve().parents[2] / "godot_addon" / "manas_character_controller.gd"
    if repo_godot.exists():
        shutil.copy2(repo_godot, output_dir / "manas_character_controller.gd")

    manifest_path = output_dir / "manas_batch_manifest.json"
    manifest = {
        "generator": "Manas Batch NPC Factory",
        "count": batch.count,
        "shared_animation_library": "Manas_Shared_AnimationLibrary.glb" if shared_anim_written else None,
        "characters": manifest_entries,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    return {
        "output_dir": str(output_dir),
        "count": batch.count,
        "manifest": str(manifest_path),
        "shared_animation_library": str(output_dir / "Manas_Shared_AnimationLibrary.glb") if shared_anim_written else None,
        "characters": manifest_entries,
    }
