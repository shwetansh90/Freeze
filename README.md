# Blink

**Move and you're seen. Stop and you vanish.**

A real-world hide-and-hunt game for 2 to 20 players, played in the browser on phones.
Runners collect coins. The phone's motion sensor knows when you stop, and a player who
stands still for 3 seconds disappears from the hunters' map.

## Features
- 2 to 20 players, game codes and invite links, a unique codename for each player
- Classic closing zone: the area shrinks, outside it health drains and you die after 15 s; more coins as the game goes on, plus mega coins worth 3
- Starting a game: the host picks who hunts by hand or spins a wheel (fair seeded shuffle, same result on every phone), then a 30 second head start begins
- Floors: Academic Blocks show a ledge on every floor and light up the floor you are on. Inside one you pick a floor (G to top); hunters only catch on the same floor, and coins lie on fixed floors. Block A has 6 floors; other buildings get floors once their data is known
- A reactive soundtrack: slow drone and far-off bells when still, a pulse that speeds up when you run, a heartbeat when hidden with a hunter close
- A self-playing preview on the front page: two computer runners and a hunter on the real campus
- Follow camera behind your player, or the whole area at a tap; 3D player figures
- Window-lined buildings, roads, greenery, water and place names (© OpenStreetMap, via OpenFreeMap)
- Rishihood campus modelled from the university site plan: red brick blocks with jaali panels, named blocks, football ground, tree-lined walks
- Hosts can trace new buildings the data does not have yet
- Tilted satellite view with 3D buildings for any location (imagery © Esri; footprints © Overture Maps, Google, Microsoft, OpenStreetMap; heights are estimated)
- Five timed modes from 10 minutes to an hour; the host sizes the play area on a map
- **The Blink:** the hunters' screens go black at intervals
- Rejoin after a dropped phone, with your role and coins
- A replay of everyone's path when the game ends
- Solo play against a computer hunter, and a 3-minute desk demo

## How it works
- **Django + Channels** relays live messages over WebSockets; **SQLite** locally, **PostgreSQL** hosted.
- The database keeps games, players, coins, catches and winners. **Positions are never stored.**
- Each phone decides for itself when it is hidden or caught. A hidden runner sends no position,
  and the server only lets real hunters listen to the hunter channel.
- Frontend: React, TypeScript, Vite, MapLibre with OpenFreeMap.

## Run it
Server (first time):

    cd backend
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    .venv/bin/python manage.py migrate

Start the server, then the page in a second terminal:

    backend/.venv/bin/python backend/manage.py runserver 8010
    npm install && npm run dev

"Try the demo" needs no server. Tests: `npm test` and `backend/.venv/bin/python backend/manage.py test game`.

## See the data
- `/api/stats/` and `/api/games/` return totals and recent results.
- `/admin/` shows every game. Create a login with `backend/.venv/bin/python backend/manage.py createsuperuser`.

## Put it online (phones need HTTPS)
Push this folder to GitHub, then on Render choose **New > Blueprint** and pick the repository.
`render.yaml` creates the web service and database. Free plans sleep when idle and have limits,
so check them before a campus game. The server must stay a single instance, because live
messages are held in memory.

## Not yet tested
Real phone sensors and GPS, a hosted deployment, and a large group outdoors.
