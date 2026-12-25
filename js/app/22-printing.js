/* ==== js/app/22-printing.js ==== */
import { skh } from './00-bootstrap.js';

window.renderSokoHaiAccountMenu = function(){
    const modal=document.getElementById('sidebarMenuModal'); if(!modal) return;
    modal.className='overlay-menu skh-account-menu';
    modal.style.display='flex';
    modal.style.zIndex='100005';
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const name=skh.currentUserData?.fullName || skh.currentUser?.displayName || L('Mtumiaji wa SokoHai', 'SokoHai User');
    const email=skh.currentUser?.email || skh.currentUserData?.phone || L('Mipangilio ya akaunti', 'Account settings');
    const photo=skh.currentUserData?.photoURL || skh.currentUser?.photoURL || '';

    // ==== MENU MOJA IMARA (hakuna duplicates): Soko + Usimamizi + SokoPay + Account ====
    // sehemu kuu zinaonekana wazi; sehemu za akaunti zinakunjwa kwa asili (ili isiwe ndefu)
    // [NAV 2026-11-24] Each destination appears ONCE across the whole interface. Removed from this drawer because the
    // permanent navigation already has them: Soko Huru / Bidhaa / Huduma / Usafiri (bottom bar on phones, left rail on
    // desktop), Inbox (the Chat tab) and Taarifa (the bell in the header). skhSidebarGo(key) still knows every key.
    const quick = [
        [L('Usimamizi', 'Dashboards'), false, [
            ['mode_buyer','', L('Dashibodi ya Mnunuzi', 'Buyer Dashboard'), L('Shughuli, oda na biashara zako binafsi', 'Your personal activity, orders and deals')],
            ['mode_seller','', L('Muuzaji wa Bidhaa', 'Product Seller'), L('Duka, stoo, mauzo na madeni', 'Store, stock, sales and debts')],
            ['mode_provider','', L('Mtoa Huduma / Fundi', 'Service Provider'), L('Kazi, mikataba na mapato ya ufundi', 'Jobs, contracts and service earnings')],
            ['mode_driver','', L('Msafirishaji', 'Transport Carrier'), L('Safari, mizigo, tokeni na mapato', 'Trips, cargo, tokens and earnings')],
            ['mode_agent','', L('Wakala SokoHai', 'SokoHai Agent'), L('Sajili wanachama na maduka karibu nawe', 'Register members and nearby shops')],
            ['mode_advertiser','','Advertiser', L('Eneo la kampeni na matangazo ya biashara', 'Campaign workspace for your brand')],
            ['mode_admin','', L('Msimamizi', 'Admin'), L('Dhibiti mfumo mzima na mapato', 'Manage platform operations and revenue')]
        ]],
        [L('SokoPay & Fedha', 'SokoPay & Finance'), false, [
            ['sokopay','', L('SokoPay Escrow', 'SokoPay Escrow'), L('Malipo salama na mikataba ya escrow', 'Protected payments and escrow contracts')],
            ['wallet','', L('Pochi ya SokoPay', 'SokoPay Wallet'), L('Salio lako na njia za malipo', 'Your balance and payout methods')],
            ['token','', L('Kituo cha Tokeni', 'Token Center'), L('Tokeni za mizigo na uhakiki', 'Cargo custody tokens and verification')]
        ]],
        [L('Shughuli Zangu', 'My Activity'), false, [
            ['orders','', L('Oda Zangu', 'My Orders'), L('Oda na safari zako', 'Your orders and shipment tracking')],
            ['saved','', L('Vilivyohifadhiwa', 'Saved Items'), L('Bidhaa na huduma ulizopenda', 'Items and services you bookmarked')],
            ['kamusi','', L('Kamusi ya SokoHai', 'SokoHai Dictionary'), L('Maana ya alama, istilahi na miongozo', 'Meaning of icons, terms and guides')]
        ]]
    ];
    // [NAV 2026-11-23] one entry per destination. These account items open exactly the same screen as an entry that is
    // already in the drawer: 'profile' = "Akaunti Yangu" at the top (82-home-header-actions), 'notifications' = Mawasiliano
    // › Taarifa, 'payment_methods' = SokoPay & Finance › SokoPay Wallet (both openUserPaymentModal). They stay in
    // sokohaiAccountMenuItems, so openSokoHaiAccountSetting(key) and deep links keep working; an emptied section is dropped.
    // [NAV 2026-11-24] 'language' = the "Lugha" row at the top (its SW/EN chip switches, the row opens the Language Center).
    // The Account section keeps only verification and identity, so it is named for that ("Akaunti Yangu" is the top row).
    const DRAWER_DUPES = { profile: 1, notifications: 1, payment_methods: 1, language: 1 };
    const SEC_LABEL = { Account: 'Uthibitisho na Utambulisho' };
    const account = window.sokohaiAccountMenuItems
        .map(sec => [SEC_LABEL[sec.section] || sec.section, true, sec.items.filter(it => !DRAWER_DUPES[it[0]])])
        .filter(sec => sec[2].length);

    const secHtml = function(title, collapsed, items, accountItem) {
        const body = items.map(function(it) {
            const key = it[0], ico = it[1], rawLabel = it[2], sub = it[3];
            const label = key === 'mode_advertiser' ? L('Mtangazaji', 'Advertiser') : rawLabel;
            if (accountItem) {
                return `<button class="skh-menu-item" onclick="window.openSokoHaiAccountSetting('${key}')"><span class="ico">${ico}</span><span class="txt"><b>${label}</b><small>${sub}</small></span><span class="chev">›</span></button>`;
            }
            return `<button class="skh-menu-item" onclick="window.skhSidebarGo('${key}')"><span class="ico">${ico}</span><span class="txt"><b>${label}</b><small>${sub}</small></span><span class="chev">›</span></button>`;
        }).join('');
        return `<div class="skh-menu-sec"><div class="skh-menu-sec-h ${collapsed ? '' : 'open'}" onclick="this.classList.toggle('open'); this.nextElementSibling.classList.toggle('skh-sec-hidden');"><span>${title}</span><span class="skh-sec-chev">▾</span></div><div class="skh-menu-sec-body ${collapsed ? 'skh-sec-hidden' : ''}">${body}</div></div>`;
    };

    modal.innerHTML = `<div class="skh-menu-drawer"><div class="skh-menu-head"><div class="skh-menu-top"><b><span class="skh-ico" data-ico="menu"></span> SOKOHAI</b><button class="skh-menu-close" onclick="window.closeModals()" aria-label="${skh.skhEscape(L('Funga', 'Close'))}"><span class="skh-ico" data-ico="x"></span></button></div><div class="skh-user-card"><img src="${skh.skhEscape(photo)}" onerror="this.style.display='none'"><div><b id="sidebarUserName" data-user-content>${skh.skhEscape(name)}</b><small id="sidebarUserPic">${skh.skhEscape(email)}</small><div style="display:flex; gap:10px; margin-top:6px; font-size:12.5px; font-weight:900;"><span style="color:var(--gold);">${skh.skhEscape(L('SALIO:', 'WALLET:'))} <b id="sidebarWallet">TZS 0</b></span><span style="color:#00e5ff;">${skh.skhEscape(L('TOKENI:', 'TOKENS:'))} <b id="sidebarTokens">0</b></span></div></div></div></div><div class="skh-menu-scroll">${quick.map(function(s){ return secHtml(s[0], s[1], s[2], false); }).join('')}<div class="skh-menu-divider"></div>${account.map(function(s){ return secHtml(s[0], s[1], s[2], true); }).join('')}<button class="skh-menu-item skh-logout" onclick="window.openSokoHaiAccountSetting('logout')"><span class="ico"></span><span class="txt"><b>${skh.skhEscape(L('Ondoka', 'Log out'))}</b><small>${skh.skhEscape(L('Ondoka kwenye kifaa hiki au badili akaunti', 'Sign out, sign out all devices, or switch account'))}</small></span><span class="chev">›</span></button></div></div>`;

    // Jasasisha salio/tokens kwenye kadi ya mtumiaji (kama data ipo)
    const wEl = document.getElementById('sidebarWallet');
    const tEl = document.getElementById('sidebarTokens');
    if (wEl && skh.currentUserData && typeof skh.currentUserData.walletBalance !== 'undefined') wEl.innerText = "TZS " + (skh.currentUserData.walletBalance || 0).toLocaleString();
    if (tEl && skh.currentUserData && typeof skh.currentUserData.tokens !== 'undefined') tEl.innerText = (skh.currentUserData.tokens || 0).toLocaleString();
};

