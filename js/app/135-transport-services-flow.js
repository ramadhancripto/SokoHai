/* ============================================================================
 * js/app/135-transport-services-flow.js
 * ----------------------------------------------------------------------------
 * Unified frontend controller connecting:
 *   A. Structured Transport Request & Location-Based Matching:
 *      - Cascading Region -> District -> Ward/Location selectors
 *      - Open Request (multi-provider match + notification status) vs
 *        Select Existing Provider (direct request)
 *      - Customer side-by-side quote comparison, atomic selection,
 *        reminders, expiration, cancellation, delivery timeline
 *      - Provider availability switcher + incoming invitations & quote form
 *   B. Two-Way Services Marketplace:
 *      - Both ordinary customers AND registered Service Providers (dual-role)
 *        can submit open or direct service requests (`serviceSubmitRequest`)
 *      - Providers submit/update quotations (`serviceSubmitOffer`)
 *      - Requesters compare received offers & atomically select one provider
 *        (`serviceSelectOffer`)
 *      - Job status transitions & completion (`serviceUpdateJobStatus`)
 *      - Dual-role Huduma Hub sections: Incoming Service Requests, My Published
 *        Services, Requests I Submitted, Offers Received, Active Service Jobs,
 *        Completed Services, Notifications
 *
 * Uses existing server-authoritative Cloud Function callables ONLY — no mocks,
 * no duplicate collections, no duplicate notification systems.
 * ============================================================================ */
import { skh } from './00-bootstrap.js';

