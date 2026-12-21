import type { context as Context, getOctokit } from "@actions/github";
import type { PullRequestEvent } from "@octokit/webhooks-types";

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
type Files = { filename: string; status: string }[];

export default async ({ github, context }: {
  github: GitHub;
  context: typeof Context & { payload: PullRequestEvent };
}) => {
  if (context.eventName === "schedule") {
    return recoverMissedReplies(github, context.repo);
  }

  await processPullRequest({
    github,
    context: {
      repo: context.repo,
      issue: context.issue,
      head: context.payload.pull_request.head,
      sender: context.payload.sender.login,
    },
  });
};

async function recoverMissedReplies(github: GitHub, repo: Repo) {
  const now = Date.now();
  const failures: number[] = [];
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
      try {
        if (await findBotComment(api)) continue;
        await processPullRequest(api, true);
      } catch (error) {
        console.error(`Failed to recover PR #${pr.number}`, error);
        failures.push(pr.number);
      }
    }
  }
  if (failures.length) throw new Error(`Failed to recover PRs: ${failures.join(", ")}`);
}

async function processPullRequest({ github, context }: API, recovery = false) {
  const files = await github.paginate(github.rest.pulls.listFiles, {
    ...context.repo,
    pull_number: context.issue.number,
    per_page: 100,
  });
  const touchedExtensions = new Set<string>();
  for (const { filename } of files) {
    const folder = /^extensions\/([^/]+)\//.exec(filename)?.[1];
    if (folder) touchedExtensions.add(folder);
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

    let aiFilesOrToolsExist = false;
    let widgetsExist = false;
    let platforms: string[] = ["macOS"]; // Default to macOS

    if (!owners) {
      // it's a new extension
      console.log(`cannot find existing extension ${extensionFolder}`);

      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["new extension"],
      });

      // because it's a new extension, let's check for AI stuff in the PR diff
      aiFilesOrToolsExist = await checkForAiInPullRequestDiff(extensionFolder, files, { github, context });

      if (aiFilesOrToolsExist) {
        console.log(`adding AI Extension label because ai files or tools exist for ${extensionFolder}`);

        await github.rest.issues.addLabels({
          issue_number: context.issue.number,
          owner: context.repo.owner,
          repo: context.repo.repo,
          labels: ["AI Extension"],
        });
      }

      // same for widgets
      widgetsExist = await checkForWidgetsInPullRequestDiff(extensionFolder, files, { github, context });

      if (widgetsExist) {
        console.log(`adding Widget label because widgets exist for ${extensionFolder}`);

        await github.rest.issues.addLabels({
          issue_number: context.issue.number,
          owner: context.repo.owner,
          repo: context.repo.repo,
          labels: ["Widget"],
        });
      }

      // Check platforms for new extensions from PR diff
      platforms = await getPlatformsFromPullRequestDiff(extensionFolder, files, { github, context });

      // Add platform labels
      await addPlatformLabels(platforms, { github, context });

      // `Congratulations on your new Raycast extension! :rocket:\n\nWe will aim to make the initial review within five working days. Once the PR is approved and merged, the extension will be available on our Store.`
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

    // Check package.json tools first
    try {
      const packageJson = await getGitHubFile(`extensions/${extensionFolder}/package.json`, { github, context });
      const packageJsonObj = JSON.parse(packageJson);

      aiFilesOrToolsExist = !!packageJsonObj.tools;
      widgetsExist = hasWidgets(packageJsonObj);
      
      // Check platforms from existing package.json
      if (packageJsonObj.platforms && Array.isArray(packageJsonObj.platforms)) {
        platforms = packageJsonObj.platforms;
      }
    } catch {
      console.log(`No package.json tools for ${extensionFolder}`);
    }

    // For existing extensions, also check if package.json was modified in PR
    // This will override the existing platforms if they were changed
    const platformsFromPR = await getPlatformsFromPullRequestDiff(extensionFolder, files, { github, context });
    if (platformsFromPR.length > 0) {
      platforms = platformsFromPR;
      console.log(`Using platforms from PR diff: ${platforms.join(", ")}`);
    }

    // Only check AI files if no tools found in package.json
    if (!aiFilesOrToolsExist) {
      try {
        await getGitHubFile(`extensions/${extensionFolder}/ai.json`, { github, context });

        aiFilesOrToolsExist = true;
      } catch {
        console.log(`No ai.json for ${extensionFolder}`);
      }

      try {
        await getGitHubFile(`extensions/${extensionFolder}/ai.yaml`, { github, context });

        aiFilesOrToolsExist = true;
      } catch {
        console.log(`No ai.yaml for ${extensionFolder}`);
      }

      try {
        await getGitHubFile(`extensions/${extensionFolder}/ai.json5`, { github, context });

        aiFilesOrToolsExist = true;
      } catch {
        console.log(`No ai.json5 for ${extensionFolder}`);
      }
    }

    if (!aiFilesOrToolsExist) {
      // If we didn't find any AI files or tools in the package.json, let's check the PR diff
      aiFilesOrToolsExist = await checkForAiInPullRequestDiff(extensionFolder, files, { github, context });
    }

    if (aiFilesOrToolsExist) {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["AI Extension"],
      });
    }

    if (!widgetsExist) {
      // If the published package.json has no widgets, let's check the PR diff
      widgetsExist = await checkForWidgetsInPullRequestDiff(extensionFolder, files, { github, context });
    }

    if (widgetsExist) {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: ["Widget"],
      });
    }

    // Add platform labels for existing extensions
    await addPlatformLabels(platforms, { github, context });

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

async function getGitHubFile(path: string, { github, context }: API) {
  const { data } = await github.rest.repos.getContent({
    mediaType: {
      format: "raw",
    },
    owner: context.repo.owner,
    repo: context.repo.repo,
    path,
  });

  // @ts-ignore
  return data as string;
}

