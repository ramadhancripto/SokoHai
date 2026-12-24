import assert from 'node:assert/strict';
import { createPublicFeedCache, installMarketplaceNetworkRecovery, readFeedRowsForRefresh } from '../shared/public-feed-cache.mjs';

class MemoryStorage {
    constructor() { this.values = new Map(); }
    getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
    setItem(key, value) { this.values.set(key, String(value)); }
    removeItem(key) { this.values.delete(key); }
}

const storage = new MemoryStorage();
const options = { maxAgeMs: 1000, maxEntries: 2, maxItems: 3, maxCharacters: 10000 };
const publicRow = row => row.deleted !== true && row.archived !== true && row.status !== 'draft';
const first = createPublicFeedCache(storage, options);
const onlineRows = [
    { id: 'p1', collectionName: 'products', title: 'Phone', status: 'active' },
    { id: 'p2', collectionName: 'products', title: 'Table', status: 'active' },
    { id: 'p1', collectionName: 'products', title: 'Phone updated', status: 'active' },
    { id: 'p3', collectionName: 'products', title: 'Private draft', status: 'draft' },
    { id: '', collectionName: 'products', title: 'Invalid record', status: 'active' }
];

assert.equal(first.set('products|all_modes||all|lim20', onlineRows, { now: 100, isEligible: publicRow }), true);
const restarted = createPublicFeedCache(storage, options);
const cached = restarted.get('products|all_modes||all|lim40', { now: 101, isEligible: publicRow });
assert.deepEqual(cached.map(row => row.id), ['p1', 'p2']);
assert.equal(cached[0].title, 'Phone updated');
const persistentRestore = readFeedRowsForRefresh(
    () => null,
    key => restarted.get(key, { now: 101, isEligible: publicRow }),
    'products|all_modes||all|lim20'
);
assert.deepEqual(persistentRestore.rows.map(row => row.id), ['p1', 'p2']);
assert.equal(persistentRestore.isFresh, false);
const memoryRestore = readFeedRowsForRefresh(
    () => onlineRows.slice(0, 2),
    () => { throw new Error('persistent cache should not replace fresh memory'); },
    'products'
);
assert.equal(memoryRestore.rows[0].id, 'p1');
assert.equal(memoryRestore.isFresh, true);
const failedMemoryRestore = readFeedRowsForRefresh(
    () => { throw new Error('memory cache unavailable'); },
    () => restarted.get('products|all_modes||all|lim20', { now: 101, isEligible: publicRow }),
    'products|all_modes||all|lim20'
);
assert.deepEqual(failedMemoryRestore.rows.map(row => row.id), ['p1', 'p2']);

assert.equal(restarted.set('products|all_modes||all|lim20', [], { now: 200, isEligible: publicRow }), false);
assert.deepEqual(restarted.get('products|all_modes||all|lim20', { now: 201, isEligible: publicRow }).map(row => row.id), ['p1', 'p2']);

assert.equal(restarted.set('products|all_modes||all|lim20', [
    { id: 'p4', collectionName: 'products', title: 'New page', status: 'active' }
], { now: 300, isEligible: publicRow }), true);
assert.deepEqual(restarted.get('products|all_modes||all|lim20', { now: 301, isEligible: publicRow }).map(row => row.id), ['p4', 'p1', 'p2']);
assert.equal(restarted.removeListing('p2'), true);
assert.deepEqual(restarted.get('products|all_modes||all|lim20', { now: 302, isEligible: publicRow }).map(row => row.id), ['p4', 'p1']);

assert.equal(restarted.get('products|all_modes||all|lim20', { now: 1400, isEligible: publicRow }), null);
assert.equal(restarted.get('products|all_modes||all|lim20', { now: 301, isEligible: publicRow }), null);

const quotaStorage = {
    getItem() { return null; },
    setItem() { throw new Error('quota exceeded'); },
    removeItem() {}
};
assert.equal(createPublicFeedCache(quotaStorage).set('products', [{ id: 'p', collectionName: 'products' }]), false);
assert.equal(createPublicFeedCache(quotaStorage).get('products'), null);

class FakeTarget {
    constructor() { this.listeners = new Map(); }
    addEventListener(name, listener) {
        const set = this.listeners.get(name) || new Set();
        set.add(listener);
        this.listeners.set(name, set);
    }
    removeEventListener(name, listener) { this.listeners.get(name)?.delete(listener); }
    emit(name, detail) {
        for (const listener of this.listeners.get(name) || []) listener({ detail });
    }
}

const target = new FakeTarget();
const scheduled = new Map();
const transitions = [];
let onlineState = true;
let timerId = 0;
const cleanup = installMarketplaceNetworkRecovery(target, {
    getOnline: () => onlineState,
    setOnline: online => { onlineState = online; },
    onTransition: online => transitions.push(online)
}, {
    setTimeout(handler, delay) {
        const id = ++timerId;
        scheduled.set(id, { handler, delay });
        return id;
    },
    clearTimeout(id) { scheduled.delete(id); }
});
const flushTimers = () => {
    const pending = [...scheduled.values()];
    scheduled.clear();
    pending.forEach(timer => timer.handler());
};

target.emit('offline');
assert.equal(onlineState, false);
assert.equal([...scheduled.values()][0].delay, 80);
target.emit('offline');
assert.equal(scheduled.size, 1);
flushTimers();
assert.deepEqual(transitions, [false]);
target.emit('skh:native-network', { online: true });
assert.equal(onlineState, true);
assert.equal([...scheduled.values()][0].delay, 500);
target.emit('online');
assert.equal(scheduled.size, 1);
flushTimers();
assert.deepEqual(transitions, [false, true]);
target.emit('skh:native-network', { online: false });
target.emit('offline');
assert.equal(scheduled.size, 1);
flushTimers();
assert.deepEqual(transitions, [false, true, false]);
cleanup();
target.emit('skh:native-network', { online: true });
assert.equal(onlineState, false);

console.log('PUBLIC FEED CACHE: persistence/eligibility/deduplication/expiry/storage-failure and browser/native network recovery checks passed');
