'use strict';
/* ============================================================
 * SOKOHAI — REQUEST ROUTING LOGIC (2026-09)
 * ============================================================
 * Mantiki TAKATIFU (bila Firebase / DOM / madirisha) ya injini ya
 * kupeleka maombi ya usafiri kwa mawakala/madereva wanaostahili:
 *
 *   Request → Routing → Eligible Agents → Offer/Assignment
 *          → Agent Acceptance → (custody: Token chain) → Execution
 *
 * Kanuni za kulinganisha ni ZILE ZILE za matcher wa mteja
 * (js/app/27-route-dispatch.js): ncha za njia, aina ya chombo,
 * huduma, uwezo (tani→kg), hali ya kuwepo mtandaoni, alama/bei —
 * hapa zinatekelezwa upande wa SERVER ili ofa/assignment iwe ya
 * mamlaka (client haiwezi kujigawa kazi yenyewe).
 *
 * Mzunguko wa ofa (state machine) pia uko hapa ili uweze kupimwa:
 *   offered (mmoja hai) → waliosalia waiting
 *     · akikubali  → accepted, nyingine cancelled
 *     · akikataa   → declined, mwingine afunguliwe (offered)
 *     · muda ukiisha → expired, mwingine afunguliwe
 *     · wote wakiisha/waikatae → failed_assignment (soko la jumla)
 * ============================================================ */

// Muda wa jibu la ofa inayofuata kabla haijahamia kwa mwingine.
const OFFER_TTL_MS = 30 * 60 * 1000;        // dakika 30
const MAX_OFFERS_PER_ROUND = 5;

const OFFER = {
    WAITING: 'waiting',       // amechaguliwa lakini bado haijafika zamu yake
    OFFERED: 'offered',       // ofa HAI kwake (mmoja tu kwa wakati)
    ACCEPTED: 'accepted',     // amekubali → amepata assignment
    DECLINED: 'declined',     // amekataa kwa hiari
    EXPIRED: 'expired',       // hakujibu ndani ya muda
    CANCELLED: 'cancelled'    // mwingine amekabidhiwa / mzunguko umefungwa
};

const TERMINAL = [OFFER.ACCEPTED, OFFER.DECLINED, OFFER.EXPIRED, OFFER.CANCELLED];

/* ------------------ maandishi / njia ------------------ */

function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
}

function contains(a, b) {
    a = norm(a); b = norm(b);
    if (!a || !b) return false;
    return a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
}

// Kata njia kamili ("Dar → Moro → Mwanza") kuwa vituo.
function splitStops(route) {
    return String(route == null ? '' : route)
        .split(/[➔→>—\-_,/|]+/)
        .map(norm)
        .filter(Boolean);
}

// Ni ncha zipi za ombi mgombeaji anazipita? {origin, dest}
function matchEnds(cand, fromLoc, toLoc) {
    if (!cand) return { origin: false, dest: false };
    const f = norm(fromLoc);
    const t = norm(toLoc);
    const pickup = norm(cand.pickupRegion || cand.fromRegion || cand.location || cand.region || '');
    const dest = norm(cand.destinationRegion || cand.toRegion || '');
    const route = norm(cand.fullRoute || cand.route || '');
    const stops = splitStops(cand.fullRoute || cand.route);

    function stopHit(loc) {
        if (!loc) return false;
        if (contains(route, loc)) return true;
        return stops.some(s => contains(s, loc) || contains(loc, s));
    }

    let originOk = false;
    let destOk = false;
    if (f) originOk = stopHit(f) || contains(pickup, f);
    if (t) destOk = stopHit(t) || contains(dest, t);
    return { origin: originOk, dest: destOk };
}

// Aina ya ombi → huduma zinazotakiwa kwa chombo.
function serviceWanted(category) {
    switch (String(category || '').toLowerCase()) {
        case 'passengers': return ['passenger'];
        case 'livestock': return ['cargo', 'livestock'];
        case 'cargo':
        default: return ['cargo', 'product'];
    }
}

// Uwezo wa chombo kwenda KG; null kama haujulikani.
function capacityKg(cand) {
    const raw = String((cand && (cand.maxWeight || cand.capacity)) || '');
    const m = raw.match(/([\d.,]+)/);
    if (!m) return null;
    let n = parseFloat(m[1].replace(/,/g, '.'));
    if (!isFinite(n)) return null;
    if (/ton|tani|tonne|\bt\b/i.test(raw) && n < 200) n *= 1000; // tani → kg
    return n;
}

