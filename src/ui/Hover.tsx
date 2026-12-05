// Hover details: rest the pointer on anything with details (a province, a unit
// stack, a card, a clan) and after a second a detail popup opens beside it.
// One popup at a time; it closes when the pointer leaves or on any click.

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

export const HOVER_DELAY_MS = 1000;

type Render = () => ReactNode;
interface Shown {
  key: string;
  render: Render;
  x: number;
  y: number;
}

let shown: Shown | null = null;
let pending: Shown | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const hoverDetail = {
  /** The pointer is over `key`; show `render()` if it stays a second. Repeated calls for the same key are ignored. */
  enter(key: string, render: Render, x: number, y: number): void {
    if (shown?.key === key) return;
    if (pending?.key === key) {
      pending.render = render;
      return;
    }
    hoverDetail.leave();
    pending = { key, render, x, y };
    timer = setTimeout(() => {
      shown = pending;
      pending = null;
      timer = null;
      emit();
    }, HOVER_DELAY_MS);
  },
  /** Track the pointer until the popup opens (it opens where the pointer is). */
  move(x: number, y: number): void {
    if (pending) {
      pending.x = x;
      pending.y = y;
    }
  },
  /** The pointer left (`key`, or anything when omitted). */
  leave(key?: string): void {
    if (key && shown?.key !== key && pending?.key !== key) return;
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
    if (shown) {
      shown = null;
      emit();
    }
  },
  get current(): string | null {
    return shown?.key ?? null;
  },
};

/** Handlers to spread on an element that has details. */
export function hoverProps(key: string, render: Render) {
  return {
    onMouseEnter: (e: React.MouseEvent) => hoverDetail.enter(key, render, e.clientX, e.clientY),
    onMouseMove: (e: React.MouseEvent) => {
      hoverDetail.enter(key, render, e.clientX, e.clientY);
      hoverDetail.move(e.clientX, e.clientY);
    },
    onMouseLeave: () => hoverDetail.leave(key),
  };
}

/** Mount once: draws the open popup, kept inside the window. */
export function HoverLayer() {
  const s = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => shown,
  );
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!s || !ref.current) return setPos(null);
    const r = ref.current.getBoundingClientRect();
    const pad = 10;
    let left = s.x + 18;
    let top = s.y + 18;
    if (left + r.width > window.innerWidth - pad) left = Math.max(pad, s.x - r.width - 18);
    if (top + r.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - r.height - pad);
    setPos({ left, top });
  }, [s]);

  // Close on any click, key or scroll of the page.
  useLayoutEffect(() => {
    const close = () => hoverDetail.leave();
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('blur', close);
    };
  }, []);

  if (!s) return null;
  return (
    <div ref={ref} className="detail-popup" role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: s.x + 18, top: s.y + 18, visibility: 'hidden' }}>
      {s.render()}
    </div>
  );
}
