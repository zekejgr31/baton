/** Thin Jira REST helpers. Reads run as the user whenever a user is present. */
import api, { route } from '@forge/api';

const FIELDS = 'summary,status,assignee,project,issuetype';

function toMeta(json) {
  const f = json?.fields ?? {};
  return {
    id: json.id,
    key: json.key,
    summary: f.summary,
    status: f.status?.name,
    statusCategory: f.status?.statusCategory?.key,
    issueType: f.issuetype?.name,
    projectKey: f.project?.key,
    assignee: f.assignee ? { accountId: f.assignee.accountId, displayName: f.assignee.displayName } : null,
  };
}

/** Fetches the work item as the current user, which also proves they may see it. */
export async function getIssueAsUser(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Jira returned ${res.status} for ${issueKey}`);
  return toMeta(await res.json());
}

export async function getIssueAsApp(issueKey) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  return toMeta(await res.json());
}

export async function getMyself() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const me = await res.json();
    return { accountId: me.accountId, displayName: me.displayName };
  } catch {
    return null;
  }
}

/**
 * Display name for an account. Product events (for example a new comment)
 * only carry the accountId, so triggers look the name up here.
 */
export async function getUserNameAsApp(accountId) {
  if (!accountId) return null;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.displayName ?? null;
  } catch {
    return null;
  }
}

/** Posts a comment as the app (used for the automatic hand-off note). */
export async function addCommentAsApp(issueKey, adfBody) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfBody }),
  });
  if (!res.ok) throw new Error(`Could not comment on ${issueKey}: ${res.status} ${await res.text()}`);
  return res.json();
}

/**
 * Of the given keys, returns the work items the current user can see, as a Map key -> meta.
 * Used so cross-item search never leaks context from work items the user cannot open.
 */
export async function getVisibleIssues(issueKeys) {
  const visible = new Map();
  for (let i = 0; i < issueKeys.length; i += 100) {
    const batch = issueKeys.slice(i, i + 100);
    const jql = `key in (${batch.map((k) => `"${k}"`).join(',')})`;
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql, fields: FIELDS.split(','), maxResults: 100 }),
    });
    if (!res.ok) continue;
    const json = await res.json();
    (json.issues ?? []).forEach((issue) => visible.set(issue.key, toMeta(issue)));
  }
  return visible;
}

export async function getCommentAsApp(issueKey, commentId) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`, {
    headers: { Accept: 'application/json' },
  });
  return res.ok ? res.json() : null;
}
