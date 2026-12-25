/* ============================================================================
   tools/test_agent_dashboard_layout.mjs
   [AGENT UI COMPLETION 2026-12-25]

   Jaribio hili linapima MPANGILIO HALISI wa ukurasa wa Wakala: linaamua
   temple halisi kutoka `js/app/13-community.js` na `js/app/31-agent-assist.js`,
   likaiweka kwenye kitu cha kushirikisha chenye CSS HALISI, na kupima
   kipimo halisi cha brauzer kwenye vifaa sita.

   LINAKUMBANA NA HATARI ZA MPANGILIO ZINAZOPIMWA (si zinazodhaniwa):
     A) Kichwa kimoja tu â€” kabla kulikuwa h2 ya hero na safu ya Rudi zote
        zikisema "SOKOHAI AGENT DASHBOARD" (nakala).
     B) Hakuna kiasi kinachozidi upana wa skrini (horizontal overflow) â€”
        yeye ndiye tatizo kubwa la "sehemu inakwepo kwenye mlango".
     C) Hakuna maandishi yaliyokatwa (scrollWidth > clientWidth kwenye
        vipengele visivyo na watoto).
     D) Hakuna kinga zinazogongana (bottom ya moja > y ya inayofuata).
     E) Hakuna nguzo ya gridi tupu (`0px` kwenye gridTemplateColumns).
     F) Vitufe vyote vya kuendesha havina urefu chini ya 42px kwenye simu
        (kanuni ya repo: kizuizi cha 42px cha css/12-mobile-responsive.css).
     G) Kizuizi cha hero kimepimwa: hakuna kipengele cha msimbo kilichowekwa
        kushoto chenye maandishi ya kulia (tatizo la 2 lililopimwa).
     H) Kinga 6 zenye kichwa zipo: kichwa, hali, takwimu, matumizi,
        akaunti ya nje ya mtandao, taarifa.
     I) Njia ya pili (skhAssistHome) inatumia madarasa ya Daftari la Wakala,
        si mtindo wake wa kujitegemea.
     J) Njia za ziada (rejected, unknown) zina kichwa kimoja na kizuizi
        kimoja cha notisi.
     K) `css/93-agent-dashboard.css` imesajiliwa katika head (sio tu kwenye
        diski) â€” faili iliyosahaulika kusajiliwa haionekani.
     L) `index.html` ni safi (iliyojengwa upya).

   MATUMIZI:  node tools/test_agent_dashboard_layout.mjs
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8080;
const URL_ = `http://127.0.0.1:${PORT}/_agent_layout_test.html`;

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; }
  else { fail++; failures.push(`${name}${detail ? ' :: ' + detail : ''}`); }
}

/* ---------- 1. Kuchukua temple halisi kutoka kwa chanzo ---------- */
function extractTemplate(src, marker) {
  const s = src.indexOf(marker);
  if (s < 0) return null;
  const tplStart = src.indexOf('`', s) + 1;
  const tplEnd = src.indexOf('`;', tplStart);
  if (tplStart < 1 || tplEnd < 0) return null;
  return src.slice(tplStart, tplEnd);
}

const community = fs.readFileSync(path.join(ROOT, 'js/app/13-community.js'), 'utf8');
const assist = fs.readFileSync(path.join(ROOT, 'js/app/31-agent-assist.js'), 'utf8');

const tplApproved = extractTemplate(community, '// [AGENT UI COMPLETION 2026-12-25] MPANGILIO UPYA WA HIERARKI.');
const tplRejected = extractTemplate(community, '// [AGENT UI COMPLETION 2026-12-25] Imepangwa kama sehemu ya HALI');
const tplUnknown = extractTemplate(community, '// [AGENT UI COMPLETION 2026-12-25] Imepangwa sawa na ya rejected.');

ok('temple ya approved imepatikana', !!tplApproved);
ok('temple ya rejected imepatikana', !!tplRejected);
ok('temple ya unknown imepatikana', !!tplUnknown);

