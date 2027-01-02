import type {
  AssetsCatalog,
  BatchSpec,
  CharacterSpec,
  CharacterStats,
  CustomAnimationClip,
  RandomizeFilters,
  SavedHairstyleItem,
  SavedWardrobeItem,
  UVPatternGuide,
} from './types';

let cachedBaseUrl: string | null = null;
const LOCAL_ANIM_KEY = 'manas_saved_animations_v3';
const LOCAL_WARDROBE_KEY = 'manas_saved_wardrobe_v3';
const LOCAL_HAIR_KEY = 'manas_saved_hairstyles_v3';

export async function getEngineBaseUrl(): Promise<string> {
  if (cachedBaseUrl !== null) return cachedBaseUrl;
  if (window.manasDesktop?.getEngineUrl) {
    cachedBaseUrl = await window.manasDesktop.getEngineUrl();
    return cachedBaseUrl;
  }
  if (window.location.protocol.startsWith('http') && window.location.port !== '5173') {
    cachedBaseUrl = '';
    return cachedBaseUrl;
  }
  cachedBaseUrl = (import.meta.env.VITE_ENGINE_URL as string) || 'http://127.0.0.1:18420';
  return cachedBaseUrl;
}

export async function fetchAssetsCatalog(): Promise<AssetsCatalog> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/assets/catalog`);
  if (!res.ok) throw new Error('Failed to load assets catalog');
  return res.json();
}

export async function uploadMhcloAsset(payload: {
  asset_id: string;
  category: string;
  label: string;
  mhclo_text: string;
  obj_text: string;
}) {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/mhclo/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Upload failed: ${msg}`);
  }
  return res.json();
}

export async function uploadCustomMeshFile(file: File, category: string, label: string) {
  const base = await getEngineBaseUrl();
  const fd = new FormData();
  fd.append('file', file);
  fd.append('category', category);
  fd.append('label', label || file.name.replace(/\.[^.]+$/, ''));
  const res = await fetch(`${base}/api/custom-asset/upload`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Custom mesh import failed: ${msg}`);
  }
  return res.json();
}

export async function fetchPresets(): Promise<Record<string, CharacterSpec>> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/presets`);
  if (!res.ok) throw new Error('Failed to load presets');
  return res.json();
}

export async function randomizeCharacter(opts: {
  seed: number;
  style_mode: string;
  shading_mode: string;
  gender_ratio_male: number;
  wardrobe_theme: string;
}): Promise<CharacterSpec> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/randomize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) throw new Error('Failed to randomize character');
  return res.json();
}

export async function randomizeFilteredCharacter(filters: RandomizeFilters): Promise<CharacterSpec> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/randomize/filtered`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(filters),
  });
  if (!res.ok) throw new Error('Failed to run filtered randomizer');
  return res.json();
}

export async function fetchPreviewGlb(
  spec: CharacterSpec,
  signal?: AbortSignal
): Promise<{ buffer: ArrayBuffer; stats: CharacterStats | null }> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Preview error (${res.status})`);
  }
  const statsHeader = res.headers.get('X-Manas-Stats');
  const stats: CharacterStats | null = statsHeader ? JSON.parse(statsHeader) : null;
  const buffer = await res.arrayBuffer();
  return { buffer, stats };
}

// --- Persistent Reusable Animation Library (Disk API + Browser localStorage Sync) ---

