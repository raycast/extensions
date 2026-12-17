---
description: Learn how to remove your extension from the Raycast Store.
---

# Unpublish an Extension

To remove your extension from the [Raycast Store](https://raycast.com/store), open a pull request in [`raycast/extensions`](https://github.com/raycast/extensions) to deprecate it. This gives people who have the extension installed a chance to see a notice before a maintainer removes it from the Store.

{% hint style="info" %}
To bring your extension back to the Store, you'll need to [publish it again](publish-an-extension.md) and go through another review.
{% endhint %}

## Before you unpublish

Unpublishing is a good fit when:

- the service or API your extension depends on has shut down,
- the extension no longer works and won't be maintained, or
- its functionality has moved into another extension.

If you'd just like help maintaining your extension, consider asking for contributors in [our community](https://raycast.com/community) first. Other developers can [contribute to your extension](contribute-to-an-extension.md) and keep it alive.

## Deprecate your extension

1. [Fork our repository](https://docs.github.com/en/get-started/quickstart/fork-a-repo) or sync your existing fork with the `main` branch of `raycast/extensions` on GitHub.
2. Clone your fork and open its directory. Replace `YOUR-USERNAME` with your GitHub username. If you've already cloned your fork, open its directory and skip to step 3.

   ```bash
   git clone https://github.com/YOUR-USERNAME/extensions.git
   cd extensions
   ```

3. Update your local `main` branch and create a branch for the deprecation. In the commands below, replace `my-extension` with your extension's folder name.

   ```bash
   git checkout main
   git pull --ff-only origin main
   git checkout -b deprecate-my-extension
   ```

4. Check each command's `mode` in `package.json` and replace its usual behavior with a deprecation notice. Keep the mode unchanged and use your extension's name in place of `My Extension`.

   For a `view` command, show the notice in a `List.EmptyView`.

   ```tsx
   import { Icon, List } from "@raycast/api";

   export default function Command() {
     return (
       <List>
         <List.EmptyView
           icon={Icon.Warning}
           title="My Extension Is Deprecated"
           description="My Extension is deprecated and is being removed from the Raycast Store. You can uninstall this extension in Raycast Settings."
         />
       </List>
     );
   }
   ```

   For a `menu-bar` command, return a [`MenuBarExtra`](../api-reference/menu-bar-commands.md) with a warning icon and show the notice in its menu.

   ```tsx
   import { Icon, MenuBarExtra } from "@raycast/api";

   export default function Command() {
     return (
       <MenuBarExtra icon={Icon.Warning} tooltip="My Extension Is Deprecated">
         <MenuBarExtra.Item title="My Extension Is Deprecated" />
         <MenuBarExtra.Item title="My Extension is being removed from the Raycast Store." />
         <MenuBarExtra.Item title="You can uninstall it in Raycast Settings." />
       </MenuBarExtra>
     );
   }
   ```

   For a `no-view` command, replace its usual action with a call to [`showHUD`](../api-reference/feedback/hud.md) to display the same message when someone runs it.

5. Add an entry at the top of your extension's `CHANGELOG.md`, below the main heading. Leave `{PR_MERGE_DATE}` in place. It will be replaced with the [merge date](prepare-an-extension-for-store.md#version-history) automatically.

   ```md
   ## [Deprecated] - {PR_MERGE_DATE}

   - Replace the extension's commands with a deprecation notice ahead of its removal from the Raycast Store.
   ```

6. Commit your changes and push the branch to your fork.

   ```bash
   git add extensions/my-extension
   git commit -m "chore: deprecate My Extension"
   git push origin deprecate-my-extension
   ```

7. [Open a pull request](https://docs.github.com/en/github/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork) into our `main` branch, with a title such as `Deprecate My Extension`.

## Explain why

In the pull request description, tell us why you're unpublishing the extension, for example "The service has shut down" or "I can no longer maintain this extension." If you're not the extension's author, link to the discussion or issue that shows why it should be removed. Your explanation helps maintainers decide whether a deprecation period is needed.

## What happens next

A maintainer reviews and merges your pull request. People who have the extension installed receive the update and see the notice when they run a command or open its menu in the menu bar.

Maintainers remove the extension from the repository and the Raycast Store later. You don't need to open a second pull request. Leave `.github/CODEOWNERS` and `.github/extensionName2Folder.json` unchanged. Our bot updates both files after removal.

{% hint style="info" %}
If your extension needs to come down right away, explain why in the pull request description. Maintainers may remove it without a deprecation period if the service it depends on has shut down or if there are legal or security concerns.
{% endhint %}

{% hint style="info" %}
If something is unclear, ask us in [our community](https://raycast.com/community).
{% endhint %}