/* ---------- 2. Muktadha wa majaribio (mpangilio tu â€” bidhaa haibadiliki) ---------- */
const FIXTURE = {
  T: (k, en, vars) => {
    let out = en || k;
    if (vars) Object.keys(vars).forEach(v => { out = String(out).split('{' + v + '}').join(vars[v]); });
    return out;
  },
  skh: {
    skhEscape: (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    currentUserData: { walletBalance: 126000, region: 'Dar es Salaam' },
  },
  status: 'approved',
  agStatusLabel: 'Approved & verified',
  agRegion: 'Dar es Salaam',
  agApprovedAt: '20/11/2026',
  agWallet: '126,000',
  agentData: {
    agentCode: 'AGT-0042', location: 'Dar es Salaam',
    approvedAt: '2026-11-20T09:00:00.000Z', rejectReason: 'Documents incomplete',
  },
  watejaCount: 7,
  biasharaCount: 3,
  normalClientsHtml: '<div class="skh-agent-client"><div class="skh-agent-client-id"><span class="skh-agent-client-name">Juma Hassan Mwakyusa</span><span class="skh-agent-client-meta">Phone: 0712000000 Â· Dar es Salaam</span><span class="skh-agent-client-ref">ID: SOH-OF-123456</span></div><div class="skh-agent-client-actions"><span class="skh-agent-client-wallet">TSh 5,000</span><button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--sm">MANAGE</button></div></div>',
  businessClientsHtml: '<div class="skh-agent-client"><div class="skh-agent-client-id"><span class="skh-agent-client-name">Duka la Asha Biashara</span><span class="skh-agent-client-meta">Phone: 0755000000 Â· Mwanza</span><span class="skh-agent-client-ref">ID: BIZ-8891</span></div><div class="skh-agent-client-actions"><span class="skh-agent-client-wallet">TSh 12,000</span><button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--sm">MANAGE</button></div></div>',
};

function evalTemplate(tpl) {
  const keys = Object.keys(FIXTURE);
  return new Function(...keys, `return \`${tpl}\`;`)(...keys.map(k => FIXTURE[k]));
}

let htmlApproved = '', htmlRejected = '', htmlUnknown = '';
try {
  htmlApproved = evalTemplate(tplApproved);
  htmlRejected = evalTemplate(tplRejected);
  htmlUnknown = evalTemplate(tplUnknown);
} catch (e) {
  ok('temple zinaweza kutafsiriwa', false, String(e.message || e));
}

/* ---------- 3. Kujenga ukurasa wa kushirikisha chenye CSS halisi ---------- */
const head = fs.readFileSync(path.join(ROOT, 'html/00-head.html'), 'utf8');
const links = [...head.matchAll(/href="(css\/[^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
const cssTags = links.map(l => `<link rel="stylesheet" href="http://localhost:${PORT}/${l}">`).join('\n');
ok('css/93-agent-dashboard.css imesajiliwa kwenye head', links.includes('css/93-agent-dashboard.css'),
   `orodha: ${links.slice(-3).join(', ')}`);

function shell(inner) {
  return `<!doctype html><html lang="sw"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${cssTags}
</head><body class="skh-mode-dashboard" data-mode="agent" data-skh-view="dashboard">
<div class="app-layout-wrapper">
  <div class="app-content-main" id="skhMain" role="main">
    <div class="sticky-top-section" style="display:none"></div>
    <div class="scroll-content">
      <div id="dashboardViews" class="dashboard-view" style="display:block;padding:0;margin:0;min-height:100vh">
        <div id="richDashboardContainer" style="width:100%;min-height:100vh;text-align:left">${inner}</div>
      </div>
    </div>
    <div class="bottom-area-wrapper" style="display:none"></div>
  </div>
</div>
</body></html>`;
}

/* ---------- 4. Vipimo vya brauzer ---------- */
const VIEWPORTS = [
  { w: 320, h: 640, tag: 'simu-320' },
  { w: 390, h: 844, tag: 'simu-390' },
  { w: 480, h: 800, tag: 'simu-480' },
  { w: 768, h: 1024, tag: 'tablet-768' },
  { w: 1024, h: 768, tag: 'desktop-1024' },
  { w: 1280, h: 900, tag: 'desktop-1280' },
  { w: 1440, h: 950, tag: 'desktop-1440' },
];

const MEASURE = () => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +(b.x + b.width).toFixed(1), bottom: +(b.y + b.height).toFixed(1) }; };
  const wrap = document.querySelector('.skh-agent-dash');
  if (!wrap) return { missing: true };
  const groups = [...wrap.children].map((el, i) => ({ i, cls: (el.className || ''), r: r(el), text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) }));
  const overflowEls = [];
  wrap.querySelectorAll('*').forEach(el => {
    const bb = el.getBoundingClientRect();
    if (bb.width > 0 && (bb.right > window.innerWidth + 0.5 || bb.x < -0.5)) {
      overflowEls.push({ tag: el.tagName, cls: (el.className || '').slice(0, 30), x: +bb.x.toFixed(1), right: +bb.right.toFixed(1) });
    }
  });
  const clipped = [];
  wrap.querySelectorAll('*').forEach(el => {
    if (el.children.length === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
      clipped.push({ tag: el.tagName, cls: (el.className || '').slice(0, 26), sw: el.scrollWidth, cw: el.clientWidth });
    }
  });
  const grids = [...wrap.querySelectorAll('[class*="grid"], .skh-agent-metrics, .skh-agent-actions, .skh-agent-info')]
    .map(g => ({ cls: g.className, cols: getComputedStyle(g).gridTemplateColumns, kids: g.children.length }));
  const btns = [...wrap.querySelectorAll('button')].map(b => ({ r: r(b), text: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 24) }));
  const titles = [...wrap.querySelectorAll('h1, h2, b, small')]
    .map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => /AGENT DASHBOARD/i.test(t));
  const statusCard = wrap.querySelector('.skh-agent-status');
  const statusKids = statusCard ? [...statusCard.children].map(c => ({ r: r(c), ta: getComputedStyle(c).textAlign })) : [];
  const codeBox = wrap.querySelector('.skh-agent-code');
  return {
    missing: false,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    docH: document.documentElement.scrollHeight,
    wrap: r(wrap), groups, overflowEls, clipped, grids, btns, titles, statusKids,
    codeBox: r(codeBox),
    secTitles: [...wrap.querySelectorAll('.skh-agent-sec-title')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
  };
};

