/* ==== js/app/lazy-features-manifest.js ====
 * [HARDENING B1 2026-12-07] On-demand dynamic loading registry for heavy
 * role-specific modules using the existing js/app/lazy-load.js utility.
 *
 * Removes ~387 KB raw JS from initial buyer page parse without duplicating
 * loaders or breaking synchronous callers / inline onclick handlers / hash
 * deep-links. Every feature module is imported AT MOST ONCE (in-flight
 * promises are deduplicated inside skhLazyLoad).
 *
 * Deferred modules (kept standalone in dist/js/app/):
 *   - 95-creative-studio.js          (~139.8 KB)  Creative Studio editor
 *   - 101-marketplace-ads-studio.js  (~122.4 KB)  Marketplace Ads Studio
 *   - 98-admin-control-center.js     (~61.3 KB)   Admin Control Center
 *   - 71-visual-dictionary.js        (~47.5 KB)   Kamusi ya SokoHai
 *   - 130-support-center.js          (~15.7 KB)   Support Center
 */
(function () {
    'use strict';
    if (window.__skhLazyManifestInit) return;
    window.__skhLazyManifestInit = true;

    const reg = typeof window.skhRegisterFeature === 'function'
        ? window.skhRegisterFeature
        : function () {};
    const loadFeat = typeof window.skhLoadFeature === 'function'
        ? window.skhLoadFeature
        : async function () { return []; };

    reg('creative_studio', ['./95-creative-studio.js']);
    reg('ads_studio', ['./101-marketplace-ads-studio.js']);
    reg('admin_cc', ['./98-admin-control-center.js?v=20261118navfix']);
    reg('dictionary', ['./71-visual-dictionary.js?v=20261123l10n1']);
    reg('support_center', ['./130-support-center.js?v=20261121sup1']);

    const toast = (m, t) => {
        try { if (typeof window.skhToast === 'function') window.skhToast(m, t || 'info', 4000); } catch (_) {}
    };

    function installProxy(globalName, featureName, opts) {
        opts = opts || {};
        if (!opts.force && typeof window[globalName] === 'function' && !window[globalName].__skhLazyProxy) return;
        const proxy = async function (...args) {
            try {
                await loadFeat(featureName);
            } catch (err) {
                toast('Imeshindwa kupakia kipengele (kagua mtandao wako).', 'error');
                throw err;
            }
            const real = window[globalName];
            if (typeof real === 'function' && real !== proxy && !real.__skhLazyProxy) {
                return real.apply(this, args);
            }
            if (typeof opts.fallback === 'function') return opts.fallback.apply(this, args);
            return undefined;
        };
        proxy.__skhLazyProxy = true;
        proxy.__skhFeature = featureName;
        window[globalName] = proxy;
    }

    // 1) Kamusi ya SokoHai (71-visual-dictionary.js)
    installProxy('skhOpenKamusi', 'dictionary');
    installProxy('skhKamusiOpenEntry', 'dictionary');
    installProxy('skhDictSearch', 'dictionary');
    installProxy('skhCloseKamusi', 'dictionary', {
        fallback: () => { const m = document.getElementById('skhKamusiModal'); if (m) m.style.display = 'none'; }
    });

    // 2) Creative Studio (95-creative-studio.js)
    installProxy('openSokoHaiCreativeStudio', 'creative_studio');
    installProxy('skhOpenAdvancedFromLegacy', 'creative_studio');
    installProxy('skhStudioApplyLibraryMedia', 'creative_studio');
    installProxy('saveBrandKit', 'creative_studio');
    installProxy('skhPersistCreativeDraft', 'creative_studio');
    if (!window.SokoHaiCreativeStudio) {
        const csProxy = {
            __skhLazyProxy: true,
            open: (...a) => loadFeat('creative_studio').then(() => window.SokoHaiCreativeStudio && !window.SokoHaiCreativeStudio.__skhLazyProxy ? window.SokoHaiCreativeStudio.open(...a) : undefined),
            close: () => { if (window.SokoHaiCreativeStudio && !window.SokoHaiCreativeStudio.__skhLazyProxy) return window.SokoHaiCreativeStudio.close(); },
            createCreative: (...a) => loadFeat('creative_studio').then(() => window.SokoHaiCreativeStudio && !window.SokoHaiCreativeStudio.__skhLazyProxy ? window.SokoHaiCreativeStudio.createCreative(...a) : undefined),
            validateCreative: (...a) => loadFeat('creative_studio').then(() => window.SokoHaiCreativeStudio && !window.SokoHaiCreativeStudio.__skhLazyProxy ? window.SokoHaiCreativeStudio.validateCreative(...a) : undefined)
        };
        window.SokoHaiCreativeStudio = csProxy;
        window.CreativeEditor = csProxy;
    }

    // 3) Marketplace Ads Studio (101-marketplace-ads-studio.js) — force:true overrides 19-roles placeholder
    installProxy('skhOpenMarketplaceAdsStudio', 'ads_studio', { force: true });
    installProxy('skhOpenCompanyAdsSoon', 'ads_studio', { force: true });
    installProxy('skhAdvertiseOpenEntity', 'ads_studio', { force: true });
    installProxy('skhCloseMarketplaceAdsStudio', 'ads_studio', {
        fallback: () => { const m = document.getElementById('skhMarketplaceAdsStudioModal'); if (m) m.style.display = 'none'; }
    });
    if (!window.skhMarketplaceAdsStudio) {
        window.skhMarketplaceAdsStudio = {
            __skhLazyProxy: true,
            open: (...a) => loadFeat('ads_studio').then(() => window.skhMarketplaceAdsStudio && !window.skhMarketplaceAdsStudio.__skhLazyProxy ? window.skhMarketplaceAdsStudio.open(...a) : undefined),
            close: () => { if (window.skhMarketplaceAdsStudio && !window.skhMarketplaceAdsStudio.__skhLazyProxy) return window.skhMarketplaceAdsStudio.close(); }
        };
    }

    // 4) Admin Control Center (98-admin-control-center.js)
    installProxy('skhOpenAdminControlCenter', 'admin_cc');
    installProxy('skhAdminCCTab', 'admin_cc');
    installProxy('skhAdminCCClose', 'admin_cc', {
        fallback: () => { const m = document.getElementById('skhAdminCC'); if (m) m.style.display = 'none'; }
    });

    // 5) Support Center (130-support-center.js)
    installProxy('skhOpenSupport', 'support_center');
    installProxy('skhOpenMySupport', 'support_center');
    installProxy('skhCloseMySupport', 'support_center');
    installProxy('skhSupportClose', 'support_center', {
        fallback: () => { const m = document.getElementById('skhSupportModal'); if (m) m.style.display = 'none'; }
    });

    // Expose manifest metadata for diagnostics & performance measurement
    window.skhLazyManifest = {
        creative_studio: 'js/app/95-creative-studio.js',
        ads_studio: 'js/app/101-marketplace-ads-studio.js',
        admin_cc: 'js/app/98-admin-control-center.js',
        dictionary: 'js/app/71-visual-dictionary.js',
        support_center: 'js/app/130-support-center.js'
    };
})();
