import { Action, ActionPanel, Icon, type Image } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import type { Repository } from "@/types";

// No VS Code domain serves the VS Code logo as its favicon (code.visualstudio.com serves Microsoft's).
export const VSCODE_ICON = "vscode-action-icon.png";

const WEB_IDES: { title: string; baseUrl: string; icon: Image.ImageLike }[] = [
  { title: "GitHub Dev", baseUrl: "https://github.dev/", icon: getFavicon("https://github.dev") },
  { title: "VS Code Web", baseUrl: "https://vscode.dev/github/", icon: VSCODE_ICON },
  { title: "CodeSandbox", baseUrl: "https://codesandbox.io/s/github/", icon: getFavicon("https://codesandbox.io") },
  { title: "DeepWiki", baseUrl: "https://deepwiki.com/", icon: getFavicon("https://deepwiki.com") },
  { title: "Replit", baseUrl: "https://replit.com/github/", icon: getFavicon("https://replit.com") },
  // gitpod.io has no favicon of its own; the www host does.
  { title: "Gitpod", baseUrl: "https://gitpod.io/#https://github.com/", icon: getFavicon("https://www.gitpod.io") },
  {
    title: "Sourcegraph",
    baseUrl: "https://sourcegraph.com/github.com/",
    icon: getFavicon("https://sourcegraph.com"),
  },
  {
    title: "VS Code Remote Repositories",
    baseUrl: "vscode://GitHub.remotehub/open?url=https://github.com/",
    icon: VSCODE_ICON,
  },
].sort((a, b) => a.title.localeCompare(b.title));

export function OpenInWebIDEAction(props: { repository: Repository; onOpen: () => void }) {
  return (
    <ActionPanel.Submenu icon={Icon.Globe} title="Open in">
      {WEB_IDES.map((ide) => (
        <Action.OpenInBrowser
          key={ide.title}
          title={ide.title}
          icon={ide.icon}
          url={ide.baseUrl + props.repository.nameWithOwner}
          onOpen={props.onOpen}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
