// What happened since your last turn: the significant moments (castles taken,
// battles, upgrades, agendas, alliances…) read from the notes on log lines.
// Pure, so it is unit-tested directly.

import { NEUTRAL, type ClanId, type GameData, type GameState, type LogNote, type Owner } from '../engine';

export interface ReportItem {
  kind: LogNote['kind'] | 'provinces';
  /** The clan the line is about (for its colour). */
  clan: Owner | null;
  text: string;
  /** Where it happened (hovering highlights it on the map). */
  place?: string;
  /** The card, for upgrades and agendas (hover shows it). */
  card?: string;
  /** It hurts you (your castle taken, your battle lost, betrayed…). */
  bad?: boolean;
  /** It went your way (you held a castle…). */
  good?: boolean;
}

const name = (data: GameData, o: Owner | null) => (o === null ? 'nobody' : o === NEUTRAL ? 'neutral rebels' : data.clans[o].name);
const placeName = (data: GameData, id: string) => data.provinceById[id]?.name ?? id;

/** The report of log lines from `from` on, as seen by `me` (your own deeds are left out). */
export function reportSince(game: GameState, data: GameData, from: number, me: ClanId | null): ReportItem[] {
  const items: ReportItem[] = [];
  // Plain provinces taken are grouped per clan, so a busy season stays short.
  const plain = new Map<Owner, string[]>();
  for (const entry of game.log.slice(from)) {
    const n = entry.note;
    if (!n) continue;
    switch (n.kind) {
      case 'capture': {
        if (n.clan === me || n.clan === null) break;
        if (!n.castle && n.from !== me) {
          if (n.clan !== NEUTRAL) plain.set(n.clan, [...(plain.get(n.clan) ?? []), n.place]);
          break;
        }
        const castle = n.castle ? ' castle' : '';
        const lost = n.from !== null && n.from !== n.clan ? ` from ${n.from === me ? 'you' : name(data, n.from)}` : '';
        items.push({ kind: 'capture', clan: n.clan, place: n.place, bad: n.from === me, text: `${name(data, n.clan)} took ${placeName(data, n.place)}${castle}${lost}` });
        break;
      }
      case 'battle': {
        if (n.attacker === me) break;
        const at = placeName(data, n.place);
        const won = n.winner === n.attacker;
        const def = n.defender === me ? 'you' : n.defender === NEUTRAL ? 'the neutral garrison' : name(data, n.defender);
        items.push({
          kind: 'battle',
          clan: n.winner,
          place: n.place,
          bad: n.defender === me && won,
          good: n.defender === me && !won,
          text: won ? `${name(data, n.attacker)} beat ${def} at ${at}` : `${n.defender === me ? 'You' : def[0]!.toUpperCase() + def.slice(1)} held ${at} against ${name(data, n.attacker)}`,
        });
        break;
      }
      case 'develop':
        if (n.clan !== me) items.push({ kind: 'develop', clan: n.clan, card: n.card, text: `${name(data, n.clan)} developed ${data.cards[n.card]?.name ?? n.card}` });
        break;
      case 'agenda':
        if (n.clan !== me) items.push({ kind: 'agenda', clan: n.clan, card: n.card, text: `${name(data, n.clan)} completed ${data.cards[n.card]?.name ?? n.card}` });
        break;
      case 'alliance':
        if (n.clan !== me && n.other !== me) items.push({ kind: 'alliance', clan: n.clan, text: `${name(data, n.clan)} and ${name(data, n.other)} formed an alliance` });
        break;
      case 'betrayal':
        if (n.clan !== me) items.push({ kind: 'betrayal', clan: n.clan, bad: n.other === me, text: `${name(data, n.clan)} betrayed ${n.other === me ? 'you' : name(data, n.other)}` });
        break;
      case 'daimyoKilled':
        items.push({ kind: 'daimyoKilled', clan: n.clan, bad: n.clan === me, text: `${n.clan === me ? 'Your' : `${name(data, n.clan)}'s`} daimyo was killed` });
        break;
      case 'era':
        items.push({ kind: 'era', clan: null, text: `Era ${['I', 'II', 'III'][n.era - 1] ?? n.era} began` });
        break;
    }
  }
  for (const [clan, places] of plain) {
    const unique = [...new Set(places)];
    items.push({ kind: 'provinces', clan, place: unique[0], text: `${name(data, clan)} took ${unique.map((p) => placeName(data, p)).join(', ')}` });
  }
  return items;
}
