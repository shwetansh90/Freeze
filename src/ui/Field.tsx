// The play area: a canvas for the game, over a real map when there is a location.
import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { CATCH_RADIUS, type Point } from '../engine/rules';
import type { Session } from '../engine/session';
import { toLatLng, type LatLng } from '../sensors/sensors';

maplibregl.setWorkerUrl(workerUrl);

const COLORS = { ember: '#ff7a2f', ice: '#7fd8ff', hunter: '#ff3d68', coin: '#ffd54a', friend: '#b8c2d9' };

export function Field({ session, frame }: { session: Session; frame: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const center = session.game?.center;
  const radius = session.game?.radius ?? 60;

  useEffect(() => {
    if (!center || !holder.current) return;
    const bounds = boundsOf(center, radius);
    const m = new maplibregl.Map({
      container: holder.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      bounds,
      interactive: false,
      attributionControl: { compact: true },
    });
    map.current = m;
    const resize = () => m.fitBounds(bounds, { animate: false });
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      m.remove();
      map.current = null;
    };
  }, [center, radius]);

  useEffect(() => {
    const el = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (el.width !== width * ratio || el.height !== height * ratio) {
      el.width = width * ratio;
      el.height = height * ratio;
    }
    const g = el.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);

    const flat = Math.min(width, height) / (radius * 2.14);
    const project = (p: Point) => {
      if (map.current && center) {
        const ll = toLatLng(center, p);
        return map.current.project([ll.lng, ll.lat]);
      }
      return { x: width / 2 + p.x * flat, y: height / 2 - p.y * flat };
    };
    const scale = Math.abs(project({ x: 10, y: 0 }).x - project({ x: 0, y: 0 }).x) / 10;

    const dot = (p: Point, r: number, color: string, glow = 0) => {
      const s = project(p);
      g.save();
      g.shadowColor = color;
      g.shadowBlur = glow;
      g.fillStyle = color;
      g.beginPath();
      g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    const ring = (p: Point, r: number, color: string, dash: number[] = []) => {
      const s = project(p);
      g.save();
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.setLineDash(dash);
      g.beginPath();
      g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    };
    const label = (p: Point, text: string) => {
      const s = project(p);
      g.fillStyle = '#e8ecf6';
      g.font = '600 12px "Space Grotesk", sans-serif';
      g.textAlign = 'center';
      g.fillText(text, s.x, s.y - 14);
    };

    ring({ x: 0, y: 0 }, radius * scale, 'rgba(127,216,255,.45)', [6, 8]);

    const pulse = 1 + Math.sin(frame / 3) * 0.18;
    for (const coin of session.coins) dot(coin.at, 5 * pulse, COLORS.coin, 14);

    for (const p of session.visible) {
      if (p.role === 'hunter') {
        ring(p.seen!, CATCH_RADIUS * scale, 'rgba(255,61,104,.6)');
        dot(p.seen!, 9, COLORS.hunter, 20);
      } else dot(p.seen!, 8, COLORS.ember, 16);
      label(p.seen!, p.name);
    }

    const me = session.me.position;
    const color = session.self.role === 'hunter' ? COLORS.hunter : session.hidden ? COLORS.ice : COLORS.ember;
    if (session.self.role === 'hunter') ring(me, CATCH_RADIUS * scale, 'rgba(255,61,104,.6)');
    if (session.hidden) ring(me, 17, COLORS.ice, [3, 4]);
    else ring(me, 14 + (frame % 10), 'rgba(255,122,47,.35)');
    dot(me, 10, color, 22);
    label(me, 'You');
  }, [frame, session, center, radius]);

  return (
    <div className="field">
      <div ref={holder} className="map" />
      <canvas ref={canvas} />
    </div>
  );
}

function boundsOf(center: LatLng, radius: number): [[number, number], [number, number]] {
  const r = radius * 1.07;
  const a = toLatLng(center, { x: -r, y: -r });
  const b = toLatLng(center, { x: r, y: r });
  return [[a.lng, a.lat], [b.lng, b.lat]];
}
