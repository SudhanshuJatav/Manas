"""
Manas v7.0 — 1-Click Blender Export & Native .blend Bridge
----------------------------------------------------------
Builds a true Blender-ready package (un-culled modular character .glb preserving intact body
underneath clothes, all 18 facial Shape Keys + 7 body Shape Keys, separate full-res PBR textures,
collections setup, fixed bone tails/rolls, live Blender IK Constraints, and Principled BSDF shaders).

If Blender is installed on the user's machine (auto-detected on Windows/Linux/macOS or via
MANAS_BLENDER_PATH), Manas can also invoke `blender --background` to produce a direct native `.blend`
file ready to double-click! Otherwise, it exports a zero-dependency `_Blender_Pack.zip` containing:
- `<Name>_Blender.glb`
- `manas_blender_import.py` (run directly in Blender -> Scripting or CLI)
- `manas_blender_addon.py` (install once in Blender Preferences -> Add-ons: File > Import > Manas Character)
- `<Name>_capsules.json` (Godot 4 / Blender physics collision capsules)
- `README_BLENDER.txt`
"""

from __future__ import annotations

import glob
import io
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import zipfile
from typing import Optional, Tuple

from .glb_exporter import assemble_character, compute_ragdoll_capsules, export_glb_bytes
from .schema import CharacterSpec


def detect_blender_executable() -> Optional[str]:
    """Auto-detect installed Blender executable across Windows, Linux, and macOS."""
    env_path = os.environ.get("MANAS_BLENDER_PATH", "").strip()
    if env_path and os.path.isfile(env_path):
        return env_path

    found = shutil.which("blender")
    if found:
        return found

    # Standard Windows Blender Foundation install directories (newest version first)
    win_candidates = sorted(
        glob.glob(r"C:\Program Files\Blender Foundation\Blender *\blender.exe")
        + glob.glob(r"C:\Program Files (x86)\Blender Foundation\Blender *\blender.exe"),
        reverse=True,
    )
    for cand in win_candidates:
        if os.path.isfile(cand):
            return cand

    # Standard macOS app bundle
    mac_path = "/Applications/Blender.app/Contents/MacOS/Blender"
    if os.path.isfile(mac_path):
        return mac_path

    return None


