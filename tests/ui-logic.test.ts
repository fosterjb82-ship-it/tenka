import { describe, expect, it } from 'vitest';
import { defaultData as data } from '../src/engine';
import { marchTargets, navalTargets, seaMarchTargets, unitsLabel } from '../src/ui/logic';
import { edit, newGame, turnOf } from './helpers';

const base = newGame();

describe('UI targeting', () => {
  it('lists adjacent March targets and flags battles', () => {
    const s = turnOf(base, 'oda');
    const t = marchTargets(s, data, 'oda', 'owari', { samurai: 1 });
    expect(t.map((x) => x.to).sort()).toEqual(['ise', 'mikawa', 'mino', 'omi']);
    expect(t.find((x) => x.to === 'ise')?.battle).toBe(false);
    expect(t.find((x) => x.to === 'mino')?.battle).toBe(true);
    expect(marchTargets(s, data, 'oda', 'owari', {})).toEqual([]);
  });

  it("adds Takeda cavalry's 2-step targets", () => {
    const s = turnOf(base, 'takeda');
    const cav = marchTargets(s, data, 'takeda', 'shinano', { cavalry: 1 }).map((x) => x.to);
    const sam = marchTargets(s, data, 'takeda', 'shinano', { samurai: 1 }).map((x) => x.to);
    expect(cav).toContain('musashi'); // via Kai or Kōzuke
    expect(sam).not.toContain('musashi');
  });

  it('finds Sea March landings through chains of own ships', () => {
    const s = edit(turnOf(base, 'mori'), (x) => {
      x.seaZones.S4!.forces.mori = { ready: { ship: 1 }, routed: {} };
    });
    const t = seaMarchTargets(s, data, 'mori', 'aki', { samurai: 1 });
    const settsu = t.find((x) => x.to === 'settsu');
    expect(settsu?.action).toMatchObject({ path: ['S3'] });
    expect(t.find((x) => x.to === 'suruga')?.action).toMatchObject({ path: ['S3', 'S4'] });
    expect(t.find((x) => x.to === 'tosa')?.battle).toBe(true);
    expect(t.map((x) => x.to)).not.toContain('iwami'); // S10 has no Mōri ship
    expect(seaMarchTargets(s, data, 'mori', 'aki', { samurai: 2, ashigaru: 2 })).toEqual([]); // over capacity
  });

  it('lists Naval Move targets', () => {
    const s = turnOf(base, 'mori');
    const t = navalTargets(s, data, 'mori', 'S3', 1);
    expect(t.map((x) => x.to).sort()).toEqual(['S10', 'S2', 'S4']);
    expect(t.find((x) => x.to === 'S4')?.battle).toBe(true);
  });

  it('labels selections', () => {
    expect(unitsLabel({ samurai: 2, ashigaru: 1 }, data)).toBe('1 ashigaru, 2 samurai');
  });

  it('offers no march into a province closed by an event', () => {
    const s = edit(turnOf(base, 'oda'), (x) => void (x.mods.season.noMarchInto = ['mino']));
    expect(marchTargets(s, data, 'oda', 'owari', { ashigaru: 1 }).map((x) => x.to)).not.toContain('mino');
  });
});
