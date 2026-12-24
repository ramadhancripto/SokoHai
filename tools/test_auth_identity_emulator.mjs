import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCredential,
  signOut,
  reload,
  updatePassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential
} from 'firebase/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import { initializeApp as initializeAdminApp } from '../functions/node_modules/firebase-admin/lib/esm/app/index.js';
import { getAuth as getAdminAuth } from '../functions/node_modules/firebase-admin/lib/esm/auth/index.js';

const PROJECT = 'demo-sokohai';
const AUTH_URL = 'http://127.0.0.1:9099';
const AUTH_PORT = 9099;
const FIRESTORE_PORT = 8085;
const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const PASSWORD = 'Test#2026pass';
const EMAIL_TO_GOOGLE = `email-google-${SUFFIX}@sokohai.test`;
const GOOGLE_TO_EMAIL = `google-email-${SUFFIX}@sokohai.test`;
const COLLISION_EMAIL = `collision-${SUFFIX}@sokohai.test`;

process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.GCLOUD_PROJECT = PROJECT;

const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'fake-api-key' }, `identity-client-${SUFFIX}`);
const auth = getAuth(clientApp);
connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
const db = getFirestore(clientApp);
connectFirestoreEmulator(db, '127.0.0.1', FIRESTORE_PORT);
const adminApp = initializeAdminApp({ projectId: PROJECT }, `identity-admin-${SUFFIX}`);
const adminAuth = getAdminAuth(adminApp);
const results = [];

function check(name, condition) {
  assert.equal(condition, true, name);
  results.push(name);
}