def generate_blender_import_script() -> str:
    """Standalone Blender 3.6–4.x Python script that imports a Manas GLB into a clean studio .blend scene."""
    return r'''"""
Manas v7.0 -> Blender 3.6 / 4.x Auto-Setup Script
Usage (CLI):
  blender --background --factory-startup --python manas_blender_import.py -- --glb Character_Blender.glb --out Character.blend
Usage (Inside Blender Scripting tab):
  Update GLB_PATH below (or place this script in the same folder as the .glb) and click Run Script!
"""
import os
import sys
import math
import bpy
from mathutils import Vector

def parse_args():
    argv = sys.argv
    glb_path = None
    out_blend = None
    if "--" in argv:
        extra = argv[argv.index("--") + 1:]
        i = 0
        while i < len(extra):
            if extra[i] == "--glb" and i + 1 < len(extra):
                glb_path = extra[i + 1]
                i += 2
            elif extra[i] == "--out" and i + 1 < len(extra):
                out_blend = extra[i + 1]
                i += 2
            else:
                i += 1
    if not glb_path:
        here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
        for fn in sorted(os.listdir(here)):
            if fn.lower().endswith(".glb"):
                glb_path = os.path.join(here, fn)
                break
    return glb_path, out_blend


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def move_to_collection(obj, target_col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    target_col.objects.link(obj)


def setup_manas_character(glb_path, out_blend=None, clear_scene=True):
    if clear_scene:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    bpy.ops.import_scene.gltf(
        filepath=glb_path,
        import_pack_images=True,
        bone_heuristic='TEMPERANCE',
        guess_original_bind_pose=True,
    )

    root_col = ensure_collection("Manas_Character")
    col_rig = ensure_collection("01_Rig", root_col)
    col_body = ensure_collection("02_Body_&_Face", root_col)
    col_wardrobe = ensure_collection("03_Wardrobe", root_col)
    col_groom = ensure_collection("04_Hair_&_Groom", root_col)

    armature = None
    for obj in list(bpy.data.objects):
        low = obj.name.lower()
        if obj.type == 'ARMATURE':
            armature = obj
            move_to_collection(obj, col_rig)
            obj.show_in_front = True
            obj.data.display_type = 'OCTAHEDRAL'
        elif obj.type == 'MESH':
            if any(k in low for k in ('hair', 'beard', 'eyebrow', 'gajra', 'headwear')):
                move_to_collection(obj, col_groom)
            elif any(k in low for k in ('top', 'bottom', 'drape', 'footwear', 'shoe', 'modesty', 'hardware', 'glass')):
                move_to_collection(obj, col_wardrobe)
            else:
                move_to_collection(obj, col_body)
            # Smooth shading on organic meshes
            if hasattr(obj.data, "polygons"):
                for p in obj.data.polygons:
                    p.use_smooth = True

    # Upgrade Principled BSDF Materials (Skin SSS, Hair Sheen, Eye Gloss!)
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue
        ml = mat.name.lower()
        if 'skin' in ml:
            for key in ('Subsurface Weight', 'Subsurface'):
                if key in bsdf.inputs:
                    bsdf.inputs[key].default_value = 0.14
                    break
            if 'Subsurface Scale' in bsdf.inputs:
                bsdf.inputs['Subsurface Scale'].default_value = 0.012
        elif 'eye' in ml:
            if 'Roughness' in bsdf.inputs:
                bsdf.inputs['Roughness'].default_value = 0.08
            for key in ('Coat Weight', 'Clearcoat'):
                if key in bsdf.inputs:
                    bsdf.inputs[key].default_value = 0.65
                    break
        elif any(k in ml for k in ('hair', 'beard', 'eyebrow')):
            for key in ('Sheen Weight', 'Sheen'):
                if key in bsdf.inputs:
                    bsdf.inputs[key].default_value = 0.45
                    break

    # Wire live Blender 2-Bone IK Constraints on Armature when IK helper bones exist!
    if armature is not None:
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.mode_set(mode='POSE')
        pbones = armature.pose.bones
        ik_specs = [
            ("LeftLowerArm", "IK_Hand_L", 2),
            ("RightLowerArm", "IK_Hand_R", 2),
            ("LeftLowerLeg", "IK_Foot_L", 2),
            ("RightLowerLeg", "IK_Foot_R", 2),
        ]
        for lower_name, target_name, chain_len in ik_specs:
            if lower_name in pbones and target_name in pbones:
                pb = pbones[lower_name]
                # Avoid duplicate constraints
                if not any(c.type == 'IK' for c in pb.constraints):
                    c = pb.constraints.new('IK')
                    c.name = f"Manas_IK_{target_name}"
                    c.target = armature
                    c.subtarget = target_name
                    c.chain_count = chain_len
                    # Start muted (influence=0) so embedded animations play identically; set to 1.0 when posing IK!
                    c.influence = 0.0
        bpy.ops.object.mode_set(mode='OBJECT')

    # Add clean 3-point studio lighting + camera for instant Blender preview
    if clear_scene:
        col_studio = ensure_collection("00_Studio_Lights")
        cam_data = bpy.data.cameras.new("Manas_Camera")
        cam_obj = bpy.data.objects.new("Manas_Camera", cam_data)
        cam_obj.location = (0.0, -3.2, 1.05)
        cam_obj.rotation_euler = (math.radians(88.0), 0.0, 0.0)
        col_studio.objects.link(cam_obj)
        bpy.context.scene.camera = cam_obj

        key_data = bpy.data.lights.new("Key_Light", type='AREA')
        key_data.energy = 160.0
        key_data.size = 1.6
        key_obj = bpy.data.objects.new("Key_Light", key_data)
        key_obj.location = (2.1, -2.4, 2.8)
        key_obj.rotation_euler = (math.radians(52), 0.0, math.radians(38))
        col_studio.objects.link(key_obj)

        rim_data = bpy.data.lights.new("Rim_Light", type='AREA')
        rim_data.energy = 90.0
        rim_data.size = 1.4
        rim_obj = bpy.data.objects.new("Rim_Light", rim_data)
        rim_obj.location = (-1.6, 2.5, 2.3)
        rim_obj.rotation_euler = (math.radians(-55), 0.0, math.radians(150))
        col_studio.objects.link(rim_obj)

    try:
        bpy.ops.file.pack_all()
    except Exception:
        pass

    if out_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(out_blend))
        print(f"[Manas] Saved native Blender scene -> {out_blend}")


if __name__ == "__main__":
    glb_p, out_p = parse_args()
    if glb_p and os.path.isfile(glb_p):
        setup_manas_character(glb_p, out_p, clear_scene=bool(out_p))
    else:
        print("[Manas] Could not locate .glb file. Pass -- --glb <path>")
'''


