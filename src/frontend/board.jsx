import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const LEVEL = {
  ready: { appearance: 'success', text: 'Ready' },
  partial: { appearance: 'moved', text: 'Needs a touch' },
  low: { appearance: 'removed', text: 'At risk' },
};

const stat = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  minWidth: '130px',
});

function Stat({ label, value, hint }) {
  return (
    <Box xcss={stat}>
      <Text size="small" color="color.text.subtle">
        {label}
      </Text>
      <Heading size="large">{String(value)}</Heading>
      {hint ? (
        <Text size="small" color="color.text.subtlest">
          {hint}
        </Text>
      ) : null}
    </Box>
  );
}

const HEAD = {
  cells: [
    { key: 'item', content: 'Work item', isSortable: true, width: 34 },
    { key: 'assignee', content: 'Assignee', isSortable: true, width: 14 },
    { key: 'score', content: 'Readiness', isSortable: true, width: 14 },
    { key: 'steps', content: 'Open steps', isSortable: true, width: 9 },
    { key: 'context', content: 'Decided / Failed', width: 11 },
    { key: 'updated', content: 'Updated', isSortable: true, width: 10 },
  ],
};

const NO_ROVO = "Rovo isn't available on this site, so the Baton agent can't open here.";

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    setError(null);
    try {
      const res = await invoke('board');
      if (res?.ok) setData(res.data);
      else setError(res?.error ?? 'Could not load the board.');
    } catch {
      setError('Baton could not reach its backend. Please retry.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error) {
    return (
      <SectionMessage appearance="error" title="Baton could not load">
        <Text>{error}</Text>
        <Button onClick={load}>Retry</Button>
      </SectionMessage>
    );
  }
  if (!data) return <Spinner label="Loading hand-offs" />;

  const { rows, summary, projectKey } = data;
  const ask = async () => {
    setNotice(null);
    try {
      if (!(await rovo.isEnabled())) {
        setNotice(NO_ROVO);
        return;
      }
      await rovo.open({
        type: 'forge',
        agentKey: 'baton-agent',
        agentName: 'Baton',
        prompt: `Which hand-offs in ${projectKey} are at risk, and what is missing in each?`,
      });
    } catch {
      setNotice(NO_ROVO);
    }
  };

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center">
        <Text color="color.text.subtle">
          Every work item with Baton context in {projectKey}, riskiest first. Fix the gaps before work changes hands.
        </Text>
        <Button appearance="primary" onClick={ask}>
          Ask Baton about this project
        </Button>
      </Inline>
      {notice ? (
        <SectionMessage appearance="information">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.150" shouldWrap>
        <Stat label="Tracked work items" value={summary.tracked} />
        <Stat label="Average readiness" value={`${summary.average}/100`} />
        <Stat label="At risk (open)" value={summary.atRisk} hint="Readiness below 50" />
        <Stat label="Stale state (open)" value={summary.stale} hint="Not updated in 7+ days" />
        <Stat label="Decisions recorded" value={summary.decisions} hint="With the reason why" />
        <Stat label="Dead ends logged" value={summary.deadEnds} hint="So nobody repeats them" />
      </Inline>

      {rows.length ? (
        <DynamicTable
          caption="Hand-off readiness"
          head={HEAD}
          defaultSortKey="score"
          defaultSortOrder="ASC"
          rowsPerPage={20}
          rows={rows.map((r) => {
            const level = LEVEL[r.level] ?? LEVEL.low;
            return {
              key: r.key,
              cells: [
                {
                  key: `${r.key} ${r.summary ?? ''}`,
                  content: (
                    <Stack space="space.025">
                      <Text>
                        <Link href={`/browse/${r.key}`}>
                          <Strong>{r.key}</Strong>
                        </Link>{' '}
                        {r.summary}
                      </Text>
                      {r.topGap && r.level !== 'ready' ? (
                        <Text size="small" color="color.text.subtlest">
                          {r.topGap}
                        </Text>
                      ) : null}
                    </Stack>
                  ),
                },
                { key: r.assignee ?? '', content: <Text>{r.assignee ?? 'Unassigned'}</Text> },
                {
                  key: r.score,
                  content: (
                    <Inline space="space.075" alignBlock="center">
                      <Lozenge appearance={level.appearance}>{level.text}</Lozenge>
                      <Text>{String(r.score)}</Text>
                    </Inline>
                  ),
                },
                { key: r.openNextSteps, content: <Text>{String(r.openNextSteps)}</Text> },
                { key: `${r.decisions}-${r.deadEnds}`, content: <Text>{`${r.decisions} / ${r.deadEnds}`}</Text> },
                { key: r.updatedAt ?? '', content: <Text>{r.updatedLabel}</Text> },
              ],
            };
          })}
        />
      ) : (
        <EmptyState
          header="No hand-offs yet"
          description='Start any line of a Jira comment with "Decision:", "Tried:", "Next:" or "State:" and Baton begins tracking that work item here.'
        />
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
