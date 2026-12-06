import { describe, expect, it } from 'vitest';
import { aiAction } from '../src/ai/ai';
import { applyAction, defaultData as data, supportUnits, unitsAt, type Action, type GameState } from '../src/engine';
import { marchAction, marchGo, marchTargets, unitsLeft } from '../src/ui/logic';
import { edit, newGame, settle, turnOf } from './helpers';

const oda = turnOf(newGame(), 'oda');
const supportsAsked = (s: GameState) => s.pending.flatMap((d) => (d.type === 'support' ? [{ clan: d.clan, sides: d.sides }] : []));

describe('Move: splitting an army from one province', () => {
  it('sends groups to several places in one action; the battle comes after the peaceful moves', () => {
    const t = applyAction(oda, {
      type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 2 },
      also: [{ to: 'ise', units: { ashigaru: 1 } }],
    });
    expect(t.step).toBe('battle');
    expect(t.battle?.location).toBe('mino');
    expect(t.battle?.army).toEqual({ samurai: 2 });
    expect(t.provinces.ise?.controller).toBe('oda');
    expect(unitsAt(t, 'owari', 'oda')).toBe(3); // daimyo + 2 ashigaru stay
    const texts = t.log.map((l) => l.text);
    expect(texts.findIndex((x) => /moves 1 ashigaru to Ise/.test(x))).toBeLessThan(texts.findIndex((x) => /Battle at Mino/.test(x)));
  });

  it('may make several peaceful moves', () => {
    const open = edit(oda, (x) => {
      x.provinces.omi!.forces = {};
      x.provinces.omi!.controller = null;
    });
    const t = applyAction(open, {
      type: 'march', clan: 'oda', from: 'owari', to: 'ise', units: { ashigaru: 1 },
      also: [{ to: 'omi', units: { ashigaru: 1, samurai: 1 } }],
    });
    expect(t.provinces.ise?.controller).toBe('oda');
    expect(t.provinces.omi?.controller).toBe('oda');
    expect(unitsAt(t, 'owari', 'oda')).toBe(3);
    expect(t.turnIndex).toBe(1);
  });

  it('allows only one battle, one group per destination, and no more units than are there', () => {
    const two: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 1 }, also: [{ to: 'omi', units: { samurai: 1 } }] };
    expect(() => applyAction(oda, two)).toThrow(/Only one of the moves may start a battle/);
    const same: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'ise', units: { samurai: 1 }, also: [{ to: 'ise', units: { ashigaru: 1 } }] };
    expect(() => applyAction(oda, same)).toThrow(/different province/);
    const tooMany: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'ise', units: { ashigaru: 2 }, also: [{ to: 'mino', units: { ashigaru: 2 } }] };
    expect(() => applyAction(oda, tooMany)).toThrow(/3 ready ashigaru/);
  });

  it('the UI offers no second battle and no repeated destination once a group is planned', () => {
    const planned = [{ to: 'mino', units: { samurai: 1 } }];
    const t = marchTargets(oda, data, 'oda', 'owari', { ashigaru: 1 }, planned).map((x) => x.to);
    expect(t).toEqual(['ise']);
    const peaceful = marchTargets(oda, data, 'oda', 'owari', { ashigaru: 1 }, [{ to: 'ise', units: { samurai: 1 } }]).map((x) => x.to).sort();
    expect(peaceful).toEqual(['mikawa', 'mino', 'omi']);
    const a = marchAction('oda', 'owari', [{ to: 'ise', units: { ashigaru: 1 } }, { to: 'mino', units: { samurai: 2 } }]);
    expect(marchGo(oda, a)).toMatchObject({ to: 'mino', battle: true });
    expect(unitsLeft({ daimyo: 1, samurai: 2, ashigaru: 3 }, [{ to: 'ise', units: { ashigaru: 1 } }, { to: 'mino', units: { samurai: 2 } }])).toEqual({ daimyo: 1, ashigaru: 2 });
  });
});

describe('Battle: supporting your own side', () => {
  it('the attacker may bring in its units left next to the battle (attacker side only)', () => {
    const t = applyAction(oda, { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { samurai: 1 } });
    expect(supportsAsked(t)).toContainEqual({ clan: 'oda', sides: ['attacker'] });
    while (t.pending[0]?.clan !== 'oda') t.pending.shift();
    expect(() => applyAction(t, { type: 'support', clan: 'oda', side: 'defender' })).toThrow(/can't support the defender/);
    const x = settle(applyAction(t, { type: 'support', clan: 'oda', side: 'attacker' }));
    expect(x.log.some((l) => /Oda supports its own side with 3 ashigaru, 1 samurai/.test(l.text))).toBe(true); // no daimyo
    expect(x.log.some((l) => /Attacker rolls 5 dice/.test(l.text))).toBe(true);
  });

  it('the defender may bring in neighbouring ready units, but not routed ones', () => {
    const near = edit(oda, (x) => void (x.provinces.totomi!.forces.tokugawa = { ready: { ashigaru: 2 }, routed: {} }));
    const attack: Action = { type: 'march', clan: 'oda', from: 'owari', to: 'mikawa', units: { samurai: 2 } };
    expect(supportsAsked(applyAction(near, attack))).toContainEqual({ clan: 'tokugawa', sides: ['defender'] });
    const routed = applyAction(edit(oda, (x) => void (x.provinces.totomi!.forces.tokugawa = { ready: {}, routed: { ashigaru: 2 } })), attack);
    const refs = supportUnits(routed, data, routed.battle!, 'tokugawa');
    expect(refs.some((r) => r.location === 'totomi')).toBe(false);
    expect(refs.every((r) => r.unit !== 'daimyo' && !r.routed)).toBe(true);
  });

  it('the AI answers its own support decision', () => {
    let t = applyAction(oda, { type: 'march', clan: 'oda', from: 'owari', to: 'mino', units: { ashigaru: 1 } });
    while (t.pending[0]?.clan !== 'oda') t.pending.shift();
    const a = aiAction(t, data);
    expect(a).toMatchObject({ type: 'support', clan: 'oda' });
    t = applyAction(t, a);
    expect(t.pending.some((d) => d.type === 'support' && d.clan === 'oda')).toBe(false);
  });
});
