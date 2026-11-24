---
name: baton-handoff-writer
description: Write or refresh the hand-off for a Jira work item so the next owner, a person or an AI agent, can continue without asking anyone. Use when someone is about to reassign work, go on leave, end a work session, or asks for a handoff or a status summary.
allowed-tools: baton-get-handoff baton-update-state
---

# Writing a Baton hand-off

A good hand-off lets someone pick the work up cold. It answers five questions: where does it stand,
what is already decided and why, what was tried and failed, what is the next concrete step, and what
is still unknown.

## Steps

1. Call `baton-get-handoff` for the work item. Read the readiness score and the "Gaps in this
   handoff" section.
2. If the current state or the next step is missing, ask the user at most two short questions to
   fill those gaps. Do not ask about anything already recorded.
3. Call `baton-update-state` once with:
   - `currentState`: one or two sentences, facts only ("Root cause narrowed to the EU acquirer;
     fix not started").
   - `nextSteps`: one per line, each starting with a verb and small enough to finish in a day.
   - `openQuestions`: only real unknowns, one per line.
4. Reply with the new readiness score and a short summary of what the next owner will see.

## Rules

- Never invent decisions, attempts or owners. Use the user's own words.
- Decisions and failed attempts are recorded with their own actions, not inside the state.
- Keep it short. A hand-off that takes more than a minute to read will not be read.
