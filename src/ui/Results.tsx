import { useEffect, useRef, useState } from 'react';
import type { Session, TrailPoint } from '../engine/session';
import { saveScore } from '../storage';
import { Avatar } from './Lobby';

const PATHS = ['#ff7a2f', '#ff3d68', '#9b8cff', '#5fe0a0', '#ffd54a', '#57c7ff', '#ff8fd0', '#c9e265'];

export function Results({ session, solo, onDone }: { session: Session; solo: boolean; onDone: () => void }) {
  const ranked = [...session.players.values()].sort((a, b) => b.coins - a.coins);
  const [score] = useState(() => (solo ? saveScore(session.self.coins) : null));
  const [run, setRun] = useState(0);
  const mine = session.trail;
  const walked = mine.reduce((sum, t, i) => (i ? sum + Math.hypot(t.p.x - mine[i - 1].p.x, t.p.y - mine[i - 1].p.y) : 0), 0);
  const frozen = mine.filter((t) => t.hidden).length;
  const caughtAll = session.winner === 'hunters';
  const title = solo
    ? caughtAll
      ? 'Caught!'
      : 'You survived!'
    : caughtAll
      ? 'The hunters got everyone'
      : ranked.length > 1 && ranked[0].coins === ranked[1].coins
        ? 'It’s a tie'
        : ranked[0].id === session.id
          ? 'You win!'
          : `${ranked[0].name} wins`;

  return (
    <main className="page">
      <p className="eyebrow">{session.mode.name}</p>
      <h1 className="result">{title}</h1>
      {score && <p className={score.isNew ? 'record' : 'muted'}>{score.isNew ? `New best: ${score.best} coins` : `Your best: ${score.best} coins`}</p>}

      <dl className="stats">
        <div>
          <dt>Coins</dt>
          <dd>{session.self.coins}</dd>
        </div>
        <div>
          <dt>Walked</dt>
          <dd>{Math.round(walked)} m</dd>
        </div>
        <div>
          <dt>Invisible</dt>
          <dd>{frozen} s</dd>
        </div>
      </dl>

      {!solo && (
        <ol className="roster">
          {ranked.map((p, i) => (
            <li key={p.id} className={p.id === session.id ? 'me' : ''}>
              <b>{i + 1}</b>
              <Avatar name={p.name} />
              <span>{p.name}</span>
              <small>{p.role === 'hunter' ? 'hunter' : 'runner'}</small>
              <strong>
                <i className="coin" /> {p.coins}
              </strong>
            </li>
          ))}
        </ol>
      )}

      <section className="section">
        <h2>
          Replay
          <button className="link" onClick={() => setRun(run + 1)}>
            Watch again
          </button>
        </h2>
        <Replay session={session} run={run} />
        <p className="muted">Blue rings show where someone froze.</p>
      </section>

      <div className="dock">
        <button className="button primary" onClick={onDone}>
          Play again
        </button>
      </div>
    </main>
  );
}

/** Everyone's path drawn together over six seconds. */
function Replay({ session, run }: { session: Session; run: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trails = [...session.trails.entries()];

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const radius = session.game!.radius;
    const scale = el.width / (radius * 2.3);
    const at = (p: TrailPoint) => [el.width / 2 + p[0] * scale, el.height / 2 - p[1] * scale] as const;
    const begin = performance.now();
    let request = 0;

    const draw = (now: number) => {
      const done = Math.min(1, (now - begin) / 6000);
      g.clearRect(0, 0, el.width, el.height);
      g.strokeStyle = 'rgba(127,216,255,.35)';
      g.setLineDash([10, 12]);
      g.lineWidth = 2;
      g.beginPath();
      g.arc(el.width / 2, el.height / 2, radius * scale, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);

      trails.forEach(([, points], n) => {
        const count = Math.ceil(points.length * done);
        if (!count) return;
        g.strokeStyle = PATHS[n % PATHS.length];
        g.lineWidth = 4;
        g.lineJoin = g.lineCap = 'round';
        g.beginPath();
        points.slice(0, count).forEach((p, i) => (i ? g.lineTo(...at(p)) : g.moveTo(...at(p))));
        g.stroke();
        g.strokeStyle = '#7fd8ff';
        g.lineWidth = 2;
        for (let i = 0; i < count; i++) {
          if (!points[i][2]) continue;
          g.beginPath();
          g.arc(...at(points[i]), 9, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = PATHS[n % PATHS.length];
        g.beginPath();
        g.arc(...at(points[count - 1]), 9, 0, Math.PI * 2);
        g.fill();
      });
      if (done < 1) request = requestAnimationFrame(draw);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
    // Start over when another player's path arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, run, trails.length]);

  return (
    <>
      <canvas ref={canvas} width={720} height={720} className="replay" />
      <ul className="legend">
        {trails.map(([id], n) => (
          <li key={id}>
            <i style={{ background: PATHS[n % PATHS.length] }} />
            {id === session.id ? 'You' : (session.players.get(id)?.name ?? 'Player')}
          </li>
        ))}
      </ul>
    </>
  );
}
