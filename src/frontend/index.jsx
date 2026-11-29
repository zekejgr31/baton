import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Checkbox,
  CodeBlock,
  EmptyState,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { actorLabel, relativeTime } from '../core/render.js';
import { useIssueRefresh } from './refresh.js';

const AGENT = { type: 'forge', agentKey: 'baton-agent', agentName: 'Baton' };
const NO_ROVO = "Rovo isn't available on this site, so the Baton agent can't open here.";

/** Opens the Baton agent in Rovo Chat; rovo.open() does nothing on sites without Rovo, so check first. */
async function openAgent(prompt, setError) {
  setError(null);
  try {
    if (!(await rovo.isEnabled())) {
      setError(NO_ROVO);
      return;
    }
    await rovo.open({ ...AGENT, prompt });
  } catch {
    setError(NO_ROVO);
  }
}

const TYPES = [
  { label: 'Decision', value: 'decision', placeholder: 'Keep Stripe as the only processor', why: 'Why was this decided?' },
  { label: 'Tried and failed', value: 'deadEnd', placeholder: 'Disabling 3DS for EU cards', why: 'Why did it fail? Add evidence.' },
  { label: 'Next step', value: 'nextStep', placeholder: 'Add a retry with an idempotency key' },
  { label: 'Current state', value: 'state', placeholder: 'Root cause narrowed to the EU acquirer' },
  { label: 'Open question', value: 'question', placeholder: 'Does the acquirer support network tokens?' },
];

const LEVEL = {
  ready: { appearance: 'success', text: 'Ready to hand off' },
  partial: { appearance: 'moved', text: 'Needs a touch' },
  low: { appearance: 'removed', text: 'Not hand-off ready' },
};

