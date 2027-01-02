"""
Spec-compliant glTF 2.0 (.glb) binary exporter & full character assembly pipeline for Godot 4.

Supports:
- Both Stylized Low-Poly and Semi-Realistic Mid-Poly (+ High-Detail) modes
- Both Smooth / Crisp Stylized and Flat-Faceted shading
- Both Baked Single-Mesh (with ORM single-atlas 1 draw call!) AND Modular Parts modes
- Both Embedded Animations AND Separate Shared Godot AnimationLibrary .glb
- Optional Runtime Blendshapes (Morph Targets) preserved in GLB
- Optional LOD0 / LOD1 / LOD2 generation
"""

from __future__ import annotations

import io
import json
import pathlib
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
import pygltflib as gltf
from scipy.spatial import cKDTree

from .assets import ManasAssets, load_assets
from .clothing import build_clothing
from .hair import build_hair_and_accessories
from .mesh_ops import (
    MeshPart,
    compute_smooth_normals,
    convert_to_flat_faceted,
    extract_submesh_from_makehuman,
    merge_mesh_parts,
    simplify_mesh_part,
)
from .morpher import compute_morphed_vertices, compute_runtime_morph_deltas
from .rig_animations import AnimationClipData, RigBone, build_rig_from_morphed_verts, generate_animations
from .schema import CharacterSpec
from .skin_textiles import (
    PBRMaterialTextures,
    generate_eye_textures,
    generate_footwear_textures,
    generate_hair_loom_textures,
    generate_hair_textures,
    generate_hardware_palette_material,
    generate_skin_textures,
    generate_solid_material,
    generate_textile_textures,
    pack_orm_atlas,
)


@dataclass
class AssembledCharacter:
    spec: CharacterSpec
    parts: List[MeshPart]
    materials: Dict[str, PBRMaterialTextures]
    bones: List[RigBone]
    animations: List[AnimationClipData]
    stats: dict


def _remap_part_uvs_to_atlas(part: MeshPart, uv_rects: Dict[str, Tuple[float, float, float, float]]) -> MeshPart:
    rect = uv_rects.get(part.material_name)
    if rect is None or len(part.uvs) == 0:
        return part
    u0, v0, us, vs = rect
    uvs = np.clip(part.uvs, 0.0, 1.0)
    new_uvs = np.stack([u0 + uvs[:, 0] * us, v0 + uvs[:, 1] * vs], axis=1).astype(np.float32)
    return MeshPart(
        name=part.name,
        material_name="Manas_Atlas",
        positions=part.positions,
        normals=part.normals,
        uvs=new_uvs,
        indices=part.indices,
        joints=part.joints,
        weights=part.weights,
        morph_deltas=part.morph_deltas,
        double_sided=part.double_sided,
    )


