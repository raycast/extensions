import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Icon,
  Keyboard,
  List,
  confirmAlert,
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { ReactElement, useState } from 'react';

import api from '../utils/api';
import {
  RunStateInfo,
  afterStopRequest,
  diffMarkdown,
  isActive,
  latestSession,
  prLabel,
  previewStatus,
  runAge,
  runCredits,
  runSections,
  runState,
  runTitle,
  sessionDuration,
} from '../utils/agent-runs';
import { describeApiError } from '../utils/errors';
import { clipWords } from '../utils/format';
import { handleNetworkError, runWithToast } from '../utils/helpers';
import { AgentRun, AgentRunSession, Site } from '../utils/interfaces';
import { OpenOnNetlify } from './actions';

const SUMMARY_LIMIT = 1500;

export const AGENT_RUNNERS_DOCS =
  'https://docs.netlify.com/build/build-with-ai/agent-runners/overview/';

export default function AgentRunListView({
  site,
  isLoadingSite = false,
  siteDropdown,
  root = false,
}: {
  site?: Site;
  isLoadingSite?: boolean;
  siteDropdown?: ReactElement<List.Dropdown.Props>;
  root?: boolean;
}) {
  const {
    data: runs = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (siteId?: string) => (siteId ? await api.getAgentRuns(siteId) : []),
    [site?.id],
    { onError: handleNetworkError },
  );
  const sections = runSections(runs);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ?? sections[0]?.runs[0]?.id;
  const [stopRequested, setStopRequested] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const { data: sessions = [], isLoading: isLoadingSessions } =
    useCachedPromise(
      (id: string) => api.getAgentRunSessions(id),
      [selected ?? ''],
      {
        execute: !!selected,
        onError: handleNetworkError,
      },
    );

  return (
    <List
      isLoading={isLoadingSite || isLoading}
      isShowingDetail={runs.length > 0}
      navigationTitle={
        root ? undefined : `${site?.name ?? 'Site'} / Agent Runs`
      }
      searchBarPlaceholder="Filter agent runs"
      searchBarAccessory={siteDropdown}
      onSelectionChange={setSelectedId}
    >
      {site && !isLoading && runs.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Stars}
          title={error ? "Couldn't Load Agent Runs" : 'No Agent Runs'}
          description={
            error
              ? describeApiError(error).message
              : 'An agent answers questions about your project, or changes its code and deploys a preview to review.'
          }
          actions={
            <ActionPanel>
              {error && (
                <Action
                  icon={Icon.ArrowClockwise}
                  title="Retry"
                  onAction={revalidate}
                />
              )}
              <OpenOnNetlify
                icon={Icon.Book}
                title="Open Agent Runners Docs"
                url={AGENT_RUNNERS_DOCS}
              />
              <OpenOnNetlify
                title="Open Site on Netlify"
                url={site.admin_url}
              />
            </ActionPanel>
          }
        />
      )}
      {site &&
        sections.map((section) => (
          <List.Section key={section.title} title={section.title}>
            {section.runs.map((run) => {
              const own = run.id === selected ? sessions : [];
              const title = runTitle(run, own);
              const state = stopRequested.has(run.id)
                ? afterStopRequest(runState(run.state))
                : runState(run.state);
              return (
                <List.Item
                  key={run.id}
                  id={run.id}
                  icon={{ source: state.icon, tintColor: state.color }}
                  title={title}
                  subtitle={[runAge(run), prLabel(run)]
                    .filter(Boolean)
                    .join(' · ')}
                  keywords={[state.label, run.branch ?? ''].filter(Boolean)}
                  detail={
                    run.id === selected && (
                      <RunDetail
                        run={run}
                        state={state}
                        title={title}
                        sessions={own}
                        isLoading={isLoadingSessions}
                      />
                    )
                  }
                  actions={
                    <RunActions
                      run={run}
                      site={site}
                      title={title}
                      onStopRequested={() =>
                        setStopRequested((ids) => new Set(ids).add(run.id))
                      }
                      onReload={revalidate}
                    />
                  }
                />
              );
            })}
          </List.Section>
        ))}
    </List>
  );
}

