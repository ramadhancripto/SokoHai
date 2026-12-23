import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFirebaseProfilePatch,
  canCompleteGoogleLink,
  canLinkPasswordToGoogle,
  normalizeAuthEmail
} from '../shared/auth-identity-core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const authSource = fs.readFileSync(path.join(root, 'js/app/08-app-state.js'), 'utf8');
const bootstrapSource = fs.readFileSync(path.join(root, 'js/app/00-bootstrap.js'), 'utf8');

const googleUser = {
  uid: 'canonical-google-uid',
  email: ' Buyer@Example.com ',
  emailVerified: true,
  displayName: 'Provider Name',
  photoURL: 'https://example.test/provider.png',
  providerData: [{ providerId: 'google.com' }]
};
const passwordUser = {
  uid: 'canonical-password-uid',
  email: 'buyer@example.com',
  emailVerified: true,
  providerData: [{ providerId: 'password' }]
};

assert.equal(normalizeAuthEmail('  BUYER@Example.com  '), 'buyer@example.com');
assert.equal(normalizeAuthEmail(null), '');
assert.equal(canLinkPasswordToGoogle(googleUser, 'buyer@example.com'), true);
assert.equal(canLinkPasswordToGoogle({ ...googleUser, emailVerified: false }, 'buyer@example.com'), false);
assert.equal(canLinkPasswordToGoogle(googleUser, 'other@example.com'), false);
assert.equal(canLinkPasswordToGoogle({ ...googleUser, providerData: [{ providerId: 'password' }] }, 'buyer@example.com'), false);
assert.equal(canCompleteGoogleLink(passwordUser, ' BUYER@example.com '), true);
assert.equal(canCompleteGoogleLink({ ...passwordUser, emailVerified: false }, 'buyer@example.com'), false);
assert.equal(canCompleteGoogleLink(passwordUser, 'other@example.com'), false);
assert.equal(canCompleteGoogleLink({ ...passwordUser, providerData: [{ providerId: 'google.com' }] }, 'buyer@example.com'), false);

const preservedPatch = buildFirebaseProfilePatch(googleUser, {
  uid: googleUser.uid,
  fullName: 'Existing Account Name',
  photoUrl: 'https://example.test/legacy.png',
  walletBalance: 8250,
  createdAt: 'existing-date'
});
assert.deepEqual(preservedPatch, {
  uid: googleUser.uid,
  email: 'buyer@example.com',
  photoURL: 'https://example.test/legacy.png'
});
assert.equal('fullName' in preservedPatch, false);
assert.equal('walletBalance' in preservedPatch, false);
assert.equal('createdAt' in preservedPatch, false);

const newProfilePatch = buildFirebaseProfilePatch(googleUser, {});
assert.equal(newProfilePatch.uid, googleUser.uid);
assert.equal(newProfilePatch.email, 'buyer@example.com');
assert.equal(newProfilePatch.fullName, 'Provider Name');
assert.equal(newProfilePatch.photoURL, googleUser.photoURL);
assert.throws(() => buildFirebaseProfilePatch(googleUser, { uid: 'different-uid' }), /does not match/);

assert.match(bootstrapSource, /EmailAuthProvider, linkWithCredential/);
assert.match(bootstrapSource, /skh\.linkWithCredential = linkWithCredential/);
assert.match(bootstrapSource, /skh\.updatePassword = updatePassword/);
assert.match(authSource, /canCompleteGoogleLink\(cred\.user, pendingGoogleLink\.email\)/);
assert.match(authSource, /canLinkPasswordToGoogle\(currentUser, e\)/);
assert.match(authSource, /linkError\?\.code !== 'auth\/email-already-in-use'/);
assert.match(authSource, /await skh\.updatePassword\(currentUser, p\)/);
assert.match(authSource, /provider\.providerId === 'password'/);
assert.match(authSource, /GoogleAuthProvider\.credentialFromError\(error\)/);
assert.match(authSource, /normalizeAuthEmail\(document\.getElementById\('signupEmail'\)\?\.value\)/);

console.log('AUTH IDENTITY LINKING: 29 assertions passed');
