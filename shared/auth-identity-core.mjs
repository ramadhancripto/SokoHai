export function normalizeAuthEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function providerIds(user) {
  return Array.isArray(user?.providerData)
    ? user.providerData.map((provider) => provider?.providerId).filter((providerId) => typeof providerId === 'string')
    : [];
}

function verifiedEmailMatches(user, email) {
  const normalizedEmail = normalizeAuthEmail(email);
  return Boolean(
    user &&
    user.emailVerified === true &&
    normalizedEmail &&
    normalizeAuthEmail(user.email) === normalizedEmail
  );
}

export function canLinkPasswordToGoogle(user, email) {
  const providers = providerIds(user);
  return verifiedEmailMatches(user, email) && providers.includes('google.com') && !providers.includes('password');
}

export function canCompleteGoogleLink(user, email) {
  const providers = providerIds(user);
  return verifiedEmailMatches(user, email) && providers.includes('password') && !providers.includes('google.com');
}

export function buildFirebaseProfilePatch(user, profile = {}) {
  const uid = typeof user?.uid === 'string' ? user.uid.trim() : '';
  if (!uid) throw new TypeError('Firebase user UID is required');
  if (typeof profile?.uid === 'string' && profile.uid && profile.uid !== uid) {
    throw new Error('Profile UID does not match the authenticated Firebase UID');
  }

  const patch = { uid };
  const email = normalizeAuthEmail(user.email);
  if (email) patch.email = email;

  const currentName = typeof profile?.fullName === 'string' ? profile.fullName.trim() : '';
  const providerName = typeof user?.displayName === 'string' ? user.displayName.trim() : '';
  if (!currentName && providerName) patch.fullName = providerName;

  const currentPhoto = typeof profile?.photoURL === 'string' && profile.photoURL.trim()
    ? profile.photoURL.trim()
    : typeof profile?.photoUrl === 'string' && profile.photoUrl.trim()
      ? profile.photoUrl.trim()
      : '';
  const providerPhoto = typeof user?.photoURL === 'string' ? user.photoURL.trim() : '';
  if (currentPhoto) {
    if (!profile.photoURL) patch.photoURL = currentPhoto;
  } else if (providerPhoto) {
    patch.photoURL = providerPhoto;
  }

  return patch;
}
