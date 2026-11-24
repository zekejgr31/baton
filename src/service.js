/** Operations shared by the Jira panel, the Rovo agent and the MCP tools. */
import { getAppContext } from '@forge/api';
import {
  addItem,
  counts,
  hasContent,
  makeActor,
  normalizeIssueKey,
  readiness,
  removeItem,
  searchRecord,
  splitList,
  toggleItem,
} from './core/record.js';
import { actorLabel, levelLabel, relativeTime, renderBriefMarkdown } from './core/render.js';
import { listRecords, loadRecord, updateRecord } from './store.js';
import { getIssueAsUser, getMyself, getVisibleIssues } from './jira.js';
import { connectedWork } from './graph.js';

export class BatonError extends Error {}

export function mcpUrl() {
  try {
    const ari = getAppContext()?.appAri;
    const raw = String(ari?.appId ?? ari ?? '');
    const id = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
    return id ? `https://mcp.atlassian.com/forge/${id}` : null;
  } catch {
    return null;
  }
}

/** Resolves and permission-checks a work item for the current user. */
export async function requireVisibleIssue(input) {
  const issueKey = normalizeIssueKey(input);
  if (!issueKey) throw new BatonError(`"${input ?? ''}" is not a work item key. Use a key like KAN-7.`);
  const meta = await getIssueAsUser(issueKey);
  if (!meta) throw new BatonError(`Work item ${issueKey} does not exist or you do not have permission to view it.`);
  return meta;
}

/** Who is writing: the signed-in user, plus the agent acting for them if any. */
export async function resolveActor({ source, agent, accountId } = {}) {
  const me = await getMyself();
  return makeActor({
    accountId: me?.accountId ?? accountId,
    name: me?.displayName,
    agent,
    source,
  });
}

function view(meta, record, connected) {
  return {
    issueKey: meta.key,
    meta,
    record,
    connected,
    readiness: readiness(record),
    markdown: renderBriefMarkdown(record, meta, connected),
    mcpUrl: mcpUrl(),
  };
}

export async function getBrief({ issueKey, cloudId, withGraph = true }) {
  const meta = await requireVisibleIssue(issueKey);
  const [record, connected] = await Promise.all([
    loadRecord(meta.key),
    withGraph ? connectedWork(cloudId, meta.id).catch(() => []) : Promise.resolve([]),
  ]);
  return view(meta, record, connected);
}

export async function capture({ issueKey, type, text, why, actor, sourceRef }) {
  const meta = await requireVisibleIssue(issueKey);
  const { record, extra } = await updateRecord(meta.key, (current) => {
    const result = addItem(current, type, { text, why, by: actor, sourceRef });
    return { ...result, changed: result.added };
  });
  return { ...view(meta, record, []), added: Boolean(extra?.added) };
}

/** Sets state and appends next steps / questions in one write (used by agents). */
export async function updateState({ issueKey, state, nextSteps, openQuestions, actor }) {
  const meta = await requireVisibleIssue(issueKey);
  const steps = splitList(nextSteps);
  const questions = splitList(openQuestions);
  if (!state && !steps.length && !questions.length) {
    throw new BatonError('Nothing to update: provide a current state, next steps or open questions.');
  }
  const { record } = await updateRecord(meta.key, (current) => {
    let next = current;
    let changed = false;
    const apply = (type, value) => {
      const result = addItem(next, type, { text: value, by: actor });
      next = result.record;
      changed = changed || result.added;
    };
    if (state) apply('state', state);
    steps.forEach((s) => apply('nextStep', s));
    questions.forEach((q) => apply('question', q));
    return { record: next, changed };
  });
  return view(meta, record, []);
}

export async function toggle({ issueKey, type, id, actor }) {
  const meta = await requireVisibleIssue(issueKey);
  const { record } = await updateRecord(meta.key, (current) => toggleItem(current, type, id, actor));
  return view(meta, record, []);
}

export async function remove({ issueKey, type, id, actor }) {
  const meta = await requireVisibleIssue(issueKey);
  const { record } = await updateRecord(meta.key, (current) => removeItem(current, type, id, actor));
  return view(meta, record, []);
}

