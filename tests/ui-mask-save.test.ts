import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { defaultData as data } from '../src/engine';
import { decodeMask, regionAt } from '../src/ui/mask';
import { parseSave, serializeSave } from '../src/ui/useGame';
import { newGame } from './helpers';

/** Minimal PNG decoder for the 8-bit RGB mask (no interlace). */
function readPng(path: string): { width: number; height: number; rgba: Uint8ClampedArray } {
  const buf = readFileSync(path);
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 3;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = body[9] === 6 ? 4 : 3;
      if (body[8] !== 8 || body[12] !== 0) throw new Error('Unsupported PNG');
    } else if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)] as number;
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? (out[y * stride + x - channels] as number) : 0;
      const b = y > 0 ? (out[(y - 1) * stride + x] as number) : 0;
      const c = x >= channels && y > 0 ? (out[(y - 1) * stride + x - channels] as number) : 0;
      const v = raw[src + x] as number;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[y * stride + x] = (v + pred) & 255;
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = out[i * channels] as number;
    rgba[i * 4 + 1] = out[i * channels + 1] as number;
    rgba[i * 4 + 2] = out[i * channels + 2] as number;
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

describe('click mask', () => {
  const png = readPng(new URL('../assets/tenka_map_v03_regions.png', import.meta.url).pathname);
  const mask = decodeMask(png.rgba, png.width, png.height);

  it('finds every province and sea zone at its anchor', () => {
    expect([mask.width, mask.height]).toEqual([data.map.board.width, data.map.board.height]);
    for (const p of data.map.provinces) expect(regionAt(mask, data, ...p.anchor)).toEqual({ kind: 'province', id: p.id });
    for (const z of data.map.seaZones) expect(regionAt(mask, data, ...z.anchor)).toEqual({ kind: 'sea', id: z.id });
  });

  it('returns nothing off the board', () => {
    expect(regionAt(mask, data, -5, 10)).toBeNull();
    expect(regionAt(mask, data, 5000, 10)).toBeNull();
  });
});

describe('save files', () => {
  it('round-trip a game and reject other JSON', () => {
    const g = newGame();
    expect(parseSave(serializeSave(g))).toEqual(g);
    expect(() => parseSave('{"hello":1}')).toThrow(/Not a Tenka save/);
  });
});
