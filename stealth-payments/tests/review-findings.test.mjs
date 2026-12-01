// Checks for the Dec 2026 outside express review (F-01, F-02, I-1, I-4). Each block first
// sets up the attack the review describes, then checks that it no longer works.
import { initSimnet } from '@stacks/clarinet-sdk';
import { Cl } from '@stacks/transactions';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import * as S from '../stealth2.js';

const kit = new URL('..', import.meta.url).pathname;
process.chdir(kit);
const s = await initSimnet('./Clarinet.toml');
const A = s.getAccounts(), dep = A.get('deployer'), w1 = A.get('wallet_1'), w2 = A.get('wallet_2'), w3 = A.get('wallet_3');
let fails = 0, passes = 0;
const chk = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); c ? passes++ : fails++; };
const P = r => Cl.prettyPrint(r.result);
const C = 'stealth-announcer-v2', REG = 'stealth-registry';
const bal = (a, asset = 'STX') => (s.getAssetsMap().get(asset) || new Map()).get(a) || 0n;
const randKey = () => bytesToHex(secp256k1.utils.randomSecretKey());
const sk = randKey(), bk = randKey(), scanPub = S.pubFromPriv(sk), spendPub = S.pubFromPriv(bk);
const code = S.encodeCode(scanPub, spendPub, 'testnet');
const getCode = who => Cl.prettyPrint(s.callReadOnlyFn(REG, 'get-code', [Cl.principal(who)], w1).result);
const payStx = (amt, to, R, tag, who) => s.callPublicFn(C, 'stealth-pay', [Cl.uint(amt), Cl.principal(to), Cl.bufferFromHex(R), Cl.bufferFromHex(tag)], who);

// F-01: a token passed to stealth-pay-ft must not be able to rewrite the payer's registry entry.
chk(P(s.callPublicFn(REG, 'set-code', [Cl.uint(0), Cl.bufferFromHex(scanPub), Cl.bufferFromHex(spendPub)], w1)) === '(ok true)', 'F-01: wallet_1 publishes its own keys directly');
s.callPublicFn('hijack-token', 'mint', [Cl.uint(1000), Cl.principal(w1)], dep);
const d = S.derivePayment(code);
const r = s.callPublicFn(C, 'stealth-pay-ft', [Cl.principal(dep + '.hijack-token'), Cl.uint(100), Cl.uint(0), Cl.principal(d.addr), Cl.bufferFromHex(d.R), Cl.bufferFromHex(d.tag)], w1);
const after = getCode(w1);
chk(after.includes(scanPub) && after.includes(spendPub) && !after.includes('0279be667ef9'), `F-01: hijack token can't replace the payer's keys (payment ${P(r)}), entry still the payer's own`);
chk(P(s.callPublicFn('registry-wiper', 'claim-gift', [], w1)) === '(err u412)' && getCode(w1).includes(scanPub), 'F-01: another contract can\'t clear the caller\'s entry (err u412)');
chk(P(s.callPublicFn(REG, 'clear-code', [], w1)) === '(ok true)' && getCode(w1) === 'none', 'F-01: the owner can still clear their own entry directly');

// F-02: a stranger front-running the same eph must not block the real payment.
const d2 = S.derivePayment(code);
const g = payStx(1, w2, d2.R, d2.tag, w3);
chk(P(g) === '(ok u2)', 'F-02: griefer announces the payer\'s eph first with 1 uSTX');
const b0 = bal(d2.addr);
const real = payStx(50_000_000, d2.addr, d2.R, d2.tag, w1);
chk(P(real) === '(ok u3)' && bal(d2.addr) - b0 === 50_000_000n, `F-02: the real 50 STX payment with the same eph still goes through: ${P(real)}`);
chk(P(payStx(1, d2.addr, d2.R, d2.tag, w1)) === '(err u404)', 'F-02: the same payer still can\'t reuse its own eph');
chk(Cl.prettyPrint(s.callReadOnlyFn(C, 'eph-used', [Cl.bufferFromHex(d2.R), Cl.principal(w1)], w1).result) === '(some u3)', 'F-02: eph-used(eph, sender) shows the payer\'s own announcement');
const f = S.scan(sk, spendPub, d2.R, d2.tag, d2.addr, 'testnet');
chk(f && f.addr === d2.addr, 'F-02: the receiver still finds the real payment');
chk(S.scan(sk, spendPub, d2.R, d2.tag, w2, 'testnet') === null, 'F-02: the griefer\'s announcement is ignored by the receiver\'s scanner');

// I-1: an off-curve eph is accepted on chain (no cheap on-curve check in Clarity), so scanners must skip it, not crash.
const off = '02' + '00'.repeat(32);
chk(P(payStx(1, w2, off, '00', w3)).startsWith('(ok'), 'I-1: off-curve eph is still accepted on chain (documented)');
let threw = false, res;
try { res = S.scan(sk, spendPub, off, '00', w2, 'testnet'); } catch { threw = true; }
chk(!threw && res === null, 'I-1: stealth2.js scan() skips an off-curve eph instead of throwing');
const { execFileSync } = await import('node:child_process');
const py = execFileSync('python3', ['-c', `import stealth2 as S
print(S.scan(int('${sk}',16), bytes.fromhex('${spendPub}'), bytes.fromhex('${off}'), 0, '${w2}', 'testnet'))`], { cwd: kit }).toString().trim();
chk(py === 'None', 'I-1: stealth2.py scan() skips an off-curve eph too: ' + py);

console.log(`\n${passes} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
