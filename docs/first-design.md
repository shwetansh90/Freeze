# Blink: design

**Move and you're seen. Stop and you vanish.**

Status: draft, waiting for approval. The game is called Blink. All numbers are starting values to tune by playtesting.

## 1. Intent

A real-world chase game for friends, and a resume project that a recruiter can understand and try in one minute.

**Goals**
- A rule anyone understands without a tutorial.
- Playable in a browser, with no install and no account.
- A desk demo that needs no walking.
- Technically interesting enough to discuss in an interview.

**Not in this version:** public matchmaking, chat, accounts, power-ups, shop, native apps, team modes.

**Failure even if it works:** players don't know why they were seen or caught.

## 2. Rules

**2 to 20 players, on a college campus or any open outdoor space.** The host draws or picks the boundary.

| Players | Hunters at start | Suggested area (radius) |
|---|---|---|
| 2 to 6 | 1 | 60 m |
| 7 to 12 | 2 | 150 m |
| 13 to 20 | 3 | 250 m |

| Mode | Length | Blackout every |
|---|---|---|
| Flash Freeze | 10 min | 2 min |
| Frostbite | 15 min | 3 min |
| Deep Chill | 25 min | 4 min |
| Whiteout | 40 min | 5 min |
| Ice Age | 1 hour | 6 min |

Each player gets a codename that is unique in the game, such as Silent Fox or Frost Owl, and can change it.

| Item | Value |
|---|---|
| Head start | 30 seconds (60 in areas over 60 m) |
| Coins | two per player, at least 12; a new one appears when one is taken |
| Hidden | after 3 seconds without walking |
| Seen | as soon as walking is detected |
| Catch | hunter within 10 m for two position updates, about 6 seconds |
| Blackout | the hunters' map goes dark for 15 seconds |

- Runners always see the hunters, but not each other.
- A caught runner loses half their coins and becomes a hunter, up to 6 hunters.
- Once there are 6 hunters, a caught runner instead loses all coins and returns after 60 seconds.
- If no runner is left free, the hunters win. Otherwise most coins wins.
- Leaving the boundary keeps you visible until you return.

**Solo:** a computer hunter chases you. Beat your best score.
**Desk demo:** same solo game on a simulated field. Arrow keys or on-screen stick; release to freeze.

## 3. Screens and look

1. **Start:** Play with friends, Join, Solo, Try the demo. A three-picture "how to play".
2. **Waiting room:** game code, players, area preview, Start (host only). A safety notice each player accepts.
3. **Game:** full-screen dark map, coins, hunter, timer, coin count, and one large status label.
4. **Results:** ranking and an animated replay of the paths.

```
+--------------------------+
| 05:42            7 coins |
|                          |
|      o        [H]        |
|          *               |
|   o          you      o  |
|                          |
|   ### HIDDEN ###         |
+--------------------------+
```

