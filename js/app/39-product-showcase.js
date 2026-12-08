/* ==== js/app/39-product-showcase.js ====
   SOKOHAI — PRODUCT SHOWCASE UI (Module 02 · UI)
   ----------------------------------------------------------------
   Modali ya bidhaa inayomfanya BIDHAA kuwa shujaa:
   hero media -> utambulisho/bei/upatikanaji -> variants -> maelezo ->
   usambazaji -> tathmini -> maswali -> muuzaji (fupi) -> bidhaa
   zinazohusiana (maduka mbalimbali) -> kifimbo cha kununua chini.

   Kanuni za utekelezaji:
   - Haiundi mifumo mipya ya bidhaa/duka/cart/chat/order — inatumia
     iliyopo (openProduct, addToCart, startChat, renderSpecialModesUI,
     openActionModal, openDirectHire, engagement 28, comments 35).
   - Ugumu wote wa mantiki uko 39-showcase-logic.js (unapimika).
   - Sehemu zisizo na data hazionyeshwi (hatubandiki uongo).
   ================================================================ */
import { skh } from './00-bootstrap.js';
import {
    psAvailability, psCanBid, psSpecRows, psHasDetails,
    psSummarizeReviews, psRatingDisplay, psVariantGroups, psVariantDelta,
    psBuildRails, psMoney, psNum, psTitle, psSellerName, psResolveStructuredVariant, psOptionValueAvailable, psImagesForSelection,
    psIsVideo, psServicePriceLabel, psConditionLabel, PS_PRODUCT, PS_SERVICE, PS_DRIVER, PS_FETCH_CAP, PS_LOW_STOCK
} from './39-showcase-logic.js';

