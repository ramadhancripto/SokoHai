/* ==== js/app/13-community.js ==== */
import { skh } from './00-bootstrap.js';

// Tafsiri (lugha moja kwa wakati) — LMS ikiwa ipo, la sivyo fallback ya Kiingereza
function T(key, en, vars) {
    var s = null;
    try { if (window.t) s = window.t(key, vars); } catch (e) {}
    if (!s || s === key) {
        s = en;
        if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
    }
    return s;
}

window.nextRegStep = function(step) {
    document.querySelectorAll('.reg-step').forEach(el => el.classList.remove('active'));
    document.getElementById('regStep' + step).classList.add('active');
    document.getElementById('regStepTitle').innerText = T('ag_step', 'STEP {n}', { n: step + '/5' });
};

window.openProfile = function() {
    closeModals();
    alert(T('ag_your_profile', 'YOUR PROFILE') + ":\n" + T('ag_name', 'Name') + ": " + (skh.currentUserData?.fullName || T('ag_user', 'User')) + "\nEmail: " + skh.currentUser?.email);
};

window.openCart = function() {
    if(!skh.requireAuth()) return;
    const cm = document.getElementById('cartModal');
    if(cm) {
        closeModals();
        cm.style.display = 'flex';
        // Hapa unaweza kuongeza logic ya kuonyesha bidhaa za cart
    }
};

window.moveStep = function(n) {
    document.querySelectorAll('.setup-step-box').forEach(box => {
        box.classList.remove('active');
        box.style.display = 'none';
    });
    const target = document.getElementById('setupStep' + n);
    if (target) {
        target.classList.add('active');
        target.style.display = 'block';
        const titles = ["", T('ag_personal', 'PERSONAL INFO'), T('ag_location', 'WHERE YOU LIVE'), T('ag_health', 'YOUR HEALTH'), T('ag_relatives', 'RELATIVES NUMBERS'), T('ag_pin', 'SECURITY PIN'), T('ag_ready', 'READY')];
        document.getElementById('regStepTitle').innerText = T('ag_step', 'STEP {n}', { n: n + '/6' }) + ': ' + titles[n];
    }
};











window.togglePlusMenu = skh.togglePlusMenu;

// [FIX 2026-09] Kulikuwa na nakala ya PILI ya loadMainFeed hapa ambayo ilikuwa
// inapakia Home kwa limit(20/10/10) bila orderBy — ikisababisha bidhaa mpya
// kupotea na vichujio vya tab kutofanya kazi. Sasa tuna tafsiri MOJA tu:
// skh.loadMainFeed (00-bootstrap.js). Vifungo vya "Onyesha Vitu Vyote" vinaendelea
// kufanya kazi kwa sababu vinatumia jina la kimataifa `loadMainFeed`.
window.loadMainFeed = skh.loadMainFeed;

