// The moment before the head start: who hunts? The wheel spins on every phone, then everyone
// sees the result. The result itself is already in the start message, so this is only the show.
import { useEffect, useRef } from 'react';
import { SPIN_EACH, reelAt } from '../engine/rules';
import type { Session } from '../engine/session';
import { Avatar } from './Lobby';
import { play, tickSound } from './sound';

const SPIN_SHARE = 0.8; // the rest of each turn holds on the winner

export function Reveal({ session }: { session: Session }) {
  const game = session.game!;
  const spin = game.pick === 'spin';
  const total = game.reveal ?? 0;
  const t = Math.max(0, total + session.elapsed); // seconds since the reveal began
  const hunters = game.hunters;
  const turn = Math.floor(t / SPIN_EACH);
  const spinning = spin && turn < hunters.length;

  // Everyone left in the draw, in a fixed order, minus hunters already chosen.
  const left = game.players.filter((p) => !hunters.slice(0, spinning ? turn : 0).includes(p.id));
  const target = spinning ? Math.max(0, left.findIndex((p) => p.id === hunters[turn])) : 0;
  const into = (t - turn * SPIN_EACH) / (SPIN_EACH * SPIN_SHARE);
  const at = spinning ? reelAt(into, left.length, target) : 0;

  const last = useRef(-1);
  const landed = useRef(false);
  useEffect(() => {
    if (spinning && last.current !== turn * 1000 + at) {
      last.current = turn * 1000 + at;
      if (into < 1) tickSound();
      else if (into >= 1 && at === target) play('hidden');
    }
    if (!spinning && !landed.current) {
      landed.current = true;
      play(hunters.includes(session.id) ? 'caught' : 'coin');
    }
  });

  const me = hunters.includes(session.id);
  const rows = spinning ? [-2, -1, 0, 1, 2].map((o) => left[(((at + o) % left.length) + left.length) % left.length]) : [];

  return (
    <div className="reveal" role="status">
      <small>{spinning ? (hunters.length > 1 ? `Choosing hunter ${turn + 1} of ${hunters.length}` : 'Choosing the hunter') : 'The hunt is on'}</small>
      {spinning ? (
        <ul className="reel" aria-live="off">
          {rows.map((p, i) => (
            <li key={i} className={i === 2 ? 'on' : ''} style={{ opacity: i === 2 ? 1 : i === 1 || i === 3 ? 0.45 : 0.2 }}>
              <Avatar name={p.name} />
              <span>{p.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <h2 className={me ? 'is-hunter' : ''}>{me ? 'You are the HUNTER' : 'You are a RUNNER'}</h2>
          <ul className="chosen">
            {hunters.map((id) => {
              const p = game.players.find((x) => x.id === id);
              return (
                <li key={id}>
                  <Avatar name={p?.name ?? '?'} />
                  <span>{p?.name}</span>
                  <b>hunter</b>
                </li>
              );
            })}
          </ul>
          <p>{me ? 'Hunters stay blind for 30 seconds. Count down, then find them.' : 'You get 30 seconds to scatter and hide.'}</p>
        </>
      )}
    </div>
  );
}