def generate_blender_addon_script() -> str:
    """Installable Blender 3.6–4.x Add-on: File > Import > Manas Character (.glb)."""
    return r'''bl_info = {
    "name": "Manas Character Importer (v7.0)",
    "author": "Manas Character Studio",
    "version": (7, 0, 0),
    "blender": (3, 6, 0),
    "location": "File > Import > Manas Character (.glb)",
    "description": "One-click import of Manas characters with Collections, Skin SSS, Shape Keys, and Rigify-style IK Constraints",
    "category": "Import-Export",
}

import bpy
from bpy_extras.io_utils import ImportHelper
from bpy.props import StringProperty, BoolProperty


class IMPORT_OT_manas_character(bpy.types.Operator, ImportHelper):
    bl_idname = "import_scene.manas_character"
    bl_label = "Import Manas Character (.glb)"
    bl_options = {'REGISTER', 'UNDO'}

    filename_ext = ".glb"
    filter_glob: StringProperty(default="*.glb;*.gltf", options={'HIDDEN'})
    enable_ik_constraints: BoolProperty(
        name="Enable Live IK Constraints Immediately",
        description="Set IK constraint influence to 1.0 on import (leave OFF if playing embedded animations)",
        default=False,
    )

    def execute(self, context):
        bpy.ops.import_scene.gltf(
            filepath=self.filepath,
            import_pack_images=True,
            bone_heuristic='TEMPERANCE',
            guess_original_bind_pose=True,
        )
        root_col = bpy.data.collections.new("Manas_Character")
        context.scene.collection.children.link(root_col)
        col_rig = bpy.data.collections.new("01_Rig")
        col_body = bpy.data.collections.new("02_Body_&_Face")
        col_wardrobe = bpy.data.collections.new("03_Wardrobe")
        col_groom = bpy.data.collections.new("04_Hair_&_Groom")
        for c in (col_rig, col_body, col_wardrobe, col_groom):
            root_col.children.link(c)

        armature = None
        for obj in list(context.selected_objects):
            low = obj.name.lower()
            target = col_body
            if obj.type == 'ARMATURE':
                armature = obj
                target = col_rig
                obj.show_in_front = True
            elif any(k in low for k in ('hair', 'beard', 'eyebrow', 'gajra', 'headwear')):
                target = col_groom
            elif any(k in low for k in ('top', 'bottom', 'drape', 'footwear', 'shoe', 'modesty', 'hardware', 'glass')):
                target = col_wardrobe
            for c in list(obj.users_collection):
                c.objects.unlink(obj)
            target.objects.link(obj)

        for mat in bpy.data.materials:
            if not mat.use_nodes or not mat.node_tree:
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not bsdf:
                continue
            ml = mat.name.lower()
            if 'skin' in ml:
                for key in ('Subsurface Weight', 'Subsurface'):
                    if key in bsdf.inputs:
                        bsdf.inputs[key].default_value = 0.14
                        break
            elif any(k in ml for k in ('hair', 'beard', 'eyebrow')):
                for key in ('Sheen Weight', 'Sheen'):
                    if key in bsdf.inputs:
                        bsdf.inputs[key].default_value = 0.45
                        break

        if armature is not None:
            context.view_layer.objects.active = armature
            bpy.ops.object.mode_set(mode='POSE')
            pbones = armature.pose.bones
            for lower_name, target_name in (
                ("LeftLowerArm", "IK_Hand_L"),
                ("RightLowerArm", "IK_Hand_R"),
                ("LeftLowerLeg", "IK_Foot_L"),
                ("RightLowerLeg", "IK_Foot_R"),
            ):
                if lower_name in pbones and target_name in pbones:
                    pb = pbones[lower_name]
                    if not any(c.type == 'IK' for c in pb.constraints):
                        c = pb.constraints.new('IK')
                        c.name = f"Manas_IK_{target_name}"
                        c.target = armature
                        c.subtarget = target_name
                        c.chain_count = 2
                        c.influence = 1.0 if self.enable_ik_constraints else 0.0
            bpy.ops.object.mode_set(mode='OBJECT')

        self.report({'INFO'}, f"Imported Manas Character from {self.filepath}")
        return {'FINISHED'}


def menu_func_import(self, context):
    self.layout.operator(IMPORT_OT_manas_character.bl_idname, text="Manas Character (.glb)")


def register():
    bpy.utils.register_class(IMPORT_OT_manas_character)
    bpy.types.TOPBAR_MT_file_import.append(menu_func_import)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(menu_func_import)
    bpy.utils.unregister_class(IMPORT_OT_manas_character)


if __name__ == "__main__":
    register()
'''


