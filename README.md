# BotArena

A complete, playable browser app where two autonomous bot strategies bid on
delivery orders in replayable sealed-bid duels. Static files, no build step,
no network requests, no external fonts or scripts.

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Angklers/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Angklers/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

## How to open

Serve the `game/` folder with any static HTTP server and open it in desktop
Chrome (ES modules do not load from a double-clicked file):

```sh
node serve.ts          # then open the printed local address
# or: python3 -m http.server --directory game
```

Screens: **Arena** (live duel, play/pause/step), **Replay** (open a finished
duel from its seed and step through every order with the reason it was won or
lost), **Leaderboard** (round-robin of all built-in bots, both seat orders,
league points 3 per win and 1 per draw, average score), **Compare versions**
(Taktik X vs Taktik Y against the same three opponents on the same seeds, with
the orders where the result changed), and **Developer** (bot interface plus
JSON export/import of a full duel log).

Deep links work too, e.g. `#arena?seed=arena-7&a=sprint&b=taktik&step=14` and
`#replay?seed=arena-7&step=23`.

## The rules

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most a **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only if it is **above the bot's cost (3 points per unit)**,
  **not above the ceiling**, and the bot has **enough capacity left**.
- The **lowest valid bid wins**. On equal bids the fixed seat priority decides:
  **Seat 1 wins ties** (shown on every screen).
- The winner spends the capacity and earns **its bid minus its cost**. An order
  with no valid bid goes to nobody.
- The same order sequence is **played twice with the seats swapped**. The
  higher total score wins the duel; equal totals are a draw.
- Determinism: the same seed and the same two bots always produce exactly the
  same duel log. The seed and a short hash of the log are shown on the arena
  and replay screens.

Built-in bots: **Sprint** (bids low to win volume), **Marge** (bids for
margin), **Taktik** (adapts to remaining capacity and orders left),
**Zufall-fix** (seeded pseudo-random) and **Kalkül** (headroom per unit).
Taktik X and Taktik Y are two parameter variants of Taktik used by the
version comparison.

## Bot interface

A bot is a JavaScript function that receives the visible state and returns a
bid or pass. Bots are registered with `defineBot` in
`game/src/bot-interface.js`:

```js
import { defineBot } from './bot-interface.js';

export const myBot = defineBot({
  id: 'my-bot',
  name: 'My Bot',
  tagline: 'What it does, in one line',
  // create() runs once per playing; derive any randomness
  // from this seed so replays stay identical.
  create: ({ seed, seat, playing }) => (state) => {
    // state = { orderIndex, ordersTotal: 30, ordersLeft,
    //           size, ceiling, cost, capacityLeft, seat, playing }
    if (state.capacityLeft < state.size) return null; // pass
    return state.cost + 2; // integer bid, or null to pass
  },
});
```

The visible state is all a bot ever sees: no opponent capacity, no opponent
bids, no future orders.

## How to add a bot

1. Write a `defineBot({ id, name, tagline, create })` in
   `game/src/bot-interface.js`, like the built-in bots there.
2. Add it to the `BUILT_IN_BOTS` array in the same file. It immediately
   appears in the arena and replay selectors and plays the leaderboard.
3. Keep it deterministic: derive any randomness from the `seed` handed to
   `create()` (see Zufall-fix), never from `Math.random()` or the clock.

## Duel log export / import

The Developer screen exports the current duel as one JSON document
(`botarena-duel-log/v1`: seed, bots, orders, both playings with every bid,
totals and the log hash) and imports such a document back into the replay,
verifying the hash first. See `game/src/duel-log-export-import.js`.

## Layout

- `game/index.html` — page and styles (system fonts only)
- `game/src/duel-engine.js` — orders, bidding rules, seat priority, log hash
- `game/src/bot-interface.js` — the bot interface and built-in bots
- `game/src/duel-log-export-import.js` — JSON export/import of a duel log
- `game/src/arena-app.js` — the five screens, all driven by the engine
- `main.ts` — Node 22 program that hands in `game/`, `screenshots/` and
  `dossier.json` (via the vendored `vendor/makefun-game.ts`, unchanged)
- `serve.ts` — tiny local static server for development

## License

MIT — see `LICENSE`. No third-party libraries are used.
