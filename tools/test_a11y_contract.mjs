#!/usr/bin/env node
/** Skip-link, main landmark, a11y CSS, wired settings — static contract. */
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

const shell = read('html/01-shell.html');
ok('skip link exists', /class="skh-skip-link"[^>]*href="#skhMain"/.test(shell) && /Ruka kwenda maudhui/.test(shell));
ok('main landmark', /id="skhMain"[^>]*role="main"|role="main"[^>]*id="skhMain"/.test(shell));
ok('skip link is before main', shell.indexOf('skh-skip-link') < shell.indexOf('id="skhMain"'));

const head = read('html/00-head.html');
ok('css/91-a11y.css linked', head.includes('css/91-a11y.css'));

const css = read('css/91-a11y.css');
ok('skip-link off-screen until focus', css.includes('.skh-skip-link') && css.includes('top: -64px'));
ok('focus-visible outline', css.includes(':focus-visible'));
ok('high contrast class', css.includes('html.skh-a11y-contrast'));
ok('large text class', css.includes('html.skh-a11y-large'));

const js = read('js/app/138-a11y-sessions.js');
ok('a11y localStorage key', js.includes('skh_a11y_v1'));
ok('logout other devices deletes other sessions only', js.includes('skhLogoutOtherDevices') && js.includes('deleteDoc') && !/paymentVerified\s*=\s*true/.test(js));
ok('script tagged in html/21-scripts.html', read('html/21-scripts.html').includes('js/app/138-a11y-sessions.js'));

const printing = read('js/app/22-printing.js');
ok('contrast checkbox id', printing.includes('id="skhA11yContrast"'));
ok('large text checkbox id', printing.includes('id="skhA11yLarge"'));
ok('logout other devices button id', printing.includes('id="skhLogoutOtherDevices"'));
ok('verification button id', printing.includes('id="skhStartVerification"'));
ok('change password button id', printing.includes('id="skhChangePassword"'));
ok('clear cache button id', printing.includes('id="skhClearCache"'));
ok('dark mode checkbox id', printing.includes('id="skhDarkMode"'));
ok('hydrate hook after settings render', printing.includes('skhHydrateAccountSetting'));

const index = read('index.html');
ok('built index has skip link', index.includes('skh-skip-link') && index.includes('id="skhMain"'));
ok('built index links 91-a11y.css', index.includes('css/91-a11y.css'));

console.log(`\nA11Y CONTRACT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
