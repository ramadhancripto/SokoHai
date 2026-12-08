/* [N-07 2026-11-29] Shared fixture for the ads presentation browser tests.
 *
 * Why this exists: on a wiped emulator #mainFeed renders only the empty-state
 * placeholder, and js/app/99-ads-marketplace.js deliberately refuses to inject an
 * in-feed sponsored cell when the grid has fewer than CFG.minProducts (2) visible
 * products — an empty marketplace grid must stay clean (product behaviour, correct).
 * The ads tests never seeded products, so the cell could never be created and every
 * feed assertion failed as a false negative (battery evidence 29 Nov).
 *
 * This seeds exactly that documented precondition: two published demo products,
 * shaped like tools/e2e-emulator/review-seed.cjs (already proven readable under
 * firestore.rules by the r16 suites). Admin SDK writes go straight to the emulator;
 * demo- project + loopback emulator host are enforced; production is unreachable.
 */
import { createRequire } from 'node:module';

export async function seedAdsFeedFixture() {
  const project = process.env.GCLOUD_PROJECT || '';
  const host = process.env.FIRESTORE_EMULATOR_HOST || '';
  if (!project.startsWith('demo-') || !/^127\.0\.0\.1:\d+$/.test(host)) {
    console.error('BLOCKED: demo emulator required for the ads feed fixture');
    process.exit(2);
  }
  const require = createRequire(new URL('../functions/index.js', import.meta.url));
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp({ projectId: project });
  const db = admin.firestore();
  const now = Date.now();
  const img = 'http://localhost:8080/assets/img/categories/elektroniki.webp';
  const P = (id, title, price, stock) => db.doc('products/' + id).set({
    userId: 'ads.fixture.seller', ownerName: 'Muuzaaji wa Jaribio', sellerName: 'Muuzaaji wa Jaribio',
    location: 'Dar es Salaam', region: 'Dar es Salaam',
    description: 'Bidhaa ya mfano kwa ukaguzi wa matangazo (emulator, si bidhaa halisi).',
    stock: 0, publicationStatus: 'published', availabilityStatus: 'available', isOnline: true,
    createdAt: new Date(now).toISOString(), currency: 'TZS',
    title, category: 'CAT-11', subCategory: 'TVs & Home Entertainment',
    price, stock, condition: 'Mpya', image: img, imagesArray: [img], baseUnit: 'Piece'
  });
  await P('adsfix1', 'Samsung Smart TV 55 inch · ads-fixture', 1250000, 5);
  await P('adsfix2', 'Samsung Smart TV 43 inch · ads-fixture', 780000, 7);
}
