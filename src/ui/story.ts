// The chronicle: the game told as a story, written from the notes on log
// lines (battles, castles taken, alliances, season cards, era endings…).
// Deterministic and offline, so it works for any saved game; the artifact can
// also hand it to Claude for a freer retelling.

import { NEUTRAL, type ClanId, type GameData, type GameState, type LogEntry, type LogNote, type Owner } from '../engine';

export interface Chapter {
  title: string;
  paragraphs: string[];
}

const ERA_TITLES = ['The Warring Provinces', 'The Road to the Capital', 'The Unification of the Realm'];
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ROMAN = ['I', 'II', 'III'];

const SEASON_OPENINGS: Record<string, string[]> = {
  spring: ['As the cherry blossoms fell in the spring of the {year} year', 'When the paddies were flooded in the spring of the {year} year', 'In the spring of the {year} year'],
  summer: ['Under the summer sun of the {year} year', 'In the long heat of summer, the {year} year', 'That summer, in the {year} year'],
  autumn: ['With the rice brought in, in the autumn of the {year} year', 'As the maples turned red in the autumn of the {year} year', 'In the autumn of the {year} year'],
  winter: ['In the deep of winter, the {year} year', 'When snow lay on the passes in the winter of the {year} year', 'That winter, in the {year} year'],
};

/** A line of colour for each season card. */
const EVENT_LINES: Record<string, string> = {
  planting_rains: 'Gentle rains fell on the planting, and the farmers spoke of a rich harvest.',
  late_frost: 'A late frost blackened the young rice.',
  peasant_levy: 'Peasants were called from the fields to carry spears.',
  pilgrims_to_ise: 'Pilgrims crowded the roads to the great shrine at Ise, and their coin filled the purse of its lord.',
  spring_floods: 'The rivers of Mino, Owari and Ise burst their banks, and no army could cross them.',
  typhoon: 'A typhoon swept in from the ocean; no ship dared put to sea.',
  drought: 'No rain came, and the paddies cracked under the sun.',
  ikko_ikki: 'The Ikkō-ikki rose: monks and peasants took up arms against their lords.',
  plague_in_camp: 'Sickness ran through the war camps.',
  summer_festival: 'Lanterns were lit for the summer festival, and every house had rice to spare.',
  sea_lanes_open: 'The sea lanes opened, and trade ships came and went.',
  bountiful_harvest: 'The harvest was the richest anyone could remember.',
  poor_harvest: 'The harvest was poor, and the granaries stayed half empty.',
  nanban_ships: 'Black ships of the Nanban traders anchored off Hizen, bringing guns and gold.',
  tax_revolt: 'The farmers of the greatest domain rose against their taxes.',
  merchant_guilds: 'The merchant guilds lowered their prices to win the favour of the lords.',
  ronin_for_hire: 'Masterless samurai roamed the roads, selling their swords for coin.',
  harsh_winter: 'A bitter winter fell upon armies far from home.',
  heavy_snow: 'Heavy snow buried the northern passes.',
  mild_winter: 'The winter was mild, and the storehouses lasted.',
  imperial_edict: 'An edict came down from the Emperor, honouring the lord who held Kyoto.',
  famine: 'Famine stalked the land.',
  court_intrigue: 'Whispers at court moved gold from the richest house to the poorest.',
};

