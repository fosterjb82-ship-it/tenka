import { afterEach, describe, expect, it, vi } from 'vitest';
import { clampView, zoomAt } from '../src/ui/Board';
import { HOVER_DELAY_MS, hoverDetail } from '../src/ui/Hover';

describe('map zoom', () => {
  it('zooms around the cursor: the point under it stays put', () => {
    const v = zoomAt({ s: 1, x: 0, y: 0 }, 2, 300, 200, 800, 600);
    expect(v.s).toBe(2);
    // board point under the cursor: (300 - x) / s
    expect((300 - v.x) / v.s).toBeCloseTo(300);
    expect((200 - v.y) / v.s).toBeCloseTo(200);
  });

  it('stays between 1× and 5× and never shows empty edges', () => {
    expect(zoomAt({ s: 4, x: 0, y: 0 }, 3, 0, 0, 800, 600).s).toBe(5);
    expect(zoomAt({ s: 1.2, x: -50, y: -50 }, 0.1, 400, 300, 800, 600)).toEqual({ s: 1, x: 0, y: 0 });
    expect(clampView({ s: 2, x: 100, y: -5000 }, 800, 600)).toEqual({ s: 2, x: 0, y: -600 });
  });
});

describe('hover details', () => {
  afterEach(() => {
    hoverDetail.leave();
    vi.useRealTimers();
  });

  it('opens only after the pointer rests for a second', () => {
    vi.useFakeTimers();
    hoverDetail.enter('card:x', () => 'x', 10, 10);
    vi.advanceTimersByTime(HOVER_DELAY_MS - 50);
    expect(hoverDetail.current).toBeNull();
    // Moving within the same item doesn't restart the wait.
    hoverDetail.enter('card:x', () => 'x', 12, 12);
    vi.advanceTimersByTime(60);
    expect(hoverDetail.current).toBe('card:x');
  });

  it('leaving before the second cancels it; a new item restarts the wait', () => {
    vi.useFakeTimers();
    hoverDetail.enter('a', () => 'a', 0, 0);
    vi.advanceTimersByTime(800);
    hoverDetail.enter('b', () => 'b', 0, 0);
    vi.advanceTimersByTime(800);
    expect(hoverDetail.current).toBeNull();
    vi.advanceTimersByTime(300);
    expect(hoverDetail.current).toBe('b');
    hoverDetail.leave('a'); // not the open one: ignored
    expect(hoverDetail.current).toBe('b');
    hoverDetail.leave('b');
    expect(hoverDetail.current).toBeNull();
  });
});