/* ============================================================
 * [PART 5B-2 2026-11-25] SIFA ZA LAZIMA (hard eligibility gate)
 * ------------------------------------------------------------
 * T-03 ya PART 5A: wagombeaji wasiofaa walikuwa wanapunguzwa ALAMA tu
 * (vehicleOk/serviceOk/capacityOk = false) na bado walipokea ofa —
 * ikiwemo dereva aliyesimamishwa na Bajaji ya kg 500 kwa mzigo wa
 * kilo 8,000 wa Lori. Sasa sifa hizi ni FILTER: mgombeaji asiyefaa
 * HAINGII kwenye seti ya ofa (haonekani kwenye Request Inbox).
 *
 * Kanuni: "fallback halali" (ncha moja ya route, mawakala wa eneo,
 * huduma/uwanja ambao HAWAJATAJA) hubaki; sifa za usalama/uwezo
 * zilizoainishwa NA mgombeaji HAZIKIUKIWI KAMWE.
 * ============================================================ */

// Hali za akaunti zinazozuia ofa (usimamishaji/kuzimwa/kufungwa).
const ACCOUNT_BLOCKING_STATES = ['suspended', 'banned', 'inactive', 'disabled', 'deactivated', 'closed', 'blocked'];

function accountProblem(cand) {
    if (!cand) return 'no_account';
    if (cand.suspended === true || cand.isSuspended === true || cand.banned === true) return 'account_inactive';
    const states = [cand.accountStatus, cand.agentStatus, cand.userStatus, cand.status]
        .map(v => String(v == null ? '' : v).toLowerCase())
        .filter(Boolean);
    // `drivers.status` halali ni 'available'; `agents.status` ni 'approved'.
    const STATE_OK = ['available', 'active', 'approved', 'verified', 'online'];
    for (let i = 0; i < states.length; i++) {
        if (ACCOUNT_BLOCKING_STATES.indexOf(states[i]) !== -1) return 'account_inactive';
        if (i === 0 && cand.accountStatus == null && !STATE_OK.concat(['', 'pending', 'review']).includes(states[i])
            && cand.kind !== 'agent' && cand.status !== undefined && cand.maxWeight === undefined && cand.vehicleType === undefined) {
            // haijulikani: usiikatae kwa hali isiyojulikana
        }
    }
    return null;
}

/* Sifa za lazima kwa mgombeaji mmoja.
 * Hurudisha { ok:true, m:{...} } au { ok:false, reason:'...' }.
 * Sababu: no_candidate | account_inactive | offline | self_request |
 *         route_mismatch | vehicle_mismatch | capacity_insufficient |
 *         service_unsupported | agent_not_approved
 */
function eligibility(cand, req) {
    req = req || {};
    if (!cand || !cand.uid) return { ok: false, reason: 'no_candidate' };

    const acct = accountProblem(cand);
    if (acct) return { ok: false, reason: acct };

    if (cand.online === false) return { ok: false, reason: 'offline' };
    if (req.excludeUid && String(cand.uid) === String(req.excludeUid)) return { ok: false, reason: 'self_request' };

    /* ---- mawakala: hupimwa kwa ENEO tu (wanapanga wengine) ---- */
    if (cand.kind === 'agent') {
        if (cand.status && String(cand.status).toLowerCase() !== 'approved') return { ok: false, reason: 'agent_not_approved' };
        const base = norm(cand.location || cand.region || '');
        if (!base) return { ok: false, reason: 'route_mismatch' };
        const hitOrigin = req.from && contains(base, req.from);
        const hitDest = req.to && contains(base, req.to);
        if (!hitOrigin && !hitDest) return { ok: false, reason: 'route_mismatch' };
        return { ok: true, m: { routeScore: (hitOrigin ? 1 : 0) + (hitDest ? 1 : 0), agent: true } };
    }

    /* ---- madereva ---- */
    const ends = matchEnds(cand, req.from, req.to);
    const routeScore = (ends.origin ? 1 : 0) + (ends.dest ? 1 : 0);
    // Ncha moja = fallback halali; NCHA ZOTE MBILI kukosa = route haihusiani.
    if (routeScore === 0) return { ok: false, reason: 'route_mismatch' };

    // 1) Chombo: ombi likitaja aina, chombo kilichotajwa NA mgombeaji lazima kilingane.
    const wantVehicle = norm(req.vehicleType);
    const haveVehicle = norm(cand.vehicleType);
    if (wantVehicle && haveVehicle && wantVehicle !== haveVehicle) return { ok: false, reason: 'vehicle_mismatch' };
    if (wantVehicle && !haveVehicle) return { ok: false, reason: 'vehicle_mismatch' };

    // 2) Uwezo: uzito unaojulikana wa mzigo > uwezo unaojulikana wa chombo => kataa.
    const capKg = capacityKg(cand);
    const needKg = Number(req.weight) > 0 ? Number(req.weight) : 0;
    if (needKg > 0 && capKg != null && capKg < needKg) return { ok: false, reason: 'capacity_insufficient' };

    // 3) Huduma: orodha iliyotajwa NA isiyolingana => kataa (orodha tupu = haijataja => ruhusu).
    const services = (cand.supportedServices || []).map(norm).filter(Boolean);
    const wanted = serviceWanted(req.category).map(norm);
    if (services.length && wanted.length) {
        const hit = wanted.some(w => services.some(sv => sv.indexOf(w) !== -1 || w.indexOf(sv) !== -1));
        if (!hit) return { ok: false, reason: 'service_unsupported' };
    }

    return { ok: true, m: { routeScore: routeScore, ends: ends, capKg: capKg, needKg: needKg } };
}

