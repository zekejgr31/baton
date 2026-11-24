/**
 * Teamwork Graph: connected work for a work item (pull requests, deployments,
 * designs and goals), using Atlassian's curated queries. Each lookup is
 * independent so one missing integration never blanks the whole brief.
 */
import api from '@forge/api';

const LOOKUPS = [
  {
    kind: 'Pull request',
    field: 'jiraWorkItemLinkedExternalPullRequests',
    fragment: '... on ExternalPullRequest { id displayName title url status displayId }',
    label: (n) => [n.displayId ? `#${n.displayId}` : null, n.title || n.displayName, n.status ? `(${n.status.toLowerCase()})` : null]
      .filter(Boolean)
      .join(' '),
  },
  {
    kind: 'Deployment',
    field: 'jiraWorkItemLinkedExternalDeployments',
    fragment: '... on ExternalDeployment { id displayName url }',
    label: (n) => n.displayName,
  },
  {
    kind: 'Design',
    field: 'jiraWorkItemLinkedExternalDesigns',
    fragment: '... on ExternalDesign { id displayName url }',
    label: (n) => n.displayName,
  },
  {
    kind: 'Goal',
    field: 'jiraWorkItemGoals',
    fragment: '... on AtlassianGoal { id displayName url }',
    label: (n) => n.displayName,
  },
];

export function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

async function runLookup(lookup, id) {
  const query = `query baton_${lookup.field}($id: ID!) {
    ${lookup.field}(id: $id, first: 10) { edges { node { ${lookup.fragment} } } }
  }`;
  const res = await api.asUser().requestTeamworkGraph(query, { id });
  const json = await res.json();
  if (json?.errors?.length) {
    console.warn(`Teamwork Graph ${lookup.field}: ${json.errors.map((e) => e.message).join('; ')}`);
    return [];
  }
  const edges = json?.data?.[lookup.field]?.edges ?? [];
  return edges
    .map((e) => e?.node)
    .filter((n) => n?.url)
    .map((n) => ({ kind: lookup.kind, label: lookup.label(n) || n.url, url: n.url }));
}

/** Returns [{ kind, label, url }] or [] when Teamwork Graph is unavailable. */
export async function connectedWork(cloudId, issueId) {
  if (!cloudId || !issueId) return [];
  const id = workItemAri(cloudId, issueId);
  const results = await Promise.allSettled(LOOKUPS.map((l) => runLookup(l, id)));
  return results.flatMap((r) => {
    if (r.status === 'fulfilled') return r.value;
    console.warn(`Teamwork Graph lookup failed: ${r.reason?.message ?? r.reason}`);
    return [];
  });
}
