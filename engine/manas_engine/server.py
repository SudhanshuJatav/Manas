"""FastAPI backend server powering the Manas Desktop Studio & live 3D preview."""

from __future__ import annotations

import io
import json
import os
import pathlib
import tempfile
import zipfile
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from .assets import load_assets
from .batch import generate_batch_crowd
from .glb_exporter import assemble_character, export_character_package, export_glb_bytes
from .presets import get_presets, randomize_indian_character
from .schema import BatchSpec, CharacterSpec

from contextlib import asynccontextmanager
from fastapi.staticfiles import StaticFiles


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    load_assets()
    yield


app = FastAPI(title="Manas Character Studio Engine", version="1.0.0", lifespan=_lifespan)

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
    return {
        "status": "ok",
        "app": "Manas",
        "version": "1.0.0",
        "targets_loaded": len(assets.targets),
        "bones": len(assets.rig_bones),
    }


@app.get("/api/presets")
def list_presets():
    presets = get_presets()
    return {k: v.model_dump() for k, v in presets.items()}


class RandomizeRequest(BaseModel):
    seed: int = 42
    style_mode: str = "semi_realistic_midpoly"
    shading_mode: str = "smooth"
    gender_ratio_male: float = 0.5
    wardrobe_theme: str = "mixed_indian"
    region: Optional[str] = None


@app.post("/api/randomize")
def randomize(req: RandomizeRequest):
    regions = [req.region] if req.region and req.region != "any" else None
    spec = randomize_indian_character(
        seed=req.seed,
        style_mode=req.style_mode,
        shading_mode=req.shading_mode,
        gender_ratio_male=req.gender_ratio_male,
        wardrobe_theme=req.wardrobe_theme,
        regions=regions,  # type: ignore
    )
    return spec.model_dump()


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


@app.post("/api/export/disk")
def export_to_disk(req: ExportDiskRequest):
    """Export full Godot-ready package (GLB(s), AnimationLibrary, LODs, JSON spec) directly to a folder."""
    assets = load_assets()
    out_dir = pathlib.Path(req.output_dir).expanduser().resolve()
    res = export_character_package(req.spec, out_dir, assets=assets)
    return res


@app.post("/api/export/download")
def export_download(spec: CharacterSpec):
    """Export character package as single .glb (simple) or .zip (if multiple files: LODs / modular / AnimationLibrary)."""
    assets = load_assets()
    with tempfile.TemporaryDirectory(prefix="manas_exp_") as tmp:
        out_dir = pathlib.Path(tmp)
        res = export_character_package(spec, out_dir, assets=assets)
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

        # Bundle multiple GLBs + spec.json + Godot helper into a clean ZIP
        bio = io.BytesIO()
        with zipfile.ZipFile(bio, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for fpath in res["files"]:
                p = pathlib.Path(fpath)
                zf.write(p, arcname=p.name)
            godot_gd = pathlib.Path(__file__).resolve().parents[2] / "godot_addon" / "manas_character_controller.gd"
            if godot_gd.exists():
                zf.write(godot_gd, arcname="manas_character_controller.gd")
        safe_name = "".join(c if (c.isalnum() or c in "_-") else "_" for c in spec.name) or "Manas_Character"
        return Response(
            content=bio.getvalue(),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_name}_godot_pack.zip"',
                "X-Manas-Stats": json.dumps(res["stats"]),
                "Access-Control-Expose-Headers": "X-Manas-Stats, Content-Disposition",
            },
        )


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

    port = int(os.environ.get("MANAS_ENGINE_PORT", "18420"))
    host = os.environ.get("MANAS_ENGINE_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port, log_level="warning")


if __name__ == "__main__":
    run_cli()
