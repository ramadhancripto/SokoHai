#!/usr/bin/env node
/** Search ranking load: real engine, 10_000 listings, no fake results. */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shared/search-engine.js');

let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  PASS ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? ' → ' + extra : '')); }
};

ok('rank function exists', typeof E.rank === 'function');

const NOW = Date.parse('2026-12-16T12:00:00Z');
const listings = [];
for (let i = 0; i < 10000; i++) {
  listings.push({
    id: 'p' + i,
    userId: 'u' + (i % 400),
    title: i % 17 === 0 ? ('Samsung Galaxy A' + (i % 50) + ' 128GB') : ('Bidhaa ' + i + ' ya soko'),
    brand: i % 17 === 0 ? 'Samsung' : '',
    price: 1000 + (i % 500) * 100,
    category: i % 3 === 0 ? 'CAT-12' : 'CAT-11',
    location: i % 2 === 0 ? 'Dar es Salaam' : 'Mwanza',
    stock: 2 + (i % 8),
    publicationStatus: 'published',
    availabilityStatus: 'available',
    collectionName: 'products',
    createdAt: new Date(NOW - (i % 40) * 86400000).toISOString(),
    updatedAt: new Date(NOW - (i % 10) * 86400000).toISOString(),
    images: ['https://res.cloudinary.com/demo/image/upload/a.jpg'],
    description: 'Maelezo kamili ya bidhaa hii yenye ubora mzuri na dhamana.'
  });
}

const t0 = Date.now();
const out = E.rank(listings, 'samsung galaxy', { now: NOW });
const ms = Date.now() - t0;
const hits = (out && out.results) || [];
ok('returns results array', Array.isArray(hits));
ok('query is not empty-success', hits.length > 0, 'hits=' + hits.length);
ok('10k listings ranked under 2500 ms', ms < 2500, ms + ' ms');
const topBlob = JSON.stringify(hits.slice(0, 8)).toLowerCase();
ok('top hits mention samsung/galaxy', /samsung|galaxy/.test(topBlob));
const unpublished = E.rank(listings.map((x, i) => i < 20 ? Object.assign({}, x, { publicationStatus: 'draft', title: 'Samsung draft ' + i }) : x), 'samsung galaxy', { now: NOW });
ok('drafts are not ranked as hits', !(unpublished.results || []).some((r) => r.item && r.item.publicationStatus === 'draft'));
console.log('  timing: ' + ms + ' ms, hits=' + hits.length + ', total=' + (out.total || hits.length));

console.log(`\nSEARCH LOAD: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
