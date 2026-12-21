#!/usr/bin/env node
/** Payment fail-closed source contract (no network, no money).
 * Browser must not self-mark paid; PesaPal live host is sandbox-guarded;
 * group-order wallet movements are server_required. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  PASS ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? ' → ' + extra : '')); }
};

const appDir = path.join(ROOT, 'js/app');
const files = fs.readdirSync(appDir).filter((f) => f.endsWith('.js'));
const writeHits = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(appDir, f), 'utf8');
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\/\//.test(line) || /^\s*\*/.test(line)) continue;
    if (/paymentVerified\s*:\s*true/.test(line) && /(setDoc|updateDoc|addDoc)/.test(line)) {
      writeHits.push(f + ':' + (i + 1));
    }
  }
}
ok('client does not write paymentVerified:true in the same statement as setDoc/updateDoc/addDoc', writeHits.length === 0, writeHits.join(', '));

const groups = read('js/app/69-chat-groups.js');
ok('group wallet never attempts a browser money write', groups.includes("lastErr = { code: 'server_required' }") && /browser NEVER moves money/i.test(groups));
ok('group pay path fails closed on hold', groups.includes("if (!holdRes || !holdRes.ok) return gcoWalletFail('hold_failed', holdRes)"));

const fn = read('functions/index.js');
ok('pesapalCheckout exists', fn.includes('exports.pesapalCheckout'));
ok('missing PesaPal keys are PAYMENTS_NOT_CONFIGURED', fn.includes('PAYMENTS_NOT_CONFIGURED: PESAPAL_CONSUMER_KEY'));
ok('live PesaPal host blocked outside production', fn.includes('PAYMENTS_LIVE_BLOCKED') && fn.includes('cybqa.pesapal.com'));
ok('orderWalletPay exists', fn.includes('exports.orderWalletPay'));
ok('escrowRelease exists', fn.includes('exports.escrowRelease'));

const paymentReturn = read('js/17-pesapal-return.js');
ok('payment intent is cleared only after fulfillment succeeds', /if \(completion\.ok\) \{\s*window\.skhPesaPalPendingClear\(\);/s.test(paymentReturn));
ok('verified payment with failed fulfillment is not labeled fully completed', /completionSucceeded \? 'Malipo Yamekamilika!' : 'Malipo Yamehakikiwa'/.test(paymentReturn));
ok('negotiation fulfillment failure is reported as incomplete', /completionOk = false/.test(paymentReturn));

const rules = read('firestore.rules');
ok('order create requires paymentVerified false', rules.includes("request.resource.data.get('paymentVerified', false) == false"));
ok('orderPaymentInfoOk refuses paid/verified upgrades', rules.includes('function orderPaymentInfoOk()') && rules.includes("request.resource.data.get('paymentVerified', false) == false"));
ok('walletBalance is unchanged on user updates', rules.includes("unchanged(['walletBalance'])"));
ok('wallet_ledger writes denied', /match \/wallet_ledger\/\{[^}]+\}[\s\S]{0,400}allow write:\s*if false/.test(rules));

const guards = read('tools/test_pesapal_guards.mjs');
ok('sandbox-only host check is in CI', guards.includes('https://cybqa.pesapal.com') && guards.includes('https://pay.pesapal.com/v3'));

console.log(`\nPAYMENT FAIL-CLOSED CONTRACT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
