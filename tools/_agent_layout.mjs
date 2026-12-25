/* Layout harness: evaluates the REAL agent-dashboard template literal from
   js/app/13-community.js with a fixture context, then renders it inside a page
   that links the REAL css/*.css. Measurements are of the shipping markup. */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = fs.readFileSync(path.join(root, 'js/app/13-community.js'), 'utf8');

const VARIANT = process.env.AGENT_VARIANT || 'approved';
const startMark = {
  approved: '// [AGENT UI COMPLETION 2026-12-25] MPANGILIO UPYA WA HIERARKI.',
  rejected: "// [AGENT UI COMPLETION 2026-12-25] Imepangwa kama sehemu ya HALI",
  unknown:  "// [AGENT UI COMPLETION 2026-12-25] Imepangwa sawa na ya rejected.",
}[VARIANT] || '// [AGENT UI COMPLETION 2026-12-25] MPANGILIO UPYA WA HIERARKI.';
const s = src.indexOf(startMark);
if (s < 0) throw new Error('template marker not found');
const tplStart = src.indexOf('`', s) + 1;
const tplEnd = src.indexOf('`;', tplStart);
const tpl = src.slice(tplStart, tplEnd);

// Evaluate the template with a fixture context (layout only — the product
// itself is unchanged and still reads real Firestore data).
const ctx = {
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
    agentData: { agentCode: 'AGT-0042', location: 'Dar es Salaam', approvedAt: '2026-11-20T09:00:00.000Z', rejectReason: 'Documents incomplete' },
    watejaCount: 7,
    biasharaCount: 3,
    normalClientsHtml: '<div class="skh-agent-client"><div class="skh-agent-client-id"><span class="skh-agent-client-name">Juma Hassan Mwakyusa</span><span class="skh-agent-client-meta">Phone: 0712000000 · Dar es Salaam</span><span class="skh-agent-client-ref">ID: SOH-OF-123456</span></div><div class="skh-agent-client-actions"><span class="skh-agent-client-wallet">TSh 5,000</span><button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--sm">MANAGE</button></div></div>',
    businessClientsHtml: '<div class="skh-agent-client"><div class="skh-agent-client-id"><span class="skh-agent-client-name">Duka la Asha Biashara</span><span class="skh-agent-client-meta">Phone: 0755000000 · Mwanza</span><span class="skh-agent-client-ref">ID: BIZ-8891</span></div><div class="skh-agent-client-actions"><span class="skh-agent-client-wallet">TSh 12,000</span><button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--sm">MANAGE</button></div></div>',
};
const keys = Object.keys(ctx);
const html = new Function(...keys, `return \`${tpl}\`;`)(...keys.map(k => ctx[k]));

