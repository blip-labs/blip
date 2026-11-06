# Scoreboard contract (Clarity)

`fairplay-board.clar`:

- `seal-week (week, root, entries, top-score)`: owner only. Writes once. A sealed week can never be overwritten, not even by the owner. Weeks go in order from `FIRST-WEEK`, a constant fixed at deploy (so even the very first seal can't take an arbitrary past week): `week` must equal `FIRST-WEEK`, then the last sealed week plus one, and it must already be over by the chain's own clock (`stacks-block-time`). So a typo can't seal a wrong week and block the real one forever. A quiet week is sealed with `entries u0` and `top-score u0` so the chain never stalls.
- `current-week ()`, `get-next-week ()`: the week the chain is in now, and the week that must be sealed next (`FIRST-WEEK` before the first seal). Week 0 starts Monday 5 Jan 2026 00:00 UTC, the same as `weekOf()` in `board/fingerprint.js`.
- `get-week (week)`, `check-week (week, root)`: anyone can read and check.
- `bitcoin-block-hash (height)`: the chain's own record of a Bitcoin block hash, so a map's seed can be checked on-chain. (Clarity may return the bytes in the opposite order to explorers.)

The owner check uses `contract-caller`, so another contract can't trick the owner into sealing.

## Checks

`test/board.test.mjs` runs 23 checks on a simulated chain with the Clarinet SDK: strangers can't seal, the first seal can only be `FIRST-WEEK`, a running or future week is refused, weeks go strictly in order, quiet weeks seal empty, sealed weeks can't change, reads and checks work, and the Bitcoin hash read works. Clarity 4 (epoch 3.3).

```
npm i @stacks/clarinet-sdk@3.25.0 @stacks/transactions@7.6.0
node test/board.test.mjs
```

`settings/Devnet.toml` needs Clarinet's test accounts (run `clarinet` to make them). Never put a real seed phrase in this folder.

## Deploying

Set `FIRST-WEEK` to the first week you will seal before deploying; it can't be changed after. Testnet first, from the owner's own computer, with a testnet wallet. Mainnet only after an outside security review.
