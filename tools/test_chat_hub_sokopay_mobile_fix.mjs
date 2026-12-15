import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const hubCss = read('css/88-chat-hub.css');
const modalHtml = read('html/06-modals-social.html');
const shellJs = read('js/app/143-sokopay-shell.js');
const navJs = read('js/app/56-nav-back.js');
const payJs = read('js/app/21-sokopay.js');
const payHtml = read('html/14-sokopay.html');

// Chat tabs are a real flex sibling at the modal's bottom; the list has its own bounded scroll region.
assert.match(hubCss, /#chatListModal\s*\{[^}]*align-items:\s*stretch/s);
assert.match(hubCss, /\.ch-hub-nav\s*\{[^}]*flex:\s*0 0 auto/s);
assert.match(hubCss, /\.ch-hub-pane \.ch-inbox-scroll\s*\{[^}]*overflow-y:\s*auto/s);
assert.doesNotMatch(hubCss, /\.ch-hub-pane \.ch-inbox-scroll\s*\{[^}]*padding-bottom:\s*96px/s);
for (const id of ['chatHubPaneChat', 'chatHubPaneCalls', 'chatHubPaneHistory']) {
  assert.ok(modalHtml.includes(`id="${id}"`), `missing Chat hub pane ${id}`);
}
assert.match(modalHtml, /<nav class="ch-hub-nav"/);

// Each SokoPay sidebar key maps to an actual section, and nav history preserves the app state.
for (const tab of ['overview', 'create', 'pay', 'track', 'transactions', 'help', 'settings', 'disputes', 'lipa']) {
  assert.ok(payHtml.includes(`id="spBtn_${tab}"`), `missing SokoPay button ${tab}`);
  assert.ok(payHtml.includes(`onclick="window.toggleSokoPayTab('${tab}')"`), `missing SokoPay click handler ${tab}`);
  assert.ok(payHtml.includes(`id="sp${tab[0].toUpperCase()}${tab.slice(1)}Area"`), `missing SokoPay section ${tab}`);
  assert.ok(payJs.includes(`${tab}: 'sp${tab[0].toUpperCase()}${tab.slice(1)}Area'`), `missing SokoPay mapping ${tab}`);
}
assert.match(shellJs, /Object\.assign\(\{\}, current, \{ skhSpDrawer: 1 \}\)/);
assert.match(shellJs, /__skhSpDrawerIgnoreNavPop = true/);
assert.match(navJs, /if \(window\.__skhSpDrawerOpen\)/);
assert.match(navJs, /if \(window\.__skhSpDrawerIgnoreNavPop\)/);

console.log('PASS: Chat mobile nav/list separation and SokoPay drawer navigation contracts');
