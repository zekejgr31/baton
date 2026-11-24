/** Backend for the Jira work item panel. */
import Resolver from '@forge/resolver';
import { ALL_TYPES, ITEM_TYPES } from './core/record.js';
import { BatonError, capture, getBrief, projectBoard, remove, resolveActor, toggle } from './service.js';

const resolver = new Resolver();

const issueKeyOf = (context) => context?.extension?.issue?.key;

function guard(handler) {
  return async ({ payload = {}, context }) => {
    try {
      return { ok: true, data: await handler(payload, context) };
    } catch (error) {
      if (!(error instanceof BatonError)) console.error('Baton panel error', error);
      return { ok: false, error: error instanceof BatonError ? error.message : 'Something went wrong. Please retry.' };
    }
  };
}

resolver.define(
  'load',
  guard(async (_payload, context) => getBrief({ issueKey: issueKeyOf(context), cloudId: context?.cloudId })),
);

resolver.define(
  'add',
  guard(async (payload, context) => {
    if (!ALL_TYPES.includes(payload.type)) throw new BatonError('Pick what kind of context this is.');
    if (!String(payload.text ?? '').trim()) throw new BatonError('Write something to add.');
    return capture({
      issueKey: issueKeyOf(context),
      type: payload.type,
      text: payload.text,
      why: payload.why,
      actor: await resolveActor({ source: 'panel', accountId: context?.accountId }),
    });
  }),
);

resolver.define(
  'toggle',
  guard(async (payload, context) => {
    if (!['nextStep', 'question'].includes(payload.type)) throw new BatonError('Only next steps and questions can be closed.');
    return toggle({
      issueKey: issueKeyOf(context),
      type: payload.type,
      id: payload.id,
      actor: await resolveActor({ source: 'panel', accountId: context?.accountId }),
    });
  }),
);

resolver.define(
  'remove',
  guard(async (payload, context) => {
    if (!(payload.type === 'state' || ITEM_TYPES.includes(payload.type))) throw new BatonError('Unknown item.');
    return remove({
      issueKey: issueKeyOf(context),
      type: payload.type,
      id: payload.id,
      actor: await resolveActor({ source: 'panel', accountId: context?.accountId }),
    });
  }),
);

resolver.define(
  'board',
  guard(async (_payload, context) => projectBoard({ projectKey: context?.extension?.project?.key })),
);

export const handler = resolver.getDefinitions();
