// A game that plays itself on the front page, on the real campus, so visitors see the idea at once.
import { useEffect, useRef, useState } from 'react';
import { Showcase } from '../bot/showcase';
import { Field } from './Field';

// An open lawn between the academic blocks, the hostels and the courts.
const SPOT = { lat: 28.983961 + -20 / 111320, lng: 77.090618 + 12 / (Math.cos((28.983961 * Math.PI) / 180) * 111320) };

const CAPTIONS = {
  walk: ['Walk', 'Move, and the hunter sees you.'],
  freeze: ['Freeze', 'Stand still for 3 seconds…'],
  gone: ['Vanish', 'Gone from the hunter’s screen.'],
} as const;

export function Preview() {
  const box = useRef<HTMLElement>(null);
  const [show, setShow] = useState<Showcase | null>(null);
  const [moment, setMoment] = useState<keyof typeof CAPTIONS>('walk');
  const [coins, setCoins] = useState(0);
  const [near, setNear] = useState(false);

  // Nothing loads until the picture scrolls into view, and nothing loads on a data saver.
  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || !box.current) return;
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '200px' });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (near && !show) setShow(new Showcase(SPOT));
  }, [near, show]);

  // Plays only while it is on screen.
  useEffect(() => {
    if (!show || !near) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      show.step(Math.min(0.5, (now - last) / 1000), Date.now() / 1000);
      last = now;
      setMoment(show.moment);
      setCoins(show.coins);
    }, 100);
    return () => window.clearInterval(timer);
  }, [show, near]);

  const [title, line] = CAPTIONS[moment];
  return (
    <section ref={box} className="preview" aria-label="A short game, playing itself">
      <h2>See it in action</h2>
      <div className="preview-screen">
        {show ? <Field session={show.viewer} compact /> : <p className="preview-wait">Loading the campus…</p>}
        <span className="preview-tag">Hunter’s view</span>
        <span className="preview-coins">
          <i className="coin" /> {coins}
        </span>
        <div className={`preview-caption ${moment}`} aria-live="off">
          <b>{title}</b>
          <span>{line}</span>
        </div>
      </div>
      <ol className="preview-steps" aria-hidden="true">
        {(Object.keys(CAPTIONS) as (keyof typeof CAPTIONS)[]).map((key) => (
          <li key={key} className={key === moment ? 'on' : ''}>
            {CAPTIONS[key][0]}
          </li>
        ))}
      </ol>
      <p className="muted">Runners show while they move and disappear when they freeze. Hunters only see what they can see.</p>
    </section>
  );
}
