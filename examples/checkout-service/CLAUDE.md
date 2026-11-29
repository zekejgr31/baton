# checkout-service

Card checkout for the storefront (charges, 3-D Secure, refunds). Work is tracked in Jira project
**PAY** on your Atlassian site.

- Run the tests with `npm test` (Node's built-in test runner, no dependencies).
- `src/` is production code. `test/fake-acquirer.js` behaves like our acquirer's real API.

## Hand-off context (Baton)

Before working on a PAY work item, read its hand-off with the Baton MCP tools and follow the
`baton` skill in `.claude/skills/baton/SKILL.md`: do not repeat what is listed as tried and failed,
record dead ends as soon as an approach fails, and update the state before you finish.