/* ------------------ kipimo cha mgombeaji mmoja ------------------
 * cand: { uid, kind: 'driver'|'agent', online, rating, price, ... }
 * req : { from, to, category, vehicleType, weight, excludeUid }
 *
 * Hurudisha null asipostahili hata kidogo; vinginevyo
 * { score, exact, routeScore, vehicleOk, serviceOk, capacityOk }.
 * [PART 5B-2] Sifa za lazima zinachunguzwa KABLA ya alama.
 * ---------------------------------------------------------------- */

function scoreCandidate(cand, req) {
    req = req || {};
    const gate = eligibility(cand, req);
    if (!gate.ok) {
        if (cand && typeof cand === 'object') cand._ineligible = gate.reason;
        return null;
    }

    // Mawakala: hupimwa kwa ENEO (wanapanga wengine), si chombo —
    // lakini wao ni safu ya pili (waangaliwe tu hakuna chombo).
    if (cand.kind === 'agent') {
        const routeScore = gate.m.routeScore;
        const rating = parseFloat(cand.rating) || 0;
        const score = routeScore * 50 + rating * 5;
        return {
            score: score, exact: false, routeScore: routeScore,
            vehicleOk: true, serviceOk: true, capacityOk: true, isAgent: true
        };
    }

    const ends = gate.m.ends;
    const routeScore = gate.m.routeScore;

    const services = (cand.supportedServices || []).map(norm);
    const wanted = serviceWanted(req.category);
    const serviceOk = !req.category
        || services.length === 0
        || wanted.some(w => services.some(s => s.indexOf(w) !== -1 || w.indexOf(s) !== -1));

    const vehicleOk = !req.vehicleType || norm(cand.vehicleType) === norm(req.vehicleType);

    let capacityOk = true;
    if (Number(req.weight) > 0) {
        const cap = capacityKg(cand);
        if (cap != null) capacityOk = cap >= Number(req.weight);
    }

    // "Vinafaa kabisa": ncha ZOTE + chombo/huduma/uwezo.
    const exact = (routeScore === 2) && vehicleOk && serviceOk && capacityOk;
    const rating = parseFloat(cand.rating) || 0;
    const price = parseFloat(cand.price) || 0;
    let score = routeScore * 100 + rating * 10 - (price ? Math.min(price / 100000, 20) : 0);
    if (ends.origin && ends.dest) score += 25;
    if (cand.verified === true || cand.verificationStatus === 'verified') score += 5;
    if (cand.online === true) score += 3;
    return {
        score: score, exact: exact, routeScore: routeScore,
        vehicleOk: vehicleOk, serviceOk: serviceOk, capacityOk: capacityOk, isAgent: false
    };
}

/* ------------------ panga wagombeaji wote ------------------
 * Madereva huwa VINAFAAA/MAPENDEKEZO; mawakala ni safu ya pili
 * (wakati hakuna dereva hata mmoja anayepitia route).
 * ---------------------------------------------------------- */

