# Security notes (checked 2026-10-24, TESTNET ONLY)

## Runtime dependencies of stealth.js (pinned exactly in package.json)

| Package | Version | Published | npm maintainer | Integrity (package-lock) |
|---|---|---|---|---|
| @noble/curves | 2.4.0 | 2026-08-27 (8 weeks old) | paulmillr only | sha512-P4/62zrgfH33CneE3Dn4WhJVA22YUU0eR51wKIan4NVRvwsA0YnPTwWGpNbpuacSujmSFLvyzpyuR30+fbq2Ew== |
| @noble/hashes | 2.4.0 | 2026-08-27 (8 weeks old) | paulmillr only | sha512-X5XaVWZIBCT7HHZGm5I7ZQXDwLG+bGXuSrMQAW+7Zvl87h1kmc1ZB1VSRJcpUfoUrGQp4Fkoxm5kZ+Ms+aW+eA== |

- `npm view ... maintainers`: both list only `paulmillr <paul@paulmillr.com>`.
- Recent releases: 2.0.0 (2025-08), 2.0.1 (2025-09), 2.2.0 (2026-04), 2.3.0 (2026-08-06), 2.4.0 (2026-08-27). Active, steady cadence.
- `@noble/curves@2.4.0` ships npm provenance (SLSA v1 attestation). Its only dependency is `@noble/hashes@2.4.0`.
- `npm audit` (full tree incl. dev deps) and `npm audit --omit=dev`: **found 0 vulnerabilities**.
- Not checked here: the GitHub advisory database directly , and the noble audit reports themselves (noble-curves/hashes have had public third-party audits; we did not re-read them).

## Dev/test-only dependencies (never shipped to payers)
@stacks/transactions 7.6.0, @stacks/network 7.6.0 (2026-07-29), @hirosystems/clarinet-sdk 3.8.1 (2025-10-10). They pull older copies of @noble/hashes (1.1.5, 1.8.0) and @noble/secp256k1 1.7.1 for themselves; `npm audit` reports nothing for them. stealth.js does not use them.

## Scheme / code notes
- All keys in this kit (vectors.json, tests) are PUBLIC throwaway keys (sha256 of public strings) or random keys created and deleted inside a test run.
- stealth.py's secp256k1 math is plain Python big integers (copied from an earlier tool of mine): correct, but **not constant-time**. Run it only on your own machine; do not expose it as a network service.
- stealth.js uses noble's Point.multiply (constant-time) for secret scalars.
- The view tag is 1 byte, so 1 in 256 foreign payments pass the tag. `scan` must be given the announced `to` address (or the caller must compare) to rule those out. Tested.
- stacks.js reads a bare 64-hex private key as "uncompressed" and gives a different address. Spend from a fresh address with `spendKey + "01"`. Tested.
- Key file: `stealth.py keygen` uses O_CREAT|O_EXCL with mode 0600 (refuses to overwrite) and prints only the pay-me code. There is no CLI command that prints a spend key.
- The announcer contract holds no funds and has no admin, but it still needs an outside review before any mainnet use.

## v2 notes (2026-10-24)
- Dev/test now uses @stacks/clarinet-sdk 3.25.0 (stx-labs/clarinet, maintainers @stackslabs.com, published 2026-10-15, npm audit 0). @hirosystems/clarinet-sdk 3.8.1 can't parse Clarity 4. Runtime deps unchanged (noble 2.4.0 only).
- `stealth2.py` reuses stealth.py's curve math: still not constant-time, local use only.
- The stress test samples random calls; it's evidence, not a proof. An outside review is still required before mainnet.

## Outside express review (2026-12-01)
An unsolicited free express review of commit 40ea92c reported 1 Medium, 1 Low and 4 informational points. We reproduced each one with our own simnet tests before fixing (`tests/review-findings.test.mjs`, plus recipe 5 in `clarity4-recipes`).
- **F-01 (Medium) fixed.** `set-code` / `clear-code` keyed on `tx-sender`, so a token passed to `stealth-pay-ft` (or any contract the user called) could rewrite or wipe the user's registry entry. Now both require a direct call (`tx-sender` = `contract-caller`, else `u412`).
- **F-02 (Low) fixed.** `used-eph` was global, so copying an `eph` from the mempool with a 1 uSTX payment blocked the real payment. Now keyed by `{eph, sender}`; `eph-used` takes `(eph, sender)`.
- **I-1 handled.** Off-curve `eph` can still be announced (no cheap on-curve check in Clarity). `scan()` in stealth2.js and stealth2.py now returns "not for me" instead of throwing, so one junk event can't stop a scan loop.
- **I-2 documented** in SPEC.md and the v2 header: event fields are payer-controlled; show the token principal, allowlist tokens, check the real balance.
- **I-3 documented.** v1 announcer marked deprecated in README (source left byte-identical to what is on testnet).
- **I-4 fixed.** Recipe 5 `register-key` now requires a direct call (`u103`).
Any copy already deployed on testnet keeps the old behaviour; the fixed contracts need a fresh deploy under new names.
