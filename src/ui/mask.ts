// The region mask: R = province index + 1, G = sea zone index + 1.
// Decoded once into a per-pixel region code: +n province n-1, -n sea zone n-1, 0 none.

import type { GameData } from '../engine';

export interface RegionMask {
  width: number;
  height: number;
  codes: Int16Array;
}

export type Region = { kind: 'province' | 'sea'; id: string };

export function decodeMask(pixels: Uint8ClampedArray, width: number, height: number): RegionMask {
  const codes = new Int16Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = pixels[i * 4] ?? 0;
    const g = pixels[i * 4 + 1] ?? 0;
    codes[i] = r > 0 ? r : g > 0 ? -g : 0;
  }
  return { width, height, codes };
}

export async function loadMask(url: string): Promise<RegionMask> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return decodeMask(data, canvas.width, canvas.height);
}

export function regionCode(data: GameData, region: Region): number {
  return region.kind === 'province' ? (data.provinceIndex[region.id] ?? -1) + 1 : -((data.seaZoneIndex[region.id] ?? -1) + 1);
}

export function regionAt(mask: RegionMask, data: GameData, x: number, y: number): Region | null {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= mask.width || yi >= mask.height) return null;
  const code = mask.codes[yi * mask.width + xi] ?? 0;
  if (code > 0) {
    const p = data.map.provinces[code - 1];
    return p ? { kind: 'province', id: p.id } : null;
  }
  if (code < 0) {
    const z = data.map.seaZones[-code - 1];
    return z ? { kind: 'sea', id: z.id } : null;
  }
  return null;
}

/** Paint region tints into an RGBA buffer. `fill` maps a region code to [r,g,b,a] (a 0–255) or null. */
export function paintOverlay(
  mask: RegionMask,
  out: Uint8ClampedArray,
  fill: (code: number) => readonly [number, number, number, number] | null,
): void {
  const cache = new Map<number, readonly [number, number, number, number] | null>();
  const { codes } = mask;
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i] as number;
    let c = cache.get(code);
    if (c === undefined) {
      c = code === 0 ? null : fill(code);
      cache.set(code, c);
    }
    const o = i * 4;
    if (c) {
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = c[3];
    } else {
      out[o + 3] = 0;
    }
  }
}
