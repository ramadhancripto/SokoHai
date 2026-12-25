#!/usr/bin/env node
/* [ADMIN PROVISIONING 2026-12-24] Pure-logic tests for tools/provision-super-admin.mjs —
 * argument parsing + the one-time bootstrap decision. No Firebase project needed.
 * Run: node tools/test_super_admin_provisioning_logic.mjs */
import { parseArgs, assessBootstrap, normalizeEmail } from './provision-super-admin.mjs';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  PASS ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); }
}
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); };
const ok = (c, m) => { if (!c) throw new Error(m); };
const throws = (fn, m) => { let t = false; try { fn(); } catch (e) { t = true; } if (!t) throw new Error(m || 'expected throw'); };

test('normalizeEmail trims and lowercases', () => eq(normalizeEmail('  Owner@Example.COM '), 'owner@example.com'));
test('--help parses without an email', () => eq(parseArgs(['--help']).help, true));
test('missing --email is refused', () => throws(() => parseArgs([]), 'missing email accepted'));
test('--email without a value is refused (next flag is not swallowed)', () => throws(() => parseArgs(['--email', '--dry-run']), 'flag swallowed as value'));
test('malformed email is refused', () => throws(() => parseArgs(['--email', 'si-barua-pepe']), 'bad email accepted'));
test('unknown argument is refused', () => throws(() => parseArgs(['--email', 'a@b.co', '--roho']), 'unknown arg accepted'));
test('full valid parse with flags', () => {
  eq(parseArgs(['--email', 'OWNER@X.CO', '--dry-run', '--allow-existing', '--project', 'demo-x']),
    { email: 'owner@x.co', dryRun: true, allowExisting: true, project: 'demo-x', help: false });
});

test('no existing Super Admin -> proceed (first bootstrap)', () => {
  const d = assessBootstrap({ existingSuperAdminUids: [], targetUid: 'u1', allowExisting: false, dryRun: false });
  eq(d.action, 'proceed'); eq(d.targetAlready, false);
});
test('another Super Admin exists -> refuse (bootstrap closed)', () => {
  const d = assessBootstrap({ existingSuperAdminUids: ['other'], targetUid: 'u1', allowExisting: false, dryRun: false });
  eq(d.action, 'refuse'); ok(/imefungwa/.test(d.reason), 'reason explains closure');
});
test('--allow-existing overrides the closure (lost-admin replacement)', () => {
  const d = assessBootstrap({ existingSuperAdminUids: ['other'], targetUid: 'u1', allowExisting: true, dryRun: false });
  eq(d.action, 'proceed'); ok(/allow-existing/.test(d.reason), 'override is explicit in reason');
});
test('target already Super Admin -> proceed idempotently, even without the override', () => {
  const d = assessBootstrap({ existingSuperAdminUids: ['u1', 'other'], targetUid: 'u1', allowExisting: false, dryRun: false });
  eq(d.action, 'proceed'); eq(d.targetAlready, true);
});
test('dry-run still reports the decision honestly', () => {
  eq(assessBootstrap({ existingSuperAdminUids: [], targetUid: 'u1', dryRun: true }).action, 'proceed');
  eq(assessBootstrap({ existingSuperAdminUids: ['x'], targetUid: 'u1', dryRun: true }).action, 'refuse');
});

console.log('\nSUPER ADMIN PROVISIONING LOGIC: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
