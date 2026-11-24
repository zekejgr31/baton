/**
 * Baton capture syntax.
 *
 * Any line of a Jira comment that starts with a marker becomes a structured
 * handoff item, so teams capture context without leaving the conversation:
 *
 *   Decision: keep Stripe as the only processor because the PayPal fallback doubled failures
 *   Tried: disabling 3DS for EU cards, failed because banks rejected 40% of charges
 *   Next: add a retry with an idempotency key
 *   State: root cause narrowed to the EU acquirer
 *   Question: does the acquirer support network tokens?
 *
 * Markers work in English and Spanish, with or without bullets or bold.
 * This module is pure (no Forge imports) so it can be unit tested locally.
 */

const MARKERS = [
  {
    type: 'decision',
    words: 'decisi[oó]n(?:es)?|decided|we decided|decidimos|acordamos|acordado',
  },
  {
    type: 'deadEnd',
    words:
      "dead[ -]?ends?|tried|failed|didn[’']?t work|did not work|intentamos|intent[eé]|no funcion[oó]|fall[oó]|descartado",
  },
  {
    type: 'nextStep',
    words: 'next(?: steps?)?|to ?do|siguientes? pasos?|siguiente|pendiente',
  },
  {
    type: 'state',
    words: '(?:current )?(?:state|status)|estado(?: actual)?',
  },
  {
    type: 'question',
    words: '(?:open )?questions?|preguntas?(?: abiertas?)?|dudas?',
  },
];

const COMPILED = MARKERS.map(({ type, words }) => ({
  type,
  // Optional markdown emphasis around the marker: "**Decision:** x", "**Decision**: x".
  re: new RegExp(`^[*_]{0,2}(?:${words})[*_]{0,2}\\s*[:：][*_]{0,2}\\s*(.+)$`, 'iu'),
}));

const BULLET = /^\s*(?:[-*•▪◦]|\d+[.)])\s+/u;
const WHY_SPLIT = /\s+(?:because|porque|ya que|debido a que)\s+/iu;
const WHY_LABEL = /\s*(?:[,;—–-]\s*)?(?:why|reason|por ?qu[eé]|raz[oó]n)\s*[:：]\s*/iu;
const TRAILING_FAILED =
  /[\s,;—–-]+(?:but\s+|pero\s+)?(?:it\s+)?(?:failed|didn[’']?t work|did not work|no funcion[oó]|fall[oó])\s*$/iu;

export const MAX_TEXT = 1000;

export function clip(value, max = MAX_TEXT) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Splits "what because why" into its two halves. */
export function splitWhy(body) {
  const text = String(body ?? '').trim();
  const labelled = text.split(WHY_LABEL);
  if (labelled.length > 1 && labelled[0].trim() && labelled.slice(1).join(' ').trim()) {
    return { text: labelled[0].trim(), why: labelled.slice(1).join(' ').trim() };
  }
  const match = WHY_SPLIT.exec(text);
  if (match && match.index > 0) {
    const what = text.slice(0, match.index).trim();
    const why = text.slice(match.index + match[0].length).trim();
    if (what && why) return { text: what, why };
  }
  return { text, why: undefined };
}

function cleanAttempt(text) {
  return text.replace(TRAILING_FAILED, '').trim() || text;
}

/**
 * Returns the structured items found in a block of plain text.
 * Each item: { type, text, why?, line }.
 */
export function parseItems(input) {
  const items = [];
  const lines = String(input ?? '').split(/\r?\n/);
  lines.forEach((raw, line) => {
    const candidate = raw.replace(BULLET, '').trim();
    if (!candidate) return;
    for (const marker of COMPILED) {
      const match = candidate.match(marker.re);
      if (!match) continue;
      const body = match[1].trim();
      if (!body) break;
      if (marker.type === 'decision' || marker.type === 'deadEnd') {
        const { text, why } = splitWhy(body);
        const what = marker.type === 'deadEnd' ? cleanAttempt(text) : text;
        items.push({ type: marker.type, text: clip(what), why: why ? clip(why) : undefined, line });
      } else {
        items.push({ type: marker.type, text: clip(body), line });
      }
      break;
    }
  });
  return items;
}

const BLOCK_NODES = new Set([
  'paragraph',
  'heading',
  'listItem',
  'codeBlock',
  'blockquote',
  'rule',
  'tableRow',
  'panel',
  'decisionItem',
  'taskItem',
]);

/** Converts Atlassian Document Format (or a plain string) to plain text, one block per line. */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    switch (n.type) {
      case 'text':
        out.push(n.text ?? '');
        break;
      case 'hardBreak':
        out.push('\n');
        break;
      case 'mention':
        out.push(n.attrs?.text ?? '@someone');
        break;
      case 'emoji':
        out.push(n.attrs?.text ?? n.attrs?.shortName ?? '');
        break;
      case 'inlineCard':
      case 'blockCard':
      case 'embedCard':
        out.push(n.attrs?.url ?? '');
        break;
      default:
        (n.content ?? []).forEach(walk);
    }
    if (BLOCK_NODES.has(n.type)) out.push('\n');
  };
  walk(node);
  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