async function checkForAiInPullRequestDiff(
  extensionFolder: string,
  files: Files,
  { github, context }: API
) {
  let aiFilesOrToolsExist: boolean = false;

  for (const file of files) {
    const filePath = file.filename;

    // we only care about files in the extension folder
    if (!filePath.startsWith(`extensions/${extensionFolder}/`)) {
      continue;
    }

    if (filePath === `extensions/${extensionFolder}/package.json`) {
      try {
        // because it's a new extension, we need to get the content from the PR itself
        if (file.status === "added" || file.status === "modified") {
          const { data: content } = await github.rest.repos.getContent({
            mediaType: {
              format: "raw",
            },
            owner: context.repo.owner,
            repo: context.repo.repo,
            path: filePath,
            ref: context.head.sha,
          });

          const packageJsonObj = JSON.parse(content as unknown as string);

          aiFilesOrToolsExist = !!packageJsonObj.tools;
        }
      } catch {
        console.log(`Could not parse package.json for ${extensionFolder}`);
      }
    }

    if (file.status === "added" || file.status === "modified") {
      const aiFiles = ["ai.json", "ai.yaml", "ai.json5"];

      if (aiFiles.some((filename) => filePath === `extensions/${extensionFolder}/${filename}`)) {
        aiFilesOrToolsExist = true;
      }
    }
  }

  return aiFilesOrToolsExist;
}

function hasWidgets(packageJsonObj: { widgets?: unknown }) {
  return Array.isArray(packageJsonObj.widgets) && packageJsonObj.widgets.length > 0;
}

// https://developers.raycast.com/widgets/getting-started
async function checkForWidgetsInPullRequestDiff(
  extensionFolder: string,
  files: Files,
  { github, context }: API
) {
  const packageJsonPath = `extensions/${extensionFolder}/package.json`;
  const packageJsonFile = files.find(
    (file) => file.filename === packageJsonPath && (file.status === "added" || file.status === "modified")
  );

  if (!packageJsonFile) {
    return false;
  }

  try {
    const { data: content } = await github.rest.repos.getContent({
      mediaType: {
        format: "raw",
      },
      owner: context.repo.owner,
      repo: context.repo.repo,
      path: packageJsonPath,
      ref: context.head.sha,
    });

    return hasWidgets(JSON.parse(content as unknown as string));
  } catch {
    console.log(`Could not parse package.json for ${extensionFolder}`);
    return false;
  }
}

async function getPlatformsFromPullRequestDiff(
  extensionFolder: string,
  files: Files,
  { github, context }: API
): Promise<string[]> {
  for (const file of files) {
    const filePath = file.filename;

    // we only care about files in the extension folder
    if (!filePath.startsWith(`extensions/${extensionFolder}/`)) {
      continue;
    }

    if (filePath === `extensions/${extensionFolder}/package.json`) {
      try {
        // Check if package.json is added or modified in the PR
        if (file.status === "added" || file.status === "modified") {
          const { data: content } = await github.rest.repos.getContent({
            mediaType: {
              format: "raw",
            },
            owner: context.repo.owner,
            repo: context.repo.repo,
            path: filePath,
            ref: context.head.sha,
          });

          const packageJsonObj = JSON.parse(content as unknown as string);

          if (packageJsonObj.platforms && Array.isArray(packageJsonObj.platforms)) {
            return packageJsonObj.platforms;
          }
        }
      } catch {
        console.log(`Could not parse package.json for ${extensionFolder}`);
      }
    }
  }

  // Return empty array if no platforms found in PR diff
  return [];
}

async function addPlatformLabels(
  platforms: string[],
  { github, context }: API
) {
  // First, get all current labels on the PR
  const { data: currentLabels } = await github.rest.issues.listLabelsOnIssue({
    owner: context.repo.owner,
    repo: context.repo.repo,
    issue_number: context.issue.number,
  });

  // Find existing platform labels
  const existingPlatformLabels = currentLabels
    .filter(label => label.name.startsWith('platform: '))
    .map(label => label.name);

  // Create the new platform labels we want to add
  const newPlatformLabels = platforms.map(platform => `platform: ${platform}`);

  // Find labels to remove (existing ones not in new list)
  const labelsToRemove = existingPlatformLabels.filter(
    existingLabel => !newPlatformLabels.includes(existingLabel)
  );

  // Find labels to add (new ones not in existing list)
  const labelsToAdd = newPlatformLabels.filter(
    newLabel => !existingPlatformLabels.includes(newLabel)
  );

  // Remove labels that are no longer needed
  for (const labelToRemove of labelsToRemove) {
    try {
      await github.rest.issues.removeLabel({
        owner: context.repo.owner,
        repo: context.repo.repo,
        issue_number: context.issue.number,
        name: labelToRemove,
      });
      console.log(`Removed platform label: ${labelToRemove}`);
    } catch (error) {
      console.error(`Failed to remove platform label ${labelToRemove}:`, error);
    }
  }

  // Add only the new labels that don't already exist
  if (labelsToAdd.length > 0) {
    try {
      await github.rest.issues.addLabels({
        issue_number: context.issue.number,
        owner: context.repo.owner,
        repo: context.repo.repo,
        labels: labelsToAdd,
      });
      console.log(`Added platform labels: ${labelsToAdd.join(", ")}`);
    } catch (error) {
      console.error(`Failed to add platform labels:`, error);
    }
  }

  // Log summary of changes
  if (labelsToRemove.length === 0 && labelsToAdd.length === 0) {
    console.log(`No platform label changes needed. Current labels: ${existingPlatformLabels.join(", ")}`);
  }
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
