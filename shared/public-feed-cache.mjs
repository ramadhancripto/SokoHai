export function createPublicFeedCache(storage, options = {}) {
    const storeKey = options.storeKey || 'skh-public-feed-cache-v1';
    const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 24 * 60 * 60 * 1000;
    const maxEntries = Number.isFinite(options.maxEntries) ? options.maxEntries : 12;
    const maxItems = Number.isFinite(options.maxItems) ? options.maxItems : 120;
    const maxCharacters = Number.isFinite(options.maxCharacters) ? options.maxCharacters : 900000;

    const normalizeKey = key => String(key || '').replace(/\|lim\d+$/, '');
    const entryKey = item => `${item.collectionName || ''}/${item.id || ''}`;

    function readStore() {
        try {
            const parsed = JSON.parse(storage.getItem(storeKey) || 'null');
            if (!parsed || parsed.version !== 1 || !parsed.entries || typeof parsed.entries !== 'object') return { version: 1, entries: {} };
            return parsed;
        } catch (error) {
            return { version: 1, entries: {} };
        }
    }

    function writeStore(store, currentKey) {
        const keys = Object.keys(store.entries);
        keys.sort((left, right) => (store.entries[left].savedAt || 0) - (store.entries[right].savedAt || 0));
        while (Object.keys(store.entries).length > maxEntries) {
            const oldest = keys.find(key => key !== currentKey);
            if (!oldest) return false;
            delete store.entries[oldest];
            keys.splice(keys.indexOf(oldest), 1);
        }
        let serialized;
        try {
            serialized = JSON.stringify(store);
            while (serialized.length > maxCharacters) {
                const oldest = keys.find(key => key !== currentKey);
                if (oldest) {
                    delete store.entries[oldest];
                    keys.splice(keys.indexOf(oldest), 1);
                } else {
                    const current = store.entries[currentKey];
                    if (!current || !current.data.length) return false;
                    current.data.pop();
                }
                serialized = JSON.stringify(store);
            }
            storage.setItem(storeKey, serialized);
            return true;
        } catch (error) {
            return false;
        }
    }

    function normalizeRows(rows, isEligible) {
        if (!Array.isArray(rows)) return [];
        const unique = new Map();
        rows.forEach(row => {
            if (!row || typeof row !== 'object' || Array.isArray(row) || !row.id || !row.collectionName) return;
            if (typeof isEligible === 'function' && !isEligible(row)) return;
            try {
                const copy = JSON.parse(JSON.stringify(row));
                unique.set(entryKey(copy), copy);
            } catch (error) {
                return;
            }
        });
        return Array.from(unique.values()).slice(0, maxItems);
    }

    function isExpired(entry, now) {
        return !entry || !Number.isFinite(entry.savedAt) || now < entry.savedAt || now - entry.savedAt > maxAgeMs;
    }

    return {
        get(key, options = {}) {
            const normalizedKey = normalizeKey(key);
            if (!normalizedKey) return null;
            const store = readStore();
            const entry = store.entries[normalizedKey];
            const now = Number.isFinite(options.now) ? options.now : Date.now();
            if (isExpired(entry, now)) {
                if (entry) {
                    delete store.entries[normalizedKey];
                    writeStore(store, null);
                }
                return null;
            }
            const rows = normalizeRows(entry.data, options.isEligible);
            return rows.length ? rows : null;
        },

        set(key, rows, options = {}) {
            const normalizedKey = normalizeKey(key);
            if (!normalizedKey) return false;
            const store = readStore();
            const now = Number.isFinite(options.now) ? options.now : Date.now();
            const freshRows = normalizeRows(rows, options.isEligible);
            if (!freshRows.length) return false;
            const previous = store.entries[normalizedKey];
            let data = freshRows;
            if (options.merge !== false && previous && !isExpired(previous, now)) {
                const merged = new Map();
                freshRows.forEach(row => merged.set(entryKey(row), row));
                normalizeRows(previous.data, options.isEligible).forEach(row => {
                    if (!merged.has(entryKey(row))) merged.set(entryKey(row), row);
                });
                data = Array.from(merged.values()).slice(0, maxItems);
            }
            store.entries[normalizedKey] = { savedAt: now, data };
            return writeStore(store, normalizedKey);
        },

        remove(key) {
            const normalizedKey = normalizeKey(key);
            if (!normalizedKey) return false;
            const store = readStore();
            if (!Object.prototype.hasOwnProperty.call(store.entries, normalizedKey)) return false;
            delete store.entries[normalizedKey];
            return writeStore(store, null);
        },

        removeListing(id) {
            if (!id) return false;
            const store = readStore();
            let changed = false;
            Object.values(store.entries).forEach(entry => {
                if (!entry || !Array.isArray(entry.data)) return;
                const before = entry.data.length;
                entry.data = entry.data.filter(row => String(row.id) !== String(id));
                if (entry.data.length !== before) changed = true;
            });
            return changed ? writeStore(store, null) : false;
        },

        clear() {
            try {
                storage.removeItem(storeKey);
                return true;
            } catch (error) {
                return false;
            }
        }
    };
}

export function readFeedRowsForRefresh(memoryRead, persistentRead, key) {
    let rows = null;
    try {
        rows = typeof memoryRead === 'function' ? memoryRead(key) : null;
    } catch (error) {
        rows = null;
    }
    if (Array.isArray(rows) && rows.length) return { rows, isFresh: true };
    try {
        rows = typeof persistentRead === 'function' ? persistentRead(key) : null;
    } catch (error) {
        rows = null;
    }
    return { rows: Array.isArray(rows) && rows.length ? rows : null, isFresh: false };
}

export function installMarketplaceNetworkRecovery(target, handlers, timerApi = {}) {
    let timer = null;
    const schedule = timerApi.setTimeout || setTimeout;
    const cancel = timerApi.clearTimeout || clearTimeout;
    const apply = online => {
        const wasOnline = !!handlers.getOnline();
        handlers.setOnline(online);
        if (wasOnline === online) return;
        if (timer !== null) cancel(timer);
        timer = schedule(() => {
            timer = null;
            handlers.onTransition(online);
        }, online ? 500 : 80);
    };
    const onOnline = () => apply(true);
    const onOffline = () => apply(false);
    const onNativeNetwork = event => {
        if (event && event.detail && typeof event.detail.online === 'boolean') apply(event.detail.online);
    };
    target.addEventListener('online', onOnline);
    target.addEventListener('offline', onOffline);
    target.addEventListener('skh:native-network', onNativeNetwork);
    return () => {
        if (timer !== null) cancel(timer);
        target.removeEventListener('online', onOnline);
        target.removeEventListener('offline', onOffline);
        target.removeEventListener('skh:native-network', onNativeNetwork);
    };
}
