# Block seed

**Rule:** a day's anchor is the first Bitcoin block (lowest height) with a timestamp at or after 00:00 UTC. Its hash becomes the seed.

**From 9 Nov 2026:** "timestamp" means the block's **median time past** (the median timestamp of the 11 blocks before it, as in BIP 113), not the block's own clock. A miner can set its own timestamp up to 2 hours fast and so choose whether its block becomes the anchor; nobody controls the median alone. The anchor then lands about an hour after midnight. `pickAnchorMtp(blocks, start)` and `medianTimePast(sorted, i)` do this; `MTP_FROM` is the switch date, so earlier days keep their anchors.

**Confirmations:** `todaysAnchor` keeps a day `{pending: true}` until its anchor has 3 confirmations (about 30 minutes), so a 1-block reorg can't swap a map that was already served. `CONFIRMATIONS` and `confirmed(anchor, tip)` are exported.

- `dayStart(when)`, `dayKey(when)`: midnight UTC and a "2026-10-24" key.
- `pickAnchor(blocks, start)`: picks the anchor from a list of `{height, time, hash}`. Returns `null` while it isn't mined yet.
- `seedFromHash(hash)`: XOR of the hash's eight 32-bit words, giving one 32-bit seed.
- `rng(seed)`: seeded random numbers (mulberry32). Same seed, same numbers, on every device.
- `verifySeed(hash, seed)`, `explorerUrl(height)`: for "check it yourself" buttons.
- `server.mjs`, `todaysAnchor()`: reads recent blocks from the public Stacks API and returns today's anchor, or `{pending: true}`.

**Why "first block after midnight":** once that block exists, nothing can come before it, so the anchor never changes. Until it's mined and confirmed (usually within 1 to 2 hours of midnight), show "the next map arrives with the next block".

**Good to know:** Bitcoin timestamps can run up to 2 hours fast, so `todaysAnchor` reads a little past midnight. The hash is shown as explorers show it (leading zeros first).
