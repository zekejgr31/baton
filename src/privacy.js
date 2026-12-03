/**
 * Weekly personal data report (scheduled trigger). Tells Atlassian which accounts Baton stores
 * data for, then erases closed accounts and refreshes renamed ones, as the Forge user privacy
 * guide requires. https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
 */
import api, { privacy, route } from '@forge/api';
import { applyAccountUpdates, collectAccounts } from './core/privacy.js';
import { listRecords, updateRecord } from './store.js';

async function currentName(accountId) {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
    if (!res.ok) return null;
    const user = await res.json();
    return user?.displayName ?? null;
  } catch {
    return null;
  }
}

export async function reportPersonalData() {
  const records = await listRecords({ limit: 10000 });
  const accounts = collectAccounts(records);
  if (!accounts.length) {
    console.log('Baton personal data report: no accounts stored');
    return;
  }
  const updates = await privacy.reportPersonalData(accounts);
  const names = new Map();
  for (const u of updates) if (u.status === 'updated') names.set(u.accountId, await currentName(u.accountId));
  const affected = new Set(updates.map((u) => u.accountId));
  let changedRecords = 0;
  for (const record of records) {
    if (!collectAccounts([record]).some((a) => affected.has(a.accountId))) continue;
    const { changed } = await updateRecord(record.issueKey, (current) => applyAccountUpdates(current, updates, names));
    if (changed) changedRecords += 1;
  }
  console.log(
    `Baton personal data report: ${accounts.length} accounts reported, ${updates.length} to update, ${changedRecords} records changed`,
  );
}
