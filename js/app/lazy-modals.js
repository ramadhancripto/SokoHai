/* ==== js/app/lazy-modals.js ==== */
// SOKOHAI Lazy Modal Loading
// Loads modal HTML on-demand to reduce initial DOM size and memory.

const skhModalCache = new Map();
const skhModalLoading = new Map();

window.skhLoadModal = async function skhLoadModal(modalId, options = {}) {
    const {
        cache = true,
        url = `html/modals/${modalId}.html`,
        container = document.body,
        onLoad = null
    } = options;

    // Return cached modal if available
    if (cache && skhModalCache.has(modalId)) {
        const cached = skhModalCache.get(modalId);
        if (cached.parentNode) return cached;
        // Re-append if removed
        container.appendChild(cached);
        return cached;
    }

    // If already loading, return existing promise
    if (skhModalLoading.has(modalId)) {
        return skhModalLoading.get(modalId);
    }

    const loadPromise = (async () => {
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Modal not found: ${url} (${response.status})`);
            }
            const html = await response.text();

            // Create temporary container to parse HTML
            const temp = document.createElement('div');
            temp.innerHTML = html.trim();

            // Find the modal element (should be first child with overlay-menu class)
            const modal = temp.querySelector('.overlay-menu') || temp.firstElementChild;
            if (!modal) throw new Error('No modal element found in loaded HTML');

            modal.id = modalId;
            modal.classList.add('overlay-menu');

            // Append to container
            container.appendChild(modal);

            if (cache) {
                skhModalCache.set(modalId, modal);
            }

            // Initialize any scripts within the modal
            const scripts = modal.querySelectorAll('script');
            scripts.forEach(script => {
                const newScript = document.createElement('script');
                if (script.src) {
                    newScript.src = script.src;
                    newScript.type = script.type || 'module';
                } else {
                    newScript.textContent = script.textContent;
                }
                document.head.appendChild(newScript);
                script.remove();
            });

            if (onLoad) onLoad(modal);
            return modal;

        } catch (error) {
            skhModalLoading.delete(modalId);
            console.error(`Failed to load modal ${modalId}:`, error);
            throw error;
        }
    })();

    skhModalLoading.set(modalId, loadPromise);
    return loadPromise;
};

// Preload a modal (for anticipated use)
window.skhPreloadModal = async function skhPreloadModal(modalId, options = {}) {
    return skhLoadModal(modalId, { ...options, container: document.createElement('div') });
};

// Get a modal element (load if needed)
window.skhGetModal = async function skhGetModal(modalId) {
    const cached = skhModalCache.get(modalId);
    if (cached && cached.parentNode) return cached;
    return skhLoadModal(modalId);
};

// Show a modal (load if needed)
window.skhShowModal = async function skhShowModal(modalId) {
    const modal = await skhGetModal(modalId);
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('open');
        // Trigger any shown callbacks
        const event = new CustomEvent('skh:modal:shown', { detail: { modalId, modal } });
        window.dispatchEvent(event);
    }
    return modal;
};

// Hide a modal
window.skhHideModal = function skhHideModal(modalId) {
    const modal = skhModalCache.get(modalId);
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('open');
        const event = new CustomEvent('skh:modal:hidden', { detail: { modalId, modal } });
        window.dispatchEvent(event);
    }
};

// Clear modal cache (for logout, memory pressure)
window.skhClearModalCache = function skhClearModalCache(pattern) {
    if (!pattern) {
        skhModalCache.forEach((modal, id) => {
            if (modal.parentNode) modal.remove();
        });
        skhModalCache.clear();
        skhModalLoading.clear();
        return;
    }
    const regex = new RegExp(pattern);
    for (const [id, modal] of skhModalCache.entries()) {
        if (regex.test(id)) {
            if (modal.parentNode) modal.remove();
            skhModalCache.delete(id);
        }
    }
    for (const id of skhModalLoading.keys()) {
        if (regex.test(id)) skhModalLoading.delete(id);
    }
};

// Register which features own which modals (for feature-based loading)
const skhModalFeatures = new Map();

window.skhRegisterModal = function skhRegisterModal(modalId, featureName) {
    if (!skhModalFeatures.has(featureName)) {
        skhModalFeatures.set(featureName, new Set());
    }
    skhModalFeatures.get(featureName).add(modalId);
};

// Load all modals for a feature
window.skhLoadFeatureModals = async function skhLoadFeatureModals(featureName) {
    const modalIds = skhModalFeatures.get(featureName);
    if (!modalIds || modalIds.size === 0) return;

    const promises = Array.from(modalIds).map(id => skhLoadModal(id).catch(e => {
        console.warn(`Failed to load modal ${id} for feature ${featureName}:`, e);
    }));
    await Promise.allSettled(promises);
};

console.log('[SokoHai] Lazy modal loader initialized');