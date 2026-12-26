// Duel log export and import: a finished duel as one JSON document.
// Export writes the full log (seed, bots, orders, both playings, totals, hash);
// import reads it back, checks the shape and verifies the hash, so a replay
// opened from an imported log is exactly the duel that was exported.

import { hashDuelLog } from './duel-engine.js';

// exportDuelLogJson: serialize a duel log for download or copy-paste.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// importDuelLogJson: parse and verify an exported duel log; throws on bad input.
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  if (!log || log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 document.');
  if (typeof log.seed !== 'string' || !Array.isArray(log.orders) || log.orders.length !== 30) {
    throw new Error('Duel log must carry a seed and exactly 30 orders.');
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2 || log.playings.some((p) => !Array.isArray(p.rounds) || p.rounds.length !== 30)) {
    throw new Error('Duel log must carry two playings of 30 rounds each.');
  }
  if (hashDuelLog(log) !== log.hash) throw new Error('Hash mismatch: this log was changed after export.');
  return log;
}

// downloadDuelLog: save the exported JSON as a file from the browser.
export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-${log.botA}-vs-${log.botB}-${log.seed}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
