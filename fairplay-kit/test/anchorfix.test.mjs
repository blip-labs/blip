// Anchor gap fix: Hiro's list skips Bitcoin blocks with no Stacks block. Checks the real 2026-10-27 case (973,313 missing
// from Hiro) picks 973,313 via mempool.space from 2026-10-28 on, keeps the old answer for days before, and a clean list
// still uses Hiro. Fake fetch, no network.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { todaysAnchor, GAP_CHECK_FROM } from '../seed/server.mjs';
const H = h => h.toString(16).padStart(64, '0');
// blocks around a midnight: heights 100..140, ~10 min apart, block 120 is the first after midnight
function chain(mid) { const bs = []; for (let h = 140; h >= 100; h--) bs.push({ height: h, time: mid + (h - 120) * 600 + 21, hash: H(h) }); return bs; }
function fetcher(bs, hiroSkip) {
  return async url => {
    if (url.includes('api.hiro.so')) { const off = +new URL(url).searchParams.get('offset'); const list = bs.filter(b => !hiroSkip.includes(b.height)).slice(off, off + 30);
      return { ok: true, json: async () => ({ results: list.map(b => ({ burn_block_height: b.height, burn_block_time: b.time, burn_block_hash: '0x' + b.hash })) }) }; }
    const m = url.match(/blocks\/(\d+)$/), below = m ? +m[1] : Infinity, list = bs.filter(b => b.height <= below).slice(0, 15);
    return { ok: true, json: async () => list.map(b => ({ height: b.height, timestamp: b.time, id: b.hash })) };
  };
}
test('from 2026-10-28: Hiro missing the first block after midnight -> mempool.space gives the true first block', async () => {
  const mid = GAP_CHECK_FROM / 1000, a = await todaysAnchor({ now: (mid + 7200) * 1000, fetchImpl: fetcher(chain(mid), [120]) });
  assert.equal(a.height, 120); assert.equal(a.day, '2026-10-28');
});
test('before 2026-10-28: old rule kept (same anchor as already served that day)', async () => {
  const mid = GAP_CHECK_FROM / 1000 - 86400, a = await todaysAnchor({ now: (mid + 7200) * 1000, fetchImpl: fetcher(chain(mid), [120]) });
  assert.equal(a.height, 121);
});
test('a clean Hiro list still uses Hiro and gives the first block', async () => {
  const mid = GAP_CHECK_FROM / 1000 + 86400; let mem = 0; const f = fetcher(chain(mid), []);
  const a = await todaysAnchor({ now: (mid + 7200) * 1000, fetchImpl: async u => { if (u.includes('mempool')) mem++; return f(u); } });
  assert.equal(a.height, 120); assert.equal(mem, 0);
});
test('a gap far from midnight does not matter', async () => {
  const mid = GAP_CHECK_FROM / 1000 + 86400; let mem = 0; const f = fetcher(chain(mid), [101]);
  const a = await todaysAnchor({ now: (mid + 7200) * 1000, fetchImpl: async u => { if (u.includes('mempool')) mem++; return f(u); } });
  assert.equal(a.height, 120); assert.equal(mem, 0);
});

// Review fixes (Stacks Forum, 2026-11-04): wait for 3 confirmations, and from 9 Nov 2026 pick by median time past.
import { MTP_FROM, pickAnchor, pickAnchorMtp, medianTimePast } from '../seed/fairseed.js';
function chainTo(mid, tip, lo = 60) { const bs = []; for (let h = tip; h >= lo; h--) bs.push({ height: h, time: mid + (h - 120) * 600 + 21, hash: H(h) }); return bs; }
test('the anchor stays pending until it has 3 confirmations', async () => {
  const mid = GAP_CHECK_FROM / 1000 + 86400;
  for (const [tip, want] of [[120, true], [121, true], [122, false]]) {
    const a = await todaysAnchor({ now: (mid + 1200) * 1000, fetchImpl: fetcher(chainTo(mid, tip), []) });
    assert.equal(!!a.pending, want, 'tip ' + tip); if (!want) assert.equal(a.height, 120);
  }
});
test('median time past: the median of the 11 blocks before, and none across a hole', () => {
  const s = chainTo(0, 140).sort((a, b) => a.height - b.height), i = s.findIndex(b => b.height === 120);
  assert.equal(medianTimePast(s, i), s[i - 6].time);
  assert.equal(medianTimePast(s.filter(b => b.height !== 115), i - 1), null);
});
test('from 9 Nov 2026 the anchor is the first block whose median time past is after midnight (about an hour later)', async () => {
  const mid = MTP_FROM / 1000, a = await todaysAnchor({ now: (mid + 3 * 3600) * 1000, fetchImpl: fetcher(chainTo(mid, 140), []) });
  assert.equal(a.height, 126); assert.ok(a.mtp >= mid); assert.equal(a.day, '2026-11-09');
});
test('a miner who sets its block 2 hours fast can no longer make its own block the anchor', () => {
  const mid = 1_000_000_000, bs = chainTo(mid, 140), honest = pickAnchorMtp(bs, mid);
  bs.find(b => b.height === 115).time = mid + 7200; // block mined ~23:10 claims 01:10
  assert.equal(pickAnchor(bs, mid).height, 115); // the old rule hands it the day
  const a = pickAnchorMtp(bs, mid);
  assert.notEqual(a.height, 115); assert.ok(Math.abs(a.height - honest.height) <= 1); // one clock moves the median one place at most
});
test('days before 9 Nov keep the old rule', async () => {
  const mid = MTP_FROM / 1000 - 86400, a = await todaysAnchor({ now: (mid + 3 * 3600) * 1000, fetchImpl: fetcher(chainTo(mid, 140), []) });
  assert.equal(a.height, 120); assert.equal(a.mtp, undefined);
});
