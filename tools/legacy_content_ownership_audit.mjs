import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/* [IDENTITY-RECOVERY] Admin hupakiwa kwa ulegevu: --self-test na types safi
   hazipaswi kuvunjika wakati functions/node_modules bado haijawekwa. */
let admin = null;
function loadAdmin() {
  if (!admin) admin = require('../functions/node_modules/firebase-admin');
  return admin;
}
const argv = process.argv.slice(2);
const value = flag => {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : null;
};
const firestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const authEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
if (firestoreEmulator !== authEmulator) {
  console.error('BLOCKED: Auth and Firestore must both use emulators or both use the explicitly authorized project.');
  process.exit(2);
}
const emulator = firestoreEmulator && authEmulator;
const projectId = value('--project') || process.env.GCLOUD_PROJECT || (emulator ? 'demo-sokohai' : null);

const ownerSpecs = {
  products: { canonical: 'userId', aliases: ['sellerId', 'sellerUid', 'ownerUid', 'ownerId', 'uid'] },
  services: { canonical: 'userId', aliases: ['sellerId', 'sellerUid', 'ownerUid', 'ownerId', 'uid'] },
  drivers: { canonical: 'userId', aliases: ['ownerId', 'uid'] },
  transport_profiles: { canonical: 'userId', aliases: ['ownerId', 'uid'] },
  logistics_companies: { canonical: 'userId', aliases: ['ownerId', 'uid'] },
  businesses: { canonical: 'ownerUid', aliases: ['userId', 'ownerId', 'uid'] },
  stores: { canonical: 'ownerUid', aliases: ['userId', 'ownerId', 'uid'] },
  stories: { canonical: 'authorUid', aliases: [] }
};
const postOwnerFields = ['userId', 'authorUid', 'ownerUid', 'ownerId', 'sellerId', 'sellerUid', 'providerId', 'uid'];

function ownerCandidates(data, spec) {
  const candidates = [];
  for (const field of [spec.canonical, ...spec.aliases]) {
    const candidate = data?.[field];
    if (typeof candidate === 'string' && candidate.trim()) candidates.push({ field, uid: candidate.trim() });
  }
  return candidates;
}

function visibilityFlags(data) {
  const status = String(data?.status || '').toLowerCase();
  const publicationStatus = String(data?.publicationStatus || '').toLowerCase();
  const moderationStatus = String(data?.moderationStatus || '').toLowerCase();
  const availabilityStatus = String(data?.availabilityStatus || '').toLowerCase();
  return {
    archived: Boolean(data?.archivedAt) || status === 'archived' || publicationStatus === 'archived',
    hidden: data?.adminHidden === true || status === 'hidden' || publicationStatus === 'hidden' || availabilityStatus === 'hidden',
    suspended: status === 'suspended' || moderationStatus === 'suspended',
    deleted: data?.permanentlyDeleted === true || Boolean(data?.deletedAt) || status === 'deleted' || publicationStatus === 'deleted',
    moderationRemoved: moderationStatus === 'removed'
  };
}

function summarizeOwnedRecords(docs, authUids, spec) {
  const summary = {
    total: docs.length,
    recordsWithValidOwnerUid: 0,
    recordsWithLegacyOwnerIdentifiers: 0,
    recordsWithEmailIdentifier: 0,
    recordsMissingCanonicalOwner: 0,
    conflictingOwnership: 0,
    unresolvedOwnership: 0,
    visibility: { archived: 0, hidden: 0, suspended: 0, deleted: 0, moderationRemoved: 0 }
  };
  for (const doc of docs) {
    const data = doc.data || {};
    const candidates = ownerCandidates(data, spec);
    const distinctUids = new Set(candidates.map(candidate => candidate.uid));
    const canonical = typeof data[spec.canonical] === 'string' ? data[spec.canonical].trim() : '';
    const validSingleOwner = distinctUids.size === 1 && authUids.has([...distinctUids][0]);
    if (validSingleOwner) summary.recordsWithValidOwnerUid++;
    else summary.unresolvedOwnership++;
    if (candidates.some(candidate => candidate.field !== spec.canonical)) summary.recordsWithLegacyOwnerIdentifiers++;
    /* [IDENTITY-RECOVERY] Email kwenye rekodi SI ushahidi wa umiliki — tunahesabu
       tu ili ziende review/reconciliation ya makini (verified-email tu). */
    if (['userEmail', 'sellerEmail', 'ownerEmail'].some(field => typeof data[field] === 'string' && data[field].trim())) summary.recordsWithEmailIdentifier++;
    if (!canonical) summary.recordsMissingCanonicalOwner++;
    if (distinctUids.size > 1) summary.conflictingOwnership++;
    const flags = visibilityFlags(data);
    for (const key of Object.keys(summary.visibility)) if (flags[key]) summary.visibility[key]++;
  }
  return summary;
}