// [SIDEBAR FIX] Kitufe kimoja kinachofungua menu na kupeleka mtumiaji sehemu husika
// — inaondoa kurudia/rudufu ya handlers kwenye kila onclick.
window.skhSidebarGo = function(key) {
    try { if (typeof window.closeModals === 'function') window.closeModals(); } catch(e) {}

    const feedGo = function(col) {
        if (skh.currentMode !== 'buyer' && typeof window.switchMode === 'function') {
            try { window.switchMode('buyer'); } catch(e) {}
        }
        if (typeof skh.loadMainFeed === 'function') skh.loadMainFeed(col);
    };
    const modeGo = function(m) {
        if (typeof window.switchMode === 'function') window.switchMode(m);
    };

    const map = {
        feed_all:      function(){ feedGo('all'); },
        feed_products: function(){ feedGo('products'); },
        feed_services: function(){ feedGo('services'); },
        feed_drivers:  function(){ feedGo('drivers'); },
        mode_buyer:    function(){ if (typeof window.skhOpenMySokoHai === 'function') window.skhOpenMySokoHai('overview'); },
        mode_seller:   function(){ modeGo('seller'); },
        mode_provider: function(){ modeGo('provider'); },
        mode_driver:   function(){ modeGo('driver'); },
        mode_agent:    function(){ modeGo('agent'); },
        mode_advertiser:function(){ if (typeof window.skhOpenAdvertiserDashboard === 'function') window.skhOpenAdvertiserDashboard(); },
        mode_admin:    function(){ modeGo('admin'); },
        sokopay:        function(){ if (typeof window.openSokoPay === 'function') window.openSokoPay(); },
        wallet:        function(){ if (typeof window.openUserPaymentModal === 'function') window.openUserPaymentModal(); },
        token:         function(){ if (typeof window.openLogisticsTokenModal === 'function') window.openLogisticsTokenModal(); },
        orders:        function(){ if (typeof window.openBuyerOrdersModal === 'function') window.openBuyerOrdersModal(); },
        inbox:         function(){ if (typeof window.openChatList === 'function') window.openChatList(); },
        notifications: function(){ if (typeof window.openNotifications === 'function') window.openNotifications(); },
        saved:         function(){ if (typeof window.skhOpenMySokoHai === 'function') window.skhOpenMySokoHai('saved'); else if (typeof window.openSavedItems === 'function') window.openSavedItems(); },
        kamusi:        function(){ if (typeof window.skhOpenKamusi === 'function') window.skhOpenKamusi(); }
    };
    const fn = map[key];
    if (typeof fn === 'function') fn();
};

