// The chronicle window: the game so far (or the whole game) told as a story.
// In a Claude artifact it can also ask Claude for a freer retelling.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClanId, GameData, GameState } from '../engine';
import { Modal } from './Modals';
import { useNarrator } from './narrator';
import { storyText, tellStory, type Chapter } from './story';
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

interface Block {
  heading: boolean;
  text: string;
}

/** The story as headings and paragraphs (from the chronicle, or Claude's "## " heading lines). */
function blocksOf(chapters: Chapter[], retold: string | null): Block[] {
  if (retold !== null) {
    return retold.split(/\n+/).filter((l) => l.trim()).map((l) => (l.startsWith('## ') ? { heading: true, text: l.slice(3) } : { heading: false, text: l }));
  }
  return chapters.flatMap((c) => [{ heading: true, text: c.title }, ...c.paragraphs.map((p) => ({ heading: false, text: p }))]);
}

const ROMAN: Record<string, string> = { I: 'One', II: 'Two', III: 'Three' };
/** How a block should sound: era numerals as words, a pause after headings. */
function spoken(b: Block): string {
  const t = b.text.replace(/\bEra (III|II|I)\b/g, (_, n: string) => `Era ${ROMAN[n]}`);
  return b.heading ? `${t}.` : t;
}

function StoryBlocks({ blocks, current, className }: { blocks: Block[]; current: number | null; className: string }) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    if (current !== null) refs.current[current]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [current]);
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        const cls = i === current ? 'reading' : '';
        return b.heading
          ? <h4 key={i} ref={(el) => { refs.current[i] = el; }} className={cls}>{b.text}</h4>
          : <p key={i} ref={(el) => { refs.current[i] = el; }} className={cls}>{b.text}</p>;
      })}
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
  const narrator = useNarrator();
  const blocks = useMemo(() => blocksOf(chapters, retold), [chapters, retold]);
  // A different text (Claude's retelling, or back to the plain one) stops the reading.
  const { stop } = narrator;
  useEffect(() => { stop(); }, [retold === null, stop]);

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
            {retold ? <StoryBlocks blocks={blocks} current={narrator.current} className="retold" /> : <p className="muted">The chronicler dips his brush…</p>}
            {!busy && <button className="link" onClick={() => setRetold(null)}>Show the plain chronicle</button>}
          </>
        ) : (
          chapters.length > 1 && <StoryBlocks blocks={blocks} current={narrator.current} className="story-blocks" />
        )}
      </div>
      {narrator.available && chapters.length > 1 && !(busy && retold !== null) && (
        <div className="narrator">
          {narrator.state === 'idle' ? (
            <button className="narrator-play" onClick={() => narrator.play(blocks.map(spoken))}>▶ Listen to the {retold ? 'retelling' : 'chronicle'}</button>
          ) : (
            <>
              {narrator.state === 'paused'
                ? <button className="narrator-play" onClick={narrator.resume}>▶ Resume</button>
                : <button className="narrator-play" onClick={narrator.pause}>⏸ Pause</button>}
              <button onClick={narrator.stop}>■ Stop</button>
              <span className="narrator-note small">{narrator.state === 'paused' ? 'Paused' : 'Reading aloud…'}{narrator.current !== null ? ` · ${narrator.current + 1} of ${blocks.length}` : ''}</span>
            </>
          )}
          {narrator.state === 'idle' && <span className="narrator-note small muted">{narrator.claudeVoice ? 'Read in a Claude voice' : 'Read by your browser'}</span>}
        </div>
      )}
      {narrator.problem && <p className="warn small">{narrator.problem}</p>}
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