function createGoogleToken(email, sub) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    iss: 'https://accounts.google.com',
    aud: PROJECT,
    sub,
    email,
    email_verified: true,
    name: 'SokoHai Emulator User',
    iat: now,
    exp: now + 3600
  })}.emulator-signature`;
}

async function createEmailAccount(email) {
  const credential = await createUserWithEmailAndPassword(auth, email, PASSWORD);
  await adminAuth.updateUser(credential.user.uid, { emailVerified: true });
  await reload(credential.user);
  return credential.user;
}

async function createProfileAndOwnedProduct(user, id) {
  const profile = {
    uid: user.uid,
    email: user.email,
    fullName: 'Existing Emulator Profile',
    photoURL: 'https://example.test/profile.png',
    createdAt: '2025-01-02T03:04:05.000Z',
    walletBalance: 0,
    followers: [],
    following: []
  };
  await setDoc(doc(db, 'users', user.uid), profile);
  await setDoc(doc(db, 'products', id), {
    title: 'Identity emulator fixture',
    price: 1200,
    stock: 0,
    userId: user.uid,
    openingStockPending: true,
    reservedStock: 0,
    publicationStatus: 'published',
    status: 'active'
  });
  return profile;
}

try {
  const emailUser = await createEmailAccount(EMAIL_TO_GOOGLE);
  const originalUid = emailUser.uid;
  const productId = `identity-email-google-${SUFFIX}`;
  const originalProfile = await createProfileAndOwnedProduct(emailUser, productId);
  const googleCredential = GoogleAuthProvider.credential(
    createGoogleToken(EMAIL_TO_GOOGLE, `google-${SUFFIX}`)
  );

  let collisionCode = '';
  let googleSignInResult = null;
  try {
    googleSignInResult = await signInWithCredential(auth, googleCredential);
  } catch (error) {
    collisionCode = error.code || '';
  }

  if (googleSignInResult) {
    check('verified Google sign-in resolves to the existing canonical UID', googleSignInResult.user.uid === originalUid);
    check('verified Google sign-in retains password and Google providers', googleSignInResult.user.providerData.some((entry) => entry.providerId === 'password') && googleSignInResult.user.providerData.some((entry) => entry.providerId === 'google.com'));
  } else {
    check('email/password account collision is reported before linking', collisionCode === 'auth/account-exists-with-different-credential');
    check('collision leaves the password account signed in', auth.currentUser?.uid === originalUid);
    await linkWithCredential(auth.currentUser, googleCredential);
    check('email/password → Google link keeps the canonical UID', auth.currentUser.uid === originalUid);
    check('email/password → Google link retains both providers', auth.currentUser.providerData.some((entry) => entry.providerId === 'password') && auth.currentUser.providerData.some((entry) => entry.providerId === 'google.com'));
  }

  const linkedProfile = await getDoc(doc(db, 'users', originalUid));
  const linkedProduct = await getDoc(doc(db, 'products', productId));
  check('profile document remains keyed by canonical UID', linkedProfile.exists() && linkedProfile.data().uid === originalUid);
  check('existing profile fields remain unchanged after provider link', linkedProfile.data().fullName === originalProfile.fullName && linkedProfile.data().createdAt === originalProfile.createdAt && linkedProfile.data().photoURL === originalProfile.photoURL);
  check('existing product ownership reference remains unchanged after provider link', linkedProduct.exists() && linkedProduct.data().userId === originalUid);

  await signOut(auth);
  const passwordSession = await signInWithEmailAndPassword(auth, EMAIL_TO_GOOGLE, PASSWORD);
  check('password login after linking resolves to the original UID', passwordSession.user.uid === originalUid);
  await signOut(auth);
  const googleSession = await signInWithCredential(auth, googleCredential);
  check('Google login after linking resolves to the original UID', googleSession.user.uid === originalUid);
  const tokenBeforeRefresh = await googleSession.user.getIdTokenResult();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const refreshedIdToken = await googleSession.user.getIdToken(true);
  const tokenAfterRefresh = await googleSession.user.getIdTokenResult();
  check('forced ID token refresh returns a token', typeof refreshedIdToken === 'string' && refreshedIdToken.split('.').length === 3);
  check('forced ID token refresh advances token issue time', Date.parse(tokenAfterRefresh.issuedAtTime) > Date.parse(tokenBeforeRefresh.issuedAtTime));
  check('refreshed ID token remains bound to the canonical UID', tokenAfterRefresh.claims.sub === originalUid && auth.currentUser?.uid === originalUid);
  check('refreshed ID token remains valid for the existing profile', (await getDoc(doc(db, 'users', originalUid))).exists());

  const googleFirstToken = createGoogleToken(GOOGLE_TO_EMAIL, `google-first-${SUFFIX}`);
  const googleFirstCredential = GoogleAuthProvider.credential(googleFirstToken);
  const googleFirstSession = await signInWithCredential(auth, googleFirstCredential);
  const googleFirstUid = googleFirstSession.user.uid;
  await setDoc(doc(db, 'users', googleFirstUid), {
    uid: googleFirstUid,
    email: GOOGLE_TO_EMAIL,
    fullName: 'Google First Profile',
    createdAt: '2025-02-03T04:05:06.000Z',
    walletBalance: 0,
    followers: [],
    following: []
  });
  const passwordCredential = EmailAuthProvider.credential(GOOGLE_TO_EMAIL, PASSWORD);
  const googleFirstRecord = await adminAuth.getUser(googleFirstUid);
  console.log('GOOGLE-FIRST ACCOUNT', JSON.stringify({ uid: googleFirstRecord.uid, email: googleFirstRecord.email, emailVerified: googleFirstRecord.emailVerified, providers: googleFirstRecord.providerData.map((entry) => entry.providerId) }));
  let googleToPasswordMethod = 'linkWithCredential';
  try {
    await linkWithCredential(googleFirstSession.user, passwordCredential);
  } catch (error) {
    if (error.code !== 'auth/email-already-in-use') throw error;
    googleToPasswordMethod = 'updatePassword fallback after auth/email-already-in-use';
    await updatePassword(googleFirstSession.user, PASSWORD);
    await reload(googleFirstSession.user);
  }
  console.log('GOOGLE-FIRST PASSWORD METHOD', googleToPasswordMethod);
  check('Google → email/password link keeps the canonical UID', auth.currentUser.uid === googleFirstUid);
  check('Google → email/password link retains both providers', auth.currentUser.providerData.some((entry) => entry.providerId === 'google.com') && auth.currentUser.providerData.some((entry) => entry.providerId === 'password'));
  await signOut(auth);
  const linkedPasswordSession = await signInWithEmailAndPassword(auth, GOOGLE_TO_EMAIL, PASSWORD);
  check('password login after Google-first linking resolves to the original UID', linkedPasswordSession.user.uid === googleFirstUid);
  const googleFirstProfile = await getDoc(doc(db, 'users', googleFirstUid));
  check('Google-first profile persists at the canonical UID', googleFirstProfile.exists() && googleFirstProfile.data().fullName === 'Google First Profile');

  const otherUser = await createEmailAccount(COLLISION_EMAIL);
  let profileReadDenied = false;
  try {
    await getDoc(doc(db, 'users', originalUid));
  } catch (error) {
    profileReadDenied = error.code === 'permission-denied';
  }
  check('different authenticated UID cannot read private owner profile', profileReadDenied);
  const ownerProduct = await getDoc(doc(db, 'products', productId));
  check('public product retains its canonical owner UID', ownerProduct.exists() && ownerProduct.data().userId === originalUid && otherUser.uid !== originalUid);

  console.log(`AUTH IDENTITY EMULATOR: ${results.length} assertions passed`);
  for (const result of results) console.log(`PASS ${result}`);
} finally {
  await signOut(auth).catch(() => {});
  await deleteApp(clientApp).catch(() => {});
  await deleteApp(adminApp).catch(() => {});
}
