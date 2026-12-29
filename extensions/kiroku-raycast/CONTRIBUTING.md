# Maintainer notes

## Validate

Use Bun locally. Keep `package-lock.json` committed because Raycast's Store CI uses npm, and keep `bun.lock` committed for this workflow:

```sh
bun install --frozen-lockfile
bun run lint
bun run build
```

Open the extension in Raycast and confirm the Quick Memo command works with a Kiroku server before submitting. Store screenshots can be added from Raycast's **Capture Window** command; use the same background and avoid real tokens or private memo content.

## Submit to the Raycast Store

1. Add the GitHub repository secret `RAYCAST_GITHUB_ACCESS_TOKEN`. It must be a GitHub access token the Raycast CLI can use to create its pull request.
2. Confirm `author` in `package.json` matches the publisher's Raycast account username.
3. Run the validation commands above.
4. Run the **Publish Raycast extension** workflow manually or publish a GitHub release tagged `raycast-v<extension-version>` (for example, `raycast-v1.0.0`). Only GitHub actor `BlankRiser` passes the workflow's author gate. Other Kiroku release tags will not trigger a submission.
5. Review the pull request opened against `raycast/extensions` and respond to review feedback.

Raycast publishes the extension to its Store after the pull request is accepted and merged. Store publication is what lets users install the extension without downloading this repository.
