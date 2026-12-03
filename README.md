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

## See it

**Demo video (3 min):** https://youtu.be/EUzCubVI1no

| | |
|---|---|
| ![The hand-off brief on a work item](docs/screenshots/01-brief.jpg) | ![Captured from a comment, with the readiness gap](docs/screenshots/02-capture.jpg) |
| **The brief:** state, decisions and why, dead ends, next steps, questions | **Capture from a comment:** the panel refreshes itself and shows what is missing |
| ![Rovo asks before it writes](docs/screenshots/04-rovo-confirm.jpg) | ![Automatic hand-off note on reassignment](docs/screenshots/05-handoff-note.jpg) |
| **Rovo records a decision** only after you confirm it | **Reassign the work item** and the new owner gets a hand-off note |
| ![Hand-off board, riskiest first](docs/screenshots/06-board.jpg) | ![Claude Code reads the hand-off over MCP](docs/screenshots/07-claude-code-mcp.jpg) |
| **Hand-off board:** every work item ranked by readiness | **Claude Code over MCP** reads the brief, fixes the bug, writes back |

## How it works

```
 Jira comments ──┐                       ┌── Jira panel (UI Kit)
 Baton panel ────┤                       ├── Rovo agent + skill
 Rovo actions ───┼──► Baton record ──────┼── Rovo MCP server ──► Claude Code, Cursor, ...
 MCP tools ──────┘   (Forge KVS, per     └── Hand-off comment on reassignment
                      work item)
                          ▲
            Teamwork Graph: linked pull requests and deployments
```

- **Capture** from comments (English and Spanish markers), the panel, Rovo, or MCP. Every item keeps
  who recorded it and how: `Jacob`, `Jacob via Rovo`, or `Claude Code via MCP for Jacob`.
- **Readiness score**: current state (35), an open next step (25), decisions (20), failed attempts
  (10) and freshness (10). The panel tells you exactly what to add.
- **Connected work** comes from the Teamwork Graph API (curated queries for linked pull requests,
  deployments), so the brief shows the code and releases behind the work item.
- **Privacy**: reads run as the user, and cross-item search only returns work items the user can see.

## Modules

| Module | Key | Purpose |
|---|---|---|
| `jira:issueContext` | `baton-context` | Readiness and brief in the details sidebar of every work item |
| `jira:issuePanel` | `baton-panel` | Brief, readiness, capture form, MCP setup |
| `jira:projectPage` | `baton-board` | Project-wide hand-off readiness, riskiest first |
| `rovo:agent` | `baton-agent` | Conversational hand-offs |
| `rovo:skill` | `baton-handoff-writer` | Playbook for writing a hand-off |
| `rovo:mcp` | `baton-mcp` | Exposes the six actions as MCP tools |
| `action` × 6 | `baton-*` | Get brief, record decision, record failed attempt, update state, search, list |
| `trigger` × 2 | comment, assigned | Capture from comments; hand-off note on reassignment |
| `scheduledTrigger` | `baton-personal-data-report` | Weekly personal data report: erases closed accounts, refreshes renamed ones |

## Use it from Claude Code

```bash
claude mcp add --transport http baton https://mcp.atlassian.com/forge/<app-id>
```

A site admin enables the tools once (Atlassian Administration → Apps → Connected apps → Baton →
Tools). Then drop [`agent-skills/baton/SKILL.md`](agent-skills/baton/SKILL.md) into your agent's
skills so it reads the brief before coding, records dead ends as they happen, and updates the state
before the session ends.

### Try the coding-agent loop

[`examples/checkout-service`](examples/checkout-service) is the small repo used in the demo: EU card
payments fail after the 3-D Secure redirect (two tests fail). Create a work item with a hand-off
(for example `Tried: disabling 3DS for EU cards, failed because banks rejected the charges`), connect
Claude Code to Baton as above, and ask it to pick the work item up. It reads the brief first, avoids
the recorded dead ends, fixes the bug and writes back the state, a decision and next steps, credited
as *Claude Code via MCP for you*.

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
