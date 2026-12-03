/**
 * Event triggers (no user present, so everything here runs as the app):
 *  - comments: capture "Decision:", "Tried:", "Next:", "State:" and "Question:" lines
 *  - assignment: post a hand-off note for the new owner when there is context to pass on
 */
import { adfToText, parseItems } from './core/parse.js';
import { addItem, hasContent, makeActor } from './core/record.js';
import { HANDOFF_SIGNATURE, buildHandoffCommentAdf } from './core/render.js';
import { loadRecord, updateRecord } from './store.js';
import { addCommentAsApp, getCommentAsApp, getIssueAsApp, getUserNameAsApp } from './jira.js';

const HANDOFF_COOLDOWN_MS = 10 * 60 * 1000;

export async function onComment(event) {
  const issueKey = event?.issue?.key;
  let comment = event?.comment;
  if (!issueKey || !comment?.id) return;
  if (comment.author?.accountType === 'app') return;
  if (comment.body == null) comment = (await getCommentAsApp(issueKey, comment.id)) ?? comment;

  const text = adfToText(comment.body);
  if (!text || text.includes(HANDOFF_SIGNATURE)) return;
  const items = parseItems(text);
  if (!items.length) return;

  // Comment events carry only the author's accountId; look the name up so the
  // panel credits a person instead of "Someone".
  const authorId = comment.author?.accountId;
  const actor = makeActor({
    accountId: authorId,
    name: comment.author?.displayName ?? (await getUserNameAsApp(authorId)),
    source: 'comment',
  });
  await updateRecord(issueKey, (current) => {
    let record = current;
    let changed = false;
    for (const item of items) {
      const result = addItem(record, item.type, {
        text: item.text,
        why: item.why,
        sourceRef: `comment:${comment.id}:${item.line}`,
        by: actor,
      });
      record = result.record;
      changed = changed || result.added;
    }
    return { record, changed };
  });
  console.log(`Baton captured ${items.length} item(s) from a comment on ${issueKey}`);
}

export async function onAssigned(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  const [meta, record] = await Promise.all([getIssueAsApp(issueKey), loadRecord(issueKey)]);
  const assignee = meta?.assignee;
  if (!assignee || !hasContent(record)) return;
  if (record.lastAssigneeId === assignee.accountId) return;
  if (record.lastHandoffAt && Date.now() - new Date(record.lastHandoffAt).getTime() < HANDOFF_COOLDOWN_MS) return;

  await addCommentAsApp(issueKey, buildHandoffCommentAdf(record, meta, assignee));
  await updateRecord(issueKey, (current) => {
    const at = new Date().toISOString();
    const next = { ...current, lastAssigneeId: assignee.accountId, lastHandoffAt: at };
    next.activity = [
      {
        at,
        type: 'handoff',
        action: 'passed',
        by: makeActor({ source: 'handoff', accountId: assignee.accountId, name: assignee.displayName }),
      },
      ...current.activity,
    ].slice(0, 25);
    return { record: next, changed: true };
  });
  console.log(`Baton passed ${issueKey} to a new assignee`);
}
