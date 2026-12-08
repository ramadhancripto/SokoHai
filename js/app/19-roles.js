/* ==== js/app/19-roles.js ==== */
import { skh } from './00-bootstrap.js';
import './128-personal-recycle.js';
/* [PART 4 FOLLOW-UP 2026-11-24] mantiki safi ya KUHARIRI huduma iliyopo (hakuna fomu ya pili) */
import {
    serviceEditGuard,
    serviceEditSnapshot,
    validateServiceUpdate,
    buildServiceUpdate,
    serviceSubmitGate,
    serviceUpdateErrorText
} from './39-service-edit-core.js';

window.loadDriverDashboard = function() {
    const container = document.getElementById('richDashboardContainer');
    if(!container) return;
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const sbIco = (name) => `<span class="skh-sb-ico" aria-hidden="true">${window.skhNavIcon ? window.skhNavIcon(name, 16) : ''}</span>`;
    const sbBtn = (id, tab, icon, sw, en, extraCls, customClick) => {
        const click = customClick || `window.switchDashTab('${tab}')`;
        const lbl = skh.skhEscape(L(sw, en));
        return `<button type="button" id="${id}" class="ct-sidebar-menu-btn ${extraCls || 'side-menu-link'}" onclick="${click}" title="${lbl}">${sbIco(icon)}<span class="skh-sb-lbl">${lbl}</span></button>`;
    };
    const avatarUrl = skh.skhEscape(skh.currentUser?.photoURL || (window.skhAvatarUrl || (() => ''))((skh.currentUser && skh.currentUser.displayName) || 'Driver'));
    const displayName = skh.skhEscape(skh.currentUser?.displayName || (skh.currentUser?.email ? skh.currentUser.email.split('@')[0] : L('Msafirishaji', 'Carrier')));
    const roleSwitcher = typeof window.skhRoleSwitcherHtml === 'function' ? window.skhRoleSwitcherHtml('driver') : '';
    const initTab = (arguments[0] && arguments[0].initialTab) || 'overview';

    container.innerHTML = `
    <div class="control-tower-wrapper skh-dash-shell">
      <aside class="ct-sidebar skh-fixed-sidebar" aria-label="${skh.skhEscape(L('Menyu ya Usafirishaji', 'Transport navigation'))}">
        <div class="ct-sidebar-brand skh-sb-head">
          <div class="skh-sb-brand-row">
            <div class="skh-sb-mark" aria-hidden="true">S</div>
            <div class="ct-sidebar-brand-text">
              <h3 style="color:#17604E;margin:0;font-size:15px;font-weight:900;letter-spacing:.4px;">SOKOHAI</h3>
              <span style="font-size:12px;color:#526962;font-weight:700;">${skh.skhEscape(L('Kituo cha Usafirishaji', 'Logistics Hub'))}</span>
            </div>
          </div>
          <button type="button" class="skh-sb-close" onclick="window.skhCloseDashboardSidebar && window.skhCloseDashboardSidebar()" aria-label="${skh.skhEscape(L('Funga menyu', 'Close menu'))}">&#10005;</button>
        </div>
        ${roleSwitcher}
        <div class="skh-sb-profile">
          <img src="${avatarUrl}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:2px solid #18A982;flex-shrink:0;">
          <div style="min-width:0;text-align:left;">
            <b data-user-content style="display:block;color:#18352D;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${displayName}</b>
            <small style="color:#526962;font-size:11.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><span class="skh-role-dot" aria-hidden="true"></span>${skh.skhEscape(L('Dereva · Mwakilishi', 'Driver · Carrier'))}</small>
          </div>
        </div>
        <nav class="skh-sb-scroll" aria-label="${skh.skhEscape(L('Sehemu za Usafirishaji', 'Logistics sections'))}">
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Uendeshaji', 'Operations'))}</span>
          ${sbBtn('btnTab_overview', 'overview', 'home', 'Muhtasari', 'Overview', 'side-menu-link active')}
          ${sbBtn('btnTab_quotes', 'quotes', 'clipboard', 'Maombi & Ofa', 'Incoming Quotes')}
          ${sbBtn('btnTab_bookings', 'bookings', 'globe', 'Soko la Maombi', 'Requests Marketplace')}
          ${sbBtn('btnTab_inbox', '', 'chat', 'Kikasha cha Maombi', 'Request Inbox', '', 'if(window.skhOpenRequestInbox) window.skhOpenRequestInbox()')}
          ${sbBtn('btnTab_trips', 'trips', 'truck', 'Safari Zinazoendelea', 'Active Shipments')}
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Ulinzi & Vyombo', 'Custody & Fleet'))}</span>
          ${sbBtn('btnTab_cargo', 'cargo', 'key', 'Kituo cha Tokeni', 'Token Center')}
          ${sbBtn('btnTab_tokenbox', '', 'lock', 'Sanduku la Tokeni', 'My Token Box', '', 'if(window.skhOpenTokenBox) window.skhOpenTokenBox()')}
          ${sbBtn('btnTab_fleet', 'fleet', 'car', 'Hali ya Vyombo', 'Fleet Status')}
          ${sbBtn('btnTab_drivers', 'drivers', 'users', 'Orodha ya Madereva', 'Drivers Directory')}
          ${sbBtn('btnTab_tracking', 'tracking', 'map', 'Ufuatiliaji', 'Live Tracking')}
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Fedha & Ripoti', 'Finance & Reports'))}</span>
          ${sbBtn('btnTab_finance', 'finance', 'wallet', 'Mapato & Gharama', 'Revenue & Costs')}
          ${sbBtn('btnTab_analytics', 'analytics', 'target', 'Takwimu za Utendaji', 'Performance Analytics')}
        </nav>
        <div class="skh-sb-foot">
          <button type="button" class="ct-sidebar-menu-btn skh-sb-btn-pay" onclick="window.openUserPaymentModal && window.openUserPaymentModal()">${skh.skhEscape(L('SokoPay Malipo', 'SokoPay Wallet'))}</button>
          <button type="button" class="ct-sidebar-menu-btn skh-sb-btn-exit" onclick="window.switchMode('buyer')">${skh.skhEscape(L('Rudi Soko Kuu', 'Back to Market'))}</button>
        </div>
      </aside>
      <div class="ct-main-content">
        <div class="ct-header-bar skh-dash-header">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack ? window.skhDashBack('driver') : window.switchMode('buyer')" aria-label="${skh.skhEscape(L('Rudi nyuma', 'Go back'))}">&#8592; <span>${skh.skhEscape(L('Rudi', 'Back'))}</span></button>
            <button type="button" class="ct-menu-toggle-btn" onclick="window.toggleDashboardSidebar()" aria-label="${skh.skhEscape(L('Fungua menyu', 'Open menu'))}" style="font-size:0;line-height:0;cursor:pointer;display:none;color:#18352D;background:transparent;border:1px solid #D5E2DE;border-radius:10px;padding:6px;">${window.skhNavIcon ? window.skhNavIcon('menu', 22) : ''}</button>
            <div style="min-width:0;">
              <h2 id="drvHubTitle" style="margin:0;font-size:15.5px;color:#18352D;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${skh.skhEscape(L('Kituo cha Usafirishaji', 'Logistics Hub'))}</h2>
              <small style="color:#526962;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${skh.skhEscape(L('Karibu', 'Welcome'))}, <span data-user-content>${displayName}</span></small>
            </div>
          </div>
          <div class="ct-header-actions" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="skh-dash-btn-primary" onclick="window.switchDashTab('quotes')">${skh.skhEscape(L('Maombi & Ofa', 'Incoming Quotes'))}</button>
            <button type="button" class="drc-provider-head" onclick="window.skhOpenPersonalRecycle()" aria-label="${skh.skhEscape(L('Kikapu cha shughuli', 'Activity recycle bin'))}" title="${skh.skhEscape(L('Kikapu cha shughuli', 'Activity recycle bin'))}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6"/></svg></button>
          </div>
        </div>
        <div class="ct-workspace" id="dashWorkspace" style="padding:20px;"></div>
      </div>
    </div>`;

    window.switchDashTab(initTab);
    if (typeof window.skhRefreshDashBadges === 'function') {
        setTimeout(() => window.skhRefreshDashBadges('driver'), 140);
    }
};

