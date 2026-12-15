// The play area: a canvas for the game, over a real map when there is a location.
import { useEffect, useRef } from 'react';
import { CATCH_RADIUS, type Point } from '../engine/rules';
import type { Session } from '../engine/session';
import { toLatLng } from '../sensors/sensors';
import type { GameMap, Insets } from './map';
import { SatelliteButton } from './SatelliteButton';

const COLORS = { ember: '#ff7a2f', ice: '#7fd8ff', hunter: '#ff3d68', coin: '#ffd54a' };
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

      const circle = (p: Point, r: number) => {
        const s = project(p);
        g.beginPath();
        g.arc(s.x, s.y, Math.max(0, r), 0, Math.PI * 2);
      };
      const dot = (p: Point, r: number, color: string, halo = false) => {
        if (halo) {
          const s = project(p);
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
        const s = project(p);
        g.font = '600 12px "Space Grotesk", sans-serif';
        const w = g.measureText(text).width + 14;
        g.fillStyle = 'rgba(8,11,20,.82)';
        g.beginPath();
        g.roundRect(s.x - w / 2, s.y - 34, w, 19, 9.5);
        g.fill();
        g.fillStyle = '#eef1f8';
        g.textAlign = 'center';
        g.fillText(text, s.x, s.y - 20.5);
      };

      // Play area: faint fill and a slowly turning dashed edge.
      g.fillStyle = 'rgba(127,216,255,.035)';
      circle({ x: 0, y: 0 }, radius * scale);
      g.fill();
      g.lineDashOffset = -time / 90;
      ring({ x: 0, y: 0 }, radius * scale, 'rgba(127,216,255,.5)', [7, 9]);
      g.lineDashOffset = 0;

      // Coins are small diamonds, so they are never mistaken for players.
      g.fillStyle = COLORS.coin;
      for (const coin of session.coins) {
        const s = project(coin.at);
        g.beginPath();
        g.moveTo(s.x, s.y - 6);
        g.lineTo(s.x + 5, s.y);
        g.lineTo(s.x, s.y + 6);
        g.lineTo(s.x - 5, s.y);
        g.fill();
      }

      const visible = session.visible;
      // A vanished player is forgotten, so they reappear where they are, not where they were.
      for (const id of shown.keys()) if (id !== 'me' && !visible.some((p) => p.id === id)) shown.delete(id);
      for (const p of visible) {
        const at = ease(p.id, p.seen!);
        if (p.role === 'hunter') {
          g.fillStyle = 'rgba(255,61,104,.12)';
          circle(at, CATCH_RADIUS * scale);
          g.fill();
          ring(at, CATCH_RADIUS * scale, 'rgba(255,61,104,.7)');
          dot(at, 9, COLORS.hunter, true);
        } else dot(at, 8, COLORS.ember, true);
        label(at, p.name);
      }

      const me = ease('me', session.me.position);
      const hunting = session.self.role === 'hunter';
      const color = hunting ? COLORS.hunter : session.hidden ? COLORS.ice : COLORS.ember;
      if (hunting) ring(me, CATCH_RADIUS * scale, 'rgba(255,61,104,.7)');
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
        const s = project(me);
        g.strokeStyle = COLORS.ice;
        g.lineWidth = 4;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(s.x, s.y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left / 3));
        g.stroke();
      }
      dot(me, 10, color, true);
      dot(me, 3.5, '#fff');
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [session, center, radius]);

  return (
    <div className="field">
      <div ref={holder} className="map" />
      <canvas ref={canvas} />
      {center && <SatelliteButton className="layer-toggle glass" onChange={(on) => map.current?.setSatellite(on)} />}
    </div>
  );
}