def assemble_character(
    spec: CharacterSpec,
    assets: Optional[ManasAssets] = None,
    lod_scale: float = 1.0,
    for_preview: bool = False,
) -> AssembledCharacter:
    """Run the complete Manas pipeline: Morph -> Cloth -> Hair -> Simplify -> Shade -> Rig -> Animate."""
    if assets is None:
        assets = load_assets()

    verts_m, _ = compute_morphed_vertices(assets, spec)
    morph_deltas_full = (
        compute_runtime_morph_deltas(assets, spec, verts_m, face_only=for_preview)
        if spec.export.include_blendshapes
        else None
    )

    # 1. Build Clothing (allocates spring bones starting at index 53)
    next_sb = len(assets.rig_bones)
    cloth_res = build_clothing(
        assets, verts_m, spec, morph_deltas_full=morph_deltas_full, next_spring_bone_idx=next_sb
    )
    sb_count = sum(len(v) for v in cloth_res.spring_chains.values())
    next_sb += sb_count

    # 2. Build Hair, Facial Hair, Headwear & Glasses (passing morph deltas so 3D beards sync with mouth/jaw!)
    hair_res = build_hair_and_accessories(
        assets, verts_m, spec, next_spring_bone_idx=next_sb, morph_deltas_full=morph_deltas_full
    )
    all_spring_chains = {**cloth_res.spring_chains, **hair_res.spring_chains}

    # 3. Extract Body (with hidden-body faces culled!) and Eyeballs
    body_grp = assets.groups["body"]
    visible_body_mask = ~cloth_res.hidden_body_face_mask
    body_part = extract_submesh_from_makehuman(
        name="Body",
        material_name="Skin",
        all_verts=verts_m,
        all_uvs=assets.base_uvs,
        all_joints=assets.joints,
        all_weights=assets.weights,
        tris_v=body_grp["tris_v"],
        tris_vt=body_grp["tris_vt"],
        face_mask=visible_body_mask,
        morph_deltas_full=morph_deltas_full,
        double_sided=False,
    )

    eye_parts = []
    for side in ("l", "r"):
        eg = assets.groups[f"helper_{side}_eye"]
        ep = extract_submesh_from_makehuman(
            name=f"Eye_{side}",
            material_name="Eyes",
            all_verts=verts_m,
            all_uvs=assets.base_uvs,
            all_joints=assets.joints,
            all_weights=assets.weights,
            tris_v=eg["tris_v"],
            tris_vt=eg["tris_vt"],
            morph_deltas_full=morph_deltas_full,
        )
        # Remap eye UVs cleanly into spherical front projection so iris faces +Z!
        if len(ep.positions) > 0:
            center = ep.positions.mean(axis=0)
            rel = ep.positions - center
            r = np.linalg.norm(rel, axis=1, keepdims=True)
            rel = rel / np.where(r < 1e-6, 1.0, r)
            ep.uvs = np.stack([0.5 + rel[:, 0] * 0.45, 0.5 - rel[:, 1] * 0.45], axis=1).astype(np.float32)
        eye_parts.append(ep)
    eyes_merged = merge_mesh_parts(eye_parts, name="Eyes", material_name="Eyes")

    # 4. Extremity-Safe Poly Optimization (NEVER crushes fingers, feet, or sculpted Saree/clothing pleats!)
    from .mesh_ops import simplify_body_preserving_extremities

    if lod_scale < 0.99:
        # LOD1/LOD2 decimation
        target_b = max(1400, int(len(body_part.indices) * lod_scale))
        body_part = simplify_mesh_part(body_part, target_tris=target_b, preserve_uv_seams=True, aggressiveness=5)
        processed_cloth = [
            simplify_mesh_part(cp, target_tris=max(400, int(len(cp.indices) * lod_scale)), preserve_uv_seams=True)
            if cp.name in ("Top", "Bottom", "Drape")
            else cp
            for cp in cloth_res.parts
        ]
    else:
        body_part = simplify_body_preserving_extremities(body_part, assets.bone_name_to_idx, spec.style_mode)
        processed_cloth = cloth_res.parts
        if spec.style_mode == "stylized_lowpoly":
            processed_cloth = [
                simplify_mesh_part(cp, target_tris=1800, preserve_uv_seams=True, aggressiveness=4)
                if (cp.name in ("Top", "Bottom") and len(cp.indices) > 2200)
                else cp
                for cp in processed_cloth
            ]

    # 4b. Multi-Layer Garment Anti-Clipping Solver (Body -> Modesty -> Bottom -> Top -> Drape!)
    # Ensures long T-shirts, kurtas, shirts & outer drapes NEVER clip or Z-fight with overlapping pants/skirts!
    processed_cloth = resolve_clothing_layer_clipping(processed_cloth, body_part)

    raw_parts: List[MeshPart] = [body_part, eyes_merged] + processed_cloth + hair_res.parts
    raw_parts = [p for p in raw_parts if len(p.positions) > 0 and len(p.indices) > 0]

    # 5. Shading Mode (Flat-Faceted Low-Poly vs Smooth/Crisp)
    if spec.shading_mode == "flat_faceted":
        raw_parts = [
            convert_to_flat_faceted(p) if p.name != "Eyes" else p for p in raw_parts
        ]

    # 6. Generate PBR Materials
    tex_size = 512 if for_preview else min(1024, spec.export.texture_size)
    used_mats = {p.material_name for p in raw_parts}
    materials: Dict[str, PBRMaterialTextures] = {}

    from .mhclo_loader import load_free_mesh_library
    free_lib = load_free_mesh_library()

    if "Skin" in used_mats:
        materials["Skin"] = generate_skin_textures(spec, size=tex_size)
    if "Eyes" in used_mats:
        materials["Eyes"] = generate_eye_textures(spec, size=128)
    if "Modesty" in used_mats:
        mod_mat = generate_solid_material("Modesty", "#23252a", roughness=0.88, metallic=0.0)
        mod_mat.double_sided = True
        materials["Modesty"] = mod_mat
    if "Hair" in used_mats:
        h_id = spec.hair.hair_custom_mhclo
        if h_id and h_id in free_lib and free_lib[h_id].is_hair_loom:
            hl = free_lib[h_id]
            materials["Hair"] = generate_hair_loom_textures(
                "Hair", spec, geometry_mode=hl.geometry_mode, albedo_b64=hl.albedo_b64, normal_b64=hl.normal_b64, size=tex_size
            )
        else:
            materials["Hair"] = generate_hair_textures(spec, size=256)
    if "Beard" in used_mats:
        b_id = spec.hair.beard_custom_mhclo
        if b_id and b_id in free_lib and free_lib[b_id].is_hair_loom:
            bl = free_lib[b_id]
            materials["Beard"] = generate_hair_loom_textures(
                "Beard", spec, geometry_mode=bl.geometry_mode, albedo_b64=bl.albedo_b64, normal_b64=bl.normal_b64, size=tex_size
            )
        else:
            bm = generate_hair_textures(spec, size=256)
            bm.name = "Beard"
            materials["Beard"] = bm
    if "Eyebrows" in used_mats:
        e_id = spec.hair.eyebrows_custom_mhclo
        if e_id and e_id in free_lib and free_lib[e_id].is_hair_loom:
            el = free_lib[e_id]
            materials["Eyebrows"] = generate_hair_loom_textures(
                "Eyebrows", spec, geometry_mode=el.geometry_mode, albedo_b64=el.albedo_b64, normal_b64=el.normal_b64, size=tex_size
            )
        else:
            em = generate_hair_textures(spec, size=256)
            em.name = "Eyebrows"
            materials["Eyebrows"] = em
    if "Gajra" in used_mats:
        materials["Gajra"] = generate_solid_material("Gajra", "#f7f4e8", roughness=0.72)
    if "HairAccessory" in used_mats:
        materials["HairAccessory"] = generate_solid_material("HairAccessory", spec.hair.accessory_color, roughness=0.38, metallic=0.15)
    if "Top" in used_mats:
        materials["Top"] = generate_textile_textures(
            "Top", spec.clothing.top_textile, seed=spec.seed + 11, size=tex_size, double_sided=True
        )
    if "Bottom" in used_mats:
        materials["Bottom"] = generate_textile_textures(
            "Bottom", spec.clothing.bottom_textile, seed=spec.seed + 22, size=tex_size, double_sided=True
        )
    if "Drape" in used_mats:
        materials["Drape"] = generate_textile_textures(
            "Drape", spec.clothing.drape_textile, seed=spec.seed + 33, size=tex_size, double_sided=True
        )
    if "Footwear" in used_mats:
        materials["Footwear"] = generate_footwear_textures(
            spec.clothing.footwear,
            spec.clothing.footwear_color,
            spec.clothing.footwear_accent,
            seed=spec.seed + 77,
            size=256,
            custom_texture_b64=spec.clothing.footwear_custom_texture_b64,
            custom_texture_scale=spec.clothing.footwear_custom_texture_scale,
            custom_texture_blend=spec.clothing.footwear_custom_texture_blend,
        )
    if "Headwear" in used_mats:
        from .schema import GarmentTextile
        hw_tex = GarmentTextile(
            primary_color=spec.hair.headwear_color,
            accent_color=spec.hair.headwear_accent,
            pattern="zari_border" if spec.hair.headwear == "rajasthani_pagdi" else "solid_cotton",
            wear=0.06,
            custom_texture_b64=spec.hair.custom_headwear_texture_b64,
            custom_texture_blend=spec.hair.custom_headwear_blend,
        )
        materials["Headwear"] = generate_textile_textures(
            "Headwear", hw_tex, seed=spec.seed + 44, size=256, double_sided=True
        )
    if "HeadwearAccent" in used_mats:
        materials["HeadwearAccent"] = generate_solid_material("HeadwearAccent", spec.hair.headwear_accent, roughness=0.78)
    if "Glasses" in used_mats:
        materials["Glasses"] = generate_solid_material("Glasses", spec.skin.glasses_color, roughness=0.25, metallic=0.75)

    # Tier 1 Baked Pattern 3D Button / Rivet Hardware Palettes
    hw_slots = (
        ("Top_Hardware", spec.clothing.top_custom_mhclo),
        ("Bottom_Hardware", spec.clothing.bottom_custom_mhclo),
        ("Drape_Hardware", spec.clothing.drape_custom_mhclo),
    )
    if any(m in used_mats for m, _ in hw_slots):
        for mat_name, aid in hw_slots:
            if mat_name in used_mats and aid and aid in free_lib:
                materials[mat_name] = generate_hardware_palette_material(mat_name, free_lib[aid].buttons)

    # 7. Material Packing & Mesh Merging (keep Alpha-Card Hair/Beard separate from opaque ORM atlas so transparency never breaks!)
    final_parts = raw_parts
    final_materials = materials

    if spec.export.material_mode == "orm_atlas" and not for_preview:
        opaque_mats = {k: v for k, v in materials.items() if v.alpha_mode == "OPAQUE"}
        alpha_mats = {k: v for k, v in materials.items() if v.alpha_mode != "OPAQUE"}
        if opaque_mats:
            atlas_mat, uv_rects = pack_orm_atlas(opaque_mats, atlas_size=spec.export.texture_size)
            opaque_parts = [_remap_part_uvs_to_atlas(p, uv_rects) for p in raw_parts if p.material_name in opaque_mats]
            alpha_parts = [p for p in raw_parts if p.material_name in alpha_mats]
            final_materials = {"Manas_Atlas": atlas_mat, **alpha_mats}
            if spec.export.export_mode == "baked_single":
                merged_opaque = [merge_mesh_parts(opaque_parts, name=spec.name, material_name="Manas_Atlas")] if opaque_parts else []
                final_parts = merged_opaque + alpha_parts
            else:
                final_parts = opaque_parts + alpha_parts
    else:
        if spec.export.export_mode == "baked_single" and not for_preview:
            by_mat: Dict[str, List[MeshPart]] = {}
            for p in raw_parts:
                by_mat.setdefault(p.material_name, []).append(p)
            final_parts = [
                merge_mesh_parts(plist, name=f"{spec.name}_{mname}", material_name=mname)
                for mname, plist in by_mat.items()
            ]

    # 8. Build Skeleton (+ Spring Chains + Rigify-Style IK Helper Bones) & Synthesize Animations
    bones = build_rig_from_morphed_verts(
        assets,
        verts_m,
        spec.export.rig_type,
        all_spring_chains,
        include_ik_helpers=spec.export.include_ik_helpers,
    )
    animations = generate_animations(bones, spec.export.animations, spec, assets=assets)

    total_tris = int(sum(len(p.indices) for p in final_parts))
    total_verts = int(sum(len(p.positions) for p in final_parts))
    body_h = float(verts_m[assets.groups["body"]["verts"], 1].max())
    ik_count = sum(1 for b in bones if b.internal_name.startswith(("IK_", "Pole_", "CTRL_")))
    stats = {
        "triangles": total_tris,
        "vertices": total_verts,
        "draw_calls": len(final_parts),
        "materials": len(final_materials),
        "bones": len(bones),
        "spring_bones": sb_count,
        "ik_helper_bones": ik_count,
        "animations": [a.name for a in animations],
        "height_m": round(body_h, 3),
        "hidden_body_tris_culled": int(cloth_res.hidden_body_face_mask.sum()),
        "style_mode": spec.style_mode,
        "rig_type": spec.export.rig_type,
    }

    return AssembledCharacter(
        spec=spec,
        parts=final_parts,
        materials=final_materials,
        bones=bones,
        animations=animations,
        stats=stats,
    )


