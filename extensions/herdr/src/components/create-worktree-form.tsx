import { Action, ActionPanel, Form, Icon, List, Toast, showToast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { useAggregateSnapshot } from "../hooks/use-aggregate-snapshot";
import { useHerdrSnapshot } from "../hooks/use-herdr-snapshot";
import { findTarget } from "../lib/aggregate";
import { runHerdr } from "../lib/herdr";
import type { HerdrTarget } from "../lib/types";
import { ErrorView, runAction } from "../lib/ui";

export function CreateWorktreeForm({
  initialWorkspaceId,
  target,
  onDone,
}: {
  initialWorkspaceId?: string;
  target?: HerdrTarget;
  onDone?: () => void | Promise<void>;
}) {
  const single = useHerdrSnapshot();
  const aggregate = useAggregateSnapshot();
  const effectiveTarget = target && aggregate.data ? findTarget(aggregate.data.targets, target) : target;
  const snapshot = target ? aggregate : single;
  const { pop } = useNavigation();
  const [workspaceId, setWorkspaceId] = useState(initialWorkspaceId || "");
  const data = target
    ? aggregate.data?.snapshots.find((item) => item.target.key === effectiveTarget?.key)?.snapshot
    : single.data;
  const [branch, setBranch] = useState("");
  const [base, setBase] = useState("");
  const [path, setPath] = useState("");
  const [label, setLabel] = useState("");
  const [focus, setFocus] = useState(true);
  const [branchError, setBranchError] = useState<string>();

  if (target && !data && aggregate.isLoading) return <Form navigationTitle="Create Git Worktree" isLoading />;
  if (target && !data) {
    return (
      <ErrorView
        error={
          aggregate.errors.find((item) => item.target.key === effectiveTarget?.key)?.cause ??
          new Error(`${target.label} is unavailable`)
        }
        onRetry={aggregate.revalidate}
      />
    );
  }
  if (snapshot.error && !data) return <ErrorView error={snapshot.error} onRetry={snapshot.revalidate} />;
  const workspaces = (data?.workspaces || []).filter((workspace) => workspace.worktree);
  const selectedWorkspace = workspaceId || workspaces[0]?.workspace_id || "";

  async function submit() {
    if (!branch.trim()) {
      setBranchError("Enter a branch name.");
      return;
    }
    if (!selectedWorkspace) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a source workspace" });
      return;
    }
    const success = await runAction(
      "Creating worktree",
      async () => {
        const args = ["worktree", "create", "--workspace", selectedWorkspace, "--branch", branch.trim()];
        if (base.trim()) args.push("--base", base.trim());
        if (path.trim()) args.push("--path", path.trim());
        if (label.trim()) args.push("--label", label.trim());
        args.push(focus ? "--focus" : "--no-focus");
        await runHerdr(args, { timeout: 120_000, ...(target ? { target: effectiveTarget ?? target } : {}) });
      },
      { success: "Worktree Created", onSuccess: onDone },
    );
    if (success) pop();
  }

  if (!snapshot.isLoading && workspaces.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Folder}
          title="No Source Workspace"
          description="Create a workspace for a Git repository first."
        />
      </List>
    );
  }

  return (
    <Form
      navigationTitle="Create Git Worktree"
      isLoading={snapshot.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Worktree" icon={Icon.Hammer} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="workspace" title="Source Workspace" value={selectedWorkspace} onChange={setWorkspaceId}>
        {workspaces.map((workspace) => (
          <Form.Dropdown.Item key={workspace.workspace_id} value={workspace.workspace_id} title={workspace.label} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="branch"
        title="Branch"
        placeholder="feature/raycast"
        value={branch}
        onChange={(value) => {
          setBranch(value);
          setBranchError(undefined);
        }}
        error={branchError}
        autoFocus
      />
      <Form.TextField id="base" title="Base Ref" placeholder="HEAD (default)" value={base} onChange={setBase} />
      <Form.TextField
        id="path"
        title="Checkout Path"
        placeholder="Use Herdr's configured worktree directory"
        value={path}
        onChange={setPath}
      />
      <Form.TextField
        id="label"
        title="Workspace Label"
        placeholder="Defaults to the branch"
        value={label}
        onChange={setLabel}
      />
      <Form.Checkbox id="focus" label="Focus the new worktree workspace" value={focus} onChange={setFocus} />
      <Form.Description text="Existing local branches are checked out; otherwise Herdr creates the branch from Base Ref or HEAD." />
    </Form>
  );
}
