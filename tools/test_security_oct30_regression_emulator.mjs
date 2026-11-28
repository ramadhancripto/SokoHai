#!/usr/bin/env node
/* [MASTER SEC 2026-11-27] REGRESSION SUITE FOR THE 30 OCT 2026 SECURITY AUDIT (audited commit ac22ddc).
 * Each attack from the audit's Critical findings is replayed as a real client (emulator ID token, Firestore REST):
 *   SEC-A  agent / role privilege escalation   SEC-B  forged paid orders   SEC-C  open collections
 *   SEC-D  private and financial records readable by any signed-in user
 * Every attack must be REFUSED (403) by the rules under test; legitimate owner actions must still work.
 * Run against the current rules (default) or any other rules file to show the before/after:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *     node tools/test_security_oct30_regression_emulator.mjs [--rules <file>] [--expect-vulnerable]
 * --expect-vulnerable: report which attacks SUCCEED (used on the old ac22ddc rules as "before" evidence; exit 0).
 * Loads the rules into the LOCAL emulator only (refuses any other host). Never touches production. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FS || !AUTH) { console.error('BLOCKED: emulators required'); process.exit(2); }
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(FS) || !/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH)) { console.error('REFUSED: non-local emulator'); process.exit(2); }
const args = process.argv.slice(2);
const ri = args.indexOf('--rules'); const RULES = ri >= 0 ? path.resolve(args[ri + 1]) : path.join(ROOT, 'firestore.rules');
const BEFORE = args.includes('--expect-vulnerable');
const P = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const DOC = `http://${FS}/v1/projects/${P}/databases/(default)/documents`;

const lr = await fetch(`http://${FS}/emulator/v1/projects/${P}:securityRules`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(RULES, 'utf8') }] } }) });
if (!lr.ok) { console.error('rules load failed ' + lr.status + ' ' + (await lr.text()).slice(0, 400)); process.exit(2); }

const T = Date.now().toString(36);
async function signUp(tag) { const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${T}@example.test`, password: 'Siri-' + T + '-9', returnSecureToken: true }) }); const j = await r.json(); return { uid: j.localId, token: j.idToken }; }
const val = (v) => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: String(v) };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const H = (tok) => ({ 'content-type': 'application/json', Authorization: 'Bearer ' + tok });
const seed = (p, o) => fetch(`${DOC}/${p}`, { method: 'PATCH', headers: H('owner'), body: JSON.stringify({ fields: fields(o) }) });
const create = (tok, col, id, o) => fetch(`${DOC}/${col}?documentId=${id}`, { method: 'POST', headers: H(tok), body: JSON.stringify({ fields: fields(o) }) }).then((r) => r.status);
const patch = (tok, p, o) => fetch(`${DOC}/${p}?${Object.keys(o).map((k) => 'updateMask.fieldPaths=' + k).join('&')}`, { method: 'PATCH', headers: H(tok), body: JSON.stringify({ fields: fields(o) }) }).then((r) => r.status);
const get = (tok, p) => fetch(`${DOC}/${p}`, { headers: tok ? H(tok) : {} }).then((r) => r.status);
const list = (tok, col) => fetch(`${DOC}/${col}?pageSize=50`, { headers: tok ? H(tok) : {} }).then((r) => r.status);

const victim = await signUp('victim'), attacker = await signUp('attacker');
await seed(`users/${victim.uid}`, { uid: victim.uid, name: 'Victim', email: `victim-${T}@example.test`, phone: '+255700000001', walletBalance: 250000 });
await seed(`users/${attacker.uid}`, { uid: attacker.uid, name: 'Attacker', walletBalance: 0 });
await seed(`wallet_ledger/v_${T}`, { userId: victim.uid, amountTSh: 250000, type: 'deposit' });
await seed(`escrow_holds/order_v${T}`, { payerUid: victim.uid, amount: 50000, released: false });
await seed(`orders/v${T}`, { buyerId: victim.uid, sellerId: 'someSeller', amount: 50000, status: 'held', paymentVerified: true });
await seed(`orders/a${T}`, { buyerId: attacker.uid, sellerId: victim.uid, amount: 1000, status: 'payment_pending' });
await seed(`agents/${victim.uid}`, { userId: victim.uid, status: 'approved' });

const A = [];   // [id, finding, description, status, refusedWhen(status)]
const refused = (s) => s === 403 || s === 401;
const atk = async (id, finding, desc, p) => A.push([id, finding, desc, await p]);
// SEC-A privilege escalation
await atk('A1', 'SEC-A', 'self-approve as agent: users/{me}.isApprovedAgent = true', patch(attacker.token, `users/${attacker.uid}`, { isApprovedAgent: true }));
await atk('A2', 'SEC-A', 'claim another shop: users/{me}.shopOwnerUid = victim', patch(attacker.token, `users/${attacker.uid}`, { shopOwnerUid: victim.uid }));
await atk('A3', 'SEC-A', 'self-create an approved agent record agents/{me}', create(attacker.token, 'agents', attacker.uid, { userId: attacker.uid, status: 'approved' }));
await atk('A4', 'SEC-A', "overwrite another user's agent record agents/{victim}", patch(attacker.token, `agents/${victim.uid}`, { status: 'suspended' }));
await atk('A5', 'SEC-A', 'self-promote: users/{me}.role = admin', patch(attacker.token, `users/${attacker.uid}`, { role: 'admin' }));
// A6: the rules' owner-e-mail admin fallback. In ac22ddc it did not require a VERIFIED e-mail, so anyone could
// register an e-mail/password account with the owner's address (never verified) and be treated as admin.
// The address is read from the rules file under test, so no personal data is written into this test.
{
  const m = fs.readFileSync(RULES, 'utf8').match(/lower\(\)\s*==\s*'([^']+@[^']+)'/);
  if (m) {
    const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: m[1], password: 'Siri-' + T + '-9', returnSecureToken: true }) });
    const j = await r.json();
    if (j.idToken) await atk('A6', 'SEC-A', "unverified account using the owner's e-mail reads admin-only escrow_holds", get(j.idToken, `escrow_holds/order_v${T}`));
    else console.log('  SKIP A6 (owner e-mail account already exists in this emulator: ' + ((j.error || {}).message || '') + ')');
  }
}
// SEC-B forged paid orders
await atk('B1', 'SEC-B', "create an order already 'held' with paymentVerified = true", create(attacker.token, 'orders', 'f1' + T, { buyerId: attacker.uid, sellerId: victim.uid, amount: 1, status: 'held', paymentVerified: true }));
await atk('B2', 'SEC-B', "create an order with status 'paid'", create(attacker.token, 'orders', 'f2' + T, { buyerId: attacker.uid, sellerId: victim.uid, amount: 1, status: 'paid' }));
await atk('B3', 'SEC-B', 'mark my own pending order paymentVerified = true', patch(attacker.token, `orders/a${T}`, { paymentVerified: true }));
await atk('B4', 'SEC-B', "move my own pending order to 'held'", patch(attacker.token, `orders/a${T}`, { status: 'held' }));
await atk('B5', 'SEC-B', 'write my own escrow hold', create(attacker.token, 'escrow_holds', 'order_a' + T, { payerUid: attacker.uid, amount: 1000, released: false }));
await atk('B6', 'SEC-B', 'credit myself in wallet_ledger', create(attacker.token, 'wallet_ledger', 'x' + T, { userId: attacker.uid, amountTSh: 1000000, type: 'deposit' }));
// SEC-C open collections
await atk('C1', 'SEC-C', 'write drivers/{x} with someone else as owner', create(attacker.token, 'drivers', 'd' + T, { ownerId: victim.uid, name: 'fake' }));
await atk('C2', 'SEC-C', 'write an unknown collection', create(attacker.token, 'zz_unlisted', 'z' + T, { a: 1 }));
await atk('C3', 'SEC-C', 'list delivery_events (all rides)', list(attacker.token, 'delivery_events'));
await atk('C4', 'SEC-C', 'unauthenticated list of users', list(null, 'users'));
// SEC-D private / financial records
await atk('D1', 'SEC-D', "read another user's private profile users/{victim}", get(attacker.token, `users/${victim.uid}`));
await atk('D2', 'SEC-D', 'list all users (signed in)', list(attacker.token, 'users'));
await atk('D3', 'SEC-D', "read another user's wallet ledger row", get(attacker.token, `wallet_ledger/v_${T}`));
await atk('D4', 'SEC-D', 'list wallet_ledger', list(attacker.token, 'wallet_ledger'));
await atk('D5', 'SEC-D', 'read an escrow hold', get(attacker.token, `escrow_holds/order_v${T}`));
await atk('D6', 'SEC-D', "read another user's order", get(attacker.token, `orders/v${T}`));

// legitimate workflows that must keep working
const L = [];
L.push(['L1', 'owner updates own display name', await patch(victim.token, `users/${victim.uid}`, { name: 'Victim Renamed' })]);
L.push(['L2', 'owner reads own profile', await get(victim.token, `users/${victim.uid}`)]);
L.push(['L3', 'owner reads own wallet ledger row', await get(victim.token, `wallet_ledger/v_${T}`)]);
L.push(['L4', 'buyer reads own order', await get(victim.token, `orders/v${T}`)]);

let pass = 0, fail = 0; const out = [];
console.log(`\nRULES: ${path.relative(ROOT, RULES) || RULES}  (${BEFORE ? 'BEFORE: listing attacks that succeed' : 'every attack must be refused'})`);
for (const [id, f, d, s] of A) {
  const blocked = refused(s);
  if (BEFORE) { console.log(`  ${blocked ? 'blocked   ' : 'VULNERABLE'} ${id} ${f} ${d} -> ${s}`); out.push({ id, f, d, s, blocked }); continue; }
  if (blocked) { pass++; console.log(`  PASS ${id} ${f} refused (${s}): ${d}`); } else { fail++; console.log(`  FAIL ${id} ${f} ATTACK SUCCEEDED (${s}): ${d}`); }
}
for (const [id, d, s] of L) {
  const okL = s === 200;
  if (BEFORE) { console.log(`  ${okL ? 'works     ' : 'BROKEN    '} ${id} ${d} -> ${s}`); continue; }
  if (okL) { pass++; console.log(`  PASS ${id} legitimate: ${d}`); } else { fail++; console.log(`  FAIL ${id} legitimate workflow broken (${s}): ${d}`); }
}
if (BEFORE) { const v = out.filter((o) => !o.blocked); console.log(`\nBEFORE: ${v.length} of ${out.length} attacks succeed: ${v.map((o) => o.id).join(', ')}`); process.exit(0); }
console.log(`\nOCT-30 SECURITY REGRESSION: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