window.openSidebarMenu = function(){
    // [NAV-AUTH] ingia kwanza, kisha menyu ya akaunti inafunguka yenyewe
    if(!skh.currentUser) { if (skh.requireAuth) skh.requireAuth(function(){ window.openSidebarMenu(); }); else if(typeof window.openAuthModal==='function') window.openAuthModal(); return; }
    window.closeModals && window.closeModals();
    window.renderSokoHaiAccountMenu();
};

window.ensureSokoHaiAccountSettingModal = function(){
    let m=document.getElementById('sokohaiAccountSettingModal');
    if(m) return m;
    m=document.createElement('div'); m.id='sokohaiAccountSettingModal'; m.className='overlay-menu'; m.style.cssText='z-index:100006;display:none;background:rgba(15,23,42,.55);';
    document.body.appendChild(m); return m;
};

window.openSokoHaiAccountSetting = function(key){
    if(key==='logout') return window.doLogout && window.doLogout();
    if(key==='profile' && typeof window.openProfile==='function') { window.openProfile(); return; }
    if(key==='notifications' && typeof window.openNotifications==='function') { window.openNotifications(); return; }
    if(key==='payment_methods' && typeof window.openUserPaymentModal==='function') { window.openUserPaymentModal(); return; }
    // [SUPPORT 2026-11-21] real destinations instead of placeholder cards
    const PAGES = { help:'/support.html', terms:'/terms.html', privacy_policy:'/privacy.html', about:'/about.html', tutorials:'/support.html#getting-started' };
    if (PAGES[key]) { window.open(PAGES[key], '_blank', 'noopener'); return; }
    const SUPPORT = { contact_support:'other', report_problem:'technical', feedback:'feedback', rate:'feedback' };
    if (SUPPORT[key] && typeof window.skhOpenSupport === 'function') { window.closeModals && window.closeModals(); window.skhOpenSupport(SUPPORT[key]); return; }
    const m=window.ensureSokoHaiAccountSettingModal();
    const all=window.sokohaiAccountMenuItems.flatMap(s=>s.items);
    const item=all.find(x=>x[0]===key) || [key,'','Settings','SokoHai settings'];
    const [_,ico,title,sub]=item;
    m.innerHTML = `<div class="skh-settings-modal-card"><div class="skh-settings-head"><div><b>${ico} ${title}</b><br><small>${sub}</small></div><button class="skh-menu-close" onclick="document.getElementById('sokohaiAccountSettingModal').style.display='none'; window.renderSokoHaiAccountMenu();" aria-label="Funga">${window.skhNavIcon ? window.skhNavIcon('x',16) : ''}</button></div><div class="skh-settings-body">${window.sokohaiAccountSettingContent(key,title)}</div></div>`;
    m.style.display='flex';
    if (typeof window.skhHydrateAccountSetting === 'function') window.skhHydrateAccountSetting(key, m);
};

