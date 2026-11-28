#!/usr/bin/env node
/* [M2-PRICE-1 2026-11-27] BUYER-FACING TOTALS MATCH THE SERVER CHARGE (owner decision A: the buyer pays NO escrow fee).
 * Executes the REAL browser total calculators, extracted from the shipped files, with many amounts (no hardcoded
 * example): js/app/23-smart-cart.js (smartCartCalculate, cartTotals), js/app/24-ui-final.js (totals),
 * js/app/43-delivery-choice.js (totalsFor + the per-seller order calc). Then checks, read-only, that the server
 * payment and commission code the display must match is the code this decision was taken against.
 * No emulator needed.  node tools/test_m2_price_display.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, v) => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m + (c ? '' : ' -> ' + JSON.stringify(v))); };
function extractFn(src, marker) {
  const i = src.indexOf(marker); if (i < 0) throw new Error('marker not found: ' + marker);
  let d = 0; for (let j = marker.endsWith('{') ? i + marker.length - 1 : src.indexOf('{', i); j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (d === 0) return src.slice(i, j + 1); } }
  throw new Error('unbalanced: ' + marker);
}
const SC = read('js/app/23-smart-cart.js'), UI = read('js/app/24-ui-final.js'), DC = read('js/app/43-delivery-choice.js');
const CASES = [
  { items: [{ price: 25000, qty: 2 }], ship: 0 },
  { items: [{ price: 25000, qty: 3 }], ship: 0 },
  { items: [{ price: 1, qty: 1 }], ship: 0 },
  { items: [{ price: 133, qty: 7 }, { price: 99999, qty: 1 }], ship: 4500 },
  { items: [{ price: 1250000, qty: 4 }, { price: 18000, qty: 2 }], ship: 12000 },
  { items: [{ price: 333, qty: 3 }], ship: 0, discount: 100 }
];
const goods = (c) => c.items.reduce((s, x) => s + x.price * x.qty, 0);

console.log('\n[A] browser calculators: escrowFee 0, total = goods (+ legitimate charges)');
/* 43-delivery-choice totalsFor: the review dialog and the checkout amount of the live cart flow */
{ const fn = new Function('priceOf', 'qtyOf', extractFn(DC, 'function totalsFor(items) {') + '\nreturn totalsFor;')((x) => x.price, (x) => x.qty);
  for (const c of CASES) { const t = fn(c.items); ok(t.escrowFee === 0 && t.grandTotal === goods(c) && t.productsTotal === goods(c), `43 totalsFor goods ${goods(c)} -> total ${goods(c)}`, t); } }
/* 43 per-seller order calc (written into order.totals) */
{ const m = DC.match(/calc\.escrowFee = ([^;]+);[^\n]*\n\s*calc\.grandTotal = calc\.productsTotal \+ calc\.escrowFee;/);
  ok(!!m && m[1].trim() === '0', '43 per-seller order calc: escrowFee 0, grandTotal = productsTotal', m && m[1]); }
/* 23 cartTotals (SokoCart screen header, "Jumla") — delivery carrier price still included when one is selected */
{ const src = extractFn(SC, 'function cartTotals(){');
  for (const c of CASES) {
    const win = { smartCartState: { selectedCarrier: c.ship ? { price: c.ship } : null, discount: c.discount || 0 } };
    const fn = new Function('readCart', 'itemPrice', 'itemQty', 'window', src + '\nreturn cartTotals;')(() => c.items, (x) => x.price, (x) => x.qty, win);
    const t = fn(); const want = Math.max(0, goods(c) + c.ship - (c.discount || 0));
    ok(t.escrowFee === 0 && t.total === want && t.shipping === c.ship, `23 cartTotals goods ${goods(c)} + delivery ${c.ship} - discount ${c.discount || 0} -> ${want}`, t); } }
