// Small things remembered on this phone only.
import type { Built } from './engine/session';
const read = <T>(store: Storage, key: string): T | null => {
  try {
    return JSON.parse(store.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};

/** Your place in a game, so a reload or dropped phone can rejoin it. */
export type Seat = { code: string; id: string; secret: string; host: boolean };
export const loadSeat = () => read<Seat>(sessionStorage, 'blink:seat');
export const saveSeat = (seat: Seat) => sessionStorage.setItem('blink:seat', JSON.stringify(seat));
export const clearSeat = () => sessionStorage.removeItem('blink:seat');

export const bestScore = () => read<number>(localStorage, 'blink:best') ?? 0;
export type Theme = 'day' | 'night';
/** Light by day so it reads in sunlight, dark after sunset, unless the player chose. */
export const theme = (): Theme => {
  const chosen = read<Theme>(localStorage, 'blink:theme');
  if (chosen) return chosen;
  const hour = new Date().getHours();
  return hour >= 7 && hour < 18 ? 'day' : 'night';
};
export const saveTheme = (t: Theme) => localStorage.setItem('blink:theme', JSON.stringify(t));

/** Satellite with 3D buildings is the default; the plain map is one tap away. */
/** Buildings this phone's owner has added, anywhere in the world. */
export const savedBuildings = () => read<Built[]>(localStorage, 'blink:built') ?? [];
export const saveBuildings = (built: Built[]) => localStorage.setItem('blink:built', JSON.stringify(built));

export const wantsSatellite = () => read<boolean>(localStorage, 'blink:satellite') ?? true;
export const saveSatellite = (on: boolean) => localStorage.setItem('blink:satellite', JSON.stringify(on));

export function saveScore(coins: number) {
  const previous = bestScore();
  if (coins > previous) localStorage.setItem('blink:best', JSON.stringify(coins));
  return { best: Math.max(coins, previous), isNew: coins > previous };
}
