import { loadSeat, bestScore } from '../storage';
import { Preview } from './Preview';
import { Arrow, Logo, SoundButton } from './icons';

type Props = {
  code: string;
  safe: boolean;
  busy: boolean;
  error: string;
  onCode: (code: string) => void;
  onSafe: (safe: boolean) => void;
  onDemo: () => void;
  onSolo: () => void;
  onCreate: () => void;
  onJoin: () => void;
  onRejoin: () => void;
};

export function Home(p: Props) {
  const seat = loadSeat();
  const best = bestScore();
  return (
    <main className="page">
      <header className="bar">
        <span className="wordmark">
          <Logo /> BLINK
        </span>
        <SoundButton />
      </header>

      <section className="hero">
        <Radar />
        <h1>
          Move and you’re seen.
          <br />
          <em>Stop and you vanish.</em>
        </h1>
        <p>A real-world hide-and-hunt for 2 to 20 friends. Your phone knows when you freeze.</p>
      </section>

      {p.error && (
        <div className="alert" role="alert">
          <p>{p.error}</p>
          <button className="link" onClick={p.onDemo}>
            Play the desk demo instead
          </button>
        </div>
      )}

      {seat && (
        <button className="button ghost" onClick={p.onRejoin} disabled={p.busy}>
          Rejoin game {seat.code}
        </button>
      )}
      <button className="button primary" onClick={p.onDemo} disabled={p.busy}>
        Try the demo <Arrow />
      </button>
      <p className="hint">3 minutes, no walking. Arrow keys or the stick.</p>

      <Preview />

      <section className="card">
        <h2>Play outside</h2>
        <label className="check">
          <input type="checkbox" checked={p.safe} onChange={(e) => p.onSafe(e.target.checked)} />
          <span>I’ll stay off roads and stairs, and play in an open, familiar place.</span>
        </label>
        <button className="button secondary" onClick={p.onCreate} disabled={p.busy}>
          Create a game
        </button>
        <form
          className="join"
          onSubmit={(e) => {
            e.preventDefault();
            p.onJoin();
          }}
        >
          <input
            placeholder="CODE"
            maxLength={6}
            value={p.code}
            onChange={(e) => p.onCode(e.target.value.toUpperCase())}
            aria-label="Game code"
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button className="button secondary" disabled={p.busy}>
            Join
          </button>
        </form>
        <button className="link" onClick={p.onSolo} disabled={p.busy}>
          Solo against the computer{best > 0 && ` · best ${best} coins`}
        </button>
      </section>

      <section className="steps" aria-label="How to play">
        <article>
          <svg viewBox="0 0 80 56" aria-hidden="true">
            <path d="M6 44C20 44 18 20 34 22s14 18 28 6" fill="none" stroke="#ff7a2f" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
            <circle cx="66" cy="24" r="8" fill="#ff7a2f" />
          </svg>
          <h3>Walk</h3>
          <p>Hunters see your dot.</p>
        </article>
        <article>
          <svg viewBox="0 0 80 56" aria-hidden="true">
            <circle cx="40" cy="28" r="20" fill="none" stroke="#7fd8ff" strokeWidth="2.500" strokeDasharray="4 6" />
            <circle cx="40" cy="28" r="8" fill="#7fd8ff" />
          </svg>
          <h3>Freeze</h3>
          <p>3 seconds and you’re gone.</p>
        </article>
        <article>
          <svg viewBox="0 0 80 56" aria-hidden="true">
            <circle cx="26" cy="34" r="9" fill="#ffd54a" />
            <circle cx="52" cy="20" r="9" fill="#ffd54a" />
            <circle cx="62" cy="42" r="6" fill="#ffd54a" opacity=".5" />
          </svg>
          <h3>Grab</h3>
          <p>Most coins wins.</p>
        </article>
      </section>

      <ul className="facts">
        <li>
          <b>The Blink</b> Every few minutes the hunters’ screens go black. Run.
        </li>
        <li>
          <b>Caught?</b> You lose half your coins and join the hunt.
        </li>
        <li>
          <b>Private</b> A frozen player sends no live location, and no location is stored.
        </li>
      </ul>
    </main>
  );
}

/** The idea in one picture: a sweep finds the moving dot and misses the frozen one. */
function Radar() {
  return (
    <div className="radar" aria-hidden="true">
      <i className="sweep" />
      <i className="runner" />
      <i className="frozen" />
      <i className="coin-a" />
      <i className="coin-b" />
      <i className="core" />
    </div>
  );
}