window.sokohaiAccountSettingContent = function(key,title){
    const row=(label,control='')=>`<div class="skh-setting-row"><span>${label}</span>${control||'<span style="color:#94a3b8;font-weight:800;">›</span>'}</div>`;
    const toggle=(checked=false)=>`<input type="checkbox" ${checked?'checked':''}>`;
    const map={
        verification:[row('Identity verification status','<b id="skhIdvStatusHint" style="color:#f59e0b;">Pending</b>'),row('Company verification'),row('Government verification'),'<button type="button" class="skh-action-btn" id="skhStartVerification">Start / Continue Verification</button>'],
        security:[row('Change password','<button type="button" class="skh-action-btn" id="skhChangePassword">Tuma link</button>'),row('PIN / Security code'),row('Biometric login',toggle(false)),row('Two-Factor Authentication',toggle(false)),row('Recovery options'),'<button type="button" class="skh-action-btn" id="skhChangePasswordAlt">Change password</button>'],
        privacy:[row('Profile visibility','<b>Friends/Verified</b>'),row('Location visibility'),row('Media permissions'),row('Data sharing',toggle(false)),row('Activity visibility'),'<button class="skh-action-btn">Save Privacy</button>'],
        permissions:[row('Camera permission'),row('Microphone permission'),row('GPS / Location permission'),row('Notifications permission'),row('Storage permission'),row('Bluetooth permission'),'<button class="skh-action-btn" onclick="alert(window.skhTF ? window.skhTF(\'l10n_os_perm_alert\', \'Ruhusa za OS hubadilishwa kwenye Settings za simu/browser.\') : \'Ruhusa za OS hubadilishwa kwenye Settings za simu/browser.\')">Check Permissions</button>'],
        messages:[row('Read receipts',toggle(true)),row('Auto-download media',toggle(false)),row('Archived chats'),row('Blocked users'),'<button class="skh-action-btn">Save Message Settings</button>'],
        language:[row('Language','<b>Swahili</b>'),row('Country','<b>Tanzania</b>'),row('Currency','<b>TZS</b>'),row('Time zone','<b>Africa/Dar_es_Salaam</b>'),row('Date format','<b>DD/MM/YYYY</b>')],
        appearance:[row('Theme','<b>System</b>'),row('Dark mode','<input id="skhDarkMode" type="checkbox" aria-label="Dark mode">'),row('Font size','<b>Medium</b>'),row('Icon size','<b>Normal</b>')],
        accessibility:[row('High contrast','<input id="skhA11yContrast" type="checkbox" aria-label="High contrast">'),row('Large text','<input id="skhA11yLarge" type="checkbox" aria-label="Large text">'),row('Screen reader support',toggle(true)),row('Voice assistance',toggle(false))],
        connected_devices:[row('This device','<b style="color:#10b981;">Active</b>'),'<div id="skhAuthSessionList" class="skh-setting-card">Inapakia vipindi...</div>','<button type="button" class="skh-action-btn" id="skhLogoutOtherDevices" style="background:#e11d48;">Logout Unknown Devices</button>'],
        downloads:[row('Offline downloads'),row('Saved receipts'),row('Cached maps'),'<button class="skh-action-btn">Manage Downloads</button>'],
        backup:[row('Cloud backup','<b>Owner GCS export</b>'),row('Auto sync',toggle(true)),row('Restore data'),'<button type="button" class="skh-action-btn" id="skhBackupNow">Backup Now</button>'],
        login_sessions:[row('Active sessions'),'<div id="skhAuthSessionList" class="skh-setting-card">Inapakia vipindi...</div>',row('Trusted devices'),'<button type="button" class="skh-action-btn" id="skhLogoutOtherDevices" style="background:#e11d48;">Logout Other Devices</button>'],
        data_storage:[row('Cache used','<b id="skhCacheUsed">Calculating...</b>'),row('Downloads'),row('Data usage'),'<button type="button" class="skh-action-btn" id="skhClearCache">Clear Cache</button>'],
        digital_identity:[row('SokoHai ID','<b>Auto-generated</b>'),row('QR Code'),row('Digital certificate'),row('Verification badge')],
        ai_settings:[row('AI language','<b>Swahili</b>'),row('AI voice'),row('Personalization',toggle(true)),row('AI permissions')],
        // [SUPPORT 2026-11-21] the old placeholder cards (dead buttons, invented version) are replaced: these keys now
        // open the public pages or the real support form (openSokoHaiAccountSetting above). legal_center lists the policies.
        legal_center:['<div class="skh-setting-card"><b>Sera za SokoHai</b><p>Nyaraka zote zinafunguka bila kuingia.</p>'+[['/privacy.html','Sera ya Faragha'],['/terms.html','Masharti ya Matumizi'],['/refund-policy.html','Marejesho, Kughairi na Migogoro'],['/seller-policy.html','Sera ya Wauzaji'],['/community-guidelines.html','Miongozo ya Jamii'],['/cookies.html','Cookies na Hifadhi ya Kifaa'],['/contact.html','Mawasiliano ya Kisheria na Faragha']].map(x=>'<a class="skh-setting-row" href="'+x[0]+'" target="_blank" rel="noopener" style="text-decoration:none;color:inherit;"><span>'+x[1]+'</span><span style="color:#94a3b8;font-weight:800;">›</span></a>').join('')+'</div>']
    };
    const content=map[key] || [`<div class="skh-setting-card"><b>${title}</b><p>Sehemu hii ni ya mipangilio ya akaunti na mfumo. Moduli za biashara zipo kwenye menyu kuu.</p></div>`];
    return Array.isArray(content) ? content.join('') : content;
};

