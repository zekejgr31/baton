/** Persistence for Baton records in the Forge Key-Value Store (one record per work item). */
import { kvs, WhereConditions } from '@forge/kvs';
import { emptyRecord, upgradeRecord } from './core/record.js';

const PREFIX = 'issue:';
const keyFor = (issueKey) => `${PREFIX}${issueKey}`;

export async function loadRecord(issueKey) {
  const stored = await kvs.get(keyFor(issueKey));
  return stored ? upgradeRecord(stored, issueKey) : emptyRecord(issueKey);
}

export async function saveRecord(record) {
  await kvs.set(keyFor(record.issueKey), record);
  return record;
}

/**
 * Read-modify-write with a short retry, so a comment trigger and a panel edit
 * landing at the same moment do not silently drop each other's changes.
 * `mutate(record)` returns { record, changed }.
 */
export async function updateRecord(issueKey, mutate) {
  let last;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await loadRecord(issueKey);
    const result = mutate(current);
    if (!result?.changed) return { record: result?.record ?? current, changed: false, extra: result };
    const stamp = current.updatedAt;
    const latest = await kvs.get(keyFor(issueKey));
    if (latest && latest.updatedAt !== stamp && attempt < 2) {
      last = result;
      continue; // someone else wrote in between: re-apply on top of their version
    }
    await saveRecord(result.record);
    return { record: result.record, changed: true, extra: result };
  }
  await saveRecord(last.record);
  return { record: last.record, changed: true, extra: last };
}

/** Lists records, optionally for one project (keys look like issue:KAN-7). */
export async function listRecords({ projectKey, limit = 100 } = {}) {
  const prefix = projectKey ? `${PREFIX}${projectKey.toUpperCase()}-` : PREFIX;
  const records = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(Math.min(100, limit - records.length));
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    page.results.forEach((r) => records.push(upgradeRecord(r.value, r.key.slice(PREFIX.length))));
    cursor = page.nextCursor;
  } while (cursor && records.length < limit);
  return records;
}
