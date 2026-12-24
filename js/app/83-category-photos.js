/* ================================================================
 * 83-category-photos.js — [CATEGORY PHOTOS 2026-11-04]
 * ----------------------------------------------------------------
 * 1) Home (Nyumbani): strip ya kategoria zenye PICHA (6 + "Zaidi").
 *    - Kila kadi ina picha ya kategoria (assets/img/categories/*.webp)
 *    - Kugusa kadi = selectAdvancedCategory() ILE ILE ya mfumo
 *      (vichujio/subcategories/kazi zote zinabaki kama zilivyo)
 *    - Kadi iliyochaguliwa inaonekana wazi (is-active) na zingine
 *      zinachujwa (feed + chips) — zote zinaendelea kufanya kazi.
 *
 * 2) Category Explorer (#categoryModal): kila .cat-box inapata picha
 *    ya kategoria yake (bidhaa, huduma na usafiri). Tile ya "ZOTE"
 *    inaendelea kuwepo kama kitufe cha kuchuja (mahitaji ya awali).
 *
 * Rangi/mfumo: hakuna module au handler mpya ya biashara.
 * ================================================================ */
(function () {
    'use strict';

    var MOUNT = 'categoryPhotoStrip';
    var BUILD_LIMIT = 40;         /* explorer inaweza kuwa na makumi ya tiles */

    /* ---------- ramani: jina la kategoria -> faili la picha ---------- */
    var PHOTO = {
        /* bidhaa (advancedCategories) */
        'Vyakula na Vinywaji (Food)': 'vyakula',
        'Kilimo (Agriculture)': 'kilimo',
        'Ufugaji (Livestock)': 'mifugo',
        'Afya na Pharmacy (Health)': 'afya',
        'Mavazi na Fashoni (Fashion)': 'mavazi',
        'Vito na Saa (Luxury)': null, /* [R6] vito.webp: stock-photo watermark */
        'Electronics & Teknoloji (Tech)': 'elektroniki',
        'Samani na Nyumbani (Home)': 'samani',
        'Ujenzi na Hardware (Hardware)': 'ujenzi',
        'Magari na Vyombo (Automotive)': 'magari',
        'Vitabu na Elimu (Education)': null, /* [R6] vitabu.webp: stock-photo watermark */
        'Michezo na Mazoezi (Sports)': 'michezo',
        'Vichezeo na Michezo (Toys)': 'vichezeo',
        'Sauti na Muziki (Music)': 'muziki',
        'Sanaa na Ubunifu (Arts)': 'sanaa',
        'Dini na Utamaduni (Religion)': 'dini',
        'Zawadi na Sherehe (Gifts)': 'zawadi',
        'Pet Products (Pet)': 'pet',
        'Vifungashio na Printi (Packaging)': 'vifungashio',
        'Ulinzi na Usalama (Safety)': 'ulinzi',
        'Biashara ya Jumla (Wholesale)': 'jumla',
        'Maagizo ya Nje (Import/Export)': null, /* [R6] maagizo.webp: stock-photo watermark */
        'Vitu vya Kale na Thamani (Antiques)': null, /* [R6] kale.webp: stock-photo watermark */
        'Mchanganyiko (General Merchandise)': 'mchanganyiko',
        'Asili na Utamaduni (Traditional)': 'asili',
        /* huduma (serviceDataMap) */
        'Home & Personal': 'svc-home-personal',
        // [R6] svc-construction.webp carries a third-party watermark/phone number → same-subject ujenzi image
        'Construction & Handyman': 'scene:svc-construction-handyman', /* [R13-C] no own clean photo yet (svc-construction is watermarked) */
        'Cleaning & Maintenance': 'svc-cleaning', /* same subject as CAT-17 Huduma za Nyumbani */
        'Event & Entertainment': 'svc-event',
        'Tech & Repair': 'svc-tech',
        'Industrial Support': 'svc-industrial',
        'Agriculture Support': 'svc-agri',
        'Creative Freelancing': 'svc-creative',
        'Software & IT': 'svc-software',
        'Digital Marketing': 'svc-marketing',
        'Writing & Translation': 'scene:svc-writing-translation', /* [R6] svc-writing.webp: stock-photo watermark */
        'Media Production': 'svc-media',
        'AI Services': 'svc-ai',
        'Virtual Business': 'svc-virtual',
        'Online Coaching': 'scene:svc-online-coaching', /* [R6] svc-coaching.webp: stock-photo watermark */
        'Website Services': 'scene:svc-website-services', /* [R6] svc-website.webp: stock-photo watermark */
        'Remote Support': 'svc-support',
        'Food Services': 'svc-food',
        // [R6] svc-rental.webp does not show renting → clean fallback tile until the owner supplies an image
        'Rental Services': 'scene:svc-rental-services',
        /* [2026-12-07] expanded service categories mapped to existing verified clean assets */
        'Beauty & Salon': 'new/cat08',
        'Tailoring & Fashion': 'mavazi',
        'Automotive & Roadside': 'magari',
        'Health & Wellness': 'afya',
        'Education & Training': 'new/cat20',
        'Business & Professional': 'svc-virtual',
        'Finance & Insurance': 'new/cat22',
        'Jobs & Staffing': 'scene:cat-23-ajira-kazi',
        'Hospitality & Tourism': 'scene:cat-24-hotel-malazi-utalii',
        'Security & Safety': 'ulinzi',
        'Logistics & Moving': 'new/cat16',
        'Finance & Legal Online': 'new/cat22',
        'Travel & Booking Online': 'scene:cat-24-hotel-malazi-utalii',
        'Bakery & Confectionery': 'vyakula',
        'Beverages & Coffee Bar': 'svc-food',
        'Fashion & Event Wear Rental': 'zawadi',
        'Electronics & Camera Rental': 'elektroniki',
        /* usafiri (deliveryTaxonomy) */
        'Parcel': 'tr-product',
        'Agriculture': 'tr-cargo',
        'ColdChain': 'tr-cargo',
        'Relocation': 'tr-cargo',
        'HeavyMachinery': 'tr-cargo',
        'Passenger': 'tr-passenger',
        'Watu (Ride)': 'tr-passenger',
        'Product': 'tr-product',
        'Kawaida (Parcels)': 'tr-product',
        'Cargo': 'tr-cargo',
        'Mizigo Mikubwa': 'tr-cargo',
        'Emergency': 'tr-emergency',
        'Dharura (Express)': 'tr-emergency'
    };

    /* [REMEDIATION 2026-11 R6] ONE image map keyed by the CANONICAL category id.
       Legacy names reach it through the reviewed legacy→canonical mapping
       (skh.canonicalCategoryId). Only existing files whose subject matches the
       category are used; null = no suitable image yet → fallback tile (no 404s).
       Strategy below category level: product type → sub-category → category →
       fallback. Sub-category/product-type images are not supplied yet, so they
       resolve to the category image (SUB_PHOTO is the hook for owner images). */
    /* 2026-11-18: existing cleaned photographs remain first choice; generated
       category artwork and the matching existing illustrations fill missing subjects.
       Category artwork must not be presented as an actual seller listing photo. */
    var PHOTO_BY_ID = {
        'CAT-01': 'vyakula', 'CAT-02': 'kilimo', 'CAT-03': 'new/cat03', 'CAT-04': 'mifugo',
        'CAT-05': 'new/cat05', 'CAT-06': 'new/cat06', 'CAT-07': 'mavazi', 'CAT-08': 'new/cat08',
        'CAT-09': 'samani', 'CAT-10': 'ujenzi', 'CAT-11': 'elektroniki', 'CAT-12': 'new/cat12',
        'CAT-13': 'new/cat13', 'CAT-14': 'magari', 'CAT-15': 'new/cat15', 'CAT-16': 'new/cat16',
        'CAT-17': 'svc-cleaning', 'CAT-18': 'svc-tech', 'CAT-19': 'afya', 'CAT-20': 'new/cat20',
        'CAT-21': 'svc-virtual', 'CAT-22': 'new/cat22', 'CAT-23': 'scene:cat-23-ajira-kazi', 'CAT-24': 'scene:cat-24-hotel-malazi-utalii',
        'CAT-25': 'svc-food', 'CAT-26': 'photography/cat26', 'CAT-27': 'sanaa', 'CAT-28': 'asili', 'CAT-29': 'zawadi',
        'CAT-30': 'vichezeo', 'CAT-31': 'pet', 'CAT-32': 'photography/cat32', 'CAT-33': 'photography/cat33',
        'CAT-34': 'photography/cat34', 'CAT-35': 'photography/cat35', 'CAT-36': 'photography/cat36', 'CAT-37': 'svc-media',
        'CAT-38': 'photography/cat38', 'CAT-39': 'scene:cat-39-used-second-hand-refurbished', 'CAT-40': 'jumla', 'CAT-41': 'photography/cat41',
        'CAT-42': 'photography/cat42', 'CAT-43': 'photography/cat43', 'CAT-44': 'mchanganyiko'
    };
    /* [R6 review 2026-11] Files carrying a stock-photo watermark (Dreamstime) or a
       third-party name/phone are never shown; they stay on disk until the owner
       replaces them with licensed images. */
    var REJECTED_IMAGES = ['svc-construction', 'svc-rental', 'huduma', 'vitabu', 'vito', 'kale', 'maagizo', 'svc-coaching', 'svc-writing', 'svc-website'];
    window.SKH_CATEGORY_REJECTED_IMAGES = REJECTED_IMAGES;
    var SUB_PHOTO = {};   /* '<CAT-xx>|<sub-category>' -> slug (owner-supplied; empty today) */
    /* [CATEGORY ART 2026-11-23] owner's reference "Swahili Marketplace Category Grid": 3D illustrations on a sky background
       (assets/img/categories/sky/, cut from the owner-supplied image, WebP). Same category IDs — only the picture changes.
       The shoe illustration is NOT used: it carries a mark resembling a sportswear brand logo (owner decision). */
    ['CAT-01:vyakula', 'CAT-07:nguo', 'CAT-08:urembo', 'CAT-09:furniture', 'CAT-11:vifaa-nyumbani', 'CAT-12:simu', 'CAT-14:magari',
     'CAT-26:michezo', 'CAT-29:zaidi', 'CAT-32:vitabu-sky', 'CAT-42:nyumbani'].forEach(function (x) { var p = x.split(':'); PHOTO_BY_ID[p[0]] = 'sky/' + p[1]; });
    window.SKH_CATEGORY_PHOTO_BY_ID = PHOTO_BY_ID;

    function canonId(name) {
        try { return (window.skh && typeof window.skh.canonicalCategoryId === 'function') ? window.skh.canonicalCategoryId(name) : null; } catch (e) { return null; }
    }
    /* Three explicit sources: cleaned existing photos, new AI category artwork,
       and matching repository illustrations when a photo is not available. */
    var PHOTO_DIR = 'assets/img/categories/clean/';
    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    // Explicit asset namespaces: never append an extension twice and never guess a path.
    function assetUrl(slug) {
        if (!slug) return null;
        if (slug.indexOf('icon:') === 0) return 'assets/img/category-icons/' + slug.slice(5);
        if (slug.indexOf('sky/') === 0) return 'assets/img/categories/' + slug + '.webp';   // [CATEGORY ART 2026-11-23]
        // [R-20 2026-11-20] original 4:3 scene artwork (tools/build_category_scenes.mjs) for the 8 groups without a clean photo
        if (slug.indexOf('scene:') === 0) return 'assets/img/categories/illustrations/' + slug.slice(6) + '.svg';
        if (slug.indexOf('new/') === 0 || slug.indexOf('photography/') === 0) return 'assets/img/categories/' + slug + '.webp';
        return PHOTO_DIR + slug + '.webp';
    }
    function slugFor(name) {
        var id = canonId(name) || (/^CAT-\d{2}$/.test(String(name || '')) ? String(name) : null);
        var s = id && has(PHOTO_BY_ID, id) ? PHOTO_BY_ID[id] : null;
        if (!s) s = has(PHOTO, name) && PHOTO[name] && REJECTED_IMAGES.indexOf(PHOTO[name]) === -1 ? PHOTO[name] : null;
        return s || null;
    }
    /* Subcategory photos are not invented: known parent is used for category views. */
    function subjectFor(sub) { return null; }
    window.skhCategoryImage = function (ref) {
        ref = ref || {};
        var id = canonId(ref.categoryId || ref.category);
        var sub = id && ref.subcategory ? SUB_PHOTO[id + '|' + ref.subcategory] : null;
        return assetUrl(sub || slugFor(ref.categoryId || ref.category));
    };
    window.skhSubcategoryImage = function (sub) { return null; };
    var LABEL = {
        'Vyakula na Vinywaji (Food)': 'Vyakula',
        'Kilimo (Agriculture)': 'Kilimo',
        'Ufugaji (Livestock)': 'Mifugo',
        'Afya na Pharmacy (Health)': 'Afya',
        'Mavazi na Fashoni (Fashion)': 'Mavazi',
        'Vito na Saa (Luxury)': 'Vito na Saa',
        'Electronics & Teknoloji (Tech)': 'Elektroniki',
        'Samani na Nyumbani (Home)': 'Samani',
        'Ujenzi na Hardware (Hardware)': 'Ujenzi',
        'Magari na Vyombo (Automotive)': 'Magari',
        'Vitabu na Elimu (Education)': 'Vitabu',
        'Michezo na Mazoezi (Sports)': 'Michezo',
        'Vichezeo na Michezo (Toys)': 'Vichezeo',
        'Sauti na Muziki (Music)': 'Muziki',
        'Sanaa na Ubunifu (Arts)': 'Sanaa',
        'Dini na Utamaduni (Religion)': 'Dini',
        'Zawadi na Sherehe (Gifts)': 'Zawadi',
        'Pet Products (Pet)': 'Pet',
        'Vifungashio na Printi (Packaging)': 'Vifungashio',
        'Ulinzi na Usalama (Safety)': 'Usalama',
        'Biashara ya Jumla (Wholesale)': 'Jumla',
        'Maagizo ya Nje (Import/Export)': 'Maagizo',
        'Vitu vya Kale na Thamani (Antiques)': 'Kale',
        'Mchanganyiko (General Merchandise)': 'Mchanganyiko',
        'Asili na Utamaduni (Traditional)': 'Asili',
        'Home & Personal': 'Home & Personal',
        'Construction & Handyman': 'Ujenzi & Fundi',
        'Cleaning & Maintenance': 'Usafi',
        'Event & Entertainment': 'Matukio',
        'Tech & Repair': 'Tech & Repair',
        'Industrial Support': 'Viwanda',
        'Agriculture Support': 'Kilimo',
        'Creative Freelancing': 'Ubunifu',
        'Software & IT': 'Software & IT',
        'Digital Marketing': 'Masoko',
        'Writing & Translation': 'Uandishi',
        'Media Production': 'Media',
        'AI Services': 'AI',
        'Virtual Business': 'Biashara Mtandaoni',
        'Online Coaching': 'Mafunzo',
        'Website Services': 'Website',
        'Remote Support': 'Msaada',
        'Food Services': 'Chakula',
        'Rental Services': 'Kupangisha',
        'Zote': 'Zote'
    };

    /* strip ya Home: kategoria 6 (zile zile za design) */
    // [R13-E] order and short names of ref 11: Elektroniki, Mavazi, Kilimo, Usafiri (magari), Nyumba, Vyakula, More
    // [CATEGORY ART 2026-11-23] order of the owner's reference grid: Vyakula · Simu & Vifaa · Nguo · Nyumbani · Urembo · Magari (+ Zaidi)
    var HOME_STRIP = ['CAT-01', 'CAT-12', 'CAT-07', 'CAT-09', 'CAT-08', 'CAT-14'];
    var HOME_SHORT = { 'CAT-11': 'Elektroniki', 'CAT-07': 'Nguo', 'CAT-02': 'Kilimo', 'CAT-14': 'Magari', 'CAT-09': 'Nyumba', 'CAT-01': 'Vyakula', 'CAT-12': 'Simu', 'CAT-08': 'Urembo' };
    /* [R13-G] majina mafupi ya grid ya desktop (kama picha ya "Kategoria za Bidhaa") — IDs hazibadiliki */
    var GRID_SHORT = { 'CAT-11': 'Elektroniki', 'CAT-07': 'Mavazi', 'CAT-02': 'Kilimo', 'CAT-14': 'Magari', 'CAT-09': 'Samani', 'CAT-01': 'Vyakula',
        'CAT-04': 'Mifugo', 'CAT-10': 'Ujenzi', 'CAT-19': 'Afya', 'CAT-27': 'Sanaa', 'CAT-28': 'Bidhaa za Jadi', 'CAT-29': 'Zawadi', 'CAT-31': 'Wanyama', 'CAT-36': 'Ulinzi', 'CAT-40': 'Jumla',
        'CAT-12': 'Simu & Vifaa', 'CAT-08': 'Urembo', 'CAT-26': 'Michezo', 'CAT-32': 'Vitabu', 'CAT-42': 'Nyumba & Ardhi' };
    /* [I18N 2026-11-23] the same short names in English (one display table per language; IDs unchanged) */
    var SHORT_EN = { 'CAT-11': 'Electronics', 'CAT-07': 'Clothing', 'CAT-02': 'Farming', 'CAT-14': 'Vehicles', 'CAT-09': 'Home', 'CAT-01': 'Food', 'CAT-12': 'Phones & Gadgets',
        'CAT-08': 'Beauty', 'CAT-04': 'Livestock', 'CAT-10': 'Construction', 'CAT-19': 'Health', 'CAT-27': 'Arts', 'CAT-28': 'Traditional', 'CAT-29': 'Gifts', 'CAT-31': 'Pets',
        'CAT-36': 'Security', 'CAT-40': 'Wholesale', 'CAT-26': 'Sports', 'CAT-32': 'Books', 'CAT-42': 'Property' };
    var isEN = function () { try { return !!(window.SokoHaiLMS && window.SokoHaiLMS.lang === 'en'); } catch (e) { return false; } };
    var SHORT_EN_PHONE = { 'CAT-12': 'Phones', 'CAT-11': 'Electronics', 'CAT-14': 'Vehicles' };
    function shortName(id, phone) { if (isEN() && phone && SHORT_EN_PHONE[id]) return SHORT_EN_PHONE[id]; if (isEN() && SHORT_EN[id]) return SHORT_EN[id]; return (phone ? HOME_SHORT[id] : GRID_SHORT[id]) || HOME_SHORT[id] || GRID_SHORT[id]; }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
    }

    function photoUrl(name) {
        return assetUrl(slugFor(name));
    }

    /* Njia mbadala: app inaweza kuhudumiwa kutoka folda ndogo (mf. GitHub Pages
       /SokoHai/) au route iliyopachikwa — hivyo tunajaribu njia kadhaa kabla ya
       kuachana na picha. */
    function photoCandidates(name) {
        var url = assetUrl(slugFor(name));
        if (!url) return [];
        return [url, './' + url, '../' + url, '/' + url];
    }

    function imgMarkup(name, cls, alt) {
        var list = photoCandidates(name);
        if (!list.length) return fallbackMarkup(name);   /* [R13-C] no photo yet -> clean placeholder tile */
        var initial = esc((labelOf(name) || '?').trim().charAt(0).toUpperCase());
        return '<img class="' + cls + '" src="' + list[0] + '" alt="' + esc(alt || labelOf(name)) + '"'
             + ' data-i="0" data-cands="' + esc(JSON.stringify(list)) + '" data-initial="' + initial + '"'
             + ' width="768" height="768" loading="lazy" decoding="async" onerror="window.skhCatImgError&&window.skhCatImgError(this)">';
    }

    /* Picha ikikosekana kabisa: weka "tile" nzuri badala ya picha tupu.
       Hivyo kategoria haionekani tupu hata faili likikosekana. */
    window.skhCatImgError = function (img) {
        if (!img) return;
        var list = [];
        try { list = JSON.parse(img.getAttribute('data-cands') || '[]'); } catch (e) {}
        var i = (+img.getAttribute('data-i') || 0) + 1;
        if (i < list.length) {
            img.setAttribute('data-i', String(i));
            img.src = list[i];
            return;
        }
        var initial = img.getAttribute('data-initial') || '?';
        var host = img.parentElement;
        if (host) {
            host.classList.add('skh-img-fallback');
            host.dataset.initial = initial;
            if (!host.querySelector('.skh-img-fallback-letter')) {
                var sp = document.createElement('span');
                sp.className = 'skh-img-fallback-letter';
                sp.setAttribute('aria-hidden', 'true');
                sp.textContent = initial;
                host.appendChild(sp);
            }
        }
        img.style.display = 'none';
        try { (window.__skhMissingCatImgs = window.__skhMissingCatImgs || new Set()).add(img.getAttribute('src')); } catch (e) {}
    };

    /* [R6] no suitable image: a neutral tile with the initial, no network request */
    function fallbackMarkup(name) {
        var initial = esc((labelOf(name) || '?').trim().charAt(0).toUpperCase());
        return '<span class="skh-img-fallback skh-img-fallback--tile skh-photo-pending" role="img" aria-label="' + esc(labelOf(name)) + '">'
             + '<span class="skh-img-fallback-letter" aria-hidden="true">' + initial + '</span>'
             + '<span class="skh-photo-pending-note" aria-hidden="true">Picha inakuja</span></span>';
    }

    function labelOf(name) {
        if (LABEL[name]) return LABEL[name];
        /* [CLOUD REDESIGN 2026-12-24] explorer inaonyesha majina mafupi yale yale
           ya home grid (GRID_SHORT/SHORT_EN — tayari yameidhinishwa na mmiliki huko):
           "Vyakula", "Simu", "Nguo"... Category ID (data-cat) na data hazibadiliki;
           kategoria isiyo na jina fupi linalojulikana inabaki na jina lake kamili
           la canonical na CSS inajipanga bila kulikata. */
        try {
            if (/^CAT-\d{2}$/i.test(String(name))) {
                var sn = shortName(String(name).toUpperCase(), false);
                if (sn) return sn;
            }
        } catch (e) {}
        try { if (/^CAT-\d{2}$/i.test(String(name)) && window.skh && window.skh.categoryLabel) return window.skh.categoryLabel(name); } catch (e) {}
        return String(name).replace(/\s*\([^)]*\)\s*$/, '');
    }

    /* ---------------- 1. HOME STRIP ---------------- */
    function buildStrip() {
        var host = document.getElementById(MOUNT);
        if (!host || host.dataset.built === '1') return;

        var cats = (window.skh && window.skh.advancedCategories) || null;
        if (!cats) return;                      /* taxonomy bado */

        var list = (window.skh && typeof window.skh.buyerProductCategories === 'function') ? window.skh.buyerProductCategories().map(function (c) { return c.value; }) : Object.keys(cats);
        var names = HOME_STRIP.filter(function (n) { return list.indexOf(n) !== -1; });
        if (names.length < 6) names = list.filter(function (n) { return !!photoUrl(n); }).slice(0, 6);
        /* [R13-G] desktop: grid ya "Kategoria za Bidhaa" (safu 2 × 6) — kategoria zenye picha HALISI tu,
           ya mwisho ni "Zaidi". Simu inabaki na mstari mmoja wa ref 11. */
        if (window.matchMedia && window.matchMedia('(min-width: 900px)').matches) {
            list.forEach(function (n) { if (names.length < 11 && names.indexOf(n) === -1 && photoUrl(n)) names.push(n); });
        }
        if (!names.length) return;

        var html = '';
        names.forEach(function (n) {
            html += '<button type="button" class="cps-card" data-cat="' + esc(n) + '" title="' + esc(n) + '"'
                 + ' aria-pressed="false">'
                 + '<span class="cps-card-img">' + imgMarkup(n, 'cps-photo') + '</span>'
                 + '<span class="cps-card-name">' + esc(shortName(canonId(n) || n, !!(window.matchMedia && window.matchMedia('(max-width: 899px)').matches)) || labelOf(n)) + '</span></button>';
        });
        /* kadi ya mwisho: Category Explorer */
        var en = isEN();
        html += '<button type="button" class="cps-card cps-card--more" data-more="1"'
             + ' title="' + (en ? 'All categories' : 'Kategoria zote') + '" aria-label="' + (en ? 'More — all categories' : 'Zaidi — kategoria zote') + '">'
             + '<span class="cps-card-img"><img class="cps-photo" src="assets/img/categories/sky/zaidi.webp" alt="" width="360" height="264" loading="lazy" decoding="async"></span>'
             + '<b class="cps-card-name">' + (en ? 'More' : 'Zaidi') + '</b></button>';

        host.innerHTML = html;
        host.dataset.built = '1';
        markActive(currentCategory());
    }

    var selectedCat = '';

    function currentCategory() {
        try {
            var state = window.skh;
            if (state && Object.prototype.hasOwnProperty.call(state, 'activeCategory')) {
                var active = state.activeCategory;
                return active && active !== 'Zote' ? active : '';
            }
        } catch (e0) {}
        try {
            var t = (document.getElementById('feedTitleText') || {}).textContent || '';
            var m = /Kategoria:\s*(.+)$/i.exec(t);
            if (m && m[1].trim() && !/zote\s*(?:\/\s*all)?$/i.test(m[1])) return m[1].trim();
            var t2 = (document.getElementById('activeCategoryText') || {}).textContent || '';
            var m2 = /Kategoria:\s*(.+)$/i.exec(t2);
            if (m2 && !/zote\s*(?:\/\s*all)?$/i.test(m2[1])) return m2[1].trim();
        } catch (e) {}
        return selectedCat;
    }

    function markActive(catName) {
        var host = document.getElementById(MOUNT);
        if (!host) return;
        var want = canonId(catName) || catName;
        Array.prototype.forEach.call(host.querySelectorAll('.cps-card[data-cat]'), function (c) {
            var on = !!catName && (c.dataset.cat === catName || (canonId(c.dataset.cat) || c.dataset.cat) === want);
            c.classList.toggle('is-active', on);
            c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    document.addEventListener('click', function (e) {
        var card = e.target.closest ? e.target.closest('#categoryPhotoStrip .cps-card') : null;
        if (!card) return;
        e.preventDefault();

        if (card.dataset.more) {
            if (typeof window.openCategoryModal === 'function') window.openCategoryModal();
            return;
        }
        var name = card.dataset.cat;
        if (!name) return;

        /* visual selection mara moja (kisha CSS/feed inachuja) */
        selectedCat = name;
        markActive(name);
        decorateSubchips();
        try {
            if (typeof window.selectAdvancedCategory === 'function') window.selectAdvancedCategory(name);
        } catch (err) {}
    });

    /* rudisha hali ya kuchaguliwa kadri feed inavyobadilika */
    function watchCategoryText() {
        ['activeCategoryText', 'feedTitleText'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el || el.__cpsWatch) return;
            el.__cpsWatch = true;
            new MutationObserver(function () { markActive(currentCategory()); })
                .observe(el, { childList: true, characterData: true, subtree: true });
        });
    }

    /* ---------------- 2. CATEGORY EXPLORER PHOTOS ---------------- */
    function decorateExplorer() {
        var modal = document.getElementById('categoryModal');
        if (!modal) return;
        var boxes = modal.querySelectorAll('.cat-box');
        for (var i = 0; i < boxes.length; i++) {
            var box = boxes[i];
            if (box.dataset.cpsDone === '1') continue;
            var nameEl = box.querySelector('.cat-name');
            var raw = nameEl ? nameEl.textContent.trim() : '';
            /* majina kwenye explorer ni UPPERCASE — tunalinganisha kwa case-insensitive */
            var url = null, matched = null;
            /* [R6] product tiles carry data-cat (canonical id or legacy label) */
            if (box.dataset.cat) {
                var icon0 = box.querySelector('.cat-icon');
                if (icon0) {
                    icon0.classList.add('skh-cat-photo');
                    icon0.innerHTML = imgMarkup(box.dataset.cat, 'skh-cat-img', labelOf(box.dataset.cat));
                }
                if (nameEl) nameEl.textContent = labelOf(box.dataset.cat);
                box.dataset.cpsDone = '1';
                continue;
            }
            for (var k in PHOTO) {
                if (raw.toLowerCase() === k.toLowerCase()) { url = photoUrl(k); matched = k; break; }
            }
            if (!url && !matched) {
                for (var k2 in PHOTO) {
                    if (raw && k2.toUpperCase().indexOf(raw) !== -1) { url = photoUrl(k2); matched = k2; break; }
                }
            }
            var icon = box.querySelector('.cat-icon');
            if ((url || matched) && icon) { // [R6] known category without a usable image → neutral tile
                icon.classList.add('skh-cat-photo');
                icon.innerHTML = imgMarkup(matched, 'skh-cat-img', raw);
                if (nameEl) nameEl.textContent = labelOf(matched);
            }
            box.dataset.cpsDone = '1';
        }
        /* onyesha tile iliyochaguliwa */
        var cur = currentCategory();
        var curId = canonId(cur);
        var allAction = modal.querySelector('.category-explorer__all');
        if (allAction) {
            var allActive = !cur || cur === 'Zote';
            allAction.setAttribute('aria-pressed', allActive ? 'true' : 'false');
            if (allActive) allAction.setAttribute('aria-current', 'page');
            else allAction.removeAttribute('aria-current');
        }
        Array.prototype.forEach.call(boxes, function (b) {
            var n = (b.querySelector('.cat-name') || {}).textContent || '';
            var on = !!cur && ((curId && b.dataset.cat && canonId(b.dataset.cat) === curId) || n.trim().toLowerCase() === labelOf(cur).toLowerCase());
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-current', on ? 'true' : 'false');
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    window.skhCategoryExplorerSync = decorateExplorer;

    /* ---------------- 3. SUB-CATEGORY CHIPS (+ picha ndogo) ---------------- */
    var lastCat = '';
    /* [REMEDIATION R5] the product category strip belongs to products/home only;
       Services and Transport keep their own category lists. */
    function syncStripVisibility() {
        var host = document.getElementById(MOUNT);
        if (!host) return;
        var col = window.skh && window.skh.currentFeedCollection;
        var hide = col === 'services' || col === 'drivers';
        if (host.hidden !== hide) host.hidden = hide;
        var sec = host.closest ? host.closest('section') : null;   // the "Gundua Soko" heading goes with it
        if (sec && sec.hidden !== hide) sec.hidden = hide;
    }
    window.skhCategoryStripSync = syncStripVisibility;

    function decorateSubchips() {
        syncStripVisibility();
        var row = document.getElementById('subcatRow');
        if (!row) return;
        var cur = currentCategory();
        if (cur) lastCat = cur;
        // [R6] chips use the parent category's own image; without one they stay plain
        // (no "?" tile, never another category's photo)
        // [R12] the parent's photo repeated on every chip told the buyer nothing (every chip looked
        // the same). Only "Zote" carries the category photo; a sub-category gets a photo only when
        // it has its own (SUB_PHOTO), otherwise it is a clean text chip.
        if (!lastCat) return;
        var catId = canonId(lastCat) || lastCat;
        Array.prototype.forEach.call(row.children, function (chip) {
            if (!chip || chip.dataset.cpsChip === '1') return;
            var txt = (chip.textContent || '').trim();
            if (!txt) return;
            var subSlug = SUB_PHOTO[catId + '|' + (chip.dataset.sub || txt)] || subjectFor(chip.dataset.sub || txt);
            var isAll = (chip.dataset.sub || txt) === 'Zote';
            if (!subSlug && !(isAll && photoUrl(lastCat))) { chip.dataset.cpsChip = '1'; return; }
            var sp = document.createElement('span');
            sp.className = 'cps-chip-ico';
            sp.innerHTML = subSlug
                ? '<img class="cps-chip-img" src="' + PHOTO_DIR + subSlug + '.webp" alt="" loading="lazy" decoding="async">'
                : imgMarkup(lastCat, 'cps-chip-img', '');
            chip.insertBefore(sp, chip.firstChild);
            chip.dataset.cpsChip = '1';
            chip.classList.add('cps-chip');
        });
    }

    /* ---------------- 5. UKAGUZI WA PICHA (diagnostics) ----------------
       Kama faili za picha hazipo kwenye kompyuta/server, tunatoa orodha
       kamili kwenye console ili ijulikane papo hapo. */
    window.skhCategoryAssetCheck = function () {
        var slugs = [];
        for (var k in PHOTO) if (PHOTO[k] && REJECTED_IMAGES.indexOf(PHOTO[k]) === -1 && slugs.indexOf(PHOTO[k]) === -1) slugs.push(PHOTO[k]);
        for (var k3 in PHOTO_BY_ID) if (PHOTO_BY_ID[k3] && slugs.indexOf(PHOTO_BY_ID[k3]) === -1) slugs.push(PHOTO_BY_ID[k3]);
        var base = PHOTO_DIR;
        var results = [];
        return Promise.all(slugs.map(function (f) {
            var url = assetUrl(f);
            return fetch(url, { method: 'HEAD' })
                .then(function (r) { results.push({ file: url, ok: r.ok, status: r.status }); })
                .catch(function () { results.push({ file: url, ok: false, status: 0 }); });
        })).then(function () {
            var missing = results.filter(function (r) { return !r.ok; });
            if (missing.length) {
                console.warn('[SokoHai] Picha ' + missing.length + '/' + results.length +
                    ' za kategoria hazipo. Weka folda "assets/img/categories/" kwenye mzizi wa app. Orodha:',
                    missing.map(function (m) { return m.file; }));
            } else {
                console.log('[SokoHai] Picha zote ' + results.length + ' za kategoria zipo ✓');
            }
            return { total: results.length, missing: missing.map(function (m) { return m.file; }) };
        });
    };

    function watchExplorer() {
        var modal = document.getElementById('categoryModal');
        if (!modal || modal.__cpsWatch) return;
        modal.__cpsWatch = true;
        new MutationObserver(function () { decorateExplorer(); })
            .observe(modal, { childList: true, subtree: true });
        decorateExplorer();
    }

    /* ---------------- boot ---------------- */
    /* [I18N 2026-11-23] short names follow the language: rebuild the strip (same IDs, same images) */
    document.addEventListener('sokohai:languageChanged', function () {
        try { var h = document.getElementById(MOUNT); if (h && h.dataset.built === '1') { h.dataset.built = '0'; buildStrip(); } } catch (e) {}
        try { var en = isEN(), set = function (sel, t) { document.querySelectorAll(sel).forEach(function (x) { x.textContent = t; }); };
            set('#categoryStrip #cpsTitle .cps-t-m', en ? 'Explore the market' : 'Gundua Soko'); set('#categoryStrip #cpsTitle .cps-t-d', en ? 'Product categories' : 'Kategoria za Bidhaa');
            set('#categoryStrip .cps-more .cps-t-m', en ? 'All categories' : 'Kategoria zote'); set('#categoryStrip .cps-more .cps-t-d', en ? 'See all' : 'Tazama Zote');
            var explorer = document.querySelector('#categoryStrip .cps-open-explorer'); if (explorer) explorer.setAttribute('aria-label', en ? 'Open Explore the Market, all categories' : 'Fungua Gundua Soko, kategoria zote'); } catch (e) {}
    });
    function boot() {
        buildStrip();
        var tries = 0;
        var t = setInterval(function () {
            buildStrip();
            watchCategoryText();
            watchExplorer();
            if ((document.getElementById(MOUNT) || {}).dataset && document.getElementById(MOUNT).dataset.built === '1') {
                if (++tries > 3) clearInterval(t);
            } else if (++tries > 40) clearInterval(t);
        }, 250);
        watchCategoryText();
        watchExplorer();
        decorateSubchips();
        setInterval(decorateSubchips, 1500);
        /* [PERF 2026-11-10] ukaguzi wa picha (console pekee): zamani ulirusha HEAD
           ~40 kwa boot KILA MARA — mlipuko usio na faida kwa mtumiaji. Sasa unaendeshwa
           ukihitajika tu: ?skhDiag=1 kwenye URL au window.__skhDiag = true; kazi yenyewe
           (window.skhCategoryAssetCheck) inabaki kwa matumizi ya mkono. */
        var __diag = false;
        try { __diag = !!window.__skhDiag || /(^|[?&])skhDiag=1(&|$)/.test(location.search); } catch (e) {}
        if (__diag) setTimeout(function () { try { window.skhCategoryAssetCheck(); } catch (e2) {} }, 4000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.skhCategoryStripRebuild = function () {
        var h = document.getElementById(MOUNT);
        if (h) h.dataset.built = '0';
        buildStrip();
    };
})();
