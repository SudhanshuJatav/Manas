"""FastAPI backend server powering Manas v3 Desktop Studio, Live 3D Preview, Asset Catalog, and Reusable Animation Library."""

from __future__ import annotations

import io
import json
import os
import pathlib
import tempfile
import zipfile
from contextlib import asynccontextmanager
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .assets import load_assets
from .batch import generate_batch_crowd
from .blender_exporter import detect_blender_executable, export_blender_package
from .cloth_sewing import FABRIC_PHYSICS, get_uv_pattern_guides
from .glb_exporter import (
    assemble_character,
    compute_ragdoll_capsules,
    export_character_package,
    export_glb_bytes,
    export_modular_asset_glb,
    export_modular_clothing_glb,
)
from .mhclo_loader import (
    load_free_mesh_library,
    load_mhclo_library,
    register_baked_hair_loom_mesh,
    register_custom_mesh_file,
    register_user_mhclo,
)
from .presets import get_presets, randomize_filtered, randomize_indian_character
from .schema import (
    BatchSpec,
    CharacterSpec,
    CustomAnimationClip,
    RandomizeFilters,
    SavedCharacterProject,
    SavedHairstyleItem,
    SavedWardrobeItem,
)
from .skin_textiles import CLIPART_CATALOG


def _resolve_library_dir(env_var: str, folder_name: str) -> pathlib.Path:
    env_dir = os.environ.get(env_var)
    p = pathlib.Path(env_dir) if env_dir else (pathlib.Path(__file__).resolve().parents[2] / folder_name)
    try:
        p.mkdir(parents=True, exist_ok=True)
        probe = p / ".write_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return p
    except Exception:
        fallback = pathlib.Path(tempfile.gettempdir()) / f"manas_{folder_name}"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


def _resolve_anim_library_dir() -> pathlib.Path:
    return _resolve_library_dir("MANAS_ANIM_LIB_DIR", "saved_animations")


def _resolve_wardrobe_library_dir() -> pathlib.Path:
    return _resolve_library_dir("MANAS_WARDROBE_DIR", "saved_wardrobe")


def _resolve_hair_library_dir() -> pathlib.Path:
    return _resolve_library_dir("MANAS_HAIR_DIR", "saved_hairstyles")


def _resolve_characters_library_dir() -> pathlib.Path:
    return _resolve_library_dir("MANAS_CHARACTERS_DIR", "saved_characters")


def _safe_slug(name: str) -> str:
    clean = "".join(c if (c.isalnum() or c in "_-") else "_" for c in name.strip())
    return clean or "Manas_Item"


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    load_assets()
    load_mhclo_library()
    yield


app = FastAPI(title="Manas Character Studio Engine", version="7.0.1", lifespan=_lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Manas-Stats", "Content-Disposition"],
)


@app.get("/api/health")
def health():
    assets = load_assets()
    mh_lib = load_mhclo_library()
    blender_exe = detect_blender_executable()
    return {
        "status": "ok",
        "app": "Manas",
        "version": "7.0.1",
        "targets_loaded": len(assets.targets),
        "bones": len(assets.rig_bones),
        "mhclo_assets": len(mh_lib),
        "blender_installed": bool(blender_exe),
        "blender_path": blender_exe,
    }


@app.get("/api/assets/catalog")
def get_assets_catalog():
    """Return built-in clip art stamps + bundled/user CC0 MakeHuman `.mhclo` & custom `.obj/.glb` assets."""
    mh_lib = load_mhclo_library()
    free_lib = load_free_mesh_library()
    mh_items = [
        {
            "asset_id": a.asset_id,
            "category": a.category,
            "label": a.label,
            "verts": int(len(a.v_indices)),
            "tris": int(len(a.indices)),
            "kind": "mhclo",
        }
        for a in mh_lib.values()
    ] + [
        {
            "asset_id": f.asset_id,
            "category": f.category,
            "label": f.label,
            "verts": int(len(f.positions)),
            "tris": int(len(f.indices)),
            "kind": "free_mesh",
        }
        for f in free_lib.values()
    ]
    return {
        "cliparts": CLIPART_CATALOG,
        "mhclo_assets": mh_items,
    }


