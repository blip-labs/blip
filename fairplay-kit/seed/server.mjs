// Fair Play Kit: block seed, server side.
// Run this on YOUR server (for example a Cloudflare Worker) so players' phones only talk to you.
// It reads recent Bitcoin blocks from a public API (Hiro first, mempool.space if Hiro fails) and returns today's anchor.
import { dayStart, dayKey, pickAnchor, pickAnchorMtp, usesMtp, confirmed, seedFromHash } from './fairseed.js';

const UA = 'FairPlayKit/1.0 (+https://github.com/blip-labs)';
// From this UTC day on, a source whose block list skips a height is not trusted for the anchor (see fromSource).
export const GAP_CHECK_FROM = Date.UTC(2026, 9, 28);

// Hiro: newest first, 30 per page.
async function* hiroPages(fetchImpl, apiKey) {
  const headers = { 'user-agent': UA, accept: 'application/json', ...(apiKey ? { 'x-api-key': apiKey } : {}) };
  for (let page = 0; ; page++) {
    const r = await fetchImpl(`https://api.hiro.so/extended/v2/burn-blocks?limit=30&offset=${page * 30}`, { headers });
    if (!r.ok) throw new Error('hiro ' + r.status);
    yield ((await r.json()).results || []).map(b => ({ height: b.burn_block_height, time: b.burn_block_time, hash: b.burn_block_hash }));
  }
}
// mempool.space: newest first, 15 per page, each page starts below the last one.
async function* mempoolPages(fetchImpl) {
  let below = '';
  for (;;) {
    const r = await fetchImpl('https://mempool.space/api/v1/blocks' + below, { headers: { 'user-agent': UA, accept: 'application/json' } });
    if (!r.ok) throw new Error('mempool ' + r.status);
    const page = (await r.json()).map(b => ({ height: b.height, time: b.timestamp, hash: b.id }));
    yield page;
    if (!page.length) return;
    below = '/' + (Math.min(...page.map(b => b.height)) - 1);
  }
}
async function fromSource(pages, start, maxPages) {
  // Bitcoin timestamps can run up to 2 hours fast, so read one more page past midnight. The median-time-past rule also
  // needs the 11 blocks before each candidate and lags about an hour, so it reads from 4 hours before midnight.
  const mtp = usesMtp(start), cut = mtp ? start - 4 * 3600 : start, pagesMax = maxPages + (mtp ? 2 : 0);
  const blocks = []; let extra = -1, n = 0;
  for await (const page of pages) {
    blocks.push(...page);
    if (extra < 0 && blocks.some(b => b.time < cut)) extra = n + 1;
    if (n === extra || !page.length || ++n >= pagesMax + (extra >= 0 ? 1 : 0)) break;
  }
  if (!blocks.some(b => b.time < cut)) throw new Error('could not reach back to midnight');
  // Hiro leaves out Bitcoin blocks that carry no Stacks block. A missing height could be the real first block after
  // midnight, so any gap counts as a failure and the next source is used. Days before GAP_CHECK_FROM keep the old rule,
  // so a day's anchor never changes after it was first served.
  if (start * 1000 >= GAP_CHECK_FROM) { // start is in seconds
    const hs = [...new Set(blocks.filter(b => b.time >= (mtp ? cut : start - 7200)).map(b => b.height))].sort((a, b) => a - b); // around midnight only
    for (let i = 1; i < hs.length; i++) if (hs[i] !== hs[i - 1] + 1) throw new Error('gap in block list at ' + (hs[i - 1] + 1));
  }
  const a = mtp ? pickAnchorMtp(blocks, start) : pickAnchor(blocks, start);
  // Pending until the anchor has 3 confirmations, so a 1-block reorg can't change a map that was already served.
  return a && confirmed(a, Math.max(...blocks.map(b => b.height))) ? a : null;
}

// Returns { day, pending: true } until the anchor block is mined and has 3 confirmations, then { day, height, time, hash, seed }
// (plus mtp, the block's median time past, from 9 Nov 2026).
// Cache the answer for the rest of the day once it isn't pending: it never changes.
// apiKey (optional): a free Hiro API key, kept as a server secret, never in the repo.
export async function todaysAnchor({ now = Date.now(), fetchImpl = fetch, maxPages = 12, apiKey = '' } = {}) {
  const start = dayStart(now), errs = [];
  for (const pages of [() => hiroPages(fetchImpl, apiKey), () => mempoolPages(fetchImpl)]) {
    try {
      const a = await fromSource(pages(), start, maxPages);
      return a ? { day: dayKey(now), ...a, seed: seedFromHash(a.hash) } : { day: dayKey(now), pending: true };
    } catch (e) { errs.push(e.message); }
  }
  throw new Error(errs.join('; '));
}
