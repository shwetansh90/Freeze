// Messages between devices. Two channels: everyone, and hunters only.
import type { Role, Start, TrailPoint } from '../engine/session';
import type { Point } from '../engine/rules';

export type Message =
  | { type: 'hello'; id: string; name: string; reply: boolean; host?: boolean }
  | { type: 'start'; game: Start }
  | { type: 'bye'; id: string }
  | { type: 'over'; id: string; winner: 'hunters' | 'coins' }
  // Sent after the game so everyone can watch everyone's path. Never stored.
  | { type: 'trail'; id: string; points: TrailPoint[] }
  // From the server: who is really in the waiting room.
  | { type: 'roster'; ids: string[] }
  // Puts a phone that dropped out back into the running game.
  | {
      type: 'resume';
      id: string;
      for: string;
      game: Start;
      elapsed: number;
      taken: number[];
      players: { id: string; role: Role; coins: number }[];
    }
  | { type: 'pos'; id: string; role: 'runner' | 'hunter'; p: Point; f?: number }
  | { type: 'hidden'; id: string }
  | { type: 'coin'; n: number; by: string; coins: number }
  | { type: 'caught'; id: string; coins: number; role: 'hunter' | 'out' };

export type Audience = 'all' | 'hunters';

export interface Transport {
  send(message: Message, to?: Audience): void;
  onMessage(handler: (message: Message) => void): void;
  joinHunters(): void;
  close(): void;
}

/** In-memory hub used by the solo game, the demo and the tests. */
export class LocalHub {
  private members: { handler?: (m: Message) => void; hunter: boolean }[] = [];
  delivered = 0;

  join(): Transport {
    const member: (typeof this.members)[number] = { hunter: false };
    this.members.push(member);
    return {
      send: (message, to = 'all') => {
        for (const other of this.members) {
          if (other === member || (to === 'hunters' && !other.hunter)) continue;
          this.delivered++;
          other.handler?.(message);
        }
      },
      onMessage: (handler) => void (member.handler = handler),
      joinHunters: () => void (member.hunter = true),
      close: () => void (this.members = this.members.filter((m) => m !== member)),
    };
  }
}
