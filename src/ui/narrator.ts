// Reading the chronicle aloud. In the Claude artifact it speaks in a Claude
// voice (the `tts` capability); elsewhere it uses the browser's own speech.
// It reads one block (heading or paragraph) after another and reports which
// one it is on, so the page can highlight and follow it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from './audio/audio';

export type NarratorState = 'idle' | 'speaking' | 'paused';

interface ClaudeTts {
  speak(lines: { text: string; id?: string; rate?: number; language?: string }[] | string, opts?: { rate?: number; voice?: string; language?: string }): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
  onState(cb: (s: { state: string; reason?: string }) => void): unknown;
  onLine(cb: (l: { line: number; id?: string }) => void): unknown;
}

// The Claude voice, found once per page; handlers point at the narrator in use.
let ttsPromise: Promise<ClaudeTts | null> | null = null;
const handlers = { state: (_: { state: string; reason?: string }) => {}, line: (_: { line: number; id?: string }) => {} };
function claudeTts(): Promise<ClaudeTts | null> {
  if (!ttsPromise) {
    ttsPromise = (window.claude?.use('tts') ?? Promise.resolve(null))
      .then((t) => {
        const tts = (t as ClaudeTts | null) ?? null;
        tts?.onState((s) => handlers.state(s));
        tts?.onLine((l) => handlers.line(l));
        return tts;
      })
      .catch(() => null);
  }
  return ttsPromise;
}

/** The browser's speech: one utterance per sentence (long utterances can be cut off in some browsers). */
function sentences(text: string): string[] {
  return text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
}

function englishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => /^en(-|_)GB/i.test(v.lang) && /male|daniel|arthur|george/i.test(v.name))
    ?? voices.find((v) => /^en(-|_)GB/i.test(v.lang))
    ?? voices.find((v) => /^en/i.test(v.lang));
}

export function useNarrator() {
  const [tts, setTts] = useState<ClaudeTts | null>(null);
  const [state, setState] = useState<NarratorState>('idle');
  const [current, setCurrent] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const browser = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const run = useRef(0); // bumps on every new reading, so stale callbacks are ignored

  useEffect(() => {
    let live = true;
    if (window.claude) claudeTts().then((t) => live && setTts(t));
    return () => { live = false; };
  }, []);

  const finish = useCallback(() => {
    setState('idle');
    setCurrent(null);
    audio.duck(false);
  }, []);

  const stop = useCallback(() => {
    run.current++;
    if (tts) tts.stop();
    else if (browser) window.speechSynthesis.cancel();
    finish();
  }, [tts, browser, finish]);

  // Stop reading when the window closes.
  useEffect(() => () => {
    run.current++;
    tts?.stop();
    if (!tts && browser) window.speechSynthesis.cancel();
    audio.duck(false);
  }, [tts, browser]);

  const play = useCallback((blocks: string[]) => {
    const me = ++run.current;
    setProblem(null);
    if (!blocks.length) return;
    audio.duck(true);
    setState('speaking');
    setCurrent(0);
    if (tts) {
      handlers.line = ({ id, line }) => { if (run.current === me) setCurrent(id !== undefined ? Number(id) : line); };
      handlers.state = ({ state: s }) => {
        if (run.current !== me) return;
        if (s === 'speaking') setState('speaking');
        else if (s === 'paused') setState('paused');
        else if (s === 'idle') finish();
      };
      // Each block is one line (well under the 2,000-character limit for a line).
      tts.speak(blocks.map((text, i) => ({ text: text.slice(0, 1990), id: String(i), language: 'en' })), { rate: 0.95 })
        .catch((e: { code?: string }) => {
          if (run.current !== me) return;
          finish();
          if (e?.code === 'not_granted') setBlocked(true);
          else if (e?.code === 'rate_limited') setProblem('The narrator needs a short rest; try again in a little while.');
          else if (e?.code === 'busy') setProblem('The narrator is busy while you dictate.');
          else if (e?.code && e.code !== 'viewer_stopped' && e.code !== 'interrupted') setProblem('The story could not be read aloud this time.');
        });
      return;
    }
    if (!browser) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const voice = englishVoice();
    const parts = blocks.flatMap((b, i) => sentences(b).map((text) => ({ text, i })));
    parts.forEach((p, k) => {
      const u = new SpeechSynthesisUtterance(p.text);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? 'en-GB';
      u.rate = 0.95;
      u.onstart = () => { if (run.current === me) setCurrent(p.i); };
      if (k === parts.length - 1) u.onend = () => { if (run.current === me) finish(); };
      u.onerror = (ev) => {
        if (run.current !== me || ev.error === 'canceled' || ev.error === 'interrupted') return;
        finish();
        setProblem('Your browser could not read the story aloud.');
      };
      synth.speak(u);
    });
  }, [tts, browser, finish]);

  const pause = useCallback(() => {
    if (tts) tts.pause();
    else if (browser) window.speechSynthesis.pause();
    setState('paused');
  }, [tts, browser]);

  const resume = useCallback(() => {
    if (tts) tts.resume();
    else if (browser) window.speechSynthesis.resume();
    setState('speaking');
  }, [tts, browser]);

  return { available: !blocked && (!!tts || browser), claudeVoice: !!tts, state, current, problem, play, pause, resume, stop };
}
