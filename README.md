# Blink

**Move and you're seen. Stop and you vanish.**

A hide-and-hunt game you play outdoors with your phones. Runners collect coins, hunters chase them on a live map. If a runner stands still for three seconds, they disappear from that map. If they take a step, they're back on it.

It works for 2 to 20 people, in the browser, with nothing to install.

![Front page, a runner about to vanish, the same runner hidden, and the campus map](docs/blink.png)

I wanted a game for my friends on campus where the slowest runner still has a chance. Standing still is as useful as sprinting, and much scarier.

## Try it without going outside

```bash
npm install && npm run dev      # then press "Try the demo"
```

The demo is three minutes against a computer hunter, using arrow keys or the on-screen stick. It needs no server.

To play with other people, start the server too:

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver 8010
```

## How it works

```
  phone                                      server (Django Channels)            other phones
  ─────                                      ────────────────────────            ────────────
  motion sensor + GPS ─ walking or still? 
        │
        ├─ walking runner ── position ─────► hunters' channel ─────────────────► hunters only
        ├─ hunter ────────── position ─────► everyone's channel ───────────────► all players
        └─ hidden runner ─── nothing
                                             database: players, coins, catches, winner
                                             never positions
```

**A hidden player's phone goes silent.** The easy way is to send every position and hide some dots on the hunter's screen. Then anyone who opens the browser tools can see everybody. Here a hidden phone sends no position at all, and the server only lets real hunters listen to the hunters' channel.

**Each phone is the boss of its own player.** It decides when you're hidden, what you collected and whether you were caught. That keeps the server small and the game quick. The cost is that a modified phone could cheat. For a game between friends I took that trade. For strangers and prizes, the server would have to check.

**Phones agree without talking.** Coins aren't sent. Every phone gets the same random seed and works out the same coins, the same closing zone and the same hunter wheel. Only "coin 14 is gone" goes over the network.

**Rejoining.** If your phone drops, the other phones hand you the current game, with your role and coins.

## What went wrong outdoors

My tests passed and then the first real game, with four friends, didn't work. Three things broke:

- **Nobody could vanish.** I compared your GPS position with the spot where you stopped. GPS wanders even when you don't, so after a while everyone counted as moving, permanently. Now it only compares the last four seconds and allows for how accurate the phone says it is.
- **Extra dots.** People who left the waiting room while a phone was offline stayed on that phone as ghosts. The server now sends the real list when you connect.
- **It stuttered.** Blurring every glow on every frame was too much for phones. Glows are drawn once and reused.

Each of those now has a fix, and the first two have tests.

## In the game

- Five lengths, from 10 minutes to an hour
- A play area that shrinks. Outside it you have 15 seconds to get back
- "The Blink": every few minutes the hunters' screens go black for 15 seconds
- 3D satellite maps anywhere, plus a hand-built model of my campus
- Floors inside campus buildings. A hunter upstairs can't catch you downstairs
- Sound that speeds up when you run and drops to a heartbeat when you hide
- A replay of everybody's path at the end

## Tests

```bash
npm test                                                  # 60 tests of rules, sensors and zones
backend/.venv/bin/python backend/manage.py test game      # 6 tests of the live server
```

One of them runs the busiest minute I could think of, 20 players all moving, and checks it stays under my limit of 100 messages a second.

## Still to do

- Another outdoor game since those fixes, and one with a big group. So far I've checked them with several browser tabs and the tests.
- Two of the three academic blocks use guessed floor counts.
- GPS is poor indoors, so you choose your floor by hand.
- The server keeps live messages in memory, so it has to stay a single process. Redis would lift that.

## Built with

React, TypeScript, Canvas, MapLibre, Web Audio, Django, Channels and PostgreSQL. `render.yaml` sets up hosting. Map data © OpenStreetMap and Overture Maps, imagery © Esri. I used Claude Code as a coding assistant.

[First design notes](docs/first-design.md), from when it was still called Freeze.
