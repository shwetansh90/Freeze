// The play area: a canvas for the game, over a real map when there is a location.
import { useEffect, useRef, useState } from 'react';
import { CATCH_RADIUS, distance, type Point } from '../engine/rules';
import { saveTheme, theme, type Theme } from '../storage';
import type { Session } from '../engine/session';
import { toLatLng } from '../sensors/sensors';
import type { GameMap, Insets } from './map';
import { SatelliteButton } from './SatelliteButton';

const PALETTE = {
  day: { ember: '#d9660f', ice: '#1579b5', hunter: '#d92d55', coin: '#d99500', edge: '#ffffff', area: '21,121,181', label: '#ffffffee', ink: '#0b2233' },
  night: { ember: '#ff7a2f', ice: '#7fd8ff', hunter: '#ff3d68', coin: '#ffd54a', edge: '#05080f', area: '127,216,255', label: '#080b14d1', ink: '#eef1f8' },
};
const INSETS: Insets = { top: 120, bottom: 220, left: 14, right: 14 };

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

export function Field({ session }: { session: Session }) {
  const [look, setLook] = useState<Theme>(theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<GameMap | null>(null);
  const center = session.game?.center;
  const radius = session.game?.radius ?? 60;

  useEffect(() => {
    if (!center) return;
    let gone = false;
    const resize = () => map.current?.fit();
    void import('./map').then(({ createMap }) => {
      if (!gone && holder.current) map.current = createMap(holder.current, center, radius, INSETS);
    });
    window.addEventListener('resize', resize);
    return () => {
      gone = true;
      window.removeEventListener('resize', resize);
      map.current?.map.remove();
      map.current = null;
    };
  }, [center, radius]);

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
      const project = (p: Point) => {
        if (map.current && center) {
          const ll = toLatLng(center, p);
          return map.current.map.project([ll.lng, ll.lat]);
        }
        return { x: width / 2 + p.x * flat, y: INSETS.top + tall / 2 - p.y * flat };
      };
      const scale = Math.abs(project({ x: 10, y: 0 }).x - project({ x: 0, y: 0 }).x) / 10;

      const lift = map.current ? 18 : 0;
      const above = (p: Point) => {
        const s = project(p);
        return { x: s.x, y: s.y - lift };
      };
      const circle = (p: Point, r: number) => {
        const s = above(p);
        g.beginPath();
        g.arc(s.x, s.y, Math.max(0, r), 0, Math.PI * 2);
      };
      /** A circle of `metres` lying on the ground. */
      const ground = (p: Point, metres: number) => {
        g.beginPath();
        for (let i = 0; i <= 56; i++) {
          const a = (i / 56) * Math.PI * 2;
          const s = project({ x: p.x + Math.cos(a) * metres, y: p.y + Math.sin(a) * metres });
          if (i) g.lineTo(s.x, s.y);
          else g.moveTo(s.x, s.y);
        }
        g.closePath();
      };
      /** Shadow and stem that pin a floating marker to the ground. */
      const pin = (p: Point, color: string) => {
        if (!lift) return;
        const s = project(p);
        g.fillStyle = 'rgba(0,0,0,.4)';
        g.beginPath();
        g.ellipse(s.x, s.y, 9, 4.5, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = color;
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x, s.y - lift);
        g.stroke();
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
      const dot = (p: Point, r: number, color: string, halo = false) => {
        if (halo) {
          const s = above(p);
          g.drawImage(glow(color), s.x - r * 3, s.y - r * 3, r * 6, r * 6);
        }
        g.fillStyle = color;
        circle(p, r);
        g.fill();
      };
      const ring = (p: Point, r: number, color: string, dash: number[] = [], line = 2) => {
        g.save();
        g.strokeStyle = color;
        g.lineWidth = line;
        g.setLineDash(dash);
        circle(p, r);
        g.stroke();
        g.restore();
      };
      const label = (p: Point, text: string) => {
        const s = above(p);
        g.font = '600 12px "Space Grotesk", sans-serif';
        const w = g.measureText(text).width + 14;
        g.fillStyle = COLORS.label;
        g.beginPath();
        g.roundRect(s.x - w / 2, s.y - 34, w, 19, 9.5);
        g.fill();
        g.fillStyle = COLORS.ink;
        g.textAlign = 'center';
        g.fillText(text, s.x, s.y - 20.5);
      };

      // Play area: faint fill and a slowly turning dashed edge.
      g.fillStyle = `rgba(${COLORS.area},.05)`;
      ground({ x: 0, y: 0 }, radius);
      g.fill();
      for (const share of [0.33, 0.66]) area({ x: 0, y: 0 }, radius * share, `rgba(${COLORS.area},.35)`, [], 1);
      // The radar sweep.
      if (g.createConicGradient) {
        const c = project({ x: 0, y: 0 });
        const sweep = g.createConicGradient((time / 1400) % (Math.PI * 2), c.x, c.y);
        sweep.addColorStop(0, `rgba(${COLORS.area},0)`);
        sweep.addColorStop(0.82, `rgba(${COLORS.area},0)`);
        sweep.addColorStop(1, `rgba(${COLORS.area},.22)`);
        g.fillStyle = sweep;
        ground({ x: 0, y: 0 }, radius);
        g.fill();
      }
      area({ x: 0, y: 0 }, radius, `rgba(${COLORS.area},.95)`, [9, 8], 3);

      // Hunters are triangles, you are an arrow, runners are circles.
      const shape = (p: Point, points: number[][], color: string, turn = 0) => {
        const s = above(p);
        g.save();
        g.translate(s.x, s.y);
        g.rotate(turn);
        g.beginPath();
        points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.lineWidth = 3;
        g.lineJoin = 'round';
        g.strokeStyle = COLORS.edge;
        g.stroke();
        g.fillStyle = color;
        g.fill();
        g.restore();
      };

      // Coins are small diamonds, so they are never mistaken for players.
      for (const coin of session.coins) {
        const s = project(coin.at);
        // Coins hover and spin.
        const y = s.y - (map.current ? 9 + Math.sin(time / 380 + coin.n) * 2 : 0);
        const wide = 2 + Math.abs(Math.cos(time / 420 + coin.n)) * 5;
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.beginPath();
        g.ellipse(s.x, s.y, 4.5, 2, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = COLORS.coin;
        g.strokeStyle = '#ffffffcc';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(s.x, y - 8);
        g.lineTo(s.x + wide, y);
        g.lineTo(s.x, y + 8);
        g.lineTo(s.x - wide, y);
        g.closePath();
        g.fill();
        g.stroke();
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
        if (p.role === 'hunter') {
          g.fillStyle = `${COLORS.hunter}1f`;
          ground(at, CATCH_RADIUS);
          g.fill();
          area(at, CATCH_RADIUS, `${COLORS.hunter}e6`);
          pin(at, COLORS.hunter);
          shape(at, [[0, -12], [11, 8], [-11, 8]], COLORS.hunter);
        } else {
          const tail = tails.get(p.id) ?? [];
          const lastSeen = tail[tail.length - 1];
          if (!lastSeen || distance(lastSeen, p.seen!) > 0.5) tails.set(p.id, [...tail, p.seen!].slice(-5));
          tail.forEach((spot, i) => {
            g.globalAlpha = (i + 1) / (tail.length + 3);
            dot(spot, 4, COLORS.ember);
          });
          g.globalAlpha = 1;
          pin(at, COLORS.ember);
          dot(at, 8, COLORS.ember, true);
        }
        if (named.includes(p)) label(at, p.name);
      }

      const me = ease('me', session.me.position);
      const hunting = session.self.role === 'hunter';
      const color = hunting ? COLORS.hunter : session.hidden ? COLORS.ice : COLORS.ember;
      if (hunting) area(me, CATCH_RADIUS, `${COLORS.hunter}e6`);
      pin(me, color);
      if (session.hidden) ring(me, 19, COLORS.ice, [3, 5]);
      else {
        const wave = (time / 900) % 1;
        g.globalAlpha = 1 - wave;
        ring(me, 11 + wave * 22, color);
        g.globalAlpha = 1;
      }
      // The countdown to vanishing, drawn as a closing arc.
      const left = session.hideIn;
      if (left !== null) {
        const s = above(me);
        g.strokeStyle = COLORS.ice;
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(s.x, s.y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left / 3));
        g.stroke();
      }
      from ??= session.me.position;
      if (distance(from, session.me.position) > 1.5) {
        heading = Math.atan2(session.me.position.x - from.x, session.me.position.y - from.y);
        from = session.me.position;
      }
      shape(me, [[0, -14], [10, 11], [0, 5], [-10, 11]], color, heading);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [session, center, radius, look]);

  return (
    <div className="field">
      <div ref={holder} className="map" />
      <canvas ref={canvas} />
      <div className="map-tools">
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
    </div>
  );
}
