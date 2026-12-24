#!/usr/bin/env node
/* [MASTER OD-12 2026-11-27] Admin-portal "support" role vs support_requests — desired behaviour, run against any rules file:
 *   support (custom claim role:'support') may READ (get + list<=50) support requests; may NOT write, triage or delete;
 *   may NOT read orders / wallet_ledger / users; an ordinary user still reads only their own request; admin unchanged.
 *   node tools/test_support_role_rules_emulator.mjs [--rules <file>]     (default: ./firestore.rules)
 * On the current rules the READ checks fail (the defect behind OD-12); on the proposed OD-12 rules everything passes.
 * Local emulator only (refuses any other host). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!FS) { console.error('BLOCKED: emulator required'); process.exit(2); }
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(FS)) { console.error('REFUSED: non-local emulator'); process.exit(2); }
const a = process.argv.slice(2), ri = a.indexOf('--rules');
const RULES = ri >= 0 ? path.resolve(a[ri + 1]) : path.join(ROOT, 'firestore.rules');
const P = process.env.GCLOUD_PROJECT || 'demo-sokohai', DOC = `http://${FS}/v1/projects/${P}/databases/(default)/documents`;
const lr = await fetch(`http://${FS}/emulator/v1/projects/${P}:securityRules`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(RULES, 'utf8') }] } }) });
if (!lr.ok) { console.error('rules load failed ' + lr.status); process.exit(2); }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (uid, claims) => { const n = Math.floor(Date.now() / 1000); return b64({ alg: 'none' }) + '.' + b64(Object.assign({ iss: 'https://securetoken.google.com/' + P, aud: P, auth_time: n, user_id: uid, sub: uid, iat: n, exp: n + 3600, email: uid + '@u.test', email_verified: true, firebase: { sign_in_provider: 'password' } }, claims || {})) + '.'; };
const H = (t) => ({ 'content-type': 'application/json', Authorization: 'Bearer ' + t });
const f = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) }])) });
const T = Date.now().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '');
const RID = 'SR-OD12' + T;
await fetch(`${DOC}/support_requests/${RID}`, { method: 'PATCH', headers: H('owner'), body: JSON.stringify(f({ reference: RID, uid: 'requester', category: 'privacy', subject: 'Futa akaunti yangu', description: 'Naomba data yangu ifutwe kabisa tafadhali.', relatedRef: '', status: 'open', createdAt: new Date().toISOString(), appVersion: '', page: '/' })) });
await fetch(`${DOC}/orders/od12${T}`, { method: 'PATCH', headers: H('owner'), body: JSON.stringify(f({ buyerId: 'requester', sellerId: 's', amount: 1000, status: 'held' })) });
const SUP = jwt('sup1', { role: 'support' }), USER = jwt('requester'), OTHER = jwt('someone'), ADM = jwt('adm1', { admin: true });
const FINANCE = jwt('fin1', { admin: true, role: 'financeAdmin' });
const get = (t, p) => fetch(`${DOC}/${p}`, { headers: H(t) }).then((r) => r.status);
const list = (t, col) => fetch(`${DOC}:runQuery`, { method: 'POST', headers: H(t), body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], limit: 20 } }) }).then((r) => r.status);
const patch = (t, p, o) => fetch(`${DOC}/${p}?${Object.keys(o).map((k) => 'updateMask.fieldPaths=' + k).join('&')}`, { method: 'PATCH', headers: H(t), body: JSON.stringify(f(o)) }).then((r) => r.status);
let pass = 0, fail = 0;
const ok = (c, m, s) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m + ' -> ' + s); } };
console.log('\nRULES: ' + (path.relative(ROOT, RULES) || RULES));
let s;
s = await get(SUP, `support_requests/${RID}`); ok(s === 200, 'support reads one support request', s);
s = await list(SUP, 'support_requests'); ok(s === 200, 'support lists support requests (limit 20)', s);
s = await patch(SUP, `support_requests/${RID}`, { status: 'resolved', adminReply: 'x', handledBy: 'sup1', updatedAt: 'now' }); ok(s === 403, 'support cannot triage/reply (admin only)', s);
s = await fetch(`${DOC}/support_requests/${RID}`, { method: 'DELETE', headers: H(SUP) }).then((r) => r.status); ok(s === 403, 'support cannot delete', s);
s = await get(SUP, `orders/od12${T}`); ok(s === 403, 'support cannot read orders', s);
s = await list(SUP, 'wallet_ledger'); ok(s === 403, 'support cannot list wallet_ledger', s);
s = await list(SUP, 'users'); ok(s === 403, 'support cannot list users', s);
s = await get(USER, `support_requests/${RID}`); ok(s === 200, 'requester still reads own request', s);
s = await get(OTHER, `support_requests/${RID}`); ok(s === 403, 'another user still cannot read it', s);
s = await list(OTHER, 'support_requests'); ok(s === 403, 'another user cannot list all requests', s);
s = await get(ADM, `support_requests/${RID}`); ok(s === 200, 'admin unchanged', s);
s = await get(FINANCE, `support_requests/${RID}`); ok(s === 403, 'financeAdmin claim cannot inherit general admin reads', s);
s = await list(FINANCE, 'users'); ok(s === 403, 'financeAdmin claim cannot list users', s);
console.log(`\nSUPPORT ROLE RULES: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
