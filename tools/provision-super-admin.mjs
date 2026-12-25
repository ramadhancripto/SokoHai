#!/usr/bin/env node
/* [ADMIN PROVISIONING 2026-12-24] One-time Super Admin bootstrap for the project OWNER.
 *
 * Purpose: grant `superAdmin` custom claims to the owner's EXISTING, e-mail-verified
 * Firebase Auth account, exactly once. After that the bootstrap is CLOSED: this script
 * refuses to run while any account already holds the superAdmin claim (use the portal's
 * adminSetRole — Super Admin + MFA — for every later role change).
 *
 * Safety rules (by design — do not weaken):
 *  - The owner's e-mail is taken from the command line / environment ONLY. Nothing is
 *    hard-coded in this repo, and no address is ever taken from the browser.
 *  - The target Auth user must exist and have a VERIFIED e-mail, or the script stops.
 *  - It only writes through the Firebase Admin SDK using the operator's own credentials
 *    (Application Default Credentials / GOOGLE_APPLICATION_CREDENTIALS) — never embed
 *    keys in this file or in Git.
 *  - Unrelated custom claims on the account are preserved; refresh tokens are revoked
 *    so the new claims take effect on the next sign-in.
 *  - Every successful bootstrap writes an append-only `admin_audit_log` record
 *    (action SUPER_ADMIN_BOOTSTRAPPED) with actor "operator-script".
 *
 * Usage (run from the repo root, on a machine WITH operator credentials):
 *   node tools/provision-super-admin.mjs --email owner@example.com            # bootstrap
 *   node tools/provision-super-admin.mjs --email owner@example.com --dry-run  # report only, writes nothing
 *   node tools/provision-super-admin.mjs --email owner@example.com --allow-existing
 *       # ONLY to replace a lost Super Admin; prints a warning and is audited the same way.
 *   node tools/provision-super-admin.mjs --project <project-id> ...           # non-default project
 *
 * Emulator mode (tests): with FIREBASE_AUTH_EMULATOR_HOST / FIRESTORE_EMULATOR_HOST set,
 * the script targets the emulators (GCLOUD_PROJECT defaults to demo-sokohai).
 *
 * Exit codes: 0 ok · 2 target/argument problem (nothing written) · 3 bootstrap closed
 * (a Super Admin already exists and --allow-existing was not given; nothing written).
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Usage: node tools/provision-super-admin.mjs --email <owner-verified-email> [--dry-run] [--allow-existing] [--project <id>]';

export function normalizeEmail(v) {
  return String(v || '').trim().toLowerCase();
}

export function parseArgs(argv) {
  const out = { email: '', dryRun: false, allowExisting: false, project: '', help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--allow-existing') out.allowExisting = true;
    else if (a === '--email') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--email inahitaji thamani. ' + USAGE);
      out.email = normalizeEmail(v);
    } else if (a === '--project') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--project inahitaji thamani. ' + USAGE);
      out.project = String(v).trim();
    } else {
      throw new Error('Arg isiyojulikana: ' + a + '. ' + USAGE);
    }
  }
  if (!out.help) {
    if (!out.email) throw new Error('Option --email inahitajika (barua pepe ya mmiliki iliyothibitishwa kwenye Firebase Auth). ' + USAGE);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new Error('Barua pepe si sahihi: ' + out.email);
  }
  return out;
}

/* Pure decision — unit-testable without any Firebase project. */
export function assessBootstrap({ existingSuperAdminUids, targetUid, allowExisting, dryRun }) {
  const existing = Array.isArray(existingSuperAdminUids) ? existingSuperAdminUids : [];
  const targetAlready = !!targetUid && existing.includes(targetUid);
  if (existing.length && !targetAlready && !allowExisting) {
    return {
      action: 'refuse', targetAlready,
      reason: 'Bootstrap imefungwa: tayari kuna akaunti ' + existing.length +
        ' zenye cheo cha Super Admin. Badilisha majukumu kupitia portal (adminSetRole, Super Admin + MFA).',
    };
  }
  const reasons = [];
  if (targetAlready) reasons.push('Akaunti lengwa tayari ina Super Admin; script itahakikisha tena claims (idempotent).');
  else if (existing.length && allowExisting) reasons.push('ONGEZO: --allow-existing imetumika kubadilisha Super Admin aliyepotea.');
  if (dryRun) reasons.push('DRY RUN: hakuna kitakachandikwa.');
  return { action: 'proceed', targetAlready, reason: reasons.join(' ') || 'Hakuna Super Admin aliyepo — bootstrap ya mara moja itaendelea.' };
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); }
  catch (e) { console.error('KOSA: ' + e.message); process.exit(2); }
  if (args.help) { console.log(USAGE); process.exit(0); }

  const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
  const admin = require('firebase-admin');
  const projectId = args.project || process.env.GCLOUD_PROJECT ||
    (process.env.FIREBASE_AUTH_EMULATOR_HOST ? 'demo-sokohai' : '');
  if (!admin.apps.length) admin.initializeApp(projectId ? { projectId } : undefined);
  const auth = admin.auth();
  const db = admin.firestore();

  // 1) Target must already exist and be e-mail verified. This script never creates accounts.
  let user;
  try { user = await auth.getUserByEmail(args.email); }
  catch (e) {
    console.error('IMESIMAMA: hakuna mtumiaji wa Firebase Auth mwenye barua pepe hii. Kwanza tengeneza akaunti ya mmiliki (sign-up ya kawaida) na uthibitishe barua pepe, kisha endesha tena. (' + (e && e.code) + ')');
    process.exit(2);
  }
  if (user.emailVerified !== true) {
    console.error('IMESIMAMA: barua pepe ya akaunti hii haijathibitishwa kwenye Firebase Auth. Thibitisha kwanza (link ya uthibitisho), kisha endesha tena.');
    process.exit(2);
  }

  // 2) One-time guard: refuse while another Super Admin exists (unless explicitly overriding).
  const existing = [];
  let pageToken;
  let pages = 0;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const u of page.users) {
      const c = u.customClaims || {};
      if (c.superAdmin === true || c.role === 'superAdmin') existing.push(u.uid);
    }
    pageToken = page.pageToken;
    if (++pages > 20) { console.error('IMESIMAMA: watumiaji wengi sana — tumia portal/badili mradi.'); process.exit(2); }
  } while (pageToken);

  const decision = assessBootstrap({
    existingSuperAdminUids: existing, targetUid: user.uid,
    allowExisting: args.allowExisting, dryRun: args.dryRun,
  });
  console.log('Lengo: uid=' + user.uid + ' (barua pepe iliyothibitishwa)');
  console.log('Super Admin waliopo: ' + existing.length + (existing.length ? ' [' + existing.map((u) => u.slice(0, 8) + '…').join(', ') + ']' : ''));
  console.log('Uamuzi: ' + decision.action.toUpperCase() + ' — ' + decision.reason);
  if (decision.action === 'refuse') process.exit(3);

  const claims = Object.assign({}, user.customClaims || {}, { admin: true, superAdmin: true, role: 'superAdmin' });
  if (args.dryRun) {
    console.log('DRY RUN: claims zingezowekwa: ' + JSON.stringify(claims) + ' — hakuna kilichobadilishwa.');
    process.exit(0);
  }

  // 3) Write claims (server-side, Admin SDK), revoke sessions, audit append-only.
  await auth.setCustomUserClaims(user.uid, claims);
  await auth.revokeRefreshTokens(user.uid);
  // Append-only: a fresh document per bootstrap (never overwrite an earlier record).
  await db.collection('admin_audit_log').doc('bootstrap_superadmin_' + user.uid + '_' + Date.now().toString(36)).set({
    action: 'SUPER_ADMIN_BOOTSTRAPPED',
    actorUid: 'operator-script', actorRole: 'bootstrap', via: 'tools/provision-super-admin.mjs',
    target: { kind: 'user', uid: user.uid },
    reason: 'One-time owner Super Admin bootstrap (operator credentials; verified e-mail).',
    createdAt: new Date().toISOString(),
  });
  const after = await auth.getUser(user.uid);
  const ac = after.customClaims || {};
  console.log('Uhakiki baada ya kuandika: superAdmin=' + (ac.superAdmin === true) + ' admin=' + (ac.admin === true) + ' role=' + (ac.role || '—'));
  if (ac.superAdmin !== true || ac.role !== 'superAdmin') {
    console.error('IMESIMAMA: claims hazikuthibitika baada ya kuandika — angalia na usirudie bila sababu.');
    process.exit(2);
  }
  console.log('SUPER_ADMIN_BOOTSTRAPPED: uid=' + user.uid + ' sasa ana claims superAdmin+admin (role=superAdmin).');
  console.log('Hatua zinazofuata: 1) Ingia https://admin.sokohai.com na usajili TOTP MFA (portal italazimisha).');
  console.log('2) Thibitisha dashboard inaonyesha "Super Admin". 3) Baada ya claims kuthibitika kwenye sign-in mpya, unaweza kuondoa barua pepe hii kwenye SUPER_ADMIN_EMAILS (env) — claims tayari zinatosha, na bootstrap itabaki imefungwa.');
  process.exit(0);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) main().catch((e) => { console.error('KOSA: ' + (e && e.message || e)); process.exit(2); });
