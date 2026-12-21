const fs = require('node:fs');
const path = require('node:path');

const version = '10.8.1';
const modules = ['app', 'auth', 'firestore', 'functions', 'app-check', 'messaging', 'storage'];
function localSdk(env = process.env) {
  const dir = env.SKH_FIREBASE_SDK_DIR;
  if (!dir) {
    if (env.SKH_E2E_OFFLINE === '1') throw new Error(`Offline browser E2E requires an authorized local firebase@${version} package (SKH_FIREBASE_SDK_DIR)`);
    return null;
  }
  const absolute = path.resolve(dir);
  const pkg = JSON.parse(fs.readFileSync(path.join(absolute, 'package.json'), 'utf8'));
  if (pkg.name !== 'firebase' || pkg.version !== version) {
    throw new Error(`Browser E2E requires firebase@${version}; found ${pkg.name}@${pkg.version}`);
  }
  for (const name of modules) {
    if (!fs.statSync(path.join(absolute, `firebase-${name}.js`), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Missing local Firebase browser module: firebase-${name}.js`);
    }
  }
  return absolute;
}

if (require.main === module) {
  try { localSdk(); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
module.exports = { localSdk };