function rankCandidates(candidates, req) {
    const drivers = [];
    const agents = [];
    const rejected = [];   // [PART 5B-2] sababu za kutengwa (uchunguzi/tests)
    (candidates || []).forEach(function (c) {
        const gate = eligibility(c, req);
        if (!gate.ok) { rejected.push({ uid: (c && c.uid) || '', reason: gate.reason }); return; }
        const m = scoreCandidate(c, req);
        if (!m) { rejected.push({ uid: (c && c.uid) || '', reason: (c && c._ineligible) || 'not_scored' }); return; }
        c._m = m;
        (c.kind === 'agent' ? agents : drivers).push(c);
    });
    drivers.sort(function (a, b) { return b._m.score - a._m.score; });
    agents.sort(function (a, b) { return b._m.score - a._m.score; });
    const exact = drivers.filter(d => d._m.exact);
    const alt = drivers.filter(d => !d._m.exact);
    return {
        exact: exact,
        alt: alt,
        // wagombea wa kutumia: madereva kwanza; agents ikiwa hakuna dereva.
        chosen: (drivers.length ? drivers : agents).slice(0, MAX_OFFERS_PER_ROUND),
        drivers: drivers,
        agents: agents,
        rejected: rejected
    };
}

/* ============================================================
 * STATE MACHINE ya ofa — hupokea hali ya sasa na kitendo,
 * hurudisha mabadiliko yanayotakiwa (bila kugusa Firestore):
 *   { updates: {offerId: {status, expiresAt, offeredAt, ...}},
 *     ridePatch: {...}, notify: [uid...], accepted: uid|null }
 * ============================================================ */

function offerById(offers, id) {
    return (offers || []).find(o => String(o.id) === String(id)) || null;
}

// Chagua ofa inayofaa kufunguliwa baada ya nafasi ya wazi.
function nextWaiting(offers) {
    return (offers || [])
        .filter(o => o.status === OFFER.WAITING)
        .sort((a, b) => (a.rank || 0) - (b.rank || 0))[0] || null;
}

function activeOffered(offers) {
    return (offers || []).filter(o => o.status === OFFER.OFFERED
        && (!o.expiresAt || Date.parse(o.expiresAt) > Date.now()))[0] || null;
}

// Kufungua ofa inayokuja (waiting → offered).
function openNextOffer(offers, updates, now) {
    const nxt = nextWaiting(offers);
    if (nxt) {
        const expiresAt = new Date(now + OFFER_TTL_MS).toISOString();
        updates[nxt.id] = Object.assign({}, updates[nxt.id], {
            status: OFFER.OFFERED, offeredAt: new Date(now).toISOString(), expiresAt: expiresAt
        });
        return { id: nxt.id, uid: nxt.agentId, expiresAt: expiresAt };
    }
    return null;
}

