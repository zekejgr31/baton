---
name: baton
description: Read and write Jira hand-off context through the Baton MCP server. Use before starting work on a Jira work item, whenever you make a non-obvious decision or an approach fails, and before ending a work session.
---

# Baton for coding agents

Baton keeps the hand-off context of every Jira work item: current state, decisions and why, what was
tried and failed, next steps and open questions. Your teammates read the same brief in Jira and Rovo.
Treat it as the shared memory of the work.

Setup (once): `claude mcp add --transport http baton https://mcp.atlassian.com/forge/<app-id>`
and ask a site admin to enable Baton's tools for external clients.

## When the user asks you to work on a work item (for example "fix KAN-7")

1. **Before touching code**, call `baton-get-handoff` with the key.
   - Read "Tried and failed" carefully. Do not repeat those approaches. If you have new evidence that
     one should be retried, say so explicitly and explain why.
   - Respect the recorded decisions. If you think one is wrong, tell the user instead of silently
     working around it.
2. **When you make a non-obvious decision**, call `baton-record-decision` with `decision`, `why` and
   `recordedBy` set to your name (for example "Claude Code").
3. **As soon as an approach fails**, call `baton-record-dead-end` with `attempt`, `whyItFailed`
   (include the error, failing test or metric) and `recordedBy`.
4. **Before you finish or the session ends**, call `baton-update-state` with `currentState`,
   `nextSteps` (one per line) and `openQuestions`, plus `recordedBy`.

## Other tools

- `baton-search-decisions`: check whether something was already decided or tried, across a project.
- `baton-list-handoffs`: hand-off readiness of every work item in a project, lowest first.

Keep entries short and factual. Your entries are shown to people as "Claude Code via MCP for <user>".
