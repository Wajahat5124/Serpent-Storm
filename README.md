# Serpent Storm — Battle Royale

A mobile-first multiplayer snake battle royale with a neon arena, real-time rooms and a shrinking storm. Fifteen serpents enter — the last one standing wins.

**Play it live:** https://serpent-storm.ai.studio/

## The game

Grow by eating orbs and the remains of fallen rivals, trap opponents with your own body, and stay inside the safe zone as the storm closes in. Every match is a fight to be the final serpent in the arena.

- **Battle royale arena** — 15 snakes per match, shrinking storm circle with a live safe-zone minimap
- **Real-time rooms** — public arena matchmaking plus private rooms to play with friends
- **Smart AI bots** — empty slots are filled by bots that hunt, flee and boost like real players
- **Boost mechanics** — burn length for speed to cut off rivals or escape the storm
- **8 neon skins** — pick your serpent's look before you drop in
- **Daily quests** — rotating objectives that reward every session
- **Hall of Fame** — global leaderboard and player profiles synced through Firebase
- **Built for phones first** — touch controls, responsive layout, works in any modern browser

## Tech stack

- **React 19 + TypeScript** with **Vite** and **Tailwind CSS 4**
- **Node + Express + WebSocket (`ws`)** game server running the authoritative arena engine
- **Firebase** (Auth + Firestore) for profiles, scores and the Hall of Fame
- Canvas renderer with a custom game engine (`src/game/`)

## Run it locally

Prerequisites: Bun (recommended) or Node.js 20+

```bash
bun install
bun run dev
```

The dev server starts the game at `http://localhost:3000`.

**Firebase setup:** the app reads its Firebase web configuration from environment variables. Copy `.env.example` to `.env.local` and fill in the values from your own Firebase project (Firebase Console → Project settings → Your apps → Web app). `.env.local` is git-ignored — never commit real keys.

Other scripts:

```bash
bun run build    # production build
bun run lint     # TypeScript type check
```

## Project structure

```
server.ts            Game server (Express + WebSocket, hosts the arena engine)
src/
  App.tsx            App shell and screen flow
  components/        Lobby, HUD, how-to-play and game-over UI
  game/              Engine, renderer, constants, quests and sound
  services/          Firebase service layer
  firebase.ts        Firebase initialisation
firestore.rules      Firestore security rules
```

## Author

**Wajahat Abbas** — [wajahatabbas.site](https://wajahatabbas.site)

## License

MIT — see [LICENSE](LICENSE).