const head = fs.readFileSync(path.join(root, 'html/00-head.html'), 'utf8');
const links = [...head.matchAll(/href="(css\/[^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
const cssTags = links.map(l => `<link rel="stylesheet" href="http://localhost:8080/${l}">`).join('\n');

const page = `<!doctype html><html lang="sw"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${cssTags}
</head><body class="skh-mode-dashboard" data-mode="agent" data-skh-view="dashboard">
<div class="app-layout-wrapper">
  <div class="app-content-main" id="skhMain" role="main">
    <div class="sticky-top-section" style="display:none"></div>
    <div class="scroll-content">
      <div id="dashboardViews" class="dashboard-view" style="display:block;padding:0;margin:0;min-height:100vh">
        <div id="richDashboardContainer" style="width:100%;min-height:100vh;text-align:left">${html}</div>
      </div>
    </div>
    <div class="bottom-area-wrapper" style="display:none"></div>
  </div>
</div>
</body></html>`;

fs.writeFileSync(path.join(root, '_agent_layout.html'), page);
fs.writeFileSync(path.join(root, '_agent_layout_body.html'), html);

const b = await chromium.launch();
const out = [];
for (const vp of [{ w: 320, h: 640, tag: '320' }, { w: 390, h: 844, tag: '390' },
                  { w: 768, h: 1024, tag: '768' }, { w: 1024, h: 768, tag: '1024' },
                  { w: 1280, h: 900, tag: '1280' }, { w: 1440, h: 950, tag: '1440' }]) {
  const ctxB = await b.newContext({ viewport: { width: vp.w, height: vp.h } });
  const p = await ctxB.newPage();
  await p.goto('http://localhost:8080/_agent_layout.html', { waitUntil: 'load' });
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), right: +(b.x + b.width).toFixed(1), bottom: +(b.y + b.height).toFixed(1) }; };
    const wrap = document.querySelector('.skh-agent-dash');
    const groups = [...wrap.children].map((el, i) => ({ i, tag: el.tagName, cls: el.className, r: r(el), text: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 48) }));
    // duplicate title check
    const titles = [...document.querySelectorAll('.skh-agent-dash h1, .skh-agent-dash h2, .skh-agent-dash b')]
      .map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => /AGENT DASHBOARD/i.test(t));
    // status card internals
    const st = document.querySelector('.skh-agent-status');
    const stKids = st ? [...st.children].map(c => ({ r: r(c), ta: getComputedStyle(c).textAlign, text: c.textContent.replace(/\s+/g, ' ').trim().slice(0, 34) })) : [];
    // grids
    const grids = [...document.querySelectorAll('.skh-agent-dash [class*="grid"], .skh-agent-dash .skh-agent-metrics, .skh-agent-dash .skh-agent-actions, .skh-agent-dash .skh-agent-offline-grid, .skh-agent-dash .skh-agent-info')]
      .map(g => ({ cls: g.className, cols: getComputedStyle(g).gridTemplateColumns, kids: g.children.length, kidWs: [...g.children].map(c => +c.getBoundingClientRect().width.toFixed(1)), r: r(g) }));
    // overflow anywhere in the dashboard
    const overflowEls = [];
    document.querySelectorAll('.skh-agent-dash *').forEach(el => {
      const bb = el.getBoundingClientRect();
      if (bb.width > 0 && (bb.right > window.innerWidth + 0.5 || bb.x < -0.5)) {
        overflowEls.push({ tag: el.tagName, cls: (el.className || '').slice(0, 34), x: +bb.x.toFixed(1), right: +bb.right.toFixed(1) });
      }
    });
    // text clipping
    const clipped = [];
    document.querySelectorAll('.skh-agent-dash *').forEach(el => {
      if (el.children.length === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        clipped.push({ tag: el.tagName, cls: (el.className || '').slice(0, 30), text: (el.textContent || '').trim().slice(0, 28), sw: el.scrollWidth, cw: el.clientWidth });
      }
    });
    // overlap between sibling groups
    let groupOverlap = [];
    for (let i = 0; i < groups.length - 1; i++) {
      const a = groups[i].r, b = groups[i + 1].r;
      if (a.bottom > b.y + 0.5) groupOverlap.push({ i, j: i + 1, aBottom: a.bottom, bY: b.y });
    }
    const doc = document.documentElement;
    return {
      innerW: window.innerWidth, overflowX: doc.scrollWidth - window.innerWidth, docH: doc.scrollHeight,
      wrap: r(wrap), groups, titleDupes: titles, stKids, grids,
      overflowEls: overflowEls.slice(0, 6), clipped: clipped.slice(0, 6), groupOverlap,
      btns: [...document.querySelectorAll('.skh-agent-dash button')].map(b => ({ r: r(b), text: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 26) })),
      backBtn: r(document.querySelector('.skh-dash-back-btn')),
      h1: r(document.querySelector('.skh-agent-title')),
    };
  });
  const v = VARIANT === 'approved' ? '' : `-${VARIANT}`;
  await p.screenshot({ path: `audit-shots/agent-harness${v}-${vp.tag}.png`, fullPage: false });
  await p.screenshot({ path: `audit-shots/agent-harness${v}-${vp.tag}-full.png`, fullPage: true });
  out.push({ tag: vp.tag, ...m });
  await ctxB.close();
}
await b.close();
console.log(JSON.stringify(out, null, 1));