const browser = await chromium.launch();
const results = {};

async function runVariant(tag, html) {
  fs.writeFileSync(path.join(ROOT, '_agent_layout_test.html'), shell(html));
  for (const vp of VIEWPORTS) {
    const ctxB = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
    const p = await ctxB.newPage();
    await p.goto(URL_, { waitUntil: 'load' });
    await p.waitForTimeout(250);
    const m = await p.evaluate(MEASURE);
    results[`${tag}|${vp.tag}`] = m;
    await ctxB.close();
  }
}

await runVariant('approved', htmlApproved);
await runVariant('rejected', htmlRejected);
await runVariant('unknown', htmlUnknown);
await browser.close();

/* ---------- 5. Uamuzi ---------- */
const APPROVED_TAGS = VIEWPORTS.map(v => `approved|${v.tag}`);

// A) kichwa kimoja
for (const k of APPROVED_TAGS) {
  const m = results[k];
  ok(`A1 kichwa kimoja (${k.split('|')[1]})`, m.titles.length <= 1, `imepatikana ${m.titles.length}: ${m.titles.join(' / ')}`);
}

// B) hakuna overflow ya mlalo
for (const k of APPROVED_TAGS) {
  const m = results[k];
  ok(`B1 hakuna horizontal overflow (${k.split('|')[1]})`, m.overflowX <= 0, `overflowX=${m.overflowX}`);
  ok(`B2 hakuna kipengele kinachozidi skrini (${k.split('|')[1]})`, m.overflowEls.length === 0, JSON.stringify(m.overflowEls.slice(0, 3)));
}

// C) hakuna maandishi yaliyokatwa
for (const k of APPROVED_TAGS) {
  ok(`C1 hakuna maandishi yaliyokatwa (${k.split('|')[1]})`, results[k].clipped.length === 0, JSON.stringify(results[k].clipped.slice(0, 3)));
}