(function () { 'use strict';

    function T(key, en, vars) {
        var s = null;
        try { if (window.t) s = window.t(key, vars); } catch (e) {}
        if (!s || s === key) {
            s = en;
            if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
        }
        return s;
    }
    function esc(s) { return skh.skhEscape(s == null ? '' : String(s)); }
    function jsEsc(s) { return skh.skhJsEsc ? skh.skhJsEsc(s == null ? '' : String(s)) : esc(s); }
    function $(id) { return document.getElementById(id); }
    function fmtDate(iso) {
        try { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(); } catch (e) { return ''; }
    }
    function starsHtml(r) {
        r = Math.round(Number(r) || 0);
        var full = '';
        var starSvg = (window.skhNavIcon ? window.skhNavIcon('star', 13) : '');
        for (var i = 0; i < 5; i++) full += '<span class="pm-star' + (i < r ? ' pm-star--on' : '') + '">' + starSvg + '</span>';
        return '<span class="pm-stars" aria-label="' + T('pm_stars', 'Nyota') + ' ' + r + ' ' + T('pm_stars_of', 'kati ya') + ' 5">' + full + '</span>';
    }

    /* ================================================================
     * UTAMBULISHO (chips, bei, upatikanaji, rating)
     * ================================================================ */
    function renderIdentity(p, col) {
        // Chips: aina / hali ya uuzaji / upatikanaji / eneo
        var chips = '';
        if (typeof skh.cardTypeBadge === 'function') chips += skh.cardTypeBadge(col);
        if (typeof skh.cardModeBadge === 'function') chips += skh.cardModeBadge(p);
        var av = psAvailability(p, col);
        // Mnada hai: mode badge ("Live Mnada") inatosha. Uliofungwa: onyesha.
        var dupAuction = (p.saleMode === 'auction' && av.kind === 'auction');
        if (av.label && !dupAuction) chips += '<span class="pm-avail pm-avail--' + av.kind + '">' + esc(av.label) + '</span>';
        // [PART 3 2026-11-24] Hali ya bidhaa (Mpya / Imetumika / Imekarabatiwa) — data halisi pekee
        if (col === PS_PRODUCT) {
            var condLbl = (typeof psConditionLabel === 'function') ? psConditionLabel(p) : '';
            if (condLbl) chips += '<span class="pm-avail pm-avail--cond">' + esc(condLbl) + '</span>';
        }
        if (typeof skh.cardLocation === 'function') {
            var loc = skh.cardLocation(p, col);
            if (loc) chips += loc;
        }
        $('pmChips').innerHTML = chips;

        $('pmTitle').textContent = ((window.skhLocField ? window.skhLocField(p, 'title') : null) || p.title) || psTitle(p, col);

        // Mstari wa tathmini (hufungua sehemu ya reviews)
        var rl = $('pmRatingLine');
        var rd = psRatingDisplay(p);
        if (rd) {
            rl.innerHTML = '<button type="button" class="pm-rating-link" onclick="window.skhPsGoReviews()">'
                + starsHtml(rd.avg) + ' <b>' + rd.avg.toFixed(1) + '</b>'
                + (rd.count ? ' <span class="pm-muted">(' + rd.count + ')</span>' : '')
                + '</button>';
        } else {
            rl.innerHTML = '';
        }

        // Bei kulingana na aina
        var priceEl = $('pmPrice');
        var price = psNum(p.price);
        var priceText = psMoney(p.price);
        if (col === PS_SERVICE) {
            priceText = psServicePriceLabel(p);
        } else if (col === PS_DRIVER) {
            priceText = price !== null && price > 0 ? T('card_from', 'Kuanzia') + ' ' + priceText : T('ps_price_negotiable', 'Maelewano');
        } else if (p.saleMode === 'auction') {
            var bid = (p.modeData && psNum(p.modeData.currentBid)) || price || 0;
            priceText = T('pm_current_bid', 'Dau la sasa') + ': ' + psMoney(bid);
        } else if (priceText === 'Maelewano') {
            priceText = T('ps_price_negotiable', 'Maelewano');
        } else if (p.baseUnit) {
            priceText += ' / ' + esc(p.baseUnit);
        }
        priceEl.textContent = priceText;

        // Fuatilia bei — kwa bidhaa za bei elekezi tu (si huduma/usafiri/mnada)
        var watchBtn = $('btnWatch');
        if (watchBtn) {
            watchBtn.style.display = (col === PS_PRODUCT && p.saleMode !== 'auction' && price !== null && price > 0) ? 'inline-flex' : 'none';
        }

        // [2026-11-06] Bei kwa idadi (rejareja + jumla) — jedwali moja kutoka
        // shared/wholesale-price-core.js (formula ileile ya server). Bei ya jumla
        // isiyo na idadi ya chini (wholesaleMinQty) ni ya POS/dukani pekee na
        // HAIONYESHWI sokoni (awali ilionyeshwa "Jumla: X" ingawa mnunuzi
        // hakuweza kuipata).
        var wn = $('pmWholesaleNote');
        if (wn) {
            var core = window.SKHWholesalePriceCore;
            var rows = (col === PS_PRODUCT && p.saleMode !== 'auction' && core) ? core.priceTable(p, psNum(p.tempVariantPrice)) : [];
            if (rows.length) {
                var unitLbl = p.baseUnit ? ' / ' + esc(p.baseUnit) : '';
                wn.hidden = false;
                wn.innerHTML = '<div class="pm-tier-title">' + esc(T('pm_tiers_title', 'Bei kwa idadi')) + '</div>'
                    + '<div class="pm-tier-table" role="table">' + rows.map(function (r) {
                        var range = r.to ? (r.from + '–' + r.to) : (r.from + '+');
                        return '<div class="pm-tier-row" role="row" data-from="' + r.from + '" data-to="' + (r.to || '') + '">'
                            + '<span role="cell">' + esc(range) + ' ' + esc(T('pm_tiers_units', 'vipande')) + '</span>'
                            + '<b role="cell">' + psMoney(r.price) + unitLbl + '</b>'
                            + '<small role="cell">' + esc(r.retail ? T('pm_tiers_retail', 'rejareja') : T('pm_tiers_wholesale', 'jumla')) + '</small></div>';
                    }).join('') + '</div>';
                window.skhPsPaintTierRows(p, parseInt(($('pmQty') || {}).value) || 1);
            } else {
                wn.hidden = true;
                wn.innerHTML = '';
            }
        }
    }

    /** Onyesha safu ya bei inayotumika kwa idadi iliyochaguliwa. */
    window.skhPsPaintTierRows = function (p, qty) {
        var wn = $('pmWholesaleNote');
        if (!wn || wn.hidden) return;
        wn.querySelectorAll('.pm-tier-row').forEach(function (r) {
            var from = parseInt(r.getAttribute('data-from')) || 1;
            var to = parseInt(r.getAttribute('data-to')) || Infinity;
            var on = qty >= from && qty <= to;
            r.classList.toggle('is-active', on);
            if (on) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');
        });
    };

    /* ================================================================
     * VARIANTS (data-driven; fallback ya kihafidhina kwa mavazi)
     * ================================================================ */
    function renderVariants(p, col) {
        var area = $('pmVariantSelectionArea');
        var groups = psVariantGroups(p, col);
        p.psVariants = {};
        p.selectedVariants = { size: 'N/A', color: 'N/A' };
        delete p.tempVariantPrice;
        if (!groups.length) {
            area.innerHTML = '';
            area.hidden = true;
            return;
        }
        var html = '';
        groups.forEach(function (g) {
            html += '<div class="pm-var-group"><div class="pm-var-label">' + esc(g.label) + '</div><div class="pm-var-chips">';
            g.options.forEach(function (o, i) {
                var available = psOptionValueAvailable(p, p.psVariants, g.key, o.value);
                var deltaTxt = o.delta ? ' <small class="pm-chip-delta">+' + Math.round(o.delta).toLocaleString() + '</small>' : '';
                html += '<button type="button" class="pm-chip' + (i === 0 && available ? ' pm-chip--on' : '') + (available ? '' : ' pm-chip--disabled') + '"'
                    + ' data-g="' + esc(g.key) + '" data-v="' + esc(o.value) + '" aria-pressed="' + (i === 0 && available) + '"' + (available ? '' : ' disabled aria-disabled="true"')
                    + ' onclick="window.skhSelectVariant(this.getAttribute(\'data-g\'), this.getAttribute(\'data-v\'), this)">'
                    + esc(o.value) + deltaTxt + '</button>';
            });
            html += '</div></div>';
            // chaguo-msingi: cha kwanza
            var firstAvailable = g.options.find(function (o) { return psOptionValueAvailable(p, p.psVariants, g.key, o.value); }) || g.options[0];
            p.psVariants[g.key] = firstAvailable.value;
            if (g.key === 'size') p.selectedVariants.size = firstAvailable.value;
            if (g.key === 'color') p.selectedVariants.color = firstAvailable.value;
        });
        html += '<div class="pm-var-delta" id="pmVarDelta"></div>';
        area.innerHTML = html;
        area.hidden = false;
        p.selectedStructuredVariant = psResolveStructuredVariant(p, p.psVariants);
        var structuredPrice = p.selectedStructuredVariant && psNum(p.selectedStructuredVariant.price);
        var delta = psVariantDelta(p, p.psVariants);
        if (structuredPrice !== null && structuredPrice !== undefined) p.tempVariantPrice = structuredPrice;
        else if (delta) p.tempVariantPrice = (psNum(p.price) || 0) + delta;
        refreshTotals(p);
    }

    function refreshTotals(p) {
        var totalEl = $('pmTotalPriceCalc');
        if (!totalEl) return; // mnada/huduma hazina jumla ya kununua
        if (p.saleMode === 'auction') return;
        var qty = parseInt(($('pmQty') || {}).value) || 1;
        // [§20 WHOLESALE] Bei ya tier husika kwa qty — inaonyeshwa kwenye
        // jumla na panel-hint. Hesabu hutoka skhModesCompute (backend doc).
        if (p.saleMode === 'wholesale' && typeof window.skhModesCompute === 'function') {
            var w = window.skhModesCompute(p).wholesale;
            // [2026-11-06] bei ya kipande = sheria ileile ya server (shared core).
            var unitP = typeof skh.buyerUnitPrice === 'function' ? skh.buyerUnitPrice(p, qty) : w.applicable(qty);
            totalEl.textContent = psMoney(unitP * qty);
            window.skhPsPaintTierRows(p, qty);
            var hint = document.getElementById('wsApplyHint');
            if (hint) {
                var baseP = psNum(p.price) || 0;
                hint.textContent = qty >= (w.minQty > 0 ? w.minQty : 0) && unitP < baseP
                    ? 'Umepata bei ya jumla: TSh ' + unitP.toLocaleString() + '/kipande (umepata TSh ' + ((baseP - unitP) * qty).toLocaleString() + ' zaidi)'
                    : 'Chagua angalau ' + (w.tiers.length ? w.tiers[0].minQty : w.minQty) + ' vipande ili kupata bei ya jumla';
            }
            return;
        }
        if (typeof skh.calculateDynamicPrice === 'function') {
            try { skh.calculateDynamicPrice(); return; } catch (e) {}
        }
        var base = typeof skh.buyerUnitPrice === 'function' ? skh.buyerUnitPrice(p, qty)
            : (psNum(p.tempVariantPrice) !== null ? psNum(p.tempVariantPrice) : (psNum(p.price) || 0));
        totalEl.textContent = psMoney(base * qty);
        window.skhPsPaintTierRows(p, qty);
    }
    window.skhPsRefreshTotal = refreshTotals; // [§20] qty-change engines wanaweza kusitisha hapa (07 changeQty).

    /* [§20 WHOLESALE CHECKOUT] Bei ya kipande = tier ya qty — total computed
     * kutoka modeData ya Firestore (hakuna kuchukua amount inayotumwa na
     * frontend blindly; qty inasemekana, tiers hutoka seller config). */
    window.skhWholesaleCheckout = async function () {
        if (!skh.requireAuth() || !skh.currentOpenProduct) return { ok: false, error: 'login' };
        var p = skh.currentOpenProduct;
        if (p.saleMode !== 'wholesale' || typeof window.skhModesCompute !== 'function') {
            try { window.addToCart && window.addToCart(true); } catch (e) {}
            return { ok: true, fallback: true };
        }
        var qty = parseInt((document.getElementById('pmQty') || {}).value) || 1;
        var w = window.skhModesCompute(p).wholesale;
        var unit = typeof skh.buyerUnitPrice === 'function' ? skh.buyerUnitPrice(p, qty) : w.applicable(qty);
        if (!isFinite(unit) || unit <= 0) { alert('Bei haijapatikana kwa kiasi hiki.'); return { ok: false, error: 'bei_haitapatikana' }; }
        // Malipo: bawana kiasi cha halisi (unit * qty) — sera iliyopo ya escrow.
        window.checkoutSeriousMode(Math.round(unit * qty));
        return { ok: true, amount: Math.round(unit * qty), unit: unit, qty: qty };
    };

    window.skhSelectVariant = function (groupKey, value, el) {
        var p = skh.currentOpenProduct;
        if (!p) return;
        p.psVariants = p.psVariants || {};
        if (!psOptionValueAvailable(p, p.psVariants, groupKey, value)) return;
        p.psVariants[groupKey] = value;
        p.selectedStructuredVariant = psResolveStructuredVariant(p, p.psVariants);
        if (groupKey === 'size') p.selectedVariants.size = value;
        if (groupKey === 'color') p.selectedVariants.color = value;
        if (el) {
            el.parentNode.querySelectorAll('.pm-chip').forEach(function (c) {
                c.classList.remove('pm-chip--on');
                c.setAttribute('aria-pressed', 'false');
            });
            el.classList.add('pm-chip--on');
            el.setAttribute('aria-pressed', 'true');
        }
        var structuredPrice = p.selectedStructuredVariant && psNum(p.selectedStructuredVariant.price);
        var delta = psVariantDelta(p, p.psVariants);
        if (structuredPrice !== null && structuredPrice !== undefined) p.tempVariantPrice = structuredPrice;
        else if (delta) p.tempVariantPrice = (psNum(p.price) || 0) + delta;
        else delete p.tempVariantPrice;
        var dEl = $('pmVarDelta');
        if (dEl) dEl.textContent = delta ? 'Ongezeko la chaguo: ' + psMoney(delta) : '';
        refreshTotals(p);
        psShowSelectionImages(p);
    };

    // [2026-10-31] Swap the gallery to the chosen variant's / colour's own pictures
    // (then the general pictures, no repeats). Nothing chosen -> general pictures.
    var psGeneralImages = new WeakMap(); // product object -> its general gallery (never written to data)
    function psShowSelectionImages(p) {
        var slider = $('pmImageSlider');
        if (!slider) return;
        if (!psGeneralImages.has(p)) psGeneralImages.set(p, (window.skhZoomImages || []).slice());
        var general = psGeneralImages.get(p);
        var own = psImagesForSelection(p, p.psVariants);
        var pics = own.concat(general.filter(function (u) { return own.indexOf(u) === -1; }));
        if (!pics.length) return;
        var key = pics.join('|');
        if (slider.getAttribute('data-variant-gallery') === key) return;
        slider.setAttribute('data-variant-gallery', key);
        window.skhZoomImages = pics;
        window.skhZoomIndex = 0;
        var esc = function (u) { try { return skh.skhEscape(String(u)); } catch (e) { return String(u); } };
        var opt = function (u) { try { return skh.getOptimizedImageUrl(u); } catch (e) { return u; } };
        slider.innerHTML = pics.map(function (pic, i) {
            return '<div data-variant-image="' + (i < own.length ? 'own' : 'general') + '" onclick="window.openImageZoom(window.skhZoomImages, ' + i + ')" style="min-width:100%; height:100%; display:flex; align-items:center; justify-content:center; scroll-snap-align:start; cursor:zoom-in;"><img src="' + esc(opt(pic)) + '" alt="" style="width:100%; height:100%; object-fit:contain; pointer-events:none;"></div>';
        }).join('');
        slider.scrollLeft = 0;
    }

    // Wrappers za urithi (18-cockpit selectors sasa ni data-driven;
    // hakuna tena ongezeko la kubahatisha la XXL).
    function legacyPick(group, size) {
        var chips = document.querySelectorAll('#pmVariantSelectionArea .pm-chip');
        for (var i = 0; i < chips.length; i++) {
            if (chips[i].getAttribute('data-g') === group && chips[i].getAttribute('data-v') === String(size)) return chips[i];
        }
        return null;
    }
    window.selectProductSize = function (size, element) {
        window.skhSelectVariant('size', size, element || legacyPick('size', size));
    };
    window.selectProductColor = function (color, element) {
        window.skhSelectVariant('color', color, element || legacyPick('color', color));
    };

    /* ================================================================
     * PANEL MAALUM (mnada) — tumia renderSpecialModesUI ILIYOPO
     * ================================================================ */
    function renderSpecial(p, col) {
        var area = $('pmSpecialModeArea');
        // [MODES R1 §40] Panel maalum inatolewa kwa AINA ZOTE za modes (si
        // auction tu) — modeData ni ya Firestore, hivyo panels hii ni ya kweli.
        if (col === PS_PRODUCT && p.saleMode === 'auction' && typeof window.renderSpecialModesUI === 'function') {
            area.hidden = false;
            area.innerHTML = '';
            window.renderSpecialModesUI('auction', area);
        } else if (col === PS_PRODUCT && (p.saleMode === 'group_buy' || p.saleMode === 'price_drop')
                   && typeof window.renderSpecialModesUI === 'function') {
            area.hidden = false;
            area.innerHTML = '';
            window.renderSpecialModesUI(p.saleMode, area);
        } else if (col === PS_PRODUCT && p.saleMode === 'wholesale'
                   && typeof window.skhModesCompute === 'function') {
            area.hidden = false;
            window.skhWholesalePanel(area, p);
        } else {
            area.hidden = true;
            area.innerHTML = '';
        }
    }

    /* [§19–§21 WHOLESALE PANEL] Tiers kutoka `modeData.tiers`/+legacy discount
     * rule — hii ndiyo details inayoonyesha jedwali kamili la jumla. */
    window.skhWholesalePanel = function (area, p) {
        var c = window.skhModesCompute(p);
        var w = c.wholesale;
        if (!w) { area.innerHTML = ''; area.hidden = true; return; }
        var rows = w.rows.map(function (r) {
            return '<tr><td style="padding:7px 10px; border-top:1px solid #e2e8f0; font-weight:700;">' + skh.skhEscape(r.range) + '</td>'
                + '<td style="padding:7px 10px; border-top:1px solid #e2e8f0; font-weight:900; color:#0B4F7A; text-align:right;">TSh ' + Number(r.price).toLocaleString() + '</td></tr>';
        }).join('');
        area.innerHTML = '<div style="background:#eff6ff; padding:15px; border-radius:18px; border:2px dashed #0B4F7A;" data-mode-panel="wholesale" data-lowest-ws="' + w.lowest + '">'
            + '<div style="text-align:center; margin-bottom:10px;"><b style="color:#0B4F7A;"> BEI YA JUMLA (WHOLESALE)</b></div>'
            + '<table style="width:100%; border-collapse:collapse; background:white; border-radius:12px; overflow:hidden; font-size:14px;">'
            + '<thead><tr style="background:#EAF8F2; color:#18352D;"><th style="padding:8px 10px; text-align:left; font-size:12px;">Idadi</th><th style="padding:8px 10px; text-align:right; font-size:12px;">Bei / Kipande</th></tr></thead>'
            + '<tbody>' + rows + '</tbody></table>'
            + '<div id="wsApplyHint" style="margin-top:10px; text-align:center; font-size:12.5px; color:#0B4F7A;"></div>'
            + '<small style="display:block; margin-top:8px; text-align:center; color:#64748b;">Chagua idadi hapo juu (Qty) — bei yakie inotingenea automatically kwa tiers hizi (halisi kutoka seller settings).</small></div>';
    };

    window.skhPsScrollToBid = function () {
        var el = $('pmSpecialModeArea');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var inp = $('userBidInput');
        if (inp) { setTimeout(function () { try { inp.focus(); } catch (e) {} }, 400); return; }
        // Mode-bar (group/wholesale): angalia kitufe cha kwanza cha panel badala
        var firstBtn = el ? el.querySelector('button') : null;
        if (firstBtn) setTimeout(function () { try { firstBtn.focus(); } catch (e) {} }, 400);
    };

    /* ================================================================
     * MAELEZO + SIFA (zilizopo tu)
     * ================================================================ */
    function renderDetails(p, col) {
        var sec = $('pmDetailsSec');
        if (!psHasDetails(p, col)) { sec.hidden = true; return; }
        sec.hidden = false;
        var descRaw = (window.skhLocField ? window.skhLocField(p, 'description') : null);
        var desc = ((descRaw || p.description || '')).trim();
        var descEl = $('pmDesc');
        if (desc && desc.toLowerCase() !== 'in-store product') descEl.textContent = desc;
        else descEl.textContent = T('ps_no_desc', 'Hakuna maelezo ya ziada.');
        descEl.classList.toggle('pm-muted', !(desc && desc.toLowerCase() !== 'in-store product'));

        var rows = psSpecRows(p, col);
        var grid = $('pmCustomDetails');
        grid.innerHTML = rows.map(function (r) {
            return '<div class="pm-spec"><span class="pm-spec-lbl">' + esc(r.label) + '</span>'
                + '<span class="pm-spec-val">' + esc(r.value) + '</span></div>';
        }).join('');
    }

    /* ================================================================
     * USAMBAZAJI NA ULINZI (mifumo iliyopo — hakuna ahadi mpya)
     * ================================================================ */
    // [ICON POLICY 2026-09] Hakuna emoji — icons za SVG (18-icons.js)
    function pico(name, size) {
        return window.skhNavIcon ? window.skhNavIcon(name, size || 16) : '';
    }
    function trustRow(iconName, text) {
        return '<div class="pm-trust-item"><span class="pm-trust-ic" aria-hidden="true">' + pico(iconName, 16) + '</span><span>' + text + '</span></div>';
    }

    function renderDelivery(p, col) {
        var list = $('pmDeliveryList');
        var rows = [];
        // [UI/TRUTH 2026-11-21] promise escrow protection only when escrow is actually switched on (launch scope)
        var escOn = !(window.skhLaunch && typeof window.skhLaunch.enabled === 'function') || window.skhLaunch.enabled('escrow');
        rows.push(escOn ? trustRow('shield-check', T('ps_escrow', 'Pesa yako inalindwa hadi upokee bidhaa.'))
                        : trustRow('shield-check', T('ps_direct_pay', 'Malipo ni kati yako na muuzaji. Kagua bidhaa kabla ya kulipa.')));

        var loc = p.location || p.region || '';
        var distance = '';
        try {
            if (p.coords && typeof p.coords.lat === 'number' && skh.userLat && skh.userLon && typeof skh.calculateDistance === 'function') {
                var km = skh.calculateDistance(skh.userLat, skh.userLon, p.coords.lat, p.coords.lon);
                if (km < 500) distance = ' (takriban ' + (km < 10 ? km.toFixed(1) : Math.round(km)) + ' km kutoka ulipo)';
            }
        } catch (e) {}

        if (col === PS_PRODUCT) {
            if (p.isOnline !== false) rows.push(trustRow('wallet', T('ps_pay_online', 'Lipa mtandaoni, kisha chukua au usafirishwe.')));
            if (p.isOffline === true && loc) rows.push(trustRow('shop', 'Ununuzi wa dukani: ' + esc(loc) + esc(distance)));
            else if (loc) rows.push(trustRow('map', 'Kuchukua mwenyewe: ' + esc(loc) + esc(distance)));
            rows.push(trustRow('truck', T('ps_transport', 'Utachagua dereva wakati wa kulipa.')));
        } else if (col === PS_SERVICE) {
            if (p.section === 'online' || p.online === true) rows.push(trustRow('globe', 'Huduma ya mtandaoni.'));
            else if (loc) rows.push(trustRow('map', 'Eneo: ' + esc(loc) + esc(distance)));
            rows.push(trustRow('clipboard', T('ps_service_order', 'Bonyeza "Agiza Huduma" au anza mazungumzo.')));
        } else if (col === PS_DRIVER) {
            if (p.pickupRegion || p.destinationRegion) {
                rows.push('<div class="pm-trust-item"><span class="pm-trust-ic" aria-hidden="true">' + pico('map', 16) + '</span><span>'
                    + esc(p.pickupRegion || '…') + ' <span class="pm-inline-arrow">' + pico('arrow-right', 13) + '</span> ' + esc(p.destinationRegion || '…') + '</span></div>');
            }
            if (p.vehicleType) rows.push(trustRow('truck', 'Chombo: ' + esc(p.vehicleType)));
            rows.push(trustRow('handshake', T('ps_driver_pay', 'Kubaliana nauli na dereva. Pesa inalindwa hadi mzigo ufike.')));
        }
        list.innerHTML = rows.join('');
    }

    /* ================================================================
     * TATHMINI (reviews kutoka comments array)
     * ================================================================ */
    var reviewsExpanded = {};
    var reviewMediaRegistry = {}; // revIdx -> [image urls]
    function reviewMediaHtml(c, revIdx) {
        var media = (c.media && c.media.length) ? c.media : (c.photo ? [c.photo] : []);
        if (!media.length) return '';
        var imgs = [];
        var html = '<div class="pm-rev-media">';
        media.forEach(function (u) {
            var eu = esc(u);
            if (psIsVideo(u)) {
                html += '<video src="' + eu + '" controls preload="metadata" class="pm-rev-video"></video>';
            } else {
                var imgIdx = imgs.length;
                imgs.push(u);
                html += '<button type="button" class="pm-rev-thumb" onclick="window.skhPsReviewZoom(' + revIdx + ',' + imgIdx + ')">'
                    + '<img src="' + eu + '" loading="lazy" alt="Picha ya tathmini"></button>';
            }
        });
        html += '</div>';
        reviewMediaRegistry[revIdx] = imgs;
        return html;
    }

    window.skhPsReviewZoom = function (revIdx, imgIdx) {
        if (typeof window.openImageZoom !== 'function') return;
        var imgs = reviewMediaRegistry[revIdx] || [];
        if (!imgs.length) return;
        window.openImageZoom(imgs, imgIdx || 0);
    };

    function renderReviews(p, col) {
        var sec = $('pmReviewsSec');
        var s = psSummarizeReviews(p.comments);
        var key = col + '__' + p.id;
        var type = col === PS_SERVICE ? 'service' : (col === PS_DRIVER ? 'transport' : 'product');

        /* [MAONI POLISH 2026-11-04] Kadi kamili ya TATHMINI: wastani mkubwa,
           nyota, idadi, na mgawanyo wa nyota 5→1 (bars). Ombi la mtumiaji:
           "maoni yafunguke vizuri, yaonekane maoni ya watu na tathmini nzuri". */
        var revCount = Number(s.count) || 0;
        var dist = [0, 0, 0, 0, 0];                    // index 0 = nyota 5
        (s.latest || []).forEach(function (c) {
            var r = Math.round(Number(c.rating) || 0);
            if (r >= 1 && r <= 5) dist[5 - r]++;
        });
        var barsHtml = '';
        for (var bi = 0; bi < 5; bi++) {
            var starN = 5 - bi, cnt = dist[bi];
            var pct = revCount ? Math.round(cnt * 100 / revCount) : 0;
            barsHtml += '<div class="pm-rv-bar-row">'
                + '<span class="pm-rv-bar-lbl">' + starN + '<span class="pm-rv-bar-star" aria-hidden="true">' + pico('star', 11) + '</span></span>'
                + '<span class="pm-rv-bar"><i style="width:' + pct + '%"></i></span>'
                + '<span class="pm-rv-bar-n">' + cnt + '</span></div>';
        }
        var cta = '<button type="button" class="pm-rv-cta" onclick="window.openRatingModal(\'' + jsEsc(p.id) + '\',\'' + type + '\',\'' + jsEsc(psTitle(p, col)) + '\')">'
            + pico('star', 14) + ' ' + T('rate_it', 'Toa Tathmini') + '</button>';

        var head = '<div class="pm-rv-card' + (revCount ? '' : ' is-empty') + '">'
            + '<div class="pm-rv-top">'
            +   (revCount
                ? '<div class="pm-rv-scorebox">'
                  + '<div class="pm-rv-avg">' + s.avg.toFixed(1) + '</div>'
                  + '<div class="pm-rv-meta">' + starsHtml(s.avg)
                  +   '<span class="pm-rv-count">' + revCount + ' tathmini</span></div>'
                  + '</div>'
                : '<div class="pm-rv-scorebox"><div class="pm-rv-meta">'
                  + '<b class="pm-rv-title">Tathmini za Wateja</b>'
                  + '<span class="pm-rv-count">Hakuna tathmini bado</span></div></div>')
            +   cta
            + '</div>'
            + (revCount
                ? '<div class="pm-rv-bars">' + barsHtml + '</div>'
                : '<div class="pm-rv-empty-state">'
                    + '<span class="pm-rv-empty-ic" aria-hidden="true">' + pico('star', 20) + '</span>'
                    + '<div><b>Bado hakuna tathmini</b>'
                    + '<p>Kuwa wa kwanza kumtathmini muuzaji baada ya kupokea bidhaa — maoni yako husaidia wateja wengine.</p></div>'
                    + '</div>')
            + '</div>';

        /* Chip ya kichwa cha sheet: ikiwa hakuna maoni ya umma lakini kuna
           tathmini, chip ionyeshe idadi ya tathmini (si tupu). */
        window.__skhReviewsCount = revCount;
        try {
            var chip = document.getElementById('skhCmPanelCount');
            if (chip && !String(chip.textContent || '').replace(/[^0-9]/g, '')) {
                chip.textContent = revCount ? String(revCount) : '';
            }
        } catch (e) {}

        if (!revCount) {
            sec.innerHTML = head;
            return;
        }
        reviewMediaRegistry = {};
        var show = reviewsExpanded[key] ? s.latest : s.latest.slice(0, 2);
        var list = show.map(function (c) {
            var revIdx = s.latest.indexOf(c);
            var name = esc(c.authorName || 'Mteja');
            var badge = c.verifiedDelivery
                ? '<span class="pm-rev-badge vd">' + pico('check', 11) + ' ' + T('ps_verified_delivery', 'Delivery Imethibitishwa') + '</span>'
                : (c.verifiedPurchase
                    ? '<span class="pm-rev-badge">' + pico('check', 11) + ' ' + T('ps_verified', 'Oda Imethibitishwa') + '</span>' : '');
            var text = c.text ? '<p class="pm-rev-text">' + esc(c.text) + '</p>' : '';
            return '<div class="pm-rev-item"><div class="pm-rev-top">'
                + '<b>' + name + '</b> ' + starsHtml(c.rating)
                + '<span class="pm-rev-date">' + esc(fmtDate(c.timestamp)) + '</span></div>'
                + badge + text + reviewMediaHtml(c, revIdx) + '</div>';
        }).join('');

        var toggle = '';
        if (s.latest.length > 2) {
            toggle = reviewsExpanded[key]
                ? '<button type="button" class="pm-rev-more" onclick="window.skhPsReviewsToggle(false)">Funga tathmini</button>'
                : '<button type="button" class="pm-rev-more" onclick="window.skhPsReviewsToggle(true)">Onyesha zote (' + s.latest.length + ')</button>';
        }
        sec.innerHTML = head + '<div class="pm-rev-list">' + list + '</div>' + toggle;
    }

    window.skhPsReviewsToggle = function (expand) {
        var p = skh.currentOpenProduct;
        if (!p) return;
        reviewsExpanded[(p.collectionName || PS_PRODUCT) + '__' + p.id] = !!expand;
        renderReviews(p, p.collectionName || PS_PRODUCT);
    };

    // Fungua fomu ya tathmini (ilikuwepo HTML lakini opener ilikosekana)
    window.openRatingModal = function (targetId, targetType, name) {
        if (!skh.requireAuth()) return;
        var m = $('ratingModal');
        if (!m || !targetId) return;
        $('ratingTargetId').value = targetId;
        if ($('ratingTargetType')) $('ratingTargetType').value = targetType || 'product';
        document.querySelectorAll('#ratingModal input[name="rate"]').forEach(function (r) { r.checked = false; });
        if ($('ratingComment')) $('ratingComment').value = '';
        if ($('ratingPhoto')) $('ratingPhoto').value = '';
        if ($('ratingVideoUrl')) $('ratingVideoUrl').value = '';
        m.style.display = 'flex';
    };

    window.skhPsGoReviews = function () {
        var el = $('pmReviewsSec');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    /* ================================================================
     * MUUZAJI (laki fupi — duka ni kitendo, si shujaa)
     * ================================================================ */
    function renderSeller(p, col) {
        var name = psSellerName(p);
        var nameEl = $('pmSellerName');
        nameEl.textContent = name;

        // [CARD 2026-09] Jina la jukwaa kulingana na AINA ya tangazo.
        var roleEl = $('pmSellerRole');
        if (roleEl) {
            roleEl.textContent = col === PS_SERVICE ? 'Mtoa Huduma'
                : (col === PS_DRIVER ? 'Mtoa Usafiri' : 'Muuzaji');
        }

        var wrap = $('sellerMiniDash');
        wrap.onclick = function () {
            var profileUid = p.userId || p.sellerId || (col === PS_SERVICE ? p.providerId : null) || (col === PS_DRIVER ? p.driverId : null);
            if (profileUid && typeof window.openSellerProfile === 'function') {
                // [FIX 2026-11-04] Kumbuka tulikotoka: sellerProfileModal hufunga
                // productModal; "Rudi nyuma"/X sasa inairudisha bidhaa.
                window.__skhProductReturn = { id: p.id, col: p.collectionName || PS_PRODUCT };
                window.openSellerProfile(profileUid, name);
            }
        };
        wrap.setAttribute('role', 'button');
        wrap.tabIndex = 0;
        wrap.onkeydown = function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wrap.onclick(); }
        };

        if ($('pmSellerVerified') && typeof skh.cardVerified === 'function') {
            // [R9] listing-level badge now; seller account/supplier badges from the public card below
            $('pmSellerVerified').innerHTML = skh.cardVerified(p, col);
            if (p.userId && typeof skh.getUserCard === 'function' && typeof skh.sellerTrustChips === 'function') {
                var vEl = $('pmSellerVerified'), forId = p.id;
                skh.getUserCard(p.userId).then(function (snap) {
                    var c = snap && snap.exists && snap.exists() ? snap.data() : null;
                    if (!c || !vEl || (skh.currentOpenProduct && skh.currentOpenProduct.id !== forId)) return;
                    var chips = skh.sellerTrustChips(c);
                    if (chips) vEl.innerHTML = skh.cardVerified(p, col) + chips;
                }).catch(function () {});
            }
        }
        var meta = $('pmSellerMeta');
        var rating = (typeof skh.cardRating === 'function') ? skh.cardRating(p) : '';
        var locTxt = p.location || p.region;
        meta.innerHTML = rating + (locTxt ? '<span class="pm-seller-loc">' + pico('map', 12) + ' ' + esc(locTxt) + '</span>' : '');

        if (typeof window.skhFetchSellerAvatar === 'function') {
            window.skhFetchSellerAvatar(p.userId, p.ownerPhoto || p.ownerPhotoURL || p.ownerAvatar || null, name);
        }
        var follow = $('btnFollow');
        if (follow) follow.style.display = (skh.currentUser && p.userId === skh.currentUser.uid) ? 'none' : 'flex';
    }

    /* ================================================================
     * RUDI KWENYE BIDHAA (2026-11-04)
     * Tatizo lililopimwa: ukifungua profaili ya muuzaji kutoka ndani ya
     * bidhaa, "Rudi nyuma"/X ilifunga profaili TU — productModal ilikuwa
     * imefungwa na one-UI-at-a-time, hivyo ukabaki na skrini tupu.
     * Sasa: tukifunga profaili tumerudi kwenye bidhaa ile ile.
     * ================================================================ */
    function restoreProductModal() {
        var ret = window.__skhProductReturn;
        if (!ret) return;
        var pm = document.getElementById('productModal');
        if (!pm) { window.__skhProductReturn = null; return; }
        /* [2026-11-04] Njia za kufunga ni tatu: "Rudi"/skhBack, X ya duka, na Escape.
           Escape huita closeModals() inayofunga VITU VYOTE kwa mzunguko huo huo —
           mara moja inaweza kuficha bidhaa tena baada ya kuiona. Kwa hiyo tunadai
           kwa muda mfupi (~1s) kwamba bidhaa ibaki wazi. */
        var n = 0;
        (function enforce() {
            var seller = document.getElementById('sellerProfileModal');
            if (seller && getComputedStyle(seller).display !== 'none') {   // duka bado wazi
                if (++n < 8) setTimeout(enforce, 160); else window.__skhProductReturn = null;
                return;
            }
            if (getComputedStyle(pm).display === 'none') {
                pm.style.display = 'flex';
                try { document.body.style.overflow = 'hidden'; } catch (e) {}
            }
            if (++n < 6) setTimeout(enforce, 160);
            else window.__skhProductReturn = null;
        })();
    }
    window.skhRestoreProductModal = restoreProductModal;

    function watchSellerReturn() {
        var seller = document.getElementById('sellerProfileModal');
        if (!seller || seller.__skhReturnWatched) return;
        // [2026-11-06] window.* so the module also loads in non-browser harnesses.
        if (typeof window.getComputedStyle !== 'function' || typeof window.MutationObserver !== 'function') return;
        seller.__skhReturnWatched = true;
        var wasOpen = window.getComputedStyle(seller).display !== 'none';
        new window.MutationObserver(function () {
            var open = window.getComputedStyle(seller).display !== 'none';
            if (wasOpen && !open) { try { restoreProductModal(); } catch (e) {} }
            wasOpen = open;
        }).observe(seller, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    watchSellerReturn();
    setTimeout(watchSellerReturn, 1500);
    setTimeout(watchSellerReturn, 4000);

    /* ================================================================
     * KIFIMBO CHA KUNUNUA (sticky) — states validi tu, handlers zilizopo
     * ================================================================ */
    // [CARD 2026-09] Idadi ya stock kutoka sehemu zinazotumika katalogini.
    function psStockOf(p) {
        var fields = ['stockQuantity', 'stock', 'quantity', 'qtyAvailable', 'inventory'];
        for (var i = 0; i < fields.length; i++) {
            var v = p[fields[i]];
            if (v != null && v !== '') {
                var n = psNum(v);
                if (n !== null) return n;
            }
        }
        return null; // haijulikani -> usizuie oda
    }

    // Andaa mstari wa qty: min/max (stock), kaunta na taarifa ya stock.
    function setupQty(p) {
        var qtyArea = $('pmQtyArea');
        var qtyEl = $('pmQty');
        var stockEl = $('pmStockInfo');
        if (!qtyArea || !qtyEl) return;
        var stock = psStockOf(p);
        // [UI REFINEMENT] Label ya idadi inaonyesha KIPIMO halisi cha muuzaji (Kg/Lita/Kipande)
        var lblEl = $('pmQtyLabel');
        if (lblEl) {
            var unitTxt = (p && p.baseUnit) ? String(p.baseUnit).trim() : '';
            lblEl.textContent = unitTxt ? ('Idadi (' + unitTxt + ')') : 'Idadi';
        }
        var minRaw = psNum(p.minOrderQuantity || p.minOrder || p.minQuantity);
        var minQty = (minRaw !== null && minRaw > 0) ? minRaw : 1;
        var maxQty = (stock !== null) ? Math.max(0, stock) : null;
        qtyEl.dataset.min = String(minQty);
        qtyEl.dataset.max = maxQty === null ? '' : String(maxQty);
        qtyEl.value = String(Math.min(minQty, maxQty === null ? minQty : Math.max(0, maxQty)));
        if (stockEl) {
            stockEl.classList.remove('is-low', 'is-out');
            if (stock === null) {
                stockEl.textContent = '';
            } else if (stock <= 0) {
                stockEl.textContent = 'Zimeisha';
                stockEl.classList.add('is-out');
            } else if (stock <= PS_LOW_STOCK) {
                stockEl.textContent = 'Zimebaki ' + stock;
                stockEl.classList.add('is-low');
            } else {
                stockEl.textContent = 'Zipo ' + stock;
            }
        }
        // Sawazisha vitufe vya +/- na jumla kupitia changeQty iliyopo.
        if (typeof window.changeQty === 'function') window.changeQty(0);
        else refreshTotals(p);
        // Kama mteja ameandika idadi kwa mkono, ikate kwenye min/stock.
        qtyEl.onchange = function () {
            var v = parseInt(qtyEl.value, 10);
            if (isNaN(v)) v = minQty;
            if (v < minQty) v = minQty;
            if (maxQty !== null && v > maxQty) v = maxQty;
            qtyEl.value = String(v);
            if (typeof window.changeQty === 'function') window.changeQty(0);
            else refreshTotals(p);
        };
    }

    function renderBar(p, col) {
        var actionArea = $('pmActionArea');
        var qtyArea = $('pmQtyArea');
        var av = psAvailability(p, col);

        var chatBtn = '<button type="button" class="pm-bar-btn pm-bar-chat" onclick="startChat()" aria-label="Muumbe muuzaji kwa chat" title="Mwasiliane kwa Chat"><span class="pm-bar-ic" aria-hidden="true">' + pico('chat', 16) + '</span><span class="pm-bar-lbl" data-no-i18n>Chat</span></button>';

        if (col === PS_PRODUCT && p.saleMode === 'auction') {
            qtyArea.style.display = 'none';
            if (psCanBid(p, col)) {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-bid" onclick="window.skhPsScrollToBid()"><span class="pm-bar-ic">' + pico('hammer', 16) + '</span><span class="pm-bar-lbl">Weka Dau</span></button>';
            } else {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-btn-dis" disabled aria-disabled="true">Mnada umefungwa</button>';
            }
            return;
        }

        // [§27 MODES ACTION BAR] Kila mode ina action yake mahususi:
        // group → Jiunge na Group; price_drop → Nunua kwa sasa; wholesale →
        // Nunua kwa Jumla (qty inaishi — tiers huwa kulingana na qty hiyo).
        if (col === PS_PRODUCT && p.saleMode === 'group_buy') {
            qtyArea.style.display = 'none';
            var gbStatus = (typeof window.skhModesCompute === 'function')
                ? window.skhModesCompute(p).group.status : 'active';
            if (gbStatus === 'active') {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="window.skhPsScrollToBid()"><span class="pm-bar-ic">' + pico('users', 16) + '</span><span class="pm-bar-lbl">Jiunge na Kundi</span></button>';
            } else {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-btn-dis" disabled aria-disabled="true">' + (gbStatus === 'successful' ? 'Kundi Limekamilika' : 'Deal Imekwisha') + '</button>';
            }
            return;
        }

        if (col === PS_PRODUCT && p.saleMode === 'price_drop') {
            qtyArea.style.display = 'none';
            var pdEnded = (typeof window.skhModesCompute === 'function')
                ? window.skhModesCompute(p).drop.ended : false;
            if (!pdEnded) {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="window.skhPsScrollToBid()"><span class="pm-bar-ic">' + pico('tag', 16) + '</span><span class="pm-bar-lbl">' + ((window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en') ? 'Buy at Current Price' : 'Nunua kwa Bei ya Sasa') + '</span></button>';
            } else {
                actionArea.innerHTML = chatBtn
                    + '<button type="button" class="pm-bar-btn pm-bar-btn-dis" disabled aria-disabled="true">Deal Imekwisha</button>';
            }
            return;
        }

        if (col === PS_PRODUCT && p.saleMode === 'wholesale') {
            // qty inaishi: bei mpya hukokokwa kwa tiers kwa kila qty change
            qtyArea.style.display = 'flex';
            setupQty(p);
            actionArea.innerHTML = chatBtn
                + '<button type="button" class="pm-bar-btn pm-bar-nego" onclick="window.skhPsNegotiate(\'product\')" aria-label="Pendekeza Bei" title="Pendekeza Bei kwa jumla"><span class="pm-bar-ic">' + pico('tag', 16) + '</span><span class="pm-bar-lbl">Pendekeza Bei</span></button>'
                + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="window.skhWholesaleCheckout()"><span class="pm-bar-ic">' + pico('package', 16) + '</span><span class="pm-bar-lbl">Nunua kwa Jumla</span></button>';
            refreshTotals(p);
            return;
        }

        if (col === PS_SERVICE) {
            qtyArea.style.display = 'none';
            // [COMMERCE CORE 2026-09] Huduma hupitia INJINI YA MAJADILIANO
            // (scope/deadline/bei -> makubaliano -> service order -> SokoPay),
            // si mfumo wa zamani wa 'requests' (openActionModal).
            actionArea.innerHTML = chatBtn
                + '<button type="button" class="pm-bar-btn pm-bar-primary" onclick="window.skhPsNegotiate(\'service\')"><span class="pm-bar-ic">' + pico('wrench', 16) + '</span><span class="pm-bar-lbl">Kadirio / Agiza Huduma</span></button>';
            return;
        }

        if (col === PS_DRIVER) {
            qtyArea.style.display = 'none';
            // [R8 TRANSPORT §31-§35 2026-09] KANUNI YA BIASHARA:
            //   "Panga/Omba Usafiri" = DIRECT BOOKING (ride request → payment)
            //   — haitategemei negotiation (injini tofauti). Hata transporter
            //   akiwa amefunga negotiation (negotiationAllowed=false), mteja
            //   ANABAKIA na njia ya booking/payment. Licha madgo (38 ille-gating),
            //   negotiation inabaki kama ONYO la kupendekeza nauli kupita CHAT.
            actionArea.innerHTML = chatBtn
                + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="window.skhPsBookTransport()"><span class="pm-bar-ic">' + pico('truck', 16) + '</span><span class="pm-bar-lbl">Omba Usafiri</span></button>'
                + '<button type="button" class="pm-bar-btn pm-bar-nego" onclick="window.skhPsNegotiate(\'transport\')" aria-label="Jadili Nauli (optional)" title="Jadili Nauli (optional — kupitia Chat)"><span class="pm-bar-ic">' + pico('tag', 16) + '</span><span class="pm-bar-lbl">Jadili Nauli</span></button>';
            return;
        }

        // PRODUCTS (kawaida)
        if (av.kind === 'out' || av.kind === 'offline') {
            qtyArea.style.display = 'none';
            var label = av.kind === 'offline' ? 'Dukani pekee' : 'Zimeisha';
            // [UI REFINEMENT] Vitufe viwili kwenye safu moja (Chat + hali ya stock)
            actionArea.innerHTML = '<div class="pm-actions-row">' + chatBtn
                + '<button type="button" class="pm-bar-btn pm-bar-btn-dis" disabled aria-disabled="true">' + label + '</button></div>';
            return;
        }

        qtyArea.style.display = 'flex';
        setupQty(p);
        /* [UI REFINEMENT 2026-11-04] Mpangilio uliokubaliwa:
             Safu 1: Chat + Weka Oda (upana sawa)
             Safu 2: Patana Bei (full width)
             Safu 3: Lipia Sasa (full width, kitufe cha msingi)
           HANDLERS ZILEZILE za awali — hakuna handler mpya:
             startChat() · addToCart(false) · skhPsNegotiate('product') ·
             addToCart(true) = buy-now: bidhaa inaingia kikapuni moja kwa moja
             na mtumiaji anapelekwa kwenye checkout/escrow, akichagua
             usafirishaji (delivery) au la — mchakato uleule uliopo. */
        actionArea.innerHTML = '<div class="pm-actions-row">'
            + '<button type="button" class="pm-bar-btn pm-bar-chat" onclick="startChat()" aria-label="Chat na muuzaji" title="Mwasiliane kwa Chat"><span class="pm-bar-ic" aria-hidden="true">' + pico('chat', 17) + '</span><span class="pm-bar-lbl" data-no-i18n>Chat</span></button>'
            + '<button type="button" class="pm-bar-btn pm-bar-order pm-bar-icon" onclick="addToCart(false)" aria-label="Weka oda" title="Weka Oda"><span class="pm-bar-ic" aria-hidden="true">' + pico('cart_plus', 20) + '</span></button>'
            + '</div>'
            + '<button type="button" class="pm-bar-btn pm-bar-nego pm-actions-wide" onclick="window.skhPsNegotiate(\'product\')" aria-label="Patana bei" title="Patana Bei (Jadili)"><span class="pm-bar-ic" aria-hidden="true">' + pico('tag', 17) + '</span><span class="pm-bar-lbl">Patana Bei</span></button>'
            + '<button type="button" class="pm-bar-btn pm-bar-pay pm-actions-wide" onclick="addToCart(true)" aria-label="Lipia Sasa" title="Lipia Sasa — unaenda moja kwa moja kwenye malipo (escrow); utachagua usafirishaji"><span class="pm-bar-ic" aria-hidden="true">' + pico('wallet', 17) + '</span><span class="pm-bar-lbl">Lipia Sasa</span></button>';
        refreshTotals(p);
    }

    /* ================================================================
     * NEGOTIATE ENTRY (spec §6, §9) — Product Details NI LAZIMA iwe na
     * kitufe cha "Pendekeza Bei/Jadili" kwa aina ZOTE (product/service/
     * transport). Flow kamili:
     *   Product Details → startChat (conversation na mmiliki) → nego form.
     * Hatuwezi kuruka hatua: 38 (skhNegoFormOpen) inahitaji conversation
     * hai (c.convId + partnerUid), hivyo tunazifungua kwanza kupitia
     * startChat iliyopo — haijiandiki upya.
     * ================================================================ */
    window.skhPsNegotiate = async function (kind) {
        if (typeof kind !== 'string') kind = 'product';
        // kind pekee → muktadha wa Product Details iliyofunguliwa sasa
        // (entity override hutumika na Route-Matcher n.k. — tazama chini).
        return window.skhChatNegotiate(kind, null);
    };

    /* [§2/§24 SEQUENCE FIX — SHARED CHAT-FIRST NEGOTIATION ENTRY]
       Njia MOJA rasmi ya kuanza negotiation: Details → Chat → Negotiation.
       Kipengele chochote (bidhaa, huduma, safari ya usafiri) kinachotaka
       kuanza negotiation hupita hapa:

         (1) Weka currentOpenProduct — startChat() isomayo inategemea hili.
         (2) startChat() → conversation hutengezwa/kufunguliwa kwanza.
         (3) Subiri attachConversation kumalize (convId + partnerUid).
         (4) Fungua fomu ya negotiation NDANI ya chat (si ndani ya booking).

       Hii ndiyo inayotumika na Product Details (skhPsNegotiate) na
       Route-Matcher (27-route-dispatch → skhChatNegotiate) — engine moja. */
    /* [NEGO-FIX 2026-09-21] Re-entrancy guard: double-tap ya "Toa Ofa"
       isianzisha negotiation mbili (na listeners/reads mara mbili). */
    var __skhNegoInFlight = null;
    window.skhChatNegotiate = async function (kind, entityOverride) {
        if (!skh.requireAuth()) return;
        if (typeof kind !== 'string') kind = 'product';
        var p = entityOverride && entityOverride.id ? entityOverride : skh.currentOpenProduct;
        if (!p || !p.id) { alert(T('ch_no_product', 'Hakuna kipengele kilichofunguliwa.')); return; }
        var sellerId = p.userId || p.providerId || p.driverId || p.sellerId || null;
        if (!sellerId) { alert(T('pr_no_email', 'Mmiliki huyu bado hana taarifa za mawasiliano.')); return; }
        if (skh.currentUser && sellerId === skh.currentUser.uid) { alert(T('pr_chat_self', 'Huwezi kujadili tangazo lako mwenyewe.')); return; }
        var flightKey = kind + ':' + (p.id || '') + ':' + sellerId;
        if (__skhNegoInFlight && __skhNegoInFlight.key === flightKey && (Date.now() - __skhNegoInFlight.at) < 12000) return;
        __skhNegoInFlight = { key: flightKey, at: Date.now() };
        try {
            // (1) Hakikisha startChat() inaona kipengele hiki (startChat inasoma
            //     skh.currentOpenProduct) — kamilisha muonekano wake.
            skh.currentOpenProduct = Object.assign({}, p, {
                userId: sellerId,
                ownerName: p.ownerName || p.sellerName || p.providerName || p.driverName || '',
                collectionName: p.collectionName || p.collection ||
                    (kind === 'service' ? 'services' : (kind === 'transport' ? 'ride_requests' : 'products'))
            });
            // (2–3) Fungua conversation kwanza; SUBIRI promise yenyewe (na
            // timeout ya 10s) — si polling vipofu ya 6s kama awali.
            // Negotiation si ujumbe wa kawaida: fungua chat na muktadha uliofungwa,
            // bila kuweka greeting inayomfanya mtumiaji aamini lazima aitume kwanza.
            var openPromise = (typeof window.startChat === 'function')
                ? window.startChat({ prefill: false, commerceKind: kind }) : null;
            if (openPromise && typeof openPromise.then === 'function') {
                try {
                    await Promise.race([
                        openPromise,
                        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('chat_timeout')); }, 10000); })
                    ]);
                } catch (eOpen) { /* angalia hali halisi ya chatCore chini */ }
            } else {
                // Fallback: startChat isiyorudisha promise — subiri kidogo.
                for (var i = 0; i < 16; i++) {
                    var c0 = skh.chatCore || {};
                    if (c0.convId && c0.partnerUid === sellerId) break;
                    await new Promise(function (r) { setTimeout(r, 250); });
                }
            }
            var cc = skh.chatCore || {};
            if (!cc.convId || cc.partnerUid !== sellerId) {
                alert('Mazungumzo hayajafunguka bado — jaribu tena baada ya sekunde chache.');
                return;
            }
            /* [NEGO-FIX 2026-09-21] NAVIGATION GUARD: kama mtumiaji ameondoka
               chat (kurudi Home n.k.) wakati tunasubiri — USIFUNGUE fomu hapa.
               Hii ndiyo ilisababisha "fomu inatokea nikiwa Home". */
            try {
                var cm = document.getElementById('chatModal');
                if (!cm || cm.style.display === 'none') return;
            } catch (eNav) {}
            // (4) Fomu ya negotiation ndani ya chat husika (Universal Bridge)
            var negoEntity = Object.assign({}, p, {
                sellerId: sellerId,
                sellerName: p.ownerName || p.sellerName || '',
                collection: p.collectionName || p.collection ||
                    (kind === 'service' ? 'services' : (kind === 'transport' ? 'ride_requests' : 'products'))
            });

            if (typeof window.skhNegoFormOpen === 'function') {
                await window.skhNegoFormOpen({ type: kind, entity: negoEntity });
            } else if (typeof window.skhOpenNegoForm === 'function') {
                window.skhOpenNegoForm(negoEntity, { chatId: cc.convId, sellerId: sellerId });
            } else if (typeof window.openNegotiationForm === 'function') {
                window.openNegotiationForm(negoEntity, { chatId: cc.convId, sellerId: sellerId });
            }
        } finally {
            if (__skhNegoInFlight && __skhNegoInFlight.key === flightKey) __skhNegoInFlight = null;
        }
    };

    /* ================================================================
     * HUDUMA / USAFIRI — fungua fomu ya MAJADILIANO (injini moja ya nego)
     * badala ya mifumo ya zamani (requests / direct-hire).
     * ================================================================ */
    window.skhPsOfferService = function () {
        if (!skh.requireAuth()) return;
        var p = skh.currentOpenProduct;
        if (!p || !p.id) { alert(T('ch_no_service', 'Hakuna huduma imefunguliwa.')); return; }
        if (typeof window.skhNegoFormOpen === 'function') {
            window.skhNegoFormOpen({ type: 'service', entity: p });
        } else if (typeof window.skhChatOpenServiceOffer === 'function') {
            window.skhChatOpenServiceOffer(p);
        } else if (typeof openActionModal === 'function') {
            openActionModal('service'); // fallback la zamani kama nego haijapakiwa
        }
    };
    /* ================================================================
     * [R8 TRANSPORT §31–§35 DIRECT BOOKING 2026-09]
     * "Omba Usafiri" = booking/payment ya Moja-kwa-Moja (SI negotiation):
     *   Details → booking/request (route match / ride-request) → payment.
     * Njia hii haijavunjwa na negotiationAllowed=false (gating ya 38
     * inagusa tu fomu ya negotiation, si booking).
     * Badili driver context ka sessionStorage ili 08-app-state (broadcast
     * ride request) ambaye ita-'preferential' kwa mfafard scelta transporter.
     * ================================================================ */
    window.skhPsBookTransport = function () {
        if (!skh.requireAuth()) return;
        var p = skh.currentOpenProduct;
        if (!p || !p.id) { alert(T('ch_no_transport', 'Hakuna safari/usafiri imefunguliwa.')); return; }
        var driverUid = p.userId || p.driverId || p.providerId || null;
        var driverName = p.ownerName || p.driverName || p.providerName || '';
        // [§31 DIRECT BOOKING] custom context wakurring openRideRequestModal
        // — njia ya biashara iliyo halisi (pf55 pick-nicoth tusigo side-line).
        try {
            sessionStorage.setItem('ride_pref_driver', JSON.stringify({
                uid: driverUid || null, name: driverName || '', listingId: p.id,
                listingCol: p.collectionName || 'drivers'
            }));
        } catch (e) {}
        if (typeof window.openRideRequestModal === 'function') {
            window.openRideRequestModal();
        } else if (typeof window.skhPsNegotiate === 'function') {
            // Fallback: kama modal haipo, tumia negotiation (njia ya mwisho,
            // inasakuza gate ya negotiationAllowed kwa usalama wa booking).
            window.skhPsNegotiate('transport');
        } else {
            alert('Sahau oni request form haijapakiwa — jaribu tena.');
        }
    };

    window.skhPsOfferTransport = function () {
        if (!skh.requireAuth()) return;
        var p = skh.currentOpenProduct;
        if (!p || !p.id) { alert(T('ch_no_transport', 'Hakuna safari/usafiri imefunguliwa.')); return; }
        if (typeof window.skhNegoFormOpen === 'function') {
            window.skhNegoFormOpen({ type: 'transport', entity: p });
        } else if (typeof window.skhChatOpenTransportOffer === 'function') {
            window.skhChatOpenTransportOffer(p);
        } else if (typeof window.openDirectHire === 'function') {
            window.openDirectHire(p.userId || '', p.driverName || p.ownerName || '', p.vehicleType || '');
        }
    };

    /* ================================================================
     * MASWALI — kitufe cha hero kufungua/sehemu ya comments
     * ================================================================ */
    window.skhHeroComments = function () {
        // [CARD 2026-09] Maoni hufunguka kama SHEET juu ya tangazo.
        if (typeof window.skhOpenMaoni === 'function') { window.skhOpenMaoni(); return; }
        // Njia ya zamani ikiwa moduli ya Maoni haijapakizwa.
        if (typeof window.skhCommentsToggle === 'function') window.skhCommentsToggle(true);
    };

    /* ================================================================
     * BIDHAA ZINAZOHUSIANA — rails safi, maduka mbalimbali
     * (overload ya skh.loadRelatedProducts; signature ya zamani imehifadhiwa)
     * ================================================================ */
    function cardHtml(d, col) {
        var raw = d.image || d.photo || (d.imagesArray && d.imagesArray[0]) || window.SKH_PLACEHOLDER_IMG || '';
        var img = skh.getOptimizedImageUrl ? skh.getOptimizedImageUrl(raw) : raw;
        var title = psTitle(d, col);
        var price = col === PS_PRODUCT ? psMoney(d.price) : (psNum(d.price) ? 'Kuanzia ' + psMoney(d.price) : 'Maelewano');
        var loc = d.location || d.region || (col === PS_DRIVER ? ((d.pickupRegion || '') + (d.destinationRegion ? ' -> ' + d.destinationRegion : '')) : '');
        var id = jsEsc(d.id), cc = jsEsc(d.collectionName || col);
        return '<button type="button" class="pm-rel-card" onclick="openProduct(\'' + id + '\',\'' + cc + '\')" aria-label="' + esc(title) + '">'
            + '<span class="pm-rel-img"><img src="' + esc(img) + '" loading="lazy" alt="" onerror="this.onerror=null;this.src=window.SKH_PLACEHOLDER_IMG||\'\';this.parentNode.classList.add(\'pm-rel-img--ph\')"></span>'
            + '<span class="pm-rel-body"><span class="pm-rel-title" data-user-content>' + esc(title) + '</span>'
            + '<span class="pm-rel-price">' + esc(price) + '</span>'
            + (loc ? '<span class="pm-rel-loc">' + (window.skhNavIcon ? window.skhNavIcon('map', 11) : '') + ' ' + esc(loc) + '</span>' : '')
            + '</span></button>';
    }

    async function gatherRelated(p, col, category) {
        var merged = new Map();
        function absorb(it) {
            if (!it || !it.id) return;
            var rc = it.collectionName || col;
            if (rc !== col) return;
            if (String(it.id) === String(p.id)) return;
            // [LIFECYCLE 2026-11-21] archived / deleted / hidden listings were offered in "Zinazofanana" and "Wauzaji wengine"
            if (rc === 'products' && typeof skh.productEligible === 'function' && !skh.productEligible(it)) return;
            if (!merged.has(it.id)) merged.set(it.id, Object.assign({ collectionName: rc }, it));
        }
        (skh.cachedItems || []).forEach(absorb);

        try {
            var snap = null;
            var base = skh.collection(skh.db, col);
            var queries = [];
            if (col === PS_DRIVER || !category) {
                queries.push(skh.query(base, skh.orderBy('createdAt', 'desc'), skh.limit(PS_FETCH_CAP)));
            } else {
                queries.push(skh.query(base, skh.where('category', '==', category), skh.orderBy('createdAt', 'desc'), skh.limit(PS_FETCH_CAP)));
                queries.push(skh.query(base, skh.where('category', '==', category), skh.limit(PS_FETCH_CAP)));
                queries.push(skh.query(base, skh.limit(PS_FETCH_CAP))); // wauzaji wengine/aina nyingine
            }
            for (var qi = 0; qi < queries.length && merged.size < PS_FETCH_CAP; qi++) {
                try {
                    var s = await skh.getDocs(queries[qi]);
                    if (s && s.forEach) s.forEach(function (doc) {
                        absorb(Object.assign({ id: doc.id }, doc.data()));
                    });
                } catch (e) { /* jaribu query nyingine isiyo na orderBy */ }
            }
        } catch (e) { /* cache ikishindwa kutosha, tutaonyesha iliyopo */ }

        return psBuildRails(Array.from(merged.values()), p, { collection: col });
    }

    var RAIL_DEFS = [
        // [REMEDIATION R3] other sellers, close but NOT the same specification
        ['relatedOffers', 'Wauzaji wengine — bidhaa inayokaribiana (vipimo tofauti au havijathibitishwa)'],
        ['similar', 'Zinazofanana'],
        ['moreCategory', 'Zaidi za aina hii'],
        ['otherSellers', 'Kutoka maduka mengine'],
        ['recommended', 'Pia unaweza kupenda']
    ];

    /* [2026-11-06 SOKO HURU] Linganisha ofa za bidhaa hii kutoka kwa wauzaji wengine:
       bei kwa kipimo, bei ya jumla (kama ipo, kutoka core ileile ya server), stock,
       mahali na hali. Mnunuzi anachagua muuzaji kabla ya oda au majadiliano. */
    function offersHtml(cur, offers) {
        var core = window.SKHWholesalePriceCore;
        function row(d, mine) {
            var unit = d.baseUnit ? ' / ' + esc(d.baseUnit) : '';
            var tiers = core ? core.tiersOf(d) : [];
            // [R3] wholesale minimum stated with its unit (e.g. "kuanzia 5 Kg")
            var ws = tiers.length ? esc('Bei ya jumla: ' + psMoney(tiers[0].price) + (d.baseUnit ? ' / ' + d.baseUnit : '') + ' ukinunua kuanzia ' + tiers[0].minQty + (d.baseUnit ? ' ' + d.baseUnit : '')) : '';
            var stock = psNum(d.stock);
            var cond = d.condition || d.itemCondition || '';
            return '<div class="pm-offer' + (mine ? ' is-current' : '') + '" role="row">'
                + '<div class="pm-offer-who" role="cell"><b>' + esc(psSellerName(d)) + '</b>'
                + '<small>' + esc([d.location || d.region || '', cond].filter(Boolean).join(' · ')) + '</small></div>'
                + '<div class="pm-offer-price" role="cell"><b>' + esc(psMoney(d.price)) + unit + '</b>' + (ws ? '<small>' + ws + '</small>' : '') + '</div>'
                + '<div class="pm-offer-stock" role="cell">' + (stock !== null ? esc((stock > 0 ? 'Zipo ' : 'Zimeisha ') + (stock > 0 ? stock : '')) : '') + '</div>'
                + '<div class="pm-offer-act" role="cell">' + (mine ? '<span class="pm-offer-tag">Unaiangalia</span>'
                    : '<button type="button" class="pm-offer-btn" onclick="openProduct(\'' + esc(d.id) + '\', \'products\')">Angalia ofa</button>') + '</div>'
                + '</div>';
        }
        return '<div class="pm-offers" role="table" aria-label="Linganisha wauzaji">'
            + '<div class="pm-rail-head"><h3>Linganisha wauzaji wa bidhaa hii <small>(' + (offers.length + 1) + ')</small></h3></div>'
            + row(cur, true) + offers.map(function (d) { return row(d, false); }).join('')
            + '<p class="pm-offers-note">Bei, stock na masharti ni ya kila muuzaji. Chagua muuzaji kabla ya kuweka oda au kupatana bei.</p>'
            + '</div>';
    }

    function renderRails(wrap, rails, col, key) {
        if (!rails) { wrap.hidden = true; return; }
        var hasOffers = !!(rails.offers && rails.offers.length);
        var any = hasOffers || RAIL_DEFS.some(function (r) { return rails[r[0]] && rails[r[0]].length; });
        if (!any) { wrap.hidden = true; return; }
        wrap.hidden = false;
        var html = hasOffers ? offersHtml(skh.currentOpenProduct || {}, rails.offers) : '';
        html += '<h2 class="pm-sec-title pm-related-title">Watu pia wanaangalia</h2>';
        RAIL_DEFS.forEach(function (def, i) {
            var items = rails[def[0]];
            if (!items || !items.length) return;
            html += '<div class="pm-rail" data-rail="' + def[0] + '">'
                + '<div class="pm-rail-head"><h3>' + esc(def[1]) + ' <small>(' + items.length + ')</small></h3>'
                + (items.length > 5 ? '<button type="button" class="pm-rail-grid-btn" onclick="window.skhRelatedToggle(this)">Tazama zote</button>' : '')
                + '</div><div class="pm-rail-track">' + items.map(function (d) { return cardHtml(d, col); }).join('') + '</div></div>';
        });
        wrap.innerHTML = html;
        wrap.dataset.key = key;
    }

    window.skhRelatedToggle = function (btn) {
        var rail = btn && btn.closest ? btn.closest('.pm-rail') : null;
        if (!rail) return;
        var grid = rail.classList.toggle('pm-rail--grid');
        btn.textContent = grid ? 'Funga' : 'Tazama zote';
    };

    skh.loadRelatedProducts = async function loadRelatedProducts(category, excludeId, colToUse) {
        var wrap = $('pmRelatedWrap');
        if (!wrap) return;
        var p = skh.currentOpenProduct;
        if (!p) return;
        var col = colToUse || p.collectionName || PS_PRODUCT;
        var key = col + '__' + excludeId;
        if (wrap.dataset.key === key && wrap.dataset.loaded === '1') return; // usijenge upya kwenye snapshot
        wrap.hidden = false;
        wrap.dataset.key = key;
        wrap.innerHTML = '<div class="pm-rel-loading" aria-live="polite">Inatafuta bidhaa zinazofanana…</div>';
        try {
            var rails = await gatherRelated(p, col, category || p.category || p.subCategory || '');
            if (wrap.dataset.key !== key) return; // bidhaa nyingine imefunguliwa
            renderRails(wrap, rails, col, key);
            wrap.dataset.loaded = '1';
        } catch (e) {
            wrap.hidden = true;
        }
    };

    /* ================================================================
     * RENDERER KUU — huitwa na openProduct (07-product.js)
     * ================================================================ */
    var lastShowcaseKey = null;

    function refreshProductAdSlot(product, collectionName) {
        var host = $('pmAdSlot');
        if (!host || !product) return;
        var placement = collectionName === PS_SERVICE ? 'service_detail' : 'product_detail';
        if (collectionName === PS_PRODUCT) {
            if (product.saleMode === 'auction') placement = 'auction';
            else if (product.saleMode === 'group_buy') placement = 'group_buy';
            else if (product.saleMode === 'price_drop') placement = 'price_drop';
        }
        host.dataset.skhAdSlot = placement;
        host.dataset.skhAdEntityType = collectionName === PS_SERVICE ? 'service' : (collectionName === PS_DRIVER ? 'transport' : 'product');
        host.dataset.skhAdEntityId = String(product.id || '');
        host.dataset.skhAdCategory = String(product.category || product.categoryName || product.serviceType || '');
        host.dataset.skhAdRegion = String(product.region || product.location || '');
        host.dataset.skhAdMode = String(product.saleMode || '');
        host.dataset.skhAdSurface = placement + '_details';
        try {
            if (window.skhAdDeliveryController && typeof window.skhAdDeliveryController.refreshSlot === 'function') {
                window.skhAdDeliveryController.refreshSlot(host, { force: true });
            }
        } catch (_) { /* Delivery is optional and never blocks product details. */ }
    }

    // [FIX] Icons za engagement (♡///＋) zilikuwa hazijawahi kujazwa
    // (skhInitEngagementIcons haikuitwa popote). Jaza sasa na kila render.
    function ensureEngagementIcons() {
        if (typeof window.skhInitEngagementIcons === 'function') {
            try { window.skhInitEngagementIcons(); } catch (e) {}
        }
        // Kipochi: kama maktaba bado haijapakia, andika heart/bookmark msingi
        var I = window.SKH_ICONS || {};
        var map = { engIcoLike: I.like, engIcoSave: I.save, engIcoWatch: I.watch, engIcoFollow: I.follow };
        Object.keys(map).forEach(function (id) {
            var el = document.getElementById(id);
            if (el && !el.innerHTML && map[id]) el.innerHTML = map[id];
        });
    }

    // Sawazisha aria-pressed na hali halisi ya engagement (28 huweka class)
    function syncEngagementAria() {
        var st = window.skhEngagementState || {};
        var p = skh.currentOpenProduct;
        if (!p) return;
        var key = (p.collectionName || 'products') + '__' + p.id;
        var set = function (id, on) {
            var el = document.getElementById(id);
            if (el) el.setAttribute('aria-pressed', on ? 'true' : 'false');
        };
        set('btnLike', !!(st.liked && st.liked[key]));
        set('btnSave', !!(st.saved && st.saved[key]));
        set('btnWatch', !!(st.watched && st.watched[key]));
        set('btnFollow', !!(st.following && st.following[p.userId]));

        // [2026-11-04] Safu mpya ya engagements chini ya bidhaa (post-style):
        // hali ya "nilipenda/nimehifadhi" ionekane mara moja, na namba
        // zisizo na thamani (0) zisilete kelele.
        var paintOn = function (id, active) {
            var el = document.getElementById(id);
            if (!el) return;
            el.setAttribute('aria-pressed', active ? 'true' : 'false');
            el.classList.toggle('skh-eng-active', !!active);
        };
        paintOn('pmEngLikeBtn', !!(st.liked && st.liked[key]));
        paintOn('pmEngSaveBtn', !!(st.saved && st.saved[key]));
        syncEngagementCounts();
    }

    // Namba za engagements: onyesha ikizidi 0, ficha ikiwa 0/tupu.
    function syncEngagementCounts() {
        ['pmLikesCount', 'pmCommentsCount', 'pmSharesCount'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            var n = parseInt(String(el.textContent || '0').replace(/[^0-9]/g, ''), 10);
            if (isFinite(n) && n > 0) el.removeAttribute('hidden');
            else el.setAttribute('hidden', '');
        });
    }
    window.skhSyncEngagementCounts = syncEngagementCounts;

    /* ================================================================
     * MWITIKIO WA VITUFE (2026-11-04)
     * 1) Kila kitufe kikionekana kubonyea mara moja (.is-pressed) —
     *    mteja asihisi kitufe kimeganda.
     * 2) Namba za engagements zinasogea pale hali inabadilika kweli
     *    (baada ya server) — si kwa kubonyeza tu.
     * ================================================================ */
    function bindPressFeedback() {
        ['pmSellerCard', 'pmEngageRow', 'pmStickyStack', 'pmInquireCard'].forEach(function (id) {
            var host = document.getElementById(id);
            if (!host || host.__pressBound) return;
            host.__pressBound = true;
            host.addEventListener('pointerdown', function (e) {
                var btn = e.target && e.target.closest ? e.target.closest('button') : null;
                if (!btn || btn.disabled) return;
                btn.classList.add('is-pressed');
                setTimeout(function () { btn.classList.remove('is-pressed'); }, 180);
            }, { passive: true });
        });
    }

    function bindEngagementCounters() {
        var pairs = [
            ['pmEngLikeBtn', 'pmLikesCount'],
            ['pmEngSaveBtn', null]
        ];
        pairs.forEach(function (pr) {
            var btn = document.getElementById(pr[0]);
            if (!btn || btn.__cntBound) return;
            btn.__cntBound = true;
            btn.addEventListener('click', function () {
                var was = btn.classList.contains('skh-eng-active');
                setTimeout(function () {
                    var is = btn.classList.contains('skh-eng-active');
                    if (is === was) { syncEngagementCounts(); return; }
                    var el = pr[1] ? document.getElementById(pr[1]) : null;
                    if (el) {
                        var n = parseInt(String(el.textContent || '0').replace(/[^0-9]/g, ''), 10) || 0;
                        el.textContent = String(Math.max(0, n + (is ? 1 : -1)));
                    }
                    syncEngagementCounts();
                }, 650);
            });
        });
    }

    function bindProductActions() {
        bindPressFeedback();
        bindEngagementCounters();
    }
    window.skhBindProductActions = bindProductActions;
    setTimeout(bindProductActions, 0);
    setTimeout(bindProductActions, 1500);
    setTimeout(syncEngagementCounts, 900);
    setTimeout(syncEngagementCounts, 2500);
    if (typeof window.skhRefreshEngagementButtons === 'function') {
        var _origRefresh = window.skhRefreshEngagementButtons;
        window.skhRefreshEngagementButtons = function () {
            var r = _origRefresh.apply(this, arguments);
            try { syncEngagementAria(); } catch (e) {}
            return r;
        };
    }

    /* ================================================================
     * INQUIRE — "Uliza kuhusu bidhaa" (kadi ndani ya details).
     * Launcher PEKEE: kitufe kinaita window.skhOpenMaoni() (panel ya
     * MASWALI & MAJIBU iliyopo — 35-comments.js). Hapa tunaongeza idadi
     * halisi ya maswali kwa bidhaa hii kutoka collection `comments`
     * (read: public) — hakuna collection, callable au handler mpya.
     * ================================================================ */
    function renderInquire(p) {
        // [INQUIRY 2026-11] Beji ya "Uliza Zaidi kuhusu Bidhaa" sasa inaonyesha
        // maswali YAKE (collection `productInquiries`) — sio idadi ya maoni ya
        // umma. Maoni yana kaunta yake kwenye kitufe cha Maoni.
        var el = document.getElementById('pmInquireCount');
        if (!el) return;
        el.textContent = '';
        try {
            if (!p || !p.id) return;
            if (typeof window.skhRefreshInquireBadge === 'function') {
                window.skhRefreshInquireBadge();
            }
        } catch (e) {}
    }

    window.skhRenderShowcase = function (found, col) {
        if (!found) return;
        col = col || found.collectionName || PS_PRODUCT;
        ensureEngagementIcons();
        try { refreshProductAdSlot(found, col); } catch (_) {}
        // [2026-11-04] Namba za engagements husasishwa baada ya render
        // (likes/comments/shares huja kwa async) — ficha 0, onyesha > 0.
        try {
            syncEngagementCounts();
            setTimeout(syncEngagementCounts, 400);
            setTimeout(syncEngagementCounts, 1500);
            if (typeof bindProductActions === 'function') {
                bindProductActions();
                setTimeout(bindProductActions, 500);
            }
        } catch (_) {}
        var key = col + '__' + found.id;
        if (key !== lastShowcaseKey) {
            // Bidhaa mpya: rudi juu, qty ya 1, futa expand ya tathmini/related
            var sc = document.querySelector('#productModal .pm-scroll');
            if (sc) sc.scrollTop = 0;
            // [2026-11-04] Scroller sasa ni sheet yote (picha inascroll pia)
            var sheetEl = document.querySelector('#productModal > .pm-sheet');
            if (sheetEl) sheetEl.scrollTop = 0;
            var qty = $('pmQty');
            if (qty) qty.value = 1;
            var wrap = $('pmRelatedWrap');
            if (wrap) { delete wrap.dataset.key; wrap.dataset.loaded = ''; wrap.hidden = true; wrap.innerHTML = ''; }
            lastShowcaseKey = key;
        }
        // [AUDIT-FIX] Awali sehemu zote zilikuwa kwenye try MOJA na renderBar ndiyo ya MWISHO:
        // sehemu yoyote iliyotangulia ikitupa hitilafu (data isiyo ya kawaida), vitufe (Chat / Weka
        // Kikapuni / Lipa Sasa / Agiza / Omba Usafiri) havikuchorwa kabisa. Sasa kila sehemu ina
        // ulinzi wake, na vitufe vina fallback ya uhakika.
        [['identity', renderIdentity], ['variants', renderVariants], ['special', renderSpecial],
         ['details', renderDetails], ['delivery', renderDelivery], ['reviews', renderReviews],
         ['seller', renderSeller], ['inquire', renderInquire]].forEach(function (s) {
            try { s[1](found, col); }
            catch (e) { console.warn('[showcase] ' + s[0] + ' error:', e && (e.stack || e.message)); }
        });
        try {
            renderBar(found, col);
        } catch (e) {
            console.warn('[showcase] bar error:', e && (e.stack || e.message));
            try { renderBarFallback(found, col); } catch (e2) { console.warn('[showcase] bar fallback error:', e2 && e2.message); }
        }
    };

    // Vitufe vya msingi kabisa (hutumika renderBar ikishindwa) — vinatumia handlers zilezile.
    function renderBarFallback(p, col) {
        var area = $('pmActionArea'); if (!area) return;
        var qty = $('pmQtyArea');
        var chat = '<button type="button" class="pm-bar-btn pm-bar-chat" onclick="startChat()">' + '<span class="pm-bar-lbl">Chat</span></button>';
        if (col === PS_SERVICE) {
            if (qty) qty.style.display = 'none';
            area.innerHTML = chat + '<button type="button" class="pm-bar-btn pm-bar-primary" onclick="window.skhPsNegotiate(\'service\')"><span class="pm-bar-lbl">Kadirio / Agiza Huduma</span></button>';
        } else if (col === PS_DRIVER) {
            if (qty) qty.style.display = 'none';
            area.innerHTML = chat + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="window.skhPsBookTransport()"><span class="pm-bar-lbl">Omba Usafiri</span></button>'
                + '<button type="button" class="pm-bar-btn pm-bar-nego" onclick="window.skhPsNegotiate(\'transport\')"><span class="pm-bar-lbl">Jadili Nauli</span></button>';
        } else {
            if (qty) qty.style.display = 'flex';
            area.innerHTML = chat + '<button type="button" class="pm-bar-btn pm-bar-nego" onclick="window.skhPsNegotiate(\'product\')"><span class="pm-bar-lbl">Pendekeza Bei</span></button>'
                + '<button type="button" class="pm-bar-btn pm-bar-cart pm-bar-icon" onclick="addToCart(false)" aria-label="Weka kikapuni" title="Weka Kikapuni"><span class="pm-bar-ic" aria-hidden="true">' + pico('cart_plus', 20) + '</span></button>'
                + '<button type="button" class="pm-bar-btn pm-bar-buy" onclick="addToCart(true)"><span class="pm-bar-lbl">Lipa Sasa</span></button>';
        }
    }

    // Jaza icons mara moja wakati wa kupakia (modali na My SokoHai tabs)
    ensureEngagementIcons();
})();
