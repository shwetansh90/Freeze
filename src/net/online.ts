// The live connection to the Django server. Reconnects by itself if a phone drops.
import type { Audience, Message, Transport } from './transport';

// Same site as the page, unless the page is hosted somewhere else.
const server = ((import.meta.env.VITE_SERVER_URL as string | undefined) || location.origin).replace(/^http/, 'ws');

export async function connect(code: string, secret: string, onRefused: (reason: string) => void): Promise<Transport> {
  let handler: (m: Message) => void = () => {};
  let socket: WebSocket;
  let hello: Message | undefined;
  let isHunter = false;
  let closed = false;

  const write = (frame: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
  };
  const open = () =>
    new Promise<void>((resolve, reject) => {
      socket = new WebSocket(`${server}/ws/games/${code}/`);
      socket.onopen = () => {
        // A fresh hello, so everyone answers and this phone catches up.
        if (hello) write({ to: 'all', message: { ...hello, reply: false }, secret });
        if (isHunter) write({ join: 'hunters' });
        resolve();
      };
      socket.onmessage = (e) => {
        const data = JSON.parse(e.data);
        if (data.type === 'refused') {
          closed = true;
          onRefused(data.reason);
        } else handler(data as Message);
      };
      socket.onclose = () => {
        reject(new Error('Could not reach the game server.'));
        if (!closed) window.setTimeout(() => !closed && open().catch(() => {}), 1500);
      };
    });

  await open().catch((error) => {
    closed = true;
    throw error;
  });

  return {
    send(message: Message, to: Audience = 'all') {
      if (message.type === 'hello') {
        hello = message;
        write({ to, message, secret });
      } else write({ to, message });
    },
    onMessage: (h) => void (handler = h),
    joinHunters() {
      isHunter = true;
      write({ join: 'hunters' });
    },
    close() {
      closed = true;
      socket.close();
    },
  };
}
