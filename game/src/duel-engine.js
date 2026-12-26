// BotArena duel engine: the sealed-bid delivery-order rules, exactly as briefed.
// A duel is 30 orders played twice with the seats swapped. Each playing, both bots
// start with 24 capacity. A bid is valid only above cost (3 per unit), at or below
// the ceiling, with enough capacity left. Lowest valid bid wins; Seat 1 wins ties.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'Seat 1 wins ties';

// Deterministic seed hashing (xmur3) + PRNG (mulberry32): same seed, same stream.
export function seedToRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
  a ^= a >>> 16;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel: size 1-5 capacity units, price ceiling 8-28 points.
export function generateOrders(seed) {
  const random = seedToRandom(`orders:${seed}`);
  return Array.from({ length: ORDERS_PER_DUEL }, (_, i) => ({
    order: i + 1,
    size: 1 + Math.floor(random() * 5),
    ceiling: 8 + Math.floor(random() * 21),
  }));
}

// Why a bid counts or not. Returns null for a valid bid, else the reason.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (capacityLeft < order.size) return 'not enough capacity left';
  if (bid <= COST_PER_UNIT * order.size) return `at or below cost (${COST_PER_UNIT * order.size})`;
  if (bid > order.ceiling) return `above the ceiling (${order.ceiling})`;
  return null;
}

// One playing of the order sequence: seat1Bot and seat2Bot each start at 24 capacity.
// A bot only ever sees the visible state: order size, ceiling, its own capacity,
// the order number, orders left, its seat and which playing this is.
export function playSequence(orders, seat1Bot, seat2Bot, seed, playing) {
  const seats = [seat1Bot, seat2Bot].map((bot, i) => ({
    bot,
    seat: i + 1,
    capacity: START_CAPACITY,
    score: 0,
    bid: bot.create({ seed, seat: i + 1, playing }),
  }));
  const rounds = orders.map((order, index) => {
    const cost = COST_PER_UNIT * order.size;
    const bids = seats.map((s) => {
      const raw = s.bid({
        orderIndex: index,
        ordersTotal: orders.length,
        ordersLeft: orders.length - index,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        capacityLeft: s.capacity,
        seat: s.seat,
        playing,
      });
      const problem = bidProblem(raw, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: raw ?? null, valid: problem === null, problem };
    });
    const valid = bids.filter((b) => b.valid);
    let winner = null;
    if (valid.length > 0) {
      // Lowest valid bid wins; on equal bids the fixed seat priority decides: Seat 1.
      winner = valid.reduce((best, b) => (b.bid < best.bid ? b : best), valid[0]);
      const seat = seats[winner.seat - 1];
      seat.capacity -= order.size;
      seat.score += winner.bid - cost;
    }
    return {
      playing,
      order: order.order,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bids,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      profit: winner ? winner.bid - cost : 0,
      capacityAfter: seats.map((s) => s.capacity),
      scoreAfter: seats.map((s) => s.score),
      reason: explainOrder(bids, winner, order),
    };
  });
  return {
    playing,
    seatBotIds: seats.map((s) => s.bot.id),
    rounds,
    scoreBySeat: seats.map((s) => s.score),
    capacityLeftBySeat: seats.map((s) => s.capacity),
  };
}

// Plain-words verdict for one order: why it was won, lost, or went to nobody.
export function explainOrder(bids, winner, order) {
  const [a, b] = bids;
  if (!winner) {
    const why = bids.map((x) => `Seat ${x.seat} ${x.problem}`).join('; ');
    return `No valid bid, so the order goes to nobody. ${why}.`;
  }
  const loser = winner.seat === 1 ? b : a;
  if (!loser.valid) return `Seat ${winner.seat} wins unopposed at ${winner.bid}: Seat ${loser.seat} ${loser.problem}.`;
  if (a.bid === b.bid) return `Equal bids at ${a.bid}: Seat 1 takes it by the fixed seat priority.`;
  return `Seat ${winner.seat} underbids Seat ${loser.seat}, ${winner.bid} against ${loser.bid}, and earns ${winner.bid - COST_PER_UNIT * order.size}.`;
}

// A full duel: the same 30 orders played twice, seats swapped for the second playing.
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const playings = [
    playSequence(orders, botA, botB, seed, 1),
    playSequence(orders, botB, botA, seed, 2),
  ];
  const totals = {
    [botA.id]: playings[0].scoreBySeat[0] + playings[1].scoreBySeat[1],
    [botB.id]: playings[0].scoreBySeat[1] + playings[1].scoreBySeat[0],
  };
  const winnerBotId = totals[botA.id] === totals[botB.id] ? null : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    format: 'botarena-duel-log/v1',
    seed,
    botA: botA.id,
    botB: botB.id,
    seatPriority: SEAT_PRIORITY,
    orders,
    playings,
    totals,
    winnerBotId,
    result: winnerBotId ? `${winnerBotId} wins ${totals[botA.id]}-${totals[botB.id]}` : `draw ${totals[botA.id]}-${totals[botB.id]}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of a duel log (cyrb53 over its canonical JSON, hash field excluded).
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}

// All 60 rounds of a duel in playing order, for stepping through arena and replay.
export function allRounds(log) {
  return log.playings.flatMap((p) => p.rounds);
}