function readLocalSavedAnims(): CustomAnimationClip[] {
  try {
    const raw = localStorage.getItem(LOCAL_ANIM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSavedAnims(clips: CustomAnimationClip[]) {
  try {
    localStorage.setItem(LOCAL_ANIM_KEY, JSON.stringify(clips));
  } catch {
    // ignore quota issues
  }
}

export async function fetchSavedAnimationLibrary(): Promise<CustomAnimationClip[]> {
  const local = readLocalSavedAnims();
  try {
    const base = await getEngineBaseUrl();
    const res = await fetch(`${base}/api/animations/library`);
    if (res.ok) {
      const data = await res.json();
      const serverClips: CustomAnimationClip[] = data.clips || [];
      const merged = new Map<string, CustomAnimationClip>();
      for (const c of local) merged.set(c.name, c);
      for (const c of serverClips) merged.set(c.name, c);
      const list = Array.from(merged.values());
      writeLocalSavedAnims(list);
      return list;
    }
  } catch {
    // offline / fallback to localStorage
  }
  return local;
}

export async function saveAnimationToLibrary(clip: CustomAnimationClip): Promise<CustomAnimationClip[]> {
  const local = readLocalSavedAnims().filter((c) => c.name !== clip.name);
  const next = [...local, clip];
  writeLocalSavedAnims(next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/animations/library`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(clip),
    });
  } catch {
    // already persisted locally
  }
  return next;
}

export async function deleteAnimationFromLibrary(clipName: string): Promise<CustomAnimationClip[]> {
  const next = readLocalSavedAnims().filter((c) => c.name !== clipName);
  writeLocalSavedAnims(next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/animations/library/${encodeURIComponent(clipName)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
  return next;
}

export async function downloadSharedAnimationLibraryGlb(spec: CharacterSpec): Promise<string> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/animations/export_library_glb`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  });
  if (!res.ok) throw new Error(`AnimationLibrary export failed (${res.status})`);
  const filename = `${spec.name || 'Manas'}_AnimationLibrary.glb`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function exportToDisk(spec: CharacterSpec, output_dir: string, custom_filename?: string) {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/disk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ spec, output_dir, custom_filename }),
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  return res.json();
}

export async function downloadCharacterExport(spec: CharacterSpec, customFilename?: string): Promise<string> {
  const base = await getEngineBaseUrl();
  const cleanName = (customFilename || spec.name || 'Manas_Character').trim();
  const qs = cleanName ? `?filename=${encodeURIComponent(cleanName)}` : '';
  const res = await fetch(`${base}/api/export/download${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  });
  if (!res.ok) throw new Error(`Export download failed (${res.status})`);
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const fallback = cleanName.toLowerCase().endsWith('.glb') ? cleanName : `${cleanName}.glb`;
  const filename = match ? match[1] : fallback;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function exportBatchDisk(batch: BatchSpec) {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/batch/disk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  });
  if (!res.ok) throw new Error(`Batch export failed (${res.status})`);
  return res.json();
}

export async function downloadBatchExport(batch: BatchSpec): Promise<string> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/batch/download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  });
  if (!res.ok) throw new Error(`Batch download failed (${res.status})`);
  const filename = `Manas_Crowd_${batch.count}_Characters.zip`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

// --- Persistent Reusable Wardrobe Library & Hairstyle Library (Disk API + localStorage Sync) ---

export async function fetchUvPatternGuides(slot: string, style: string): Promise<UVPatternGuide[]> {
  try {
    const base = await getEngineBaseUrl();
    const res = await fetch(`${base}/api/wardrobe/uv-guides?slot=${encodeURIComponent(slot)}&style=${encodeURIComponent(style)}`);
    if (res.ok) {
      const data = await res.json();
      return data.guides || [];
    }
  } catch {
    // fallback below
  }
  return [{ id: 'main', label: 'Garment UV', u0: 0.05, u1: 0.95, v0: 0.05, v1: 0.95 }];
}

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota
  }
}

export async function fetchSavedWardrobeLibrary(): Promise<SavedWardrobeItem[]> {
  const local = readLocalList<SavedWardrobeItem>(LOCAL_WARDROBE_KEY);
  try {
    const base = await getEngineBaseUrl();
    const res = await fetch(`${base}/api/wardrobe/library`);
    if (res.ok) {
      const data = await res.json();
      const merged = new Map<string, SavedWardrobeItem>();
      for (const it of local) merged.set(it.name, it);
      for (const it of (data.items || []) as SavedWardrobeItem[]) merged.set(it.name, it);
      const list = Array.from(merged.values());
      writeLocalList(LOCAL_WARDROBE_KEY, list);
      return list;
    }
  } catch {
    // offline fallback
  }
  return local;
}

export async function saveWardrobeToLibrary(item: SavedWardrobeItem): Promise<SavedWardrobeItem[]> {
  const next = [...readLocalList<SavedWardrobeItem>(LOCAL_WARDROBE_KEY).filter((i) => i.name !== item.name), item];
  writeLocalList(LOCAL_WARDROBE_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/wardrobe/library`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
  } catch {
    // persisted locally
  }
  return next;
}

export async function deleteWardrobeFromLibrary(name: string): Promise<SavedWardrobeItem[]> {
  const next = readLocalList<SavedWardrobeItem>(LOCAL_WARDROBE_KEY).filter((i) => i.name !== name);
  writeLocalList(LOCAL_WARDROBE_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/wardrobe/library/${encodeURIComponent(name)}`, { method: 'DELETE' });
  } catch {
    // ignore
  }
  return next;
}

export async function fetchSavedHairLibrary(): Promise<SavedHairstyleItem[]> {
  const local = readLocalList<SavedHairstyleItem>(LOCAL_HAIR_KEY);
  try {
    const base = await getEngineBaseUrl();
    const res = await fetch(`${base}/api/hair/library`);
    if (res.ok) {
      const data = await res.json();
      const merged = new Map<string, SavedHairstyleItem>();
      for (const it of local) merged.set(it.name, it);
      for (const it of (data.items || []) as SavedHairstyleItem[]) merged.set(it.name, it);
      const list = Array.from(merged.values());
      writeLocalList(LOCAL_HAIR_KEY, list);
      return list;
    }
  } catch {
    // fallback
  }
  return local;
}

export async function saveHairToLibrary(item: SavedHairstyleItem): Promise<SavedHairstyleItem[]> {
  const next = [...readLocalList<SavedHairstyleItem>(LOCAL_HAIR_KEY).filter((i) => i.name !== item.name), item];
  writeLocalList(LOCAL_HAIR_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/hair/library`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
  } catch {
    // persisted locally
  }
  return next;
}

export async function deleteHairFromLibrary(name: string): Promise<SavedHairstyleItem[]> {
  const next = readLocalList<SavedHairstyleItem>(LOCAL_HAIR_KEY).filter((i) => i.name !== name);
  writeLocalList(LOCAL_HAIR_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/hair/library/${encodeURIComponent(name)}`, { method: 'DELETE' });
  } catch {
    // ignore
  }
  return next;
}

export async function bakeCustomClothPattern(payload: {
  name: string;
  slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear';
  positions: number[];
  uvs: number[];
  indices: number[];
  vert_thickness_m?: number[];
  buttons?: {
    pos: [number, number, number];
    normal: [number, number, number];
    radiusM: number;
    style: string;
    color: string;
  }[];
}): Promise<{
  baked: boolean;
  asset_id: string;
  slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headgear';
  verts: number;
  tris: number;
  buttons?: number;
}> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/wardrobe/bake-pattern`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to bake cloth pattern (${res.status})`);
  return res.json();
}

export async function bakeHairLoomAsset(payload: {
  name: string;
  category: 'hair' | 'beard' | 'eyebrows';
  geometry_mode: 'stylized_locks' | 'alpha_cards';
  positions: number[];
  uvs: number[];
  indices: number[];
  albedo_b64?: string | null;
  normal_b64?: string | null;
  head_anchor?: [number, number, number] | null;
  head_radius?: number;
}): Promise<{
  kind: string;
  asset_id: string;
  category: 'hair' | 'beard' | 'eyebrows';
  geometry_mode: 'stylized_locks' | 'alpha_cards';
  verts: number;
  tris: number;
}> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/hair-loom/bake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Failed to bake Hair Loom mesh (${res.status}): ${detail}`);
  }
  return res.json();
}

