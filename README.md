# Manas (मनस्) — Procedural 3D Human & Indian Character Studio for Godot 4

**Manas** is a standalone desktop 3D character generator built specifically for **indie game developers** and **Godot 4**.

It ingests MakeHuman's CC0 base mesh, 137 anatomical morph targets, 53-bone game-engine skinning data, and curated **CC0 MakeHuman `.mhclo` artist-modeled clothes & shoes**—reworked into a fast, standalone studio with:

- **Separated Design Studio & Animation Studio Workspaces:**
  - **Design Studio:** Clean character creation workspace (Starter Archetypes, Body & Face sculpting, Hair/Shaded Facial Hair/Headwear, Wardrobe/Textures/Clip Art, and Godot Export) with zero timeline clutter.
  - **Animation Studio:** Dedicated Blender-style rigging & keyframing studio with interactive 3D **`TransformControls` gizmos**, clickable **Rigify-style 2-Bone IK Handles** (`IK_Hand_L/R`, `IK_Foot_L/R`, `CTRL_COG`) + **FK Rotate Rings**, Quick Pose Presets, **Mirror Full Pose (L↔R)**, Copy/Paste Pose, Auto-Keyframe, Smooth/Linear/Step curves, and a **Persistent Saved Animation Library** reusable across any character!
- **Both Polygon & Shading Styles (Extremity-Protected):**
  - **Stylized Low-Poly**, **Semi-Realistic Mid-Poly**, and **High-Detail** modes with **Smooth** or **Flat-Faceted** shading — preserving crisp 5-finger hands, feet, and facial topology.
- **Neutral Diversity & Deep Facial/Skin Customization:**
  - Continuous melanin & warm/cool undertone skin shader, neutral cranial structure basis sliders (zero regional stereotypes), expressive eyes, aging, eyewear, cultural forehead marks (Bindi, Tilak, Vibhuti), and natural UV-painted shaded facial hair (stubble, mustaches, goatee, trimmed & full beards).
- **Real Artist-Modeled MakeHuman CC0 Clothes & Shoes + Straight-Hem Indian Attire:**
  - **16 bundled CC0 MakeHuman `.mhclo` assets** (Sneakers, Formal Oxfords, Ankle Boots, Slip-On Flats/Mojari, T-Bar Sandals, Strap Cloth Shoes, Relaxed & Fitted T-Shirts, Collared Polo, Pullover Sweater, Fitted Bodice, Tailored Trousers, Billowing Salwar, Tailored Shorts, Full Pleated Skirt) **plus runtime `.mhclo` + `.obj` import**!
  - **Exact plane-clipped + hem-solidified parametric Indian garments** (Long/Short Kurta, Sherwani, Nehru Jacket, Saree Blouse, Choli, Saree Pleated Skirt, Dhoti, Lungi, Pajama, Churidar, plus 3 Saree Pallu styles, Dupatta, Gamcha & Shawl) with razor-straight sleeves/hems and real folded cloth thickness.
  - **Anatomical Kolhapuri Chappal** contoured cleanly to the morphed foot silhouette.
- **Custom Textures & Clip Art Decal Studio:**
  - 8 procedural Indian textiles baked into Godot-native ORM PBR textures (*Cotton/Khadi, Silk Sheen, Metallic Zari Borders, Madras Checks, Stripes, Block Print, Bandhani Dots, Denim*).
  - **Upload any custom fabric texture** (with tile scale & blend) AND layer **12 built-in clip art emblems** (*Mandala, Lotus, Paisley, Peacock Feather, Sunburst, Ikat Diamond, Floral Rosette, Temple Trim, Pocket Shield, Waves, Star, Bolt*) or **custom PNG stickers/logos** with X/Y/Size/Rotation/Opacity/Tint/Tiling!
- **Godot 4 First-Class Rigging, Rigify IK Helpers & Export:**
  - **3 Rig Profiles:** Godot 4 `SkeletonProfileHumanoid`, Mixamo, and MakeHuman Game Engine — plus **Rigify-style IK helper bones** (`CTRL_COG`, `IK_Hand_L/R`, `Pole_Elbow_L/R`, `IK_Foot_L/R`, `Pole_Knee_L/R`) auto-wired by `godot_addon/manas_character_controller.gd`!
  - **11 Built-In Looping Animations + Reusable Custom Animation Library:** Export embedded in `.glb` and/or as a shared Godot `AnimationLibrary.glb`, plus LOD0–2, BlendShapes, and Batch Crowd Factory (1–200 NPCs).

---

## Download Standalone App (Recommended — No Coding, Python, or Node.js Required!)

Go to the **[Releases Page](https://github.com/SudhanshuJatav/Manas/releases/latest)** and download the ready-to-run executable for your OS:

- **Windows (Just double-click, no install):** `Manas-1.0.0-Portable.exe`
- **Windows (Standard Installer):** `Manas-Setup-1.0.0.exe`
- **Linux:** `Manas-1.0.0.AppImage`
- **macOS:** `Manas-1.0.0.dmg`

Everything—including the 3D geometry engine, CC0 MakeHuman morph targets, procedural clothing/hair generators, and Godot GLB exporter—is bundled inside the `.exe`.

*(Note: Because this is an unsigned indie open-source `.exe`, Windows SmartScreen may show a warning on first launch. Click **More info → Run anyway**.)*

---

## Running From Source (For Developers)

### Prerequisites
- **Python 3.10+**
- **Node.js 20+**

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/SudhanshuJatav/Manas.git
cd Manas

# Install Python geometry & GLB engine
pip install -r engine/requirements.txt

# Install Studio UI & Electron desktop dependencies
npm --prefix app install
npm install
```

### 2. Launch Manas Desktop App
```bash
npm run build:ui
npm start
```
The Electron desktop app automatically launches the local Python engine sidecar, opens the 3D Studio, and enables native Godot project folder export dialogs.

### 3. Build Standalone Desktop Installers (Windows / macOS / Linux)
```bash
npm run package:linux   # Outputs AppImage & tar.gz in dist-desktop/
npm run package:win     # Outputs NSIS installer & portable .exe in dist-desktop/
npm run package:mac     # Outputs .dmg in dist-desktop/
```
GitHub Actions (`.github/workflows/build-desktop.yml`) also automatically builds installers for Windows, macOS, and Linux.

---

## Using Exported Characters in Godot 4

See [`godot_addon/README_GODOT.md`](godot_addon/README_GODOT.md) for the complete 30-second import, `SkeletonProfileHumanoid` retargeting, `AnimationLibrary`, `SpringBoneSimulator3D`, and runtime BlendShape guide.

---

## Running Engine Tests
```bash
python3 engine/tests/test_engine.py
```

---

## Licensing
- **Manas source code:** MIT License ([`LICENSE`](LICENSE)).
- **Bundled MakeHuman base mesh, morph targets, and rig weight data (`assets/makehuman_cc0/`):** Creative Commons CC0 1.0 Universal ([`LICENSE.ASSETS.md`](LICENSE.ASSETS.md)).
- **All exported characters, meshes, textures, and animations:** 100% yours to use in commercial and indie games with zero royalties.
