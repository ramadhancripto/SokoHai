/* ==== js/app/lazy-load.js ==== */
// SOKOHAI Lazy Loading Utility
// Dynamic import wrapper with caching, error handling, and loading states.

const skhLazyCache = new Map();
const skhLazyLoading = new Map();

window.skhLazyLoad = async function skhLazyLoad(modulePath, options = {}) {
    const {
        cache = true,
        timeout = 30000,
        onProgress = null,
        fallback = null
    } = options;

    // Normalize path
    const normalizedPath = modulePath.startsWith('./') ? modulePath : './' + modulePath;
    const cacheKey = normalizedPath;

    // Return cached module if available
    if (cache && skhLazyCache.has(cacheKey)) {
        return skhLazyCache.get(cacheKey);
    }

    // If already loading, return the existing promise
    if (skhLazyLoading.has(cacheKey)) {
        return skhLazyLoading.get(cacheKey);
    }

    // Create loading promise
    const loadPromise = (async () => {
        try {
            if (onProgress) onProgress('loading');

            // Add timeout
            const modulePromise = import(normalizedPath);
            const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error(`Module load timeout: ${normalizedPath}`)), timeout)
            );

            const module = await Promise.race([modulePromise, timeoutPromise]);

            if (cache) {
                skhLazyCache.set(cacheKey, module);
            }
            skhLazyLoading.delete(cacheKey);

            if (onProgress) onProgress('loaded');
            return module;

        } catch (error) {
            skhLazyLoading.delete(cacheKey);
            if (onProgress) onProgress('error');

            if (fallback) {
                console.warn(`Lazy load failed for ${normalizedPath}, using fallback:`, error.message);
                return fallback;
            }
            throw error;
        }
    })();

    skhLazyLoading.set(cacheKey, loadPromise);
    return loadPromise;
};

// Preload a module without executing (for anticipated navigation)
window.skhPreloadModule = async function skhPreloadModule(modulePath) {
    const normalizedPath = modulePath.startsWith('./') ? modulePath : './' + modulePath;
    try {
        // Use rel=preload via dynamic import with low priority
        const link = document.createElement('link');
        link.rel = 'modulepreload';
        link.href = normalizedPath;
        document.head.appendChild(link);
        return true;
    } catch (e) {
        // Fallback: dynamic import
        try {
            await import(normalizedPath);
            return true;
        } catch (e2) {
            return false;
        }
    }
};

// Load multiple modules in parallel
window.skhLazyLoadAll = async function skhLazyLoadAll(modulePaths, options = {}) {
    const promises = modulePaths.map(path => skhLazyLoad(path, options));
    return Promise.allSettled(promises);
};

// Clear cache (useful for logout, memory pressure)
window.skhClearLazyCache = function skhClearLazyCache(pattern) {
    if (!pattern) {
        skhLazyCache.clear();
        skhLazyLoading.clear();
        return;
    }
    const regex = new RegExp(pattern);
    for (const key of skhLazyCache.keys()) {
        if (regex.test(key)) skhLazyCache.delete(key);
    }
    for (const key of skhLazyLoading.keys()) {
        if (regex.test(key)) skhLazyLoading.delete(key);
    }
};

// Get cache stats
window.skhGetLazyCacheStats = function skhGetLazyCacheStats() {
    return {
        cached: skhLazyCache.size,
        loading: skhLazyLoading.size,
        modules: Array.from(skhLazyCache.keys())
    };
};

// Feature-based lazy loading registry
const skhFeatureRegistry = new Map();

window.skhRegisterFeature = function skhRegisterFeature(featureName, modulePaths) {
    skhFeatureRegistry.set(featureName, Array.isArray(modulePaths) ? modulePaths : [modulePaths]);
};

window.skhLoadFeature = async function skhLoadFeature(featureName, options = {}) {
    const modules = skhFeatureRegistry.get(featureName);
    if (!modules) {
        throw new Error(`Feature not registered: ${featureName}`);
    }
    const results = await skhLazyLoadAll(modules, options);
    const failed = results.filter(r => r.status === 'rejected');
    if (failed.length > 0) {
        console.warn(`Some modules failed to load for feature ${featureName}:`, failed.map(f => f.reason?.message));
    }
    return results.filter(r => r.status === 'fulfilled').map(r => r.value);
};

window.skhIsFeatureLoaded = function skhIsFeatureLoaded(featureName) {
    const modules = skhFeatureRegistry.get(featureName);
    if (!modules) return false;
    return modules.every(m => skhLazyCache.has(m.startsWith('./') ? m : './' + m));
};

console.log('[SokoHai] Lazy load utility initialized');