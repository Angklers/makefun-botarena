// BotArena screens: arena (live duel), replay, leaderboard, version comparison
// and the developer page. Every screen is driven by the real duel engine.

import { runDuel, allRounds, SEAT_PRIORITY, START_CAPACITY } from './duel-engine.js';
import { BUILT_IN_BOTS, TAKTIK_VERSION_X, TAKTIK_VERSION_Y, botById } from './bot-interface.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from './duel-log-export-import.js';

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const botOptions = (selected) => BUILT_IN_BOTS.map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');

// ---- shared duel state -------------------------------------------------------
const duel = { a: 'sprint', b: 'taktik', seed: 'arena-7', step: 0, playing: false, timer: null, log: null };
function rebuildDuel() { duel.log = runDuel(botById(duel.a), botById(duel.b), duel.seed); duel.step = Math.min(duel.step, 60); }

// Score and capacity of botA / botB after `step` revealed rounds.
function stateAt(log, step) {
  const rounds = allRounds(log);
  const score = { [log.botA]: 0, [log.botB]: 0 };
  let capacity = { [log.botA]: START_CAPACITY, [log.botB]: START_CAPACITY };
  for (let i = 0; i < step; i++) {
    const r = rounds[i];
    if (r.winnerBotId) score[r.winnerBotId] += r.profit;
    const seatIds = log.playings[r.playing - 1].seatBotIds;
    capacity = { [seatIds[0]]: r.capacityAfter[0], [seatIds[1]]: r.capacityAfter[1] };
    if (i === 29 && step > 30) capacity = { [log.botA]: START_CAPACITY, [log.botB]: START_CAPACITY };
  }
  return { score, capacity };
}

function botCard(log, botId, side, step, round) {
  const bot = botById(botId);
  const { score, capacity } = stateAt(log, step);
  const seat = round ? log.playings[round.playing - 1].seatBotIds.indexOf(botId) + 1 : side === 'a' ? 1 : 2;
  const bid = round ? round.bids[seat - 1] : null;
  const won = round && round.winnerBotId === botId;
  const bidText = !round ? 'sealed bid ready'
    : bid.valid ? `bid <b>${bid.bid}</b>${won ? ` · earns +${round.profit}` : ''}`
    : bid.bid === null ? 'passed' : `bid ${bid.bid} — invalid (${esc(bid.problem)})`;
  return `<div class="card botcard ${side}${won ? ' won' : ''}">
    <div class="seat">Seat ${seat}${seat === 1 ? ' · wins ties' : ''}</div>
    <div class="botname">${esc(bot.name)}</div>
    <div class="bottag">${esc(bot.tagline)}</div>
    <div class="score">${score[botId]}</div>
    <div class="bid">${bidText}</div>
    <div class="capbar"><div class="capfill" style="width:${(capacity[botId] / START_CAPACITY) * 100}%"></div></div>
    <div class="captext">capacity ${capacity[botId]} / ${START_CAPACITY}</div>
  </div>`;
}

function orderCard(round, step) {
  if (!round) return `<div class="card ordercard"><div class="orderno">Ready</div>
    <div class="orderbig">30 orders</div><div class="rules">Press play or step forward.<br>Both bids stay sealed until the order is revealed.</div></div>`;
  return `<div class="card ordercard">
    <div class="orderno">Playing ${round.playing} of 2 · Order ${round.order} of 30</div>
    <div class="orderbig">📦 ${round.size} unit${round.size > 1 ? 's' : ''}</div>
    <div class="orderfacts">
      <div><b>${round.ceiling}</b><span>ceiling</span></div>
      <div><b>${round.cost}</b><span>cost</span></div>
      <div><b>${round.ceiling - round.cost}</b><span>headroom</span></div>
    </div>
    <div class="rules" style="margin-top:8px">Lowest valid bid wins · ${SEAT_PRIORITY}</div>
  </div>`;
}