function summarizePosts(docs) {
  const ownerFieldPresence = Object.fromEntries(postOwnerFields.map(field => [field, 0]));
  for (const doc of docs) {
    const data = doc.data || {};
    for (const field of postOwnerFields) {
      if (typeof data[field] === 'string' && data[field].trim()) ownerFieldPresence[field]++;
    }
  }
  return {
    total: docs.length,
    ownershipSchema: 'unverified; field-presence counts only; no owner is inferred or reconciled',
    ownerFieldPresence
  };
}

function summarizeStories(docs, authUids, now = Date.now()) {
  const summary = summarizeOwnedRecords(docs, authUids, ownerSpecs.stories);
  summary.lifecycle = { active: 0, public: 0, followersOnly: 0, expired: 0 };
  for (const doc of docs) {
    const data = doc.data || {};
    if (data.status === 'active') summary.lifecycle.active++;
    if (data.visibility === 'public') summary.lifecycle.public++;
    if (data.visibility === 'followers') summary.lifecycle.followersOnly++;
    const expiresAtMs = Number(data.expiresAtMs);
    if (Number.isFinite(expiresAtMs) && expiresAtMs <= now) summary.lifecycle.expired++;
  }
  return summary;
}

function assert(condition, message) {
  if (!condition) throw new Error(`SELF-TEST FAILED: ${message}`);
}

if (argv.includes('--self-test')) {
  const authUids = new Set(['uid-a', 'uid-b']);
  const result = summarizeOwnedRecords([
    { data: { userId: 'uid-a', sellerId: 'uid-a', status: 'published' } },
    { data: { userId: 'uid-a', sellerId: 'uid-b', adminHidden: true } },
    { data: { sellerId: 'uid-b', status: 'archived', ownerEmail: ' LEGACY@Example.com ' } },
    { data: { userId: 'unknown-uid', permanentlyDeleted: true } },
    { data: {} }
  ], authUids, ownerSpecs.products);
  assert(result.total === 5, 'counts all records');
  assert(result.recordsWithValidOwnerUid === 2, 'accepts one verified UID and identical aliases');
  assert(result.recordsWithLegacyOwnerIdentifiers === 3, 'counts noncanonical owner identifiers');
  assert(result.recordsWithEmailIdentifier === 1, 'counts legacy e-mail identifiers without treating them as ownership');
  assert(result.recordsMissingCanonicalOwner === 2, 'counts missing canonical owner fields');
  assert(result.conflictingOwnership === 1, 'detects conflicting owner fields');
  assert(result.unresolvedOwnership === 3, 'does not infer unresolved ownership');
  assert(result.visibility.hidden === 1 && result.visibility.archived === 1 && result.visibility.deleted === 1, 'counts visibility and lifecycle flags');
  const posts = summarizePosts([{ data: { authorUid: 'uid-a', userId: 'uid-b' } }, { data: {} }]);
  assert(posts.total === 2 && posts.ownerFieldPresence.authorUid === 1 && posts.ownerFieldPresence.userId === 1, 'reports post field presence without assigning ownership');
  const stories = summarizeStories([
    { data: { authorUid: 'uid-a', status: 'active', visibility: 'public', expiresAtMs: 2000 } },
    { data: { authorUid: 'uid-b', status: 'active', visibility: 'followers', expiresAtMs: 500 } },
    { data: { status: 'removed', expiresAtMs: 500 } }
  ], authUids, 1000);
  assert(stories.total === 3 && stories.recordsWithValidOwnerUid === 2 && stories.unresolvedOwnership === 1, 'uses the verified stories authorUid ownership field');
  assert(stories.lifecycle.active === 2 && stories.lifecycle.public === 1 && stories.lifecycle.followersOnly === 1 && stories.lifecycle.expired === 2, 'counts story lifecycle and visibility without changing records');
  console.log('LEGACY CONTENT OWNERSHIP AUDIT: self-test passed');
  process.exit(0);
}