(function injectPrintingProCSS(){
    const css = `
    #printingServiceModal { z-index:100004 !important; }
    .prt-pro-card { background:white; width:96%; max-width:760px; max-height:92vh; border-radius:24px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 70px rgba(15,23,42,.40); }
    .prt-pro-head { background:#EAF8F2; color:#18352D; padding:16px; display:flex; justify-content:space-between; gap:12px; align-items:center; }
    .prt-pro-head b { font-size:17px; }
    .prt-pro-head small { color:#cbd5e1; font-size:13px; }
    .prt-pro-body { padding:14px; background:#f8fafc; overflow-y:auto; }
    .prt-grid { display:grid; grid-template-columns:1.2fr .8fr; gap:12px; }
    .prt-section { background:#fff; border:1px solid #e2e8f0; border-radius:18px; padding:14px; margin-bottom:12px; box-shadow:0 4px 14px rgba(15,23,42,.04); }
    .prt-section-title { font-size:12px; font-weight:950; color:#0f172a; margin-bottom:10px; display:flex; align-items:center; gap:7px; }
    .prt-field { margin-bottom:10px; }
    .prt-field label { display:block; font-size:12.5px; font-weight:950; color:#64748b; text-transform:uppercase; margin-bottom:5px; }
    .prt-field input,.prt-field select,.prt-field textarea { width:100%; border:1px solid #cbd5e1; border-radius:12px; padding:11px; font-size:13px; outline:none; box-sizing:border-box; background:#fff; }
    .prt-field textarea { min-height:74px; resize:vertical; }
    .prt-row-2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    .prt-row-3 { display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; }
    .prt-summary { background:linear-gradient(135deg,#fff,#eff6ff); border:1px solid #bfdbfe; border-radius:18px; padding:14px; position:sticky; top:0; }
    .prt-total { text-align:center; padding:12px; background:#F8FBFA; color:#18352D; border:1px solid #E5ECEC; border-radius:16px; margin-bottom:10px; }
    .prt-total small { display:block; color:#cbd5e1; font-size:12.5px; font-weight:900; text-transform:uppercase; }
    .prt-total b { display:block; font-size:24px; margin-top:4px; }
    .prt-line { display:flex; justify-content:space-between; gap:10px; border-bottom:1px solid #e2e8f0; padding:8px 0; font-size:12px; color:#334155; }
    .prt-line:last-child { border-bottom:none; }
    .prt-actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px; }
    .prt-btn { border:none; border-radius:12px; padding:12px; min-height:42px; font-size:12px; font-weight:950; cursor:pointer; }
    .prt-btn-primary { background:#18A982; color:white; }
    .prt-btn-dark { background:#F8FBFA; color:#18352D; border:1px solid #E5ECEC; }
    .prt-btn-light { background:#e2e8f0; color:#334155; }
    .prt-btn-green { background:#10b981; color:white; }
    .prt-queue-item { background:#fff; border:1px solid #e2e8f0; border-radius:14px; padding:10px; margin-bottom:8px; font-size:12px; }
    .prt-badge { display:inline-block; padding:3px 8px; border-radius:999px; font-size:12px; font-weight:950; background:#eef2ff; color:#3730a3; }
    @media(max-width:780px){ .prt-grid{grid-template-columns:1fr;} .prt-summary{position:relative;} }
    @media(max-width:520px){ .prt-row-2,.prt-row-3{grid-template-columns:1fr;} .prt-pro-card{width:98%; max-height:94vh;} .prt-actions{grid-template-columns:1fr;} } `;
    const st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);
})();