**Look:** the whole screen tells you your state. Moving is warm orange with a pulsing dot. Hidden is icy blue with a frost edge. Colour is always paired with the word MOVING or HIDDEN. Sounds mark hiding, a coin, a near hunter and Blackout (iPhone browsers don't support vibration).

## 4. Approaches

| Approach | For | Against |
|---|---|---|
| **A. Netlify site + Supabase Realtime, each phone judges itself** (picked) | No game server to run; free tiers; a hidden player's position never leaves their phone | A modified client could cheat |
| B. Server-authoritative (Cloudflare Durable Objects) | Cheat-resistant, one source of truth | Server must receive hidden positions; more to build; second platform to learn |
| C. Own Node WebSocket server on Render | Full control, familiar pattern | Free servers sleep; most code to write and operate |

**Why A:** fastest to build well, and it makes hiding real. For friends playing together, cheating is an acceptable risk. Netlify functions can't hold the live connections this needs, which is why a realtime service is used.

## 5. Tech

| Part | Choice |
|---|---|
| App | TypeScript, React, Vite |
| Map | MapLibre GL with OpenFreeMap dark tiles |
| Live messages | Supabase Realtime broadcast and presence; no database tables |
| Hosting | Netlify (static) |
| Position | Geolocation API (`watchPosition`, high accuracy) |
| Motion | `DeviceMotionEvent` (iPhone asks permission after a tap) |
| Screen | Screen Wake Lock API |
| Tests | Vitest |

**Privacy by design.** A runner sends their position only while visible. The runner's own phone compares it with the hunter's position and reports "caught". So a frozen runner is invisible on the network too, not only on screen.

**Parts**
- `engine/`: pure functions for state, hiding, coins, catching, scoring, blackout. No browser code, fully tested.
- `sensors/`: turns GPS and motion into `{position, accuracy, walking}`. A simulated version drives the demo.
- `net/`: join, send, receive. A local fake is used for tests and solo.
- `bot/`: the computer hunter (patrol, chase what it sees, search the last seen spot).
- `ui/`: the four screens.

**Messages**

| Message | Sent by | When |
|---|---|---|
| `start` (seed, centre, hunter, start time) | host | once |
| `hunter` (position) | hunters | every 3 seconds, to everyone |
| `runner` (position) | a runner | every 3 seconds while visible, to hunters only |
| `hidden` | a runner | on freezing |
| `coin` (id) | collector | on pickup |
| `caught` | the caught runner | once |

Coin places come from the shared seed, so every phone builds the same coins. The host's clock sets the end time.

**Detecting walking.** Look at how much acceleration varies over a one-second window, with separate thresholds to start and stop so it doesn't flicker. If GPS drifts more than 8 m while "hidden", the runner is shown anyway, which stops someone gliding with a very steady phone. Thresholds need tuning on real phones.

**Message budget.** Supabase's free plan allows 100 Realtime messages a second, 2 million a month and 200 connections ([limits](https://supabase.com/docs/guides/realtime/limits)). Every delivery counts, so 20 phones each sending once a second to everyone would be about 400 a second. To fit: updates every 3 seconds, runner positions on a channel only hunters listen to, and at most 6 hunters. Estimated peak for 20 players is about 60 a second, or roughly 9 hours of full-size games a month. This must be load-tested with simulated players.

**When things go wrong**
- GPS accuracy worse than 20 m: warn the player and pause catching them.
- Permission refused: explain why it's needed and offer the demo.
- No hunter position for 10 seconds: pause catching.
- Player disconnects: marked away; rejoining with the same code restores them.
- Host leaves: the round continues, since every phone has the seed and end time.
- Screen locked: the player is marked away.

**Safety and privacy**
- Outdoors only: GPS is unreliable inside buildings. Keep roads, car parks and stairs outside the boundary, and tell campus security before a big game.
- Long modes drain the battery, since the screen and GPS stay on. Carry a power bank.
- Six-character game codes, because anyone with the code can listen to the game channel.
- Nothing is stored after a round; the replay lives on each phone.
- Warning to stay off roads and play in open, familiar places.

## 6. Testing
- Engine: unit tests for every rule.
- A simulated full round with 20 scripted players, counting messages per second.
- Two browsers against the live realtime service.
- A field test with at least two phones. Only this can confirm GPS and motion behaviour.

## 7. Build order
1. Engine and tests.
2. Desk demo with the bot.
3. Look and sound.
4. Real GPS and motion.
5. Multiplayer.
6. Deploy, field test, tune.

Steps 1 to 3 already give a shareable demo.

## 8. What Shwet provides
Netlify, Supabase and GitHub accounts, Apple developer tools (for Git), and a second person with a phone for the field test.

## Change, 14 Dec: Django backend
Replaces Supabase and Netlify at the user's request. Django Channels relays the same messages over WebSockets, a database keeps games and results (never positions), and one Render service serves everything. The Supabase message limit no longer applies; the rules tuned for it are unchanged.

## Change, 14 Dec: final pass
Blackout is now called The Blink. Built: host-chosen radius with map preview, illustrated how-to, solo best score, everyone's paths in the replay (shared between phones after the game, never stored), rejoin, the hunters' dark screen, and a computer hunter that only roughly remembers where you froze. Mode names are Cold Snap, Night Raid, The Stalking, Long Winter and Last One Frozen. Not built: drawing a custom-shaped boundary.
