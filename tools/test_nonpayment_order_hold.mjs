#!/usr/bin/env node
/** Non-payment checkout: orders stay unpaid; payment code cannot fake success. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  PASS ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? ' → ' + extra : '')); }
};

const orders = read('js/app/04-orders-escrow.js');
ok('create statuses are unpaid-only',
  orders.includes("CREATE_STATUSES: ['payment_pending', 'pending', 'pending_choice', 'new_order', 'awaiting_payment']")
  && !/CREATE_STATUSES:[^;]*completed/.test(orders));
ok('shipping blocked until paymentVerified',
  orders.includes("if (order.paymentVerified !== true) return 'Oda haijalipiwa bado"));

const checkout = read('js/app/02-checkout.js');
ok('processPayment requires server checkout', checkout.includes('skhServerPaymentsCheckout'));
ok('processPayment does not set paymentVerified true locally', !/paymentVerified\s*[:=]\s*true/.test(checkout));
ok('missing backend throws instead of success',
  /Backend ya malipo \(pesapalCheckout\) haipatikani/.test(checkout));

const cart = read('js/app/43-delivery-choice.js');
ok('cart order create is payment_pending', cart.includes("status: 'payment_pending'") && cart.includes("paymentStatus: 'pending'"));
ok('cart create does not mark paid', !/paymentVerified\s*:\s*true/.test(cart.split('window.confirmSmartCartOrder')[1].slice(0, 8000)));
ok('hold-without-payment helper exists', cart.includes('skhHoldCartOrderWithoutPayment') && cart.includes('__skhHoldOrderUnpaid'));
ok('hold path does not open checkout modal',
  /if \(window\.__skhHoldOrderUnpaid\) \{[\s\S]*?return;[\s\S]*?checkoutModal/.test(cart));
ok('hold message does not claim paid',
  /inasubiri malipo/i.test(cart) && !/imeLipwa|imepokelewa na kushikiliwa/.test(cart.match(/skhHoldCartOrderWithoutPayment[\s\S]{0,1800}/)?.[0] || ''));

const ui = read('js/app/23-smart-cart.js');
ok('cart offers hold without paying', ui.includes('skhHoldCartOrderWithoutPayment') && ui.includes('lipa baadaye'));

console.log(`\nNON-PAYMENT ORDER HOLD: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