const itemBox = xcss({
  padding: 'space.100',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

const tabBody = xcss({ paddingBlock: 'space.150' });

const deadEndBox = xcss({
  padding: 'space.100',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.warning',
});

function Credit({ item }) {
  const when = relativeTime(item?.at);
  return (
    <Text size="small" color="color.text.subtlest">
      {actorLabel(item?.by)}
      {when ? ` · ${when}` : ''}
    </Text>
  );
}

function SectionTitle({ children, count }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Heading size="xsmall">{children}</Heading>
      {count ? <Lozenge>{String(count)}</Lozenge> : null}
    </Inline>
  );
}

function Brief({ record, connected, busy, onToggle, onRemove }) {
  const openSteps = record.nextSteps.filter((s) => !s.done);
  const doneSteps = record.nextSteps.filter((s) => s.done);
  const questions = record.questions.filter((q) => !q.resolved);
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <SectionTitle>Current state</SectionTitle>
        {record.state ? (
          <Box xcss={itemBox}>
            <Text>{record.state.text}</Text>
            <Credit item={record.state} />
          </Box>
        ) : (
          <Text color="color.text.subtle">Not written yet. Add it so the next owner knows where things stand.</Text>
        )}
      </Stack>

      {record.decisions.length ? (
        <Stack space="space.050">
          <SectionTitle count={record.decisions.length}>Decisions</SectionTitle>
          {record.decisions.map((d) => (
            <Box key={d.id} xcss={itemBox}>
              <Inline spread="space-between" alignBlock="start">
                <Stack space="space.025">
                  <Text>
                    <Strong>{d.text}</Strong>
                  </Text>
                  {d.why ? <Text>Why: {d.why}</Text> : null}
                  <Credit item={d} />
                </Stack>
                <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => onRemove('decision', d.id)}>
                  Remove
                </Button>
              </Inline>
            </Box>
          ))}
        </Stack>
      ) : null}

      {record.deadEnds.length ? (
        <Stack space="space.050">
          <SectionTitle count={record.deadEnds.length}>Tried and failed: do not repeat</SectionTitle>
          {record.deadEnds.map((d) => (
            <Box key={d.id} xcss={deadEndBox}>
              <Inline spread="space-between" alignBlock="start">
                <Stack space="space.025">
                  <Text>
                    <Strong>{d.text}</Strong>
                  </Text>
                  {d.why ? <Text>Why it failed: {d.why}</Text> : null}
                  <Credit item={d} />
                </Stack>
                <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => onRemove('deadEnd', d.id)}>
                  Remove
                </Button>
              </Inline>
            </Box>
          ))}
        </Stack>
      ) : null}

      {record.nextSteps.length ? (
        <Stack space="space.050">
          <SectionTitle count={openSteps.length}>Next steps</SectionTitle>
          {[...openSteps, ...doneSteps.slice(-3)].map((s) => (
            <Inline key={s.id} space="space.100" alignBlock="center">
              <Checkbox isChecked={Boolean(s.done)} isDisabled={busy} label={s.text} onChange={() => onToggle('nextStep', s.id)} />
              {!s.done ? <Credit item={s} /> : null}
            </Inline>
          ))}
        </Stack>
      ) : null}

      {questions.length ? (
        <Stack space="space.050">
          <SectionTitle count={questions.length}>Open questions</SectionTitle>
          {questions.map((q) => (
            <Box key={q.id} xcss={itemBox}>
              <Inline spread="space-between" alignBlock="center">
                <Stack space="space.025">
                  <Text>{q.text}</Text>
                  <Credit item={q} />
                </Stack>
                <Button spacing="compact" isDisabled={busy} onClick={() => onToggle('question', q.id)}>
                  Resolve
                </Button>
              </Inline>
            </Box>
          ))}
        </Stack>
      ) : null}

      {connected.length ? (
        <Stack space="space.050">
          <SectionTitle count={connected.length}>Connected work</SectionTitle>
          {connected.map((c) => (
            <Text key={c.url}>
              {c.kind}:{' '}
              <Link href={c.url} openNewTab>
                {c.label}
              </Link>
            </Text>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

function Capture({ busy, onAdd }) {
  const [type, setType] = useState(TYPES[0]);
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const submit = async () => {
    const ok = await onAdd({ type: type.value, text, why: type.why ? why : undefined });
    if (ok) {
      setText('');
      setWhy('');
    }
  };
  return (
    <Stack space="space.150">
      <Select
        inputId="baton-type"
        options={TYPES.map(({ label, value }) => ({ label, value }))}
        value={{ label: type.label, value: type.value }}
        onChange={(option) => setType(TYPES.find((t) => t.value === option?.value) ?? TYPES[0])}
      />
      <TextArea
        placeholder={type.placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        resize="smart"
      />
      {type.why ? <Textfield placeholder={type.why} value={why} onChange={(e) => setWhy(e.target.value)} /> : null}
      <Inline>
        <Button appearance="primary" isDisabled={busy || !text.trim()} onClick={submit}>
          Add to handoff
        </Button>
      </Inline>
      <SectionMessage appearance="discovery" title="Faster: capture from any comment">
        <Text>Start a line in a Jira comment with Decision:, Tried:, Next:, State: or Question: and Baton files it here. Add "because" to record the reason. Spanish works too: Decisión:, Intentamos:, Siguiente:, Estado:, Pregunta:.</Text>
      </SectionMessage>
    </Stack>
  );
}

function ForAgents({ markdown, mcpUrl }) {
  return (
    <Stack space="space.150">
      <Text>
        Coding agents can read this brief before they touch the code, and record what they decide or what failed, through the Baton MCP server.
      </Text>
      {mcpUrl ? (
        <Stack space="space.050">
          <Heading size="xxsmall">Connect Claude Code</Heading>
          <CodeBlock language="bash" text={`claude mcp add --transport http baton ${mcpUrl}`} />
          <Text size="small" color="color.text.subtlest">
            A site admin turns tools on once: Atlassian Administration › Apps › Sites › your site › Connected apps › Baton › View app details › Tools › Enable tools. Then run /mcp in Claude Code to sign in.
          </Text>
        </Stack>
      ) : null}
      <Heading size="xxsmall">The brief agents receive</Heading>
      <CodeBlock language="markdown" text={markdown} shouldWrapLongLines />
    </Stack>
  );
}

function App() {
  const [view, setView] = useState(null);
  const [connected, setConnected] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (name, payload) => {
    setBusy(true);
    setError(null);
    try {
      const res = await invoke(name, payload);
      if (!res?.ok) {
        setError(res?.error ?? 'Something went wrong.');
        return false;
      }
      setView(res.data);
      if (name === 'load') setConnected(res.data.connected ?? []);
      return true;
    } catch (e) {
      setError('Baton could not reach its backend. Please retry.');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    call('load');
  }, [call]);

  // Silent re-read when the work item changes, so comment capture shows up without a reload.
  const refresh = useCallback(async () => {
    try {
      const res = await invoke('load');
      if (res?.ok) {
        setView(res.data);
        setConnected(res.data.connected ?? []);
      }
    } catch {
      // keep the current view; the next change or a reload will try again
    }
  }, []);
  useIssueRefresh(refresh);

  if (!view && !error) return <Spinner label="Loading the handoff" />;
  if (!view) {
    return (
      <SectionMessage appearance="error" title="Baton could not load">
        <Text>{error}</Text>
        <Button onClick={() => call('load')}>Retry</Button>
      </SectionMessage>
    );
  }

  const { record, readiness, markdown, issueKey, mcpUrl } = view;
  const level = LEVEL[readiness.level] ?? LEVEL.low;
  const empty = !record.state && !record.decisions.length && !record.deadEnds.length && !record.nextSteps.length && !record.questions.length;

  const ask = () => openAgent(`What do I need to know before picking up ${issueKey}?`, setError);

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={level.appearance} isBold>
            {level.text}
          </Lozenge>
          <Text>
            <Strong>{String(readiness.score)}</Strong>/100
          </Text>
        </Inline>
        <Button appearance="primary" onClick={ask}>
          Ask Baton
        </Button>
      </Inline>
      <ProgressBar value={readiness.score / 100} appearance={readiness.level === 'ready' ? 'success' : 'default'} ariaLabel="Hand-off readiness" />
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {readiness.tips.length && !empty ? (
        <SectionMessage appearance="information" title="To make this hand-off ready">
          {readiness.tips.slice(0, 2).map((tip) => (
            <Text key={tip}>{tip}</Text>
          ))}
        </SectionMessage>
      ) : null}

      <Tabs id="baton-tabs">
        <TabList>
          <Tab>Brief</Tab>
          <Tab>Capture</Tab>
          <Tab>For AI agents</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={tabBody}>
            {empty ? (
              <EmptyState
                header="Nothing to hand off yet"
                description='Write "Decision: …", "Tried: …", "Next: …" or "State: …" in a comment, or add context in the Capture tab. Everyone who picks this up, people and AI agents, starts from here.'
              />
            ) : (
              <Brief
                record={record}
                connected={connected}
                busy={busy}
                onToggle={(type, id) => call('toggle', { type, id })}
                onRemove={(type, id) => call('remove', { type, id })}
              />
            )}
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={tabBody}>
            <Capture busy={busy} onAdd={(payload) => call('add', payload)} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={tabBody}>
            <ForAgents markdown={markdown} mcpUrl={mcpUrl} />
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
