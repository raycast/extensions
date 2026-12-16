# Table of contents

- [Introduction](README.md)

## Basics

- [Getting Started](basics/getting-started.md)
- [Create Your First Extension](basics/create-your-first-extension.md)
- [Contribute to an Extension](basics/contribute-to-an-extension.md)
- [Prepare an Extension for Store](basics/prepare-an-extension-for-store.md)
- [Publish an Extension](basics/publish-an-extension.md)
- [Unpublish an Extension](basics/unpublish-an-extension.md)
- [Debug an Extension](basics/debug-an-extension.md)
- [Install an Extension](basics/install-an-extension.md)
- [Review an Extension in a Pull Request](basics/review-pullrequest.md)

## AI

- [Getting Started](ai/getting-started.md)
- [Create an AI Extension](ai/create-an-ai-extension.md)
- [Learn Core Concepts of AI Extensions](ai/learn-core-concepts-of-ai-extensions.md)
- [Evals](ai/evals.md)
- [Follow Best Practices for AI Extensions](ai/follow-best-practices-for-ai-extensions.md)
- [Provide AI Models](ai/provide-ai-models.md)

## Widgets

- [Getting Started](widgets/getting-started.md)
- [Create Your First Widget](widgets/create-your-first-widget.md)
- [Lifecycle](widgets/lifecycle.md)

## Teams

- [Getting Started](teams/getting-started.md)
- [Publish a Private Extension](teams/publish-a-private-extension.md)
- [Collaborate on Private Extensions](teams/collaborate-on-private-extensions.md)

## Examples

- [Doppler Share Secrets](examples/doppler.md)
- [Hacker News](examples/hacker-news.md)
- [Todo List](examples/todo-list.md)
- [Spotify Controls](examples/spotify-controls.md)

## Information

- [Terminology](information/terminology.md)
- [File Structure](information/file-structure.md)
- [Manifest](information/manifest.md)
- [Lifecycle](information/lifecycle/README.md)
  - [Arguments](information/lifecycle/arguments.md)
  - [Background Refresh](information/lifecycle/background-refresh.md)
  - [Deeplinks](information/lifecycle/deeplinks.md)
- [Best Practices](information/best-practices.md)
- [Developer Tools](information/developer-tools/README.md)
  - [Manage Extensions Command](information/developer-tools/manage-extensions-command.md)
  - [CLI](information/developer-tools/cli.md)
  - [ESLint](information/developer-tools/eslint.md)
  - [Forked Extensions (community tool)](information/developer-tools/forked-extensions.md)
  - [VS Code (community tool)](information/developer-tools/vscode.md)
  - [Templates](information/developer-tools/templates.md)
- [Security](information/security.md)
- [Versioning](information/versioning.md)

## API Reference

- [AI](api-reference/ai.md)
- [Browser Extension](api-reference/browser-extension.md)
- [Cache](api-reference/cache.md)
- [Command](api-reference/command.md)
- [Clipboard](api-reference/clipboard.md)
- [Environment](api-reference/environment.md)
- [Feedback](api-reference/feedback/README.md)
  - [Alert](api-reference/feedback/alert.md)
  - [HUD](api-reference/feedback/hud.md)
  - [Toast](api-reference/feedback/toast.md)
- [Keyboard](api-reference/keyboard.md)
- [Menu Bar Commands](api-reference/menu-bar-commands.md)
- [OAuth](api-reference/oauth.md)
- [Preferences](api-reference/preferences.md)
- [Storage](api-reference/storage.md)
- [System Utilities](api-reference/utilities.md)
- [User Interface](api-reference/user-interface/README.md)
  - [Action Panel](api-reference/user-interface/action-panel.md)
  - [Actions](api-reference/user-interface/actions.md)
  - [Detail](api-reference/user-interface/detail.md)
  - [Form](api-reference/user-interface/form.md)
  - [List](api-reference/user-interface/list.md)
  - [Grid](api-reference/user-interface/grid.md)
  - [Colors](api-reference/user-interface/colors.md)
  - [Icons & Images](api-reference/user-interface/icons-and-images.md)
  - [Navigation](api-reference/user-interface/navigation.md)
- [Raycast Window & Search Bar](api-reference/window-and-search-bar.md)
- [Tool](api-reference/tool.md)
- [Widget](api-reference/widget.md)
- [Window Management](api-reference/window-management.md)

## Utilities

- [Getting Started](utils-reference/getting-started.md)
- [Functions](utils-reference/functions/README.md)
  - [createDeeplink](utils-reference/functions/createDeeplink.md)
  - [executeSQL](utils-reference/functions/executeSQL.md)
  - [runAppleScript](utils-reference/functions/runAppleScript.md)
  - [runPowerShellScript](utils-reference/functions/runPowerShellScript.md)
  - [showFailureToast](utils-reference/functions/showFailureToast.md)
  - [withCache](utils-reference/functions/withCache.md)
- [Icons](utils-reference/icons/README.md)
  - [getAvatarIcon](utils-reference/icons/getAvatarIcon.md)
  - [getFavicon](utils-reference/icons/getFavicon.md)
  - [getProgressIcon](utils-reference/icons/getProgressIcon.md)
- [OAuth Utils](utils-reference/oauth/README.md)
  - [OAuthService](utils-reference/oauth/OAuthService.md)
  - [withAccessToken](utils-reference/oauth/withAccessToken.md)
  - [getAccessToken](utils-reference/oauth/getAccessToken.md)
  - [Getting a Google client ID](utils-reference/oauth/getting-google-client-id.md)
- [React hooks](utils-reference/react-hooks/README.md)
  - [useCachedState](utils-reference/react-hooks/useCachedState.md)
  - [usePromise](utils-reference/react-hooks/usePromise.md)
  - [useCachedPromise](utils-reference/react-hooks/useCachedPromise.md)
  - [useFetch](utils-reference/react-hooks/useFetch.md)
  - [useForm](utils-reference/react-hooks/useForm.md)
  - [useExec](utils-reference/react-hooks/useExec.md)
  - [useSQL](utils-reference/react-hooks/useSQL.md)
  - [useAI](utils-reference/react-hooks/useAI.md)
  - [useFrecencySorting](utils-reference/react-hooks/useFrecencySorting.md)
  - [useStreamJSON](utils-reference/react-hooks/useStreamJSON.md)
  - [useLocalStorage](utils-reference/react-hooks/useLocalStorage.md)

## Misc

- [Changelog](changelog.md)
- [Migration](migration/README.md)
  - [v1.28.0](migration/v1.28.0.md)
  - [v1.31.0](migration/v1.31.0.md)
  - [v1.37.0](migration/v1.37.0.md)
  - [v1.42.0](migration/v1.42.0.md)
  - [v1.48.8](migration/v1.48.8.md)
  - [v1.50.0](migration/v1.50.0.md)
  - [v1.51.0](migration/v1.51.0.md)
  - [v1.59.0](migration/v1.59.0.md)
- [FAQ](faq.md)