function RunDetail({
  run,
  state,
  title,
  sessions,
  isLoading,
}: {
  run: AgentRun;
  state: RunStateInfo;
  title: string;
  sessions: AgentRunSession[];
  isLoading: boolean;
}) {
  const latest = latestSession(sessions);
  const credits = runCredits(sessions);
  const duration = latest && sessionDuration(latest);
  const agent = latest?.agent_config;
  const pr = prLabel(run);
  const markdown = [
    `## ${title}`,
    run.state === 'await_input' &&
      "**Waiting for your answer.** This run holds one of your team's active-run slots until you answer or stop it. Answer it from the site's Agent runs tab on Netlify.",
    isActive(state) && run.current_task && `**Now:** ${run.current_task}`,
    latest?.result &&
      `### Summary\n\n${clipWords(latest.result.trim(), SUMMARY_LIMIT)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="State">
            <List.Item.Detail.Metadata.TagList.Item
              text={state.label}
              color={state.color}
            />
          </List.Item.Detail.Metadata.TagList>
          {run.branch && (
            <List.Item.Detail.Metadata.Label title="Branch" text={run.branch} />
          )}
          {run.result_branch && (
            <List.Item.Detail.Metadata.Label
              title="Result branch"
              text={run.result_branch}
            />
          )}
          {pr && run.pr_url && (
            <List.Item.Detail.Metadata.Link
              title="Pull request"
              text={run.pr_number ? `#${run.pr_number} · ${pr}` : pr}
              target={run.pr_url}
            />
          )}
          {run.latest_session_deploy_url && (
            <List.Item.Detail.Metadata.Link
              title="Preview"
              text={previewStatus(run)}
              target={run.latest_session_deploy_url}
            />
          )}
          <List.Item.Detail.Metadata.Separator />
          {agent?.agent && (
            <List.Item.Detail.Metadata.Label title="Agent" text={agent.agent} />
          )}
          {agent?.model && (
            <List.Item.Detail.Metadata.Label title="Model" text={agent.model} />
          )}
          {duration && (
            <List.Item.Detail.Metadata.Label
              title="Latest session"
              text={duration}
            />
          )}
          {!isLoading && (
            <List.Item.Detail.Metadata.Label
              title="Credits"
              text={
                credits === undefined
                  ? 'Not reported yet'
                  : `${credits.toLocaleString('en-US', { maximumFractionDigits: 1 })} credits`
              }
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

async function stopRun(
  run: AgentRun,
  title: string,
  onStopRequested: () => void,
  onReload: () => void,
) {
  const confirmed = await confirmAlert({
    title: 'Stop this run?',
    message: `"${title}" moves to Cancelled and frees its active-run slot. Its logs, sessions and file changes stay, but a cancelled run can't be published or open a pull request. To pick the work back up, send a new prompt in the same run on Netlify.`,
    primaryAction: { title: 'Stop Run', style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  const requested = await runWithToast('Stopping run', 'Stop requested', () =>
    api.stopAgentRun(run.id),
  );
  if (requested) onStopRequested();
  onReload();
}

function RunActions({
  run,
  site,
  title,
  onStopRequested,
  onReload,
}: {
  run: AgentRun;
  site: Site;
  title: string;
  onStopRequested: () => void;
  onReload: () => void;
}) {
  const waiting = run.state === 'await_input';
  return (
    <ActionPanel>
      {waiting && (
        // No run URL is documented, so this opens the site; the action's title says so.
        <OpenOnNetlify
          icon={Icon.QuestionMarkCircle}
          title="Open Site to Answer"
          url={site.admin_url}
        />
      )}
      {run.latest_session_deploy_url && (
        <Action.OpenInBrowser
          icon={Icon.Globe}
          shortcut={{ key: 'u', modifiers: ['cmd'] }}
          title="Open Preview"
          url={run.latest_session_deploy_url}
        />
      )}
      {run.pr_url && (
        <Action.OpenInBrowser
          icon={Icon.CodeBlock}
          shortcut={{ key: 'p', modifiers: ['cmd', 'shift'] }}
          title="Open Pull Request"
          url={run.pr_url}
        />
      )}
      {!waiting && (
        <OpenOnNetlify
          shortcut={Keyboard.Shortcut.Common.Open}
          title="Open Site on Netlify"
          url={site.admin_url}
        />
      )}
      {run.has_result_diff !== false && (
        <Action.Push
          icon={Icon.Document}
          shortcut={{ key: 'd', modifiers: ['cmd'] }}
          title="Show Diff"
          target={<RunDiffView runId={run.id} />}
        />
      )}
      <Action.CopyToClipboard
        shortcut={Keyboard.Shortcut.Common.Copy}
        title="Copy Run ID"
        content={run.id}
      />
      {isActive(runState(run.state)) && (
        <Action
          icon={Icon.Stop}
          shortcut={Keyboard.Shortcut.Common.Remove}
          style={Action.Style.Destructive}
          title="Stop Run"
          onAction={() => stopRun(run, title, onStopRequested, onReload)}
        />
      )}
      <Action
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        title="Refresh"
        onAction={onReload}
      />
    </ActionPanel>
  );
}

function RunDiffView({ runId }: { runId: string }) {
  const {
    data: diff,
    isLoading,
    error,
  } = useCachedPromise((id: string) => api.getAgentRunDiff(id), [runId], {
    onError: handleNetworkError,
  });
  const markdown = error
    ? "Couldn't load the diff."
    : isLoading && diff === undefined
      ? ''
      : diffMarkdown(diff ?? null);
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Agent Run Diff"
      markdown={markdown}
      actions={
        diff ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Diff" content={diff} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