class _BinBuilder:
    """Helper that packs 4-byte aligned binary buffers and creates glTF BufferViews & Accessors."""

    def __init__(self) -> None:
        self.buf = bytearray()
        self.buffer_views: List[gltf.BufferView] = []
        self.accessors: List[gltf.Accessor] = []

    def _pad4(self) -> None:
        rem = len(self.buf) % 4
        if rem:
            self.buf.extend(b"\x00" * (4 - rem))

    def add_bytes(self, data: bytes, target: Optional[int] = None) -> int:
        self._pad4()
        offset = len(self.buf)
        self.buf.extend(data)
        self._pad4()
        bv_idx = len(self.buffer_views)
        self.buffer_views.append(
            gltf.BufferView(buffer=0, byteOffset=offset, byteLength=len(data), target=target)
        )
        return bv_idx

    def add_array(
        self,
        arr: np.ndarray,
        accessor_type: str,
        component_type: int,
        target: Optional[int] = None,
        include_minmax: bool = False,
    ) -> int:
        raw = np.ascontiguousarray(arr).tobytes()
        bv_idx = self.add_bytes(raw, target=target)
        acc_kwargs = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": int(arr.shape[0]),
            "type": accessor_type,
        }
        if include_minmax and len(arr) > 0:
            if arr.ndim == 1:
                acc_kwargs["min"] = [float(arr.min())]
                acc_kwargs["max"] = [float(arr.max())]
            else:
                acc_kwargs["min"] = [float(x) for x in arr.min(axis=0)]
                acc_kwargs["max"] = [float(x) for x in arr.max(axis=0)]
        acc_idx = len(self.accessors)
        self.accessors.append(gltf.Accessor(**acc_kwargs))
        return acc_idx


def _pil_to_png_bytes(img) -> bytes:
    bio = io.BytesIO()
    img.save(bio, format="PNG", optimize=True)
    return bio.getvalue()