if (!emulator && (!argv.includes('--allow-production-read') || !value('--project'))) {
  console.error('BLOCKED: use an emulator or explicitly pass --allow-production-read --project <id>.');
  process.exit(2);
}
if (!projectId) {
  console.error('BLOCKED: Firebase project ID is unavailable.');
  process.exit(2);
}

loadAdmin();
const firestore = admin.firestore;
const denyWrite = method => function () { throw new Error(`READ-ONLY AUDIT: Firestore write refused (${method})`); };
for (const [type, methods] of [
  [firestore.DocumentReference, ['set', 'create', 'update', 'delete']],
  [firestore.CollectionReference, ['add']],
  [firestore.WriteBatch, ['set', 'create', 'update', 'delete', 'commit']],
  [firestore.Firestore, ['runTransaction', 'bulkWriter', 'batch', 'recursiveDelete']]
]) {
  for (const method of methods) {
    if (type?.prototype?.[method]) type.prototype[method] = denyWrite(`${type.name}.${method}`);
  }
}

admin.initializeApp({ projectId });
const db = admin.firestore();
const auth = admin.auth();
const [profilesSnapshot, authUsers, collectionSnapshots, postSnapshot, postGroupSnapshot] = await Promise.all([
  db.collection('users').select('uid').get(),
  (async () => {
    const users = [];
    let pageToken;
    do {
      const page = await auth.listUsers(1000, pageToken);
      users.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);
    return users;
  })(),
  Promise.all(Object.entries(ownerSpecs).map(async ([collection, spec]) => [collection, await db.collection(collection).select(...new Set([
    spec.canonical,
    ...spec.aliases,
    'status',
    'publicationStatus',
    'availabilityStatus',
    'moderationStatus',
    'adminHidden',
    'archivedAt',
    'permanentlyDeleted',
    'deletedAt',
    ...(collection === 'stories' ? ['visibility', 'expiresAtMs'] : [])
  ])).get()])),
  db.collection('posts').select(...postOwnerFields).get(),
  db.collectionGroup('posts').select(...postOwnerFields).get()
]);
const authUids = new Set(authUsers.map(user => user.uid));
const profileIds = new Set(profilesSnapshot.docs.map(profile => profile.id));
const profileSummary = { total: profilesSnapshot.size, matchingAuthUidAndDocumentId: 0, uidFieldMissing: 0, uidFieldMismatch: 0, profilesWithoutAuthAccount: 0, authAccountsWithoutProfile: 0 };
for (const profile of profilesSnapshot.docs) {
  const data = profile.data() || {};
  if (!authUids.has(profile.id)) profileSummary.profilesWithoutAuthAccount++;
  else if (data.uid && data.uid !== profile.id) profileSummary.uidFieldMismatch++;
  else profileSummary.matchingAuthUidAndDocumentId++;
  if (!data.uid) profileSummary.uidFieldMissing++;
}
profileSummary.authAccountsWithoutProfile = [...authUids].filter(uid => !profileIds.has(uid)).length;
const content = Object.fromEntries(collectionSnapshots.map(([collection, snapshot]) => [
  collection,
  collection === 'stories'
    ? summarizeStories(snapshot.docs.map(doc => ({ id: doc.id, data: doc.data() })), authUids)
    : summarizeOwnedRecords(snapshot.docs.map(doc => ({ id: doc.id, data: doc.data() })), authUids, ownerSpecs[collection])
]));
const normalizedEmails = new Map();
for (const user of authUsers) {
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (email) normalizedEmails.set(email, (normalizedEmails.get(email) || 0) + 1);
}
const duplicateEmailUidGroups = [...normalizedEmails.values()].filter(count => count > 1).length;
const report = {
  target: emulator ? 'firebase-emulator' : `firebase-project:${value('--project')}`,
  readOnly: true,
  generatedAt: new Date().toISOString(),
  auth: { users: authUsers.length, duplicateNormalizedEmailUidGroups: duplicateEmailUidGroups },
  profiles: profileSummary,
  content,
  posts: {
    topLevelCollection: summarizePosts(postSnapshot.docs.map(doc => ({ id: doc.id, data: doc.data() }))),
    allCollectionsNamedPosts: summarizePosts(postGroupSnapshot.docs.map(doc => ({ id: doc.id, data: doc.data() })))
  }
};
const output = JSON.stringify(report, null, 2);
if (value('--report')) fs.writeFileSync(value('--report'), output, { flag: 'wx' });
console.log(output);