function roundsTable(log, step, { last = 0 } = {}) {
  const rounds = allRounds(log);
  const shown = last ? rounds.slice(Math.max(0, step - last), step) : rounds;
  const rows = shown.map((r) => {
    const i = (r.playing - 1) * 30 + r.order - 1;
    const winner = r.winnerBotId ? `<span class="pill ${r.winnerBotId === log.botA ? 'a' : 'b'}">${esc(botById(r.winnerBotId).name)}</span>` : '<span class="pill none">nobody</span>';
    const bid = (s) => (r.bids[s].bid === null ? 'pass' : r.bids[s].valid ? r.bids[s].bid : `${r.bids[s].bid}✗`);
    return `<tr class="${i === step - 1 ? 'cur' : i >= step ? 'dim' : ''}">
      <td>${r.playing}.${r.order}</td><td class="num">${r.size}</td><td class="num">${r.ceiling}</td>
      <td class="num">${bid(0)}</td><td class="num">${bid(1)}</td><td>${winner}</td>
      <td class="num">${r.profit ? '+' + r.profit : '—'}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th class="num">Size</th><th class="num">Ceiling</th>
    <th class="num">Seat 1 bid</th><th class="num">Seat 2 bid</th><th>Winner</th><th class="num">Profit</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="rules">No orders revealed yet.</td></tr>'}</tbody></table>`;
}

function seedHash(log, huge = false) {
  return `<div class="seedhash">
    <div><div class="k">Seed</div><div class="v ${huge ? 'huge' : 'bigseed'}">${esc(log.seed)}</div></div>
    <div><div class="k">Duel-log hash</div><div class="v ${huge ? 'huge' : 'bighash'}">${log.hash}</div></div>
    ${huge ? `<div><div class="k">Final result</div><div class="v" style="font-size:30px">${esc(log.result)}</div></div>` : ''}
  </div>`;
}

// ---- Arena screen ------------------------------------------------------------
function renderArena() {
  if (!duel.log) rebuildDuel();
  const log = duel.log;
  const rounds = allRounds(log);
  const round = duel.step > 0 ? rounds[duel.step - 1] : null;
  app.innerHTML = `
  <div class="row">
    <div><label>Bot A</label><select id="selA">${botOptions(duel.a)}</select></div>
    <div><label>Bot B</label><select id="selB">${botOptions(duel.b)}</select></div>
    <div><label>Seed</label><input type="text" id="seed" value="${esc(duel.seed)}"></div>
    <button class="act" id="newDuel">New duel</button>
    <div style="margin-left:auto">${seedHash(log)}</div>
  </div>
  <div class="versus">${botCard(log, log.botA, 'a', duel.step, round)}${orderCard(round, duel.step)}${botCard(log, log.botB, 'b', duel.step, round)}</div>
  <div class="verdict">${round ? esc(round.reason) : 'Two bots, 30 sealed-bid delivery orders, then the same 30 again with seats swapped.'}</div>
  <div class="controls">
    <button class="ghost" id="back" ${duel.step === 0 ? 'disabled' : ''}>⏮ Step back</button>
    <button class="act" id="play">${duel.playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" id="fwd" ${duel.step >= 60 ? 'disabled' : ''}>Step forward ⏭</button>
    <div class="progress"><i style="width:${(duel.step / 60) * 100}%"></i></div>
    <b>${duel.step} / 60 orders</b>
    ${duel.step >= 60 ? `<b class="pos">Final: ${esc(log.result)}</b>` : ''}
  </div>
  <div class="card" style="margin-top:12px">${roundsTable(log, duel.step, { last: 6 })}</div>`;
  const stop = () => { duel.playing = false; clearInterval(duel.timer); };
  document.getElementById('newDuel').onclick = () => {
    stop();
    duel.a = document.getElementById('selA').value;
    duel.b = document.getElementById('selB').value;
    duel.seed = document.getElementById('seed').value.trim() || 'arena-7';
    duel.step = 0; rebuildDuel(); renderArena();
  };
  document.getElementById('back').onclick = () => { stop(); duel.step = Math.max(0, duel.step - 1); renderArena(); };
  document.getElementById('fwd').onclick = () => { stop(); duel.step = Math.min(60, duel.step + 1); renderArena(); };
  document.getElementById('play').onclick = () => {
    if (duel.playing) { stop(); renderArena(); return; }
    if (duel.step >= 60) duel.step = 0;
    duel.playing = true; renderArena();
    duel.timer = setInterval(() => {
      duel.step++;
      if (duel.step >= 60) stop();
      if (currentScreen === 'arena') renderArena();
    }, 650);
  };
}

// ---- Replay screen -----------------------------------------------------------
const replay = { a: 'sprint', b: 'taktik', seed: 'arena-7', step: 14, log: null };
function renderReplay() {
  if (!replay.log) replay.log = runDuel(botById(replay.a), botById(replay.b), replay.seed);
  const log = replay.log;
  const rounds = allRounds(log);
  replay.step = Math.max(1, Math.min(60, replay.step));
  const round = rounds[replay.step - 1];
  app.innerHTML = `
  <h2>Replay a finished duel from its seed</h2>
  <p class="sub">Same seed + same bots = identical log, every time. Step through all 60 orders and read why each one was won or lost.</p>
  <div class="row">
    <div><label>Bot A</label><select id="rA">${botOptions(replay.a)}</select></div>
    <div><label>Bot B</label><select id="rB">${botOptions(replay.b)}</select></div>
    <div><label>Seed</label><input type="text" id="rSeed" value="${esc(replay.seed)}"></div>
    <button class="act" id="rOpen">Open replay</button>
  </div>
  <div class="card" style="margin-top:12px">${seedHash(log, true)}</div>
  <div class="versus">${botCard(log, log.botA, 'a', replay.step, round)}${orderCard(round, replay.step)}${botCard(log, log.botB, 'b', replay.step, round)}</div>
  <div class="verdict"><span class="win">Why:</span> ${esc(round.reason)}</div>
  <div class="controls">
    <button class="ghost" id="rBack" ${replay.step <= 1 ? 'disabled' : ''}>⏮ Previous order</button>
    <input type="range" id="rRange" min="1" max="60" value="${replay.step}" style="flex:1">
    <button class="ghost" id="rFwd" ${replay.step >= 60 ? 'disabled' : ''}>Next order ⏭</button>
    <b>Order ${replay.step} / 60</b>
  </div>
  <div class="card scroll" style="margin-top:12px">${roundsTable(log, replay.step)}</div>`;
  document.getElementById('rOpen').onclick = () => {
    replay.a = document.getElementById('rA').value;
    replay.b = document.getElementById('rB').value;
    replay.seed = document.getElementById('rSeed').value.trim() || 'arena-7';
    replay.log = runDuel(botById(replay.a), botById(replay.b), replay.seed);
    replay.step = 1; renderReplay();
  };
  document.getElementById('rBack').onclick = () => { replay.step--; renderReplay(); };
  document.getElementById('rFwd').onclick = () => { replay.step++; renderReplay(); };
  document.getElementById('rRange').oninput = (e) => { replay.step = Number(e.target.value); renderReplay(); };
  const cur = app.querySelector('tr.cur');
  const box = app.querySelector('.scroll');
  if (cur && box) box.scrollTop = Math.max(0, cur.offsetTop - box.clientHeight / 2);
}

// ---- Leaderboard screen ------------------------------------------------------
// Round-robin: every pair of built-in bots, both seat orders, league points 3/1/0.
export function runRoundRobin(baseSeed) {
  const table = new Map(BUILT_IN_BOTS.map((b) => [b.id, { bot: b, w: 0, d: 0, l: 0, points: 0, score: 0, duels: 0 }]));
  const results = [];
  for (let i = 0; i < BUILT_IN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILT_IN_BOTS.length; j++) {
      for (const [x, y] of [[BUILT_IN_BOTS[i], BUILT_IN_BOTS[j]], [BUILT_IN_BOTS[j], BUILT_IN_BOTS[i]]]) {
        const log = runDuel(x, y, `${baseSeed}-${x.id}-vs-${y.id}`);
        results.push(log);
        for (const bot of [x, y]) {
          const row = table.get(bot.id);
          row.duels++;
          row.score += log.totals[bot.id];
          if (!log.winnerBotId) { row.d++; row.points += 1; }
          else if (log.winnerBotId === bot.id) { row.w++; row.points += 3; }
          else row.l++;
        }
      }
    }
  }
  return { rows: [...table.values()].sort((p, q) => q.points - p.points || q.score - p.score), results };
}

const league = { seed: 'league-1' };
function renderLeaderboard() {
  const { rows, results } = runRoundRobin(league.seed);
  const medals = ['🥇', '🥈', '🥉', '4.', '5.'];
  app.innerHTML = `
  <h2>Leaderboard — round-robin of all built-in bots</h2>
  <p class="sub">Every pair plays both seat orders (each duel itself is 30 orders twice, seats swapped). Win = 3 league points, draw = 1.</p>
  <div class="row"><div><label>League seed</label><input type="text" id="lSeed" value="${esc(league.seed)}"></div>
  <button class="act" id="lRun">Run league</button>
  <div class="rules" style="margin-left:auto">${results.length} duels · ${results.length * 60} orders · fully deterministic from the league seed</div></div>
  <div class="card" style="margin-top:12px"><table>
    <thead><tr><th>#</th><th>Bot</th><th>Strategy</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
    <th class="num">League points</th><th class="num">Avg score / duel</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr${i === 0 ? ' class="cur"' : ''}><td>${medals[i]}</td>
      <td><b style="font-size:17px">${esc(r.bot.name)}</b></td><td class="rules">${esc(r.bot.tagline)}</td>
      <td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td>
      <td class="num"><b style="font-size:19px">${r.points}</b></td>
      <td class="num">${(r.score / r.duels).toFixed(1)}</td></tr>`).join('')}</tbody></table></div>
  <div class="card" style="margin-top:12px"><label>Every duel</label>
    <div class="rules">${results.map((l) => `${esc(botById(l.botA).name)} vs ${esc(botById(l.botB).name)}: <b>${esc(l.result)}</b> · seed ${esc(l.seed)} · hash ${l.hash}`).join('<br>')}</div></div>`;
  document.getElementById('lRun').onclick = () => { league.seed = document.getElementById('lSeed').value.trim() || 'league-1'; renderLeaderboard(); };
}

// ---- Version comparison screen ----------------------------------------------
// Taktik X (cautious) vs Taktik Y (aggressive) against the same three opponents
// on the same seeds; list the orders where the result changed.
export function compareBotVersions() {
  const opponents = ['sprint', 'marge', 'zufall-fix'].map(botById);
  const seeds = ['compare-1', 'compare-2', 'compare-3'];
  const perOpponent = [];
  const changed = [];
  let totalX = 0, totalY = 0;
  for (const opponent of opponents) {
    let x = 0, y = 0, oppX = 0, oppY = 0;
    for (const seed of seeds) {
      const logX = runDuel(TAKTIK_VERSION_X, opponent, seed);
      const logY = runDuel(TAKTIK_VERSION_Y, opponent, seed);
      x += logX.totals[TAKTIK_VERSION_X.id]; oppX += logX.totals[opponent.id];
      y += logY.totals[TAKTIK_VERSION_Y.id]; oppY += logY.totals[opponent.id];
      const roundsX = allRounds(logX), roundsY = allRounds(logY);
      roundsX.forEach((rx, i) => {
        const ry = roundsY[i];
        const cat = (r, id) => (r.winnerBotId === id ? 'won' : r.winnerBotId ? 'lost' : 'nobody');
        const cx = cat(rx, TAKTIK_VERSION_X.id), cy = cat(ry, TAKTIK_VERSION_Y.id);
        const px = cx === 'won' ? rx.profit : 0, py = cy === 'won' ? ry.profit : 0;
        if (cx !== cy || px !== py) {
          changed.push({ opponent: opponent.name, seed, playing: rx.playing, order: rx.order, size: rx.size, ceiling: rx.ceiling,
            x: `${cx}${px ? ' +' + px : ''}`, y: `${cy}${py ? ' +' + py : ''}` });
        }
      });
    }
    perOpponent.push({ opponent, x, y, oppX, oppY });
    totalX += x; totalY += y;
  }
  return { perOpponent, changed, totalX, totalY, seeds };
}

function renderCompare() {
  const c = compareBotVersions();
  const diff = c.totalY - c.totalX;
  app.innerHTML = `
  <h2>Version comparison — Taktik X vs Taktik Y</h2>
  <p class="sub">Two parameter variants of one bot family: <b>X is cautious</b> (keeps margin), <b>Y is aggressive</b> (bids low, spends capacity).
  Both face the same three opponents on the same seeds (${c.seeds.join(', ')}), so every difference is the version, not the draw.</p>
  <div class="versus" style="grid-template-columns:1fr 300px 1fr">
    <div class="card botcard a"><div class="seat">Version X · caution 0.65</div><div class="botname">Taktik X</div>
      <div class="score">${c.totalX}</div><div class="captext">total over 9 duels</div></div>
    <div class="card ordercard"><div class="orderno">Difference (Y − X)</div>
      <div class="orderbig ${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : ''}${diff}</div>
      <div class="rules">${diff === 0 ? 'Dead level.' : diff > 0 ? 'Aggressive Y scores more on identical tasks.' : 'Cautious X scores more on identical tasks.'}<br>${c.changed.length} orders changed result between versions.</div></div>
    <div class="card botcard b"><div class="seat">Version Y · caution 0.45</div><div class="botname">Taktik Y</div>
      <div class="score">${c.totalY}</div><div class="captext">total over 9 duels</div></div>
  </div>
  <div class="card" style="margin-top:12px"><table>
    <thead><tr><th>Opponent</th><th class="num">X score</th><th class="num">Opponent vs X</th>
    <th class="num">Y score</th><th class="num">Opponent vs Y</th><th class="num">Y − X</th></tr></thead>
    <tbody>${c.perOpponent.map((p) => `<tr><td><b>${esc(p.opponent.name)}</b></td>
      <td class="num">${p.x}</td><td class="num">${p.oppX}</td><td class="num">${p.y}</td><td class="num">${p.oppY}</td>
      <td class="num ${p.y - p.x >= 0 ? 'pos' : 'neg'}">${p.y - p.x >= 0 ? '+' : ''}${p.y - p.x}</td></tr>`).join('')}</tbody></table></div>
  <div class="card scroll" style="margin-top:12px"><label>Orders where the result changed (${c.changed.length})</label>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th class="num">Size</th><th class="num">Ceiling</th><th>X</th><th>Y</th></tr></thead>
    <tbody>${c.changed.slice(0, 40).map((r) => `<tr><td>${esc(r.opponent)}</td><td>${esc(r.seed)}</td>
      <td>${r.playing}.${r.order}</td><td class="num">${r.size}</td><td class="num">${r.ceiling}</td>
      <td>${esc(r.x)}</td><td>${esc(r.y)}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- Developer screen --------------------------------------------------------
function renderDeveloper() {
  if (!duel.log) rebuildDuel();
  app.innerHTML = `
  <h2>Developer page — write your own bot</h2>
  <p class="sub">A bot is a JavaScript function that receives the visible state and returns a bid or pass. Nothing else is visible: no opponent capacity, no opponent bids.</p>
  <div class="grid2">
    <div class="card"><label>Bot interface</label><pre>import { defineBot } from './bot-interface.js';

export const myBot = defineBot({
  id: 'my-bot',
  name: 'My Bot',
  tagline: 'What it does, in one line',
  // create() runs once per playing; derive any
  // randomness from this seed so replays match.
  create: ({ seed, seat, playing }) =&gt; (state) =&gt; {
    // state: { orderIndex, ordersTotal: 30, ordersLeft,
    //   size, ceiling, cost, capacityLeft, seat, playing }
    if (state.capacityLeft &lt; state.size) return null; // pass
    return state.cost + 2; // integer bid, or null to pass
  },
});
// Then add myBot to BUILT_IN_BOTS in bot-interface.js.</pre>
    <p class="rules" style="margin-top:10px">A bid counts only if it is an <b>integer above cost</b> (3 × size), <b>at or below the ceiling</b>,
    with <b>enough capacity left</b> (24 at the start of each playing). Lowest valid bid wins and earns <b>bid − cost</b>;
    <b>${SEAT_PRIORITY}</b>. The same 30 orders are played twice with seats swapped; higher total wins, equal totals draw.</p></div>
    <div class="card"><label>Export duel log (JSON)</label>
      <textarea id="exportBox" readonly>${esc(exportDuelLogJson(duel.log))}</textarea>
      <div class="controls"><button class="act" id="download">Download JSON</button>
      <span class="rules">${esc(duel.log.botA)} vs ${esc(duel.log.botB)} · seed ${esc(duel.log.seed)} · hash ${duel.log.hash}</span></div>
      <label style="margin-top:16px">Import duel log (JSON)</label>
      <textarea id="importBox" placeholder="Paste an exported duel log here…"></textarea>
      <div class="controls"><button class="ghost" id="importBtn">Import &amp; open in replay</button>
      <span class="rules" id="importMsg">Import verifies the log hash before opening it.</span></div>
    </div>
  </div>`;
  document.getElementById('download').onclick = () => downloadDuelLog(duel.log);
  document.getElementById('importBtn').onclick = () => {
    try {
      const log = importDuelLogJson(document.getElementById('importBox').value);
      replay.log = log; replay.a = log.botA; replay.b = log.botB; replay.seed = log.seed; replay.step = 1;
      show('replay');
    } catch (err) {
      document.getElementById('importMsg').textContent = err.message;
    }
  };
}

// ---- routing -----------------------------------------------------------------
const SCREENS = [
  ['arena', 'Arena', renderArena],
  ['replay', 'Replay', renderReplay],
  ['leaderboard', 'Leaderboard', renderLeaderboard],
  ['compare', 'Compare versions', renderCompare],
  ['developer', 'Developer', renderDeveloper],
];
let currentScreen = 'arena';
function show(name) {
  currentScreen = name;
  clearInterval(duel.timer); duel.playing = false;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.screen === name));
  SCREENS.find(([id]) => id === name)[2]();
  history.replaceState(null, '', `#${name}`);
}
const tabs = document.getElementById('tabs');
for (const [id, label] of SCREENS) {
  const b = document.createElement('button');
  b.textContent = label; b.dataset.screen = id;
  b.onclick = () => show(id);
  tabs.appendChild(b);
}

// Deep links for screenshots and sharing: #arena?seed=x&a=sprint&b=marge&step=14
(function initFromHash() {
  const [name, query] = location.hash.replace(/^#/, '').split('?');
  const q = new URLSearchParams(query || '');
  if (q.get('seed')) { duel.seed = q.get('seed'); replay.seed = q.get('seed'); }
  if (q.get('a')) { duel.a = q.get('a'); replay.a = q.get('a'); }
  if (q.get('b')) { duel.b = q.get('b'); replay.b = q.get('b'); }
  if (q.get('step')) { duel.step = Number(q.get('step')); replay.step = Number(q.get('step')); }
  rebuildDuel();
  show(SCREENS.some(([id]) => id === name) ? name : 'arena');
})();