window.printingRatesPro = {
    photocopy: 100,
    printing_bw: 200,
    printing_color: 500,
    scan: 300,
    lamination: 1000,
    binding: 1500,
    typing: 1000,
    passport_photo: 3000
};

window.renderPrintingModalPro = function(){
    const modal=document.getElementById('printingServiceModal'); if(!modal) return;
    modal.innerHTML = `<div class="prt-pro-card"> <div class="prt-pro-head"><div><b> SokoHai Printing Center</b><br><small>Print • Copy • Scan • Lamination • Binding • Queue • Receipt</small></div><button class="prt-btn prt-btn-light" onclick="window.closeModals()" aria-label="Funga">${window.skhNavIcon ? window.skhNavIcon('x',16) : ''}</button></div> <div class="prt-pro-body"> <div class="prt-grid"> <div> <div class="prt-section"><div class="prt-section-title"> Customer & Document</div> <div class="prt-row-2"><div class="prt-field"><label>Customer / Office / School *</label><input id="prCustName" placeholder="Mfano: Shule ya Sekondari Mbezi"></div><div class="prt-field"><label>Phone / WhatsApp</label><input id="prCustPhone" placeholder="07XXXXXXXX"></div></div> <div class="prt-field"><label>Upload Document / Image (optional)</label><input type="file" id="prFileInput" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"></div> <div class="prt-field"><label>Job Notes</label><textarea id="prNotes" placeholder="Mfano: Print kurasa 1-10 tu, iwe stapled, binding blue cover..."></textarea></div> </div> <div class="prt-section"><div class="prt-section-title"> Job Details</div> <div class="prt-row-2"><div class="prt-field"><label>Aina ya Huduma *</label><select id="prJobType" onchange="window.calculatePrintingCost()"><option value="photocopy"> Photocopy</option><option value="printing_bw"> Printing B/W</option><option value="printing_color"> Printing Color</option><option value="scan"> Scan Document</option><option value="lamination"> Lamination</option><option value="binding"> Binding</option><option value="typing">⌨ Typing / Editing</option><option value="passport_photo"> Passport Photo</option></select></div><div class="prt-field"><label>Paper Size</label><select id="prPaperSize" onchange="window.calculatePrintingCost()"><option value="A4">A4</option><option value="A3">A3 (+80%)</option><option value="ID">ID / Small</option></select></div></div> <div class="prt-row-3"><div class="prt-field"><label>Pages / Pcs *</label><input type="number" id="prPages" value="10" min="1" oninput="window.calculatePrintingCost()"></div><div class="prt-field"><label>Copies *</label><input type="number" id="prCopies" value="1" min="1" oninput="window.calculatePrintingCost()"></div><div class="prt-field"><label>Sides</label><select id="prSides" onchange="window.calculatePrintingCost()"><option value="single">Single Side</option><option value="double">Double Side</option></select></div></div> <div class="prt-row-3"><div class="prt-field"><label>Finishing</label><select id="prFinishing" onchange="window.calculatePrintingCost()"><option value="none">None</option><option value="staple">Staple (Free)</option><option value="binding">Binding</option><option value="lamination">Lamination</option></select></div><div class="prt-field"><label>Urgency</label><select id="prUrgency" onchange="window.calculatePrintingCost()"><option value="normal">Normal</option><option value="urgent">Urgent (+20%)</option></select></div><div class="prt-field"><label>Delivery</label><select id="prDelivery" onchange="window.calculatePrintingCost()"><option value="pickup">Pickup</option><option value="delivery">Delivery (+2,000)</option></select></div></div> </div> <div class="prt-section"><div class="prt-section-title"> Payment</div> <div class="prt-row-3"><div class="prt-field"><label>Status</label><select id="prPaymentStatus"><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="deposit">Deposit</option></select></div><div class="prt-field"><label>Deposit (TSh)</label><input type="number" id="prDeposit" value="0"></div><div class="prt-field"><label>Due Time</label><input type="datetime-local" id="prDueTime"></div></div> </div> <div class="prt-section"><div class="prt-section-title"> Recent Printing Queue</div><div id="printingQueueList"><p style="font-size:12px;color:#64748b;text-align:center;">Inapakia foleni...</p></div></div> </div> <div><div class="prt-summary"><div class="prt-total"><small>Total Cost</small><b id="prTotalCostDisplay">TSh 0</b></div><div class="prt-line"><span>Unit rate</span><b id="prUnitRate">TSh 0</b></div><div class="prt-line"><span>Sheets used</span><b id="prSheetsUsed">0</b></div><div class="prt-line"><span>Base subtotal</span><b id="prBaseSubtotal">TSh 0</b></div><div class="prt-line"><span>Finishing</span><b id="prFinishCost">TSh 0</b></div><div class="prt-line"><span>Urgent/Delivery</span><b id="prExtraCost">TSh 0</b></div><div class="prt-line"><span>Balance</span><b id="prBalanceDisplay">TSh 0</b></div><div class="prt-actions"><button class="prt-btn prt-btn-primary" onclick="window.savePrintingJob()"> Save Job</button><button class="prt-btn prt-btn-green" onclick="window.printPrintingReceipt()"> Receipt</button><button class="prt-btn prt-btn-dark" onclick="window.loadPrintingQueue()"> Queue</button><button class="prt-btn prt-btn-light" onclick="window.closeModals()">Funga</button></div></div></div> </div> </div> </div>`;
    window.calculatePrintingCost();
    window.loadPrintingQueue();
};

