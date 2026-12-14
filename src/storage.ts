// Small things remembered on this phone only.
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
/** Satellite is the default, so buildings show on a campus. */
export const wantsSatellite = () => read<boolean>(localStorage, 'blink:satellite') ?? true;
export const saveSatellite = (on: boolean) => localStorage.setItem('blink:satellite', JSON.stringify(on));

export function saveScore(coins: number) {
  const previous = bestScore();
  if (coins > previous) localStorage.setItem('blink:best', JSON.stringify(coins));
  return { best: Math.max(coins, previous), isNew: coins > previous };
}
