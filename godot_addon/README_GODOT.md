# Using Manas Characters in Godot 4

Every `.glb` exported from **Manas** is engineered specifically for Godot 4's glTF 2.0 importer:

## Quick Start (30 seconds)
1. **Drop** your exported `.glb` (e.g. `Meera_Saree.glb`) into your Godot 4 project folder (`res://characters/`).
2. Double-click the `.glb` in Godot's FileSystem dock → click **New Inherited Scene** (or drag straight into a 3D scene).
3. All animations (`Idle`, `Walk`, `Run`, `Namaste`, `HeadWobble`, `SitChair`, `SitCrossLegged`, `Squat`, `TalkGesture`, `Wave`, `Celebrate`) are ready inside `AnimationPlayer`.

## Using Godot 4 Humanoid Retargeting (Mixamo / Shared Animations)
1. In Manas Export Panel, select **Rig Type: `Godot Humanoid (SkeletonProfileHumanoid)`**.
2. In Godot 4, double-click your `.glb` → **Skeleton3D** → set **Retarget → Bone Map** to a `BoneMap` with `Profile = SkeletonProfileHumanoid`.
   * Because Manas uses exact Godot 4 Humanoid bone names (`Hips`, `Spine`, `Chest`, `UpperChest`, `Neck`, `Head`, `LeftUpperArm`, ...), Godot maps all 52 humanoid bones **automatically**.
3. If you exported a **Shared AnimationLibrary** (`Manas_Shared_AnimationLibrary.glb`), import it as **Import As: `Animation Library`** with the same `SkeletonProfileHumanoid` BoneMap and attach it to any Manas character's `AnimationPlayer`!

## Spring Physics for Saree Pallus, Dupattas & Braids (Godot 4.4+)
Attach `manas_character_controller.gd` to your imported character root node:
- Automatically detects `Drape_Spring_01..03` and `Braid_Spring_01..03` chains.
- Spawns a `SpringBoneSimulator3D` on `Skeleton3D` for live cloth/braid secondary motion.
- Exposes runtime BlendShapes (`Smile`, `Frown`, `Heavier`, `Muscular`, `Older`) directly in the Inspector.
