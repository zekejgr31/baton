/**
 * The Baton record: everything someone (or some agent) needs to pick up a work item.
 * Pure functions only; persistence lives in src/store.js.
 */
import { clip } from './parse.js';

export const ITEM_TYPES = ['decision', 'deadEnd', 'nextStep', 'question'];
export const ALL_TYPES = ['state', ...ITEM_TYPES];

const LIST = {
  decision: 'decisions',
  deadEnd: 'deadEnds',
  nextStep: 'nextSteps',
  question: 'questions',
};

const LIMITS = { decision: 60, deadEnd: 60, nextStep: 40, question: 40 };
const ACTIVITY_LIMIT = 25;

export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;

export function normalizeIssueKey(value) {
  const key = String(value ?? '')
    .trim()
    .toUpperCase();
  return ISSUE_KEY_RE.test(key) ? key : null;
}

export function listName(type) {
  const name = LIST[type];
  if (!name) throw new Error(`Unknown item type: ${type}`);
  return name;
}

export function emptyRecord(issueKey, now = new Date()) {
  const at = now.toISOString();
  return {
    v: 1,
    issueKey,
    state: null,
    decisions: [],
    deadEnds: [],
    nextSteps: [],
    questions: [],
    activity: [],
    lastAssigneeId: null,
    createdAt: at,
    updatedAt: at,
  };
}

/** Fills in missing fields so records written by older versions keep working. */
export function upgradeRecord(record, issueKey) {
  const base = emptyRecord(issueKey ?? record?.issueKey);
  if (!record || typeof record !== 'object') return base;
  return {
    ...base,
    ...record,
    decisions: Array.isArray(record.decisions) ? record.decisions : [],
    deadEnds: Array.isArray(record.deadEnds) ? record.deadEnds : [],
    nextSteps: Array.isArray(record.nextSteps) ? record.nextSteps : [],
    questions: Array.isArray(record.questions) ? record.questions : [],
    activity: Array.isArray(record.activity) ? record.activity : [],
  };
}

export function hasContent(record) {
  return Boolean(
    record?.state?.text ||
      record?.decisions?.length ||
      record?.deadEnds?.length ||
      record?.nextSteps?.length ||
      record?.questions?.length,
  );
}

export function counts(record) {
  return {
    decisions: record.decisions.length,
    deadEnds: record.deadEnds.length,
    openNextSteps: record.nextSteps.filter((s) => !s.done).length,
    openQuestions: record.questions.filter((q) => !q.resolved).length,
  };
}