class MHCloUploadRequest(BaseModel):
    asset_id: str
    category: str = "top"
    label: str = "Custom MakeHuman Garment"
    mhclo_text: str
    obj_text: str


@app.post("/api/mhclo/upload")
def upload_mhclo_asset(req: MHCloUploadRequest):
    aid = "user_" + _safe_slug(req.asset_id)
    try:
        asset = register_user_mhclo(aid, req.category, req.label, req.mhclo_text, req.obj_text)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid .mhclo/.obj file: {exc}") from exc
    return {
        "asset_id": asset.asset_id,
        "category": asset.category,
        "label": asset.label,
        "verts": int(len(asset.v_indices)),
        "tris": int(len(asset.indices)),
    }


@app.post("/api/custom-asset/upload")
async def upload_custom_mesh_file(
    file: UploadFile = File(...),
    category: str = Form("top"),
    label: str = Form("Custom 3D Asset"),
):
    """Effortless 1-click upload for ANY `.obj`, `.glb`, `.gltf`, or MakeHuman `.zip` garment/shoe/hair/hat!"""
    raw = await file.read()
    fname = file.filename or "custom.obj"
    aid = "custom_" + _safe_slug(label or pathlib.Path(fname).stem)
    try:
        info = register_custom_mesh_file(aid, category, label or pathlib.Path(fname).stem, raw, fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not import {fname}: {exc}") from exc
    return {**info, "category": category, "label": label or pathlib.Path(fname).stem}


@app.get("/api/presets")
def list_presets():
    presets = get_presets()
    return {k: v.model_dump() for k, v in presets.items()}


class RandomizeRequest(BaseModel):
    seed: int = 42
    style_mode: str = "semi_realistic_midpoly"
    shading_mode: str = "smooth"
    gender_ratio_male: float = 0.5
    wardrobe_theme: str = "mixed"


@app.post("/api/randomize")
def randomize(req: RandomizeRequest):
    spec = randomize_indian_character(
        seed=req.seed,
        style_mode=req.style_mode,
        shading_mode=req.shading_mode,
        gender_ratio_male=req.gender_ratio_male,
        wardrobe_theme=req.wardrobe_theme,
    )
    return spec.model_dump()


@app.post("/api/randomize/filtered")
def randomize_with_filters(filters: RandomizeFilters):
    spec = randomize_filtered(filters)
    return spec.model_dump()


# --- Persistent Reusable Animation Library (works across ANY character!) ---


@app.get("/api/animations/library")
def list_saved_animations():
    lib_dir = _resolve_anim_library_dir()
    clips: List[dict] = []
    for p in sorted(lib_dir.glob("*.manas_anim.json")):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            clip = CustomAnimationClip.model_validate(data)
            clips.append(clip.model_dump())
        except Exception:
            continue
    return {"clips": clips}


@app.post("/api/animations/library")
def save_animation_to_library(clip: CustomAnimationClip):
    lib_dir = _resolve_anim_library_dir()
    slug = _safe_slug(clip.name)
    out_path = lib_dir / f"{slug}.manas_anim.json"
    out_path.write_text(clip.model_dump_json(indent=2), encoding="utf-8")
    return {"saved": True, "name": clip.name, "file": out_path.name}


@app.delete("/api/animations/library/{clip_name}")
def delete_animation_from_library(clip_name: str):
    lib_dir = _resolve_anim_library_dir()
    slug = _safe_slug(clip_name)
    target = lib_dir / f"{slug}.manas_anim.json"
    if target.exists():
        target.unlink()
        return {"deleted": True, "name": clip_name}
    # Fallback search by clip.name inside files
    for p in lib_dir.glob("*.manas_anim.json"):
        try:
            if json.loads(p.read_text(encoding="utf-8")).get("name") == clip_name:
                p.unlink()
                return {"deleted": True, "name": clip_name}
        except Exception:
            continue
    raise HTTPException(status_code=404, detail=f"Animation '{clip_name}' not found")


@app.post("/api/animations/export_library_glb")
def export_animation_library_glb(spec: CharacterSpec):
    """Export ONLY skeleton + selected built-in & custom animations as a reusable Godot 4 AnimationLibrary.glb."""
    assets = load_assets()
    assembled = assemble_character(spec, assets=assets, for_preview=True)
    glb = export_glb_bytes(assembled, include_meshes=False, include_animations=True)
    safe_name = _safe_slug(spec.name)
    return Response(
        content=glb,
        media_type="model/gltf-binary",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}_AnimationLibrary.glb"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


@app.get("/api/wardrobe/uv-guides")
def wardrobe_uv_guides(slot: str = "top", style: str = "sewn_kurta"):
    return {
        "slot": slot,
        "style": style,
        "guides": get_uv_pattern_guides(slot, style),
        "fabrics": {k: {"label": v.label, "stiffness": v.stiffness, "bend": v.bend, "gravity": v.gravity_scale} for k, v in FABRIC_PHYSICS.items()},
    }


def load_saved_wardrobe_items() -> list:
    lib_dir = _resolve_wardrobe_library_dir()
    items = []
    for p in sorted(lib_dir.glob("*.json")):
        try:
            items.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    return items


@app.get("/api/wardrobe/library")
def list_saved_wardrobe():
    return {"items": load_saved_wardrobe_items()}


@app.post("/api/wardrobe/library")
def save_wardrobe_item(item: SavedWardrobeItem):
    lib_dir = _resolve_wardrobe_library_dir()
    slug = _safe_slug(item.name)
    out = lib_dir / f"{slug}.json"
    out.write_text(item.model_dump_json(indent=2), encoding="utf-8")
    return {"saved": True, "name": item.name, "slot": item.slot, "path": str(out)}


@app.delete("/api/wardrobe/library/{item_name}")
def delete_wardrobe_item(item_name: str):
    lib_dir = _resolve_wardrobe_library_dir()
    slug = _safe_slug(item_name)
    target = lib_dir / f"{slug}.json"
    if target.exists():
        target.unlink()
        return {"deleted": True, "name": item_name}
    return {"deleted": False, "name": item_name}


class BakeClothPatternRequest(BaseModel):
    name: str = "Custom_Sewn_Garment"
    slot: str = "top"  # "top" | "bottom" | "drape" | "footwear" | "headgear"
    positions: List[float]
    uvs: List[float]
    indices: List[int]
    vert_thickness_m: Optional[List[float]] = None
    buttons: List[dict] = Field(default_factory=list)


@app.post("/api/wardrobe/bake-pattern")
def bake_custom_cloth_pattern(req: BakeClothPatternRequest):
    """Register & persist a live-simulated 2D cloth/shoe/headgear pattern mesh with per-vertex thickness, 3D buttons & k-NN rigging."""
    import numpy as np
    from .mhclo_loader import register_baked_pattern_mesh

    slot = req.slot if req.slot in ("top", "bottom", "drape", "footwear", "headgear") else "top"
    slug = _safe_slug(req.name)
    aid = f"pattern_{slot}_{slug}"
    vt = np.asarray(req.vert_thickness_m, dtype=np.float32) if req.vert_thickness_m else None
    res = register_baked_pattern_mesh(
        asset_id=aid,
        category=slot,
        label=req.name,
        positions=np.asarray(req.positions, dtype=np.float32),
        uvs=np.asarray(req.uvs, dtype=np.float32),
        indices=np.asarray(req.indices, dtype=np.uint32),
        vert_thickness=vt,
        buttons=req.buttons,
    )
    return {"baked": True, "slot": slot, **res}


@app.get("/api/hair/library")
def list_saved_hairstyles():
    lib_dir = _resolve_hair_library_dir()
    items = []
    for p in sorted(lib_dir.glob("*.json")):
        try:
            items.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    return {"items": items}


@app.post("/api/hair/library")
def save_hairstyle_item(item: SavedHairstyleItem):
    lib_dir = _resolve_hair_library_dir()
    slug = _safe_slug(item.name)
    out = lib_dir / f"{slug}.json"
    out.write_text(item.model_dump_json(indent=2), encoding="utf-8")
    return {"saved": True, "name": item.name, "path": str(out)}


@app.delete("/api/hair/library/{item_name}")
def delete_hairstyle_item(item_name: str):
    lib_dir = _resolve_hair_library_dir()
    slug = _safe_slug(item_name)
    target = lib_dir / f"{slug}.json"
    if target.exists():
        target.unlink()
        return {"deleted": True, "name": item_name}
    return {"deleted": False, "name": item_name}


@app.post("/api/preview")
def preview_glb(spec: CharacterSpec):
    """Build live 3D GLB for Three.js viewport with X-Manas-Stats header."""
    assets = load_assets()
    assembled = assemble_character(spec, assets=assets, for_preview=True)
    glb = export_glb_bytes(assembled, include_meshes=True, include_animations=True)
    return Response(
        content=glb,
        media_type="model/gltf-binary",
        headers={
            "X-Manas-Stats": json.dumps(assembled.stats),
            "Access-Control-Expose-Headers": "X-Manas-Stats",
        },
    )


class ExportDiskRequest(BaseModel):
    spec: CharacterSpec
    output_dir: str
    custom_filename: Optional[str] = None


@app.post("/api/export/disk")
def export_to_disk(req: ExportDiskRequest):
    assets = load_assets()
    out_dir = pathlib.Path(req.output_dir).expanduser().resolve()
    res = export_character_package(req.spec, out_dir, assets=assets, custom_filename=req.custom_filename)
    return res


@app.post("/api/export/download")
def export_download(spec: CharacterSpec, filename: Optional[str] = None):
    assets = load_assets()
    with tempfile.TemporaryDirectory(prefix="manas_exp_") as tmp:
        out_dir = pathlib.Path(tmp)
        res = export_character_package(spec, out_dir, assets=assets, custom_filename=filename)
        glb_files = [pathlib.Path(f) for f in res["files"] if f.endswith(".glb")]

        if len(glb_files) == 1 and not spec.export.generate_lods and spec.export.animation_export_mode == "embedded":
            data = glb_files[0].read_bytes()
            return Response(
                content=data,
                media_type="model/gltf-binary",
                headers={
                    "Content-Disposition": f'attachment; filename="{glb_files[0].name}"',
                    "X-Manas-Stats": json.dumps(res["stats"]),
                    "Access-Control-Expose-Headers": "X-Manas-Stats, Content-Disposition",
                },
            )

        bio = io.BytesIO()
        with zipfile.ZipFile(bio, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for fpath in res["files"]:
                p = pathlib.Path(fpath)
                zf.write(p, arcname=p.name)
            godot_gd = pathlib.Path(__file__).resolve().parents[2] / "godot_addon" / "manas_character_controller.gd"
            if godot_gd.exists():
                zf.write(godot_gd, arcname="manas_character_controller.gd")
        raw_stem = (filename or spec.name or "Manas_Character").strip()
        if raw_stem.lower().endswith(".glb"):
            raw_stem = raw_stem[:-4]
        safe_name = _safe_slug(raw_stem)
        return Response(
            content=bio.getvalue(),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_name}_godot_pack.zip"',
                "X-Manas-Stats": json.dumps(res["stats"]),
                "Access-Control-Expose-Headers": "X-Manas-Stats, Content-Disposition",
            },
        )


