# Manas (मनस्) — Procedural 3D Human & Indian Character Studio for Godot 4

**Manas** is a standalone desktop 3D character generator built specifically for **indie game developers** and **Godot 4**.

It ingests MakeHuman's CC0 base mesh, 137 anatomical morph targets, and 53-bone game-engine skinning data—and reworks the entire pipeline into a fast, standalone studio with:

- **Both Polygon & Shading Styles:**
  - **Stylized Low-Poly** (~3.5k–4.5k tris) with optional **Flat-Faceted** or **Smooth** normals and stylized head-scale controls.
  - **Semi-Realistic Mid-Poly** (~9k–10.5k tris) with smooth anatomical shading.
  - **High Detail** (~20k+ tris) full-resolution mesh option.
- **Indian Demographic & Phenotypic Diversity:**
  - Regional baselines spanning **North, South, East, West, Central, and Northeast India** (plus full custom phenotype blending).
  - Physically inspired **Indian skin melanin + warm/cool undertone shader**, authentic eyebrows, lip tint, aging, stubble, eyewear, and cultural decals (**Round/Long Bindi, Saffron Tilak, Vibhuti**).
  - 9 curated presets (*Arjun Kurta, Meera Saree, Sharma Uncle, Harpreet Sardar, Ananya Salwar, Karthik Lungi, Tashi Northeast, Devika Dadi, Vikram Rajasthani*) + deterministic **Indian NPC Randomizer**.
- **Reworked Game-Ready Hair, Facial Hair & Headwear (Zero Alpha-Sorting Bugs):**
  - Supports **both** **Stylized Solid Sculpted Volumes** and **Layered Tapered Hair Strands**.
  - 11 hairstyles including **Indian Braid/Plait** (with auto spring-bones), **Juda Bun**, **Juda + Jasmine Gajra**, **Receding Uncle**, **Oiled Slick**, **Curly/Wavy**, **Side Part**, etc.
  - Jaw-conformed mustaches & beards (**Chevron, Handlebar/Rajasthani, Trimmed, Full, Sikh Beard, Stubble**).
  - **Sikh Pagdi/Dastar, Rajasthani Safa/Pagdi, Gandhi Topi, Baseball Cap**, and **Glasses**.
- **Parametric Indian & Everyday Clothing + Procedural Textile Baker:**
  - Auto-fits every body shape (skinny, muscular, pear-shaped, pot-bellied, elder) using morphed MakeHuman clothing shells + automatic **hidden-body face culling** (zero clipping, 30–55% fewer triangles!).
  - **Tops:** Long/Short Kurta, Sherwani, Nehru Jacket, Saree/Choli Blouse, Collared Shirt, T-Shirt (adjustable sleeve length & fit/ease).
  - **Bottoms:** Pajama, Salwar, Churidar, Dhoti, Lungi, Saree Pleated Skirt, Jeans, Trousers, Shorts.
  - **Drapes (with Spring Bones):** Saree Pallu, Dupatta (Shoulder & Neck), Gamcha, Shawl.
  - **Footwear:** Kolhapuri Chappals, Mojari/Jutti, Sneakers, Formal Shoes, Barefoot.
  - **8 Procedural Indian Textiles baked into Godot-native ORM PBR textures:** *Khadi Cotton, Silk Sheen, Metallic Zari Hem Borders, Madras Checks, Handloom Stripes, Jaipuri Block Print, Bandhani Dots, Denim Twill*.
- **Godot 4 First-Class Rigging, Animations & Export:**
  - **3 Rig Naming Modes:** **Godot 4 `SkeletonProfileHumanoid`** (zero-config auto-retargeting!), **Mixamo (`mixamorig:*`)**, and **MakeHuman Game Engine**.
  - **11 Synthesized Looping Animations** previewable live in the 3D viewport: *Idle, Walk, Run, Namaste, Indian Head Wobble, Floor Cross-Legged Sit, Resting Squat, Chair Sit, Talk Gesture, Wave, Celebrate*.
  - **Flexible Packaging ("Give Both"):** Baked Single-Mesh (1 draw call ORM atlas) **and/or** Modular Parts; Embedded Animations **and/or** Separate Shared `AnimationLibrary.glb`; Runtime **BlendShapes** (`Smile`, `Frown`, `Heavier`, `Muscular`, `Older`); optional **LOD0 / LOD1 / LOD2**.
  - **Batch Indian NPC Crowd Factory:** Generate 1–200 unique Godot-ready `.glb` characters + one shared `Manas_Shared_AnimationLibrary.glb` + JSON manifest + drop-in Godot 4 GDScript controller (`godot_addon/manas_character_controller.gd`).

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
