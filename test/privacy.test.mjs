import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addItem, emptyRecord } from '../src/core/record.js';
import { applyAccountUpdates, collectAccounts, FORMER_USER } from '../src/core/privacy.js';

const T1 = new Date('2026-11-20T10:00:00Z');
const T2 = new Date('2026-11-25T10:00:00Z');

function sample() {
  let r = emptyRecord('PAY-1', T1);
  r = addItem(r, 'decision', { text: 'Keep Stripe', by: { accountId: 'acc-ana', name: 'Ana', source: 'comment' } }, T1).record;
  r = addItem(r, 'deadEnd', { text: 'PayPal fallback', by: { accountId: 'acc-bo', name: 'Bo', source: 'mcp', agent: 'Claude Code' } }, T2).record;
  r = addItem(r, 'nextStep', { text: 'Retry with idempotency key', by: { accountId: 'acc-ana', name: 'Ana' } }, T2).record;
  r.lastAssigneeId = 'acc-cy';
  r.lastHandoffAt = T2.toISOString();
  return r;
}

test('collects every stored account once, with the oldest retrieval time', () => {
  const accounts = collectAccounts([sample()]);
  const byId = Object.fromEntries(accounts.map((a) => [a.accountId, a.updatedAt]));
  assert.deepEqual(Object.keys(byId).sort(), ['acc-ana', 'acc-bo', 'acc-cy']);
  assert.equal(byId['acc-ana'], T1.toISOString());
  assert.equal(byId['acc-bo'], T2.toISOString());
  assert.equal(byId['acc-cy'], T2.toISOString());
});

test('never reports the "unknown" account', () => {
  const r = emptyRecord('PAY-2', T1);
  const withUnknown = addItem(r, 'decision', { text: 'x', by: { accountId: 'unknown', name: 'Someone' } }, T1).record;
  assert.deepEqual(collectAccounts([withUnknown]), []);
});

test('erases closed accounts but keeps the entry', () => {
  const { record, changed } = applyAccountUpdates(sample(), [{ accountId: 'acc-ana', status: 'closed' }]);
  assert.equal(changed, true);
  assert.equal(record.decisions[0].by.accountId, undefined);
  assert.equal(record.decisions[0].by.name, FORMER_USER);
  assert.equal(record.decisions[0].text, 'Keep Stripe');
  assert.ok(record.activity.every((e) => e.by.accountId !== 'acc-ana'));
  assert.ok(!collectAccounts([record]).some((a) => a.accountId === 'acc-ana'));
  assert.equal(record.deadEnds[0].by.name, 'Bo');
});

test('refreshes renamed accounts and stops reporting the old date', () => {
  const now = new Date('2026-12-02T00:00:00Z');
  const names = new Map([['acc-bo', 'Bo Renamed']]);
  const { record, changed } = applyAccountUpdates(sample(), [{ accountId: 'acc-bo', status: 'updated' }], names, now);
  assert.equal(changed, true);
  assert.equal(record.deadEnds[0].by.name, 'Bo Renamed');
  assert.equal(record.deadEnds[0].by.agent, 'Claude Code');
  const bo = collectAccounts([record]).find((a) => a.accountId === 'acc-bo');
  assert.equal(bo.updatedAt, now.toISOString());
});

test('leaves an updated account for the next cycle when its name could not be read', () => {
  const { record, changed } = applyAccountUpdates(sample(), [{ accountId: 'acc-bo', status: 'updated' }], new Map());
  assert.equal(changed, false);
  assert.equal(record.deadEnds[0].by.name, 'Bo');
});

test('clears the last assignee when that account is closed', () => {
  const { record } = applyAccountUpdates(sample(), [{ accountId: 'acc-cy', status: 'closed' }]);
  assert.equal(record.lastAssigneeId, null);
});
