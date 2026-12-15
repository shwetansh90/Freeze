// The play area: a canvas for the game, over a real map when there is a location.
import { useEffect, useRef, useState } from 'react';
import { CATCH_RADIUS, distance, type Point } from '../engine/rules';
import { saveTheme, theme, type Theme } from '../storage';
import type { Session } from '../engine/session';
import { toLatLng } from '../sensors/sensors';
import type { GameMap, Insets } from './map';
import { SatelliteButton } from './SatelliteButton';
import { setFloorGlow } from './buildings';

const PALETTE = {
  day: { ember: '#d9660f', cream: '#0b101c', hunter: '#d92d55', coin: '#d99500', edge: '#ffffff', area: '217,102,15', label: '#ffffffee', ink: '#0b101c' },
  night: { ember: '#ff7a2f', cream: '#fff1e3', hunter: '#ff3d68', coin: '#ffd54a', edge: '#05080f', area: '255,122,47', label: '#0b101cd1', ink: '#f6f1ea' },
};
const FULL: Insets = { top: 120, bottom: 220, left: 14, right: 14 };
const COMPACT: Insets = { top: 30, bottom: 70, left: 10, right: 10 };

const glows = new Map<string, HTMLCanvasElement>();
/** A soft halo drawn once per colour; blurring on every frame stutters on phones. */
function glow(color: string) {
  let image = glows.get(color);
  if (!image) {
    image = document.createElement('canvas');
    image.width = image.height = 64;
    const g = image.getContext('2d')!;
    const fade = g.createRadialGradient(32, 32, 6, 32, 32, 32);
    fade.addColorStop(0, `${color}88`);
    fade.addColorStop(1, `${color}00`);
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    glows.set(color, image);
  }
  return image;
}

