/**
 * Personal data in Baton records, for Atlassian's personal data reporting API.
 * Baton stores who captured each entry (Atlassian account ID and display name) and the
 * last assignee that received a hand-off note. Pure functions; the Forge side is src/privacy.js.
 */
import { clip } from './parse.js';

const LISTS = ['decisions', 'deadEnds', 'nextSteps', 'questions'];
export const FORMER_USER = 'Former user';

/** Yields [actor, at] for every place a record names a person. */
function* actors(record) {
  if (record?.state?.by) yield [record.state.by, record.state.at];
  for (const name of LISTS) for (const item of record?.[name] ?? []) if (item?.by) yield [item.by, item.at];
  for (const entry of record?.activity ?? []) if (entry?.by) yield [entry.by, entry.at];
}

const usable = (id) => typeof id === 'string' && id.length > 0 && id !== 'unknown';

/**
 * Account IDs stored across records, each with the oldest time its data was retrieved
 * (what the reporting API calls updatedAt).
 */
export function collectAccounts(records, now = new Date()) {
  const oldest = new Map();
  const note = (id, at) => {
    if (!usable(id)) return;
    const time = at ?? now.toISOString();
    if (!oldest.has(id) || time < oldest.get(id)) oldest.set(id, time);
  };
  for (const record of records ?? []) {
    for (const [by, at] of actors(record)) note(by.accountId, by.seenAt ?? at);
    if (record?.lastAssigneeId) note(record.lastAssigneeId, record.lastAssigneeSeenAt ?? record.lastHandoffAt ?? record.updatedAt);
  }
  return [...oldest].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
}

/**
 * Applies the API's answer to one record: closed accounts are erased (the entry stays, credited
 * to "Former user"), updated accounts get their current display name.
 * `names` maps accountId -> current display name; a missing name leaves the entry for the next cycle.
 * Returns { record, changed }.
 */
export function applyAccountUpdates(record, updates, names = new Map(), now = new Date()) {
  const status = new Map((updates ?? []).map((u) => [u.accountId, u.status]));
  const r = JSON.parse(JSON.stringify(record));
  const at = now.toISOString();
  let changed = false;
  for (const [by] of actors(r)) {
    const s = status.get(by.accountId);
    if (s === 'closed') {
      delete by.accountId;
      delete by.seenAt;
      by.name = FORMER_USER;
      changed = true;
    } else if (s === 'updated' && names.get(by.accountId)) {
      by.name = clip(names.get(by.accountId), 80);
      by.seenAt = at;
      changed = true;
    }
  }
  const last = status.get(r.lastAssigneeId);
  if (last === 'closed') {
    r.lastAssigneeId = null;
    delete r.lastAssigneeSeenAt;
    changed = true;
  } else if (last === 'updated') {
    r.lastAssigneeSeenAt = at;
    changed = true;
  }
  return { record: r, changed };
}
