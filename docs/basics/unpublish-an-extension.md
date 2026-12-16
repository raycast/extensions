---
description: Learn how to remove your extension from the Raycast Store.
---

# Unpublish an Extension

Unpublishing an extension removes it from the [Raycast Store](https://raycast.com/store), so people can no longer find or install it. To do this, open a pull request that deletes the extension from our [`raycast/extensions`](https://github.com/raycast/extensions) repository. Once the pull request is merged, we take care of the rest.

{% hint style="info" %}
Unpublishing can't be undone with a single click. If you want to bring the extension back later, you'll have to [publish it again](publish-an-extension.md) and go through review.
{% endhint %}

## Before you unpublish

Unpublishing is a good fit when:

- the service or API your extension depends on has shut down,
- the extension no longer works and won't be maintained, or
- its functionality has moved into another extension.

If you'd just like help maintaining your extension, consider asking for contributors in [our community](https://raycast.com/community) first. Other developers can [contribute to your extension](contribute-to-an-extension.md) and keep it alive.

## Open a pull request

1. [Fork our repository](https://docs.github.com/en/get-started/quickstart/fork-a-repo) or update your existing fork from `main`.
2. Create a new branch and delete your extension's folder:

   ~~~bash
   git checkout -b remove-my-extension
   git rm -r extensions/my-extension
   git commit -m "Remove my-extension extension"
   git push origin remove-my-extension
   ~~~

3. [Open a pull request](https://docs.github.com/en/github/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request-from-a-fork) into our `main` branch, with a title such as `Remove My Extension extension`.

Only delete your extension's folder. You don't need to edit `CODEOWNERS` or any other repository files: our bot cleans those up automatically.

## Explain why

In the pull request description, tell us why you're unpublishing the extension, for example "The service has shut down" or "I can no longer maintain this extension." If you're not the extension's author, link to the discussion or issue that shows why it should be removed. This helps us process the request quickly.

## Waiting for review

A maintainer reviews the pull request. Once it's merged, the extension is removed from the Raycast Store. There is nothing else you need to do.

{% hint style="info" %}
If something is unclear, ask us in [our community](https://raycast.com/community).
{% endhint %}