window.activeProviderTab = 'dashboard';
window.__skhProviderTabHistory = [];

window.loadProviderDashboard = function(opts) {
    const container = document.getElementById('richDashboardContainer');
    if(!container) return;
    if (!(opts && opts.preserveHistory)) window.__skhProviderTabHistory = [];
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const sbIco = (name) => `<span class="skh-sb-ico" aria-hidden="true">${window.skhNavIcon ? window.skhNavIcon(name, 16) : ''}</span>`;
    const pBtn = (tab, icon, sw, en, isActive) => {
        const lbl = skh.skhEscape(L(sw, en));
        return `<button type="button" id="pTab_${tab}" class="ct-sidebar-menu-btn side-menu-link${isActive ? ' active' : ''}" onclick="window.switchProviderDashTab('${tab}')" title="${lbl}">${sbIco(icon)}<span class="skh-sb-lbl">${lbl}</span></button>`;
    };

    const avatarUrl = skh.skhEscape(skh.currentUser?.photoURL || (window.skhAvatarUrl || (() => ''))((skh.currentUser && skh.currentUser.displayName) || 'User'));
    const displayName = skh.skhEscape(skh.currentUser?.displayName || (skh.currentUser?.email ? skh.currentUser.email.split('@')[0] : L('Mtoa Huduma', 'Service Provider')));
    const roleSwitcher = typeof window.skhRoleSwitcherHtml === 'function' ? window.skhRoleSwitcherHtml('provider') : '';
    const initTab = (opts && opts.initialTab) || 'dashboard';

    container.innerHTML = `
    <div class="control-tower-wrapper skh-dash-shell">
      <aside class="ct-sidebar skh-fixed-sidebar" aria-label="${skh.skhEscape(L('Menyu ya Kituo cha Huduma', 'Services Hub navigation'))}">
        <div class="ct-sidebar-brand skh-sb-head">
          <div class="skh-sb-brand-row">
            <div class="skh-sb-mark" aria-hidden="true">S</div>
            <div class="ct-sidebar-brand-text">
              <h3 style="color:#17604E;margin:0;font-size:15px;font-weight:900;letter-spacing:.4px;">SOKOHAI</h3>
              <span style="font-size:12px;color:#526962;display:block;font-weight:700;">${skh.skhEscape(L('Kituo cha Huduma', 'Services Hub'))}</span>
            </div>
          </div>
          <button type="button" class="skh-sb-close" onclick="window.skhCloseDashboardSidebar && window.skhCloseDashboardSidebar()" aria-label="${skh.skhEscape(L('Funga menyu', 'Close menu'))}">&#10005;</button>
        </div>
        ${roleSwitcher}
        <div class="skh-sb-profile">
          <img src="${avatarUrl}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:2px solid #18A982;flex-shrink:0;">
          <div style="min-width:0;text-align:left;">
            <b data-user-content style="display:block;color:#18352D;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${displayName}</b>
            <small style="color:#526962;font-size:11.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><span class="skh-role-dot" aria-hidden="true"></span>${skh.skhEscape(L('Mtoa & Mwombaji', 'Provider & Seeker'))}</small>
          </div>
        </div>
        <nav class="skh-sb-scroll" aria-label="${skh.skhEscape(L('Sehemu za Huduma', 'Services sections'))}">
          ${pBtn('dashboard', 'home', 'Muhtasari', 'Overview', true)}
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Kama Mtoa Huduma', 'As Service Provider'))}</span>
          ${pBtn('requests', 'clipboard', 'Maombi Yanayoingia', 'Incoming Requests')}
          ${pBtn('my_services', 'briefcase', 'Huduma Zangu', 'My Services')}
          ${pBtn('active_tasks', 'clock', 'Kazi Zinazoendelea', 'Active Jobs')}
          ${pBtn('completed', 'check', 'Kazi Zilizokamilika', 'Completed Jobs')}
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Kama Mwombaji Huduma', 'As Service Seeker'))}</span>
          ${pBtn('my_submitted_requests', 'send', 'Maombi Niliyotuma', 'My Submitted Requests')}
          ${pBtn('offers_received', 'tag', 'Ofa Zilizopokelewa', 'Offers Received')}
          <span class="ct-sidebar-group-title">${skh.skhEscape(L('Taarifa', 'Updates'))}</span>
          ${pBtn('notifications', 'bell', 'Taarifa & Arifa', 'Notifications')}
          <details class="skh-sb-group">
            <summary class="ct-sidebar-group-title skh-sb-summary">${skh.skhEscape(L('Zana za Biashara', 'Business Tools'))}</summary>
            ${pBtn('calendar', 'calendar', 'Kalenda ya Miadi', 'Booking Calendar')}
            ${pBtn('clients', 'users', 'Wateja', 'Clients')}
            ${pBtn('contracts', 'book', 'Mikataba', 'Contracts')}
            ${pBtn('escrow', 'shield', 'Muhtasari wa Escrow', 'Escrow Summary')}
            ${pBtn('earnings', 'wallet', 'Mapato', 'Earnings')}
            ${pBtn('reviews', 'star', 'Maoni & Tathmini', 'Reviews')}
            ${pBtn('disputes', 'alert', 'Migogoro', 'Disputes')}
            ${pBtn('analytics', 'target', 'Takwimu', 'Analytics')}
          </details>
        </nav>
        <div class="skh-sb-foot">
          <button type="button" class="ct-sidebar-menu-btn skh-sb-btn-pay" onclick="window.openUserPaymentModal && window.openUserPaymentModal()">${skh.skhEscape(L('SokoPay Malipo', 'SokoPay Wallet'))}</button>
          <button type="button" class="ct-sidebar-menu-btn skh-sb-btn-exit" onclick="window.switchMode('buyer')">${skh.skhEscape(L('Rudi Soko Kuu', 'Back to Market'))}</button>
        </div>
      </aside>
      <div class="ct-main-content" style="flex-grow:1;display:flex;flex-direction:column;min-width:0;background:#fff;">
        <div class="ct-header-bar skh-dash-header">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack ? window.skhDashBack('provider') : window.switchMode('buyer')" aria-label="${skh.skhEscape(L('Rudi nyuma', 'Go back'))}">&#8592; <span>${skh.skhEscape(L('Rudi', 'Back'))}</span></button>
            <button type="button" class="ct-menu-toggle-btn" onclick="window.toggleDashboardSidebar()" aria-label="${skh.skhEscape(L('Fungua menyu', 'Open menu'))}" style="font-size:0;line-height:0;cursor:pointer;display:none;color:#18352D;background:transparent;border:1px solid #D5E2DE;border-radius:10px;padding:6px;">${window.skhNavIcon ? window.skhNavIcon('menu', 22) : ''}</button>
            <div style="min-width:0;">
              <h2 id="pHubTitle" style="margin:0;font-size:15.5px;color:#18352D;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${skh.skhEscape(L('Dashibodi ya Huduma', 'Services Dashboard'))}</h2>
              <small id="pHubSub" style="color:#526962;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${skh.skhEscape(L('Karibu', 'Welcome'))}, <span data-user-content>${displayName}</span></small>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="skh-dash-btn-primary" onclick="window.skhOpenServiceRequestModal && window.skhOpenServiceRequestModal()">+ ${skh.skhEscape(L('Omba Huduma', 'Request Service'))}</button>
            <button type="button" class="skh-dash-btn-secondary" onclick="window.showForm && window.showForm('serviceForm')">+ ${skh.skhEscape(L('Chapisha Huduma', 'Publish Service'))}</button>
            <button type="button" class="drc-provider-head" onclick="window.skhOpenPersonalRecycle && window.skhOpenPersonalRecycle()" aria-label="${skh.skhEscape(L('Kikapu cha shughuli', 'Activity recycle bin'))}" title="${skh.skhEscape(L('Kikapu cha shughuli', 'Activity recycle bin'))}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6"/></svg></button>
          </div>
        </div>
        <div class="ct-workspace" id="providerWorkspace" style="padding:20px;display:flex;flex-direction:column;gap:18px;overflow-y:auto;box-sizing:border-box;"></div>
      </div>
    </div>`;

    window.switchProviderDashTab(initTab, opts && opts.preserveHistory ? { fromBack: true } : undefined);
    if (typeof window.skhRefreshDashBadges === 'function') {
        setTimeout(() => window.skhRefreshDashBadges('provider'), 140);
    }
};

