import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Form,
  getPreferenceValues,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";

import {
  AcceptableCloneProtocol,
  buildCloneCommandArgs,
  buildGhCloneCommandArgs,
  formatRepositoryUrl,
  getGhAvailability,
} from "../helpers/repository";

import { PullRequest } from "./PullRequestActions";

function copyErrorAction(message: string): Toast.ActionOptions {
  return { title: "Copy Error", onAction: () => Clipboard.copy(message) };
}

type CheckoutPullRequestFormProps = {
  pullRequest: PullRequest;
};

export default function CheckoutPullRequestForm({ pullRequest }: CheckoutPullRequestFormProps) {
  const { repositoryCloneProtocol } = getPreferenceValues<Preferences.SearchRepositories>();

  const { itemProps, handleSubmit } = useForm<{
    clonePath: string[];
  }>({
    async onSubmit(values) {
      const repoName = pullRequest.repository.name;
      const nameWithOwner = pullRequest.repository.nameWithOwner;
      const targetDir = path.join(values.clonePath[0], repoName);
      const execFileAsync = promisify(execFile);

      try {
        // Finding gh runs the login shell and can take a few seconds, so say something first.
        await showToast({ title: `Checking out PR #${pullRequest.number}`, style: Toast.Style.Animated });

        // The GitHub CLI checks out any pull request, including one from a fork, and names the local
        // branch itself. Without it, git fetches the pull request's ref (see below).
        const gh = await getGhAvailability();

        if (gh.available) {
          if (!existsSync(targetDir)) {
            await showToast({
              title: `Cloning ${nameWithOwner}`,
              message: `to ${targetDir}`,
              style: Toast.Style.Animated,
            });
            await execFileAsync(gh.executable, buildGhCloneCommandArgs(nameWithOwner, { targetDir }));
          }

          await showToast({
            title: `Checking out PR #${pullRequest.number}`,
            message: `in ${targetDir}`,
            style: Toast.Style.Animated,
          });
          await execFileAsync(gh.executable, ["pr", "checkout", String(pullRequest.number), "--repo", nameWithOwner], {
            cwd: targetDir,
          });

          await showToast({
            style: Toast.Style.Success,
            title: "Checked out pull request",
            message: `PR #${pullRequest.number} in ${targetDir}`,
          });
        } else {
          // Without gh, fetch the pull request's refs/pull/<number>/head from the base repository's own
          // URL: every pull request has it, fork or not, and a remote name could point at a fork whose
          // pull request numbers mean something else. It is checked out detached, so no branch is
          // created, moved or reset. `switch` (unlike `checkout`) refuses during a merge or rebase.
          if (!existsSync(targetDir)) {
            await showToast({
              title: `Cloning ${nameWithOwner}`,
              message: `to ${targetDir}`,
              style: Toast.Style.Animated,
            });
            await execFileAsync(
              "git",
              buildCloneCommandArgs(nameWithOwner, repositoryCloneProtocol as AcceptableCloneProtocol, { targetDir }),
            );
          }

          await showToast({
            title: `Checking out PR #${pullRequest.number}`,
            message: `in ${targetDir}`,
            style: Toast.Style.Animated,
          });

          const baseUrl = formatRepositoryUrl(nameWithOwner, repositoryCloneProtocol as AcceptableCloneProtocol);
          await execFileAsync("git", ["fetch", baseUrl, `refs/pull/${pullRequest.number}/head`], { cwd: targetDir });
          await execFileAsync("git", ["switch", "--detach", "FETCH_HEAD"], { cwd: targetDir });

          await showToast({
            style: Toast.Style.Success,
            title: `Checked out PR #${pullRequest.number}`,
            message: "On a detached HEAD; run git switch -c <name> to keep changes on a branch.",
          });
        }

        await open(targetDir);
        await popToRoot();
        await closeMainWindow();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (message.includes("Repository not found")) {
          await showFailureToast(error, {
            title: "Repository not found",
            message: "You may not have access to this repository. Try using SSH instead of HTTPS.",
            primaryAction: copyErrorAction(message),
          });
          return;
        }

        if (message.includes("already exists")) {
          await showFailureToast(error, {
            title: "The repository already exists",
            message: "Please choose a different directory to clone the repository.",
            primaryAction: copyErrorAction(message),
          });
          return;
        }

        await showFailureToast(error, {
          title: "Failed checking out pull request",
          primaryAction: copyErrorAction(message),
        });
      }
    },
  });

  return (
    <Form
      navigationTitle={`Check out PR #${pullRequest.number}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check out Pull Request" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Repository"
        text={`${pullRequest.repository.nameWithOwner} - ${pullRequest.headRef?.name || pullRequest.headRefName}`}
      />
      <Form.FilePicker
        {...itemProps.clonePath}
        title="Clone Path"
        info="Select the directory where the repository should be cloned. If the repository already exists there, the pull request is checked out in it."
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        storeValue
      />
    </Form>
  );
}