window.loadAgentDashboard = async function() {
    const container = document.getElementById('richDashboardContainer');
    if(!container) return;

    // [FIX 2026-09] Kinga ya mbio (race guard): usichore dashboard ya wakala
    // ikiwa mtumiaji ameondoka kwenye agent mode wakati data bado inapakia.
    const expectedMode = skh.currentMode;
    const expectedUid = skh.currentUser?.uid;
    const renderSeq = skh._dashboardRenderSeq = (skh._dashboardRenderSeq || 0) + 1;
    const isCurrentRender = () => skh._dashboardRenderSeq === renderSeq && skh.currentMode === expectedMode && skh.currentUser?.uid === expectedUid;

    container.innerHTML = `<div style="text-align:center; padding:50px;"><span style="font-size:24px; display:inline-block; animation:spin 1s linear infinite;"></span><p>${T('ag_loading_profile', 'Loading your profile and member list...')}</p></div>`;

if (!skh.currentUser) {
        container.innerHTML = `<div style="text-align:center; padding:20px; color:#64748b;"><p>${T('ag_wait_signin', 'Please wait or sign in first...')}</p></div>`;
        return;
    }
    try {
        const agentQ = skh.query(skh.collection(skh.db, "agents"), skh.where("userId", "==", skh.currentUser.uid));
        const agentSnap = await skh.getDocs(agentQ);

        // Usiendelee kuchora kama mtumiaji amebadili mode wakati data inapakia.
        if (!isCurrentRender()) return;

        if (agentSnap.empty) {
            // Kama sio wakala au hajalipia, onyesha form ya kujiunga
            container.innerHTML = `
                <div style="max-width: 450px; margin: 0 auto; background: white; padding: 25px; border-radius: 20px; border: 1.5px solid #cbd5e1; text-align: center;"> <div style="font-size: 50px;"></div> <h3 style="color:var(--primary-dark); margin-top:10px;">${T('ag_agreement', 'SokoHai Agency Agreement')}</h3> <p style="font-size:13px; color:#64748b; margin-bottom:20px; line-height:1.5;">${T('ag_join_pitch', 'Join as an agent, register offline members and earn 60% of each fee.')}</p> <div style="background:#fffbeb; border:1px solid var(--gold); padding:15px; border-radius:12px; margin-bottom:20px; text-align:left; font-size:12px;"> <b style="color:var(--primary-dark); display:block; margin-bottom:5px;">${T('ag_fee_label', 'Agency Registration Fee: TSh 3,100')}</b> <span>${T('ag_fee_note', 'A one-time fee to create your Agent Code.')}</span> </div> <div style="text-align:left;"> <label style="font-size:13px; font-weight:bold; color:gray;">${T('ag_full_name', 'FULL NAME *')}</label> <input type="text" id="dashAgentName" value="${skh.skhEscape(skh.currentUser.displayName || '')}" style="width:100%; padding:12px; border-radius:10px; border:1px solid #cbd5e1; margin-bottom:12px;"> <label style="font-size:13px; font-weight:bold; color:gray;">${T('ag_pay_phone', 'PAYMENT PHONE NUMBER (MPESA) *')}</label> <input type="tel" id="dashAgentPhone" value="${skh.currentUserData?.phone || ''}" style="width:100%; padding:12px; border-radius:10px; border:1px solid #cbd5e1; margin-bottom:12px;"> <label style="font-size:13px; font-weight:bold; color:gray;">${T('ag_region', 'REGION *')}</label> <select id="dashAgentRegion" style="width:100%; padding:12px; border-radius:10px; border:1px solid #cbd5e1; background:white; margin-bottom:20px;"> <option value="Dar es Salaam">Dar es Salaam</option> <option value="Arusha">Arusha</option> <option value="Mwanza">Mwanza</option> <option value="Mbeya">Mbeya</option> <option value="Dodoma">Dodoma</option> </select> </div> <button id="btnDashAgent" onclick="window.submitAgentFromDash()" style="width:100%; padding:16px; background:var(--gold); color:var(--primary-dark); border:none; border-radius:14px; font-weight:900; font-size:14px; cursor:pointer;">${T('ag_pay_submit', 'PAY AND SUBMIT')}</button> </div> `;
            return;
        }

        // [FIX 2026-09] Chagua document bora ya wakala (approved > pending > rejected)
        // — hii inaepuka kukwama kwenye "pending" ya zamani ikiwa kuna ombi jipya.
        let agentDoc = agentSnap.docs[0];
        const rank = { approved: 3, pending: 2, rejected: 1 };
        agentSnap.docs.forEach(d => {
            const s = (d.data() || {}).status;
            if ((rank[s] || 0) > (rank[(agentDoc.data() || {}).status] || 0)) agentDoc = d;
        });
        const agentData = agentDoc.data() || {};
        const agentDocId = agentDoc.id;
        const status = agentData.status;

        if (status === 'pending') {
            const paidNow = agentData.paymentStatus === 'paid' || agentData.isPaid === true;
            const payNowBtn = paidNow ? '' : `
                <button onclick="window.skhAgentPayPendingFee('${agentDocId}')" style="width:100%; padding:14px; background:var(--gold); color:var(--primary-dark); border:none; border-radius:12px; font-weight:900; font-size:13px; cursor:pointer; margin-top:14px;">${T('ag_pay_now', 'PAY FEE NOW (TSh 3,100)')}</button>`;
            container.innerHTML = `
                <div style="max-width: 400px; margin: 50px auto; text-align:center; padding:30px; background:white; border-radius:20px; border:1px solid #cbd5e1;"> <div style="font-size: 50px; animation: pulse 1.5s infinite;"></div> <h3 style="color:orange; margin-top:15px;">${T('ag_under_review', 'Application Under Review')}</h3> <p style="font-size:13px; color:#64748b; line-height:1.5;">${paidNow
                        ? T('ag_paid_waiting', 'You have paid TSh 3,100. Your agency file is now being reviewed by the admin.')
                        : T('ag_not_paid', 'Your application reached the admin. The fee (TSh 3,100) is not paid yet — pay so the admin can approve you.')}</p> <b style="font-size:12px; color:gray; display:block; margin-top:10px;">${T('ag_reference', 'Reference')}: ${skh.skhEscape(agentData.paymentRef || 'N/A')}</b>
                    ${payNowBtn}
                </div> `;
            return;
        }

        if (status === 'approved') {
            // Vuta wateja wote wa offline waliopo chini ya wakala huyu
            const offlineUsersQ = skh.query(skh.collection(skh.db, "users"), skh.where("managedByAgentUid", "==", skh.currentUser.uid));
            const offlineUsersSnap = await skh.getDocs(offlineUsersQ);
            if (!isCurrentRender()) return;

            let normalClientsHtml = '';
            let businessClientsHtml = '';
            let watejaCount = 0;
            let biasharaCount = 0;

            offlineUsersSnap.forEach(docSnap => {
                const u = docSnap.data();
                const hasBusiness = u.businessId ? true : false;
                
                // [AGENT UI COMPLETION 2026-12-25] Kadi ya mwanachama imepangwa
                // kwa GRIDI (si `display:flex; justify-content:space-between`).
                // Hiyo flexi ilifanya kitufe cha MANAGE kibane na jina refu
                // kwenye simu. Sasa upande wa kitendo una nafasi yake
                // (`auto`) na maandishi yanapitisha (`minmax(0,1fr)`),
                // na kwenye <=640px kitendo hubaki mstari wake wenyewe.
                let clientCard = `
                    <div class="skh-agent-client"> <div class="skh-agent-client-id"> <span class="skh-agent-client-name">${skh.skhEscape(u.fullName)}</span> <span class="skh-agent-client-meta">${T('ag_phone', 'Phone')}: ${skh.skhEscape(u.phone)}${skh.skhEscape(u.region) ? ' · ' + skh.skhEscape(u.region) : ''}</span> <span class="skh-agent-client-ref">ID: ${skh.skhEscape(u.offlineAccountId || u.businessId)}</span> </div> <div class="skh-agent-client-actions"> <span class="skh-agent-client-wallet">TSh ${(u.walletBalance || 0).toLocaleString()}</span> <button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--sm" onclick="window.enableOfflineManagement('${u.uid}', '${skh.skhJsEsc(u.fullName)}', '${skh.skhJsEsc(u.shopName || u.fullName)}')">${T('ag_manage', 'MANAGE')}</button> </div> </div> `;

                if (hasBusiness) {
                    businessClientsHtml += clientCard;
                    biasharaCount++;
                } else {
                    normalClientsHtml += clientCard;
                    watejaCount++;
                }
            });

            // [AGENT UI COMPLETION 2026-12-25] MPANGILIO UPYA WA HIERARKI.
            // Hapa hapo awali PALIKUWA:
            //   - jina "SOKOHAI AGENT DASHBOARD" lilionekana MARA MBILI kwenye
            //     ukurasa mmoja (safu ya Rudi + h2 ya hero);
            //   - kadi ya hero ilikuwa display:flex;flex-wrap:wrap;
            //     justify-content:space-between, hivyo kipengele cha
            //     "AGENT CODE" kilizunguka chini na kubaki text-align:right
            //     ndani ya kisanduku cha 111px kilichowekwa KUSHOTO
            //     (pimo halisi: hero 209.3px @320, 163.2px @390);
            //   - HAKUKUWA kipengele cha HALI / UTHIBITISHO;
            //   - paneli mbili za "Akaunti ya Nje ya Mtandao" zilikuwa safu ya
            //     mwisho tu, bila kichwa wala kinga kinachowatenganisha;
            //   - kitendo cha "REGISTER OFFLINE" kilichanganywa ndani ya kadi
            //     ya takwimu, huku "LOGISTICS TOKENS" kukiwa kadi ya kitendo
            //     tu — maana tofauti kwenye gridi moja.
            // Sasa kuna KINGA 6 zenye kichwa: (1) kichwa cha ukurasa,
            // (2) hali na uthibitisho, (3) muhtasari, (4) matumizi ya wakala,
            // (5) akaunti ya nje ya mtandao, (6) ushirika na taarifa.
            // HAKUNA mabadiliko ya data, vitambulisho, ruhusa, sheria, wala
            // mantiki ya biashara — kila kitendo na thamani ni ile ile.
            const agStatusLabel = {
                approved: T('ag_status_approved', 'Approved & verified'),
                pending: T('ag_status_pending', 'Under review'),
                suspended: T('ag_status_suspended', 'Suspended'),
                revoked: T('ag_status_revoked', 'Revoked'),
                rejected: T('ag_status_rejected', 'Rejected')
            }[status] || T('ag_status_unknown', 'Status not recognised');
            const agRegion = skh.skhEscape(agentData.location || agentData.region || skh.currentUserData?.region || '') || T('ag_region_unset', 'Region not set');
            const agApprovedAt = agentData.approvedAt ? new Date(agentData.approvedAt).toLocaleDateString('en-GB') : '';
            const agWallet = (skh.currentUserData?.walletBalance || 0).toLocaleString();
            container.innerHTML = `
                <div class="skh-agent-dash">

                    <!-- ================= 1. KICHWA CHA UKURASA ================= -->
                    <header class="skh-agent-head">
                        <div class="skh-agent-head-row">
                            <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack ? window.skhDashBack('agent') : window.switchMode('buyer')" aria-label="${T('ag_back_aria', 'Go back')}">&#8592; <span>${T('ag_back', 'Back')}</span></button>
                            <span class="skh-agent-eyebrow">${T('ag_eyebrow', 'SokoHai Agent')}</span>
                        </div>
                        <h1 class="skh-agent-title">${T('ag_dashboard', 'SOKOHAI AGENT DASHBOARD')}</h1>
                        <p class="skh-agent-sub">${T('ag_bridge', 'Manage your members in the street and online.')}</p>
                    </header>

                    <!-- ================= 2. HALI NA UTHIBITISHO ================= -->
                    <section class="skh-agent-status" aria-label="${T('ag_status_aria', 'Agent status and verification')}">
                        <div class="skh-agent-status-main">
                            <span class="skh-agent-badge${status === 'approved' ? '' : ' skh-agent-badge--pending'}">&#10003; ${agStatusLabel}</span>
                            <span class="skh-agent-region">${agRegion}</span>
                            ${agApprovedAt ? '<span class="skh-agent-region">' + T('ag_approved_on', 'Approved {d}', { d: agApprovedAt }) + '</span>' : ''}
                        </div>
                        <div class="skh-agent-code">
                            <span class="skh-agent-code-label">${T('ag_agent_code', 'AGENT CODE')}</span>
                            <b class="skh-agent-code-value">${skh.skhEscape(agentData.agentCode || '')}</b>
                        </div>
                    </section>

                    <!-- ================= 3. MUHTASARI / TAKWIMU ================= -->
                    <section aria-labelledby="agSecOverview">
                        <h2 class="skh-agent-sec-title" id="agSecOverview">${T('ag_sec_overview', 'Overview')}</h2>
                        <!-- Takwimu TATU halisi (pesa, wanachama, biashara).
                             Hali/Uthibitisho HAJAANDIKWA tena hapa — tayari ipo
                             kwenye kadi ya Kinga 2 na Kinga 6. -->

                        <div class="skh-agent-metrics">
                            <div class="skh-agent-metric skh-agent-metric--money">
                                <span class="skh-agent-metric-label">${T('ag_wallet_comm', 'WALLET COMMISSION')}</span>
                                <p class="skh-agent-metric-value">TSh ${agWallet}</p>
                                <span class="skh-agent-metric-note">${T('ag_wallet_note', '60% of each platform fee')}</span>
                            </div>
                            <div class="skh-agent-metric skh-agent-metric--people">
                                <span class="skh-agent-metric-label">${T('ag_members_count', 'MEMBERS')}</span>
                                <p class="skh-agent-metric-value">${watejaCount}</p>
                                <span class="skh-agent-metric-note">${T('ag_member_note', 'Registered under your code')}</span>
                            </div>
                            <div class="skh-agent-metric skh-agent-metric--gold">
                                <span class="skh-agent-metric-label">${T('ag_businesses_count', 'BUSINESSES')}</span>
                                <p class="skh-agent-metric-value">${biasharaCount}</p>
                                <span class="skh-agent-metric-note">${T('ag_biz_note', 'Shops registered offline')}</span>
                            </div>
                        </div>
                    </section>

                    <!-- ================= 4. MATUMIZI YA WAKALA ================= -->
                    <!-- [AGENT ASSISTED ACCESS] Kitendo kikuu cha Wakala: Msaada wa Mwanachama -->
                    <section aria-labelledby="agSecOps">
                        <h2 class="skh-agent-sec-title" id="agSecOps">${T('ag_sec_ops', 'Agent operations')}</h2>
                        <div class="skh-agent-actions">
                            <div class="skh-agent-action skh-agent-action--assist">
                                <div class="skh-agent-action-body">
                                    <h3 class="skh-agent-action-title">${T('ag_assist_title', 'HELP A SOKOHAI MEMBER')}</h3>
                                    <p class="skh-agent-action-sub">${T('ag_assist_sub', 'Register a member without a phone or help them sign in.')}</p>
                                </div>
                                <button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--block" onclick="window.skhAssistHome()">${T('ag_open_assist', 'OPEN ASSISTED ACCESS')}</button>
                            </div>
                            <div class="skh-agent-action">
                                <div class="skh-agent-action-body">
                                    <h3 class="skh-agent-action-title">${T('ag_wallet_action', 'COMMISSION WALLET')}</h3>
                                    <p class="skh-agent-action-sub">${T('ag_wallet_action_sub', 'Withdraw your earned commission to SokoPay or M-Pesa.')}</p>
                                </div>
                                <p class="skh-agent-metric-value" style="font-size:18px">TSh ${agWallet}</p>
                                <button type="button" class="skh-agent-btn skh-agent-btn--green skh-agent-btn--block" onclick="window.requestWithdrawal()">${T('ag_withdraw', 'WITHDRAW NOW')}</button>
                            </div>
                            <div class="skh-agent-action">
                                <div class="skh-agent-action-body">
                                    <h3 class="skh-agent-action-title">${T('ag_logistics', 'LOGISTICS TOKENS')}</h3>
                                    <p class="skh-agent-action-sub">${T('ag_review_tokens', 'Review your customers shipment tokens safely')}</p>
                                </div>
                                <!-- Kitufe hana tena lebo ile ile ya kichwa cha kadi
                                     (ilikuwa "LOGISTICS TOKENS" mara mbili kwenye
                                     kadi moja — nakala, kama kichwa cha ukurasa). -->
                                <button type="button" class="skh-agent-btn skh-agent-btn--blue skh-agent-btn--block" onclick="window.openLogisticsTokenModal()">${T('ag_open_tokens', 'OPEN TOKENS')}</button>
                            </div>
                        </div>
                    </section>

                    <!-- ============ 5. AKAUNTI YA NJE YA MTANDAO (SEHEMU YA PEKEE) ============ -->
                    <section class="skh-agent-offline" aria-labelledby="agSecOffline">
                        <h2 class="skh-agent-sec-title" id="agSecOffline">${T('ag_sec_offline', 'Offline Account')}</h2>
                        <p class="skh-agent-sec-sub">${T('ag_offline_sub', 'Members and businesses you registered without a phone. Each one has their own account and ID.')}</p>
                        <!-- Kadi moja tu, kitendo kimoja tu. Kitufe cha
                             WITHDRAW kimehamishwa hadi Kinga 4 (pesa ni kitendo
                             cha wakala, si cha akaunti ya nje ya mtandao). -->
                        <div class="skh-agent-btn-row">
                            <button type="button" class="skh-agent-btn skh-agent-btn--blue" onclick="window.skhAssistRegisterView()">${T('ag_register_off', 'REGISTER OFFLINE')}</button>
                        </div>
                        <div class="skh-agent-offline-grid">
                            <div class="skh-agent-panel">
                                <h3 class="skh-agent-panel-title">${T('ag_members_list', 'OFFLINE MEMBERS REGISTERED ({n})', { n: watejaCount })}</h3>
                                <div class="skh-agent-panel-list">
                                    ${normalClientsHtml || '<p class="skh-agent-empty">' + T('ag_no_members', 'No offline members yet.') + '</p>'}
                                </div>
                            </div>
                            <div class="skh-agent-panel">
                                <h3 class="skh-agent-panel-title">${T('ag_biz_list', 'OFFLINE BUSINESSES REGISTERED ({n})', { n: biasharaCount })}</h3>
                                <div class="skh-agent-panel-list">
                                    ${businessClientsHtml || '<p class="skh-agent-empty">' + T('ag_no_biz', 'No offline businesses yet.') + '</p>'}
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- ================= 6. USHIRIKA NA TAARIFA ================= -->
                    <section aria-labelledby="agSecInfo">
                        <h2 class="skh-agent-sec-title" id="agSecInfo">${T('ag_sec_info', 'Referrals &amp; information')}</h2>
                        <div class="skh-agent-info">
                            <div class="skh-agent-info-item">
                                <span class="skh-agent-info-label">${T('ag_info_referral', 'YOUR REFERRAL CODE')}</span>
                                <span class="skh-agent-info-value">${skh.skhEscape(agentData.agentCode || '')}</span>
                                <span class="skh-agent-info-note">${T('ag_info_referral_note', 'Every member you register is linked to this code.')}</span>
                            </div>
                            <div class="skh-agent-info-item">
                                <span class="skh-agent-info-label">${T('ag_info_commission', 'COMMISSION RULE')}</span>
                                <span class="skh-agent-info-value">${T('ag_info_commission_value', '60% of the 5% platform fee')}</span>
                                <span class="skh-agent-info-note">${T('ag_info_commission_note', 'Paid to your SokoPay wallet when a referred sale settles.')}</span>
                            </div>
                            <div class="skh-agent-info-item">
                                <span class="skh-agent-info-label">${T('ag_info_region', 'REGION')}</span>
                                <span class="skh-agent-info-value">${agRegion}</span>
                                <span class="skh-agent-info-note">${T('ag_info_region_note', 'Assigned by the admin when your agent file was approved.')}</span>
                            </div>
                        </div>
                    </section>

                </div> `;
            return;
        }

        // [FIX 2026-09] Ombi lililokataliwa — onyesha sababu badala ya kukwama kwenye "Inapakia..."
        // [AGENT UI COMPLETION 2026-12-25] Imepangwa kama sehemu ya HALI (Kinga 2)
        // ili kuwa na mfumo ule ule wa ukurasa wa wakala — na kadi ya Rudi,
        // kichwa cha hali, sababu, na kitendo cha kuomba tena.
        if (status === 'rejected') {
            container.innerHTML = `
                <div class="skh-agent-dash">
                    <header class="skh-agent-head">
                        <div class="skh-agent-head-row">
                            <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack ? window.skhDashBack('agent') : window.switchMode('buyer')" aria-label="${T('ag_back_aria', 'Go back')}">&#8592; <span>${T('ag_back', 'Back')}</span></button>
                            <span class="skh-agent-eyebrow">${T('ag_eyebrow', 'SokoHai Agent')}</span>
                        </div>
                        <h1 class="skh-agent-title">${T('ag_dashboard', 'SOKOHAI AGENT DASHBOARD')}</h1>
                    </header>
                    <section class="skh-agent-notice" aria-live="polite">
                        <span class="skh-agent-notice-icon" aria-hidden="true">!</span>
                        <div class="skh-agent-notice-body">
                            <h2 class="skh-agent-notice-title">${T('ag_rejected', 'Your Agency Application Was Rejected')}</h2>
                            <p class="skh-agent-notice-text">${T('ag_reason', 'Reason')}: ${skh.skhEscape(agentData.rejectReason || agentData.reason || T('ag_not_stated', 'Not stated'))}</p>
                            <p class="skh-agent-notice-text">${T('ag_resubmit_hint', 'You can submit a new application through the join form.')}</p>
                        </div>
                    </section>
                    <div class="skh-agent-btn-row">
                        <button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--block" onclick="window.showForm('agentForm')">${T('ag_resubmit', 'SUBMIT NEW APPLICATION')}</button>
                    </div>
                </div> `;
            return;
        }

        // [FIX 2026-09] Hali isiyojulikana — usikwame kwenye spinner.
        // [AGENT UI COMPLETION 2026-12-25] Imepangwa sawa na ya rejected.
        container.innerHTML = `
            <div class="skh-agent-dash">
                <header class="skh-agent-head">
                    <div class="skh-agent-head-row">
                        <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack ? window.skhDashBack('agent') : window.switchMode('buyer')" aria-label="${T('ag_back_aria', 'Go back')}">&#8592; <span>${T('ag_back', 'Back')}</span></button>
                        <span class="skh-agent-eyebrow">${T('ag_eyebrow', 'SokoHai Agent')}</span>
                    </div>
                    <h1 class="skh-agent-title">${T('ag_dashboard', 'SOKOHAI AGENT DASHBOARD')}</h1>
                </header>
                <section class="skh-agent-notice" aria-live="polite">
                    <span class="skh-agent-notice-icon skh-agent-notice-icon--warn" aria-hidden="true">?</span>
                    <div class="skh-agent-notice-body">
                        <h2 class="skh-agent-notice-title">${T('ag_unknown', 'Unknown Agency Status')}</h2>
                        <p class="skh-agent-notice-text">${T('ag_unknown_hint', 'Your application status ({s}) is not recognized. Contact the admin for help.', { s: skh.skhEscape(status || 'N/A') })}</p>
                    </div>
                </section>
                <div class="skh-agent-btn-row">
                    <button type="button" class="skh-agent-btn skh-agent-btn--gold skh-agent-btn--block" onclick="window.showForm('agentForm')">${T('ag_resubmit', 'SUBMIT NEW APPLICATION')}</button>
                </div>
            </div> `;
    } catch (e) {
        if (!isCurrentRender()) return;
        console.error("Agent Dashboard Error:", e);
        container.innerHTML = `<p style="color:red; text-align:center; padding:30px;">${T('ag_net_error', 'Network error while loading the Dashboard.')} <button onclick="window.loadAgentDashboard()" style="padding:10px 15px; background:var(--primary-blue); color:white; border:none; border-radius:8px; font-weight:bold; cursor:pointer; margin-top:10px;">${T('ag_retry', 'TRY AGAIN')}</button></p>`;
    }
};