export async function downloadModularAssetGlb(
  spec: CharacterSpec,
  assetKind: 'hair' | 'beard' | 'eyebrows' | 'hair_and_beard',
  attachMode: 'head_attachment' | 'skinned',
  customFilename?: string
): Promise<string> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/modular-asset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spec,
      asset_kind: assetKind,
      attach_mode: attachMode,
      custom_filename: customFilename || `${spec.name || 'Manas'}_${assetKind}`,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Modular export failed (${res.status}): ${detail}`);
  }
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `${customFilename || assetKind}.glb`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function fetchEngineHealth(): Promise<{
  status: string;
  version: string;
  blender_installed?: boolean;
  blender_path?: string | null;
}> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/health`);
  if (!res.ok) throw new Error('Engine health check failed');
  return res.json();
}

export async function downloadBlenderExport(
  spec: CharacterSpec,
  customFilename?: string,
  preferNativeBlend = true
): Promise<{ filename: string; format: 'blend' | 'zip' }> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/blender`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spec,
      custom_filename: customFilename || spec.name || 'Manas_Character',
      prefer_native_blend: preferNativeBlend,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Blender export failed (${res.status}): ${detail}`);
  }
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const format = (res.headers.get('X-Manas-Blender-Format') === 'blend' ? 'blend' : 'zip') as 'blend' | 'zip';
  const fallback =
    format === 'blend'
      ? `${customFilename || spec.name || 'Manas_Character'}.blend`
      : `${customFilename || spec.name || 'Manas_Character'}_Blender_Pack.zip`;
  const filename = match ? match[1] : fallback;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { filename, format };
}

