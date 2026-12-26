// The BotArena bot interface and the built-in deterministic bots.
//
// A bot is an object made by defineBot({ id, name, tagline, create }).
// create({ seed, seat, playing }) returns the bidding function for one playing.
// That function receives only the visible state and returns a bid or null (pass):
//
//   bid(state) -> integer bid | null
//   state = {
//     orderIndex,   // 0..29, which order this is
//     ordersTotal,  // always 30
//     ordersLeft,   // orders remaining, including this one
//     size,         // capacity units this order needs, 1..5
//     ceiling,      // highest price the order pays, 8..28 points
//     cost,         // your cost if you win: 3 * size
//     capacityLeft, // your own remaining capacity (starts at 24 each playing)
//     seat,         // 1 or 2; Seat 1 wins equal bids
//     playing,      // 1 or 2; the sequence is played twice, seats swapped
//   }
//
// A bid counts only if it is an integer above cost, at or below the ceiling,
// and you have enough capacity left. Lowest valid bid wins and earns bid - cost.
// To add a bot: write one defineBot(...) like the ones below and add it to
// BUILT_IN_BOTS. Keep it deterministic: derive any randomness from the seed
// handed to create(), never from Math.random() or the clock.

import { seedToRandom } from './duel-engine.js';

// defineBot: register one bot strategy under a stable id.
export function defineBot({ id, name, tagline, create }) {
  return { id, name, tagline, create };
}

const clampBid = (state, bid) => (bid > state.cost && bid <= state.ceiling && state.capacityLeft >= state.size ? bid : null);

// Sprint: bids low to win volume, but not below a quarter of the headroom,
// and it lets the biggest thin orders go so its capacity lasts the playing.
export const sprintBot = defineBot({
  id: 'sprint',
  name: 'Sprint',
  tagline: 'Bids low to win volume',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (headroom < 2 || (state.size >= 4 && headroom < 7)) return null;
    return clampBid(state, state.cost + Math.max(2, Math.round(headroom * 0.25)));
  },
});

// Marge: bids for margin, about halfway between cost and ceiling; skips thin orders.
export const margeBot = defineBot({
  id: 'marge',
  name: 'Marge',
  tagline: 'Bids for margin, skips thin orders',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (headroom < 4) return null;
    return clampBid(state, state.cost + Math.max(2, Math.round(headroom * 0.55)));
  },
});

// Taktik: adapts to remaining capacity and orders left. Capacity-rich late in a
// playing it bids low to spend what would otherwise expire; capacity-poor it only
// contests orders with real headroom and keeps its margin.
export function taktikBot({ id = 'taktik', name = 'Taktik', caution = 0.5 } = {}) {
  return defineBot({
    id,
    name,
    tagline: 'Adapts to capacity left and orders left',
    create: () => (state) => {
      const headroom = state.ceiling - state.cost;
      if (headroom < 1) return null;
      const spendRate = state.capacityLeft / Math.max(1, state.ordersLeft); // units it can spend per order
      const urgency = Math.min(1, spendRate / 2.2); // 1 = capacity must go now
      const marginShare = Math.max(0.08, caution * (1 - urgency) + 0.05);
      if (urgency < 0.35 && headroom < 5) return null; // scarce: wait for a better order
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * marginShare)));
    },
  });
}

// Zufall-fix: seeded pseudo-random margin, fixed for a given duel seed and seat.
export const zufallFixBot = defineBot({
  id: 'zufall-fix',
  name: 'Zufall-fix',
  tagline: 'Seeded pseudo-random bids',
  create: ({ seed, seat, playing }) => {
    const random = seedToRandom(`zufall:${seed}:${seat}:${playing}`);
    return (state) => {
      const headroom = state.ceiling - state.cost;
      if (headroom < 1 || random() < 0.1) return null;
      return clampBid(state, state.cost + 1 + Math.floor(Math.pow(random(), 0.7) * headroom));
    };
  },
});

// Kalkül: prices the order by headroom per unit; passes big orders with thin ceilings.
export const kalkuelBot = defineBot({
  id: 'kalkuel',
  name: 'Kalkül',
  tagline: 'Headroom per unit decides',
  create: () => (state) => {
    const headroom = state.ceiling - state.cost;
    if (headroom / state.size < 1.6) return null;
    return clampBid(state, state.cost + Math.max(2, Math.ceil(headroom * 0.35)));
  },
});

// The five built-in bots that ship with the arena and play the leaderboard.
export const BUILT_IN_BOTS = [sprintBot, margeBot, taktikBot(), zufallFixBot, kalkuelBot];

// Version comparison pair: two parameter variants of the Taktik family.
// X is cautious (keeps margin), Y is aggressive (bids low, spends capacity).
export const TAKTIK_VERSION_X = taktikBot({ id: 'taktik-x', name: 'Taktik X', caution: 0.65 });
export const TAKTIK_VERSION_Y = taktikBot({ id: 'taktik-y', name: 'Taktik Y', caution: 0.45 });

export function botById(id) {
  return [...BUILT_IN_BOTS, TAKTIK_VERSION_X, TAKTIK_VERSION_Y].find((b) => b.id === id) ?? BUILT_IN_BOTS[0];
}
