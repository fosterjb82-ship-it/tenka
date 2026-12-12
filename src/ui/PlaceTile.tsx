// The tile shown when you click a province or sea zone: a picture of the place
// as it is now, its details, and (on your turn) the actions that start there.

import { useEffect } from 'react';
import type { GameData, GameState } from '../engine';
import { PlaceArt } from './art/place';
import { ProvinceDetail } from './Details';
import type { ActionInfo, ActionKind } from './turn';

const STARTS: { kind: ActionKind; label: string }[] = [
  { kind: 'march', label: 'Move from here' },
  { kind: 'seaMarch', label: 'Sea March from here' },
  { kind: 'sail', label: 'Sail from here' },
  { kind: 'muster', label: 'Muster here' },
  { kind: 'fortify', label: 'Fortify' },
];

export function PlaceTile({ game, data, id, actions, onStart, onClose }: {
  game: GameState; data: GameData; id: string; actions: ActionInfo[];
  onStart: (kind: ActionKind, place: string) => void; onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const here = STARTS.filter((s) => actions.find((a) => a.kind === s.kind && !a.blocked)?.options.includes(id));
  return (
    <div className="place-tile" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <button className="tile-close" title="Close (Esc)" onClick={onClose}>×</button>
      <PlaceArt game={game} data={data} id={id} />
      <ProvinceDetail game={game} data={data} id={id} />
      {here.length > 0 && (
        <div className="tile-actions">
          {here.map((s) => <button key={s.kind} className="primary" onClick={() => onStart(s.kind, id)}>{s.label}</button>)}
        </div>
      )}
    </div>
  );
}