function transitionOffers(offers, action, now) {
    now = now || Date.now();
    action = action || { type: 'sweep' };
    const updates = {};
    const notify = [];
    let ridePatch = null;
    let accepted = null;
    const list = (offers || []).slice();

    function patchRide(p) { ridePatch = Object.assign({}, ridePatch, p); }

    // Tambua kama bado kuna assignment iliyokwisha fanyika.
    const alreadyAssigned = list.some(o => o.status === OFFER.ACCEPTED);

    if (action.type === 'accept') {
        const of = offerById(list, action.offerId);
        if (!of) throw new Error('offer_not_found');
        if (alreadyAssigned && of.status !== OFFER.ACCEPTED) throw new Error('ride_already_assigned');
        if (String(of.agentId) !== String(action.agentId)) throw new Error('not_your_offer');
        if (of.status !== OFFER.OFFERED) throw new Error('offer_not_active');
        if (of.expiresAt && Date.parse(of.expiresAt) <= now) throw new Error('offer_expired');

        updates[of.id] = Object.assign({}, updates[of.id], {
            status: OFFER.ACCEPTED, acceptedAt: new Date(now).toISOString()
        });
        accepted = of.agentId;
        list.forEach(function (o) {
            if (String(o.id) === String(of.id)) return;
            if ([OFFER.WAITING, OFFER.OFFERED].indexOf(o.status) !== -1) {
                updates[o.id] = Object.assign({}, updates[o.id], {
                    status: OFFER.CANCELLED, cancelledAt: new Date(now).toISOString(),
                    cancelReason: 'assigned_to_another'
                });
            }
        });
        patchRide({ assignmentStatus: 'assigned', assignedAgentId: of.agentId, activeOfferId: null });
    } else if (action.type === 'decline') {
        const of = offerById(list, action.offerId);
        if (!of) throw new Error('offer_not_found');
        if (String(of.agentId) !== String(action.agentId)) throw new Error('not_your_offer');
        if ([OFFER.ACCEPTED, OFFER.DECLINED, OFFER.EXPIRED, OFFER.CANCELLED].indexOf(of.status) !== -1) {
            throw new Error('offer_not_active');
        }
        const wasActive = of.status === OFFER.OFFERED;
        updates[of.id] = Object.assign({}, updates[of.id], {
            status: OFFER.DECLINED, declinedAt: new Date(now).toISOString()
        });
        // Futa ofa hii kwenye orodha ya kazi ili isijirudie mzunguko huu.
        const idx = list.findIndex(o => String(o.id) === String(of.id));
        if (idx !== -1) list[idx] = Object.assign({}, list[idx], { status: OFFER.DECLINED });
        if (wasActive) {
            const opened = openNextOffer(list, updates, now);
            if (opened) notify.push(opened.uid);
            else patchRide({ assignmentStatus: 'failed_assignment', activeOfferId: null });
        }
    } else if (action.type === 'sweep') {
        // Mwisho-mwisho wa muda: offered zilizoisha → expired, kisha fungua nyingine.
        let expiredAny = false;
        list.forEach(function (o) {
            if (o.status === OFFER.OFFERED && o.expiresAt && Date.parse(o.expiresAt) <= now) {
                updates[o.id] = Object.assign({}, updates[o.id], {
                    status: OFFER.EXPIRED, expiredAt: new Date(now).toISOString()
                });
                const idx = list.findIndex(x => String(x.id) === String(o.id));
                if (idx !== -1) list[idx] = Object.assign({}, list[idx], { status: OFFER.EXPIRED });
                expiredAny = true;
            }
        });
        if (expiredAny || action.force) {
            if (!list.some(o => o.status === OFFER.OFFERED)) {
                const opened = openNextOffer(list, updates, now);
                if (opened) notify.push(opened.uid);
                else if (!list.some(o => [OFFER.WAITING, OFFER.OFFERED].indexOf(o.status) !== -1)) {
                    // wote wameisha/wamekataa/ghairiwa na hakuna aliyekubali
                    if (!alreadyAssigned) patchRide({ assignmentStatus: 'failed_assignment', activeOfferId: null });
                }
            }
        }
    } else if (action.type === 'cancel_round') {
        list.forEach(function (o) {
            if ([OFFER.WAITING, OFFER.OFFERED].indexOf(o.status) !== -1) {
                updates[o.id] = Object.assign({}, updates[o.id], {
                    status: OFFER.CANCELLED, cancelledAt: new Date(now).toISOString(),
                    cancelReason: action.reason || 'round_closed'
                });
            }
        });
        patchRide({ activeOfferId: null });
    } else {
        throw new Error('unknown_action');
    }

    return { updates: updates, ridePatch: ridePatch, notify: notify, accepted: accepted };
}

// Je, mzunguko umefeli (kila ofa ni terminal, hakuna aliyekubali)?
function roundFailed(offers) {
    if (!offers || !offers.length) return false;
    const accepted = offers.some(o => o.status === OFFER.ACCEPTED);
    if (accepted) return false;
    return offers.every(o => TERMINAL.indexOf(o.status) !== -1);
}

/* ------------------ multi-leg payout splitting & corridor stitching ------------------ */

const PLACE_ALIASES = {
    'dsm': 'dar es salaam',
    'dar': 'dar es salaam',
    'dar-es-salaam': 'dar es salaam',
    'daressalaam': 'dar es salaam',
    'moro': 'morogoro',
    'dom': 'dodoma',
    'mza': 'mwanza',
    'znz': 'zanzibar',
    'unguja': 'zanzibar',
    'kig': 'kigoma',
    'aru': 'arusha',
    'kilimanjaro': 'moshi',
    'mby': 'mbeya',
    'tng': 'tanga',
    'irg': 'iringa',
    'tbr': 'tabora',
    'shy': 'shinyanga',
    'sgd': 'singida',
    'bkb': 'bukoba',
    'kagera': 'bukoba',
    'msm': 'musoma',
    'mara': 'musoma',
    'mtw': 'mtwara',
    'sng': 'songea',
    'ruvuma': 'songea',
    'njm': 'njombe',
    'rukwa': 'sumbawanga',
    'katavi': 'mpanda',
    'pwani': 'kibaha',
    'manyara': 'babati',
    'simiyu': 'bariadi'
};