def export_glb_bytes(
    assembled: AssembledCharacter,
    include_meshes: bool = True,
    include_animations: bool = True,
) -> bytes:
    """
    Serialize an AssembledCharacter to a clean, Godot 4 & Three.js validated glTF 2.0 binary (.glb).
    Set `include_meshes=False, include_animations=True` to export a standalone Godot AnimationLibrary .glb!
    """
    bb = _BinBuilder()
    images: List[gltf.Image] = []
    textures: List[gltf.Texture] = []
    samplers: List[gltf.Sampler] = [
        gltf.Sampler(magFilter=gltf.LINEAR, minFilter=gltf.LINEAR_MIPMAP_LINEAR, wrapS=gltf.REPEAT, wrapT=gltf.REPEAT)
    ]
    materials_gltf: List[gltf.Material] = []
    mat_name_to_idx: Dict[str, int] = {}

    if include_meshes:
        for mname, mat in assembled.materials.items():
            # Albedo image
            alb_bv = bb.add_bytes(_pil_to_png_bytes(mat.albedo))
            alb_img_idx = len(images)
            images.append(gltf.Image(bufferView=alb_bv, mimeType="image/png", name=f"{mname}_Albedo"))
            alb_tex_idx = len(textures)
            textures.append(gltf.Texture(sampler=0, source=alb_img_idx))

            # ORM image (R=AO, G=Roughness, B=Metallic)
            orm_bv = bb.add_bytes(_pil_to_png_bytes(mat.orm))
            orm_img_idx = len(images)
            images.append(gltf.Image(bufferView=orm_bv, mimeType="image/png", name=f"{mname}_ORM"))
            orm_tex_idx = len(textures)
            textures.append(gltf.Texture(sampler=0, source=orm_img_idx))

            # Optional tangent-space Normal Map (topstitching, seam puckering, borders & fold creases!)
            normal_tex_info = None
            if mat.normal is not None:
                nrm_bv = bb.add_bytes(_pil_to_png_bytes(mat.normal))
                nrm_img_idx = len(images)
                images.append(gltf.Image(bufferView=nrm_bv, mimeType="image/png", name=f"{mname}_Normal"))
                nrm_tex_idx = len(textures)
                textures.append(gltf.Texture(sampler=0, source=nrm_img_idx))
                normal_tex_info = gltf.NormalMaterialTexture(index=nrm_tex_idx, scale=1.0)

            mat_idx = len(materials_gltf)
            mat_name_to_idx[mname] = mat_idx
            mat_kwargs = dict(
                name=mname,
                pbrMetallicRoughness=gltf.PbrMetallicRoughness(
                    baseColorFactor=list(mat.base_color_factor),
                    baseColorTexture=gltf.TextureInfo(index=alb_tex_idx),
                    metallicFactor=mat.metallic_factor,
                    roughnessFactor=mat.roughness_factor,
                    metallicRoughnessTexture=gltf.TextureInfo(index=orm_tex_idx),
                ),
                normalTexture=normal_tex_info,
                occlusionTexture=gltf.OcclusionTextureInfo(index=orm_tex_idx, strength=0.85),
                doubleSided=mat.double_sided,
            )
            if mat.alpha_mode != "OPAQUE":
                mat_kwargs["alphaMode"] = mat.alpha_mode
                if mat.alpha_mode == "MASK":
                    mat_kwargs["alphaCutoff"] = float(mat.alpha_cutoff)
            materials_gltf.append(gltf.Material(**mat_kwargs))

    # Build Nodes: Node 0 = Armature Root wrapper, followed by all Bone Nodes
    nodes: List[gltf.Node] = []
    armature_node_idx = 0
    nodes.append(gltf.Node(name="Armature", children=[]))

    bone_node_indices: List[int] = []
    for b in assembled.bones:
        n_idx = len(nodes)
        bone_node_indices.append(n_idx)
        nodes.append(
            gltf.Node(
                name=b.export_name,
                translation=[float(b.local_pos[0]), float(b.local_pos[1]), float(b.local_pos[2])],
                rotation=[0.0, 0.0, 0.0, 1.0],
                children=[],
            )
        )

    for b, n_idx in zip(assembled.bones, bone_node_indices):
        if b.parent_index < 0:
            nodes[armature_node_idx].children.append(n_idx)
        else:
            p_node_idx = bone_node_indices[b.parent_index]
            nodes[p_node_idx].children.append(n_idx)

    # Inverse Bind Matrices (column-major 4x4 float32 for translation-only identity rest joints)
    ibms = np.zeros((len(assembled.bones), 16), dtype=np.float32)
    for i, b in enumerate(assembled.bones):
        ibms[i] = [
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 1.0, 0.0,
            -float(b.world_pos[0]), -float(b.world_pos[1]), -float(b.world_pos[2]), 1.0,
        ]
    ibm_acc = bb.add_array(ibms, accessor_type=gltf.MAT4, component_type=gltf.FLOAT)

    skins: List[gltf.Skin] = [
        gltf.Skin(
            name="ManasSkeleton",
            inverseBindMatrices=ibm_acc,
            joints=bone_node_indices,
            skeleton=bone_node_indices[0],
        )
    ]

    meshes_gltf: List[gltf.Mesh] = []
    scene_root_nodes = [armature_node_idx]

    if include_meshes:
        for part in assembled.parts:
            pos_acc = bb.add_array(
                part.positions.astype(np.float32),
                gltf.VEC3,
                gltf.FLOAT,
                target=gltf.ARRAY_BUFFER,
                include_minmax=True,
            )
            nrm_acc = bb.add_array(
                part.normals.astype(np.float32),
                gltf.VEC3,
                gltf.FLOAT,
                target=gltf.ARRAY_BUFFER,
            )
            uv_acc = bb.add_array(
                part.uvs.astype(np.float32),
                gltf.VEC2,
                gltf.FLOAT,
                target=gltf.ARRAY_BUFFER,
            )
            jnt_acc = bb.add_array(
                part.joints.astype(np.uint8),
                gltf.VEC4,
                gltf.UNSIGNED_BYTE,
                target=gltf.ARRAY_BUFFER,
            )
            wgt_acc = bb.add_array(
                part.weights.astype(np.float32),
                gltf.VEC4,
                gltf.FLOAT,
                target=gltf.ARRAY_BUFFER,
            )
            idx_flat = part.indices.reshape(-1).astype(np.uint32)
            idx_acc = bb.add_array(
                idx_flat,
                gltf.SCALAR,
                gltf.UNSIGNED_INT,
                target=gltf.ELEMENT_ARRAY_BUFFER,
                include_minmax=True,
            )

            targets_list = []
            target_names = []
            if part.morph_deltas:
                for mname, d_arr in part.morph_deltas.items():
                    if len(d_arr) == len(part.positions):
                        d_acc = bb.add_array(
                            d_arr.astype(np.float32),
                            gltf.VEC3,
                            gltf.FLOAT,
                            target=gltf.ARRAY_BUFFER,
                            include_minmax=True,
                        )
                        targets_list.append(gltf.Attributes(POSITION=d_acc))
                        target_names.append(mname)

            prim = gltf.Primitive(
                attributes=gltf.Attributes(
                    POSITION=pos_acc,
                    NORMAL=nrm_acc,
                    TEXCOORD_0=uv_acc,
                    JOINTS_0=jnt_acc,
                    WEIGHTS_0=wgt_acc,
                ),
                indices=idx_acc,
                material=mat_name_to_idx.get(part.material_name, 0),
                targets=targets_list if targets_list else None,
            )
            mesh_idx = len(meshes_gltf)
            mesh_obj = gltf.Mesh(
                name=part.name,
                primitives=[prim],
                weights=[0.0] * len(target_names) if target_names else None,
                extras={"targetNames": target_names} if target_names else None,
            )
            meshes_gltf.append(mesh_obj)

            mesh_node_idx = len(nodes)
            nodes.append(gltf.Node(name=part.name, mesh=mesh_idx, skin=0))
            nodes[armature_node_idx].children.append(mesh_node_idx)

    # Animations
    anims_gltf: List[gltf.Animation] = []
    if include_animations and assembled.animations:
        for clip in assembled.animations:
            samplers_a: List[gltf.AnimationSampler] = []
            channels_a: List[gltf.AnimationChannel] = []
            for ch in clip.channels:
                t_acc = bb.add_array(
                    ch.times.astype(np.float32),
                    gltf.SCALAR,
                    gltf.FLOAT,
                    include_minmax=True,
                )
                v_type = gltf.VEC4 if ch.path == "rotation" else gltf.VEC3
                v_acc = bb.add_array(ch.values.astype(np.float32), v_type, gltf.FLOAT)
                s_idx = len(samplers_a)
                samplers_a.append(
                    gltf.AnimationSampler(input=t_acc, output=v_acc, interpolation="LINEAR")
                )
                channels_a.append(
                    gltf.AnimationChannel(
                        sampler=s_idx,
                        target=gltf.AnimationChannelTarget(
                            node=bone_node_indices[ch.bone_index],
                            path=ch.path,
                        ),
                    )
                )
            anims_gltf.append(gltf.Animation(name=clip.name, samplers=samplers_a, channels=channels_a))

    # Clean empty children lists (glTF spec forbids empty children arrays!)
    for n in nodes:
        if n.children is not None and len(n.children) == 0:
            n.children = None

    doc = gltf.GLTF2(
        asset=gltf.Asset(
            version="2.0",
            generator="Manas 7.0 (Blender-Native Indie & Godot 4 Character Studio)",
            extras={"manas_stats": assembled.stats},
        ),
        scene=0,
        scenes=[gltf.Scene(name=assembled.spec.name, nodes=scene_root_nodes)],
        nodes=nodes,
        meshes=meshes_gltf if meshes_gltf else None,
        skins=skins if include_meshes else None,
        materials=materials_gltf if materials_gltf else None,
        textures=textures if textures else None,
        images=images if images else None,
        samplers=samplers if textures else None,
        animations=anims_gltf if anims_gltf else None,
        accessors=bb.accessors,
        bufferViews=bb.buffer_views,
        buffers=[gltf.Buffer(byteLength=len(bb.buf))],
    )
    doc.set_binary_blob(bytes(bb.buf))
    return b"".join(doc.save_to_bytes())