def export_blender_package(
    spec: CharacterSpec,
    prefer_native_blend: bool = True,
) -> Tuple[bytes, str, str]:
    """
    Build a 1-click Blender export:
    - Always creates an un-culled, modular, multi-material .glb with intact body, all 18 facial Shape Keys,
      and full animations so tweaking clothes/hair/weights in Blender is completely non-destructive!
    - If `prefer_native_blend=True` and local Blender is installed, converts directly to a native `.blend` file!
    - Otherwise returns a clean `<Name>_Blender_Pack.zip` with the `.glb`, `manas_blender_import.py`,
      `manas_blender_addon.py`, `capsules.json`, and `README_BLENDER.txt`.

    Returns: (file_bytes, filename, media_type)
    """
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in (spec.name or "Manas_Character").strip()) or "Manas_Character"

    bl_spec = spec.model_copy(deep=True)
    bl_spec.clothing.cull_hidden_body = False  # Keep intact skin underneath clothes for Blender tweaking!
    bl_spec.export.export_mode = "modular_parts"  # Keep Body, Top, Bottom, Shoes, Hair, Beard, Brows separate!
    bl_spec.export.material_mode = "multi_material"  # Separate Principled BSDF materials per slot!
    bl_spec.export.include_blendshapes = True
    bl_spec.export.include_ik_helpers = True

    assembled = assemble_character(bl_spec, for_preview=False)
    glb_bytes = export_glb_bytes(assembled, include_meshes=True, include_animations=True)
    capsules = compute_ragdoll_capsules(assembled.bones)
    import_script = generate_blender_import_script()
    addon_script = generate_blender_addon_script()

    blender_exe = detect_blender_executable() if prefer_native_blend else None
    if blender_exe:
        try:
            with tempfile.TemporaryDirectory(prefix="manas_blend_") as td:
                td_path = pathlib.Path(td)
                glb_path = td_path / f"{safe_name}_Blender.glb"
                py_path = td_path / "manas_blender_import.py"
                blend_path = td_path / f"{safe_name}.blend"
                glb_path.write_bytes(glb_bytes)
                py_path.write_text(import_script, encoding="utf-8")
                res = subprocess.run(
                    [
                        blender_exe,
                        "--background",
                        "--factory-startup",
                        "--python",
                        str(py_path),
                        "--",
                        "--glb",
                        str(glb_path),
                        "--out",
                        str(blend_path),
                    ],
                    capture_output=True,
                    timeout=90,
                )
                if res.returncode == 0 and blend_path.is_file() and blend_path.stat().st_size > 1024:
                    return blend_path.read_bytes(), f"{safe_name}.blend", "application/octet-stream"
        except Exception:
            pass  # Fall back seamlessly to Blender Pack .zip

    readme = f"""Manas v7.0 — Blender Export Pack for {safe_name}
=================================================

Contents:
  1. {safe_name}_Blender.glb   -> Full un-culled modular character (intact body under clothes,
                                  separate Top/Bottom/Shoes/Hair/Beard/Brows, 18 facial Shape Keys,
                                  53-bone Mixamo/Godot Armature + Rigify-style IK helper bones).
  2. manas_blender_import.py   -> Run via CLI or Blender Scripting tab to auto-build Collections,
                                  Principled BSDF Skin SSS / Hair Sheen shaders, and live IK constraints.
  3. manas_blender_addon.py    -> Install once in Blender (Edit > Preferences > Add-ons > Install...)
                                  to get `File > Import > Manas Character (.glb)` forever!
  4. {safe_name}_capsules.json -> Exact bone-relative hitbox/ragdoll capsule bounds.

Quickest 1-Step CLI Command (creates a native .blend file):
  blender --background --factory-startup --python manas_blender_import.py -- --glb {safe_name}_Blender.glb --out {safe_name}.blend
"""

    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"{safe_name}_Blender.glb", glb_bytes)
        zf.writestr("manas_blender_import.py", import_script)
        zf.writestr("manas_blender_addon.py", addon_script)
        zf.writestr(f"{safe_name}_capsules.json", json.dumps(capsules, indent=2))
        zf.writestr("README_BLENDER.txt", readme)

    return zbuf.getvalue(), f"{safe_name}_Blender_Pack.zip", "application/zip"
