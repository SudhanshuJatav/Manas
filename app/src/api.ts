import type { BatchSpec, CharacterSpec, CharacterStats } from './types';

let cachedBaseUrl: string | null = null;

export async function getEngineBaseUrl(): Promise<string> {
  if (cachedBaseUrl !== null) return cachedBaseUrl;
  if (window.manasDesktop?.getEngineUrl) {
    cachedBaseUrl = await window.manasDesktop.getEngineUrl();
    return cachedBaseUrl;
  }
  // Same-origin when served directly from FastAPI / Cloud Run / localhost:18420
  if (window.location.protocol.startsWith('http') && window.location.port !== '5173') {
    cachedBaseUrl = '';
    return cachedBaseUrl;
  }
  cachedBaseUrl = (import.meta.env.VITE_ENGINE_URL as string) || 'http://127.0.0.1:18420';
  return cachedBaseUrl;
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

export async function exportToDisk(spec: CharacterSpec, output_dir: string) {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/disk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ spec, output_dir }),
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  return res.json();
}

export async function downloadCharacterExport(spec: CharacterSpec): Promise<string> {
  const base = await getEngineBaseUrl();
  const res = await fetch(`${base}/api/export/download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(spec),
  });
  if (!res.ok) throw new Error(`Export download failed (${res.status})`);
  const disp = res.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `${spec.name}.glb`;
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
