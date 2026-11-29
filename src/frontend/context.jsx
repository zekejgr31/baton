import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, Lozenge, ProgressBar, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { relativeTime } from '../core/render.js';
import { useIssueRefresh } from './refresh.js';

// The issue panel only shows on work items where someone adds it, so this compact
// summary lives in the details sidebar (jira:issueContext) and appears on every work item.

const LEVEL = {
  ready: { appearance: 'success', text: 'Ready to hand off' },
  partial: { appearance: 'moved', text: 'Needs a touch' },
  low: { appearance: 'removed', text: 'Not hand-off ready' },
};
const AGENT = { type: 'forge', agentKey: 'baton-agent', agentName: 'Baton' };
const NO_ROVO = "Rovo isn't available on this site, so the Baton agent can't open here.";

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function App() {
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await invoke('load');
      if (res?.ok) {
        setView(res.data);
        setError(null);
      } else setError(res?.error ?? 'Could not load the hand-off.');
    } catch {
      setError('Baton could not reach its backend. Please retry.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useIssueRefresh(load);

  if (error && !view) {
    return (
      <Stack space="space.100">
        <Text color="color.text.subtle">{error}</Text>
        <Button spacing="compact" onClick={load}>
          Retry
        </Button>
      </Stack>
    );
  }
  if (!view) return <Spinner label="Loading the hand-off" />;

  const { record, readiness, issueKey } = view;
  const level = LEVEL[readiness.level] ?? LEVEL.low;
  const openSteps = record.nextSteps.filter((s) => !s.done).length;
  const questions = record.questions.filter((q) => !q.resolved).length;
  const empty = !record.state && !record.decisions.length && !record.deadEnds.length && !record.nextSteps.length && !questions;
  const counts = [
    plural(record.decisions.length, 'decision'),
    plural(record.deadEnds.length, 'dead end'),
    plural(openSteps, 'open step'),
    questions ? plural(questions, 'question') : null,
  ].filter(Boolean);

  const ask = async () => {
    setNotice(null);
    try {
      if (!(await rovo.isEnabled())) return setNotice(NO_ROVO);
      await rovo.open({ ...AGENT, prompt: `What do I need to know before picking up ${issueKey}?` });
    } catch {
      setNotice(NO_ROVO);
    }
  };

  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={level.appearance} isBold>
          {level.text}
        </Lozenge>
        <Text>{`${readiness.score}/100`}</Text>
      </Inline>
      <ProgressBar value={readiness.score / 100} appearance={readiness.level === 'ready' ? 'success' : 'default'} ariaLabel="Hand-off readiness" />
      {empty ? (
        <Text size="small" color="color.text.subtle">
          No hand-off yet. Start a comment line with Decision:, Tried:, Next: or State: and Baton files it.
        </Text>
      ) : (
        <Stack space="space.050">
          {record.state ? (
            <Text size="small">{`State: ${clip(record.state.text, 140)}`}</Text>
          ) : null}
          <Text size="small" color="color.text.subtle">
            {`${counts.join(' · ')}${record.updatedAt ? ` · updated ${relativeTime(record.updatedAt)}` : ''}`}
          </Text>
          {readiness.tips?.length && readiness.level !== 'ready' ? (
            <Text size="small" color="color.text.subtlest">{`To fix: ${readiness.tips[0]}`}</Text>
          ) : null}
        </Stack>
      )}
      {notice ? (
        <SectionMessage appearance="information">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}
      <Inline space="space.100">
        <Button spacing="compact" appearance="primary" onClick={ask}>
          Ask Baton
        </Button>
      </Inline>
      <Text size="small" color="color.text.subtlest">
        Full brief: Apps button above the description, Baton handoff.
      </Text>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
