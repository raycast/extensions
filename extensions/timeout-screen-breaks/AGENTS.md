# Releasing to the Raycast Store

The store version lives in [raycast/extensions](https://github.com/raycast/extensions) under `extensions/timeout-screen-breaks`. `npm run publish` copies this repo there through the fork [ShortyPing/raycast-extensions](https://github.com/ShortyPing/raycast-extensions) and opens a pull request. An update is live once Raycast has reviewed and merged that PR.

Everything in the repo root is copied, including this file. Don't commit anything that shouldn't be public.

## 1. Prepare

1. Add an entry at the top of `CHANGELOG.md`. Keep the placeholder as it is; `raycastbot` replaces it with the date when the PR is merged:

   ```md
   ## [Short Title] - {PR_MERGE_DATE}
   ```

2. Update `README.md` if commands, options or preferences changed.
3. Run the checks. `npm run build` also generates `raycast-env.d.ts`, which `tsc` needs.

   ```sh
   npm ci
   npm run build
   npx tsc --noEmit
   npm run lint
   ```

4. Test the changes in Raycast with `npm run dev`. The PR checklist asks for this, and the checks above don't cover it.
5. Commit and push. The working tree has to be clean for the next steps.

## 2. Sync the fork

Open the [fork](https://github.com/ShortyPing/raycast-extensions) and choose **Sync fork** > **Update branch**. This has to be done by hand in the browser: when upstream changed its GitHub workflows, publishing stops with this error, because Raycast's token lacks the `workflow` scope:

```
HTTP error: 422 - refusing to allow an OAuth App to create or update workflow
```

Agents: ask the user to do this. Don't work around it with other credentials.

## 3. Pull contributions

After every merged PR the store version has at least one commit that is missing here: the changelog date. Publishing refuses to continue until it is pulled:

```sh
npx @raycast/api@latest pull-contributions
```

This creates a `contributions/merge-<timestamp>` branch and merges it into the current one. That branch can start at the initial commit, in which case every file changed since the last release conflicts, even if nobody else touched it. To resolve this:

1. See what the store version really changed, compared with the commit that was last published (`<last-release>`):

   ```sh
   git diff <last-release> MERGE_HEAD
   ```

   Expect only the date in `CHANGELOG.md`. `.idea` and `assets/extension-icon.png` (left over from the initial commit) can show up too and don't matter.

2. Resolve the conflicts by keeping our version plus those changes. If they are already in our version:

   ```sh
   git checkout --ours -- $(git diff --name-only --diff-filter=U)
   git add -u
   ```

3. Check that `git diff --cached HEAD` shows only what you meant to bring in, then run `git merge --continue`.
4. Delete the `contributions/merge-…` branch.

Never squash or rebase this merge away. Without it in the history, the same conflicts can come back at the next release.

## 4. Publish

```sh
npm run publish
```

This pushes to `ext/timeout-screen-breaks` in the fork and opens a **draft** PR. Then, on the PR:

1. Describe the change for users, including anything that resets or moves an existing setting.
2. Add a screenshot or short recording for visible changes; it speeds up the review.
3. Go through the checklist. Agents: these are statements by the author, so only tick what was really done, or what the user told you to tick.
4. Mark it **Ready for review**. The first review can take 10 to 15 business days.

## 5. Review

Fix requested changes in this repo, not in the fork. Repeat the checks from step 1, commit, and run `npm run publish` again; it updates the open PR. Reply to the review comments afterwards.

## 6. Merge into main

`main` should match what was submitted. Fast-forward or use a normal merge, never a squash (see step 3):

```sh
git push origin <branch>:main
```

This only works as a fast-forward; merge `origin/main` into the branch first if it is rejected.