window.calculatePrintingCost = function(){
    const val = id => document.getElementById(id)?.value;
    const jobType=val('prJobType') || 'photocopy';
    const pages=Math.max(1, parseInt(val('prPages')||'1'));
    const copies=Math.max(1, parseInt(val('prCopies')||'1'));
    const paperSize=val('prPaperSize') || 'A4';
    const sides=val('prSides') || 'single';
    const finishing=val('prFinishing') || 'none';
    const urgency=val('prUrgency') || 'normal';
    const delivery=val('prDelivery') || 'pickup';
    const deposit=parseFloat(val('prDeposit')||'0') || 0;
    let rate=window.printingRatesPro[jobType] || 100;
    if(paperSize==='A3') rate=Math.round(rate*1.8);
    const chargeUnits = (jobType==='binding' || jobType==='passport_photo') ? copies : pages*copies;
    const sheetsUsed = sides==='double' ? Math.ceil(pages/2)*copies : pages*copies;
    let base=rate*chargeUnits;
    let finishCost=0;
    if(finishing==='binding') finishCost += 1500*copies;
    if(finishing==='lamination') finishCost += 1000*pages*copies;
    let extra=0;
    if(urgency==='urgent') extra += Math.round((base+finishCost)*0.2);
    if(delivery==='delivery') extra += 2000;
    const total=base+finishCost+extra;
    const balance=Math.max(0,total-deposit);
    const set=(id,txt)=>{ const el=document.getElementById(id); if(el) el.innerText=txt; };
    set('prTotalCostDisplay', `TSh ${total.toLocaleString()}`); set('prUnitRate', `TSh ${rate.toLocaleString()}`); set('prSheetsUsed', sheetsUsed.toLocaleString()); set('prBaseSubtotal', `TSh ${base.toLocaleString()}`); set('prFinishCost', `TSh ${finishCost.toLocaleString()}`); set('prExtraCost', `TSh ${extra.toLocaleString()}`); set('prBalanceDisplay', `TSh ${balance.toLocaleString()}`);
    window.activePrintingCalc={ jobType,pages,copies,paperSize,sides,finishing,urgency,delivery,rate,sheetsUsed,base,finishCost,extra,total,balance,deposit };
    window.activePrintingTotalCost=total;
    return window.activePrintingCalc;
};

document.addEventListener('input', e => { if(e.target && ['prDeposit'].includes(e.target.id)) window.calculatePrintingCost(); });