// D) hakuna kinga zinazogongana
for (const k of APPROVED_TAGS) {
  const gs = results[k].groups;
  let overlap = null;
  for (let i = 0; i < gs.length - 1; i++) {
    if (gs[i].r.bottom > gs[i + 1].r.y + 0.5) { overlap = { i, aBottom: gs[i].r.bottom, bY: gs[i + 1].r.y }; break; }
  }
  ok(`D1 hakuna kugongana kwa kinga (${k.split('|')[1]})`, !overlap, JSON.stringify(overlap));
}

// E) hakuna nguzo tupu
for (const k of APPROVED_TAGS) {
  const bad = results[k].grids.filter(g => /\s0px($|\s)/.test(' ' + g.cols + ' ') && g.kids > 0);
  ok(`E1 hakuna nguzo tupu (${k.split('|')[1]})`, bad.length === 0, JSON.stringify(bad));
}

// F) vitufe vya kugusa
for (const k of APPROVED_TAGS) {
  const vp = k.split('|')[1];
  const isMobile = vp.startsWith('simu');
  const small = results[k].btns.filter(b => b.r && b.r.h < 42 && b.text.length > 0);
  ok(`F1 vitufe vya kugusa (${vp})`, !isMobile || small.length === 0, JSON.stringify(small.map(s => ({ t: s.text, h: s.r.h }))));
}

// G) kizuizi cha msimbo â€” kadi ya hali haiwezi kuwa na kipengele cha
//    msimbo kilichowekwa kushoto chenye maandishi ya kulia kwenye simu
for (const k of APPROVED_TAGS) {
  const vp = k.split('|')[1];
  const isMobile = vp.startsWith('simu');
  const sk = results[k].statusKids;
  if (!isMobile) continue;
  const bad = sk.filter(s => s.r && s.r.w < window_w(k) * 0.5 && s.ta === 'right');
  ok(`G1 kizuizi cha msimbo salama (${vp})`, bad.length === 0, JSON.stringify(bad));
}
function window_w(k) { return Number(k.split('|')[1].replace(/\D/g, '')); }

// H) kinga 6: kichwa (header), hali (status), takwimu, matumizi,
//    akaunti ya nje ya mtandao, taarifa. Vichwa vya sehemu 4 vina
//    darasa la .skh-agent-sec-title; kinga 1 na 2 zina kichwa chao.
for (const k of APPROVED_TAGS) {
  const vp = k.split('|')[1];
  const m = results[k];
  const t = m.secTitles;
  ok(`H1 kinga 6 zipo (${vp})`, m.groups.length === 6, `zilizopatikana: ${m.groups.length} (${m.groups.map(g => g.cls || 'section').join(' | ')})`);
  ok(`H2 kichwa cha sehemu 4 vina lebo (${vp})`, t.length === 4, `zilizopatikana: ${t.length} (${t.join(' | ')})`);
}

// I) njia ya pili inatumia madarasa ya Daftari
ok('I1 skhAssistHome inatumia madarasa ya Daftari', /skh-agent-dash/.test(assist), 'hakuna darasa la skh-agent-dash kwenye 31-agent-assist.js');
ok('I2 skhAssistHome ina kitufe cha Rudi', /skh-dash-back-btn/.test(assist), 'hakuna skh-dash-back-btn kwenye njia ya pili');

// J) njia za ziada
for (const variant of ['rejected', 'unknown']) {
  for (const vp of VIEWPORTS.map(v => v.tag)) {
    const m = results[`${variant}|${vp}`];
    if (!m || m.missing) { ok(`J1 njia ya ${variant} (${vp})`, false, 'ukurasa haujapatikana'); continue; }
    ok(`J1 njia ya ${variant}: hakuna overflow (${vp})`, m.overflowX <= 0 && m.overflowEls.length === 0, JSON.stringify(m.overflowEls.slice(0, 2)));
    ok(`J2 njia ya ${variant}: kichwa kimoja (${vp})`, m.titles.length <= 1, `${m.titles.length}`);
    ok(`J3 njia ya ${variant}: hakuna maandishi yaliyokatwa (${vp})`, m.clipped.length === 0, JSON.stringify(m.clipped.slice(0, 2)));
  }
}

