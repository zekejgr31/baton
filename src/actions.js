/**
 * Rovo actions. The same actions are exposed to Rovo agents and, through the
 * rovo:mcp module, to any MCP client such as Claude Code or Cursor.
 * Actions always return text: agents read it, people see it in chat.
 */
import { readiness } from './core/record.js';
import { levelLabel } from './core/render.js';
import { BatonError, capture, getBrief, listHandoffs, resolveActor, searchDecisions, updateState } from './service.js';

function issueKeyFrom(payload) {
  return payload?.issueKey || payload?.context?.jira?.issueKey || payload?.context?.jira?.issue?.key;
}

function cloudIdFrom(payload, ctx) {
  return payload?.context?.cloudId ?? ctx?.cloudId;
}

/** Agents identify themselves with recordedBy ("Claude Code"); Rovo calls leave it empty. */
async function actorFor(payload, ctx) {
  const recordedBy = String(payload?.recordedBy ?? '').trim();
  const external = recordedBy && !/^rovo\b/i.test(recordedBy);
  return resolveActor({
    source: external ? 'mcp' : 'rovo',
    agent: recordedBy || 'Rovo',
    accountId: ctx?.principal?.accountId ?? ctx?.accountId,
  });
}

function safe(handler) {
  return async (payload = {}, ctx = {}) => {
    try {
      return await handler(payload, ctx);
    } catch (error) {
      if (error instanceof BatonError) return `Baton could not do that: ${error.message}`;
      console.error('Baton action failed', error);
      return 'Baton hit an unexpected error. Please try again in a moment.';
    }
  };
}

function summary(view, what) {
  const score = readiness(view.record);
  return `${what} on ${view.issueKey}. Hand-off readiness is now ${score.score}/100 (${levelLabel(score.level)}).${
    score.tips[0] ? ` Biggest gap: ${score.tips[0]}` : ''
  }`;
}

export const getHandoff = safe(async (payload, ctx) => {
  const brief = await getBrief({ issueKey: issueKeyFrom(payload), cloudId: cloudIdFrom(payload, ctx) });
  return brief.markdown;
});

export const recordDecision = safe(async (payload, ctx) => {
  if (!payload.decision) throw new BatonError('Tell me the decision to record.');
  const view = await capture({
    issueKey: issueKeyFrom(payload),
    type: 'decision',
    text: payload.decision,
    why: payload.why,
    actor: await actorFor(payload, ctx),
  });
  return view.added ? summary(view, 'Decision recorded') : `That decision was already recorded on ${view.issueKey}.`;
});

export const recordDeadEnd = safe(async (payload, ctx) => {
  if (!payload.attempt) throw new BatonError('Tell me what was tried.');
  const view = await capture({
    issueKey: issueKeyFrom(payload),
    type: 'deadEnd',
    text: payload.attempt,
    why: payload.whyItFailed,
    actor: await actorFor(payload, ctx),
  });
  return view.added ? summary(view, 'Failed attempt recorded') : `That attempt was already recorded on ${view.issueKey}.`;
});

export const updateHandoffState = safe(async (payload, ctx) => {
  const view = await updateState({
    issueKey: issueKeyFrom(payload),
    state: payload.currentState,
    nextSteps: payload.nextSteps,
    openQuestions: payload.openQuestions,
    actor: await actorFor(payload, ctx),
  });
  return summary(view, 'Handoff updated');
});

export const searchHandoffDecisions = safe(async (payload) =>
  searchDecisions({ query: payload.query, projectKey: payload.projectKey || payload?.context?.jira?.projectKey }),
);

export const listProjectHandoffs = safe(async (payload) =>
  listHandoffs({ projectKey: payload.projectKey || payload?.context?.jira?.projectKey }),
);
