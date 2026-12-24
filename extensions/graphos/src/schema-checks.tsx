import { Action, ActionPanel, Color, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { codeBlock } from "./markdown";
import {
  CHECK_LIMIT,
  errorMessages,
  fetchCheckDetails,
  fetchChecks,
  taskName,
  type Check,
  type Task,
} from "./check-data";
import { usePlatformList } from "./use-platform-list";
import { studioUrl } from "./variant";

const statuses = {
  PASSED: { title: "Passed", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  FAILED: { title: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  PENDING: { title: "Pending", icon: { source: Icon.Clock, tintColor: Color.Orange } },
  BLOCKED: { title: "Blocked", icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText } },
};

type Variant = { graphId: string; variantName: string };

function taskSummary(task: Task) {
  const status = statuses[task.status].title;
  if (task.lint) {
    const { errorsCount, warningsCount } = task.lint.stats;
    return `${status} · Errors: ${errorsCount} · Warnings: ${warningsCount}`;
  }
  if (task.operations) {
    const { numberOfCheckedOperations, totalNumberOfAffectedOperations } = task.operations;
    return `${status} · Checked: ${numberOfCheckedOperations} · Affected: ${totalNumberOfAffectedOperations}`;
  }
  return status;
}

function taskStudioActions(tasks: Task[], graphRef: string) {
  const links = tasks.flatMap((task) => {
    const url = task.targetURL ? URL.parse(task.targetURL) : null;
    if (!url || url.origin !== "https://studio.apollographql.com" || url.username || url.password) return [];
    return [<Action.OpenInBrowser key={task.id} title={`Open ${taskName(task)} Check in Studio`} url={url.href} />];
  });
  return links.length > 0 ? links : <Action.OpenInBrowser title="Open Variant in Studio" url={studioUrl(graphRef)} />;
}

export function CheckDetails({
  graphRef,
  checkId,
  navigationTitle,
}: {
  graphRef: string;
  checkId: string;
  navigationTitle?: string;
}) {
  const { data, isLoading, errorView } = usePlatformList(
    fetchCheckDetails,
    [graphRef, checkId],
    "Couldn't load schema check",
  );
  if (errorView) return errorView;
  if (!data) return <Detail isLoading />;

  const failed = data.tasks.filter((task) => task.status === "FAILED");
  const diagnostics = failed.flatMap((task) => {
    const messages = errorMessages(task);
    return messages.length ? [{ task, messages }] : [];
  });
  const copy = diagnostics.map(({ task, messages }) => [taskName(task), ...messages].join("\n")).join("\n\n");
  const sections = diagnostics.flatMap(({ task, messages }) => [
    `### ${taskName(task)}`,
    codeBlock(messages.slice(0, 5).join("\n\n")),
    ...(messages.length > 5 ? [`Showing 5 of ${messages.length} errors. Choose Copy Errors for the full list.`] : []),
  ]);
  if (!navigationTitle) sections.unshift(codeBlock(graphRef));
  if (!failed.length) {
    sections.push(...data.tasks.map((task) => codeBlock(`${taskName(task)}: ${taskSummary(task)}`)));
  }
  const missing = failed.filter((task) => !diagnostics.some((item) => item.task.id === task.id));
  if (missing.length) {
    sections.push(
      "### Failed tasks without error details",
      ...missing.map((task) => codeBlock(`${taskName(task)}: ${taskSummary(task)}`)),
    );
  }
  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={[`## Schema check ${statuses[data.status].title.toLowerCase()}`, ...sections].join("\n\n")}
      actions={
        <ActionPanel>
          {copy && (
            <Action.CopyToClipboard title="Copy Errors" content={copy} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          {taskStudioActions(failed.length ? failed : data.tasks, graphRef)}
          <Action.CopyToClipboard title="Copy Check ID" content={checkId} />
        </ActionPanel>
      }
    />
  );
}

function BranchFilter({ branch, onApply }: { branch: string; onApply: (branch: string) => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Filter by Branch"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Apply Filter"
            onSubmit={({ name }: { name: string }) => {
              onApply(name.trim());
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Branch" placeholder="All branches" defaultValue={branch} />
    </Form>
  );
}

export function SchemaChecks({ graphId, variantName, navigationTitle }: Variant & { navigationTitle?: string }) {
  const [branch, setBranch] = useState("");
  const {
    data: result,
    isLoading,
    errorView,
    revalidate,
  } = usePlatformList(fetchChecks, [graphId, variantName, branch], "Couldn't load schema checks");
  if (errorView) return errorView;

  const data = result?.branch === branch ? result.checks : undefined;
  const graphRef = `${graphId}@${variantName}`;
  const actions = (
    <>
      <Action
        title="Refresh Checks"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => revalidate()}
      />
      <Action.Push
        title="Filter by Branch"
        icon={Icon.Filter}
        target={<BranchFilter branch={branch} onApply={setBranch} />}
      />
      {branch && <Action title="Clear Branch Filter" icon={Icon.XMarkCircle} onAction={() => setBranch("")} />}
    </>
  );

  return (
    <List
      key={branch}
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      isShowingDetail={Boolean(data?.length)}
      searchBarPlaceholder="Search recent checks by status, subgraph, commit, or ID"
    >
      {data && (
        <List.EmptyView
          icon={Icon.CheckList}
          title={data.length ? "No matching checks" : "No schema checks"}
          description={branch ? `${graphRef} · ${branch}` : graphRef}
          actions={<ActionPanel>{actions}</ActionPanel>}
        />
      )}
      <List.Section
        title={branch || (navigationTitle ? "All branches" : graphRef)}
        subtitle={`Latest ${CHECK_LIMIT} checks`}
      >
        {data?.map((check) => (
          <CheckRow key={check.id} check={check} graphRef={graphRef} actions={actions} />
        ))}
      </List.Section>
    </List>
  );
}

function CheckRow({ check, graphRef, actions }: { check: Check; graphRef: string; actions: React.ReactNode }) {
  const { title, icon } = statuses[check.status];
  const commit = check.gitContext?.commit;
  const subgraph = check.implementingServiceName;
  const created = new Date(check.createdAt);
  const tasks = check.tasks.toSorted((a, b) => Number(b.status === "FAILED") - Number(a.status === "FAILED"));
  const firstFailure = tasks[0]?.status === "FAILED" ? tasks[0] : undefined;
  return (
    <List.Item
      title={subgraph || commit?.slice(0, 8) || check.id.slice(0, 8)}
      subtitle={created.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
      icon={{ ...icon, tooltip: title }}
      keywords={[title, check.id, commit ?? "", ...tasks.map(taskName)]}
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Status" text={title} icon={icon} />
              {firstFailure && (
                <List.Item.Detail.Metadata.Label title="First Failed Task" text={taskName(firstFailure)} />
              )}
              <List.Item.Detail.Metadata.Label title="Created" text={created.toLocaleString()} />
              {subgraph && <List.Item.Detail.Metadata.Label title="Subgraph" text={subgraph} />}
              {commit && <List.Item.Detail.Metadata.Label title="Commit" text={commit.slice(0, 12)} />}
              <List.Item.Detail.Metadata.Label title="Check ID" text={check.id} />
              <List.Item.Detail.Metadata.Separator />
              {tasks.length === 0 && <List.Item.Detail.Metadata.Label title="No tasks yet" />}
              {tasks.map((task) => (
                <List.Item.Detail.Metadata.Label
                  key={task.id}
                  title={taskName(task)}
                  text={taskSummary(task)}
                  icon={statuses[task.status].icon}
                />
              ))}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {firstFailure && (
            <Action.Push
              title="View Check Errors"
              icon={Icon.XMarkCircle}
              target={<CheckDetails graphRef={graphRef} checkId={check.id} navigationTitle={graphRef} />}
            />
          )}
          {taskStudioActions(tasks, graphRef)}
          <Action.CopyToClipboard title="Copy Check ID" content={check.id} shortcut={Keyboard.Shortcut.Common.Copy} />
          {actions}
        </ActionPanel>
      }
    />
  );
}