function canonPlace(raw) {
    const cleaned = norm(String(raw || '').split(',')[0].replace(/\([^)]*\)/g, ''));
    if (!cleaned) return '';
    if (PLACE_ALIASES[cleaned]) return PLACE_ALIASES[cleaned];
    for (const k of Object.keys(PLACE_ALIASES)) {
        if (cleaned === k || (k.length >= 4 && cleaned.indexOf(k) === 0)) return PLACE_ALIASES[k];
    }
    return cleaned;
}

/**
 * Hamilton / Largest-Remainder integer allocation.
 * Guarantees exact conservation: sum(output) === Math.round(total).
 * Ties break in favor of later legs (so the final delivering carrier gets any odd 1 TSh).
 */
function allocateLargestRemainder(total, weights) {
    const n = Array.isArray(weights) ? weights.length : 0;
    const target = Math.max(0, Math.round(Number(total) || 0));
    if (!n || target <= 0) return new Array(n).fill(0);
    const clean = weights.map(w => (Number.isFinite(Number(w)) && Number(w) > 0) ? Number(w) : 0);
    const sumW = clean.reduce((a, b) => a + b, 0);
    const eff = sumW > 0 ? clean : new Array(n).fill(1);
    const denom = sumW > 0 ? sumW : n;
    const raw = eff.map(w => (target * w) / denom);
    const floors = raw.map(v => Math.floor(v));
    let rem = target - floors.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => ({ i, frac: v - floors[i] }))
        .sort((a, b) => (b.frac - a.frac) || (b.i - a.i));
    for (let k = 0; k < rem && k < order.length; k++) {
        floors[order[k].i] += 1;
    }
    return floors;
}

function posNum(v) {
    const n = Number(v);
    return (Number.isFinite(n) && n > 0) ? n : null;
}

/**
 * Compute atomic per-leg carrier payout splits from ride_requests/{id}.
 * - Backwards-compatible: single distinct carrier returns 1 entry (shareMode: 'single').
 * - Multi-carrier chain: derives ordered leg list from completed `custodyLegs` + final `driverId`.
 * - Priority for weights: (1) explicit `agreed_fare` across all legs, (2) `distance_km` across all legs, (3) `equal`.
 * - Consolidates by unique `uid` while preserving leg indices & exact shilling conservation.
 */
function computeCarrierPayoutSplits(rideDoc, totalCarrierShare, buyerId, sellerId) {
    const rd = rideDoc || {};
    const total = Math.max(0, Math.round(Number(totalCarrierShare) || 0));
    if (total <= 0) return { payouts: [], total: 0, shareMode: 'none', legCount: 0 };
    const exclude = new Set([String(buyerId || ''), String(sellerId || '')].filter(Boolean));
    const planned = Array.isArray(rd.plannedLegs) ? rd.plannedLegs : [];
    const rawLegs = Array.isArray(rd.custodyLegs) ? rd.custodyLegs : [];

    const seq = [];
    for (let i = 0; i < rawLegs.length; i++) {
        const lg = rawLegs[i];
        if (!lg || lg.status !== 'completed') continue;
        const fromUid = String(lg.fromId || lg.fromTransporterId || '').trim();
        if (!fromUid || exclude.has(fromUid)) continue;
        const plan = planned[seq.length] || planned.find(p => p && String(p.driverUid || '') === fromUid) || null;
        seq.push({
            legIndex: seq.length + 1,
            uid: fromUid,
            name: String(lg.from || '').slice(0, 80),
            fareWeight: posNum(lg.legFare) || posNum(lg.agreedShare) || (plan ? (posNum(plan.legFare) || posNum(plan.fare)) : null),
            distWeight: posNum(lg.distanceKm) || (plan ? posNum(plan.distanceKm) : null),
            location: String(lg.location || '').slice(0, 120)
        });
    }

    const finalUid = String(rd.driverId || rd.currentCustodian || '').trim();
    if (finalUid && !exclude.has(finalUid)) {
        const lastCompleted = rawLegs.filter(lg => lg && lg.status === 'completed').slice(-1)[0];
        const plan = planned[seq.length] || planned.find(p => p && String(p.driverUid || '') === finalUid) || null;
        // Include final delivering leg (always adds a distinct leg when seq is empty or last handover went to finalUid)
        if (!seq.length || (lastCompleted && String(lastCompleted.toId || lastCompleted.toTransporterId || '') === finalUid) || seq[seq.length - 1].uid !== finalUid) {
            seq.push({
                legIndex: seq.length + 1,
                uid: finalUid,
                name: String(rd.driverName || rd.currentCustodianName || '').slice(0, 80),
                fareWeight: posNum(rd.finalLegFare) || (plan ? (posNum(plan.legFare) || posNum(plan.fare)) : null),
                distWeight: posNum(rd.finalLegDistanceKm) || (plan ? posNum(plan.distanceKm) : null),
                location: String(rd.destination || rd.dropoffLocation || '').slice(0, 120)
            });
        }
    }

    if (!seq.length) return { payouts: [], total: 0, shareMode: 'none', legCount: 0 };

    const uniqueUids = Array.from(new Set(seq.map(x => x.uid)));
    if (uniqueUids.length === 1) {
        return {
            payouts: [{
                uid: uniqueUids[0],
                amount: total,
                legs: seq.map(x => x.legIndex),
                weight: total,
                shareMode: 'single'
            }],
            total,
            shareMode: 'single',
            legCount: seq.length
        };
    }

    let shareMode = 'equal';
    let weights = seq.map(() => 1);
    if (seq.every(x => x.fareWeight !== null)) {
        shareMode = 'agreed_fare';
        weights = seq.map(x => x.fareWeight);
    } else if (seq.every(x => x.distWeight !== null)) {
        shareMode = 'distance_km';
        weights = seq.map(x => x.distWeight);
    }

    const perLeg = allocateLargestRemainder(total, weights);
    const byUid = new Map();
    for (let i = 0; i < seq.length; i++) {
        const s = seq[i];
        const cur = byUid.get(s.uid) || { uid: s.uid, amount: 0, legs: [], weight: 0, shareMode };
        cur.amount += perLeg[i];
        cur.legs.push(s.legIndex);
        cur.weight += weights[i];
        byUid.set(s.uid, cur);
    }
    const payouts = Array.from(byUid.values());
    return {
        payouts,
        total: payouts.reduce((a, p) => a + p.amount, 0),
        shareMode,
        legCount: seq.length
    };
}

