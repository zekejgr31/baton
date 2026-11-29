import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCheckout } from '../src/checkout.js';
import { createFakeAcquirer, createOrders } from './fake-acquirer.js';

const setup = () => {
  const acquirer = createFakeAcquirer();
  const orders = createOrders({
    o1: { total: 4200, currency: 'usd' },
    o2: { total: 8900, currency: 'eur' },
  });
  return { acquirer, orders, checkout: createCheckout({ acquirer, orders }) };
};

test('US card is charged right away', async () => {
  const { checkout, orders } = setup();
  const res = await checkout.startCheckout({ orderId: 'o1', card: { country: 'US' }, returnUrl: '/checkout/return' });
  assert.equal(res.next, 'done');
  assert.equal(orders.rows.get('o1').status, 'paid');
});

test('EU card is sent to 3-D Secure', async () => {
  const { checkout, orders } = setup();
  const res = await checkout.startCheckout({ orderId: 'o2', card: { country: 'DE' }, returnUrl: '/checkout/return' });
  assert.equal(res.next, 'redirect');
  assert.equal(orders.rows.get('o2').status, 'awaiting_3ds');
});

test('EU card is paid after the customer approves 3-D Secure (PAY-1)', async () => {
  const { checkout, orders, acquirer } = setup();
  const card = { country: 'DE' };
  const start = await checkout.startCheckout({ orderId: 'o2', card, returnUrl: '/checkout/return' });
  const authenticationId = acquirer.approve3ds(start.url);
  const res = await checkout.completeCheckout({ orderId: 'o2', card, authenticationId });
  assert.equal(res.next, 'done', `expected the payment to succeed, got ${res.declineCode}`);
  assert.equal(orders.rows.get('o2').status, 'paid');
});

test('the customer is charged once, even if they reload the return page', async () => {
  const { checkout, acquirer } = setup();
  const card = { country: 'DE' };
  const start = await checkout.startCheckout({ orderId: 'o2', card, returnUrl: '/checkout/return' });
  const authenticationId = acquirer.approve3ds(start.url);
  await checkout.completeCheckout({ orderId: 'o2', card, authenticationId });
  await checkout.completeCheckout({ orderId: 'o2', card, authenticationId });
  const paid = [...acquirer.charges.values()].filter((c) => c.status === 'succeeded');
  assert.equal(paid.length, 1);
});
