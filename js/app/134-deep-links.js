/* [DEEP LINKS 2026-11-28] Direct links from public pages (and Google) to a real app function: /?fungua=<action>
 *
 * Why: a visitor who found "Ongeza bidhaa" or "Bidhaa zangu" on a public page had to land on Home and look for it.
 * The public pages (tools/build_seo.mjs: /bidhaa/, /huduma/, /usafiri/, /ulinzi/, /usimamizi-wa-biashara/) now link to
 * /?fungua=<action>. This module opens that function once the app is ready.
 *
 * No new authentication or permission system: protected actions go through skh.requireAuth(resume), the
 * existing login flow that resumes the action after a successful login (skh.__rememberAuthIntent). Business modes
 * keep their own checks in switchMode(): a seller without a shop sees the shop setup form, and admin is refused.
 * Firestore rules stay the real access control. The ?fungua= parameter is removed from the address bar after use,
 * so a refresh does not repeat it. robots.txt keeps these action URLs out of search (Disallow: /*?fungua=).
 */
const ACTIONS = {
    // public
    'ingia':          { auth: false, run: () => { window.openAuthModal(); if (window.toggleAuth) window.toggleAuth('login'); } },
    'jisajili':       { auth: false, run: () => { window.openAuthModal(); if (window.toggleAuth) window.toggleAuth('signup'); } },
    'bidhaa':         { auth: false, run: () => window.updateApp('bidhaa') },
    'huduma':         { auth: false, run: () => window.updateApp('services') },
    'usafiri':        { auth: false, run: () => window.updateApp('delivery') },
    // signed-in: publish
    'ongeza-bidhaa':  { auth: true, run: () => window.showForm('sellerForm') },
    'ongeza-huduma':  { auth: true, run: () => window.showForm('serviceForm') },
    'ongeza-usafiri': { auth: true, run: () => window.showForm('deliveryForm') },
    // signed-in: manage (product edit and delete are inside "Bidhaa Zangu", per listing)
    'dashibodi':      { auth: true, run: () => window.switchMode('seller') },
    'bidhaa-zangu':   { auth: true, run: async () => {
        await window.switchMode('seller');
        if (window.skh && window.skh.currentMode === 'seller') setTimeout(() => { if (typeof window.switchDashTab === 'function') window.switchDashTab('my_products'); }, 400);
    } },
    'huduma-zangu':   { auth: true, run: () => window.switchMode('provider') },
    'usafiri-wangu':  { auth: true, run: () => window.switchMode('driver') },
    // same entry as the menu row "Akaunti Yangu" (js/app/82-home-header-actions.js)
    'wasifu':         { auth: true, run: () => { if (typeof window.closeModals === 'function') window.closeModals(); window.openProfile(); } },
};
window.SKH_DEEP_LINK_ACTIONS = Object.freeze(Object.keys(ACTIONS));

function wanted() {
    try { const v = new URLSearchParams(location.search).get('fungua'); return v ? String(v).toLowerCase().slice(0, 40) : null; } catch (e) { return null; }
}
function clearParam() {
    try {
        const q = new URLSearchParams(location.search); q.delete('fungua');
        const s = q.toString(); history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '') + location.hash);
    } catch (e) { }
}
function ready() {
    const skh = window.skh;
    return document.readyState !== 'loading' && skh && skh.__authResolved !== false
        && typeof window.updateApp === 'function' && typeof window.showForm === 'function'
        && typeof window.switchMode === 'function' && typeof window.openAuthModal === 'function';
}
function start(name) {
    const a = ACTIONS[name];
    clearParam();
    if (!a) { if (typeof window.skhToast === 'function') window.skhToast('Kiungo hiki hakitambuliki. Umefunguliwa ukurasa wa mwanzo.', 'info', 3200); return 'unknown'; }
    const go = () => { try { const r = a.run(); if (r && r.catch) r.catch(e => console.warn('[deep-link]', name, e)); } catch (e) { console.warn('[deep-link]', name, e); } };
    if (a.auth && !(window.skh && window.skh.currentUser)) {
        // existing flow: opens the login form and resumes `go` after a successful login (10 min), or forgets it on cancel
        window.skh.requireAuth(go);
        return 'login';
    }
    go();
    return 'run';
}
(function boot() {
    const name = wanted(); if (!name) return;
    let tries = 0;
    const tick = () => {
        if (ready()) { window.__skhDeepLink = { action: name, result: start(name) }; return; }
        if (++tries > 100) { window.__skhDeepLink = { action: name, result: 'timeout' }; clearParam(); return; }   // ~20 s
        setTimeout(tick, 200);
    };
    if (document.readyState === 'complete') setTimeout(tick, 300); else window.addEventListener('load', () => setTimeout(tick, 300));
})();