/** `compact` is the small front-page preview: no buttons, and the whole area in view. */
export function Field({ session, compact = false }: { session: Session; compact?: boolean }) {
  const INSETS = compact ? COMPACT : FULL;
  const [look, setLook] = useState<Theme>(theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<GameMap | null>(null);
  const floorLit = useRef('');
  const [chase, setChase] = useState(!compact);
  const chasing = useRef(chase);
  chasing.current = chase;
  const center = session.game?.center;
  const radius = session.game?.radius ?? 60;

  useEffect(() => {
    if (!center) return;
    let gone = false;
    const resize = () => !chasing.current && map.current?.fit();
    void import('./map').then(({ createMap }) => {
      if (!gone && holder.current) map.current = createMap(holder.current, center, radius, INSETS, { tilt: true, touch: !compact, built: session.game?.built });
      if (!gone && !chasing.current) map.current?.overview();
    });
    window.addEventListener('resize', resize);
    return () => {
      gone = true;
      window.removeEventListener('resize', resize);
      map.current?.map.remove();
      map.current = null;
    };
  }, [center, radius, session]);

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const shown = new Map<string, Point>(); // drawn positions, eased so dots glide
    let step = 0; // share of the remaining distance to cover this frame
    let last = 0;
    const ease = (id: string, to: Point) => {
      const from = shown.get(id) ?? to;
      const next = { x: from.x + (to.x - from.x) * step, y: from.y + (to.y - from.y) * step };
      shown.set(id, next);
      return next;
    };
    let request = 0;
    const COLORS = PALETTE[look];
    const tails = new Map<string, Point[]>(); // where a seen runner has just been
    let heading = 0; // the way your arrow points, 0 = north
    let from: Point | null = null;

    const draw = (time: number) => {
      request = requestAnimationFrame(draw);
      step = 1 - Math.exp(-Math.min(100, time - last) / 350);
      last = time;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (el.width !== Math.round(width * ratio) || el.height !== Math.round(height * ratio)) {
        el.width = Math.round(width * ratio);
        el.height = Math.round(height * ratio);
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);

      const tall = height - INSETS.top - INSETS.bottom;
      const flat = Math.max(0.1, Math.min(width - 28, tall) / (radius * 2.14));
      const gm = center ? map.current : null;
      // The floor you stand on lights up on the building.
      const bld = session.building;
      const glowKey = bld && session.floor >= 0 ? `${bld.index}:${session.floor}` : '';
      if (gm && glowKey !== floorLit.current) {
        floorLit.current = glowKey;
        setFloorGlow(gm.map, bld ? { index: bld.index, floor: session.floor } : null);
      }
      if (gm && center && chasing.current) gm.follow(toLatLng(center, session.me.position), (heading * 180) / Math.PI, step);
      // Ground far behind a tilted camera projects nonsense, so pull it up to just off screen.
      let clamp = (p: Point) => p;
      if (gm && center) {
        const pitch = (gm.map.getPitch() * Math.PI) / 180;
        const bearing = (gm.map.getBearing() * Math.PI) / 180;
        const mpp = (78271.517 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** gm.map.getZoom();
        const limit = 0.6 * 1.5 * height * Math.sin(pitch) * mpp;
        const unit = toLatLng(center, { x: 1, y: 1 });
        const look = gm.map.getCenter();
        const eye = { x: (look.lng - center.lng) / (unit.lng - center.lng), y: (look.lat - center.lat) / (unit.lat - center.lat) };
        const ahead = { x: Math.sin(bearing), y: Math.cos(bearing) };
        if (limit > 0)
          clamp = (p) => {
            const short = -limit - ((p.x - eye.x) * ahead.x + (p.y - eye.y) * ahead.y);
            return short > 0 ? { x: p.x + ahead.x * short, y: p.y + ahead.y * short } : p;
          };
      }
      const project = (p: Point) => {
        if (gm && center) {
          const q = clamp(p);
          const ll = toLatLng(center, q);
          return gm.map.project([ll.lng, ll.lat]);
        }
        return { x: width / 2 + p.x * flat, y: INSETS.top + tall / 2 - p.y * flat };
      };
      // Figures are larger when the camera is close behind you.
      const size = gm ? (chasing.current ? 1.35 : 0.85) : 1;

      /** A circle of `metres` lying on the ground. */
      const ground = (p: Point, metres: number, add = false) => {
        if (!add) g.beginPath();
        for (let i = 0; i <= 56; i++) {
          const a = (i / 56) * Math.PI * 2;
          const s = project({ x: p.x + Math.cos(a) * metres, y: p.y + Math.sin(a) * metres });
          if (i) g.lineTo(s.x, s.y);
          else g.moveTo(s.x, s.y);
        }
        g.closePath();
      };
      const area = (p: Point, metres: number, color: string, dash: number[] = [], line = 2) => {
        g.save();
        g.strokeStyle = color;
        g.lineWidth = line;
        g.setLineDash(dash);
        ground(p, metres);
        g.stroke();
        g.restore();
      };
      const label = (p: Point, text: string) => {
        const s = project(p);
        const top = s.y - 40 * size - 22;
        g.font = '600 12px "Space Grotesk", sans-serif';
        const w = g.measureText(text).width + 14;
        g.fillStyle = COLORS.label;
        g.beginPath();
        g.roundRect(s.x - w / 2, top, w, 19, 9.5);
        g.fill();
        g.fillStyle = COLORS.ink;
        g.textAlign = 'center';
        g.fillText(text, s.x, top + 13.5);
      };
      /** A little 3D person standing on the ground; hunters wear a pointed hood. */
      const figure = (p: Point, color: string, hunter: boolean, walking: boolean) => {
        const s = project(p);
        g.drawImage(glow(color), s.x - 26 * size, s.y - 13 * size, 52 * size, 26 * size);
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.beginPath();
        g.ellipse(s.x + 3 * size, s.y + 1, 11 * size, 5 * size, 0, 0, Math.PI * 2);
        g.fill();
        g.save();
        g.translate(s.x, s.y - (walking ? Math.abs(Math.sin(time / 130)) * 3 : 0));
        g.scale(size, size);
        g.strokeStyle = COLORS.edge;
        g.lineWidth = 2;
        g.lineJoin = 'round';
        // Body, lit from the left.
        const lit = g.createLinearGradient(-10, 0, 10, 0);
        lit.addColorStop(0, '#ffffff');
        lit.addColorStop(0.35, color);
        lit.addColorStop(1, '#1b1020');
        g.fillStyle = lit;
        g.beginPath();
        g.moveTo(-9, -3);
        g.quadraticCurveTo(-11, -24, 0, -24);
        g.quadraticCurveTo(11, -24, 9, -3);
        g.quadraticCurveTo(0, 2, -9, -3);
        g.fill();
        g.stroke();
        // Head.
        const ball = g.createRadialGradient(-3, -34, 1, 0, -31, 10);
        ball.addColorStop(0, '#ffffff');
        ball.addColorStop(0.4, color);
        ball.addColorStop(1, '#1b1020');
        g.fillStyle = ball;
        g.beginPath();
        if (hunter) {
          g.moveTo(-9, -26);
          g.quadraticCurveTo(-8, -39, 0, -45);
          g.quadraticCurveTo(8, -39, 9, -26);
          g.quadraticCurveTo(0, -20, -9, -26);
        } else g.arc(0, -31, 8, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (hunter) {
          g.fillStyle = '#fff7b0';
          for (const x of [-3, 3]) {
            g.beginPath();
            g.arc(x, -29, 1.7, 0, Math.PI * 2);
            g.fill();
          }
        }
        g.restore();
      };

      // Play area: faint fill and a slowly turning dashed edge. In Classic it closes in.
      const zr = session.zoneRadius;
      if (session.zone.on && zr < radius - 0.5) {
        // Everything outside the zone is tinted as dangerous.
        g.save();
        g.fillStyle = `${COLORS.hunter}2b`;
        ground({ x: 0, y: 0 }, radius * 1.25);
        ground({ x: 0, y: 0 }, zr, true);
        g.fill('evenodd');
        g.restore();
        area({ x: 0, y: 0 }, radius, `rgba(${COLORS.area},.25)`, [3, 9], 1.5);
      }
      g.fillStyle = `rgba(${COLORS.area},.05)`;
      ground({ x: 0, y: 0 }, zr);
      g.fill();
      for (const share of [0.33, 0.66]) area({ x: 0, y: 0 }, zr * share, `rgba(${COLORS.area},.35)`, [], 1);
      // The radar sweep.
      if (g.createConicGradient) {
        const c = project({ x: 0, y: 0 });
        const sweep = g.createConicGradient((time / 1400) % (Math.PI * 2), c.x, c.y);
        sweep.addColorStop(0, `rgba(${COLORS.area},0)`);
        sweep.addColorStop(0.82, `rgba(${COLORS.area},0)`);
        sweep.addColorStop(1, `rgba(${COLORS.area},.22)`);
        g.fillStyle = sweep;
        ground({ x: 0, y: 0 }, zr);
        g.fill();
      }
      area({ x: 0, y: 0 }, zr, session.zone.closing ? COLORS.hunter : `rgba(${COLORS.area},.95)`, [9, 8], 3);

      // Coins are small diamonds, so they are never mistaken for players.
      for (const coin of session.coins) {
        const s = project(coin.at);
        const other = coin.floor !== session.floor;
        g.globalAlpha = other ? 0.3 : 1;
        // Coins hover and spin.
        const y = s.y - (gm ? 11 + Math.sin(time / 380 + coin.n) * 3 : 0);
        const big = coin.mega ? 1.9 : 1;
        const wide = (2 + Math.abs(Math.cos(time / 420 + coin.n)) * 5) * big;
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.beginPath();
        g.ellipse(s.x, s.y, 4.5 * big, 2 * big, 0, 0, Math.PI * 2);
        g.fill();
        if (coin.mega) {
          // A mega coin pulses a halo, so it can be spotted from far away.
          const pulse = (time / 900 + coin.n) % 1;
          g.strokeStyle = `${COLORS.coin}${Math.round((1 - pulse) * 200).toString(16).padStart(2, '0')}`;
          g.lineWidth = 2.5;
          g.beginPath();
          g.arc(s.x, y, 12 + pulse * 20, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = coin.mega ? '#ffb020' : COLORS.coin;
        g.strokeStyle = '#ffffffcc';
        g.lineWidth = coin.mega ? 1.8 : 1;
        g.beginPath();
        g.moveTo(s.x, y - 8 * big);
        g.lineTo(s.x + wide, y);
        g.lineTo(s.x, y + 8 * big);
        g.lineTo(s.x - wide, y);
        g.closePath();
        g.fill();
        g.stroke();
        if (coin.mega) {
          g.font = '700 12px "Space Grotesk", sans-serif';
          g.textAlign = 'center';
          g.fillStyle = COLORS.ink;
          g.strokeStyle = COLORS.edge;
          g.lineWidth = 3;
          g.strokeText('×3', s.x, y - 18);
          g.fillText('×3', s.x, y - 18);
          g.textAlign = 'start';
        }
        if (other) {
          g.font = '700 10px "Space Grotesk", sans-serif';
          g.textAlign = 'center';
          g.fillStyle = COLORS.ink;
          g.fillText(`F${coin.floor}`, s.x, y + 20);
          g.textAlign = 'start';
        }
        g.globalAlpha = 1;
      }

      const visible = session.visible;
      // A vanished player is forgotten, so they reappear where they are, not where they were.
      for (const id of shown.keys()) {
        if (id === 'me' || visible.some((p) => p.id === id)) continue;
        shown.delete(id);
        tails.delete(id);
      }
      // Only the two nearest are named, so names never pile up.
      const named = [...visible]
        .sort((a, b) => distance(a.seen!, session.me.position) - distance(b.seen!, session.me.position))
        .slice(0, 2);
      for (const p of visible) {
        const at = ease(p.id, p.seen!);
        g.globalAlpha = p.floor !== session.floor ? 0.35 : 1;
        if (p.role === 'hunter') {
          g.fillStyle = `${COLORS.hunter}1f`;
          ground(at, CATCH_RADIUS);
          g.fill();
          area(at, CATCH_RADIUS, `${COLORS.hunter}e6`);
          figure(at, COLORS.hunter, true, distance(at, p.seen!) > 0.4);
        } else {
          const tail = tails.get(p.id) ?? [];
          const lastSeen = tail[tail.length - 1];
          if (!lastSeen || distance(lastSeen, p.seen!) > 0.5) tails.set(p.id, [...tail, p.seen!].slice(-5));
          tail.forEach((spot, i) => {
            g.fillStyle = COLORS.ember;
            g.globalAlpha = (i + 1) / (tail.length + 3);
            ground(spot, 0.9);
            g.fill();
          });
          g.globalAlpha = 1;
          figure(at, COLORS.ember, false, distance(at, p.seen!) > 0.4);
        }
        if (named.includes(p)) label(at, p.floor !== session.floor ? `${p.name} · F${p.floor}` : p.name);
        g.globalAlpha = 1;
      }

      const me = ease('me', session.me.position);
      const hunting = session.self.role === 'hunter';
      const color = hunting ? COLORS.hunter : session.hidden ? COLORS.cream : COLORS.ember;
      if (hunting) area(me, CATCH_RADIUS, `${COLORS.hunter}e6`);
      // The camera turns only while you are really walking, so GPS wobble cannot spin it.
      from ??= session.me.position;
      if (session.me.walking && distance(from, session.me.position) > 2.5) {
        heading = Math.atan2(session.me.position.x - from.x, session.me.position.y - from.y);
        from = session.me.position;
      }
      // An arrow on the ground shows which way you are heading.
      const point = (forward: number, side: number) =>
        project({ x: me.x + Math.sin(heading) * forward + Math.cos(heading) * side, y: me.y + Math.cos(heading) * forward - Math.sin(heading) * side });
      const reach = Math.max(1, radius / 60) * (chasing.current && gm ? 1 : 1.8);
      g.fillStyle = color;
      g.strokeStyle = COLORS.edge;
      g.lineWidth = 2;
      g.beginPath();
      [point(5 * reach, 0), point(2.2 * reach, 1.8 * reach), point(3 * reach, 0), point(2.2 * reach, -1.8 * reach)].forEach((q, i) =>
        i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y),
      );
      g.closePath();
      g.fill();
      g.stroke();
      if (session.hidden) {
        area(me, 2.6, COLORS.cream, [3, 5]);
        g.globalAlpha = 0.5;
      } else {
        const wave = (time / 900) % 1;
        g.globalAlpha = 1 - wave;
        area(me, 2 + wave * 5, color);
        g.globalAlpha = 1;
      }
      figure(me, color, hunting, session.me.walking);
      g.globalAlpha = 1;
      // The countdown to vanishing, drawn as a closing arc.
      const left = session.hideIn;
      if (left !== null) {
        const s = project(me);
        g.strokeStyle = COLORS.cream;
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(s.x, s.y - 22 * size, 30 * size, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left / 3));
        g.stroke();
      }
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [session, center, radius, look]);

  return (
    <div className="field">
      <div ref={holder} className="map" />
      <canvas ref={canvas} />
      {!compact && (
      <div className="map-tools">
        {center && (
          <button
            type="button"
            className="glass"
            onClick={() => {
              setChase(!chase);
              if (chase) map.current?.overview();
            }}
          >
            {chase ? 'Whole area' : 'Follow me'}
          </button>
        )}
        <button
          type="button"
          className="glass"
          onClick={() => {
            const next = look === 'day' ? 'night' : 'day';
            saveTheme(next);
            setLook(next);
            map.current?.restyle();
            document.querySelector('.game')?.setAttribute('data-look', next);
          }}
        >
          {look === 'day' ? 'Night' : 'Day'}
        </button>
        {center && <SatelliteButton className="glass" onChange={() => map.current?.restyle()} />}
      </div>
      )}
    </div>
  );
}
