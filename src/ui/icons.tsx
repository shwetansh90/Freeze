import { useState, type ReactNode } from 'react';
import { isMuted, toggleMuted } from './sound';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Close = () => <Icon><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const Arrow = () => <Icon><path d="M5 12h14M13 6l6 6-6 6" /></Icon>;
export const Back = () => <Icon><path d="M19 12H5M11 6l-6 6 6 6" /></Icon>;
export const Link = () => <Icon><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" /></Icon>;
export const Shuffle = () => <Icon><path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3M13 10c1-1.500 2-3 4-3h3M17 4l3 3-3 3M17 14l3 3-3 3" /></Icon>;

export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="14" fill="#ff7a2f" />
    <g transform="translate(32 32) scale(1.12) translate(-32 -32)" fill="none" stroke="#0b101c" strokeLinecap="round">
      <circle cx="32" cy="32" r="27" strokeWidth="2.2" strokeDasharray="0.6 6" opacity=".7" />
      <circle cx="32" cy="32" r="20" strokeWidth="2" strokeDasharray="1.2 5" opacity=".88" />
      <circle cx="32" cy="32" r="13.5" strokeWidth="2.6" strokeDasharray="2.2 4.2" />
    </g>
    <circle transform="translate(32 32) scale(1.12) translate(-32 -32)" cx="32" cy="32" r="7" fill="#fff" />
  </svg>
);

export function SoundButton({ className = 'icon-button' }: { className?: string }) {
  const [muted, setMuted] = useState(isMuted);
  return (
    <button className={className} onClick={() => setMuted(toggleMuted())} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} aria-pressed={!muted}>
      <Icon>
        <path d="M4 9v6h4l5 4V5L8 9H4z" />
        {muted ? <path d="m17 9 5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11" />}
      </Icon>
    </button>
  );
}
