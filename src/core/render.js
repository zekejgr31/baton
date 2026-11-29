/**
 * Renders a Baton record as a handoff brief (Markdown for Rovo and MCP clients)
 * and as an Atlassian Document Format comment for automatic hand-offs.
 */
import { counts, readiness, upgradeRecord } from './record.js';

export const HANDOFF_SIGNATURE = 'Baton handoff';

const SOURCE_LABEL = {
  comment: 'comment',
  panel: 'Baton panel',
  rovo: 'Rovo',
  mcp: 'MCP',
  handoff: 'handoff',
};

const LEVEL_LABEL = {
  ready: 'ready to hand off',
  partial: 'needs a touch',
  low: 'not hand-off ready',
};

export function levelLabel(level) {
  return LEVEL_LABEL[level] ?? level;
}

/** "Jacob", "Jacob via Rovo", or "Claude Code via MCP for Jacob": agents never hide the human. */
export function actorLabel(by) {
  if (!by) return 'Someone';
  if (by.source === 'rovo') return `${by.name || 'Someone'} via Rovo`;
  if (by.agent) {
    const via = SOURCE_LABEL[by.source] ?? by.source ?? 'Baton';
    return `${by.agent} via ${via}${by.name ? ` for ${by.name}` : ''}`;
  }
  return by.name || 'Someone';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Text without a closing period, so "Keep Stripe." + ". Why:" never doubles the dot. */
export const bare = (t) => String(t ?? '').trim().replace(/[.;,]+$/, '');

export function relativeTime(iso, now = new Date()) {
  if (!iso) return '';
  const then = new Date(iso);
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return `${MONTHS[then.getUTCMonth()]} ${then.getUTCDate()}${
    then.getUTCFullYear() === now.getUTCFullYear() ? '' : `, ${then.getUTCFullYear()}`
  }`;
}

function credit(item, now) {
  const when = relativeTime(item.at, now);
  return `_(${actorLabel(item.by)}${when ? ` · ${when}` : ''})_`;
}

/**
 * meta: { key, summary, status, assignee: { displayName } } (all optional).
 * connected: [{ label, url, kind }] from Teamwork Graph (optional).
 */
export function renderBriefMarkdown(input, meta = {}, connected = [], now = new Date()) {
  const record = upgradeRecord(input);
  const key = meta.key ?? record.issueKey;
  const score = readiness(record, now);
  const lines = [];
  lines.push(`# Handoff brief: ${key}${meta.summary ? ` · ${meta.summary}` : ''}`);
  const facts = [];
  if (meta.status) facts.push(`**Status:** ${meta.status}`);
  facts.push(`**Assignee:** ${meta.assignee?.displayName ?? 'Unassigned'}`);
  facts.push(`**Readiness:** ${score.score}/100 (${levelLabel(score.level)})`);
  lines.push(facts.join(' · '), '');

  lines.push('## Current state');
  lines.push(record.state?.text ? `${record.state.text} ${credit(record.state, now)}` : '_Not written yet._', '');

  if (record.decisions.length) {
    lines.push(`## Decisions (${record.decisions.length})`);
    record.decisions.forEach((d, i) => {
      lines.push(`${i + 1}. **${bare(d.text)}**${d.why ? `. Why: ${d.why}` : ''} ${credit(d, now)}`);
    });
    lines.push('');
  }

  if (record.deadEnds.length) {
    lines.push(`## Tried and failed: do not repeat (${record.deadEnds.length})`);
    record.deadEnds.forEach((d) => {
      lines.push(`- **${bare(d.text)}**${d.why ? `. Why it failed: ${d.why}` : ''} ${credit(d, now)}`);
    });
    lines.push('');
  }

  const open = record.nextSteps.filter((s) => !s.done);
  const done = record.nextSteps.filter((s) => s.done);
  if (record.nextSteps.length) {
    lines.push(`## Next steps (${open.length} open)`);
    open.forEach((s) => lines.push(`- [ ] ${s.text} ${credit(s, now)}`));
    done.slice(-5).forEach((s) => lines.push(`- [x] ${s.text}`));
    lines.push('');
  }

  const questions = record.questions.filter((q) => !q.resolved);
  if (questions.length) {
    lines.push(`## Open questions (${questions.length})`);
    questions.forEach((q) => lines.push(`- ${q.text} ${credit(q, now)}`));
    lines.push('');
  }

  if (connected.length) {
    lines.push('## Connected work (Teamwork Graph)');
    connected.slice(0, 12).forEach((c) => lines.push(`- ${c.kind ? `${c.kind}: ` : ''}[${c.label}](${c.url})`));
    lines.push('');
  }

  if (score.tips.length && score.level !== 'ready') {
    lines.push('## Gaps in this handoff');
    score.tips.forEach((t) => lines.push(`- ${t}`));
    lines.push('');
  }

  const c = counts(record);
  const total = c.decisions + c.deadEnds + record.nextSteps.length + record.questions.length + (record.state ? 1 : 0);
  lines.push(`_Baton brief from ${total} captured item${total === 1 ? '' : 's'}, last updated ${relativeTime(record.updatedAt, now) || 'never'}._`);
  return lines.join('\n');
}

/* ---------- ADF (Atlassian Document Format) for the automatic hand-off comment ---------- */

const text = (value, marks) => {
  const node = { type: 'text', text: String(value) };
  if (marks) node.marks = marks;
  return node;
};
const strong = (value) => text(value, [{ type: 'strong' }]);
const paragraph = (...content) => ({ type: 'paragraph', content: content.filter((n) => n && n.text !== '') });
const heading = (value) => ({ type: 'heading', attrs: { level: 4 }, content: [text(value)] });
const bulletList = (items) => ({
  type: 'bulletList',
  content: items.map((content) => ({ type: 'listItem', content: [paragraph(...content)] })),
});

/** Comment posted when a work item changes hands. Never starts lines with capture markers. */
export function buildHandoffCommentAdf(input, meta = {}, newAssignee = null, now = new Date()) {
  const record = upgradeRecord(input);
  const score = readiness(record, now);
  const content = [];
  const intro = [text(`🏃 ${HANDOFF_SIGNATURE} for `)];
  if (newAssignee?.accountId) {
    intro.push({ type: 'mention', attrs: { id: newAssignee.accountId, text: `@${newAssignee.displayName ?? 'you'}` } });
  } else {
    intro.push(text('the new owner'));
  }
  intro.push(text(`. Readiness ${score.score}/100 (${levelLabel(score.level)}). Here is what you need to know:`));
  content.push(paragraph(...intro));

  if (record.state?.text) {
    content.push(heading('Where it stands'));
    content.push(paragraph(text(record.state.text), text(` (${actorLabel(record.state.by)}, ${relativeTime(record.state.at, now)})`)));
  }
  if (record.decisions.length) {
    content.push(heading('Already decided'));
    content.push(
      bulletList(
        record.decisions.slice(-4).map((d) => [strong(bare(d.text)), ...(d.why ? [text(`. Why: ${d.why}`)] : [])]),
      ),
    );
  }
  if (record.deadEnds.length) {
    content.push(heading('Already tried, please do not repeat'));
    content.push(
      bulletList(
        record.deadEnds.slice(-4).map((d) => [strong(bare(d.text)), ...(d.why ? [text(`. It failed because ${d.why}`)] : [])]),
      ),
    );
  }
  const open = record.nextSteps.filter((s) => !s.done);
  if (open.length) {
    content.push(heading('Suggested next steps'));
    content.push(bulletList(open.slice(0, 5).map((s) => [text(s.text)])));
  }
  const questions = record.questions.filter((q) => !q.resolved);
  if (questions.length) {
    content.push(heading('Still open'));
    content.push(bulletList(questions.slice(0, 4).map((q) => [text(q.text)])));
  }
  content.push(
    paragraph(text('Open the Baton panel or ask the Baton agent in Rovo for the full brief. Coding agents can read it over MCP.')),
  );
  return { type: 'doc', version: 1, content };
}