let sequence = 0;
export function makeId(now = new Date()) {
  sequence = (sequence + 1) % 1296;
  return `${now.getTime().toString(36)}${sequence.toString(36).padStart(2, '0')}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

/** Actor: who captured an item. Agents are named explicitly ("Claude Code"). */
export function makeActor({ accountId, name, agent, source } = {}) {
  const actor = { source: source ?? 'panel' };
  if (accountId) actor.accountId = String(accountId);
  if (name) actor.name = clip(name, 80);
  if (agent) actor.agent = clip(agent, 60);
  return actor;
}

const fold = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

function withActivity(record, entry) {
  record.activity = [entry, ...record.activity].slice(0, ACTIVITY_LIMIT);
  record.updatedAt = entry.at;
  return record;
}

function copy(record) {
  return JSON.parse(JSON.stringify(upgradeRecord(record)));
}

/**
 * Adds an item (or sets the state). Idempotent: the same sourceRef, or the same
 * text for the same type, is never stored twice.
 * Returns { record, added, item }.
 */
export function addItem(record, type, input, now = new Date()) {
  const r = copy(record);
  const at = now.toISOString();
  const by = makeActor(input?.by);
  const text = clip(input?.text);
  if (!text) return { record: r, added: false, item: null };

  if (type === 'state') {
    if (r.state && fold(r.state.text) === fold(text)) return { record: r, added: false, item: r.state };
    r.state = { text: clip(text, 2000), by, at, ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}) };
    withActivity(r, { at, type, action: 'set', by, text: clip(text, 140) });
    return { record: r, added: true, item: r.state };
  }

  const list = r[listName(type)];
  const duplicate = list.find(
    (i) => (input.sourceRef && i.sourceRef === input.sourceRef) || fold(i.text) === fold(text),
  );
  if (duplicate) return { record: r, added: false, item: duplicate };

  const item = { id: makeId(now), text, by, at };
  if (input.why) item.why = clip(input.why);
  if (input.sourceRef) item.sourceRef = input.sourceRef;
  if (type === 'nextStep') item.done = false;
  if (type === 'question') item.resolved = false;
  list.push(item);
  if (list.length > LIMITS[type]) list.splice(0, list.length - LIMITS[type]);
  withActivity(r, { at, type, action: 'added', by, text: clip(text, 140) });
  return { record: r, added: true, item };
}

/** Flips done (next steps) or resolved (questions). */
export function toggleItem(record, type, id, by, now = new Date()) {
  const r = copy(record);
  const item = r[listName(type)].find((i) => i.id === id);
  if (!item) return { record: r, changed: false };
  const at = now.toISOString();
  if (type === 'nextStep') item.done = !item.done;
  else if (type === 'question') item.resolved = !item.resolved;
  else return { record: r, changed: false };
  item.closedAt = item.done || item.resolved ? at : undefined;
  withActivity(r, {
    at,
    type,
    action: item.done || item.resolved ? 'closed' : 'reopened',
    by: makeActor(by),
    text: clip(item.text, 140),
  });
  return { record: r, changed: true };
}

export function removeItem(record, type, id, by, now = new Date()) {
  const r = copy(record);
  if (type === 'state') {
    if (!r.state) return { record: r, changed: false };
    r.state = null;
  } else {
    const list = r[listName(type)];
    const index = list.findIndex((i) => i.id === id);
    if (index < 0) return { record: r, changed: false };
    list.splice(index, 1);
  }
  withActivity(r, { at: now.toISOString(), type, action: 'removed', by: makeActor(by) });
  return { record: r, changed: true };
}

/** Accepts "a; b" or one step per line, as agents and Rovo tend to send lists. */
export function splitList(value) {
  if (Array.isArray(value)) return value.map((v) => clip(v)).filter(Boolean);
  return String(value ?? '')
    .split(/\r?\n|;|•/)
    .map((s) => clip(s.replace(/^\s*(?:[-*]|\d+[.)]|\[ ?\])\s*/, '')))
    .filter(Boolean);
}

const DAY = 86_400_000;
const ageInDays = (iso, now) => (iso ? (now.getTime() - new Date(iso).getTime()) / DAY : Infinity);

/**
 * Hand-off readiness: can someone (or an agent) pick this up cold?
 * Returns { score 0-100, level: ready|partial|low, tips[] }.
 */
export function readiness(record, now = new Date()) {
  const r = upgradeRecord(record);
  let score = 0;
  const tips = [];
  if (r.state?.text) {
    const age = ageInDays(r.state.at, now);
    if (age <= 7) score += 35;
    else {
      score += 20;
      tips.push(`The current state is ${Math.floor(age)} days old. Refresh it.`);
    }
  } else {
    tips.push('Write the current state, for example "State: blocked on the EU acquirer".');
  }
  if (r.nextSteps.some((s) => !s.done)) score += 25;
  else tips.push('Add at least one next step, for example "Next: retry with an idempotency key".');
  if (r.decisions.length) score += 20;
  else tips.push('Record key decisions and why, for example "Decision: keep Stripe because…".');
  if (r.deadEnds.length) score += 10;
  else tips.push('Record what was tried and failed so nobody repeats it: "Tried: … because …".');
  if (hasContent(r) && ageInDays(r.updatedAt, now) <= 3) score += 10;
  const level = score >= 80 ? 'ready' : score >= 50 ? 'partial' : 'low';
  return { score, level, tips };
}

/** Case-insensitive keyword match over decisions and dead ends (all words must match). */
export function searchRecord(record, query) {
  const words = fold(query)
    .split(' ')
    .filter((w) => w.length > 1);
  const hit = (item) => {
    const haystack = fold(`${item.text} ${item.why ?? ''}`);
    return words.every((w) => haystack.includes(w));
  };
  if (!words.length) return [];
  const r = upgradeRecord(record);
  return [
    ...r.decisions.filter(hit).map((item) => ({ kind: 'decision', item })),
    ...r.deadEnds.filter(hit).map((item) => ({ kind: 'deadEnd', item })),
  ];
}
