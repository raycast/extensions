import type { context as Context, getOctokit } from "@actions/github";
import type * as Core from "@actions/core";

type GitHub = ReturnType<typeof getOctokit>;
type Repo = typeof Context.repo;
type Head = { sha: string; ref: string; repo: { clone_url: string; name: string } | null };
type API = {
  github: GitHub;
  context: {
    repo: Repo;
    issue: Repo & { number: number };
    head: Head;
    sender: string;
  };
};

export default async ({ github, context, core }: {
  github: GitHub;
  context: typeof Context;
  core: typeof Core;
}) => {
  const recovery = context.eventName === "schedule";
  if (!recovery && context.payload.sender?.login === "raycastbot") return;
  if (recovery && !process.env.PR_NUMBER) {
    core.setOutput("numbers", JSON.stringify(await findMissedReplies(github, context.repo)));
    return;
  }
  await runWorker(github, context.repo, Number(process.env.PR_NUMBER), recovery);
};

export async function runWorker(github: GitHub, repo: Repo, number: number, recovery: boolean) {
  // A queued event may refer to an older commit. Always reconcile the latest head.
  const { data: pr } = await github.rest.pulls.get({ ...repo, pull_number: number });
  if (pr.state !== "open" || !["main", "master"].includes(pr.base.ref) || !pr.user) return;
  const api = {
    github,
    context: { repo, issue: { ...repo, number }, head: pr.head, sender: pr.user.login },
  };
  if (recovery && (await findBotComment(api))) return;
  await processPullRequest(api, recovery);
}

export async function findMissedReplies(github: GitHub, repo: Repo) {
  const now = Date.now();
  const numbers: number[] = [];
  const cutoff = now - 2 * 60 * 60_000;
  // Overlap scans to tolerate delayed schedules. Give active event runs time to finish.
  pages: for await (const { data } of github.paginate.iterator(github.rest.pulls.list, {
    ...repo,
    state: "open",
    sort: "created",
    direction: "desc",
    per_page: 100,
  })) {
    for (const pr of data) {
      if (Date.parse(pr.created_at) < cutoff) break pages;
      if (now - Date.parse(pr.updated_at) < 5 * 60_000) continue;
      if (!["main", "master"].includes(pr.base.ref) || !pr.user || pr.user.login === "raycastbot") continue;

      const api = {
        github,
        context: {
          repo,
          issue: { ...repo, number: pr.number },
          head: pr.head,
          sender: pr.user.login,
        },
      };
      if (!(await findBotComment(api))) numbers.push(pr.number);
    }
  }
  return numbers;
}

