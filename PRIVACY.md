# Baton privacy policy

_Last updated: December 2, 2026_

Baton is a Forge app for Jira. This policy explains what data it handles.

## What Baton stores

For each Jira work item where someone captures hand-off context, Baton stores one record containing:

- the text people (or AI agents acting for them) choose to capture: current state, decisions and
  their reasons, failed attempts and why they failed, next steps and open questions;
- for each entry, the Atlassian account ID and display name of who captured it, how it was captured
  (comment, panel, Rovo or MCP), the name of the AI agent if one recorded it, and a timestamp;
- the account ID of the last assignee that received an automatic hand-off note.

## Where it is stored

All data is stored in Forge hosted storage on Atlassian's infrastructure, in your Atlassian site's
installation. Baton does not send data to any server outside Atlassian: the app declares no external
egress and runs entirely on Atlassian (Forge).

## How it is used

Only to show the hand-off brief in Jira, answer questions in Rovo, serve the Baton MCP tools, and post
the hand-off comment when a work item is reassigned. Reads run as the current user, and cross-item
search only returns work items that user is allowed to see. Baton does not sell, share or analyze
your data for any other purpose, and does not use it to train models.

## Retention and deletion

Records stay until someone removes the entries in the Baton panel or the app is uninstalled. When the
app is uninstalled, Forge hosted storage for the installation is deleted according to Atlassian's
hosted storage data lifecycle.

## Closed accounts and name changes

Once a week Baton reports the Atlassian account IDs it stores to Atlassian's personal data reporting
API, as Atlassian requires. When Atlassian answers that an account was closed, Baton removes that
account ID and name from every entry; the entry stays, credited to "Former user". When a person
changes their name, Baton updates it.

## Contact

Questions or deletion requests: open an issue in the Baton repository or contact the app partner
listed on the Atlassian Marketplace listing.