export async function downloadModularClothingGlb(
  spec: CharacterSpec,
  slot: 'top' | 'bottom' | 'drape' | 'footwear' | 'headwear',
  customFilename?: string
): Promise<string> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/modular-clothing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spec,
      slot,
      custom_filename: customFilename || `${spec.name || 'Manas'}_${slot}`,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Modular ${slot} export failed (${res.status}): ${detail}`);
  }
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `${customFilename || slot}.glb`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function fetchCollisionCapsules(spec: CharacterSpec): Promise<{
  character: string;
  count: number;
  capsules: {
    name: string;
    bone: string;
    start: [number, number, number];
    end: [number, number, number];
    center: [number, number, number];
    radius: number;
    height: number;
  }[];
}> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/capsules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  });
  if (!res.ok) throw new Error(`Failed to fetch capsules (${res.status})`);
  return res.json();
}

const LOCAL_CHAR_KEY = 'manas_saved_characters_v7';

export async function listSavedCharacters(): Promise<import('./types').SavedCharacterProject[]> {
  const local = readLocalList<import('./types').SavedCharacterProject>(LOCAL_CHAR_KEY);
  try {
    const base = await getEngineBaseUrl();
    const res = await fetch(`${base}/api/characters`);
    if (res.ok) {
      const data = await res.json();
      const merged = new Map<string, import('./types').SavedCharacterProject>();
      for (const it of local) merged.set(it.id, it);
      for (const it of (data.items || []) as import('./types').SavedCharacterProject[]) merged.set(it.id, it);
      const list = Array.from(merged.values()).sort((a, b) =>
        (b.updated_at || '').localeCompare(a.updated_at || '')
      );
      writeLocalList(LOCAL_CHAR_KEY, list);
      return list;
    }
  } catch {
    // offline fallback
  }
  return local;
}

export async function saveCharacterProject(
  item: import('./types').SavedCharacterProject
): Promise<import('./types').SavedCharacterProject[]> {
  const stamped = { ...item, updated_at: item.updated_at || new Date().toISOString() };
  const next = [
    stamped,
    ...readLocalList<import('./types').SavedCharacterProject>(LOCAL_CHAR_KEY).filter((i) => i.id !== stamped.id),
  ];
  writeLocalList(LOCAL_CHAR_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/characters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stamped),
    });
  } catch {
    // persisted locally
  }
  return next;
}

export async function deleteCharacterProject(
  projectId: string
): Promise<import('./types').SavedCharacterProject[]> {
  const next = readLocalList<import('./types').SavedCharacterProject>(LOCAL_CHAR_KEY).filter(
    (i) => i.id !== projectId
  );
  writeLocalList(LOCAL_CHAR_KEY, next);
  try {
    const base = await getEngineBaseUrl();
    await fetch(`${base}/api/characters/${encodeURIComponent(projectId)}`, { method: 'DELETE' });
  } catch {
    // ignore
  }
  return next;
}