async function processPullRequest({ github, context }: API, recovery = false) {
  const files = await github.paginate(github.rest.pulls.listFiles, {
    ...context.repo,
    pull_number: context.issue.number,
    per_page: 100,
  });
  const touchedExtensions = new Set<string>();
  for (const { filename, previous_filename } of files) {
    for (const path of [filename, previous_filename]) {
      const folder = path && /^extensions\/([^/]+)\//.exec(path)?.[1];
      if (folder) touchedExtensions.add(folder);
    }
  }
  if (recovery && touchedExtensions.size !== 1) return;

  if (files.some((file) => file.filename.startsWith("docs/"))) {
    try {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["site-documentation"],
      });
      console.log("Added documentation label");
    } catch (error) {
      console.error("Failed to add documentation label:", error);
    }
  }

  if (touchedExtensions.size !== 1) return;

  // Previous expectations: Due to our current reduced availability, the initial review may take up to 10 business days.
  const expectations = "We're currently experiencing a high volume of incoming requests. As a result, the initial review may take up to 15 business days.";

  const codeowners = await getCodeOwners({ github, context });

  const sender = context.sender;

  if (sender === "raycastbot") {
    console.log("We don't notify people when raycastbot is doing its stuff (usually merging the PR)");
    return;
  }

  for (const extensionFolder of touchedExtensions) {
    const owners = codeowners[`/extensions/${extensionFolder}`];

    await syncExtensionLabels(extensionFolder, { github, context });

    if (!owners) {
      // it's a new extension
      console.log(`cannot find existing extension ${extensionFolder}`);

      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["new extension"],
      });

      await comment({
        github,
        context,
        comment: `Congratulations on your new Raycast extension! :rocket:\n\n${expectations}\n\nOnce the PR is approved and merged, the extension will be available on our Store.`,
      });
      return;
    }

    await github.rest.issues.addLabels({
      issue_number: context.issue.number,
      owner: context.repo.owner,
      repo: context.repo.repo,
      labels: ["extension fix / improvement", await extensionLabel(extensionFolder, { github, context })],
    });

    const issues = await github.paginate(github.rest.issues.listForRepo, {
      ...context.repo,
      creator: sender,
      state: "all",
      per_page: 100,
    });
    const isFirstContribution = issues.every((issue) => issue.number === context.issue.number || !issue.pull_request);

    if (!owners.length) {
      console.log("no maintainer for this extension");
      await comment({
        github,
        context,
        comment: `Thank you for your ${isFirstContribution ? "first " : ""} contribution! :tada:

This is especially helpful since there were no maintainers for this extension :pray:\n\n${expectations}`,
      });
    }

    if (owners[0] === sender) {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["OP is author"],
      });

      await comment({
        github,
        context,
        comment: `Thank you for the update! :tada:\n\n${expectations}`,
      });
      return;
    }

    if (owners.indexOf(sender) !== -1) {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["OP is contributor"],
      });
    }

    const checkoutInstructions = getCheckoutInstructions(extensionFolder, { context });

    await comment({
      github,
      context,
      comment: `Thank you for your ${isFirstContribution ? "first " : ""} contribution! :tada:

🔔 ${[...new Set(owners.filter((x) => x !== sender))]
        .map((x) => `@${x}`)
        .join(
          " "
        )} you might want to have a look.

You can use [this guide](https://developers.raycast.com/basics/review-pullrequest) to learn how to check out the Pull Request locally in order to test it.
${checkoutInstructions}
${expectations}`,
    });

    return;
  }
}

async function getCodeOwners({ github, context }: API) {
  const codeowners = await getGitHubFile(".github/CODEOWNERS", { github, context });

  const regex = /(\/extensions\/[\w-]+) +(.*)/g;
  const matches = codeowners.matchAll(regex);

  return Array.from(matches).reduce<{ [key: string]: string[] }>((prev, match) => {
    prev[match[1]] = match[2]
      .split(" ")
      .map((x) => x.replace(/^@/, ""))
      .filter((x) => !!x);
    return prev;
  }, {});
}

async function getExtensionName2Folder({ github, context }: API) {
  const file = await getGitHubFile(".github/extensionName2Folder.json", { github, context });
  return JSON.parse(file) as { [key: string]: string };
}

async function getGitHubFile(path: string, { github, context }: API, ref?: string): Promise<string> {
  const { data } = await github.rest.repos.getContent({
    mediaType: {
      format: "raw",
    },
    owner: context.repo.owner,
    repo: context.repo.repo,
    ref,
    path,
  });

  if (typeof data !== "string") throw new Error(`Expected raw content for ${path}`);
  return data;
}