window.togglePaymentSetupFields = function() {
    console.log("Inabadili muonekano wa fomu ya malipo...");
    
    const typeSelect = document.getElementById('paySetupType');
    if (!typeSelect) return;
    
    const type = typeSelect.value; // Inachukua 'Mobile', 'Bank', au 'Card'

    // Sehemu ya Mitandao ya Simu
    const mobileFields = document.getElementById('setupMobileFields');
    if (mobileFields) mobileFields.style.display = (type === 'Mobile') ? 'block' : 'none';

    // Sehemu ya Benki
    const bankFields = document.getElementById('setupBankFields');
    if (bankFields) bankFields.style.display = (type === 'Bank') ? 'block' : 'none';

    // Sehemu ya Kadi (Visa/Mastercard)
    const cardFields = document.getElementById('setupCardFields');
    if (cardFields) cardFields.style.display = (type === 'Card') ? 'block' : 'none';
};

window.openUniversalTrackingMap = async function() {
    if(!skh.currentUser) { alert(T('ag_signin_first', 'Sign in first!')); return; }

    try {
        const q = skh.query(skh.collection(skh.db, "shipments"), skh.where("buyerId", "==", skh.currentUser.uid), skh.limit(1));
        const snap = await skh.getDocs(q);
        if(snap.empty) { alert(T('ag_no_shipment', 'No shipment in transit right now.')); return; }

        window.closeModals();
        document.getElementById('mapModal').style.display = 'flex';
        const shipmentId = snap.docs[0].id;
        const sData = snap.docs[0].data();

        setTimeout(() => {
            // [PERF 2026-09] Leaflet hupakuliwa kwa uvivu ramani inapofunguliwa.
            if (typeof window.skhWithLeaflet !== 'function') return;
            window.skhWithLeaflet((L) => {
            if (window.myLiveMap) { window.myLiveMap.remove(); }
            window.myLiveMap = L.map('map').setView([-6.7924, 39.2723], 7);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(window.myLiveMap);

            window.skhOnSnapshot('shipment-track', skh.doc(skh.db, "shipments", shipmentId), (snapshot) => {
                const d = snapshot.data();
                // Mlinzi wa LatLng
                if(d && typeof d.driverLat === 'number' && typeof d.driverLon === 'number') {
                    if (window.driverMarker) { window.myLiveMap.removeLayer(window.driverMarker); }
                    window.driverMarker = L.marker([d.driverLat, d.driverLon]).addTo(window.myLiveMap)
                        .bindPopup(`<b>${T('ag_cargo', 'Cargo')}: ${d.product.name}</b><br>${T('pf_status', 'Status')}: ${T('pf_in_transit', 'In Transit')} `).openPopup();
                    window.myLiveMap.setView([d.driverLat, d.driverLon], 13);
                    document.getElementById('gpsText').innerText = T('ag_gps_reading', 'Reading driver GPS Live');
                } else {
                    document.getElementById('gpsText').innerText = T('ag_gps_waiting', 'Waiting for driver GPS...');
                }
            });
            });
        }, 500);
    } catch (e) { alert("Error: " + e.message); }
};