def export_character_package(
    spec: CharacterSpec,
    output_dir: pathlib.Path,
    assets: Optional[ManasAssets] = None,
    custom_filename: Optional[str] = None,
) -> dict:
    """
    Export full Godot-ready package to disk respecting all 'give both' options:
    - Baked single-mesh AND/OR modular parts
    - Embedded animations AND/OR separate Manas_AnimationLibrary.glb
    - Optional LOD0/LOD1/LOD2 files
    - Metadata JSON manifest
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    raw_name = (custom_filename or spec.name or "Manas_Character").strip()
    if raw_name.lower().endswith(".glb"):
        raw_name = raw_name[:-4]
    elif raw_name.lower().endswith(".zip"):
        raw_name = raw_name[:-4]
    safe_name = "".join(c if (c.isalnum() or c in "_- ") else "_" for c in raw_name).strip(" _.") or "Manas_Character"
    exported_files: List[str] = []

    modes = ["baked_single", "modular_parts"] if spec.export.export_mode == "both" else [spec.export.export_mode]
    embed_anims = spec.export.animation_export_mode in ("embedded", "both")
    separate_anims = spec.export.animation_export_mode in ("separate_library", "both")

    last_stats = {}
    first_assembled: Optional[AssembledCharacter] = None

    for mode in modes:
        sub_spec = spec.model_copy(deep=True)
        sub_spec.export.export_mode = mode  # type: ignore
        suffix = "" if len(modes) == 1 else f"_{mode}"

        lods = [(0, 1.0), (1, 0.55), (2, 0.28)] if spec.export.generate_lods else [(0, 1.0)]
        for lod_i, lod_scale in lods:
            assembled = assemble_character(sub_spec, assets=assets, lod_scale=lod_scale, for_preview=False)
            if first_assembled is None:
                first_assembled = assembled
            last_stats = assembled.stats
            lod_tag = f"_LOD{lod_i}" if spec.export.generate_lods else ""
            out_path = output_dir / f"{safe_name}{suffix}{lod_tag}.glb"
            glb_data = export_glb_bytes(assembled, include_meshes=True, include_animations=embed_anims)
            out_path.write_bytes(glb_data)
            exported_files.append(str(out_path))

    if separate_anims and first_assembled is not None:
        anim_path = output_dir / f"{safe_name}_AnimationLibrary.glb"
        anim_glb = export_glb_bytes(first_assembled, include_meshes=False, include_animations=True)
        anim_path.write_bytes(anim_glb)
        exported_files.append(str(anim_path))

    meta_path = output_dir / f"{safe_name}_spec.json"
    meta_path.write_text(
        json.dumps({"spec": spec.model_dump(), "stats": last_stats, "files": exported_files}, indent=2),
        encoding="utf-8",
    )
    exported_files.append(str(meta_path))

    return {"files": exported_files, "stats": last_stats, "output_dir": str(output_dir)}


def export_modular_asset_glb(
    spec: CharacterSpec,
    asset_kind: str = "hair",  # "hair" | "beard" | "hair_and_beard"
    attach_mode: str = "head_attachment",  # "head_attachment" | "skinned"
    assets: Optional[ManasAssets] = None,
) -> Tuple[bytes, dict]:
    """
    Export a standalone modular Hair-only, Beard-only, or Hair+Beard .glb for dynamic NPC swapping in Godot 4!
    - `head_attachment`: Centered cleanly at the character's Head bone origin (0 bones; drop straight into a
      Godot `BoneAttachment3D` attached to `Head` on any Manas character!).
    - `skinned`: Includes the full 53-bone Manas skeleton + weights + talking morph targets for beards.
    """
    if assets is None:
        assets = load_assets()

    sub_spec = spec.model_copy(deep=True)
    sub_spec.export.export_mode = "modular_parts"
    sub_spec.export.material_mode = "multi_material"
    assembled = assemble_character(sub_spec, assets=assets, lod_scale=1.0, for_preview=False)

    hair_mats = {"Hair", "Gajra", "HairAccessory", "Headwear", "HeadwearAccent"}
    beard_mats = {"Beard"}
    brow_mats = {"Eyebrows"}
    if asset_kind == "hair":
        keep_mats = hair_mats
    elif asset_kind == "beard":
        keep_mats = beard_mats
    elif asset_kind == "eyebrows":
        keep_mats = brow_mats
    else:
        keep_mats = hair_mats | beard_mats | brow_mats

    selected_parts = [p for p in assembled.parts if p.material_name in keep_mats and len(p.positions) > 0]
    if not selected_parts:
        raise ValueError(f"No 3D {asset_kind.replace('_', ' ')} mesh is currently active on this character.")

    selected_mats = {p.material_name: assembled.materials[p.material_name] for p in selected_parts if p.material_name in assembled.materials}

    if attach_mode == "skinned":
        mod_char = AssembledCharacter(
            spec=sub_spec,
            parts=selected_parts,
            materials=selected_mats,
            bones=assembled.bones,
            animations=[],
            stats={
                "asset_kind": asset_kind,
                "attach_mode": "skinned",
                "triangles": int(sum(len(p.indices) for p in selected_parts)),
                "vertices": int(sum(len(p.positions) for p in selected_parts)),
                "bones": len(assembled.bones),
            },
        )
        return export_glb_bytes(mod_char, include_meshes=True, include_animations=False), mod_char.stats

    # Lightweight Head-Origin BoneAttachment3D standalone .glb (zero skeleton bloat!)
    head_bone = next((b for b in assembled.bones if b.internal_name == "head"), None)
    head_origin = np.asarray(head_bone.world_pos, dtype=np.float32) if head_bone is not None else np.zeros(3, dtype=np.float32)

    bb = _BinBuilder()
    images: List[gltf.Image] = []
    textures: List[gltf.Texture] = []
    samplers: List[gltf.Sampler] = [
        gltf.Sampler(magFilter=gltf.LINEAR, minFilter=gltf.LINEAR_MIPMAP_LINEAR, wrapS=gltf.REPEAT, wrapT=gltf.REPEAT)
    ]
    materials_gltf: List[gltf.Material] = []
    mat_name_to_idx: Dict[str, int] = {}

    for mname, mat in selected_mats.items():
        alb_bv = bb.add_bytes(_pil_to_png_bytes(mat.albedo))
        alb_img_idx = len(images)
        images.append(gltf.Image(bufferView=alb_bv, mimeType="image/png", name=f"{mname}_Albedo"))
        alb_tex_idx = len(textures)
        textures.append(gltf.Texture(sampler=0, source=alb_img_idx))

        orm_bv = bb.add_bytes(_pil_to_png_bytes(mat.orm))
        orm_img_idx = len(images)
        images.append(gltf.Image(bufferView=orm_bv, mimeType="image/png", name=f"{mname}_ORM"))
        orm_tex_idx = len(textures)
        textures.append(gltf.Texture(sampler=0, source=orm_img_idx))

        normal_tex_info = None
        if mat.normal is not None:
            nrm_bv = bb.add_bytes(_pil_to_png_bytes(mat.normal))
            nrm_img_idx = len(images)
            images.append(gltf.Image(bufferView=nrm_bv, mimeType="image/png", name=f"{mname}_Normal"))
            nrm_tex_idx = len(textures)
            textures.append(gltf.Texture(sampler=0, source=nrm_img_idx))
            normal_tex_info = gltf.NormalMaterialTexture(index=nrm_tex_idx, scale=1.0)

        mat_kwargs = dict(
            name=mname,
            pbrMetallicRoughness=gltf.PbrMetallicRoughness(
                baseColorFactor=list(mat.base_color_factor),
                baseColorTexture=gltf.TextureInfo(index=alb_tex_idx),
                metallicFactor=mat.metallic_factor,
                roughnessFactor=mat.roughness_factor,
                metallicRoughnessTexture=gltf.TextureInfo(index=orm_tex_idx),
            ),
            normalTexture=normal_tex_info,
            occlusionTexture=gltf.OcclusionTextureInfo(index=orm_tex_idx, strength=0.85),
            doubleSided=mat.double_sided,
        )
        if mat.alpha_mode != "OPAQUE":
            mat_kwargs["alphaMode"] = mat.alpha_mode
            if mat.alpha_mode == "MASK":
                mat_kwargs["alphaCutoff"] = float(mat.alpha_cutoff)
        mat_name_to_idx[mname] = len(materials_gltf)
        materials_gltf.append(gltf.Material(**mat_kwargs))

    nodes: List[gltf.Node] = []
    meshes_gltf: List[gltf.Mesh] = []
    root_children: List[int] = []
    nodes.append(gltf.Node(name=f"Manas_{asset_kind}_HeadMount", children=root_children))

    for part in selected_parts:
        local_pos = (part.positions - head_origin[None, :]).astype(np.float32)
        pos_acc = bb.add_array(local_pos, gltf.VEC3, gltf.FLOAT, gltf.ARRAY_BUFFER, include_minmax=True)
        nrm_acc = bb.add_array(part.normals.astype(np.float32), gltf.VEC3, gltf.FLOAT, gltf.ARRAY_BUFFER)
        uv_acc = bb.add_array(part.uvs.astype(np.float32), gltf.VEC2, gltf.FLOAT, gltf.ARRAY_BUFFER)
        idx_acc = bb.add_array(part.indices.reshape(-1).astype(np.uint32), gltf.SCALAR, gltf.UNSIGNED_INT, gltf.ELEMENT_ARRAY_BUFFER)

        targets_gltf = []
        target_names = []
        for mname_key, delta_arr in part.morph_deltas.items():
            if len(delta_arr) == len(local_pos):
                d_acc = bb.add_array(delta_arr.astype(np.float32), gltf.VEC3, gltf.FLOAT, gltf.ARRAY_BUFFER, include_minmax=True)
                targets_gltf.append(gltf.Attributes(POSITION=d_acc))
                target_names.append(mname_key)

        prim = gltf.Primitive(
            attributes=gltf.Attributes(POSITION=pos_acc, NORMAL=nrm_acc, TEXCOORD_0=uv_acc),
            indices=idx_acc,
            material=mat_name_to_idx.get(part.material_name, 0),
            targets=targets_gltf if targets_gltf else None,
        )
        mesh_idx = len(meshes_gltf)
        meshes_gltf.append(
            gltf.Mesh(
                name=part.name,
                primitives=[prim],
                weights=[0.0] * len(targets_gltf) if targets_gltf else None,
                extras={"targetNames": target_names} if target_names else None,
            )
        )
        node_idx = len(nodes)
        nodes.append(gltf.Node(name=part.name, mesh=mesh_idx))
        root_children.append(node_idx)

    stats = {
        "asset_kind": asset_kind,
        "attach_mode": "head_attachment",
        "triangles": int(sum(len(p.indices) for p in selected_parts)),
        "vertices": int(sum(len(p.positions) for p in selected_parts)),
        "bones": 0,
    }
    doc = gltf.GLTF2(
        asset=gltf.Asset(
            version="2.0",
            generator="Manas 7.0 (Modular Asset Exporter for Godot 4 & Blender)",
            extras={"manas_modular_asset": stats},
        ),
        scene=0,
        scenes=[gltf.Scene(name=f"Manas_{asset_kind}", nodes=[0])],
        nodes=nodes,
        meshes=meshes_gltf,
        materials=materials_gltf,
        textures=textures,
        images=images,
        samplers=samplers,
        accessors=bb.accessors,
        bufferViews=bb.buffer_views,
        buffers=[gltf.Buffer(byteLength=len(bb.buf))],
    )
    doc.set_binary_blob(bytes(bb.buf))
    return b"".join(doc.save_to_bytes()), stats


# ---------------------------------------------------------------------------
# Manas v7.0 — Multi-Layer Garment Anti-Clipping Solver (Zero Overlap Clip!)
# ---------------------------------------------------------------------------

def _push_outer_part_over_inner(
    outer: MeshPart,
    inner_verts: np.ndarray,
    inner_norms: np.ndarray,
    min_clearance_m: float = 0.0068,
    max_search_m: float = 0.036,
    smooth_passes: int = 2,
) -> MeshPart:
    """
    Push any outer garment vertex (e.g., long T-shirt/kurta) that dips inside or within
    `min_clearance_m` of an inner layer (e.g., pants/skirt waistband) cleanly outward along the
    inner surface normal, with smooth boundary diffusion so fabric transitions organically with ZERO clipping!
    """
    if len(outer.positions) == 0 or len(inner_verts) == 0:
        return outer

    tree = cKDTree(inner_verts.astype(np.float64))
    dists, idxs = tree.query(outer.positions.astype(np.float64), k=1, distance_upper_bound=max_search_m)

    valid = np.isfinite(dists) & (idxs < len(inner_verts))
    if not np.any(valid):
        return outer

    v_idx = np.nonzero(valid)[0]
    near_v = inner_verts[idxs[v_idx]]
    near_n = inner_norms[idxs[v_idx]]
    # Ensure unit normals
    n_len = np.linalg.norm(near_n, axis=1, keepdims=True)
    near_n = near_n / np.where(n_len < 1e-6, 1.0, n_len)

    diff = outer.positions[v_idx] - near_v
    sd = np.sum(diff * near_n, axis=1)

    # Also catch outer verts that slipped behind the inner surface (sd < 0) or too close (sd < min_clearance_m)
    need = sd < min_clearance_m
    if not np.any(need):
        return outer

    push_vec = np.zeros_like(outer.positions, dtype=np.float32)
    need_global = v_idx[need]
    raw_push = np.clip(min_clearance_m - sd[need], 0.0, 0.026)
    # Smoothly fade push near the outer edge of the search envelope so hems never form sharp ridges
    edge_fade = np.clip((max_search_m - dists[need_global]) / (max_search_m * 0.45), 0.15, 1.0)
    push_vec[need_global] = near_n[need] * (raw_push * edge_fade)[:, None]

    # Fast vectorized edge-laplacian smoothing on push_vec so transition into non-overlapping fabric is silky smooth!
    if smooth_passes > 0 and len(outer.indices) > 0:
        n_v = len(outer.positions)
        tris = outer.indices.reshape(-1, 3)
        edges_a = np.concatenate([tris[:, 0], tris[:, 1], tris[:, 2], tris[:, 1], tris[:, 2], tris[:, 0]])
        edges_b = np.concatenate([tris[:, 1], tris[:, 2], tris[:, 0], tris[:, 0], tris[:, 1], tris[:, 2]])
        deg = np.bincount(edges_a, minlength=n_v).astype(np.float32)
        deg = np.where(deg < 1.0, 1.0, deg)
        orig_mag = np.linalg.norm(push_vec, axis=1)
        for _ in range(smooth_passes):
            acc = np.zeros_like(push_vec)
            np.add.at(acc, edges_a, push_vec[edges_b])
            avg = acc / deg[:, None]
            # Keep at least 100% of required outward push on penetrating verts while feathering neighbors cleanly
            blended = push_vec * 0.55 + avg * 0.45
            b_mag = np.linalg.norm(blended, axis=1)
            keep_mask = orig_mag > b_mag
            blended[keep_mask] = push_vec[keep_mask]
            push_vec = blended

    new_pos = (outer.positions + push_vec).astype(np.float32)
    new_nrm = compute_smooth_normals(new_pos, outer.indices) if len(outer.indices) > 0 else outer.normals
    outer.positions = new_pos
    outer.normals = new_nrm
    return outer


def resolve_clothing_layer_clipping(
    cloth_parts: List[MeshPart],
    body_part: Optional[MeshPart] = None,
) -> List[MeshPart]:
    """
    Enforce strict physical layering across all assembled clothing (built-in AND custom Pattern Studio baked!):
      Layer 0: Body Skin & Modesty
      Layer 1: Bottom (Pants / Trousers / Jeans / Skirt / Dhoti) -> clears Body/Modesty by >= 4.2mm
      Layer 2: Top (T-Shirt / Kurta / Shirt / Hoodie) -> clears Bottom by >= 6.8mm (solves long-top over pants clipping!)
      Layer 3: Drape (Dupatta / Pallu / Shawl / Jacket) -> clears Top + Bottom by >= 7.2mm
    """
    if not cloth_parts:
        return cloth_parts

    by_name: Dict[str, List[MeshPart]] = {}
    for p in cloth_parts:
        by_name.setdefault(p.name, []).append(p)

    # 1. Bottom clears Body & Modesty
    base_verts_list = []
    base_norms_list = []
    if body_part is not None and len(body_part.positions) > 0:
        base_verts_list.append(body_part.positions)
        base_norms_list.append(body_part.normals)
    for mod_p in by_name.get("Modesty", []):
        if len(mod_p.positions) > 0:
            base_verts_list.append(mod_p.positions)
            base_norms_list.append(mod_p.normals)

    if base_verts_list and "Bottom" in by_name:
        bv = np.concatenate(base_verts_list, axis=0)
        bn = np.concatenate(base_norms_list, axis=0)
        for bp in by_name["Bottom"]:
            _push_outer_part_over_inner(bp, bv, bn, min_clearance_m=0.0042, max_search_m=0.025, smooth_passes=1)

    # 2. Top (+ Top_Hardware buttons) clears Bottom cleanly with 6.8mm smooth clearance!
    bottom_parts = by_name.get("Bottom", [])
    if bottom_parts and ("Top" in by_name or "Top_Hardware" in by_name):
        bot_v = np.concatenate([p.positions for p in bottom_parts if len(p.positions) > 0], axis=0)
        bot_n = np.concatenate([p.normals for p in bottom_parts if len(p.positions) > 0], axis=0)
        for tp in by_name.get("Top", []):
            _push_outer_part_over_inner(tp, bot_v, bot_n, min_clearance_m=0.0068, max_search_m=0.038, smooth_passes=2)
        for hw in by_name.get("Top_Hardware", []):
            _push_outer_part_over_inner(hw, bot_v, bot_n, min_clearance_m=0.0075, max_search_m=0.038, smooth_passes=0)

    # 3. Drape clears both Top and Bottom cleanly with 7.2mm clearance!
    under_drape_v = [p.positions for k in ("Bottom", "Top") for p in by_name.get(k, []) if len(p.positions) > 0]
    under_drape_n = [p.normals for k in ("Bottom", "Top") for p in by_name.get(k, []) if len(p.positions) > 0]
    if under_drape_v and "Drape" in by_name:
        ud_v = np.concatenate(under_drape_v, axis=0)
        ud_n = np.concatenate(under_drape_n, axis=0)
        for dp in by_name["Drape"]:
            _push_outer_part_over_inner(dp, ud_v, ud_n, min_clearance_m=0.0072, max_search_m=0.042, smooth_passes=2)

    return cloth_parts


def export_modular_clothing_glb(
    spec: CharacterSpec,
    slot: str = "top",  # "top" | "bottom" | "drape" | "footwear" | "headwear"
) -> Tuple[bytes, dict]:
    """
    Export a standalone rigged Clothing piece (.glb) sharing the EXACT 53-bone Manas skeleton
    for dynamic runtime wardrobe/NPC swapping in Godot 4, Unreal 5, and Unity!
    """
    sub_spec = spec.model_copy(deep=True)
    sub_spec.export.export_mode = "modular_parts"
    sub_spec.export.material_mode = "multi_material"
    sub_spec.clothing.cull_hidden_body = False
    assembled = assemble_character(sub_spec, for_preview=False)

    slot_map = {
        "top": {"Top", "Top_Hardware"},
        "bottom": {"Bottom", "Bottom_Hardware"},
        "drape": {"Drape", "Drape_Hardware"},
        "footwear": {"Footwear"},
        "headwear": {"Headwear", "HeadwearAccent"},
    }
    wanted = slot_map.get(slot.lower(), {"Top", "Top_Hardware"})
    selected = [p for p in assembled.parts if p.name in wanted and len(p.positions) > 0]
    if not selected:
        raise ValueError(f"No equipped '{slot}' garment found on this character to export!")

    used_mats = {p.material_name for p in selected}
    mod_char = AssembledCharacter(
        spec=sub_spec,
        parts=selected,
        materials={k: v for k, v in assembled.materials.items() if k in used_mats},
        bones=assembled.bones,
        animations=[],
        stats={
            "slot": slot,
            "triangles": int(sum(len(p.indices) for p in selected)),
            "vertices": int(sum(len(p.positions) for p in selected)),
            "bones": len(assembled.bones),
            "rig_type": sub_spec.export.rig_type,
        },
    )
    return export_glb_bytes(mod_char, include_meshes=True, include_animations=False), mod_char.stats


def compute_ragdoll_capsules(bones: List[RigBone]) -> dict:
    """
    Compute exact bone-relative collision / ragdoll capsules for Godot 4 PhysicalBoneSimulator3D
    and combat/interaction hitboxes!
    """
    bmap = {}
    for b in bones:
        cname = getattr(b, "canonical_name", None) or getattr(b, "export_name", "")
        if cname:
            bmap[cname] = b
        if b.export_name:
            bmap[b.export_name] = b
    specs = [
        ("Head", "Head", None, 0.095, 0.22),
        ("Chest", "Spine", "Neck", 0.145, None),
        ("Pelvis", "Hips", "Spine", 0.135, None),
        ("LeftUpperArm", "LeftUpperArm", "LeftLowerArm", 0.052, None),
        ("LeftForearm", "LeftLowerArm", "LeftHand", 0.044, None),
        ("RightUpperArm", "RightUpperArm", "RightLowerArm", 0.052, None),
        ("RightForearm", "RightLowerArm", "RightHand", 0.044, None),
        ("LeftThigh", "LeftUpperLeg", "LeftLowerLeg", 0.072, None),
        ("LeftShin", "LeftLowerLeg", "LeftFoot", 0.052, None),
        ("RightThigh", "RightUpperLeg", "RightLowerLeg", 0.072, None),
        ("RightShin", "RightLowerLeg", "RightFoot", 0.052, None),
    ]
    capsules = []
    for label, start_b, end_b, radius, fixed_h in specs:
        if start_b not in bmap:
            continue
        p0 = bmap[start_b].world_pos
        if end_b and end_b in bmap:
            p1 = bmap[end_b].world_pos
        else:
            p1 = p0 + np.array([0.0, fixed_h or 0.20, 0.0], dtype=np.float32)
        mid = (p0 + p1) * 0.5
        length = float(np.linalg.norm(p1 - p0))
        capsules.append(
            {
                "name": label,
                "bone": bmap[start_b].export_name,
                "start": [round(float(x), 4) for x in p0],
                "end": [round(float(x), 4) for x in p1],
                "center": [round(float(x), 4) for x in mid],
                "radius": round(float(radius), 4),
                "height": round(max(radius * 2.05, length), 4),
            }
        )
    return {"format": "manas_godot4_capsules_v1", "capsules": capsules}

