// The play area: a canvas for the game, over a real map when there is a location.
import { useEffect, useRef } from 'react';
import { CATCH_RADIUS, type Point } from '../engine/rules';
import type { Session } from '../engine/session';
import { toLatLng } from '../sensors/sensors';
import type { GameMap, Insets } from './map';
import { SatelliteButton } from './SatelliteButton';

const COLORS = { ember: '#ff7a2f', ice: '#7fd8ff', hunter: '#ff3d68', coin: '#ffd54a' };
const INSETS: Insets = { top: 120, bottom: 220, left: 14, right: 14 };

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
    const ease = (id: string, to: Point) => {
      const from = shown.get(id) ?? to;
      const next = { x: from.x + (to.x - from.x) * 0.18, y: from.y + (to.y - from.y) * 0.18 };
      shown.set(id, next);
      return next;
    };
    let request = 0;

    const draw = (time: number) => {
      request = requestAnimationFrame(draw);
      const ratio = window.devicePixelRatio || 1;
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
      const dot = (p: Point, r: number, color: string, glow = 0) => {
        g.save();
        g.shadowColor = color;
        g.shadowBlur = glow;
        g.fillStyle = color;
        circle(p, r);
        g.fill();
        g.restore();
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

      const pulse = 1 + Math.sin(time / 260) * 0.16;
      for (const coin of session.coins) {
        dot(coin.at, 6 * pulse, COLORS.coin, 16);
        dot(coin.at, 2.200, '#8a6b00');
      }

      for (const p of session.visible) {
        const at = ease(p.id, p.seen!);
        if (p.role === 'hunter') {
          g.fillStyle = 'rgba(255,61,104,.12)';
          circle(at, CATCH_RADIUS * scale);
          g.fill();
          ring(at, CATCH_RADIUS * scale, 'rgba(255,61,104,.7)');
          dot(at, 9, COLORS.hunter, 22);
        } else dot(at, 8, COLORS.ember, 16);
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
      dot(me, 10, color, 24);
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