/* 23 smartCartCalculate (older cart view): shipping/insurance rules untouched, escrowFee 0 */
{ const src = extractFn(SC, 'window.smartCartCalculate = function(){');
  for (const c of CASES) {
    const items = c.items;
    const skh = { smartCartItems: () => items, smartCartPrice: (x) => x.price, smartCartQty: (x) => x.qty, smartCartSellerId: () => 's1' };
    const win = { smartCartState: { shippingMethod: 'pickup', discount: 0 } };
    const doc = { getElementById: () => null };
    const fn = new Function('skh', 'window', 'document', src.replace('window.smartCartCalculate = function(){', 'return function(){'))(skh, win, doc);
    const t = fn(); ok(t.escrowFee === 0 && t.grandTotal === goods(c), `23 smartCartCalculate (pickup) goods ${goods(c)} -> ${goods(c)}`, t);
    win.smartCartState.shippingMethod = 'home_delivery';
    const t2 = fn(); ok(t2.escrowFee === 0 && t2.grandTotal === goods(c) + 3000 && t2.shipping === 3000, `23 smartCartCalculate (home delivery) keeps the delivery charge`, t2); } }
/* 24-ui-final totals (final cart/checkout bridge) */
{ const src = extractFn(UI, 'function totals(){');
  for (const c of CASES) {
    const win = { smartCartState: { selectedCarrier: c.ship ? { price: c.ship } : null, discount: c.discount || 0 } };
    const fn = new Function('getCart', 'price', 'qty', 'selectedCarrier', 'window', 'skh', 'sellerId', src + '\nreturn totals;')(
      () => c.items, (x) => x.price, (x) => x.qty, () => win.smartCartState.selectedCarrier, win, {}, () => 's1');
    const t = fn(); const want = Math.max(0, goods(c) + c.ship - (c.discount || 0));
    ok(t.escrowFee === 0 && t.grandTotal === want, `24 totals goods ${goods(c)} + delivery ${c.ship} -> ${want}`, t); } }
/* no buyer 1.5% left in the buyer calculators */
ok(!/\*\s*0\.015/.test(extractFn(DC, 'function totalsFor(items) {') + extractFn(SC, 'function cartTotals(){') + extractFn(SC, 'window.smartCartCalculate = function(){') + extractFn(UI, 'function totals(){')),
   'no "* 0.015" buyer fee left in the buyer total calculators');

console.log('\n[B] the server contract the display must match (read-only; unchanged by this fix)');
{ const IDX = read('functions/index.js');
  const pay = extractFn(IDX, "exports.orderWalletPay = onCall({ region: REGION }, async (req) => {");
  ok(/const amt = moneyOf\(o\.amount\);/.test(pay) && /total \+= amt;/.test(pay), 'orderWalletPay charges the sum of order.amount (goods), nothing added', 'pattern');
  ok(/data\.expectedTotal != null && !sameMoney\(moneyOf\(data\.expectedTotal\), total\)/.test(pay), 'orderWalletPay refuses when the browser total differs (expectedTotal)', 'pattern');
  ok(!/0\.015/.test(pay), 'orderWalletPay has no 1.5% buyer fee', 'found');
  ok(/const platformFee = \(await paymentGate\('commission'\)\) \? Math\.round\(totalAmount \* 0\.05\) : 0;/.test(IDX), 'seller commission unchanged: 5% at release, only when the commission gate is on', 'pattern');
  ok(/const sellerEarned = Math\.max\(0, totalAmount - platformFee - carrierShare\);/.test(IDX), 'commission is deducted from the seller share, not added to the buyer', 'pattern');
  const wallet = extractFn(DC, 'window.skhPayCartFromWallet = async function () {');
  ok(/total \+= Number\(\(os\.exists\(\) && os\.data\(\)\.amount\) \|\| 0\)/.test(wallet) && /expectedTotal: total/.test(wallet), 'the browser submits expectedTotal = sum of order.amount (the same goods total it now displays)', 'pattern'); }

console.log(`\nM2-PRICE-1 PRICE DISPLAY: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
