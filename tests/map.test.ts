import { describe, expect, it } from 'vitest';
import { defaultData as data, validateMap } from '../src/engine';

describe('map data', () => {
  it('has the board from the spec', () => {
    expect(data.map.provinces).toHaveLength(30);
    expect(data.map.provinces.filter((p) => p.castle)).toHaveLength(16);
    expect(data.map.seaZones).toHaveLength(10);
  });

  it('has symmetric links and matching clan homes', () => {
    expect(validateMap(data)).toEqual([]);
  });

  it('encodes the click mask colour as index + 1', () => {
    data.map.provinces.forEach((p, i) => expect(p.maskColor).toEqual([i + 1, 0, 0]));
    data.map.seaZones.forEach((z, i) => expect(z.maskColor).toEqual([0, i + 1, 0]));
  });

  it('marks S1 and S5 as open ocean and Tosa and Sado as islands', () => {
    expect(data.map.seaZones.filter((z) => z.openOcean).map((z) => z.id)).toEqual(['S1', 'S5']);
    expect(data.provinceById.tosa?.neighbors).toEqual([]);
    expect(data.provinceById.sado?.neighbors).toEqual([]);
  });

  it('v0.3: the Eastern Ocean (S5) touches S4, S6 and S7', () => {
    expect(data.seaZoneById.S5?.neighbors).toEqual(['S4', 'S6', 'S7']);
    expect(data.seaZoneById.S7?.neighbors).toContain('S5');
  });

  it('v0.3: every anchor (where armies and fleets are drawn) is on the board', () => {
    const { width, height } = data.map.board;
    for (const r of [...data.map.provinces, ...data.map.seaZones]) {
      expect(r.anchor[0], r.id).toBeGreaterThan(0);
      expect(r.anchor[0], r.id).toBeLessThan(width);
      expect(r.anchor[1], r.id).toBeGreaterThan(0);
      expect(r.anchor[1], r.id).toBeLessThan(height);
    }
  });
});
