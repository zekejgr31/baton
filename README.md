# Baton: hand-offs for humans and AI agents

> AI can think. Knowing what to do takes context.

Work changes hands all the time: reassignments, vacations, on-call rotations, contractors, and now AI
coding agents that start every session from zero. The context needed to continue is scattered across
comments, pages, pull requests and people's heads: **what was decided and why, what was already tried
and failed, where things stand, and what comes next.** When that context is lost, teams relitigate
decisions and repeat dead ends.

**Baton** is a Forge app that keeps a living hand-off for every Jira work item and makes it available
everywhere work happens:

| Where | What you get |
|---|---|
| **Jira work item panel** | The brief, a hand-off readiness score (0 to 100) and what is missing |
| **Hand-off board** (project page) | Every tracked work item, riskiest first, with stale states and gaps |
| **Any Jira comment** | Zero-friction capture: start a line with `Decision:`, `Tried:`, `Next:`, `State:` or `Question:` |
| **Reassignment** | An automatic hand-off note for the new owner, with what is decided, what not to repeat and what is next |
| **Rovo** | The *Baton* agent answers "what do I need to know before picking this up?" and records new context |
| **MCP** | Claude Code, Cursor or any MCP client reads the brief before coding and records decisions and dead ends |

## How it works

```
 Jira comments ──┐                       ┌── Jira panel (UI Kit)
 Baton panel ────┤                       ├── Rovo agent + skill
 Rovo actions ───┼──► Baton record ──────┼── Rovo MCP server ──► Claude Code, Cursor, ...
 MCP tools ──────┘   (Forge KVS, per     └── Hand-off comment on reassignment
                      work item)
                          ▲
            Teamwork Graph: linked pull requests, deployments, designs and goals
```

- **Capture** from comments (English and Spanish markers), the panel, Rovo, or MCP. Every item keeps
  who recorded it and how: `Jacob`, `Jacob via Rovo`, or `Claude Code via MCP for Jacob`.
- **Readiness score**: current state (35), an open next step (25), decisions (20), failed attempts
  (10) and freshness (10). The panel tells you exactly what to add.
- **Connected work** comes from the Teamwork Graph API (curated queries for linked pull requests,
  deployments, designs and goals), so the brief shows the code and goals behind the work item.
- **Privacy**: reads run as the user, and cross-item search only returns work items the user can see.

## Modules

| Module | Key | Purpose |
|---|---|---|
| `jira:issuePanel` | `baton-panel` | Brief, readiness, capture form, MCP setup |
| `jira:projectPage` | `baton-board` | Project-wide hand-off readiness, riskiest first |
| `rovo:agent` | `baton-agent` | Conversational hand-offs |
| `rovo:skill` | `baton-handoff-writer` | Playbook for writing a hand-off |
| `rovo:mcp` | `baton-mcp` | Exposes the six actions as MCP tools |
| `action` × 6 | `baton-*` | Get brief, record decision, record failed attempt, update state, search, list |
| `trigger` × 2 | comment, assigned | Capture from comments; hand-off note on reassignment |

## Use it from Claude Code

```bash
claude mcp add --transport http baton https://mcp.atlassian.com/forge/<app-id>
```

A site admin enables the tools once (Atlassian Administration → Apps → Connected apps → Baton →
Tools). Then drop [`agent-skills/baton/SKILL.md`](agent-skills/baton/SKILL.md) into your agent's
skills so it reads the brief before coding, records dead ends as they happen, and updates the state
before the session ends.

## Develop

```bash
npm install
npm test          # unit tests for parsing, records, readiness and rendering
forge deploy
forge install --demo-site
```

Pure logic lives in `src/core/` (no Forge imports) and is covered by tests in `test/`.

## License

MIT