window.switchProviderDashTab = function(tabName, opts) {
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const skel = (n) => (typeof window.skhSkeletonHtml === 'function' ? window.skhSkeletonHtml(n) : L('Inapakia...', 'Loading...'));
    if (typeof window.skhCloseDashboardSidebar === 'function') {
        window.skhCloseDashboardSidebar();
    }
    const prev = window.activeProviderTab;
    if (!(opts && opts.fromBack) && prev && prev !== tabName) {
        window.__skhProviderTabHistory = window.__skhProviderTabHistory || [];
        window.__skhProviderTabHistory.push(prev);
        if (window.__skhProviderTabHistory.length > 20) window.__skhProviderTabHistory.shift();
    }
    window.activeProviderTab = tabName;
    if (typeof window.skhSyncDashHash === 'function') window.skhSyncDashHash('provider', tabName);

    const pMeta = {
        dashboard: ['Dashibodi ya Huduma', 'Services Dashboard'],
        requests: ['Maombi Yanayoingia', 'Incoming Requests'],
        my_services: ['Huduma Zangu', 'My Services'],
        active_tasks: ['Kazi Zinazoendelea', 'Active Jobs'],
        completed: ['Kazi Zilizokamilika', 'Completed Jobs'],
        my_submitted_requests: ['Maombi Niliyotuma', 'My Submitted Requests'],
        offers_received: ['Ofa Zilizopokelewa', 'Offers Received'],
        notifications: ['Taarifa & Arifa', 'Notifications'],
        calendar: ['Kalenda ya Miadi', 'Booking Calendar'],
        clients: ['Wateja', 'Clients'],
        contracts: ['Mikataba', 'Contracts'],
        escrow: ['Muhtasari wa Escrow', 'Escrow Summary'],
        earnings: ['Mapato', 'Earnings'],
        reviews: ['Maoni & Tathmini', 'Reviews'],
        disputes: ['Migogoro', 'Disputes'],
        analytics: ['Takwimu', 'Analytics']
    };
    const hEl = document.getElementById('pHubTitle');
    if (hEl && pMeta[tabName]) hEl.textContent = L(pMeta[tabName][0], pMeta[tabName][1]);

    document.querySelectorAll('.ct-sidebar .side-menu-link').forEach(btn => btn.classList.remove('active'));
    const activeBtn = document.getElementById('pTab_' + tabName);
    if (activeBtn) {
        activeBtn.classList.add('active');
        const det = activeBtn.closest('details');
        if (det) det.open = true;
        try { activeBtn.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }

    const workspace = document.getElementById('providerWorkspace');
    if(!workspace) return;

    // A. OVERVIEW
    if (tabName === 'dashboard') {
        workspace.innerHTML = `<section class="drc-provider-overview"><div class="drc-title"><div><h3>${skh.skhEscape(L('Muhtasari wa huduma', 'Services overview'))}</h3><p>${skh.skhEscape(L('Pokea na kamilisha maombi ya wateja, au tuma maombi ya huduma kwa wataalamu wengine.', 'Receive and complete client requests, or request services from other specialists.'))}</p></div><button type="button" onclick="window.skhOpenPersonalRecycle()">${skh.skhEscape(L('Kikapu cha Muda', 'Recycle Bin'))}</button></div>
          <div class="drc-overview-actions">
            <button type="button" onclick="window.switchProviderDashTab('requests')">${skh.skhEscape(L('Maombi Yanayoingia', 'Incoming Requests'))}</button>
            <button type="button" onclick="window.switchProviderDashTab('my_submitted_requests')">${skh.skhEscape(L('Maombi Niliyotuma', 'My Submitted Requests'))}</button>
            <button type="button" onclick="window.switchProviderDashTab('offers_received')">${skh.skhEscape(L('Ofa Zilizopokelewa', 'Offers Received'))}</button>
            <button type="button" onclick="window.switchProviderDashTab('active_tasks')">${skh.skhEscape(L('Kazi Zinazoendelea', 'Active Jobs'))}</button>
            <button type="button" onclick="window.switchProviderDashTab('completed')">${skh.skhEscape(L('Zilizokamilika', 'Completed'))}</button>
          </div>
          <div class="drc-overview-grid"><section><h4>${skh.skhEscape(L('Maombi mapya', 'New requests'))}</h4><div id="hubNewRequestsArea">${skel(2)}</div></section><section><h4>${skh.skhEscape(L('Kazi zinazoendelea', 'Active jobs'))}</h4><div id="hubActiveTasksArea">${skel(2)}</div></section></div></section>`;
        setTimeout(() => { if(window.activeProviderTab!=='dashboard')return; window.loadHubNewRequests(); window.loadHubActiveTasks(); },100);
        return;
    }

    // B. TWO-WAY MARKETPLACE TABS (Provider + Seeker + Notifications)
    if (tabName === 'requests') {
        workspace.innerHTML = `
            <div style="text-align:left; animation:fadeIn 0.2s ease-out; display:flex; flex-direction:column; gap:14px;">
              <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${skh.skhEscape(L('Maombi ya moja kwa moja na maombi ya wazi yaliyokulingana. Tuma ofa yenye bei na muda.', 'Direct and matched open requests. Send an offer with your price and timeline.'))}</div>
                <button type="button" class="skh-ts-btn" onclick="window.loadHubIncomingTwoWayRequests && window.loadHubIncomingTwoWayRequests()">${skh.skhEscape(L('Onyesha Upya', 'Refresh'))}</button>
              </div>
              <div style="display:flex;flex-direction:column;gap:12px;" id="hubDetailedNewReqArea">${skel(3)}</div>
            </div>`;
        setTimeout(() => {
            if (typeof window.loadHubIncomingTwoWayRequests === 'function') window.loadHubIncomingTwoWayRequests();
            else window.loadHubDetailedRequests();
        }, 50);
        return;
    }

    if (tabName === 'my_submitted_requests') {
        if (typeof window.loadHubSubmittedRequests === 'function') window.loadHubSubmittedRequests();
        return;
    }

    if (tabName === 'offers_received') {
        if (typeof window.loadHubOffersReceived === 'function') window.loadHubOffersReceived();
        return;
    }

    if (tabName === 'notifications') {
        if (typeof window.loadHubNotifications === 'function') window.loadHubNotifications();
        return;
    }

    if (tabName === 'active_tasks') {
        workspace.innerHTML = `
            <div style="text-align:left; animation:fadeIn 0.2s ease-out; display:flex; flex-direction:column; gap:14px;">
              <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${skh.skhEscape(L('Kazi zote zinazoendelea ulizopewa kama mtoa huduma au ulizoomba kama mteja.', 'All active jobs assigned to you as provider or submitted by you as client.'))}</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:12px;" id="hubDetailedActiveArea">${skel(3)}</div>
            </div>`;
        setTimeout(() => window.loadHubDetailedActiveTasks(), 50);
        return;
    }

    // C. SECONDARY TABS — kila kitufe kinaelekeza kwenye view yake HALISI (sio kurudia ile ile)
    const secondaryTargets = {
        completed: 'loadHubDetailedCompletedTasks',
        calendar: 'loadHubDetailedCalendar',
        my_services: 'loadHubDetailedMyServices',
        clients: 'loadHubDetailedClients',
        contracts: 'loadHubDetailedContracts',
        escrow: 'loadHubDetailedEscrow',
        earnings: 'loadHubDetailedEarnings',
        reviews: 'loadHubDetailedReviews',
        disputes: 'loadHubDetailedDisputes',
        analytics: 'loadHubDetailedAnalytics'
    };
    if (secondaryTargets[tabName] && typeof window[secondaryTargets[tabName]] === 'function') {
        window[secondaryTargets[tabName]]();
        return;
    }
};

window.initHubOverviewCharts = function() {
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const isEn = typeof window.skhIsEn === 'function' && window.skhIsEn();
    // 1. Maombi ya Huduma (Line Chart)
    window.safeCreateChart('hubRequestLineChart', {
        type: 'line',
        data: {
            labels: isEn
                ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
                : ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'],
            datasets: [{
                label: L('Maombi', 'Requests'),
                data: [12, 18, 11, 25, 20, 38, 22],
                borderColor: '#1d4ed8',
                backgroundColor: 'rgba(29, 78, 216, 0.05)',
                fill: true,
                tension: 0.35,
                borderWidth: 2.5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { grid: { display: false } }, y: { grid: { borderDash: [5, 5] } } }
        }
    });

    // 2. Mapato ya Huduma (Bar Chart)
    window.safeCreateChart('hubEarningsBarChart', {
        type: 'bar',
        data: {
            labels: isEn
                ? ['Week 1', 'Week 2', 'Week 3', 'Week 4']
                : ['Wiki 1', 'Wiki 2', 'Wiki 3', 'Wiki 4'],
            datasets: [{
                label: L('Mapato (TSh)', 'Earnings (TSh)'),
                data: [1500000, 2200000, 1300000, 1900000],
                backgroundColor: '#10b981',
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { grid: { display: false } }, y: { grid: { borderDash: [5, 5] } } }
        }
    });
};

// [REAL DATA 2026-09] Maombi halisi yanayungoja — mock names zimeondolewa kabisa.
window.loadHubNewRequests = async function () {
    const area = document.getElementById('hubNewRequestsArea');
    if (!area || !skh.currentUser) return;
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    try {
        const q = skh.query(skh.collection(skh.db, "requests"),
            skh.where("receiverId", "==", skh.currentUser.uid),
            skh.where("status", "==", "pending"));
        const snap = await skh.getDocs(q);
        if (snap.empty) {
            area.innerHTML = typeof window.skhEmptyStateHtml === 'function'
                ? window.skhEmptyStateHtml({
                    icon: 'inbox',
                    title: L('Hakuna ombi jipya bado', 'No new requests yet'),
                    desc: L('Ombi la mteja likifika litaonekana hapa moja kwa moja.', 'Incoming client requests will appear here automatically.')
                  })
                : `<div class="skh-empty-state"><b>${skh.skhEscape(L('Hakuna ombi jipya bado', 'No new requests yet'))}</b></div>`;
            return;
        }
        let html = '';
        snap.forEach(docSnap => {
            const r = docSnap.data();
            const price = parseFloat(r.detail2 || r.price || 0);
            const task = String(r.itemTitle || r.detail1 || L('Huduma', 'Service')).slice(0, 60);
            const name = String(r.senderName || L('Mteja', 'Client'));
            const sName = name.replace(/'/g, "\\'"), sTask = task.replace(/'/g, "\\'");
            html += `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px; border-radius:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;"> <div> <b style="font-size:13px; color:#18352D; display:block;"> ${skh.skhEscape(name)}</b> <small style="color:#5A7069;">${skh.skhEscape(task)}</small> <b style="display:block; color:var(--terracotta); font-size:13px; margin-top:2px;">TSh ${price.toLocaleString()}</b> </div> <div style="display:flex; gap:6px;"> <button type="button" onclick="window.acceptHubServiceRequest('${docSnap.id}', '${sName}', '${sTask}', ${price}, '${r.senderId || ''}')" style="padding:6px 12px; background:var(--green); color:white; border:none; border-radius:8px; font-weight:bold; font-size:12.5px; cursor:pointer;">${skh.skhEscape(L('Kubali', 'Accept'))}</button> <button type="button" onclick="window.rejectHubServiceRequest('${docSnap.id}')" style="padding:6px 12px; background:#fee2e2; color:#B43E3B; border:none; border-radius:8px; font-weight:bold; font-size:12.5px; cursor:pointer;">${skh.skhEscape(L('Kataa', 'Decline'))}</button> </div> </div>`;
        });
        area.innerHTML = html;
    } catch (e) {
        area.innerHTML = `<div style="color:#b45309; font-size:12.5px; padding:12px; text-align:center;">${skh.skhEscape(L('Imeshindwa kupakia maombi', 'Failed to load requests'))}: ${skh.skhEscape(e.message || '')}</div>`;
    }
};

// [REAL DATA 2026-09] Kazi halisi zilizokubaliwa (escrow orders za huduma)
window.loadHubActiveTasks = async function () {
    const area = document.getElementById('hubActiveTasksArea');
    if (!area || !skh.currentUser) return;
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    try {
        const q = skh.query(skh.collection(skh.db, "orders"), skh.where("sellerId", "==", skh.currentUser.uid));
        const snap = await skh.getDocs(q);
        const active = [];
        snap.forEach(docSnap => {
            const o = docSnap.data();
            if (o.collectionName === 'services' && /held|accepted|in_progress|in progress|on route|on site/i.test(String(o.status || ''))) {
                active.push({ id: docSnap.id, ...o });
            }
        });
        if (active.length === 0) {
            area.innerHTML = typeof window.skhEmptyStateHtml === 'function'
                ? window.skhEmptyStateHtml({
                    icon: 'clock',
                    title: L('Hakuna kazi inayoendelea', 'No active jobs yet'),
                    desc: L('Kazi utakazokubali au ofa utakazochagua zitaonekana hapa.', 'Accepted jobs and awarded service offers will appear here.')
                  })
                : `<div class="skh-empty-state"><b>${skh.skhEscape(L('Hakuna kazi inayoendelea', 'No active jobs yet'))}</b></div>`;
            return;
        }
        area.innerHTML = active.slice(0, 6).map(t => {
            const progress = 0;
            return `
                <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px; border-radius:12px; display:flex; flex-direction:column; gap:5px;"> <div style="display:flex; justify-content:space-between;"> <b> ${skh.skhEscape((t.itemTitle || L('Huduma', 'Service')) + '')}</b> <span style="font-size:12px; background:#EAF8F2; color:#17604E; padding:2px 8px; border-radius:8px; font-weight:bold;">${skh.skhEscape(t.status || L('Imekubaliwa', 'Accepted'))}</span> </div> <small style="color:#5A7069;">${skh.skhEscape(L('Mteja', 'Client'))}: ${skh.skhEscape(String(t.buyerName || '—'))} · TSh ${Number(t.amount || 0).toLocaleString()}</small> <div style="width:100%; height:6px; background:#e2e8f0; border-radius:3px; overflow:hidden; margin-top:4px;"> <div style="width:${progress}%; height:100%; background:#18A982;"></div> </div> </div>`;
        }).join('');
    } catch (e) {
        area.innerHTML = `<div style="color:#b45309; font-size:12.5px; padding:12px; text-align:center;">${skh.skhEscape(L('Imeshindwa kupakia kazi', 'Failed to load active jobs'))}: ${skh.skhEscape(e.message || '')}</div>`;
    }
};

window.updateHubCategories = function() {
    const groupVal = document.getElementById('servGroupType').value;
    const catSelect = document.getElementById('servHubCategory');
    const subSelect = document.getElementById('servHubSubCategory');
    const isEn = (window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en');
    const taxL = (v) => (window.skhTaxLabel ? window.skhTaxLabel(v) : v);
    const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    const fBox = document.getElementById('hubServiceFiltersBox');
    if (fBox) fBox.style.display = 'none';
    subSelect.innerHTML = `<option value="">${isEn ? '-- Choose Subcategory --' : '-- Chagua Aina Ndogo --'}</option>`;

    if(!groupVal || !skh.serviceDataMap[groupVal]) {
        catSelect.innerHTML = `<option value="">${isEn ? '-- Choose Category --' : '-- Chagua Kategoria --'}</option>`;
        return;
    }

    const categories = Object.keys(skh.serviceDataMap[groupVal]);
    catSelect.innerHTML = `<option value="">${isEn ? '-- Choose Category --' : '-- Chagua Kategoria --'}</option>` +
                          categories.map(c => `<option value="${esc(c)}">${esc(taxL(c))}</option>`).join('');
};

window.updateHubSubcategories = function() {
    const groupVal = document.getElementById('servGroupType').value;
    const catVal = document.getElementById('servHubCategory').value;
    const subSelect = document.getElementById('servHubSubCategory');
    const isEn = (window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en');
    const taxL = (v) => (window.skhTaxLabel ? window.skhTaxLabel(v) : v);
    const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    const fBox = document.getElementById('hubServiceFiltersBox');
    if (fBox) fBox.style.display = 'none';

    if(!groupVal || !catVal || !skh.serviceDataMap[groupVal] || !skh.serviceDataMap[groupVal][catVal]) {
        subSelect.innerHTML = `<option value="">${isEn ? '-- Choose Subcategory --' : '-- Chagua Aina Ndogo --'}</option>`;
        return;
    }

    const subcats = Object.keys(skh.serviceDataMap[groupVal][catVal]);
    subSelect.innerHTML = `<option value="">${isEn ? '-- Choose Subcategory --' : '-- Chagua Aina Ndogo --'}</option>` +
                          subcats.map(s => `<option value="${esc(s)}">${esc(taxL(s))}</option>`).join('');
};

window.generateHubServiceFilters = function() {
    const groupVal = document.getElementById('servGroupType').value;
    const catVal = document.getElementById('servHubCategory').value;
    const subVal = document.getElementById('servHubSubCategory').value;
    const isEn = (window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en');
    const taxL = (v) => (window.skhTaxLabel ? window.skhTaxLabel(v) : v);
    const esc = (v) => String(v || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

    const filterContainer = document.getElementById('hubServiceFiltersBox');
    const filtersArea = document.getElementById('hubServiceFiltersArea');

    if(!subVal || !skh.serviceDataMap[groupVal] || !skh.serviceDataMap[groupVal][catVal] || !skh.serviceDataMap[groupVal][catVal][subVal]) {
        filterContainer.style.display = 'none';
        return;
    }

    const data = skh.serviceDataMap[groupVal][catVal][subVal];

    if(data.filters && data.filters.length > 0) {
        const hintChips = function(filterName) {
            const f = String(filterName || '').toLowerCase();
            if (/urgency/.test(f)) return isEn ? ['Emergency (Today)', 'Within 24h', 'Flexible'] : ['Dharura (Leo)', 'Ndani ya saa 24', 'Muda wowote'];
            if (/frequency/.test(f)) return isEn ? ['One-time', 'Daily', 'Weekly', 'Monthly'] : ['Mara moja', 'Kila siku', 'Kila wiki', 'Kila mwezi'];
            if (/gender/.test(f)) return isEn ? ['Women', 'Men', 'Unisex', 'Kids'] : ['Wanawake', 'Wanaume', 'Wote', 'Watoto'];
            if (/materials (included|provided)|supplies included|equipment provided|tools provided|products provided/.test(f)) return isEn ? ['Included', 'Client provides', 'Negotiable'] : ['Vimejumuishwa', 'Mteja anatoa', 'Maelewano'];
            if (/location.*home|salon/.test(f)) return isEn ? ['At client home', 'At salon / shop', 'Both'] : ['Nyumbani kwa mteja', 'Saluni / dukani', 'Zote mbili'];
            if (/warranty/.test(f)) return isEn ? ['30 days', '3 months', '6 months', '1 year'] : ['Siku 30', 'Miezi 3', 'Miezi 6', 'Mwaka 1'];
            if (/interior\/exterior|indoor\/outdoor/.test(f)) return isEn ? ['Indoor', 'Outdoor', 'Both'] : ['Ndani', 'Nje', 'Zote mbili'];
            if (/language/.test(f)) return isEn ? ['Swahili', 'English', 'Swahili & English'] : ['Kiswahili', 'Kiingereza', 'Kiswahili na Kiingereza'];
            if (/insurance/.test(f)) return isEn ? ['NHIF', 'Private Insurance', 'Cash / Mobile'] : ['NHIF', 'Bima Binafsi', 'Taslimu / Simu'];
            if (/delivery|pickup/.test(f)) return isEn ? ['Pickup & delivery', 'Drop-off only', 'On-site'] : ['Kuchukua na kuleta', 'Kuleta tu', 'Mahali husika'];
            if (/platform/.test(f)) return ['Instagram', 'TikTok', 'Facebook', 'WhatsApp', 'Google', 'YouTube'];
            if (/phase/.test(f)) return isEn ? ['Single Phase', 'Three Phase'] : ['Single Phase', 'Three Phase'];
            if (/shift/.test(f)) return isEn ? ['Day shift', 'Night shift', '24/7'] : ['Mchana', 'Usiku', 'Saa 24/7'];
            return [];
        };
        let inputsHtml = '';
        data.filters.forEach((f, idx) => {
            const label = taxL(f);
            const chips = hintChips(f);
            const chipsHtml = chips.length ? `<div class="skh-svc-chips" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;">${chips.map(ch => `<button type="button" class="skh-qs-chip" data-svc-chip="${idx}" data-svc-val="${esc(ch)}">${esc(ch)}</button>`).join('')}</div>` : '';
            const ph = isEn ? `Enter ${label}...` : `Jaza ${label}...`;
            inputsHtml += `
            <div style="margin-top:10px;"> <label style="font-size:12.5px; font-weight:700; color:#334155; display:block; margin-bottom:3px;">${esc(label)} *</label> <input type="text" class="hub-service-filter-input" data-filter="${esc(f)}" data-svc-idx="${idx}" placeholder="${esc(ph)}" style="width:100%; padding:10px; border-radius:8px; border:1px solid #cbd5e1; outline:none; background:white; box-sizing:border-box;" required>${chipsHtml} </div>`;
        });
        filtersArea.innerHTML = inputsHtml;
        if (typeof filtersArea.querySelectorAll === 'function') {
            filtersArea.querySelectorAll('[data-svc-chip]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const inp = filtersArea.querySelector(`.hub-service-filter-input[data-svc-idx="${btn.dataset.svcChip}"]`);
                    if (inp) { inp.value = btn.dataset.svcVal || ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
                    btn.parentElement.querySelectorAll('.skh-qs-chip').forEach(b => b.classList.toggle('is-on', b === btn));
                });
            });
        }
        filterContainer.style.display = 'block';
    } else {
        filterContainer.style.display = 'none';
    }
};

/* ============================================================================
   [PART 4 FOLLOW-UP 2026-11-24] KUHARIRI HUDUMA ILIYOPO (K-7)
   Fomu ILE ILE (#serviceForm) inatumika; hakuna fomu ya pili na hakuna ujenzi
   mwingine. Update inaenda kwenye hati ILE ILE (hakuna tangazo la pili), na
   haiwezi kubadilisha status/publicationStatus/userId/createdAt.
   ============================================================================ */
const SERVICE_EDIT = { id: null, doc: null, busy: false, lastOkAt: 0, original: null };
window.__skhServiceEditState = SERVICE_EDIT;

function svcEl(id) { return document.getElementById(id); }
function svcSet(id, value) { var el = svcEl(id); if (el) el.value = value == null ? '' : String(value); }
function svcCheck(id, on) { var el = svcEl(id); if (el) el.checked = !!on; }

function svcFormShell() {
    // Hifadhi maandishi ya awali (kwa ajili ya kurudisha hali ya "Sajili").
    if (!SERVICE_EDIT.original) {
        var h3 = document.querySelector('#serviceForm h3');
        var btn = svcEl('btnSubmitHubService');
        SERVICE_EDIT.original = { title: h3 ? h3.innerHTML : '', btn: btn ? btn.innerHTML : '' };
    }
}
function svcSetFormMode(on, title) {
    svcFormShell();
    var h3 = document.querySelector('#serviceForm h3');
    var btn = svcEl('btnSubmitHubService');
    if (h3) h3.innerHTML = on ? ' Hariri Huduma' : SERVICE_EDIT.original.title;
    if (btn) btn.innerHTML = on ? ' HIFADHI MABADILIKO' : SERVICE_EDIT.original.btn;
    var note = svcEl('serviceEditNote');
    if (on && !note) {
        var form = svcEl('serviceForm');
        var head = document.querySelector('#serviceForm h3');
        if (form && head) {
            note = document.createElement('div');
            note.id = 'serviceEditNote';
            note.setAttribute('style', 'background:#f0fdf4;border:1px solid #bbf7d0;color:#14532d;border-radius:10px;padding:10px;font-size:12.5px;font-weight:800;margin:0 0 12px;text-align:left;');
            note.textContent = 'Unahariri huduma iliyopo' + (title ? ': ' + title : '') + '. Hali ya uchapishaji haitabadilika.';
            head.insertAdjacentElement('afterend', note);
        }
    } else if (!on && note && note.parentNode) {
        note.parentNode.removeChild(note);
    }
}

window.skhServiceEditCancel = function () {
    SERVICE_EDIT.id = null; SERVICE_EDIT.doc = null; SERVICE_EDIT.busy = false;
    svcSetFormMode(false);
    var f = svcEl('serviceForm'); if (f) f.reset();
    try { window.updateHubCategories(); } catch (e) {}
};

/* "Ongeza Huduma" — hakikisha hali ya uhariri imetolewa kabla ya kuunda mpya. */
window.skhServiceFormNew = function () {
    window.skhServiceEditCancel();
    if (typeof window.showForm === 'function') window.showForm('serviceForm');
};

window.skhServiceEditOpen = async function (id) {
    if (!id) return;
    if (skh.requireAuth && !skh.requireAuth()) return;
    var me = skh.currentUser && skh.currentUser.uid;
    var snap;
    try {
        snap = await skh.getDoc(skh.doc(skh.db, 'services', id));
    } catch (e) {
        alert(serviceUpdateErrorText(e));
        return;
    }
    if (!snap || (snap.exists && !snap.exists())) { alert('Huduma hii haipo tena.'); return; }
    var doc = Object.assign({ id: id }, (snap.data && snap.data()) || {});
    var guard = serviceEditGuard(doc, me);
    if (!guard.ok) {
        alert(guard.error === 'forbidden' ? 'Huduma hii si yako — huwezi kuihariri.'
            : guard.error === 'no_owner' ? 'Huduma hii haina mmiliki aliyesajiliwa — haiwezi kuhaririwa hapa.'
            : guard.error === 'auth' ? 'Ingia kwanza ili kuhariri huduma.'
            : 'Huduma hii haipo tena.');
        return;
    }

    if (typeof window.showForm === 'function') window.showForm('serviceForm');
    var vals = serviceEditSnapshot(doc);

    /* 1) kundi -> kategoria -> aina ndogo -> vigezo (mpangilio ule ule wa fomu) */
    svcSet('servGroupType', vals.groupType);
    try { window.updateHubCategories(); } catch (e) {}
    svcSet('servHubCategory', vals.category);
    try { window.updateHubSubcategories(); } catch (e) {}
    svcSet('servHubSubCategory', vals.subCategory);
    try { window.generateHubServiceFilters(); } catch (e) {}

    /* 2) vigezo vya taxonomy vilivyohifadhiwa (data halisi pekee) */
    Object.keys(vals.filters).forEach(function (key) {
        var inputs = document.querySelectorAll('#hubServiceFiltersArea .hub-service-filter-input');
        for (var i = 0; i < inputs.length; i++) {
            if (inputs[i].getAttribute('data-filter') === key) { inputs[i].value = vals.filters[key]; break; }
        }
    });

    /* 3) sehemu nyingine zote */
    svcSet('servHubTitle', vals.title);
    svcSet('servHubPrice', vals.price);
    svcSet('servPricingModel', vals.pricingModel);
    svcSet('servAvailability', vals.availabilityStatus);
    svcSet('servHubDesc', vals.description);
    svcSet('servHubLocation', vals.location);
    svcCheck('servTravelAvailable', vals.travelAvailable);
    svcCheck('servNegoAllowed', vals.negotiationAllowed);
    var fileEl = svcEl('servHubImage');
    if (fileEl && fileEl.value) { try { fileEl.value = ''; } catch (e) {} }   // picha ya zamani inabaki kwenye hati

    /* 4) nchi + mkoa (orodha ya mikoa inategemea nchi) */
    var countryEl = svcEl('servHubCountry');
    if (countryEl && vals.countryCode) {
        countryEl.value = vals.countryCode;
        try { countryEl.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        svcSet('servHubRegion', vals.region);
    } else if (countryEl) {
        try { countryEl.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        svcSet('servHubRegion', '');
    }

    SERVICE_EDIT.id = id;
    SERVICE_EDIT.doc = doc;
    SERVICE_EDIT.busy = false;
    SERVICE_EDIT.lastOkAt = 0;
    svcSetFormMode(true, vals.title);
};

window.submitSokohaiService = async function(event) {
    if(event) event.preventDefault();
    if(!skh.requireAuth()) return;

    const btn = document.getElementById('btnSubmitHubService');
    const title = document.getElementById('servHubTitle').value.trim();
    const grp = document.getElementById('servGroupType').value;
    const cat = document.getElementById('servHubCategory').value;
    const sub = document.getElementById('servHubSubCategory').value;
    const price = parseFloat(document.getElementById('servHubPrice').value) || 0;
    const desc = document.getElementById('servHubDesc').value.trim();
    const loc = document.getElementById('servHubLocation').value.trim();

    // [2026-11-06] Bei inahitajika isipokuwa mfumo wa bei ni "kadirio" au "inajadiliwa".
    const pricingModelSel = ((document.getElementById('servPricingModel') || {}).value || 'fixed').toLowerCase();
    const priceRequired = pricingModelSel !== 'quotation_required' && pricingModelSel !== 'negotiable';
    if (!title || !grp || !cat || !sub || !desc || !loc || (priceRequired && price <= 0)) {
        alert(priceRequired && price <= 0 && title && desc && loc
            ? " Weka bei (au chagua 'Kadirio linahitajika' / 'Inajadiliwa' kwenye mfumo wa bei)."
            : " jaza sehemu zote zenye alama ya nyota (*).");
        return;
    }

    // Kusanya vigezo vya kipekee vya kila aina ya huduma
    let filtersObj = {};
    document.querySelectorAll('.hub-service-filter-input').forEach(inp => {
        const key = inp.getAttribute('data-filter');
        if (inp.value.trim() !== '') {
            filtersObj[key] = inp.value.trim();
        }
    });

    /* [PART 4 FOLLOW-UP 2026-11-24] Thamani MOJA zinazotumika kwa kuunda na kuhariri. */
    const editValues = {
        title: title, groupType: grp, category: cat, subCategory: sub,
        description: desc, location: loc, price: price,
        pricingModel: pricingModelSel,
        availabilityStatus: ((document.getElementById('servAvailability') || {}).value || ''),
        travelAvailable: !!((document.getElementById('servTravelAvailable') || {}).checked),
        negotiationAllowed: (function () { var el = document.getElementById('servNegoAllowed'); return el ? !!el.checked : true; })(),
        filters: filtersObj,
        image: ''
    };
    const editCountry = (typeof window.skhListingCountryFields === 'function') ? window.skhListingCountryFields('servHub') : {};
    editValues.countryCode = editCountry.countryCode || '';
    editValues.region = editCountry.region || '';

    /* Ukaguzi wa sehemu za lazima kwa UHARIRI (kanuni zile zile za kuunda). */
    if (SERVICE_EDIT.id) {
        const editErrors = validateServiceUpdate(editValues);
        if (editErrors.length) {
            const labels = { title: 'Kichwa', groupType: 'Kundi', category: 'Kategoria', subCategory: 'Aina ndogo', description: 'Maelezo', location: 'Eneo', price: 'Bei' };
            alert(' Sehemu hizi zinahitajika kabla ya kuhifadhi: ' + editErrors.map(k => labels[k] || k).join(', ') + '.');
            return;
        }
    }

    /* Kizuizi cha kutuma mara mbili (bonyeza mara mbili / kurudia haraka). */
    if (serviceSubmitGate(SERVICE_EDIT, Date.now()).blocked) return;

    const origText = btn.innerHTML;
    btn.innerHTML = SERVICE_EDIT.id ? " Inahifadhi..." : " Inachapisha...";
    btn.disabled = true;
    SERVICE_EDIT.busy = true;

    try {
        const imageUrl = await skh.uploadImage('servHubImage');

        /* [PART 4 FOLLOW-UP 2026-11-24] UHARIRI: update kwenye hati ILE ILE.
           Patch haina status/publicationStatus/userId/createdAt — hali ya uchapishaji
           na umiliki haviwezi kubadilishwa kwa kuhariri. */
        if (SERVICE_EDIT.id) {
            const built = buildServiceUpdate(Object.assign({}, editValues, { image: imageUrl || '' }), SERVICE_EDIT.doc);
            if (!built.ok) {
                alert(' Sehemu zifuatazo hazijakamilika: ' + built.errors.join(', ') + '.');
                return;
            }
            await skh.updateDoc(skh.doc(skh.db, 'services', SERVICE_EDIT.id), built.patch);
            SERVICE_EDIT.lastOkAt = Date.now();
            const editedTitle = built.patch.title;
            window.skhServiceEditCancel();
            if (skh._feedCache && skh._feedCache.clear) skh._feedCache.clear();
            if (typeof window.skhRefreshHomeListings === 'function') { try { await window.skhRefreshHomeListings(); } catch (eR) {} }
            alert(' MABADILIKO YAMEHIFADHIWA!\nHuduma "' + editedTitle + '" imesasishwa. Hali ya uchapishaji haijabadilishwa.');
            closeModals();
            if (typeof window.loadHubDetailedMyServices === 'function') { try { await window.loadHubDetailedMyServices(); } catch (eL) {} }
            return;
        }

        const svcPayload = {
            title: title,
            price: price,
            groupType: grp,
            category: cat, 
            subCategory: sub,
            filters: filtersObj,
            description: desc,
            location: loc,
            ...((typeof window.skhListingCountryFields === 'function') ? window.skhListingCountryFields('servHub') : {}),   // [LOCATION 2026-11-21]
            // Service discovery fields are factual choices from this form. Legacy
            // documents remain valid and simply omit unsupported filters/labels.
            pricingModel: (document.getElementById('servPricingModel') || {}).value || 'fixed',
            availabilityStatus: (document.getElementById('servAvailability') || {}).value || '',
            travelAvailable: !!((document.getElementById('servTravelAvailable') || {}).checked),
            image: imageUrl || '', // [PRIVACY 2026-11-21] no third-party placeholder URL stored
            // [NEGO LOCK §21/§22] Provider Settings — kweli iliyo kwenye doc la huduma.
            negotiationAllowed: (function(){ var el = document.getElementById('servNegoAllowed'); return el ? !!el.checked : true; })(),
            createdAt: new Date().toISOString()
        };
        if (window.SKHAdminHierarchy && typeof window.SKHAdminHierarchy.buildServiceIndexFields === 'function') {
            const sIdx = window.SKHAdminHierarchy.buildServiceIndexFields(svcPayload);
            svcPayload.activeRegions = sIdx.activeRegions;
            svcPayload.serviceKey = sIdx.serviceKey;
            if (!svcPayload.availabilityStatus) svcPayload.availabilityStatus = sIdx.availabilityStatus;
        }
        const docId = await skh.saveData('services', svcPayload);

        if (docId) {
            SERVICE_EDIT.lastOkAt = Date.now();
            alert(` HUDUMA IMESAJILIWA!\nHuduma yako ya "${title}" imesajiliwa kikamilifu kwenye database ya Sokohai Huduma Hub.`);
            document.getElementById('serviceForm').reset();
            closeModals();
            if (typeof loadProviderDashboard === 'function') {
                loadProviderDashboard(); // Sasisha dashbodi ya mtoa huduma
            }
        }
    } catch (e) {
        alert(SERVICE_EDIT.id ? serviceUpdateErrorText(e) : (" Imeshindwa kusajili: " + e.message));
    } finally {
        SERVICE_EDIT.busy = false;
        btn.innerHTML = origText;
        btn.disabled = false;
    }
};



window.initExecutiveControlTowerCharts = function(data) {
    // Row 2: Revenue Trend Area Chart
    window.safeCreateChart('revenueTrendAreaChart', {
        type: 'line',
        data: {
            labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
            datasets: [{
                label: 'Revenue (TSh)',
                data: [4200000, 5800000, 6100000, 8400000, 9500000, data.totalSales || 12845300],
                borderColor: '#6366f1',
                backgroundColor: 'rgba(99, 102, 241, 0.2)',
                fill: true,
                tension: 0.4
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    // Row 3: Donut 1 - Sales Channels
    window.safeCreateChart('salesChannelsDonutChart', {
        type: 'doughnut',
        data: {
            labels: ['POS 40%', 'Online 35%', 'Agent 15%', 'Others 10%'],
            datasets: [{
                data: [40, 35, 15, 10],
                backgroundColor: ['#3b82f6', '#a855f7', '#10b981', '#cbd5e1']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
    });

    // Row 3: Pie 2 - Revenue Sources
    window.safeCreateChart('revenueSourcesPieChart', {
        type: 'pie',
        data: {
            labels: ['POS', 'Online', 'Agents', 'Services', 'Transport'],
            datasets: [{
                data: [45, 25, 15, 10, 5],
                backgroundColor: ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#dc2626']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    // Row 3: Donut 3 - Inventory Health
    window.safeCreateChart('inventoryHealthDonutChart', {
        type: 'doughnut',
        data: {
            labels: ['Healthy 70%', 'Low Stock 20%', 'Out Stock 10%'],
            datasets: [{
                data: [70, 20, 10],
                backgroundColor: ['#10b981', '#ea580c', '#ef4444']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
    });

    // Row 4: Horizontal Bar 1 - Top Products
    window.safeCreateChart('topProductsHorizontalBarChart', {
        type: 'bar',
        data: {
            labels: ['Sugar Bag', 'HP Laptop', 'Samsung A55'],
            datasets: [{
                label: 'Sales (TSh)',
                data: [3500000, 2800000, 1500000],
                backgroundColor: '#3b82f6'
            }]
        },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false }
    });

    // Row 4: Horizontal Bar 2 - Top Branches
    window.safeCreateChart('topBranchesHorizontalBarChart', {
        type: 'bar',
        data: {
            labels: ['Dar Branch', 'Mwanza Branch', 'Arusha Branch'],
            datasets: [{
                label: 'Sales Vol',
                data: [7200000, 4100000, 2800000],
                backgroundColor: '#f59e0b'
            }]
        },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false }
    });

    // Row 5: Cash Flow Double Bar Chart
    window.safeCreateChart('cashFlowDoubleBarChart', {
        type: 'bar',
        data: {
            labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
            datasets: [
                { label: 'Cash In', data: [4.2, 5.8, 6.1, 8.4, 9.5, 12.8], backgroundColor: '#10b981' },
                { label: 'Cash Out', data: [2.1, 3.4, 3.9, 4.8, 5.1, 6.4], backgroundColor: '#ef4444' }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    // Row 6: Delivery Success Donut
    window.safeCreateChart('deliverySuccessDonutChart', {
        type: 'doughnut',
        data: {
            labels: ['Success 90%', 'Failed 10%'],
            datasets: [{
                data: [90, 10],
                backgroundColor: ['#10b981', '#dc2626']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
    });

    // Row 6: Delivery Trend Line
    window.safeCreateChart('deliveryTrendLineChart', {
        type: 'line',
        data: {
            labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
            datasets: [{
                label: 'Deliveries',
                data: [15, 24, 18, 30, 25],
                borderColor: '#3b82f6',
                fill: false
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    // Row 6: Delivery Regions Bar Chart
    window.safeCreateChart('deliveryRegionsBarChart', {
        type: 'bar',
        data: {
            labels: ['Dar', 'Mwanza', 'Arusha'],
            datasets: [{
                label: 'Shipments',
                data: [85, 34, 12],
                backgroundColor: '#a855f7'
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    // Row 7: Escrow Distribution Donut
    window.safeCreateChart('escrowDistributionDonutChart', {
        type: 'doughnut',
        data: {
            labels: ['Held', 'Released', 'Pending'],
            datasets: [{
                data: [15, 80, 5],
                backgroundColor: ['#ea580c', '#10b981', '#cbd5e1']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
    });

    // Row 7: Escrow Flow Trend Line
    window.safeCreateChart('escrowFlowTrendLineChart', {
        type: 'line',
        data: {
            labels: ['01 Jun', '05 Jun', '09 Jun', '13 Jun', '17 Jun', '19 Jun'],
            datasets: [{
                label: 'Escrow Movement (TSh)',
                data: [400000, 800000, 600000, 1100000, 1500000, 1280000],
                borderColor: '#10b981',
                fill: false
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
};

/* [DATA INTEGRITY 2026-11-03] Charts za Product Analytics sasa zinatokana na data
   halisi (`products`). Chart isiyo na chanzo HAICHORWI kwa namba za kubuni —
   canvas yake inabadilishwa na maelezo "Hakuna data" + sababu. */
window.skhChartNoData = window.skhChartNoData || function (canvasId, msg) {
    try {
        const cv = document.getElementById(canvasId);
        if (!cv || cv.dataset.skhNoData === '1') return;
        const note = document.createElement('div');
        note.setAttribute('data-skh-nodata-for', canvasId);
        note.textContent = msg || 'Hakuna data iliyopakiwa kwa chart hii.';
        note.style.cssText = 'display:flex;align-items:center;justify-content:center;min-height:90px;height:100%;'
            + 'color:#7E9A91;font-size:12px;text-align:center;padding:10px;line-height:1.4;';
        cv.dataset.skhNoData = '1';
        cv.replaceWith(note);
    } catch (e) { }
};

window.initProductAnalyticsCharts = function (data) {
    const snap = (data && data.prodSnap) || (window.dashboardCachedData && window.dashboardCachedData.prodSnap) || null;
    const rows = [];
    try { if (snap && typeof snap.forEach === 'function') snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data() || {}))); } catch (e) { }
    if (!rows.length) return;   // empty state inaonyeshwa na ukurasa wenyewe

    const num = (v) => parseFloat(v) || 0;
    const chart = (id, cfg) => { try { window.safeCreateChart(id, cfg); } catch (e) { } };

    /* 1. Mgawanyo wa kategoria — data halisi */
    const cats = {};
    rows.forEach(p => { const c = String(p.category || '').trim(); if (c) cats[c] = (cats[c] || 0) + 1; });
    const catKeys = Object.keys(cats);
    if (catKeys.length) {
        chart('chart_pCategories', {
            type: 'pie',
            data: {
                labels: catKeys.map(c => c + ' (' + cats[c] + ')'),
                datasets: [{ data: catKeys.map(c => cats[c]), backgroundColor: ['#3b82f6', '#f59e0b', '#10b981', '#4D91AA', '#cbd5e1'], borderWidth: 0 }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    /* 2. Afya ya stoo — data halisi */
    let healthy = 0, low = 0, out = 0;
    rows.forEach(p => {
        const stock = num(p.stock);
        const limit = parseInt(p.lowStockAlert, 10) || 5;
        if (stock <= 0) out++;
        else if (stock <= limit) low++;
        else healthy++;
    });
    chart('chart_pHealth', {
        type: 'doughnut',
        data: {
            /* [STAGE B] lebo za legend kwa Kiswahili (hesabu hazijabadilishwa) */
            labels: ['Nzuri ' + healthy, 'Stoo chini ' + low, 'Stoo imeisha ' + out],
            datasets: [{ data: [healthy, low, out], backgroundColor: ['#10b981', '#f59e0b', '#dc2626'] }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
    });

    /* 3. Charts zinazohitaji vyanzo VISIVYOPAKIWA hapa: hazichorwi kwa namba za kubuni */
    const needsSales = 'Inahitaji ripoti za mauzo (posReports) — hazipakiwi kwenye ukurasa huu.';
    const needsVisitors = 'Inahitaji data ya wageni/wanaoangalia — haipo kwenye mfumo wa ukurasa huu.';
    [
        ['chart_pRevenue', needsSales],
        ['chart_pProfit', needsSales],
        ['chart_pDemand', 'Inahitaji historia ya mauzo kwa kipindi — haipo.'],
        ['chart_pViews', needsVisitors],
        ['chart_pConversion', needsVisitors],
        ['chart_pRatings', 'Inahitaji data ya tathmini za wateja — haipo kwenye ukurasa huu.'],
        ['chart_pReturns', 'Inahitaji rekodi za kurudisha bidhaa — hazipakiwi hapa.'],
        ['chart_pReturnsDonut', 'Inahitaji rekodi za kurudisha bidhaa — hazipakiwi hapa.'],
        ['chart_pLifecycle', 'Inahitaji historia ya maisha ya bidhaa kwa kipindi — haipo.']
    ].forEach(([id, msg]) => { if (typeof window.skhChartNoData === 'function') window.skhChartNoData(id, msg); });
};

// ---------------------------------------------------------------------------
// Advertiser Billing & Payments — intentional UI-only Coming Soon state.
// No collection, pricing calculation, wallet, checkout, or payment call exists here.
// ---------------------------------------------------------------------------
window.skhOpenAdvertiserDashboard = function () {
    if (!skh.currentUser) {
        if (typeof window.openAuthModal === 'function') window.openAuthModal();
        return;
    }
    try { if (typeof window.closeModals === 'function') window.closeModals(); } catch (e) {}
    var modal = document.getElementById('advertiserDashboardModal');
    if (!modal) return;
    modal.style.display = 'flex';
    try { if (typeof window.skhApplyIcons === 'function') window.skhApplyIcons(modal); } catch (e) {}
};

window.skhCloseAdvertiserDashboard = function () {
    var modal = document.getElementById('advertiserDashboardModal');
    if (modal) modal.style.display = 'none';
};

window.skhAdvertiserBack = function () {
    if (typeof window.skhBack === 'function') {
        window.skhBack();
        return;
    }
    window.skhCloseAdvertiserDashboard();
};

window.skhOpenAdvertiserBillingSoon = function () {
    var modal = document.getElementById('advertiserBillingSoonModal');
    if (!modal) return;
    modal.style.display = 'flex';
    try { if (typeof window.skhApplyIcons === 'function') window.skhApplyIcons(modal); } catch (e) {}
};

window.skhCloseAdvertiserBillingSoon = function () {
    var modal = document.getElementById('advertiserBillingSoonModal');
    if (modal) modal.style.display = 'none';
};

// Company Ads remains informational only; no external campaign workflow exists.
window.skhOpenCompanyAdsSoon = function () {
    var modal = document.getElementById('companyAdsSoonModal');
    if (modal) modal.style.display = 'flex';
};
window.skhCloseCompanyAdsSoon = function () {
    var modal = document.getElementById('companyAdsSoonModal');
    if (modal) modal.style.display = 'none';
};
