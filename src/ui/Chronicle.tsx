// The chronicle window: the game so far (or the whole game) told as a story.
// In a Claude artifact it can also ask Claude for a freer retelling.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClanId, GameData, GameState } from '../engine';
import { Modal } from './Modals';
import { storyText, tellStory } from './story';
import { download } from './useGame';

type Sample = ((input: string, opts?: { onText?: (u: { text: string }) => void; signal?: AbortSignal; modelTier?: string }) => Promise<{ text: string }>) | null;

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> };
  }
}

/** Claude, when this page runs as an artifact that may ask it (null elsewhere). */
function useSample(): Sample {
  const [sample, setSample] = useState<Sample>(null);
  useEffect(() => {
    let live = true;
    window.claude?.use('sample').then((s) => live && setSample(() => (s as Sample) ?? null)).catch(() => {});
    return () => { live = false; };
  }, []);
  return sample;
}

function retellPrompt(text: string, data: GameData, me: ClanId | null): string {
  return [
    'You are the court chronicler of Sengoku Japan, writing a war tale in the manner of the gunki monogatari.',
    'Retell the game of Tenka below as a vivid story of 400 to 600 words in English prose, in the past tense.',
    'Use one short chapter per era, each starting with a heading line that begins "## ".',
    'Stay true to the facts given: do not invent battles, outcomes, places or the names of people. You may add atmosphere: weather, banners, fear, pride, the mood of the court.',
    me ? `The reader played the ${data.clans[me].name}; call them "your house" or the ${data.clans[me].name}.` : '',
    'Write plain text only, no other markup.',
    '',
    'The record:',
    text,
  ].filter(Boolean).join('\n');
}

/** Plain text with "## " heading lines, shown safely as headings and paragraphs. */
function Retold({ text }: { text: string }) {
  return (
    <div className="retold">
      {text.split(/\n+/).filter((l) => l.trim()).map((l, i) =>
        l.startsWith('## ') ? <h4 key={i}>{l.slice(3)}</h4> : <p key={i}>{l}</p>,
      )}
    </div>
  );
}

export function ChronicleModal({ game, data, me, title, onClose }: { game: GameState; data: GameData; me: ClanId | null; title: string; onClose: () => void }) {
  const chapters = useMemo(() => tellStory(game, data, me), [game, data, me]);
  const text = useMemo(() => storyText(chapters), [chapters]);
  const sample = useSample();
  const [retold, setRetold] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const retell = async () => {
    if (!sample) return;
    abort.current?.abort();
    abort.current = new AbortController();
    setBusy(true);
    setProblem(null);
    setRetold('');
    try {
      const r = await sample(retellPrompt(text, data, me), { onText: (u) => setRetold(u.text), signal: abort.current.signal, modelTier: 'default' });
      setRetold(r.text);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'not_granted') setHidden(true);
      setProblem(code === 'rate_limited' ? 'Claude is busy right now; try again in a little while.' : code === 'not_granted' ? null : 'Claude could not retell the story this time.');
      setRetold((t) => t || null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="chronicle">
        {chapters.length <= 1 && <p className="muted">Nothing worth a chronicler's ink has happened yet.</p>}
        {retold !== null ? (
          <>
            <Retold text={retold || 'The chronicler dips his brush…'} />
            {!busy && <button className="link" onClick={() => setRetold(null)}>Show the plain chronicle</button>}
          </>
        ) : (
          chapters.map((c) => (
            <section key={c.title}>
              <h4>{c.title}</h4>
              {c.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
            </section>
          ))
        )}
      </div>
      {problem && <p className="warn small">{problem}</p>}
      <div className="buttons">
        <button className="primary" onClick={onClose}>Continue</button>
        {sample && !hidden && chapters.length > 1 && (
          <button onClick={retell} disabled={busy}>{busy ? 'Claude is writing…' : '✒ Retell it with Claude'}</button>
        )}
        <button onClick={() => download(`tenka-chronicle-y${game.year}.txt`, retold || text, 'text/plain')}>Save as text</button>
      </div>
    </Modal>
  );
}
