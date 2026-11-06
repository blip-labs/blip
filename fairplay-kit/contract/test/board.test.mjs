import { initSimnet } from '@stacks/clarinet-sdk';
import { Cl } from '@stacks/transactions';
import { readFileSync } from 'node:fs';
const simnet = await initSimnet('./Clarinet.toml');
const A = simnet.getAccounts(), dep = A.get('deployer'), w1 = A.get('wallet_1');
let fails = 0; const chk = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const pp = r => Cl.prettyPrint(r.result);
const root = Cl.bufferFromHex('ab'.repeat(32)), root2 = Cl.bufferFromHex('cd'.repeat(32)), zero = Cl.bufferFromHex('00'.repeat(32));
const ro = (c, f, args = []) => pp(simnet.callReadOnlyFn(c, f, args, w1));
const sealIn = c => (week, rt, entries, top, who = dep) => pp(simnet.callPublicFn(c, 'seal-week', [Cl.uint(week), rt, Cl.uint(entries), Cl.uint(top)], who));
const now = +ro('fairplay-board', 'current-week').slice(1);
chk(now > 40, 'current-week reads the chain clock: week ' + now);

// The board as written: its first week is fixed at deploy, so no first seal can pick a past week.
const src = readFileSync('./fairplay-board.clar', 'utf8'), FIRST = +src.match(/\(define-constant FIRST-WEEK u(\d+)\)/)[1];
let seal = sealIn('fairplay-board');
chk(ro('fairplay-board', 'get-next-week') === 'u' + FIRST, 'next-week is FIRST-WEEK (u' + FIRST + ') from deploy');
chk(seal(FIRST - 1, root, 25, 51900) === '(err u103)', 'a week before FIRST-WEEK can never be sealed');
chk(seal(now - 2, root, 25, 51900) === '(err u103)', 'an arbitrary past week is refused on the first seal');
chk(seal(FIRST + 50, root, 25, 51900) === '(err u103)', 'a far-future typo is refused on the first seal');

// A copy whose first week is three weeks back, so the order rules can be tested on finished weeks.
const W = now - 3;
simnet.deployContract('board-t', src.replace(/\(define-constant FIRST-WEEK u\d+\)/, `(define-constant FIRST-WEEK u${W})`), { clarityVersion: 4 }, dep);
seal = sealIn('board-t');
chk(seal(W, root, 25, 51900, w1) === '(err u100)', 'a stranger cannot seal');
chk(seal(W, root, 0, 7) === '(err u102)', 'an empty week cannot claim a top score');
chk(seal(W - 1, root, 25, 51900) === '(err u103)', 'first seal: the week before FIRST-WEEK is refused');
chk(seal(W + 1, root, 25, 51900) === '(err u103)', 'first seal: the week after FIRST-WEEK is refused');
let r = simnet.callPublicFn('board-t', 'seal-week', [Cl.uint(W), root, Cl.uint(25), Cl.uint(51900)], dep);
chk(pp(r) === '(ok true)', 'owner seals FIRST-WEEK: ' + pp(r));
chk(r.events.some(e => e.event === 'print_event'), 'prints a seal-week event');
chk(seal(W, root2, 25, 99999) === '(err u101)', 'sealed week can never be overwritten, even by the owner');
chk(seal(W + 2, root, 25, 51900) === '(err u103)', 'weeks go in order: skipping a week is refused');
chk(ro('board-t', 'get-next-week') === `u${W + 1}`, 'get-next-week is the last sealed week plus one');
chk(seal(W + 1, zero, 0, 0) === '(ok true)', 'a quiet week is sealed empty, so the chain of weeks never stalls');
chk(seal(W + 2, root2, 3, 120) === '(ok true)', 'the next week seals after it');
chk(seal(W + 3, root, 3, 120) === '(err u104)', 'the running week waits until it is over');
r = simnet.callReadOnlyFn('board-t', 'get-week', [Cl.uint(W)], w1);
chk(/root: 0xabab/.test(pp(r)) && /top-score: u51900/.test(pp(r)), 'anyone reads it: ' + pp(r));
chk(ro('board-t', 'check-week', [Cl.uint(W), root]) === 'true', 'check-week true for the right fingerprint');
chk(ro('board-t', 'check-week', [Cl.uint(W), root2]) === 'false', 'check-week false for a wrong one');
chk(ro('board-t', 'check-week', [Cl.uint(7), root]) === 'false', 'check-week false for an unsealed week');
chk(ro('board-t', 'get-week', [Cl.uint(7)]) === 'none', 'unsealed week is none');
simnet.mineEmptyBurnBlocks(3);
r = simnet.callReadOnlyFn('board-t', 'bitcoin-block-hash', [Cl.uint(1)], w1);
chk(/^\(some 0x[0-9a-f]{64}\)$/.test(pp(r)), 'reads a Bitcoin block hash: ' + pp(r));
console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
if (fails) process.exit(1);
