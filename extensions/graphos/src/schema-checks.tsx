import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { queryPlatformApi } from "./platform-api";
import { usePlatformList } from "./use-platform-list";

const SCHEMA_CHECKS = /* GraphQL */ `
  query SchemaChecks($graphId: ID!, $filter: CheckFilterInput!, $limit: Int!) {
    me {
      __typename
    }
    graph(id: $graphId) {
      checkWorkflows(filter: $filter, limit: $limit, offset: 0) {
        id
        createdAt
        status
        implementingServiceName
        gitContext {
          commit
        }
        tasks {
          __typename
          id
          status
          targetURL
          ... on LintCheckTask {
            lint: result {
              stats {
                errorsCount
                warningsCount
              }
            }
          }
          ... on OperationsCheckTask {
            operations: result {
              numberOfCheckedOperations
              totalNumberOfAffectedOperations
            }
          }
        }
      }
    }
  }
`;

const CHECK_LIMIT = 25;

const statuses = {
  PASSED: { title: "Passed", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  FAILED: { title: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  PENDING: { title: "Pending", icon: { source: Icon.Clock, tintColor: Color.Orange } },
  BLOCKED: { title: "Blocked", icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText } },
};

type Task = {
  __typename: string;
  id: string;
  status: keyof typeof statuses;
  targetURL: string | null;
  lint?: { stats: { errorsCount: number; warningsCount: number } } | null;
  operations?: { numberOfCheckedOperations: number; totalNumberOfAffectedOperations: number } | null;
};

type Check = {
  id: string;
  createdAt: string;
  status: Exclude<Task["status"], "BLOCKED">;
  implementingServiceName: string | null;
  gitContext: { commit: string | null } | null;
  tasks: Task[];
};

type Variant = { graphId: string; variantName: string };

async function fetchChecks(graphId: string, variantName: string, branch: string) {
  const { graph } = await queryPlatformApi<{ graph: { checkWorkflows: Check[] } | null }>(SCHEMA_CHECKS, {
    graphId,
    filter: { variants: [variantName], branches: branch ? [branch] : undefined },
    limit: CHECK_LIMIT,
  });
  if (!graph) throw new Error(`Can't find or access ${graphId}.`);
  return { branch, checks: graph.checkWorkflows };
}

function taskName(task: Task) {
  return task.__typename.replace(/CheckTask$/, "");
}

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

export function SchemaChecks({ graphId, variantName }: Variant) {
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
      navigationTitle={graphRef}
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
      <List.Section title={branch || "All branches"} subtitle={`Latest ${CHECK_LIMIT} checks`}>
        {data?.map((check) => (
          <CheckRow key={check.id} check={check} actions={actions} />
        ))}
      </List.Section>
    </List>
  );
}

function CheckRow({ check, actions }: { check: Check; actions: React.ReactNode }) {
  const { title, icon } = statuses[check.status];
  const commit = check.gitContext?.commit;
  const subgraph = check.implementingServiceName;
  const created = new Date(check.createdAt);
  const tasks = check.tasks.toSorted((a, b) => Number(b.status === "FAILED") - Number(a.status === "FAILED"));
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
          {tasks.map((task) => {
            const url = task.targetURL && URL.parse(task.targetURL);
            if (!url || url.origin !== "https://studio.apollographql.com") return null;
            return (
              <Action.OpenInBrowser key={task.id} title={`Open ${taskName(task)} Check in Studio`} url={url.href} />
            );
          })}
          <Action.CopyToClipboard title="Copy Check ID" content={check.id} shortcut={Keyboard.Shortcut.Common.Copy} />
          {actions}
        </ActionPanel>
      }
    />
  );
}