(function () {
  'use strict';

  const esc = (v) => (skh && skh.skhEscape
    ? skh.skhEscape(String(v == null ? '' : v))
    : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const jsEsc = (v) => (skh && skh.skhJsEsc
    ? skh.skhJsEsc(String(v == null ? '' : v))
    : String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' '));
  const toast = (msg, kind, ms) => {
    try { if (typeof window.skhToast === 'function') { window.skhToast(msg, kind || 'info', ms || 4200); return; } } catch (_) {}
    try { console.log('[skh]', kind, msg); } catch (_) {}
  };
  const uid = () => (skh.currentUser && skh.currentUser.uid) || '';
  const call = async (name, data) => {
    const fn = skh.wrapCallable ? skh.wrapCallable(name) : null;
    if (!fn) throw new Error('Callable wrapper haipo: ' + name);
    const res = await fn(data || {});
    return (res && typeof res === 'object' && 'data' in res) ? res.data : res;
  };
  const fmtMoney = (n) => 'TSh ' + Math.round(Number(n || 0) || 0).toLocaleString();
  const fmtDate = (iso) => {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (!Number.isFinite(d.getTime())) return String(iso).slice(0, 16);
      return d.toISOString().slice(0, 16).replace('T', ' ');
    } catch (_) { return String(iso).slice(0, 16); }
  };
  const fmtCountdown = (iso) => {
    if (!iso) return '';
    const diff = Date.parse(iso) - Date.now();
    if (!Number.isFinite(diff)) return '';
    if (diff <= 0) return 'Imeisha muda';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return hrs >= 24 ? `${Math.floor(hrs / 24)}d ${hrs % 24}h zimebaki` : `${hrs}h ${mins}m zimebaki`;
  };
  const H = () => window.SKHAdminHierarchy || null;

  const STATUS_BADGE = {
    searching: ['#EAF8F2', '#17604E', 'Inatafuta Ofa'],
    pending: ['#FEF3C7', '#92400E', 'Inasubiri', 'Pending'],
    invited: ['#E0F2FE', '#075985', 'Umealikwa', 'Invited'],
    offered: ['#E0F2FE', '#075985', 'Ofa Hai', 'Active Offer'],
    quoted: ['#EDE9FE', '#5B21B6', 'Ofa Zimepokelewa', 'Quoted'],
    accepted: ['#DCFCE7', '#166534', 'Imekubaliwa', 'Accepted'],
    awaiting_payment: ['#FEF3C7', '#92400E', 'Inasubiri Malipo', 'Awaiting Payment'],
    held: ['#DBEAFE', '#1E40AF', 'Escrow Imeshikilia', 'Held in Escrow'],
    picked_up: ['#DBEAFE', '#1E40AF', 'Mzigo Umechukuliwa', 'Picked Up'],
    in_transit: ['#DBEAFE', '#1E40AF', 'Safarini', 'In Transit'],
    in_progress: ['#DBEAFE', '#1E40AF', 'Inaendelea', 'In Progress'],
    provider_completed: ['#FEF3C7', '#92400E', 'Imekamilika — Thibitisha', 'Completed — Confirm'],
    delivered: ['#DCFCE7', '#166534', 'Imefikishwa', 'Delivered'],
    completed: ['#DCFCE7', '#14532D', 'Imekamilika', 'Completed'],
    superseded: ['#F1F5F9', '#64748B', 'Mwingine Amechaguliwa', 'Another Chosen'],
    cancelled: ['#FEE2E2', '#991B1B', 'Imeghairiwa', 'Cancelled'],
    rejected: ['#FEE2E2', '#991B1B', 'Imekataliwa', 'Declined'],
    expired: ['#F1F5F9', '#475569', 'Imeisha Muda', 'Expired']
  };
  const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
  const skel = (n) => (typeof window.skhSkeletonHtml === 'function' ? window.skhSkeletonHtml(n) : `<div class="skh-ts-empty">${esc(L('Inapakia...', 'Loading...'))}</div>`);
  const emptyBox = (opts) => (typeof window.skhEmptyStateHtml === 'function'
    ? window.skhEmptyStateHtml(opts)
    : `<div class="skh-ts-empty"><b>${esc(opts.title || '')}</b>${opts.desc ? `<p>${esc(opts.desc)}</p>` : ''}</div>`);
  function pill(status, customLabel) {
    const k = String(status || 'pending').toLowerCase();
    const s = STATUS_BADGE[k] || ['#F1F5F9', '#334155', k, k];
    const lbl = customLabel || L(s[2], s[3] || s[2]);
    return `<span class="skh-ts-pill" style="background:${s[0]};color:${s[1]};">${esc(lbl)}</span>`;
  }

  /* ==========================================================================
   * 1. CASCADING ADMIN LOCATION SELECTORS (Region -> District -> Ward/Location)
   * ========================================================================== */
  let _verifiedDirCache = null;
  async function loadVerifiedLocationDirectory() {
    if (_verifiedDirCache) return _verifiedDirCache;
    _verifiedDirCache = [];
    try {
      if (skh.db && skh.getDocs && skh.collection && skh.query && skh.where) {
        const snap = await skh.getDocs(skh.query(
          skh.collection(skh.db, 'location_directory'),
          skh.where('status', '==', 'verified'),
          skh.limit(250)
        ));
        snap.forEach(d => _verifiedDirCache.push(Object.assign({ id: d.id }, d.data() || {})));
      }
    } catch (_) { /* fallback seamlessly to canonical SKHAdminHierarchy */ }
    return _verifiedDirCache;
  }

  window.skhBindAdminLocation = function (cfg) {
    const hier = H();
    if (!hier) return;
    const regEl = document.getElementById(cfg.regionId);
    const distEl = document.getElementById(cfg.districtId);
    const wardSel = document.getElementById(cfg.wardSelectId);
    const wardTxt = cfg.wardInputId ? document.getElementById(cfg.wardInputId) : null;
    const syncEl = cfg.syncTextId ? document.getElementById(cfg.syncTextId) : null;
    if (!regEl || !distEl) return;

    const fillRegions = () => {
      const cur = regEl.value;
      const list = hier.listRegions('TZ');
      regEl.innerHTML = `<option value="">${esc(L('Mkoa *', 'Region *'))}</option>`
        + list.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
      if (cur && list.includes(cur)) regEl.value = cur;
    };

    const syncLabel = () => {
      if (!syncEl) return;
      const wardVal = (wardTxt && wardTxt.value.trim()) || (wardSel && wardSel.value && wardSel.value !== '__other__' ? wardSel.value : '');
      const lbl = hier.formatLocationLabel({ region: regEl.value, district: distEl.value, ward: wardVal });
      if (lbl) syncEl.value = lbl;
    };

    const fillWards = (district, preserveWard) => {
      if (!wardSel) { syncLabel(); return; }
      const wards = district ? hier.listWards(district) : [];
      const optWord = wards.length ? '' : L(' (hiari)', ' (optional)');
      wardSel.innerHTML = `<option value="">${esc(L('Kata', 'Ward') + optWord)}</option>`
        + wards.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join('')
        + (district ? `<option value="__other__">${esc(L('Nyingine — andika chini...', 'Other — enter below...'))}</option>` : '');
      if (preserveWard && wards.includes(preserveWard)) {
        wardSel.value = preserveWard;
        if (wardTxt) wardTxt.style.display = 'none';
      } else if (preserveWard && wardTxt) {
        wardSel.value = '__other__';
        wardTxt.value = preserveWard;
        wardTxt.style.display = 'block';
      } else if (wardTxt) {
        wardTxt.style.display = (district && !wards.length) ? 'block' : 'none';
        if (wards.length) wardTxt.value = '';
      }
      syncLabel();
    };

    const fillDistricts = (region, preserveDistrict, preserveWard) => {
      const dists = region ? hier.listDistricts(region) : [];
      const ph = region ? L('Wilaya *', 'District *') : L('Chagua mkoa', 'Region first');
      distEl.innerHTML = `<option value="">${esc(ph)}</option>`
        + dists.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
      distEl.disabled = !region;
      if (preserveDistrict && dists.includes(preserveDistrict)) distEl.value = preserveDistrict;
      fillWards(distEl.value, preserveWard);
    };

    regEl._skhRefreshLabels = () => {
      const r = regEl.value, d = distEl.value;
      const w = (wardSel && wardSel.value && wardSel.value !== '__other__') ? wardSel.value : (wardTxt ? wardTxt.value : '');
      fillRegions();
      regEl.value = r;
      fillDistricts(r, d, w);
    };

    if (!regEl.dataset.skhLocBound) {
      fillRegions();
      fillDistricts(regEl.value);
      regEl.addEventListener('change', () => fillDistricts(regEl.value));
      distEl.addEventListener('change', () => fillWards(distEl.value));
      if (wardSel) {
        wardSel.addEventListener('change', () => {
          if (wardTxt) {
            wardTxt.style.display = wardSel.value === '__other__' ? 'block' : 'none';
            if (wardSel.value !== '__other__') wardTxt.value = '';
          }
          syncLabel();
        });
      }
      if (wardTxt) wardTxt.addEventListener('input', syncLabel);
      regEl.dataset.skhLocBound = '1';
      // Supplement verified location_directory in background if available
      loadVerifiedLocationDirectory().catch(() => {});
    }
    return {
      getValue: () => {
        const isOther = wardSel && wardSel.value === '__other__';
        const customRaw = (wardTxt && wardTxt.style.display !== 'none') ? wardTxt.value.trim() : '';
        const ward = isOther
          ? '__other__'
          : (customRaw || (wardSel && wardSel.value && wardSel.value !== '__other__' ? wardSel.value : ''));
        const addressNote = cfg.noteInputId ? String((document.getElementById(cfg.noteInputId) || {}).value || '').trim() : '';
        const out = {
          country: 'TZ',
          region: regEl.value || '',
          district: distEl.value || '',
          ward: isOther ? '__other__' : ward,
          addressNote
        };
        if (customRaw) out.wardCustom = customRaw;
        return out;
      },
      setValue: (loc) => {
        if (!loc) return;
        fillRegions();
        if (loc.region) regEl.value = hier.resolveRegion(loc.region);
        fillDistricts(regEl.value, loc.district ? hier.resolveDistrict(regEl.value, loc.district) : '', loc.wardCustom || (loc.ward !== '__other__' ? loc.ward : '') || '');
      }
    };
  };

  /* [HARDENING B4 2026-12-07] Lazy per-region ward dataset loader (merges curated/verified JSON on demand) */
  const _loadedWardRegions = new Set();
  window.skhLoadRegionWards = async function (region, jsonUrl) {
    const hier = H();
    if (!hier || typeof hier.registerRegionWards !== 'function') return { added: 0 };
    const key = String(region || '').trim();
    if (!key || _loadedWardRegions.has(key)) return { added: 0, cached: true };
    try {
      const url = jsonUrl || ('shared/wards/' + key.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.json');
      const r = await fetch(url, { cache: 'force-cache' });
      if (!r.ok) return { added: 0, status: r.status };
      const data = await r.json();
      const map = (data && data.wardsByDistrict) ? data.wardsByDistrict : data;
      const res = hier.registerRegionWards(key, map || {});
      _loadedWardRegions.add(key);
      return res;
    } catch (_) {
      return { added: 0 };
    }
  };

  /* [HARDENING B5 2026-12-07] Managed real-time onSnapshot registry.
   * Prevents listener leaks, duplicate queries, or runaway reads:
   *  - Deduplicates subscriptions by logical `key`
   *  - Automatically unsubscribes on modal close, mode switch, tab switch, and logout
   *  - Debounces bursty snapshot updates (220ms) and degrades cleanly on offline/permission error
   */
  const _tsSubs = new Map();
  const _tsTimers = new Map();
  const TsSubRegistry = {
    attach(key, q, onSnap, onErr) {
      if (typeof skh.onSnapshot !== 'function' || !q) return false;
      this.detach(key);
      try {
        const unsub = skh.onSnapshot(
          q,
          (snap) => {
            if (_tsTimers.has(key)) clearTimeout(_tsTimers.get(key));
            _tsTimers.set(key, setTimeout(() => {
              _tsTimers.delete(key);
              try { onSnap(snap); } catch (_) {}
            }, 180));
          },
          (err) => {
            // Permission-denied / unauthenticated: detach immediately instead of spinning
            const code = String((err && err.code) || '');
            if (code.includes('permission-denied') || code.includes('unauthenticated')) {
              this.detach(key);
            }
            if (typeof onErr === 'function') { try { onErr(err); } catch (_) {} }
          }
        );
        _tsSubs.set(key, { unsub, attachedAt: Date.now() });
        return true;
      } catch (e) {
        if (typeof onErr === 'function') { try { onErr(e); } catch (_) {} }
        return false;
      }
    },
    detach(key) {
      if (_tsTimers.has(key)) { clearTimeout(_tsTimers.get(key)); _tsTimers.delete(key); }
      const entry = _tsSubs.get(key);
      if (entry && typeof entry.unsub === 'function') {
        try { entry.unsub(); } catch (_) {}
      }
      _tsSubs.delete(key);
    },
    detachAll(prefix) {
      for (const k of Array.from(_tsSubs.keys())) {
        if (!prefix || k.startsWith(prefix)) this.detach(k);
      }
    },
    activeKeys() { return Array.from(_tsSubs.keys()); },
    size() { return _tsSubs.size; }
  };
  window.__skhTsSubs = TsSubRegistry;

  function readAdminLoc(prefix) {
    const hier = H();
    const reg = String((document.getElementById(prefix + 'Region') || {}).value || '').trim();
    const dist = String((document.getElementById(prefix + 'District') || {}).value || '').trim();
    const wSel = document.getElementById(prefix + 'Ward');
    const wTxt = document.getElementById(prefix + 'WardCustom');
    const note = document.getElementById(prefix + 'Note');
    const isOther = !!(wSel && wSel.value === '__other__');
    const customRaw = (wTxt && wTxt.style.display !== 'none') ? wTxt.value.trim() : '';
    if (isOther && customRaw && hier && typeof hier.validateManualWard === 'function') {
      const check = hier.validateManualWard(customRaw);
      if (!check.ok) {
        toast(check.error || 'Jina la kata si sahihi.', 'error', 4500);
      }
    }
    const ward = isOther
      ? '__other__'
      : (customRaw || (wSel && wSel.value && wSel.value !== '__other__' ? wSel.value.trim() : ''));
    const out = { country: 'TZ', region: reg, district: dist, ward, addressNote: note ? note.value.trim() : '' };
    if (customRaw) out.wardCustom = customRaw;
    return out;
  }

  /* ==========================================================================
   * 2. TRANSPORT REQUEST MODAL (Open vs Direct Provider + My Requests & Quotes)
   * ========================================================================== */
  let _rideMode = 'open_request';
  let _rideSelectedProvider = null;

  function initRideLocationControls() {
    window.skhBindAdminLocation({
      regionId: 'ridePickupRegion',
      districtId: 'ridePickupDistrict',
      wardSelectId: 'ridePickupWard',
      wardInputId: 'ridePickupWardCustom',
      syncTextId: 'rideReqFrom'
    });
    window.skhBindAdminLocation({
      regionId: 'rideDestRegion',
      districtId: 'rideDestDistrict',
      wardSelectId: 'rideDestWard',
      wardInputId: 'rideDestWardCustom',
      syncTextId: 'rideReqTo'
    });
  }

  window.skhOpenTransportRequestModal = function (tab, opts) {
    opts = opts || {};
    const m = document.getElementById('rideRequestModal');
    if (!m) return;
    m.style.display = 'flex';
    initRideLocationControls();
    if (opts.providerId) {
      _rideSelectedProvider = { uid: opts.providerId, postId: opts.postId || null, name: opts.providerName || 'Msafirishaji' };
      window.skhSetTransportRequestMode('selected_provider');
    } else if (opts.mode) {
      window.skhSetTransportRequestMode(opts.mode);
    }
    window.skhSwitchTransportModalTab(tab === 'my_requests' ? 'my_requests' : 'new');
  };

  window.skhSwitchTransportModalTab = function (tab) {
    const newPane = document.getElementById('ridePaneNew');
    const myPane = document.getElementById('ridePaneMyRequests');
    const bNew = document.getElementById('rideTabBtnNew');
    const bMy = document.getElementById('rideTabBtnMy');
    const isMy = tab === 'my_requests';
    if (newPane) newPane.style.display = isMy ? 'none' : 'block';
    if (myPane) myPane.style.display = isMy ? 'block' : 'none';
    if (bNew) { bNew.classList.toggle('is-active', !isMy); bNew.setAttribute('aria-selected', String(!isMy)); }
    if (bMy) { bMy.classList.toggle('is-active', isMy); bMy.setAttribute('aria-selected', String(isMy)); }
    if (isMy) window.skhLoadMyTransportRequests();
  };

  window.skhSetTransportRequestMode = function (mode) {
    _rideMode = mode === 'selected_provider' ? 'selected_provider' : 'open_request';
    const bOpen = document.getElementById('rideModeOpen');
    const bSel = document.getElementById('rideModeSelect');
    const picker = document.getElementById('rideProviderPickerBox');
    const submitBtn = document.getElementById('btnStructuredTransportSubmit');
    if (bOpen) bOpen.classList.toggle('is-active', _rideMode === 'open_request');
    if (bSel) bSel.classList.toggle('is-active', _rideMode === 'selected_provider');
    if (picker) picker.style.display = _rideMode === 'selected_provider' ? 'block' : 'none';
    if (submitBtn) {
      submitBtn.textContent = _rideMode === 'selected_provider'
        ? L('Tuma Ombi kwa Msafirishaji Aliyechaguliwa', 'Send Request to Selected Carrier')
        : L('Tuma Ombi la Wazi & Linganisha Ofa', 'Submit Open Request & Compare Quotes');
      submitBtn.setAttribute('data-skh-sw', _rideMode === 'selected_provider'
        ? 'Tuma Ombi kwa Msafirishaji Aliyechaguliwa'
        : 'Tuma Ombi la Wazi & Linganisha Ofa');
      submitBtn.setAttribute('data-skh-en', _rideMode === 'selected_provider'
        ? 'Send Request to Selected Carrier'
        : 'Submit Open Request & Compare Quotes');
    }
    if (_rideMode === 'selected_provider') loadActiveTransportProvidersForPicker();
  };

  async function loadActiveTransportProvidersForPicker() {
    const sel = document.getElementById('rideProviderSelect');
    if (!sel) return;
    sel.innerHTML = `<option value="">${esc(L('Inapakia wasafirishaji walio hewani...', 'Loading available carriers...'))}</option>`;
    try {
      const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'drivers'), skh.limit(100)));
      const me = uid();
      const rows = [];
      snap.forEach(d => {
        const x = d.data() || {};
        const pUid = String(x.userId || x.ownerId || x.uid || '');
        if (!pUid || pUid === me) return;
        if (x.online === false || x.available === false || x.availabilityStatus === 'offline') return;
        const name = x.company || x.driverName || x.title || 'Msafirishaji';
        const route = [x.fromRegion || x.fromLocation, x.toRegion || x.toLocation].filter(Boolean).join(' → ');
        rows.push({
          uid: pUid,
          postId: d.id,
          label: `${name}${x.vehicleType ? ' · ' + x.vehicleType : ''}${route ? ' · ' + route : ''}${x.maxWeight ? ' (' + x.maxWeight + ')' : ''}`
        });
      });
      if (_rideSelectedProvider && !rows.some(r => r.uid === _rideSelectedProvider.uid)) {
        rows.unshift({ uid: _rideSelectedProvider.uid, postId: _rideSelectedProvider.postId || '', label: _rideSelectedProvider.name });
      }
      if (!rows.length) {
        sel.innerHTML = '<option value="">Hakuna msafirishaji hai kwa sasa — tumia Ombi la Wazi</option>';
        return;
      }
      sel.innerHTML = '<option value="">-- Chagua Msafirishaji --</option>'
        + rows.map(r => `<option value="${esc(r.uid)}|${esc(r.postId)}">${esc(r.label)}</option>`).join('');
      if (_rideSelectedProvider) {
        const match = rows.find(r => r.uid === _rideSelectedProvider.uid);
        if (match) sel.value = `${match.uid}|${match.postId}`;
      }
    } catch (e) {
      sel.innerHTML = '<option value="">Imeshindwa kupakia wasafirishaji</option>';
    }
  }

  window.skhSubmitStructuredTransportRequest = async function () {
    if (skh.requireAuth && !skh.requireAuth()) return;
    if (!uid()) { toast('Ingia kwanza kutuma ombi la usafiri.', 'error'); return; }

    const pickup = readAdminLoc('ridePickup');
    const destination = readAdminLoc('rideDest');
    const hier = H();
    if (hier) {
      const pCheck = hier.validateAdminLocation(pickup, { requireDistrict: true, strictRegion: true });
      if (!pCheck.ok) { toast('Pickup: ' + pCheck.message, 'error'); return; }
      const dCheck = hier.validateAdminLocation(destination, { requireDistrict: true, strictRegion: true });
      if (!dCheck.ok) { toast('Destination: ' + dCheck.message, 'error'); return; }
    }

    const rawCat = String((document.getElementById('rideReqCategory') || {}).value || 'Cargo');
    const reqCategory = rawCat === 'Passengers' ? 'Passenger' : (['Cargo', 'Parcel', 'Freight', 'Relocation', 'Passenger'].includes(rawCat) ? rawCat : 'Cargo');
    const vehicleType = String((document.getElementById('rideReqType') || {}).value || '').trim();
    const cargoName = String((document.getElementById('cargoName') || {}).value || '').trim()
      || (reqCategory === 'Passenger' ? 'Safari ya Abiria' : 'Mzigo wa Usafirishaji');
    const cargoWeightKg = Number((document.getElementById('cargoWeight') || {}).value || 0) || 0;
    const cargoQuantity = String((document.getElementById('cargoSize') || {}).value || '').trim();
    const budgetFare = Number((document.getElementById('rideBudgetFare') || {}).value || 0) || 0;
    const expiresInHours = Number((document.getElementById('rideExpiryHours') || {}).value || 24) || 24;
    const receiverPhone = String((document.getElementById('receiverPhone') || {}).value || '').trim();
    const pickupDate = String((document.getElementById('ridePickupDate') || {}).value || '').trim();
    const extraFeatures = Array.from(document.querySelectorAll('#rideExtraFeaturesDiv .ride-extra-feat:checked')).map(cb => cb.value);
    const notesRaw = String((document.getElementById('rideExtraNotes') || {}).value || '').trim();
    const notes = extraFeatures.length ? (notesRaw ? `${notesRaw} [${extraFeatures.join(', ')}]` : extraFeatures.join(', ')) : notesRaw;

    let preferredProviderId = null;
    let preferredPostId = null;
    if (_rideMode === 'selected_provider') {
      const selVal = String((document.getElementById('rideProviderSelect') || {}).value || '');
      if (!selVal) { toast(L('Chagua msafirishaji kutoka kwenye orodha au badili kuwa Ombi la Wazi.', 'Select a carrier from the list or switch to Open Request.'), 'error'); return; }
      const parts = selVal.split('|');
      preferredProviderId = parts[0] || null;
      preferredPostId = parts[1] || null;
    }

    const btn = document.getElementById('btnStructuredTransportSubmit');
    const out = document.getElementById('rideSubmitResultBox');
    if (btn) { btn.disabled = true; btn.dataset.lbl = btn.textContent; btn.textContent = L('Inatuma na kulinganisha...', 'Submitting & matching...'); }
    try {
      const res = await call('deliverySubmitRequest', {
        mode: _rideMode,
        preferredProviderId,
        preferredPostId,
        pickup,
        destination,
        reqCategory,
        vehicleType,
        transportScope: rawCat,
        extraFeatures,
        cargoName,
        cargoDescription: notes,
        cargoWeightKg,
        cargoQuantity,
        budgetFare,
        expiresInHours,
        pickupDate,
        receiverPhone
      });
      if (window.skhMarkClean) window.skhMarkClean('rideRequestModal');
      if (out) {
        out.style.display = 'block';
        out.innerHTML = `<div class="skh-ts-success">
          <b>${esc(L('Ombi limetumwa!', 'Request submitted!'))} (#${esc(res.rideId.slice(0, 8))})</b>
          <p>${esc(res.pickup.label)} &rarr; ${esc(res.destination.label)}</p>
          <p>${esc(L('Watoa usafiri waliolingana', 'Matched carriers'))}: <b>${res.matchedCount}</b> · ${esc(L('Walioarifiwa', 'Notified'))}: <b>${res.notifiedCount}</b> · ${esc(L('Mwisho wa ombi', 'Expires'))}: <b>${esc(fmtDate(res.expiresAt))}</b></p>
        </div>`;
      }
      toast(L(`Ombi limetumwa! Wasafirishaji ${res.notifiedCount} wamearifiwa.`, `Request submitted! ${res.notifiedCount} carrier(s) notified.`), 'success', 5000);
      setTimeout(() => window.skhSwitchTransportModalTab('my_requests'), 900);
    } catch (err) {
      toast((err && err.message) || L('Imeshindwa kutuma ombi la usafiri.', 'Failed to submit transport request.'), 'error', 6000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.lbl || L('Tuma Ombi la Wazi & Linganisha Ofa', 'Submit Open Request & Compare Quotes'); }
    }
  };

  window.skhLoadMyTransportRequests = async function () {
    const host = document.getElementById('rideMyRequestsList');
    if (!host) return;
    const me = uid();
    if (!me) {
      host.innerHTML = `<div class="skh-ts-empty">${esc(L('Ingia kwanza kuona maombi yako ya usafiri na ofa zilizopokelewa.', 'Sign in first to view your transport requests and received quotes.'))}</div>`;
      return;
    }
    host.innerHTML = skel(3);
    try {
      const [ridesSnap, offersSnap] = await Promise.all([
        skh.getDocs(skh.query(skh.collection(skh.db, 'ride_requests'), skh.where('customerId', '==', me), skh.limit(50))),
        skh.getDocs(skh.query(skh.collection(skh.db, 'delivery_offers'), skh.where('customerId', '==', me), skh.limit(200)))
      ]);
      const offersByRide = new Map();
      offersSnap.forEach(d => {
        const o = Object.assign({ id: d.id }, d.data() || {});
        if (!offersByRide.has(o.rideId)) offersByRide.set(o.rideId, []);
        offersByRide.get(o.rideId).push(o);
      });
      const rides = ridesSnap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      if (!rides.length) {
        host.innerHTML = emptyBox({
          icon: 'truck',
          title: L('Bado hujatuma ombi la usafiri', 'No transport requests yet'),
          desc: L('Tuma ombi lako la kwanza kupokea na kulinganisha ofa za wasafirishaji.', 'Submit your first request to receive and compare carrier quotes.'),
          ctaLabel: '+ ' + L('Ombi Jipya', 'New Request'),
          ctaAttr: `onclick="window.skhSwitchTransportModalTab && window.skhSwitchTransportModalTab('new')"`
        });
        return;
      }

      host.innerHTML = rides.map(r => {
        const allOff = offersByRide.get(r.id) || [];
        const quotes = allOff.filter(o => o.status === 'quoted' || o.status === 'accepted')
          .sort((a, b) => (Number(a.quotedPrice || a.fare || 0) - Number(b.quotedPrice || b.fare || 0)));
        const pendingInvites = allOff.filter(o => ['invited', 'offered'].includes(o.status)).length;
        const isOpen = ['searching', 'pending_acceptance', 'open', 'pending'].includes(String(r.status || '')) && !r.driverId;
        const nd = r.notificationDelivery || {};
        const notifSummary = nd.attempted != null
          ? `${L('Arifa', 'Alerts')}: ${nd.delivered || 0}/${nd.attempted} ${L('zimewasilishwa', 'delivered')}${nd.failed ? ` (${nd.failed} ${L('zimeshindwa', 'failed')})` : ''}`
          : (r.notifiedCount ? `${L('Arifa', 'Alerts')}: ${r.notifiedCount} ${L('zimewasilishwa', 'delivered')}` : L('Hakuna aliyelingana bado', 'No matches yet'));

        const quoteRows = quotes.length
          ? `<div class="skh-ts-quotes">
              <div class="skh-ts-quotes-head"><b>${esc(L('Linganisha Ofa', 'Compare Quotes'))} (${quotes.length})</b><small>${esc(L('Zimepangwa kuanzia bei nafuu', 'Sorted lowest price first'))}</small></div>
              ${quotes.map(q => {
                const isWinner = q.status === 'accepted' || r.selectedOfferId === q.id;
                return `<div class="skh-ts-quote-row ${isWinner ? 'is-winner' : ''}">
                  <div>
                    <b>${esc(q.agentName || L('Msafirishaji', 'Carrier'))}</b> ${pill(q.status)}
                    <div class="skh-ts-quote-meta">
                      <span>${esc(L('Bei', 'Price'))}: <b style="color:#17604E;">${esc(fmtMoney(q.quotedPrice || q.fare))}</b></span>
                      <span>${esc(L('Kuchukua', 'Pickup ETA'))}: <b>${esc(q.pickupEta || '—')}</b></span>
                      <span>${esc(L('Kufikisha', 'Delivery ETA'))}: <b>${esc(q.deliveryEta || '—')}</b></span>
                      ${q.providerVehicleType ? `<span>${esc(L('Chombo', 'Vehicle'))}: ${esc(q.providerVehicleType)}</span>` : ''}
                      ${Number(q.providerRating || 0) > 0 ? `<span>★ ${Number(q.providerRating).toFixed(1)}</span>` : ''}
                    </div>
                    ${q.quoteNote ? `<small class="skh-ts-note">"${esc(q.quoteNote)}"</small>` : ''}
                  </div>
                  ${isOpen && q.status === 'quoted'
                    ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="select-ride-quote" data-ride-id="${esc(r.id)}" data-offer-id="${esc(q.id)}">${esc(L('Chagua Huyu', 'Select Carrier'))}</button>`
                    : (isWinner ? `<span class="skh-ts-chosen-tag">✓ ${esc(L('Amechaguliwa', 'Selected'))}</span>` : '')}
                </div>`;
              }).join('')}
            </div>`
          : (isOpen ? `<div class="skh-ts-muted-box">${esc(L(`Inasubiri ofa za wasafirishaji (${pendingInvites} wamealikwa bado hawajajibu).`, `Waiting for carrier quotes (${pendingInvites} invited, awaiting response).`))}</div>` : '');

        const isAcceptedRide = ['accepted', 'pickup_pending', 'awaiting_pickup', 'picked_up', 'in_transit'].includes(String(r.status || ''));
        const isRidePaid = r.paymentVerified === true || String(r.paymentStatus || '') === 'paid';
        const ridePayBar = isAcceptedRide && !isRidePaid
          ? `<div class="skh-ts-paybar" style="margin:10px 0 6px;padding:10px 12px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:12px;">
              <div style="font-weight:800;color:#14532d;margin-bottom:6px;">${esc(L('Chaguo la Malipo · Salama · Haijalipwa bado', 'Payment Options · Protected · Unpaid'))}</div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                <button type="button" class="skh-ts-btn primary" data-skh-ts-action="open-escrow" data-ref-id="${esc(r.orderId || r.id)}">${esc(L('Lipia kwa SokoPay Escrow', 'Pay via SokoPay Escrow'))}</button>
                <button type="button" class="skh-ts-btn" data-skh-ts-action="pay-later-note" data-kind="transport">${esc(L('Lipa Baadaye kwa Makubaliano', 'Pay Later by Agreement'))}</button>
              </div>
              <small style="display:block;color:#166534;margin-top:5px;">${esc(L('Kwa ulinzi wako: malipo ya escrow huachiwa tu baada ya uthibitisho wa mwisho wa mpokeaji.', 'For your protection: escrow funds are released only after final delivery confirmation.'))}</small>
            </div>`
          : (isRidePaid ? `<div class="skh-ts-meta-row"><span style="color:#15803d;font-weight:800;">✓ ${esc(L('Malipo yamethibitishwa', 'Payment verified'))}</span></div>` : '');

        return `<article class="skh-ts-card" data-ride-id="${esc(r.id)}">
          <div class="skh-ts-card-top">
            <div>
              <b>${esc(r.cargoName || L('Usafiri', 'Transport'))}</b>
              <small class="skh-ts-route">${esc(r.fromLocation || '—')} &rarr; ${esc(r.toLocation || '—')}</small>
            </div>
            ${pill(r.status)}
          </div>
          <div class="skh-ts-meta-row">
            <span>Modi: <b>${r.requestMode === 'selected_provider' ? 'Moja kwa moja' : 'Ombi la Wazi'}</b></span>
            ${r.vehicleType ? `<span>Chombo: <b>${esc(r.vehicleType)}</b></span>` : ''}
            ${Number(r.cargoWeightKg || r.cargoWeight || 0) > 0 ? `<span>Uzito: <b>${Number(r.cargoWeightKg || r.cargoWeight)} kg</b></span>` : ''}
            <span>${esc(notifSummary)}</span>
            ${r.expiresAt && isOpen ? `<span>Muda: <b>${esc(fmtCountdown(r.expiresAt))}</b></span>` : ''}
            ${r.reminderCount ? `<span>Vikumbusho: <b>${r.reminderCount}</b></span>` : ''}
          </div>
          ${r.driverName ? `<div class="skh-ts-assigned">Msafirishaji: <b>${esc(r.driverName)}</b> · Nauli: <b>${esc(fmtMoney(r.agreedFare || r.fare))}</b>${r.pickupTokenRef ? ' · Pickup Token: <code>' + esc(r.pickupTokenRef) + '</code>' : ''}</div>` : ''}
          ${ridePayBar}
          ${quoteRows}
          <div class="skh-ts-actions">
            ${isOpen && pendingInvites > 0 ? `<button type="button" class="skh-ts-btn" data-skh-ts-action="remind-ride" data-ride-id="${esc(r.id)}">Tuma Ukumbusho (${pendingInvites})</button>` : ''}
            ${['searching', 'pending_acceptance', 'open', 'pending', 'accepted', 'pickup_pending', 'awaiting_pickup'].includes(String(r.status || '')) ? `<button type="button" class="skh-ts-btn danger" data-skh-ts-action="cancel-ride" data-ride-id="${esc(r.id)}">Ghairi Ombi</button>` : ''}
            ${['accepted', 'picked_up', 'in_transit', 'delivered'].includes(String(r.status || '')) ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="open-token-center">Thibitisha / Token Center</button>` : ''}
          </div>
        </article>`;
      }).join('');

      // [HARDENING B5 2026-12-07] Attach managed real-time listener while modal list is open
      if (!window.__skhTsLiveSkipRide) {
        const offersQ = skh.query(skh.collection(skh.db, 'delivery_offers'), skh.where('customerId', '==', me), skh.limit(200));
        let firstFire = true;
        TsSubRegistry.attach('ride:my_offers', offersQ, () => {
          if (firstFire) { firstFire = false; return; }
          const el = document.getElementById('rideMyRequestsList');
          if (!el || !el.offsetParent) { TsSubRegistry.detach('ride:my_offers'); return; }
          window.__skhTsLiveSkipRide = true;
          Promise.resolve(window.skhLoadMyTransportRequests()).finally(() => { window.__skhTsLiveSkipRide = false; });
        });
      }
    } catch (e) {
      host.innerHTML = `<div class="skh-ts-error">Imeshindwa kupakia maombi: ${esc(e && e.message)}</div>`;
    }
  };

  window.skhSelectTransportQuote = async function (rideId, offerId) {
    try {
      const res = await call('deliverySelectQuote', { rideId, offerId });
      const tokNote = res.pickupToken ? ` · Pickup Token: ${res.pickupToken}` : '';
      toast(`Umemchagua ${res.driverName} (${fmtMoney(res.agreedFare)})!${tokNote}`, 'success', 8000);
      await window.skhLoadMyTransportRequests();
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kuchagua ofa.', 'error', 6000);
    }
  };

  window.skhRemindTransportProviders = async function (rideId) {
    try {
      const res = await call('deliveryRemindProviders', { rideId });
      toast(`Ukumbusho umetumwa kwa wasafirishaji ${res.remindedCount}.`, 'success');
      await window.skhLoadMyTransportRequests();
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kutuma ukumbusho.', 'error', 5000);
    }
  };

  window.skhCancelTransportRequest = async function (rideId) {
    try {
      await call('deliveryCancel', { rideId });
      toast('Ombi la usafiri limeghairiwa.', 'info');
      await window.skhLoadMyTransportRequests();
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kughairi ombi.', 'error', 5000);
    }
  };

  /* ==========================================================================
   * 3. TRANSPORT PROVIDER DASHBOARD (Availability + Incoming Invitations + Quotes)
   * ========================================================================== */
  window.skhSetMyTransportAvailability = async function (status) {
    if (!uid()) return;
    try {
      const res = await call('deliverySetProviderAvailability', { availabilityStatus: status });
      document.querySelectorAll('[data-drv-avail]').forEach(b => {
        b.classList.toggle('is-active', b.getAttribute('data-drv-avail') === res.availabilityStatus);
      });
      toast(`Hali yako ya upatikanaji sasa ni: ${res.availabilityStatus.toUpperCase()}`, 'success');
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kubadili upatikanaji.', 'error');
    }
  };

  window.skhRefreshRideLocLabels = function () {
    ['ridePickupRegion', 'rideDestRegion', 'svcLocRegion'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && typeof el._skhRefreshLabels === 'function') el._skhRefreshLabels();
    });
  };

  window.skhRenderDriverQuotesPanel = async function (targetId) {
    const host = document.getElementById(targetId || 'dashWorkspace');
    if (!host) return;
    const me = uid();
    if (!me) { host.innerHTML = emptyBox({ icon: 'lock', title: L('Ingia kwanza', 'Please sign in first') }); return; }

    host.innerHTML = `<div class="skh-ts-wrap">
      <div class="skh-ws-toolbar">
        <div class="skh-ws-toolbar-meta">${esc(L('Chagua hali ya upatikanaji, kagua maombi yaliyokulingana na tuma ofa.', 'Set your availability, review matched requests, and send quotes.'))}</div>
        <div class="skh-ts-avail-group" role="group" aria-label="${esc(L('Upatikanaji wa msafirishaji', 'Carrier availability'))}">
          <button type="button" class="skh-ts-avail-btn" data-drv-avail="available" onclick="window.skhSetMyTransportAvailability('available')">● ${esc(L('Hewani', 'Available'))}</button>
          <button type="button" class="skh-ts-avail-btn" data-drv-avail="busy" onclick="window.skhSetMyTransportAvailability('busy')">◐ ${esc(L('Nina Kazi', 'Busy'))}</button>
          <button type="button" class="skh-ts-avail-btn" data-drv-avail="offline" onclick="window.skhSetMyTransportAvailability('offline')">○ ${esc(L('Nje', 'Offline'))}</button>
        </div>
      </div>
      <div id="drvIncomingOffersHost">${skel(3)}</div>
    </div>`;

    try {
      const snap = await skh.getDocs(skh.query(
        skh.collection(skh.db, 'delivery_offers'),
        skh.where('agentId', '==', me),
        skh.limit(80)
      ));
      const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const box = document.getElementById('drvIncomingOffersHost');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = emptyBox({
          icon: 'truck',
          title: L('Hakuna maombi yaliyolingana bado', 'No matched requests yet'),
          desc: L('Hakikisha tangazo lako la usafiri lina mikoa na wilaya sahihi na uko Hewani.', 'Make sure your transport listing has the right regions and districts and your status is Available.')
        });
        return;
      }
      box.className = 'skh-ts-list';
      box.innerHTML = list.map(o => {
        const canQuote = ['invited', 'offered', 'quoted'].includes(String(o.status || '')) && (!o.expiresAt || Date.parse(o.expiresAt) > Date.now());
        return `<article class="skh-ts-card">
          <div class="skh-ts-card-top">
            <div>
              <b>${esc(o.cargoName || L('Mzigo / Safari', 'Cargo / Trip'))}</b>
              <small class="skh-ts-route">${esc(o.fromLocation || '—')} &rarr; ${esc(o.toLocation || '—')}</small>
            </div>
            ${pill(o.status)}
          </div>
          <div class="skh-ts-meta-row">
            ${o.cargoWeightKg ? `<span>${esc(L('Uzito', 'Weight'))}: <b>${Number(o.cargoWeightKg)} kg</b></span>` : ''}
            ${o.vehicleType ? `<span>${esc(L('Chombo', 'Vehicle'))}: <b>${esc(o.vehicleType)}</b></span>` : ''}
            ${o.budgetFare ? `<span>${esc(L('Bajeti ya mteja', 'Client budget'))}: <b>${esc(fmtMoney(o.budgetFare))}</b></span>` : ''}
            ${o.quotedPrice ? `<span>${esc(L('Ofa yako', 'Your quote'))}: <b style="color:#17604E;">${esc(fmtMoney(o.quotedPrice))}</b></span>` : ''}
            ${o.pickupEta ? `<span>${esc(L('Kuchukua', 'Pickup ETA'))}: <b>${esc(o.pickupEta)}</b></span>` : ''}
            ${o.deliveryEta ? `<span>${esc(L('Kufikisha', 'Delivery ETA'))}: <b>${esc(o.deliveryEta)}</b></span>` : ''}
            ${o.expiresAt ? `<span>${esc(L('Mwisho', 'Expires'))}: ${esc(fmtCountdown(o.expiresAt))}</span>` : ''}
          </div>
          ${o.cargoDescription ? `<small class="skh-ts-note">${esc(o.cargoDescription)}</small>` : ''}
          ${canQuote ? `<form class="skh-ts-quote-form" onsubmit="event.preventDefault(); window.skhSubmitDriverQuoteInline('${jsEsc(o.rideId)}', this)">
            <input type="number" name="price" min="1" required placeholder="${esc(L('Bei (TSh) *', 'Price (TSh) *'))}" value="${o.quotedPrice ? Number(o.quotedPrice) : ''}">
            <input type="text" name="pickupEta" required placeholder="${esc(L('Muda wa kuchukua (mf. Saa 2) *', 'Pickup ETA (e.g. 2 hrs) *'))}" value="${esc(o.pickupEta || '')}">
            <input type="text" name="deliveryEta" required placeholder="${esc(L('Muda wa kufikisha (mf. Leo 18:00) *', 'Delivery ETA (e.g. Today 18:00) *'))}" value="${esc(o.deliveryEta || '')}">
            <input type="text" name="note" placeholder="${esc(L('Maelezo (hiari)', 'Note (optional)'))}" value="${esc(o.quoteNote || '')}">
            <button type="submit" class="skh-ts-btn primary">${esc(o.status === 'quoted' ? L('Sasisha Ofa', 'Update Quote') : L('Tuma Ofa', 'Send Quote'))}</button>
          </form>` : ''}
        </article>`;
      }).join('');

      // [HARDENING B5 2026-12-07] Attach managed real-time listener for incoming driver invitations/offers
      if (!window.__skhTsLiveSkipDrv) {
        const subKey = 'drv:incoming:' + (targetId || 'dashWorkspace');
        const drvQ = skh.query(skh.collection(skh.db, 'delivery_offers'), skh.where('agentId', '==', me), skh.limit(80));
        let firstFire = true;
        TsSubRegistry.attach(subKey, drvQ, () => {
          if (firstFire) { firstFire = false; return; }
          const el = document.getElementById('drvIncomingOffersHost');
          if (!el || !el.isConnected) { TsSubRegistry.detach(subKey); return; }
          window.__skhTsLiveSkipDrv = true;
          Promise.resolve(window.skhRenderDriverQuotesPanel(targetId)).finally(() => { window.__skhTsLiveSkipDrv = false; });
        });
      }
    } catch (e) {
      const box = document.getElementById('drvIncomingOffersHost');
      if (box) box.innerHTML = `<div class="skh-ts-error">Hitilafu: ${esc(e && e.message)}</div>`;
    }
  };

  window.skhSubmitDriverQuoteInline = async function (rideId, form) {
    const fd = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await call('deliverySubmitQuote', {
        rideId,
        quotedPrice: Number(fd.get('price')),
        pickupEta: String(fd.get('pickupEta') || '').trim(),
        deliveryEta: String(fd.get('deliveryEta') || '').trim(),
        note: String(fd.get('note') || '').trim()
      });
      toast('Ofa yako imewasilishwa na mteja amearifiwa!', 'success');
      window.skhRenderDriverQuotesPanel('dashWorkspace');
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kutuma ofa.', 'error', 5000);
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  /* ==========================================================================
   * 4. TWO-WAY SERVICES MARKETPLACE (Dual-Role: Seeker + Provider)
   * ========================================================================== */
  function ensureServiceRequestModal() {
    let m = document.getElementById('serviceRequestModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'serviceRequestModal';
    m.className = 'overlay-menu';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'svcReqModalTitle');
    m.style.cssText = 'z-index:99990;display:none;align-items:center;justify-content:center;padding:14px;';
    m.innerHTML = `<div class="skh-ts-modal-card">
      <header class="skh-ts-modal-head">
        <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhBack && window.skhBack()" aria-label="${esc(L('Rudi nyuma', 'Go back'))}" data-skh-aria-sw="Rudi nyuma" data-skh-aria-en="Go back">← <span data-skh-sw="Rudi" data-skh-en="Back">${esc(L('Rudi', 'Back'))}</span></button>
        <div>
          <h3 id="svcReqModalTitle" data-skh-sw="Omba Huduma" data-skh-en="Request a Service">${esc(L('Omba Huduma', 'Request a Service'))}</h3>
          <small data-skh-sw="Wateja na watoa huduma wote wanaweza kutuma ombi" data-skh-en="Both clients and providers can submit a service request">${esc(L('Wateja na watoa huduma wote wanaweza kutuma ombi', 'Both clients and providers can submit a service request'))}</small>
        </div>
        <button type="button" class="skh-ts-x" onclick="window.skhBack ? window.skhBack() : (document.getElementById('serviceRequestModal').style.display='none')" aria-label="${esc(L('Funga', 'Close'))}" data-skh-aria-sw="Funga" data-skh-aria-en="Close">✕</button>
      </header>
      <form id="svcReqForm" class="skh-ts-modal-body" onsubmit="event.preventDefault(); window.skhSubmitTwoWayServiceRequest();">
        <input type="hidden" id="svcReqTargetProviderId">
        <input type="hidden" id="svcReqTargetServiceId">
        <div id="svcReqTargetBanner" style="display:none;" class="skh-ts-assigned"></div>
        <div class="skh-ts-field">
          <label for="svcReqTitle" data-skh-sw="Unahitaji huduma gani? *" data-skh-en="What service do you need? *">${esc(L('Unahitaji huduma gani? *', 'What service do you need? *'))}</label>
          <input type="text" id="svcReqTitle" required minlength="3" placeholder="${esc(L('Mfano: Fundi umeme wa kurekebisha nyaya', 'e.g. Electrician to fix home wiring'))}" data-skh-ph-sw="Mfano: Fundi umeme wa kurekebisha nyaya" data-skh-ph-en="e.g. Electrician to fix home wiring">
          <div id="svcReqAutoMatchBar" class="skh-am-bar" aria-live="polite" hidden></div>
        </div>
        <div class="skh-ts-grid2">
          <div class="skh-ts-field">
            <label for="svcReqCategory" data-skh-sw="Kategoria ya Huduma" data-skh-en="Service Category">${esc(L('Kategoria ya Huduma', 'Service Category'))}</label>
            <select id="svcReqCategory">
              <option value="" data-skh-sw="Yoyote / Nyingine" data-skh-en="Any / Other">${esc(L('Yoyote / Nyingine', 'Any / Other'))}</option>
            </select>
          </div>
          <div class="skh-ts-field">
            <label for="svcReqSubCategory" data-skh-sw="Aina Ndogo ya Huduma" data-skh-en="Service Subcategory">${esc(L('Aina Ndogo ya Huduma', 'Service Subcategory'))}</label>
            <select id="svcReqSubCategory">
              <option value="" data-skh-sw="Chagua kategoria kwanza" data-skh-en="Select category first">${esc(L('Chagua kategoria kwanza', 'Select category first'))}</option>
            </select>
          </div>
        </div>
        <div class="skh-ts-field">
          <label for="svcReqMode" data-skh-sw="Aina ya Utoaji" data-skh-en="Delivery Mode">${esc(L('Aina ya Utoaji', 'Delivery Mode'))}</label>
          <select id="svcReqMode" onchange="document.getElementById('svcReqLocBox').style.display=this.value==='online'?'none':'block'">
            <option value="physical" data-skh-sw="Mahali Husika" data-skh-en="On-Site">${esc(L('Mahali Husika', 'On-Site'))}</option>
            <option value="online" data-skh-sw="Mtandaoni" data-skh-en="Remote / Online">${esc(L('Mtandaoni', 'Remote / Online'))}</option>
            <option value="flexible" data-skh-sw="Yoyote Inayofaa" data-skh-en="Flexible">${esc(L('Yoyote Inayofaa', 'Flexible'))}</option>
          </select>
        </div>
        <div id="svcReqLocBox" class="skh-ts-locbox">
          <b data-skh-sw="Eneo la Huduma · Mkoa → Wilaya → Kata" data-skh-en="Service Location · Region → District → Ward">${esc(L('Eneo la Huduma · Mkoa → Wilaya → Kata', 'Service Location · Region → District → Ward'))}</b>
          <div class="skh-ts-grid3">
            <select id="svcLocRegion" aria-label="${esc(L('Mkoa', 'Region'))}"></select>
            <select id="svcLocDistrict" aria-label="${esc(L('Wilaya', 'District'))}" disabled></select>
            <select id="svcLocWard" aria-label="${esc(L('Kata / Eneo', 'Ward / Area'))}"></select>
          </div>
          <input type="text" id="svcLocWardCustom" style="display:none;margin-top:6px;" placeholder="${esc(L('Andika jina la kata / mtaa', 'Enter ward or street name'))}" data-skh-ph-sw="Andika jina la kata / mtaa" data-skh-ph-en="Enter ward or street name">
        </div>
        <div class="skh-ts-field">
          <label for="svcReqDesc" data-skh-sw="Maelezo kamili ya kazi *" data-skh-en="Full job description *">${esc(L('Maelezo kamili ya kazi *', 'Full job description *'))}</label>
          <textarea id="svcReqDesc" rows="3" required minlength="5" placeholder="${esc(L('Eleza ukubwa wa kazi, vifaa kama vipo, na mahitaji maalum...', 'Describe scope, materials available, and special requirements...'))}" data-skh-ph-sw="Eleza ukubwa wa kazi, vifaa kama vipo, na mahitaji maalum..." data-skh-ph-en="Describe scope, materials available, and special requirements..."></textarea>
        </div>
        <div class="skh-ts-grid2">
          <div class="skh-ts-field">
            <label for="svcReqBudget" data-skh-sw="Bajeti ya makadirio (TSh)" data-skh-en="Estimated budget (TSh)">${esc(L('Bajeti ya makadirio (TSh)', 'Estimated budget (TSh)'))}</label>
            <input type="number" id="svcReqBudget" min="0" placeholder="${esc(L('Mfano: 50000', 'e.g. 50000'))}" data-skh-ph-sw="Mfano: 50000" data-skh-ph-en="e.g. 50000">
          </div>
          <div class="skh-ts-field">
            <label for="svcReqDate" data-skh-sw="Tarehe unayopendelea" data-skh-en="Preferred date">${esc(L('Tarehe unayopendelea', 'Preferred date'))}</label>
            <input type="date" id="svcReqDate">
          </div>
        </div>
        <button type="submit" id="btnSvcReqSubmit" class="skh-ts-btn primary" style="width:100%;padding:13px;font-size:14px;" data-skh-sw="Tuma Ombi la Huduma" data-skh-en="Submit Service Request">${esc(L('Tuma Ombi la Huduma', 'Submit Service Request'))}</button>
      </form>
    </div>`;
    document.body.appendChild(m);
    window.skhBindAdminLocation({
      regionId: 'svcLocRegion',
      districtId: 'svcLocDistrict',
      wardSelectId: 'svcLocWard',
      wardInputId: 'svcLocWardCustom'
    });
    return m;
  }

  window.skhOpenServiceRequestModal = function (opts) {
    opts = opts || {};
    if (skh.requireAuth && !skh.requireAuth()) return;
    const m = ensureServiceRequestModal();
    if (window.skhAutoMatch && typeof window.skhAutoMatch.populateServiceRequestCategories === 'function') {
      try { window.skhAutoMatch.populateServiceRequestCategories(); } catch (_) {}
    }
    const tProv = document.getElementById('svcReqTargetProviderId');
    const tSvc = document.getElementById('svcReqTargetServiceId');
    const banner = document.getElementById('svcReqTargetBanner');
    const titleEl = document.getElementById('svcReqTitle');
    if (tProv) tProv.value = opts.targetProviderId || '';
    if (tSvc) tSvc.value = opts.serviceId || '';
    if (titleEl && opts.title) titleEl.value = opts.title;
    if (banner) {
      if (opts.targetProviderId) {
        banner.style.display = 'block';
        banner.innerHTML = `Ombi la moja kwa moja kwa: <b>${esc(opts.providerName || 'Mtoa Huduma')}</b>`;
      } else {
        banner.style.display = 'none';
      }
    }
    m.style.display = 'flex';
  };

  window.skhSubmitTwoWayServiceRequest = async function () {
    const title = String((document.getElementById('svcReqTitle') || {}).value || '').trim();
    const category = String((document.getElementById('svcReqCategory') || {}).value || '').trim();
    const subCategory = String((document.getElementById('svcReqSubCategory') || {}).value || '').trim();
    const serviceMode = String((document.getElementById('svcReqMode') || {}).value || 'physical');
    const description = String((document.getElementById('svcReqDesc') || {}).value || '').trim();
    const budget = Number((document.getElementById('svcReqBudget') || {}).value || 0) || 0;
    const preferredDate = String((document.getElementById('svcReqDate') || {}).value || '').trim();
    const targetProviderId = String((document.getElementById('svcReqTargetProviderId') || {}).value || '').trim();
    const serviceId = String((document.getElementById('svcReqTargetServiceId') || {}).value || '').trim();
    const location = serviceMode === 'online' ? null : readAdminLoc('svcLoc');

    const btn = document.getElementById('btnSvcReqSubmit');
    if (btn) { btn.disabled = true; btn.textContent = 'Inatuma ombi...'; }
    try {
      const res = await call('serviceSubmitRequest', {
        requestMode: targetProviderId || serviceId ? 'direct' : 'open',
        targetProviderId: targetProviderId || null,
        serviceId: serviceId || null,
        title,
        category,
        subCategory: subCategory || null,
        serviceMode,
        location: (location && location.region) ? location : null,
        description,
        budget,
        preferredDate
      });
      if (window.skhMarkClean) window.skhMarkClean('serviceRequestModal');
      const form = document.getElementById('svcReqForm');
      if (form) form.reset();
      const m = document.getElementById('serviceRequestModal');
      if (m) m.style.display = 'none';
      toast(`Ombi la huduma limetumwa! Watoa huduma ${res.notifiedCount} wamearifiwa.`, 'success', 5500);
      if (window.activeProviderTab === 'my_submitted_requests') window.loadHubSubmittedRequests();
      if (typeof window.skhRenderEngagementTab === 'function' && document.getElementById('mySokoHaiModal')?.style.display === 'flex') {
        window.skhRenderEngagementTab('requests');
      }
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kutuma ombi la huduma.', 'error', 6000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Tuma Ombi la Huduma'; }
    }
  };

  window.skhSubmitServiceOfferInline = async function (requestId, form) {
    const fd = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await call('serviceSubmitOffer', {
        requestId,
        proposedPrice: Number(fd.get('price')),
        startEstimate: String(fd.get('startEstimate') || '').trim(),
        estimatedDuration: String(fd.get('duration') || '').trim(),
        message: String(fd.get('message') || '').trim()
      });
      toast('Ofa yako ya huduma imetumwa na mwombaji amearifiwa!', 'success');
      if (typeof window.loadHubIncomingTwoWayRequests === 'function') window.loadHubIncomingTwoWayRequests();
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kutuma ofa.', 'error', 5000);
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.skhSelectTwoWayServiceOffer = async function (requestId, offerId) {
    try {
      const res = await call('serviceSelectOffer', { requestId, offerId });
      toast(`Umemchagua ${res.providerName} (${fmtMoney(res.agreedPrice)})! Kazi imeanzishwa (#${String(res.orderId || '').slice(0, 8)}).`, 'success', 6000);
      if (window.activeProviderTab === 'offers_received') window.loadHubOffersReceived();
      if (window.activeProviderTab === 'my_submitted_requests') window.loadHubSubmittedRequests();
      if (document.getElementById('bydSvcOffersHost')) window.skhRenderBuyerTwoWayServices('bydSvcOffersHost');
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kuchagua ofa.', 'error', 6000);
    }
  };

  window.skhServiceJobAction = async function (requestId, action) {
    try {
      const res = await call('serviceUpdateJobStatus', { requestId, action });
      toast(`Hali ya kazi imesasishwa: ${res.status}`, 'success');
      if (window.activeProviderTab === 'active_tasks' && window.loadHubDetailedActiveTasks) window.loadHubDetailedActiveTasks();
      if (window.activeProviderTab === 'my_submitted_requests') window.loadHubSubmittedRequests();
      if (window.activeProviderTab === 'requests') window.loadHubIncomingTwoWayRequests();
      if (window.activeProviderTab === 'completed' && window.loadHubDetailedCompletedTasks) window.loadHubDetailedCompletedTasks();
      if (document.getElementById('bydSvcOffersHost')) window.skhRenderBuyerTwoWayServices('bydSvcOffersHost');
    } catch (e) {
      toast((e && e.message) || 'Imeshindwa kusasisha hali ya kazi.', 'error', 5000);
    }
  };

  /* Incoming Service Requests (BOTH direct receiverId AND matched open requests) */
  window.loadHubIncomingTwoWayRequests = async function () {
    const host = document.getElementById('hubDetailedNewReqArea');
    if (!host) return;
    const me = uid();
    if (!me) { host.innerHTML = emptyBox({ icon: 'lock', title: L('Ingia kwanza', 'Please sign in first') }); return; }
    host.innerHTML = skel(3);
    try {
      const [directSnap, openSnap, myOffSnap] = await Promise.all([
        skh.getDocs(skh.query(skh.collection(skh.db, 'requests'), skh.where('receiverId', '==', me), skh.limit(60))).catch(() => ({ docs: [] })),
        skh.getDocs(skh.query(skh.collection(skh.db, 'requests'), skh.where('matchedProviderIds', 'array-contains', me), skh.limit(60))).catch(() => ({ docs: [] })),
        skh.getDocs(skh.query(skh.collection(skh.db, 'offers'), skh.where('sellerId', '==', me), skh.limit(120))).catch(() => ({ docs: [] }))
      ]);
      const myOffers = new Map();
      myOffSnap.docs.forEach(d => { const o = d.data() || {}; if (o.requestId) myOffers.set(o.requestId, Object.assign({ id: d.id }, o)); });
      const byId = new Map();
      directSnap.docs.concat(openSnap.docs).forEach(d => {
        const r = Object.assign({ id: d.id }, d.data() || {});
        if (r.senderId === me) return; // dual-role guard: never show own request in incoming
        if (!['pending', 'quoted'].includes(String(r.status || 'pending'))) return;
        byId.set(d.id, r);
      });
      const list = [...byId.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      if (!list.length) {
        host.innerHTML = emptyBox({
          icon: 'inbox',
          title: L('Hakuna maombi mapya ya huduma kwa sasa', 'No new service requests right now'),
          desc: L('Hakikisha huduma zako zimechapishwa na ziko hai ili ulinganishwe na maombi ya wazi.', 'Publish an active service listing so you can be matched with open client requests.'),
          ctaLabel: '+ ' + L('Chapisha Huduma', 'Publish Service'),
          ctaAttr: `onclick="window.showForm && window.showForm('serviceForm')"`
        });
        return;
      }
      host.innerHTML = list.map(r => {
        const mine = myOffers.get(r.id);
        const title = r.title || r.itemTitle || L('Huduma', 'Service');
        const desc = r.description || r.detail1 || '';
        const budget = Number(r.budget || r.detail2 || 0);
        const isDirect = (r.requestMode === 'direct') || (r.receiverId === me);
        return `<article class="skh-ts-card">
          <div class="skh-ts-card-top">
            <div>
              <b>${esc(title)}</b>
              <small class="skh-ts-route">${esc(L('Mwombaji', 'Requester'))}: ${esc(r.senderName || L('Mteja', 'Client'))} · ${esc(isDirect ? L('Ombi la Moja kwa Moja', 'Direct Request') : L('Ombi la Wazi', 'Open Request'))}${r.locationLabel ? ' · ' + esc(r.locationLabel) : ''}</small>
            </div>
            ${pill(mine ? 'quoted' : r.status, mine ? L('Umetuma Ofa', 'Offer Sent') : undefined)}
          </div>
          ${desc ? `<p class="skh-ts-desc">${esc(desc)}</p>` : ''}
          <div class="skh-ts-meta-row">
            ${budget > 0 ? `<span>${esc(L('Bajeti', 'Budget'))}: <b>${esc(fmtMoney(budget))}</b></span>` : ''}
            ${r.category ? `<span>${esc(L('Kategoria', 'Category'))}: <b>${esc(r.category)}</b></span>` : ''}
            ${r.preferredDate ? `<span>${esc(L('Tarehe', 'Date'))}: <b>${esc(r.preferredDate)}</b></span>` : ''}
            ${mine ? `<span>${esc(L('Ofa yako', 'Your offer'))}: <b style="color:#17604E;">${esc(fmtMoney(mine.proposedPrice))}</b></span>` : ''}
          </div>
          <form class="skh-ts-quote-form" onsubmit="event.preventDefault(); window.skhSubmitServiceOfferInline('${jsEsc(r.id)}', this)">
            <input type="number" name="price" min="1" required placeholder="${esc(L('Bei (TSh) *', 'Price (TSh) *'))}" value="${mine ? Number(mine.proposedPrice) : (budget > 0 ? budget : '')}">
            <input type="text" name="startEstimate" placeholder="${esc(L('Kuanza (mf. Kesho 09:00)', 'Start (e.g. Tomorrow 09:00)'))}" value="${esc((mine && mine.startEstimate) || '')}">
            <input type="text" name="duration" placeholder="${esc(L('Muda (mf. Saa 3)', 'Duration (e.g. 3 hrs)'))}" value="${esc((mine && mine.estimatedDuration) || '')}">
            <input type="text" name="message" placeholder="${esc(L('Maelezo ya ofa *', 'Offer message *'))}" value="${esc((mine && mine.message) || '')}">
            <button type="submit" class="skh-ts-btn primary">${esc(mine ? L('Sasisha Ofa', 'Update Offer') : L('Tuma Ofa', 'Send Offer'))}</button>
          </form>
          ${isDirect && !mine ? `<div class="skh-ts-actions">
            <button type="button" class="skh-ts-btn danger" onclick="window.skhServiceJobAction('${jsEsc(r.id)}','reject')">${esc(L('Kataa Ombi', 'Decline Request'))}</button>
          </div>` : ''}
        </article>`;
      }).join('');
    } catch (e) {
      host.innerHTML = `<div class="skh-ts-error">${esc(L('Hitilafu kupakia maombi', 'Failed to load requests'))}: ${esc(e && e.message)}</div>`;
    }
  };

  /* Dual-Role Seeker Section: Requests I Submitted (no duplicate header H3 or duplicate CTA button!) */
  window.loadHubSubmittedRequests = async function () {
    const ws = document.getElementById('providerWorkspace');
    if (!ws) return;
    ws.innerHTML = `<div class="skh-ts-wrap">
      <div class="skh-ws-toolbar">
        <div class="skh-ws-toolbar-meta">${esc(L('Maombi ya huduma uliyotuma kwa wataalamu na watoa huduma wengine.', 'Service requests you have submitted to other specialists and providers.'))}</div>
        <button type="button" class="skh-ts-btn" onclick="window.loadHubSubmittedRequests()">${esc(L('Onyesha Upya', 'Refresh'))}</button>
      </div>
      <div id="hubSubmittedReqList">${skel(3)}</div>
    </div>`;
    await window.skhRenderBuyerTwoWayServices('hubSubmittedReqList');
  };

  /* Reusable requester renderer (works in BOTH Provider Hub AND Buyer Dashboard!) */
  window.skhRenderBuyerTwoWayServices = async function (hostId) {
    const host = document.getElementById(hostId);
    if (!host) return;
    const me = uid();
    if (!me) { host.innerHTML = emptyBox({ icon: 'lock', title: L('Ingia kwanza', 'Please sign in first') }); return; }
    try {
      const [reqSnap, offSnap] = await Promise.all([
        skh.getDocs(skh.query(skh.collection(skh.db, 'requests'), skh.where('senderId', '==', me), skh.limit(60))),
        skh.getDocs(skh.query(skh.collection(skh.db, 'offers'), skh.where('buyerId', '==', me), skh.limit(200)))
      ]);
      const offsByReq = new Map();
      offSnap.forEach(d => {
        const o = Object.assign({ id: d.id }, d.data() || {});
        if (o.requestId) {
          if (!offsByReq.has(o.requestId)) offsByReq.set(o.requestId, []);
          offsByReq.get(o.requestId).push(o);
        }
      });
      const list = reqSnap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      if (!list.length) {
        host.className = '';
        host.innerHTML = emptyBox({
          icon: 'send',
          title: L('Hujatuma ombi la huduma bado', 'No submitted service requests yet'),
          desc: L('Tuma ombi kupokea na kulinganisha ofa kutoka kwa mafundi na wataalamu walio karibu.', 'Submit a request to receive and compare quotes from verified specialists.'),
          ctaLabel: '+ ' + L('Omba Huduma', 'Request Service'),
          ctaAttr: `onclick="window.skhOpenServiceRequestModal && window.skhOpenServiceRequestModal()"`
        });
        return;
      }
      host.className = 'skh-ts-list';
      host.innerHTML = list.map(r => {
        const offers = (offsByReq.get(r.id) || []).sort((a, b) => Number(a.proposedPrice || 0) - Number(b.proposedPrice || 0));
        const isOpen = ['pending', 'quoted'].includes(String(r.status || '')) && !r.assignedProviderId;
        const nd = r.notificationDelivery || {};
        return `<article class="skh-ts-card">
          <div class="skh-ts-card-top">
            <div>
              <b>${esc(r.title || r.itemTitle || L('Huduma', 'Service'))}</b>
              <small class="skh-ts-route">${esc(r.requestMode === 'direct' ? L('Moja kwa moja', 'Direct') : L('Ombi la Wazi', 'Open Request'))}${r.locationLabel ? ' · ' + esc(r.locationLabel) : ''} · ${esc(fmtDate(r.createdAt))}</small>
            </div>
            ${pill(r.status)}
          </div>
          ${(r.description || r.detail1) ? `<p class="skh-ts-desc">${esc(r.description || r.detail1)}</p>` : ''}
          <div class="skh-ts-meta-row">
            ${Number(r.budget || r.detail2 || 0) > 0 ? `<span>${esc(L('Bajeti', 'Budget'))}: <b>${esc(fmtMoney(r.budget || r.detail2))}</b></span>` : ''}
            ${nd.attempted != null ? `<span>${esc(L('Arifa', 'Alerts'))}: <b>${nd.delivered || 0}/${nd.attempted}</b></span>` : ''}
            <span>${esc(L('Ofa', 'Offers'))}: <b>${offers.length}</b></span>
            ${r.assignedProviderName ? `<span>${esc(L('Aliyechaguliwa', 'Assigned to'))}: <b>${esc(r.assignedProviderName)}</b> (${esc(fmtMoney(r.agreedPrice || r.budget))})</span>` : ''}
          </div>
          ${offers.length ? `<div class="skh-ts-quotes">
            <div class="skh-ts-quotes-head"><b>${esc(L('Ofa Zilizopokelewa', 'Offers Received'))} (${offers.length})</b><small>${esc(L('Linganisha bei na muda', 'Compare price and timeline'))}</small></div>
            ${offers.map(o => `<div class="skh-ts-quote-row ${o.status === 'accepted' ? 'is-winner' : ''}">
              <div>
                <b>${esc(o.providerName || L('Mtoa Huduma', 'Provider'))}</b> ${pill(o.status)}
                <div class="skh-ts-quote-meta">
                  <span>${esc(L('Bei', 'Price'))}: <b style="color:#17604E;">${esc(fmtMoney(o.proposedPrice || o.currentPrice))}</b></span>
                  ${o.startEstimate ? `<span>${esc(L('Kuanza', 'Start'))}: <b>${esc(o.startEstimate)}</b></span>` : ''}
                  ${o.estimatedDuration ? `<span>${esc(L('Muda', 'Duration'))}: <b>${esc(o.estimatedDuration)}</b></span>` : ''}
                </div>
                ${o.message ? `<small class="skh-ts-note">"${esc(o.message)}"</small>` : ''}
              </div>
              ${isOpen && o.status === 'pending'
                ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="select-svc-offer" data-req-id="${esc(r.id)}" data-offer-id="${esc(o.id)}">${esc(L('Chagua', 'Select'))}</button>`
                : (o.status === 'accepted' ? `<span class="skh-ts-chosen-tag">✓ ${esc(L('Amechaguliwa', 'Selected'))}</span>` : '')}
            </div>`).join('')}
          </div>` : ''}
          ${(['accepted', 'in_progress', 'provider_completed'].includes(String(r.status || '')) && r.paymentVerified !== true && String(r.paymentStatus || '') !== 'paid')
            ? `<div class="skh-ts-paybar" style="margin:10px 0 6px;padding:10px 12px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;font-size:12px;">
                <div style="font-weight:800;color:#14532d;margin-bottom:6px;">${esc(L('Chaguo la Malipo ya Huduma · Haijalipwa bado', 'Service Payment Options · Unpaid'))}</div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                  ${r.orderId ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="svc-wallet-pay" data-order-id="${esc(r.orderId)}" data-amount="${Number(r.agreedPrice || r.budget || 0)}">${esc(L('Lipia kwa SokoPay', 'Pay with SokoPay'))}</button>` : ''}
                  <button type="button" class="skh-ts-btn" data-skh-ts-action="open-escrow" data-ref-id="${esc(r.orderId || r.id)}">${esc(L('Kituo cha Escrow', 'Escrow Center'))}</button>
                  <button type="button" class="skh-ts-btn" data-skh-ts-action="pay-later-note" data-kind="service">${esc(L('Lipa Baadaye', 'Pay Later'))}</button>
                </div>
                <small style="display:block;color:#166534;margin-top:5px;">${esc(L('Hali ya malipo hubadilika kuwa Imelipwa baada ya uthibitisho halisi wa mfumo.', 'Payment status updates to Paid only after verified server confirmation.'))}</small>
              </div>`
            : (r.paymentVerified === true || String(r.paymentStatus || '') === 'paid'
                ? `<div class="skh-ts-meta-row"><span style="color:#15803d;font-weight:800;">✓ ${esc(L('Malipo yamethibitishwa', 'Payment verified'))}</span></div>`
                : '')}
          <div class="skh-ts-actions">
            ${String(r.status || '') === 'expired' ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="repost-svc-req" data-title="${esc(r.title || r.itemTitle || '')}" data-desc="${esc(r.description || r.detail1 || '')}" data-budget="${Number(r.budget || r.detail2 || 0)}" data-category="${esc(r.category || '')}">${esc(L('Tuma Ombi Upya', 'Repost Request'))}</button>` : ''}
            ${['pending', 'quoted', 'accepted'].includes(String(r.status || '')) ? `<button type="button" class="skh-ts-btn danger" data-skh-ts-action="svc-job-action" data-req-id="${esc(r.id)}" data-job-act="cancel">${esc(L('Ghairi Ombi', 'Cancel Request'))}</button>` : ''}
            ${['accepted', 'in_progress', 'provider_completed'].includes(String(r.status || '')) ? `<button type="button" class="skh-ts-btn primary" data-skh-ts-action="svc-job-action" data-req-id="${esc(r.id)}" data-job-act="confirm_complete">${esc(L('Thibitisha Imekamilika', 'Confirm Completed'))}</button>` : ''}
          </div>
        </article>`;
      }).join('');

      // [HARDENING B5 2026-12-07] Attach managed real-time listener for incoming service offers
      if (!window.__skhTsLiveSkipSvcReq) {
        const subKey = 'svc:my_offers:' + hostId;
        const offQ = skh.query(skh.collection(skh.db, 'offers'), skh.where('buyerId', '==', me), skh.limit(200));
        let firstFire = true;
        TsSubRegistry.attach(subKey, offQ, () => {
          if (firstFire) { firstFire = false; return; }
          const el = document.getElementById(hostId);
          if (!el || !el.isConnected) { TsSubRegistry.detach(subKey); return; }
          window.__skhTsLiveSkipSvcReq = true;
          Promise.resolve(window.skhRenderBuyerTwoWayServices(hostId)).finally(() => { window.__skhTsLiveSkipSvcReq = false; });
        });
      }
    } catch (e) {
      host.innerHTML = `<div class="skh-ts-error">${esc(L('Imeshindwa kupakia maombi', 'Failed to load requests'))}: ${esc(e && e.message)}</div>`;
    }
  };
  window.skhRenderMyServiceRequests = window.skhRenderBuyerTwoWayServices;

  /* Dual-Role Seeker Section: Offers Received */
  window.loadHubOffersReceived = async function () {
    const ws = document.getElementById('providerWorkspace');
    if (!ws) return;
    const me = uid();
    ws.innerHTML = `<div class="skh-ts-wrap">
      <div class="skh-ws-toolbar">
        <div class="skh-ws-toolbar-meta">${esc(L('Ofa zote kutoka kwa watoa huduma kwenye maombi uliyotuma.', 'All quotes sent by providers on your submitted service requests.'))}</div>
        <button type="button" class="skh-ts-btn" onclick="window.loadHubOffersReceived()">${esc(L('Onyesha Upya', 'Refresh'))}</button>
      </div>
      <div id="hubOffersRecList">${skel(3)}</div>
    </div>`;
    if (!me) return;
    try {
      const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'offers'), skh.where('buyerId', '==', me), skh.limit(100)));
      const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
        .filter(o => o.kind === 'service_quote' || o.collectionName === 'services' || o.requestId)
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const box = document.getElementById('hubOffersRecList');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = emptyBox({
          icon: 'tag',
          title: L('Hujapokea ofa yoyote bado', 'No offers received yet'),
          desc: L('Tuma ombi la huduma na wataalamu waliolingana watakutumia ofa zao hapa.', 'Submit a service request and matched providers will send their offers here.'),
          ctaLabel: '+ ' + L('Omba Huduma', 'Request Service'),
          ctaAttr: `onclick="window.skhOpenServiceRequestModal && window.skhOpenServiceRequestModal()"`
        });
        return;
      }
      box.className = 'skh-ts-list';
      box.innerHTML = list.map(o => `<article class="skh-ts-card ${o.status === 'accepted' ? 'is-winner' : ''}">
        <div class="skh-ts-card-top">
          <div>
            <b>${esc(o.requestTitle || L('Ombi la Huduma', 'Service Request'))}</b>
            <small class="skh-ts-route">${esc(L('Kutoka', 'From'))}: ${esc(o.providerName || L('Mtoa Huduma', 'Provider'))}${o.locationLabel ? ' · ' + esc(o.locationLabel) : ''}</small>
          </div>
          ${pill(o.status)}
        </div>
        <div class="skh-ts-meta-row">
          <span>${esc(L('Bei', 'Price'))}: <b style="color:#17604E;">${esc(fmtMoney(o.proposedPrice || o.currentPrice))}</b></span>
          ${o.startEstimate ? `<span>${esc(L('Kuanza', 'Start'))}: <b>${esc(o.startEstimate)}</b></span>` : ''}
          ${o.estimatedDuration ? `<span>${esc(L('Muda', 'Duration'))}: <b>${esc(o.estimatedDuration)}</b></span>` : ''}
          <span>${esc(L('Tarehe', 'Date'))}: ${esc(fmtDate(o.updatedAt || o.createdAt))}</span>
        </div>
        ${o.message ? `<p class="skh-ts-desc">"${esc(o.message)}"</p>` : ''}
        ${o.status === 'pending' ? `<div class="skh-ts-actions">
          <button type="button" class="skh-ts-btn primary" onclick="window.skhSelectTwoWayServiceOffer('${jsEsc(o.requestId)}','${jsEsc(o.id)}')">${esc(L('Chagua Mtoa Huduma', 'Choose Provider'))}</button>
        </div>` : ''}
      </article>`).join('');
    } catch (e) {
      const box = document.getElementById('hubOffersRecList');
      if (box) box.innerHTML = `<div class="skh-ts-error">${esc(L('Hitilafu', 'Error'))}: ${esc(e && e.message)}</div>`;
    }
  };

  /* Dual-Role Section: Notifications (uses existing `notifications` collection!) */
  window.loadHubNotifications = async function () {
    const ws = document.getElementById('providerWorkspace');
    if (!ws) return;
    const me = uid();
    ws.innerHTML = `<div class="skh-ts-wrap">
      <div class="skh-ws-toolbar">
        <div class="skh-ws-toolbar-meta">${esc(L('Arifa za maombi ya huduma, ofa mpya na maendeleo ya kazi.', 'Alerts for service requests, new offers, and job updates.'))}</div>
        <button type="button" class="skh-ts-btn" onclick="window.openNotifications && window.openNotifications()">${esc(L('Kituo Kikuu', 'All Notifications'))}</button>
      </div>
      <div id="hubNotifsList">${skel(3)}</div>
    </div>`;
    if (!me) return;
    try {
      const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'notifications'), skh.where('userId', '==', me), skh.limit(60)));
      const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      const box = document.getElementById('hubNotifsList');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = emptyBox({
          icon: 'bell',
          title: L('Hakuna taarifa bado', 'No notifications yet'),
          desc: L('Arifa mpya za maombi na ofa za huduma zitaonekana hapa.', 'New request and offer notifications will appear here.')
        });
        return;
      }
      box.className = 'skh-ts-list';
      box.innerHTML = list.map(n => `<article class="skh-ts-card ${n.read ? '' : 'is-unread'}">
        <div class="skh-ts-card-top">
          <b>${esc(n.title || L('Taarifa', 'Notification'))}</b>
          <small>${esc(fmtDate(n.createdAt))}</small>
        </div>
        <p class="skh-ts-desc">${esc(n.message || n.body || '')}</p>
        ${!n.read ? `<button type="button" class="skh-ts-btn" onclick="window.skhMarkHubNotifRead('${jsEsc(n.id)}', this)">Weka Imesomwa</button>` : '<small style="color:#64748b;">✓ Imesomwa</small>'}
      </article>`).join('');

      // [HARDENING B5 2026-12-07] Live notification updates while Notifications view is mounted
      if (!window.__skhTsLiveSkipNotif) {
        const notifQ = skh.query(skh.collection(skh.db, 'notifications'), skh.where('userId', '==', me), skh.limit(60));
        let firstFire = true;
        TsSubRegistry.attach('hub:notifs', notifQ, () => {
          if (firstFire) { firstFire = false; return; }
          const el = document.getElementById('hubNotifsList');
          if (!el || !el.isConnected) { TsSubRegistry.detach('hub:notifs'); return; }
          window.__skhTsLiveSkipNotif = true;
          Promise.resolve(window.loadHubNotifications()).finally(() => { window.__skhTsLiveSkipNotif = false; });
        });
      }
    } catch (e) {
      const box = document.getElementById('hubNotifsList');
      if (box) box.innerHTML = `<div class="skh-ts-error">Hitilafu: ${esc(e && e.message)}</div>`;
    }
  };

  window.skhMarkHubNotifRead = async function (id, btn) {
    try {
      await skh.updateDoc(skh.doc(skh.db, 'notifications', id), { read: true, readAt: new Date().toISOString() });
      if (btn) { btn.outerHTML = '<small style="color:#64748b;">✓ Imesomwa</small>'; }
    } catch (e) {
      toast('Imeshindwa kusasisha taarifa.', 'error');
    }
  };

  /* [HARDENING B5 + A5 + B6 + B7 2026-12-07] Single delegated click handler (replaces inline onclicks) */
  if (!window.__skhTsDelegatedBound) {
    window.__skhTsDelegatedBound = true;
    document.addEventListener('click', async (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-skh-ts-action]') : null;
      if (!btn) return;
      const act = btn.getAttribute('data-skh-ts-action');
      if (act === 'select-ride-quote') {
        window.skhSelectTransportQuote(btn.dataset.rideId, btn.dataset.offerId);
      } else if (act === 'remind-ride') {
        window.skhRemindTransportProviders(btn.dataset.rideId);
      } else if (act === 'cancel-ride') {
        window.skhCancelTransportRequest(btn.dataset.rideId);
      } else if (act === 'open-token-center') {
        if (typeof window.openLogisticsTokenModal === 'function') window.openLogisticsTokenModal();
      } else if (act === 'select-svc-offer') {
        window.skhSelectTwoWayServiceOffer(btn.dataset.reqId, btn.dataset.offerId);
      } else if (act === 'svc-job-action') {
        window.skhServiceJobAction(btn.dataset.reqId, btn.dataset.jobAct);
      } else if (act === 'open-escrow') {
        if (typeof window.skhOpenEscrowCenter === 'function') window.skhOpenEscrowCenter();
        else if (typeof window.openSokoPayCenter === 'function') window.openSokoPayCenter();
        else toast('Fungua SokoPay / Escrow Center kwenye menyu ili kulipia kwa usalama.', 'info', 4500);
      } else if (act === 'pay-later-note') {
        // NEVER marks an order/request as paid client-side. Payment remains unpaid until server confirms.
        const kind = btn.dataset.kind === 'transport' ? 'usafiri' : 'huduma';
        toast(`Umechagua kulipa baadaye kwa makubaliano ya ${kind}. Hali itabaki "Haijalipwa" hadi malipo yathibitishwe na server.`, 'info', 6000);
      } else if (act === 'svc-wallet-pay') {
        const oid = String(btn.dataset.orderId || '').trim();
        if (!oid) { toast('Hakuna oda ya huduma iliyounganishwa.', 'error'); return; }
        btn.disabled = true;
        try {
          // Server-authoritative callable (deducts wallet + holds escrow atomically inside Firestore transaction)
          await call('serviceOrderWalletPay', { orderId: oid });
          toast('Malipo ya SokoPay Wallet yamehifadhiwa kwenye Escrow!', 'success', 6000);
          const host = document.getElementById('hubMyRequestsList') ? 'hubMyRequestsList' : 'myServiceRequestsHost';
          if (typeof window.skhRenderMyServiceRequests === 'function') window.skhRenderMyServiceRequests(host);
        } catch (err) {
          toast((err && err.message) || 'Imeshindwa kulipia kwa SokoPay Wallet.', 'error', 6000);
        } finally {
          btn.disabled = false;
        }
      } else if (act === 'repost-svc-req') {
        if (typeof window.skhOpenServiceRequestModal === 'function') {
          window.skhOpenServiceRequestModal();
          setTimeout(() => {
            const t = document.getElementById('svcReqTitle');
            const d = document.getElementById('svcReqDesc');
            const b = document.getElementById('svcReqBudget');
            const c = document.getElementById('svcReqCategory');
            if (t && btn.dataset.title) t.value = btn.dataset.title;
            if (d && btn.dataset.desc) d.value = btn.dataset.desc;
            if (b && Number(btn.dataset.budget || 0) > 0) b.value = btn.dataset.budget;
            if (c && btn.dataset.category) c.value = btn.dataset.category;
          }, 60);
        }
      }
    });

    // Auto-detach real-time listeners on mode switch, back/close, or page unload to prevent leaks
    window.addEventListener('beforeunload', () => TsSubRegistry.detachAll());
    window.addEventListener('skh:auth-logout', () => TsSubRegistry.detachAll());
    if (typeof window.switchMode === 'function' && !window.switchMode.__skhTsCleanup) {
      const _origSwitchMode = window.switchMode;
      const wrappedSwitch = function () {
        TsSubRegistry.detachAll();
        return _origSwitchMode.apply(this, arguments);
      };
      wrappedSwitch.__skhTsCleanup = true;
      window.switchMode = wrappedSwitch;
    }
  }

  /* Initialize cascading location dropdowns when DOM is ready */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRideLocationControls);
  } else {
    initRideLocationControls();
  }
})();
