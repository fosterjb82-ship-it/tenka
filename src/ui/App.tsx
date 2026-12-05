import { useState } from 'react';
import type { GameState } from '../engine';
import { GameScreen } from './GameScreen';
import { Menu } from './Menu';
import { useAudioUnlock } from './audio/AudioControls';
import { HoverLayer } from './Hover';

export function App() {
  const [game, setGame] = useState<GameState | null>(null);
  // A new key per game resets all game-screen state.
  const [key, setKey] = useState(0);
  useAudioUnlock();
  return (
    <>
      {game ? <GameScreen key={key} initial={game} onMenu={() => setGame(null)} /> : <Menu onStart={(g) => { setGame(g); setKey((k) => k + 1); }} />}
      <HoverLayer />
    </>
  );
}