window.savePrintingJob = async function(){
    if(!skh.currentUser) return alert('Ingia kwanza.');
    const custName=document.getElementById('prCustName')?.value?.trim();
    if(!custName) return alert(' Jaza jina la mteja/shule/ofisi.');
    const calc=window.calculatePrintingCost();
    const ownerUid=skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
    const btn=document.querySelector('.prt-btn-primary'); if(btn){ btn.disabled=true; btn.innerText='Saving...'; }
    try{
        const fileMeta=await skh.uploadPrintingFileIfAny();
        const jobCode='PRT-'+Math.floor(1000+Math.random()*9000);
        const payload={ shopOwnerId:ownerUid, userId:skh.currentUser.uid, jobCode, customerName:custName, customerPhone:document.getElementById('prCustPhone')?.value || '', notes:document.getElementById('prNotes')?.value || '', paymentStatus:document.getElementById('prPaymentStatus')?.value || 'paid', dueTime:document.getElementById('prDueTime')?.value || '', file:fileMeta, ...calc, status:'queued', createdAt:new Date().toISOString() };
        await skh.addDoc(skh.collection(skh.db,'printing_jobs'), payload);
        await skh.addDoc(skh.collection(skh.db,'shop_ledger'), { shopOwnerId:ownerUid, type: calc.balance>0 ? 'receivable' : 'income_offline', title:`Printing Job ${jobCode}: ${calc.jobType} - ${calc.pages} pages x ${calc.copies}`, amount:calc.total, paidAmount:calc.total-calc.balance, balance:calc.balance, profit:Math.round(calc.total*0.75), date:new Date().toISOString(), ref:jobCode });
        await window.reducePrintingPaperStock?.(ownerUid, calc.sheetsUsed);
        alert(` Kazi imehifadhiwa: ${jobCode}\nJumla: TSh ${calc.total.toLocaleString()}\nBalance: TSh ${calc.balance.toLocaleString()}`);
        window.loadPrintingQueue();
    }catch(e){ alert('Printing save failed: '+e.message); }
    finally{ if(btn){ btn.disabled=false; btn.innerText=' Save Job'; } }
};

window.reducePrintingPaperStock = async function(ownerUid, sheetsUsed){
    try{
        /* [IDENTITY-RECOVERY] Bidhaa ya karatasi ya zamani (legacy owner fields) pia hugundulika. */
        const ownedPaper=await skh.getOwnedDocs('products', ownerUid, { legacyFields: ['sellerId','ownerId'], pageSize: 300, maxPages: 1, legacyLimit: 300 });
        if(ownedPaper.failed) throw new Error('products-unavailable');
        for(const p of ownedPaper.items){ const d=p; const name=String(p.name||p.title||'').toLowerCase(); if(name.includes('karatasi')||name.includes('ream')||name.includes('paper')){ await skh.wrapCallable('inventoryAdjust')({
                    productId: d.id,
                    delta: -Math.max(1, Math.round(Number(sheetsUsed) || 0)),
                    movementType: 'CONSUMPTION',
                    source: 'PRINTING',
                    reason: 'Printing paper consumption',
                    idempotencyKey: 'printing-' + Date.now() + '-' + d.id,
                    businessId: skh.currentUserData?.businessId || undefined,
                    storeId: skh.currentUserData?.storeId || undefined
                }); return true; } }
    }catch(e){ console.log('paper stock reduce skipped', e); }
    return false;
};

window.loadPrintingQueue = async function(){
    const box=document.getElementById('printingQueueList'); if(!box || !skh.currentUser) return;
    const ownerUid=skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
    try{ const qJobs=skh.query(skh.collection(skh.db,'printing_jobs'), skh.where('shopOwnerId','==',ownerUid), skh.orderBy('createdAt','desc'), skh.limit(8)); const snap=await skh.getDocs(qJobs); if(snap.empty){ box.innerHTML='<p style="font-size:12px;color:#64748b;text-align:center;">Hakuna kazi kwenye foleni.</p>'; return;} box.innerHTML=''; snap.forEach(d=>{ const j=d.data(); box.innerHTML += `<div class="prt-queue-item"><div style="display:flex;justify-content:space-between;gap:8px;"><b>${j.jobCode}</b><span class="prt-badge">${j.status}</span></div><div>${skh.skhEscape(j.customerName)} • ${j.jobType}</div><small>${j.pages} pages x ${j.copies} • TSh ${(j.total||0).toLocaleString()}</small></div>`; }); }catch(e){ box.innerHTML='<p style="font-size:12px;color:#e11d48;">Queue imeshindikana: '+e.message+'</p>'; }
};

window.printPrintingReceipt = function(){
    const calc=window.calculatePrintingCost();
    const cust=document.getElementById('prCustName')?.value || 'Customer';
    const html=`PRINTING RECEIPT\nCustomer: ${cust}\nService: ${calc.jobType}\nPages: ${calc.pages}\nCopies: ${calc.copies}\nSheets: ${calc.sheetsUsed}\nTotal: TSh ${calc.total.toLocaleString()}\nBalance: TSh ${calc.balance.toLocaleString()}`;
    alert(`Muhtasari tu — uchapishaji wa risiti haupatikani hapa.\n\n${html}`);
};
