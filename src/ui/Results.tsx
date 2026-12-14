import { useEffect, useRef } from 'react';
import type { Session } from '../engine/session';

export function Results({ session, onDone }: { session: Session; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ranked = [...session.players.values()].sort((a, b) => b.coins - a.coins);
  const title =
    session.winner === 'hunters'
      ? 'The hunters got everyone'
      : ranked.length > 1 && ranked[0].coins === ranked[1].coins
        ? 'It’s a tie'
        : ranked[0].id === session.id
          ? 'You win!'
          : `${ranked[0].name} wins`;

  // Replay of your own path: orange while seen, icy dots where you were hidden.
  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const radius = session.game!.radius;
    const scale = el.width / (radius * 2.2);
    const at = (p: { x: number; y: number }) => [el.width / 2 + p.x * scale, el.height / 2 - p.y * scale] as const;
    let i = 1;
    g.clearRect(0, 0, el.width, el.height);
    g.strokeStyle = 'rgba(127,216,255,.4)';
    g.beginPath();
    g.arc(el.width / 2, el.height / 2, radius * scale, 0, Math.PI * 2);
    g.stroke();
    const step = Math.max(1, Math.floor(session.trail.length / 250));
    const timer = window.setInterval(() => {
      for (let k = 0; k < step && i < session.trail.length; k++, i++) {
        const a = session.trail[i - 1];
        const b = session.trail[i];
        g.strokeStyle = b.role === 'hunter' ? '#ff3d68' : '#ff7a2f';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(...at(a.p));
        g.lineTo(...at(b.p));
        g.stroke();
        if (b.hidden) {
          g.fillStyle = '#7fd8ff';
          g.beginPath();
          g.arc(...at(b.p), 6, 0, Math.PI * 2);
          g.fill();
        }
      }
      if (i >= session.trail.length) window.clearInterval(timer);
    }, 30);
    return () => window.clearInterval(timer);
  }, [session]);

  return (
    <main className="page">
      <h1 className="result">{title}</h1>
      <ol className="ranking">
        {ranked.map((p) => (
          <li key={p.id} className={p.id === session.id ? 'me' : ''}>
            <span>{p.name}</span>
            <small>{p.role === 'hunter' ? 'hunter' : 'runner'}</small>
            <strong>
              <i className="coin" /> {p.coins}
            </strong>
          </li>
        ))}
      </ol>
      <p className="muted">Your path. Blue dots mark where you froze.</p>
      <canvas ref={canvas} width={600} height={600} className="replay" />
      <button className="primary" onClick={onDone}>
        Play again
      </button>
    </main>
  );
}
