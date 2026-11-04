// Fair Play Kit: block seed.
// Turns a real Bitcoin block hash into the seed for a day's map, so every player gets the same map and nobody can pick it.
// The rule: a day's anchor is the FIRST Bitcoin block (lowest height) whose timestamp is at or after 00:00 UTC that day.
// From 9 Nov 2026 the rule reads the median time past instead of the block's own timestamp (see MTP_FROM below).
// Once that block exists and has 3 confirmations the anchor never changes, because no block can be added below it.
// Until it is mined, the day has no anchor yet: show "the next map arrives with the next block".

export const DAY_MS = 864e5;

// 00:00 UTC of the day containing `when` (a Date or ms), in seconds.
export function dayStart(when = Date.now()) {
  const d = new Date(when);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000;
}

// "2026-10-24" style key for the day containing `when`.
export function dayKey(when = Date.now()) {
  return new Date(dayStart(when) * 1000).toISOString().slice(0, 10);
}

// blocks: [{ height, time, hash }] in any order (time in seconds, hash hex with or without 0x).
// Returns the anchor block for the day starting at `start`, or null if it isn't mined yet
// The caller must pass every block from well before `start` (2+ hours, since Bitcoin timestamps can run fast) up to the tip.
export function pickAnchor(blocks, start) {
  const s = [...blocks].sort((a, b) => a.height - b.height);
  if (!s.some(b => b.time < start)) return null; // the list must reach back past midnight
  for (const b of s) if (b.time >= start) return { height: b.height, time: b.time, hash: clean(b.hash) };
  return null;
}

// From MTP_FROM (Monday 9 Nov 2026, UTC) on, the rule uses the chain's median time past instead of a block's own clock.
// A miner sets its own block's timestamp (up to 2 hours fast), so it could pull its block into the new day or leave it
// out. A block's median time past (BIP 113) is the median timestamp of the 11 blocks before it, which no single miner
// controls. The anchor is the FIRST block whose median time past is at or after 00:00 UTC, usually about an hour after
// midnight. Days before MTP_FROM keep the old rule, so an anchor that was already served never changes.
export const MTP_FROM = Date.UTC(2026, 10, 9);
// The anchor stays pending until it has this many confirmations (itself plus 2 on top, about 30 minutes), so a
// 1-block reorg can't swap the day's block after the map was served.
export const CONFIRMATIONS = 3;
export const usesMtp = start => start * 1000 >= MTP_FROM; // start in seconds

// Median time past of the block at index i of a height-sorted list: the median of the 11 blocks before it.
// null when those 11 blocks aren't all in the list with no height missing.
export function medianTimePast(sorted, i) {
  if (i < 11) return null;
  const prev = sorted.slice(i - 11, i);
  for (let k = 0; k < 11; k++) if (prev[k].height !== sorted[i].height - 11 + k) return null;
  return prev.map(b => b.time).sort((a, b) => a - b)[5];
}

// The median-time-past rule. Same inputs and answer shape as pickAnchor, plus `mtp`. The list must reach back far
// enough (4+ hours before `start`) that some block with a full 11-block history still has its median before midnight.
export function pickAnchorMtp(blocks, start) {
  const s = [...new Map(blocks.map(b => [b.height, b])).values()].sort((a, b) => a.height - b.height);
  let before = false;
  for (let i = 11; i < s.length; i++) {
    const m = medianTimePast(s, i);
    if (m === null) { if (before) return null; continue; } // a hole after the start: not safe to answer
    if (m < start) { before = true; continue; }
    return before ? { height: s[i].height, time: s[i].time, mtp: m, hash: clean(s[i].hash) } : null;
  }
  return null;
}

// true once a picked anchor has CONFIRMATIONS blocks (itself included) up to `tip`, the newest height seen.
export const confirmed = (anchor, tip) => !!anchor && tip - anchor.height + 1 >= CONFIRMATIONS;

// 32-bit seed from a 32-byte block hash: XOR of its eight 32-bit words.
export function seedFromHash(hash) {
  const h = clean(hash);
  if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('need a 64-hex-character block hash');
  let x = 0;
  for (let i = 0; i < 64; i += 8) x ^= parseInt(h.slice(i, i + 8), 16);
  return x >>> 0;
}

// Small fast seeded random numbers (mulberry32). Same seed, same numbers, on every device.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Anyone can re-check a map: same hash in, same seed out.
export function verifySeed(hash, seed) { return seedFromHash(hash) === (seed >>> 0); }

// A public explorer page for the block, for "check it yourself" buttons.
export function explorerUrl(height) { return `https://mempool.space/block/${height}`; }

function clean(h) { return String(h).toLowerCase().replace(/^0x/, ''); }
