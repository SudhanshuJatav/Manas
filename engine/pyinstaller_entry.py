"""Standalone PyInstaller entrypoint for the Manas 3D Engine binary (manas-engine.exe)."""

from __future__ import annotations

import multiprocessing
import os
import sys

# Ensure frozen PyInstaller builds include all dynamic uvicorn/starlette/scipy/PIL backends
import uvicorn
import uvicorn.lifespan.on
import uvicorn.lifespan.off
import uvicorn.logging
import uvicorn.loops.auto
import uvicorn.protocols.http.auto
import uvicorn.protocols.http.h11_impl
import uvicorn.protocols.websockets.auto
import scipy.spatial
import trimesh
import trimesh.exchange.obj
import trimesh.exchange.gltf
import fast_simplification
import pygltflib
import multipart
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

from manas_engine.server import app


def main() -> None:
    multiprocessing.freeze_support()
    port = int(os.environ.get("MANAS_ENGINE_PORT", "18420"))
    host = os.environ.get("MANAS_ENGINE_HOST", "127.0.0.1")
    uvicorn.run(app, host=host, port=port, log_level="warning", workers=1)


if __name__ == "__main__":
    main()
