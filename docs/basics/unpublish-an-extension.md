---
description: Learn how to remove your extension from the Raycast Store.
---

# Unpublish an Extension

Unpublishing an extension removes it from the [Raycast Store](https://raycast.com/store), so people can no longer find or install it there. To do this, open a pull request that deletes the extension from our [`raycast/extensions`](https://github.com/raycast/extensions) repository. Once the pull request is merged, we take care of the rest.

{% hint style="info" %}
To bring your extension back to the Store, you'll need to [publish it again](publish-an-extension.md) and go through another review.
{% endhint %}

## Before you unpublish

Unpublishing is a good fit when:

- the service or API your extension depends on has shut down,
- the extension no longer works and won't be maintained, or
- its functionality has moved into another extension.

If you'd just like help maintaining your extension, consider asking for contributors in [our community](https://raycast.com/community) first. Other developers can [contribute to your extension](contribute-to-an-extension.md) and keep it alive.

## Open a pull request

1. [Fork our repository](https://docs.github.com/en/get-started/quickstart/fork-a-repo) or sync your existing fork with the `main` branch of `raycast/extensions` on GitHub.
2. Clone your fork and open its directory. Replace `YOUR-USERNAME` with your GitHub username. If you've already cloned your fork, open its directory and skip to step 3.

   ```bash
   git clone https://github.com/YOUR-USERNAME/extensions.git
   cd extensions
   ```

3. Update your local `main` branch and create a branch for the removal. In the commands below, replace `my-extension` with your extension's folder name.

   ```bash
   git checkout main
   git pull --ff-only origin main
   git checkout -b remove-my-extension
   ```

4. Delete only your extension's folder, commit the change, and push your branch. Replace `My Extension` with your extension's title.

   ```bash
   git rm -r extensions/my-extension
   git commit -m "Remove My Extension"
   git push origin remove-my-extension
   ```

5. [Open a pull request](https://docs.github.com/en/github/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork) into our `main` branch, with a title such as `Remove My Extension`.

After the pull request is merged, our bot updates `.github/CODEOWNERS` and the extension folder mapping in `.github/extensionName2Folder.json`. You don't need to edit either file.

## Explain why

In the pull request description, tell us why you're unpublishing the extension, for example "The service has shut down" or "I can no longer maintain this extension." If you're not the extension's author, link to the discussion or issue that shows why it should be removed. This helps us process the request quickly.

## Waiting for review

A maintainer reviews the pull request. Once it's merged, the extension is removed from the Raycast Store.

{% hint style="info" %}
If something is unclear, ask us in [our community](https://raycast.com/community).
{% endhint %}