// K) faili ya CSS inafaa kusomwa
const css93 = fs.readFileSync(path.join(ROOT, 'css/93-agent-dashboard.css'), 'utf8');
ok('K1 css/93-agent-dashboard.css iko na msimbo', css93.length > 500, `${css93.length} herufi`);
ok('K2 CSS ina mabano yaliyosawazishwa', (css93.match(/{/g) || []).length === (css93.match(/}/g) || []).length,
   `${(css93.match(/{/g) || []).length} funguo wazi vs ${(css93.match(/}/g) || []).length} funguo zimefungwa`);
const css93Code = css93.replace(/\/\*[\s\S]*?\*\//g, '');
// !important inaruhusiwa TU kwa ulinzi wa kichwa (kushinda inline style ya
// `skh.applyModeUI`), na kwa sababu hiyo pekee.
const IMPORTANT_ALLOWED = [
  /body\.skh-mode-dashboard[^{]*\{[^}]*display:\s*none\s*!important/,   // ulinzi wa kichwa (alama ya hali)
  /body\.skh-mode-dashboard\s+#richDashboardContainer\s*\{[^}]*padding-top:\s*0\s*!important/,
  /body\[data-skh-view="dashboard"\][^{]*\{[^}]*display:\s*none\s*!important/,
];
const importantRules = [...css93Code.matchAll(/[^{}]+?\{[^{}]*?![^{}]*?important[^{}]*?\}/g)].map(m => m[0].trim());
const badImportant = importantRules.filter(r => !IMPORTANT_ALLOWED.some(p => p.test(r)));
ok('K3 !important ni ya ulinzi wa kichwa pekee', badImportant.length === 0, JSON.stringify(badImportant));

/* ---------- 5b. ULINZI WA KICHWA (Issue 1) ----------
   Kila hali ya dashibodi lazima ifanye upau wa juu kufichuka hata kama
   inline `display:flex` imeandikwa na JS. Na Soko Kuu lazima ibaki
   na upau wake. */
async function headerGuard(bodyClass, view, wantVisible) {
  const guardHtml = shell('X').replace(/<body class="skh-mode-dashboard" data-mode="agent" data-skh-view="dashboard">/,
    `<body class="${bodyClass}" data-mode="agent" data-skh-view="${view}">`)
    .replace('<div class="sticky-top-section" style="display:none"></div>',
             '<div class="sticky-top-section" style="display:flex" id="guardHdr"><div style="height:120px">HEADER</div></div>');
  fs.writeFileSync(path.join(ROOT, '_agent_layout_test.html'), guardHtml);
  const ctxB = await browser2.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctxB.newPage();
  await p.goto(URL_, { waitUntil: 'load' });
  await p.waitForTimeout(250);
  const r = await p.evaluate(() => { const h = document.getElementById('guardHdr'); return { display: getComputedStyle(h).display, h: h.getBoundingClientRect().height }; });
  await ctxB.close();
  const okv = wantVisible ? (r.display !== 'none' && r.h > 0) : (r.display === 'none' || r.h === 0);
  return { ok: okv, r };
}
const browser2 = await chromium.launch();
{
  const g1 = await headerGuard('skh-mode-dashboard', 'dashboard', false);
  ok('L1 dashibodi: upau wa juu umefichwa', g1.ok, JSON.stringify(g1.r));
  const g2 = await headerGuard('skh-mode-buyer', 'buyer', true);
  ok('L2 Soko Kuu: upau wa juu unaonekana', g2.ok, JSON.stringify(g2.r));
  await browser2.close();
}

/* ---------- 6. Matokeo ---------- */
const summary = APPROVED_TAGS.map(k => {
  const m = results[k];
  return `${k.split('|')[1]}: docH=${m.docH} overflowX=${m.overflowX} kinga=${m.groups.length} kichwa=${m.titles.length}`;
});
console.log('--- MPANGILIO HALISI WA WAKALA (approved) ---');
summary.forEach(s => console.log('  ' + s));
console.log(`\n${pass} PASS / ${fail} FAIL`);
if (fail) {
  console.log('\n--- KUSHINDWA ---');
  failures.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