/**
 * Automated multi-carrier corridor stitcher (1..maxHops distinct carriers, cycle-free).
 * Builds directed edges from active `drivers` listings (`pickupRegion`, `destinationRegion`,
 * `origin`, `destination`, `route`, `waypoints`) and ranks direct + stitched multi-leg plans.
 */
function stitchCorridors(posts, origin, destination, opts) {
    opts = opts || {};
    const orig = canonPlace(origin);
    const dest = canonPlace(destination);
    if (!orig || !dest || orig === dest) return [];
    const maxHops = Math.min(4, Math.max(1, Number(opts.maxHops) || 3));
    const limit = Math.min(15, Math.max(1, Number(opts.limit) || 8));
    const needKg = Math.max(0, Number(opts.weightKg) || 0);
    const excludeUids = new Set((Array.isArray(opts.excludeUids) ? opts.excludeUids : []).map(String));

    const adj = new Map();
    const addEdge = (from, to, meta) => {
        if (!from || !to || from === to) return;
        if (!adj.has(from)) adj.set(from, []);
        adj.get(from).push(Object.assign({ fromRegion: from, toRegion: to }, meta));
    };

    for (const p of (Array.isArray(posts) ? posts : [])) {
        if (!p) continue;
        const st = norm(p.status || 'active');
        if (['archived', 'deleted', 'suspended', 'removed', 'inactive', 'offline', 'paused'].includes(st)) continue;
        if (p.available === false || p.isDeleted === true || p.archived === true) continue;
        const driverUid = String(p.userId || p.driverId || '').trim();
        if (!driverUid || excludeUids.has(driverUid)) continue;
        if (needKg > 0) {
            const cap = capacityKg(p.capacity || p.maxWeightKg || p.vehicleCapacity || '');
            if (cap > 0 && cap < needKg) continue;
        }
        const fare = Math.max(0, Math.round(Number(p.price || p.basePrice || p.fare || 0)));
        const rating = Number.isFinite(Number(p.rating)) ? Number(p.rating) : 4.0;
        const meta = {
            driverPostId: String(p.id || p.docId || ''),
            driverUid,
            driverName: String(p.driverName || p.company || p.name || driverUid).slice(0, 80),
            vehicleType: String(p.vehicleType || p.type || 'cargo').slice(0, 60),
            legFare: fare,
            distanceKm: posNum(p.distanceKm) || null,
            rating
        };

        // Build ordered stops list from route/waypoints or pickup->destination
        const stops = [];
        const pushStop = (s) => { const c = canonPlace(s); if (c && stops[stops.length - 1] !== c) stops.push(c); };
        if (p.pickupRegion || p.origin || p.from) pushStop(p.pickupRegion || p.origin || p.from);
        if (Array.isArray(p.waypoints)) p.waypoints.forEach(pushStop);
        if (p.route && typeof p.route === 'string') splitStops(p.route).forEach(pushStop);
        if (p.destinationRegion || p.destination || p.to) pushStop(p.destinationRegion || p.destination || p.to);

        if (stops.length < 2) continue;
        const segCount = stops.length - 1;
        for (let i = 0; i < stops.length - 1; i++) {
            for (let j = i + 1; j < stops.length; j++) {
                const segFare = fare > 0 ? Math.max(1, Math.round((fare * (j - i)) / segCount)) : 0;
                const segDist = meta.distanceKm ? Math.round((meta.distanceKm * (j - i) / segCount) * 10) / 10 : null;
                addEdge(stops[i], stops[j], Object.assign({}, meta, { legFare: segFare, distanceKm: segDist }));
            }
        }
    }

    const plans = [];
    const seenSig = new Set();
    const queue = [{ city: orig, legs: [], visitedCities: new Set([orig]), usedDrivers: new Set() }];
    let expanded = 0;
    const MAX_EXPAND = 2500;

    while (queue.length && expanded < MAX_EXPAND) {
        const cur = queue.shift();
        expanded++;
        if (cur.legs.length >= maxHops) continue;
        const edges = adj.get(cur.city) || [];
        for (const e of edges) {
            if (cur.usedDrivers.has(e.driverUid)) continue;
            if (cur.visitedCities.has(e.toRegion)) continue;
            const nextLegs = cur.legs.concat([Object.assign({ legIndex: cur.legs.length + 1 }, e)]);
            if (e.toRegion === dest) {
                const sig = nextLegs.map(l => `${l.driverUid}:${l.fromRegion}->${l.toRegion}`).join('|');
                if (!seenSig.has(sig)) {
                    seenSig.add(sig);
                    const totalFare = nextLegs.reduce((a, l) => a + (Number(l.legFare) || 0), 0);
                    const avgRating = +(nextLegs.reduce((a, l) => a + (Number(l.rating) || 4), 0) / nextLegs.length).toFixed(2);
                    const hasAllDist = nextLegs.every(l => l.distanceKm !== null);
                    plans.push({
                        hops: nextLegs.length,
                        multiCarrier: nextLegs.length > 1,
                        totalFare,
                        totalDistanceKm: hasAllDist ? +(nextLegs.reduce((a, l) => a + l.distanceKm, 0).toFixed(1)) : null,
                        avgRating,
                        corridor: [orig].concat(nextLegs.map(l => l.toRegion)),
                        legs: nextLegs
                    });
                }
            } else if (nextLegs.length < maxHops) {
                const vc = new Set(cur.visitedCities); vc.add(e.toRegion);
                const ud = new Set(cur.usedDrivers); ud.add(e.driverUid);
                queue.push({ city: e.toRegion, legs: nextLegs, visitedCities: vc, usedDrivers: ud });
            }
        }
    }

    plans.sort((a, b) => (a.hops - b.hops) || (a.totalFare - b.totalFare) || (b.avgRating - a.avgRating));
    return plans.slice(0, limit);
}

module.exports = {
    OFFER_TTL_MS: OFFER_TTL_MS,
    MAX_OFFERS_PER_ROUND: MAX_OFFERS_PER_ROUND,
    OFFER: OFFER,
    TERMINAL: TERMINAL,
    norm: norm,
    canonPlace: canonPlace,
    contains: contains,
    splitStops: splitStops,
    matchEnds: matchEnds,
    serviceWanted: serviceWanted,
    capacityKg: capacityKg,
    ACCOUNT_BLOCKING_STATES: ACCOUNT_BLOCKING_STATES,
    accountProblem: accountProblem,
    eligibility: eligibility,
    scoreCandidate: scoreCandidate,
    rankCandidates: rankCandidates,
    transitionOffers: transitionOffers,
    roundFailed: roundFailed,
    activeOffered: activeOffered,
    allocateLargestRemainder: allocateLargestRemainder,
    computeCarrierPayoutSplits: computeCarrierPayoutSplits,
    stitchCorridors: stitchCorridors
};