/** Picks one of several phrasings, the same one every time for the same moment. */
function pick<T>(options: T[], seed: number): T {
  return options[Math.abs(seed) % options.length] as T;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Joins sentences into a paragraph, capitalising each. */
function paragraph(sentences: string[]): string {
  return sentences.map((s) => cap(s.trim()).replace(/([^.!?])$/, '$1.')).join(' ');
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function tellStory(game: GameState, data: GameData, me: ClanId | null): Chapter[] {
  const clan = (o: Owner | null | undefined) =>
    o === null || o === undefined ? 'no one' : o === NEUTRAL ? 'the local garrison' : o === me ? 'your house' : `the ${data.clans[o].name}`;
  const place = (id: string) => data.provinceById[id]?.name ?? data.seaZoneById[id]?.name ?? id;
  const kyoto = data.rules.game.kyoto;

  // Group the log by era, then by season.
  type Season = { year: number; season: string; entries: LogEntry[] };
  const eras = new Map<number, Season[]>();
  for (const e of game.log) {
    const seasons = eras.get(e.era) ?? [];
    if (!eras.has(e.era)) eras.set(e.era, seasons);
    let last = seasons[seasons.length - 1];
    if (!last || last.year !== e.year || last.season !== e.season) {
      last = { year: e.year, season: e.season, entries: [] };
      seasons.push(last);
    }
    last.entries.push(e);
  }

  const chapters: Chapter[] = [];
  if (me) {
    const home = data.clans[me].home;
    chapters.push({
      title: 'Prologue',
      paragraphs: [
        paragraph([
          'The Ashikaga shogunate had crumbled, and the lords of Japan fought for the right to rule the realm, tenka',
          `Among them stood your house, the ${data.clans[me].name}, holding ${place(home)}`,
          `Against them were ${list(game.seats.filter((c) => c !== me).map((c) => `the ${data.clans[c].name}`))}`,
          'Whoever held Kyoto when the wars ended would be named shogun',
        ]),
      ],
    });
  }

  let seed = 0;
  for (const [era, seasons] of eras) {
    const paragraphs: string[] = [];
    for (const s of seasons) {
      const notes = s.entries.flatMap((e) => (e.note ? [e.note] : []));
      seed += s.year * 7 + s.season.length;
      const sentences: string[] = [];
      const event = notes.find((n): n is Extract<LogNote, { kind: 'event' }> => n.kind === 'event');
      const opening = pick(SEASON_OPENINGS[s.season] ?? ['In the {year} year'], seed).replace('{year}', ORDINAL[s.year - 1] ?? `${s.year}th`);
      const told = new Set<string>(); // places whose fall a battle already told
      // Major moments go in the story in order; the most telling battles first if there were many.
      const major: { text: string; weight: number }[] = [];
      const plain = new Map<Owner, string[]>();
      const deeds = new Map<Owner, { built: Set<string>; fulfilled: Set<string> }>(); // upgrades and agendas, one line per clan
      notes.forEach((n, i) => {
        const k = seed + i;
        switch (n.kind) {
          case 'battle': {
            const sea = !data.provinceById[n.place];
            const at = place(n.place);
            const won = n.winner === n.attacker;
            const a = clan(n.attacker);
            const d = n.defender === NEUTRAL ? 'the garrison' : clan(n.defender);
            const weight = (n.place === kyoto ? 5 : 0) + (n.attacker === me || n.defender === me ? 4 : 0) + (data.provinceById[n.place]?.castle ? 2 : 0) + (n.defender === NEUTRAL ? 0 : 1);
            let text: string;
            if (sea) {
              text = won
                ? pick([`the ships of ${a} scattered the fleet of ${d} in the ${at}`, `${a} won a sea battle in the ${at} against ${d}`], k)
                : pick([`the fleet of ${d} beat off ${a} in the ${at}`], k);
            } else if (won) {
              told.add(`${n.place}|${n.attacker}`);
              text = n.defender === NEUTRAL
                ? pick([`${a} stormed ${at} and scattered its garrison`, `${a} broke the defenders of ${at}`, `${a} marched on ${at} and took it by the sword`], k)
                : pick([`${a} fell upon ${d} at ${at} and drove them out`, `at ${at}, ${a} routed ${d}`, `${a} defeated ${d} in battle at ${at}`], k);
              if (n.place === kyoto) text += ', and entered the capital';
            } else {
              text = pick([`${d} threw back ${a} at ${at}`, `${a} broke against the defences of ${at}, and ${d} held`, `at ${at}, ${d} stood firm and ${a} fell back`], k);
            }
            major.push({ text, weight });
            break;
          }
          case 'capture': {
            if (n.clan === null) break;
            if (n.clan === NEUTRAL) {
              major.push({ text: `${place(n.place)} fell into the hands of rebels`, weight: 2 });
              break;
            }
            if (told.has(`${n.place}|${n.clan}`)) break;
            if (n.castle) {
              major.push({
                text: n.place === kyoto
                  ? `${clan(n.clan)} marched into Kyoto unopposed`
                  : pick([`the castle of ${place(n.place)} passed to ${clan(n.clan)}`, `${clan(n.clan)} raised their banners over ${place(n.place)} castle`], k),
                weight: n.place === kyoto ? 6 : 3 + (n.from === me ? 3 : 0),
              });
            } else plain.set(n.clan, [...(plain.get(n.clan) ?? []), place(n.place)]);
            break;
          }
          case 'alliance':
            major.push({ text: pick([`${clan(n.clan)} and ${clan(n.other)} swore an alliance`, `${clan(n.clan)} and ${clan(n.other)} exchanged hostages and became allies`], k), weight: 6 });
            break;
          case 'betrayal':
            major.push({ text: pick([`${clan(n.clan)} broke faith with ${clan(n.other)}`, `${clan(n.clan)} betrayed their allies, ${clan(n.other)}`], k), weight: 7 });
            break;
          case 'daimyoKilled':
            major.push({ text: `the lord of ${clan(n.clan)} was killed in battle`, weight: 8 });
            break;
          case 'agenda':
          case 'develop': {
            const d = deeds.get(n.clan) ?? { built: new Set<string>(), fulfilled: new Set<string>() };
            (n.kind === 'develop' ? d.built : d.fulfilled).add(data.cards[n.card]?.name ?? n.card);
            deeds.set(n.clan, d);
            break;
          }
        }
      });
      // At most six major moments a season, keeping their order; the rest are named in passing.
      const keep = new Set([...major.keys()].sort((x, y) => (major[y]!.weight - major[x]!.weight) || x - y).slice(0, 6));
      const happenings = major.filter((_, i) => keep.has(i)).map((m) => m.text);
      const skipped = major.length - keep.size;
      if (skipped > 0) happenings.push(`there was fighting in ${skipped} other place${skipped === 1 ? '' : 's'} besides`);
      const growth: string[] = [];
      for (const [c, places] of plain) {
        const unique = [...new Set(places)];
        growth.push(pick([`${clan(c)} spread into ${list(unique)}`, `${clan(c)} claimed ${list(unique)}`], seed + unique.length));
      }
      if (growth.length) happenings.push(`${pick(['meanwhile', 'elsewhere'], seed)} ${list(growth)}`);
      if (deeds.size) {
        happenings.push(
          `${pick(['behind the lines', 'in their own lands'], seed)}, ${list([...deeds].map(([c, d]) => `${clan(c)} ${list([
            ...(d.fulfilled.size ? [`fulfilled ${list([...d.fulfilled])}`] : []),
            ...(d.built.size ? [`built ${list([...d.built])}`] : []),
          ])}`))}`,
        );
      }
      const line = event ? EVENT_LINES[event.event] : undefined;
      if (!happenings.length && !line) continue; // a quiet season adds nothing
      if (line) sentences.push(`${opening}, ${line.charAt(0).toLowerCase()}${line.slice(1)}`);
      else sentences.push(`${opening}, ${happenings.shift()}`);
      sentences.push(...happenings);
      paragraphs.push(paragraph(sentences));
    }
    const end = seasons.flatMap((s) => s.entries).find((e) => e.note?.kind === 'eraEnd')?.note as Extract<LogNote, { kind: 'eraEnd' }> | undefined;
    if (end) {
      const ranked = [...end.standings].sort((a, b) => b.provinces - a.provinces || b.castles - a.castles);
      const top = ranked[0];
      const mine = me ? end.standings.find((x) => x.clan === me) : undefined;
      paragraphs.push(
        paragraph([
          `So ended the ${ORDINAL[era - 1] ?? era} era`,
          top ? `${top.clan === me ? 'your house was' : `${clan(top.clan)} were`} the mightiest, with ${top.provinces} provinces and ${top.castles} castles` : '',
          end.kyoto && end.kyoto !== NEUTRAL ? `${clan(end.kyoto)} held Kyoto` : 'Kyoto belonged to no great house',
          mine && top && mine.clan !== top.clan ? `your house held ${mine.provinces} province${mine.provinces === 1 ? '' : 's'}` : '',
        ].filter(Boolean)),
      );
    }
    const won = seasons.flatMap((s) => s.entries).find((e) => e.note?.kind === 'victory');
    if (won && won.note?.kind === 'victory') {
      const n = won.note;
      const how = n.type === 'shogunate' ? 'and the Emperor named their lord shogun' : n.type === 'domination' ? 'having brought the land under their banners' : 'standing above every rival';
      paragraphs.push(
        paragraph([
          `In the ${won.season} of the ${ORDINAL[won.year - 1] ?? won.year} year the wars came to an end. ${cap(clan(n.clan))} ${n.clan === me ? 'ruled' : 'ruled'} the realm, ${how}`,
          me && n.clan !== me ? `Your house, the ${data.clans[me].name}, bowed to the new masters of Japan` : '',
        ].filter(Boolean)),
      );
    }
    if (paragraphs.length) chapters.push({ title: `Era ${ROMAN[era - 1] ?? era}: ${ERA_TITLES[era - 1] ?? ''}`, paragraphs });
  }
  return chapters;
}

/** The chronicle as plain text (for Claude, and for saving). */
export function storyText(chapters: Chapter[]): string {
  return chapters.map((c) => `${c.title}\n\n${c.paragraphs.join('\n\n')}`).join('\n\n');
}