class HairLoomBakeRequest(BaseModel):
    name: str = "Custom_Hair_Loom"
    category: str = "hair"  # "hair" | "beard" | "eyebrows"
    geometry_mode: str = "stylized_locks"  # "stylized_locks" | "alpha_cards"
    positions: List[float]
    uvs: List[float]
    indices: List[int]
    albedo_b64: Optional[str] = None
    normal_b64: Optional[str] = None
    head_anchor: Optional[List[float]] = None
    head_radius: float = 0.088


@app.post("/api/hair-loom/bake")
def bake_hair_loom_asset(req: HairLoomBakeRequest):
    """Register and persist a sculpted 3D Hair Loom, Beard Loom, or Eyebrows mesh with its UV strand atlas."""
    import numpy as np

    cat = req.category if req.category in ("hair", "beard", "eyebrows") else "hair"
    aid = f"hairloom_{cat}_" + _safe_slug(req.name)
    try:
        pos = np.asarray(req.positions, dtype=np.float32).reshape(-1, 3)
        uv = np.asarray(req.uvs, dtype=np.float32).reshape(-1, 2)
        idx = np.asarray(req.indices, dtype=np.uint32).reshape(-1, 3)
        return register_baked_hair_loom_mesh(
            asset_id=aid,
            category=cat,
            label=req.name,
            positions=pos,
            uvs=uv,
            indices=idx,
            geometry_mode=req.geometry_mode,
            albedo_b64=req.albedo_b64,
            normal_b64=req.normal_b64,
            head_anchor=req.head_anchor,
            head_radius=req.head_radius,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not bake Hair Loom mesh: {exc}") from exc


class ModularAssetExportRequest(BaseModel):
    spec: CharacterSpec
    asset_kind: str = "hair"  # "hair" | "beard" | "hair_and_beard"
    attach_mode: str = "head_attachment"  # "head_attachment" | "skinned"
    custom_filename: Optional[str] = None


@app.post("/api/export/modular-asset")
def export_modular_asset(req: ModularAssetExportRequest):
    """Export a standalone Hair-Only, Beard-Only, or Hair+Beard .glb for modular NPC swapping in Godot 4."""
    assets = load_assets()
    try:
        glb_bytes, stats = export_modular_asset_glb(
            req.spec,
            asset_kind=req.asset_kind,
            attach_mode=req.attach_mode,
            assets=assets,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    raw = (req.custom_filename or f"{req.spec.name}_{req.asset_kind}").strip()
    if raw.lower().endswith(".glb"):
        raw = raw[:-4]
    fname = f"{_safe_slug(raw)}.glb"
    return Response(
        content=glb_bytes,
        media_type="model/gltf-binary",
        headers={
            "Content-Disposition": f'attachment; filename="{fname}"',
            "X-Manas-Stats": json.dumps(stats),
            "Access-Control-Expose-Headers": "X-Manas-Stats, Content-Disposition",
        },
    )


class BlenderExportRequest(BaseModel):
    spec: CharacterSpec
    prefer_native_blend: bool = True
    custom_filename: Optional[str] = None


@app.post("/api/export/blender")
def export_for_blender(req: BlenderExportRequest):
    """Export 1-click Blender Pack (.zip + Blender 4.x Add-on & auto-setup script) or native .blend if Blender is installed."""
    sp = req.spec.model_copy(deep=True)
    if req.custom_filename:
        sp.name = req.custom_filename
    data, fname, media = export_blender_package(sp, prefer_native_blend=req.prefer_native_blend)
    return Response(
        content=data,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="{fname}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


class ModularClothingExportRequest(BaseModel):
    spec: CharacterSpec
    slot: str = "top"  # top | bottom | drape | footwear | headwear
    custom_filename: Optional[str] = None


@app.post("/api/export/modular-clothing")
def export_modular_clothing(req: ModularClothingExportRequest):
    """Export a standalone rigged clothing piece (.glb) sharing the exact 53-bone Manas skeleton."""
    try:
        glb_bytes, stats = export_modular_clothing_glb(req.spec, slot=req.slot)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    raw = (req.custom_filename or f"{req.spec.name}_{req.slot}").strip()
    if raw.lower().endswith(".glb"):
        raw = raw[:-4]
    fname = f"{_safe_slug(raw)}.glb"
    return Response(
        content=glb_bytes,
        media_type="model/gltf-binary",
        headers={
            "Content-Disposition": f'attachment; filename="{fname}"',
            "X-Manas-Stats": json.dumps(stats),
            "Access-Control-Expose-Headers": "X-Manas-Stats, Content-Disposition",
        },
    )


@app.post("/api/export/capsules")
def export_collision_capsules(spec: CharacterSpec):
    """Return exact bone-relative collision / ragdoll capsules for Godot 4 PhysicalBoneSimulator3D & hitboxes."""
    assembled = assemble_character(spec, for_preview=True)
    return compute_ragdoll_capsules(assembled.bones)


@app.get("/api/characters")
def list_saved_characters():
    """List saved .manas Character Projects from the persistent Character Library."""
    cdir = _resolve_characters_library_dir()
    items = []
    for p in sorted(cdir.glob("*.manas.json"), key=lambda x: x.stat().st_mtime, reverse=True):
        try:
            items.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    return {"items": items}


@app.post("/api/characters")
def save_character_project(proj: SavedCharacterProject):
    """Save or overwrite a full .manas Character Project (spec, thumbnail, hair draft, cloth slot drafts, tags)."""
    from datetime import datetime, timezone

    cdir = _resolve_characters_library_dir()
    slug = _safe_slug(proj.name)
    proj.updated_at = datetime.now(timezone.utc).isoformat()
    out = cdir / f"{slug}.manas.json"
    out.write_text(proj.model_dump_json(indent=2), encoding="utf-8")
    return {"status": "saved", "name": proj.name, "slug": slug, "updated_at": proj.updated_at}


@app.delete("/api/characters/{name}")
def delete_character_project(name: str):
    cdir = _resolve_characters_library_dir()
    slug = _safe_slug(name)
    target = cdir / f"{slug}.manas.json"
    if target.exists():
        target.unlink()
    return {"status": "deleted", "name": name}


@app.post("/api/batch/disk")
def batch_to_disk(batch: BatchSpec):
    if not batch.output_dir:
        raise HTTPException(status_code=400, detail="output_dir is required")
    out_dir = pathlib.Path(batch.output_dir).expanduser().resolve()
    return generate_batch_crowd(batch, out_dir)


@app.post("/api/batch/download")
def batch_download(batch: BatchSpec):
    with tempfile.TemporaryDirectory(prefix="manas_batch_") as tmp:
        out_dir = pathlib.Path(tmp)
        generate_batch_crowd(batch, out_dir)
        bio = io.BytesIO()
        with zipfile.ZipFile(bio, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for p in sorted(out_dir.iterdir()):
                if p.is_file():
                    zf.write(p, arcname=p.name)
        return Response(
            content=bio.getvalue(),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="Manas_Crowd_{batch.count}_NPCs.zip"',
                "Access-Control-Expose-Headers": "Content-Disposition",
            },
        )


_UI_DIST = pathlib.Path(__file__).resolve().parents[2] / "app" / "dist"
if _UI_DIST.exists():
    app.mount("/", StaticFiles(directory=str(_UI_DIST), html=True), name="studio_ui")


def run_cli():
    import uvicorn

    if "PORT" in os.environ:
        port = int(os.environ["PORT"])
        host = "0.0.0.0"
    else:
        port = int(os.environ.get("MANAS_ENGINE_PORT", "18420"))
        host = os.environ.get("MANAS_ENGINE_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port, log_level="warning")


if __name__ == "__main__":
    run_cli()