/** Records the current user can see, optionally limited to a project. */
async function visibleRecords(projectKey) {
  const records = (await listRecords({ projectKey, limit: 300 })).filter(hasContent);
  if (!records.length) return [];
  const visible = await getVisibleIssues(records.map((r) => r.issueKey));
  return records.filter((r) => visible.has(r.issueKey)).map((r) => ({ record: r, meta: visible.get(r.issueKey) }));
}

export async function searchDecisions({ query, projectKey }) {
  const q = String(query ?? '').trim();
  if (q.length < 2) throw new BatonError('Give me a word or phrase to search for, for example "PayPal".');
  const hits = [];
  for (const { record, meta } of await visibleRecords(projectKey)) {
    searchRecord(record, q).forEach((hit) => hits.push({ ...hit, meta }));
  }
  if (!hits.length) {
    return `No recorded decisions or failed attempts match "${q}"${projectKey ? ` in ${projectKey}` : ''}. If this was decided somewhere, record it so the next person finds it.`;
  }
  const lines = [`Found ${hits.length} match${hits.length === 1 ? '' : 'es'} for "${q}":`, ''];
  hits.slice(0, 25).forEach(({ kind, item, meta }) => {
    const label = kind === 'decision' ? 'Decision' : 'Tried and failed';
    const why = item.why ? ` Why${kind === 'deadEnd' ? ' it failed' : ''}: ${item.why}.` : '';
    lines.push(`- **${meta.key}** (${meta.summary}) · ${label}: **${item.text}**.${why} _(${actorLabel(item.by)}, ${relativeTime(item.at)})_`);
  });
  return lines.join('\n');
}

/** Data for the project-level hand-off board: every work item with Baton context, riskiest first. */
export async function projectBoard({ projectKey }) {
  const key = String(projectKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new BatonError('Open this page from a Jira project.');
  const now = new Date();
  const rows = (await visibleRecords(key)).map(({ record, meta }) => {
    const score = readiness(record, now);
    const c = counts(record);
    const stateAgeDays = record.state?.at ? Math.floor((now - new Date(record.state.at)) / 86_400_000) : null;
    return {
      key: meta.key,
      summary: meta.summary,
      status: meta.status,
      statusCategory: meta.statusCategory,
      assignee: meta.assignee?.displayName ?? null,
      score: score.score,
      level: score.level,
      topGap: score.tips[0] ?? null,
      ...c,
      stateAgeDays,
      updatedAt: record.updatedAt,
      updatedLabel: relativeTime(record.updatedAt, now),
    };
  });
  rows.sort((a, b) => a.score - b.score);
  const open = rows.filter((r) => r.statusCategory !== 'done');
  return {
    projectKey: key,
    rows,
    summary: {
      tracked: rows.length,
      atRisk: open.filter((r) => r.level === 'low').length,
      stale: open.filter((r) => r.stateAgeDays !== null && r.stateAgeDays > 7).length,
      average: rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0,
      deadEnds: rows.reduce((s, r) => s + r.deadEnds, 0),
      decisions: rows.reduce((s, r) => s + r.decisions, 0),
    },
  };
}

export async function listHandoffs({ projectKey }) {
  const key = String(projectKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new BatonError('Give me a project key, for example KAN.');
  const rows = (await visibleRecords(key)).map(({ record, meta }) => ({ record, meta, score: readiness(record) }));
  if (!rows.length) return `No work items in ${key} have Baton context yet. Write "Decision:", "Tried:", "Next:" or "State:" in any comment to start.`;
  rows.sort((a, b) => a.score.score - b.score.score);
  const lines = [
    `Hand-off readiness for ${key} (lowest first):`,
    '',
    '| Work item | Assignee | Readiness | Open steps | Last update |',
    '|---|---|---|---|---|',
  ];
  rows.slice(0, 30).forEach(({ record, meta, score }) => {
    const c = counts(record);
    lines.push(
      `| ${meta.key} ${meta.summary ?? ''} | ${meta.assignee?.displayName ?? 'Unassigned'} | ${score.score} (${levelLabel(score.level)}) | ${c.openNextSteps} | ${relativeTime(record.updatedAt)} |`,
    );
  });
  return lines.join('\n');
}
