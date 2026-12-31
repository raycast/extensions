import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  getPreferenceValues,
  open,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";

import { gitHubRemoteProtocolFor } from "../helpers/remote-url";
import {
  ACCEPTABLE_CLONE_TOOLS,
  AcceptableCloneProtocol,
  CLONE_TOOLS_TO_LABELS,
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
    checkoutTool: string;
  }>({
    // Git is the default: it works with whatever credentials git already has (an SSH key for a
    // private repository, say), and it checks out pull requests from forks too. The GitHub CLI is
    // opt-in, because its signed-in account may not be the one with access to the repository.
    initialValues: { checkoutTool: "git" },
    async onSubmit(values) {
      const repoName = pullRequest.repository.name;
      const nameWithOwner = pullRequest.repository.nameWithOwner;
      const targetDir = path.join(values.clonePath[0], repoName);
      const execFileAsync = promisify(execFile);

      try {
        await showToast({ title: `Checking out PR #${pullRequest.number}`, style: Toast.Style.Animated });

        let successMessage: string;
        if (values.checkoutTool === "gh") {
          // Finding gh runs the login shell and can take a few seconds; the toast above covers it.
          const gh = await getGhAvailability();
          if (!gh.available) {
            const message =
              gh.reason === "not-installed"
                ? "Install it with `brew install gh` or visit https://cli.github.com, then try again."
                : "Run `gh auth login` in your terminal to authenticate, then try again.";
            await showFailureToast(message, {
              title: gh.reason === "not-installed" ? "GitHub CLI is not installed" : "GitHub CLI is not authenticated",
              primaryAction: copyErrorAction(message),
            });
            return;
          }

          // gh checks out any pull request, including one from a fork, and names the local branch itself.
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

          successMessage = `Checked out PR #${pullRequest.number} in ${repoName}`;
        } else {
          // With git, fetch the pull request's refs/pull/<number>/head from the base repository: every
          // pull request has it, fork or not. The URL is always built from the repository name, so it never
          // carries a token from the clone and no remote's settings apply to the fetch. The protocol is
          // the clone protocol preference, except that an existing clone whose `origin` (its first URL,
          // the one git fetches from) is this repository over SSH is fetched over SSH: SSH-only access
          // then works without changing the preference. An HTTPS `origin` never overrides the preference.
          // A fork in `origin` is ignored, since its pull request numbers differ. The pull request is
          // checked out detached, so no branch is created or reset. `switch` (unlike `checkout`) refuses
          // during a merge or rebase.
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

          const originUrl = await execFileAsync("git", ["config", "--get-all", "remote.origin.url"], {
            cwd: targetDir,
          })
            .then(({ stdout }) => stdout.split("\n")[0].trim())
            .catch(() => "");
          const protocol: AcceptableCloneProtocol =
            gitHubRemoteProtocolFor(originUrl, nameWithOwner) === "ssh"
              ? "ssh"
              : (repositoryCloneProtocol as AcceptableCloneProtocol);
          const fetchUrl = formatRepositoryUrl(nameWithOwner, protocol);
          await execFileAsync("git", ["fetch", fetchUrl, `refs/pull/${pullRequest.number}/head`], { cwd: targetDir });
          await execFileAsync("git", ["switch", "--detach", "FETCH_HEAD"], { cwd: targetDir });

          successMessage = `Checked out PR #${pullRequest.number} (detached HEAD)`;
        }

        await open(targetDir);
        await popToRoot();
        // A HUD, not a toast: the window closes here, and a toast would close with it unread.
        await showHUD(successMessage);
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
      <Form.Dropdown
        {...itemProps.checkoutTool}
        title="Checkout Tool"
        info="Git uses your existing git credentials and checks out the pull request on a detached HEAD (run git switch -c <name> to keep work on a branch). The GitHub CLI uses the account gh is signed into and creates a local branch."
        storeValue
      >
        {ACCEPTABLE_CLONE_TOOLS.map((tool) => (
          <Form.Dropdown.Item key={tool} value={tool} title={CLONE_TOOLS_TO_LABELS[tool]} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
