import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseItems, splitWhy, adfToText } from '../src/core/parse.js';
import {
  addItem,
  emptyRecord,
  normalizeIssueKey,
  readiness,
  removeItem,
  searchRecord,
  splitList,
  toggleItem,
} from '../src/core/record.js';
import { buildHandoffCommentAdf, renderBriefMarkdown, relativeTime } from '../src/core/render.js';

const NOW = new Date('2026-11-24T18:00:00Z');

test('parses English markers with reasons', () => {
  const items = parseItems(
    [
      'Decision: keep Stripe as the only processor because the PayPal fallback doubled failures',
      '- Tried: disabling 3DS for EU cards, failed because banks rejected 40% of charges',
      'Next: add a retry with an idempotency key',
      'State: root cause narrowed to the EU acquirer',
      'Question: does the acquirer support network tokens?',
    ].join('\n'),
  );
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], {
    type: 'decision',
    text: 'keep Stripe as the only processor',
    why: 'the PayPal fallback doubled failures',
    line: 0,
  });
  assert.equal(items[1].type, 'deadEnd');
  assert.equal(items[1].text, 'disabling 3DS for EU cards');
  assert.equal(items[1].why, 'banks rejected 40% of charges');
  assert.equal(items[2].type, 'nextStep');
  assert.equal(items[3].type, 'state');
  assert.equal(items[4].type, 'question');
});

test('parses Spanish markers, bold markers and explicit why labels', () => {
  const items = parseItems(
    [
      '**Decisión:** usar Stripe porque es más estable',
      'No funcionó: reiniciar el webhook',
      'Estado: bloqueado por el adquirente',
      'Pregunta: ¿soporta tokens de red?',
      '**Decision**: drop the PayPal fallback, why: it doubles failures',
      '1. Siguiente paso: hablar con el banco',
    ].join('\n'),
  );
  assert.deepEqual(
    items.map((i) => i.type),
    ['decision', 'deadEnd', 'state', 'question', 'decision', 'nextStep'],
  );
  assert.equal(items[0].text, 'usar Stripe');
  assert.equal(items[0].why, 'es más estable');
  assert.equal(items[4].text, 'drop the PayPal fallback');
  assert.equal(items[4].why, 'it doubles failures');
  assert.equal(items[5].text, 'hablar con el banco');
});

test('ignores ordinary prose', () => {
  assert.deepEqual(parseItems('Next-gen checkout is cool\nWe discussed the status of the release\nDecision pending'), []);
  assert.deepEqual(parseItems(''), []);
  assert.deepEqual(parseItems('Decision:   '), []);
});

test('splitWhy leaves text without a reason intact', () => {
  assert.deepEqual(splitWhy('use idempotency keys'), { text: 'use idempotency keys', why: undefined });
});

test('adfToText flattens paragraphs, lists, marks and mentions', () => {
  const adf = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'mention', attrs: { id: '1', text: '@Ana' } },
          { type: 'text', text: ' see below' },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Decision: ship on Friday', marks: [{ type: 'strong' }] }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Next: write the release notes' }] }],
          },
        ],
      },
    ],
  };
  const text = adfToText(adf);
  assert.match(text, /^@Ana see below/);
  const items = parseItems(text);
  assert.deepEqual(
    items.map((i) => [i.type, i.text]),
    [
      ['decision', 'ship on Friday'],
      ['nextStep', 'write the release notes'],
    ],
  );
});

test('records are idempotent per source and per text', () => {
  let r = emptyRecord('KAN-7', NOW);
  const by = { name: 'Jacob', source: 'comment' };
  ({ record: r } = addItem(r, 'decision', { text: 'Keep Stripe', sourceRef: 'comment:1:0', by }, NOW));
  let result = addItem(r, 'decision', { text: 'Something else', sourceRef: 'comment:1:0', by }, NOW);
  assert.equal(result.added, false);
  result = addItem(r, 'decision', { text: '  keep   STRIPE ', by }, NOW);
  assert.equal(result.added, false);
  result = addItem(r, 'deadEnd', { text: 'Disable 3DS', why: 'banks reject it', by: { agent: 'Claude Code', source: 'mcp' } }, NOW);
  assert.equal(result.added, true);
  assert.equal(result.record.deadEnds[0].by.agent, 'Claude Code');
  assert.equal(result.record.activity.length, 2);
});

test('next steps toggle and items can be removed', () => {
  let { record } = addItem(emptyRecord('KAN-7', NOW), 'nextStep', { text: 'Write tests' }, NOW);
  const id = record.nextSteps[0].id;
  ({ record } = toggleItem(record, 'nextStep', id, { name: 'Ana' }, NOW));
  assert.equal(record.nextSteps[0].done, true);
  ({ record } = removeItem(record, 'nextStep', id, { name: 'Ana' }, NOW));
  assert.equal(record.nextSteps.length, 0);
});