async function syncExtensionLabels(folder: string, { github, context }: API) {
  const path = `extensions/${folder}`;
  const ref = context.head.sha;
  const desired = new Set<string>();
  try {
    const { data: entries } = await github.rest.repos.getContent({ ...context.repo, path, ref });
    // GitHub caps directory listings at 1,000 entries. A partial listing cannot prove absence.
    if (!Array.isArray(entries) || entries.length >= 1000) return;

    if (entries.some((entry) => ["ai.json", "ai.yaml", "ai.json5"].includes(entry.name))) {
      desired.add("AI Extension");
    }
    if (entries.some((entry) => entry.name === "package.json")) {
      const manifest = JSON.parse(await getGitHubFile(`${path}/package.json`, { github, context }, ref));
      if (Array.isArray(manifest.tools) && manifest.tools.length) desired.add("AI Extension");
      if (Array.isArray(manifest.widgets) && manifest.widgets.length) desired.add("Widget");
      const platforms = Array.isArray(manifest.platforms) ? manifest.platforms : ["macOS"];
      for (const platform of platforms) {
        if (platform === "macOS" || platform === "Windows") desired.add(`platform: ${platform}`);
      }
    }
  } catch (error) {
    // An unreadable head or malformed manifest is not evidence that a feature was removed.
    console.warn(`Keeping existing labels for ${folder}`, error instanceof Error ? error.message : error);
    return;
  }

  const issue = { ...context.repo, issue_number: context.issue.number };
  const labels = await github.paginate(github.rest.issues.listLabelsOnIssue, { ...issue, per_page: 100 });
  for (const { name } of labels) {
    if (desired.delete(name)) continue;
    if (name === "AI Extension" || name === "Widget" || name.startsWith("platform: ")) {
      await github.rest.issues.removeLabel({ ...issue, name });
    }
  }
  if (desired.size) await github.rest.issues.addLabels({ ...issue, labels: [...desired] });
}

async function findBotComment({ github, context }: API) {
  const comments = await github.paginate(github.rest.issues.listComments, {
    ...context.repo,
    issue_number: context.issue.number,
    per_page: 100,
  });
  return comments.find((comment) => comment.user?.login === "raycastbot");
}

// Recheck immediately before writing in case another run replied during processing.
async function comment({ github, context, comment: commentText }: API & { comment: string }) {
  const botComment = await findBotComment({ github, context });
  if (botComment) {
    await github.rest.issues.updateComment({
      owner: context.repo.owner,
      repo: context.repo.repo,
      comment_id: botComment.id,
      body: commentText,
    });
  } else {
    await github.rest.issues.createComment({
      owner: context.repo.owner,
      repo: context.repo.repo,
      issue_number: context.issue.number,
      body: commentText,
    });
  }
}

function getCheckoutInstructions(
  extensionFolder: string,
  { context }: Pick<API, "context">
): string {
  // head.repo can be null if the fork was deleted
  const forkUrl = context.head.repo?.clone_url;
  const branch = context.head.ref;
  const repoName = context.head.repo?.name;

  if (!forkUrl || !branch || !extensionFolder || !repoName) {
    console.log("Missing data for checkout instructions:", { forkUrl, branch, extensionFolder, repoName });
    return '';
  }

  return `
<details>
<summary>📋 Quick checkout commands</summary>

\`\`\`bash
BRANCH="${branch}"
FORK_URL="${forkUrl}"
EXTENSION_NAME="${extensionFolder}"
REPO_NAME="${repoName}"

git clone -n --depth=1 --filter=tree:0 -b $BRANCH $FORK_URL
cd $REPO_NAME
git sparse-checkout set --no-cone "extensions/$EXTENSION_NAME"
git checkout
cd "extensions/$EXTENSION_NAME"
npm install && npm run dev
\`\`\`

</details>
`;
}

async function extensionLabel(extensionFolder: string, api: API) {
  const extensionName2Folder = await getExtensionName2Folder(api);

  const extension = Object.values(extensionName2Folder).find(([name, folder]) => folder === extensionFolder)?.[0];

  let label;

  if (extension) {
    const names = Object.keys(extensionName2Folder).map((x) => x.split("/")[1]);
    const multipleExtensionsWithTheSameName = names.filter((x) => x === extension).length > 1;
    label = `extension: ${multipleExtensionsWithTheSameName ? extension : extension?.split("/")[1]}`;
  } else {
    label = `extension: ${extensionFolder}`;
  }

  return label.length > 50 ? label.substring(0, 49) + "…" : label;
}