test('readiness rewards a complete, fresh handoff', () => {
  const empty = readiness(emptyRecord('KAN-7', NOW), NOW);
  assert.equal(empty.score, 0);
  assert.equal(empty.level, 'low');
  assert.equal(empty.tips.length, 4);

  let r = emptyRecord('KAN-7', NOW);
  for (const [type, text] of [
    ['state', 'Blocked on the acquirer'],
    ['nextStep', 'Call the bank'],
    ['decision', 'Keep Stripe'],
    ['deadEnd', 'Disable 3DS'],
  ]) {
    ({ record: r } = addItem(r, type, { text }, NOW));
  }
  const full = readiness(r, NOW);
  assert.equal(full.score, 100);
  assert.equal(full.level, 'ready');

  const later = readiness(r, new Date('2026-12-10T18:00:00Z'));
  assert.equal(later.level, 'partial');
  assert.match(later.tips[0], /days old/);
});

test('helpers: issue keys, lists, search', () => {
  assert.equal(normalizeIssueKey(' kan-7 '), 'KAN-7');
  assert.equal(normalizeIssueKey('not a key'), null);
  assert.deepEqual(splitList('a; b\n- c\n\n[ ] d'), ['a', 'b', 'c', 'd']);
  let r = emptyRecord('KAN-7', NOW);
  ({ record: r } = addItem(r, 'decision', { text: 'Keep Stripe', why: 'PayPal fallback doubled failures' }, NOW));
  ({ record: r } = addItem(r, 'deadEnd', { text: 'Retry PayPal on timeout' }, NOW));
  assert.deepEqual(
    searchRecord(r, 'paypal').map((h) => h.kind),
    ['decision', 'deadEnd'],
  );
  assert.deepEqual(searchRecord(r, 'paypal doubled').map((h) => h.kind), ['decision']);
});

test('brief markdown has every section an incoming owner needs', () => {
  let r = emptyRecord('KAN-7', NOW);
  ({ record: r } = addItem(r, 'state', { text: 'Blocked on the acquirer', by: { name: 'Jacob' } }, NOW));
  ({ record: r } = addItem(r, 'decision', { text: 'Keep Stripe', why: 'fewer failures', by: { name: 'Jacob' } }, NOW));
  ({ record: r } = addItem(r, 'deadEnd', { text: 'Disable 3DS', why: 'banks reject it', by: { agent: 'Claude Code', source: 'mcp' } }, NOW));
  ({ record: r } = addItem(r, 'nextStep', { text: 'Call the bank' }, NOW));
  const md = renderBriefMarkdown(r, { key: 'KAN-7', summary: 'Checkout fails', status: 'In Progress' }, [], NOW);
  assert.match(md, /^# Handoff brief: KAN-7 · Checkout fails/);
  assert.match(md, /## Current state\nBlocked on the acquirer/);
  assert.match(md, /## Tried and failed: do not repeat \(1\)/);
  assert.match(md, /Claude Code via MCP/);
  assert.match(md, /- \[ \] Call the bank/);
  assert.match(md, /Readiness:\*\* 100\/100/);
});

test('hand-off comment is valid ADF and never re-captured by the parser', () => {
  let r = emptyRecord('KAN-7', NOW);
  ({ record: r } = addItem(r, 'state', { text: 'Blocked on the acquirer' }, NOW));
  ({ record: r } = addItem(r, 'decision', { text: 'Keep Stripe', why: 'fewer failures' }, NOW));
  ({ record: r } = addItem(r, 'deadEnd', { text: 'Disable 3DS', why: 'banks reject it' }, NOW));
  ({ record: r } = addItem(r, 'nextStep', { text: 'Call the bank' }, NOW));
  ({ record: r } = addItem(r, 'question', { text: 'Network tokens?' }, NOW));
  const adf = buildHandoffCommentAdf(r, { key: 'KAN-7' }, { accountId: 'abc', displayName: 'Ana' }, NOW);
  assert.equal(adf.type, 'doc');
  const walk = (n) => {
    if (n.type === 'text') assert.ok(n.text.length > 0, 'empty text node');
    if (n.type === 'paragraph') assert.ok(Array.isArray(n.content));
    (n.content ?? []).forEach(walk);
  };
  walk(adf);
  assert.ok(JSON.stringify(adf).includes('"type":"mention"'));
  assert.deepEqual(parseItems(adfToText(adf)), []);
});

test('relative time', () => {
  assert.equal(relativeTime('2026-11-24T17:59:30Z', NOW), 'just now');
  assert.equal(relativeTime('2026-11-24T15:00:00Z', NOW), '3 h ago');
  assert.equal(relativeTime('2026-11-22T18:00:00Z', NOW), '2 days ago');
  assert.equal(relativeTime('2026-10-01T18:00:00Z', NOW), 'Oct 1');
});

test('a decision that already ends with a period is not followed by a double period', async () => {
  const { bare } = await import('../src/core/render.js');
  assert.equal(bare('Keep Stripe as the only processor.'), 'Keep Stripe as the only processor');
  assert.equal(bare('  no punctuation '), 'no punctuation');
});
