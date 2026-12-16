import type { Action } from "@raycast/api";
import type { RegistryEntry } from "./types";

export function getRaycastServer(entry: RegistryEntry): Action.InstallMCPServer.Props["server"] {
  const server = { name: entry.title, description: entry.description };

  if (entry.remoteUrl) {
    // The Raycast API calls its remote HTTP transport "sse", including Streamable HTTP.
    return {
      ...server,
      transport: "sse",
      url: entry.remoteUrl,
      ...(entry.headers ? { headers: entry.headers } : {}),
    };
  }

  return { ...server, transport: "stdio", ...entry.configuration };
}

export function getSetupMarkdown(entry: RegistryEntry): string {
  const localSetup = getLocalSetupMarkdown(entry.configuration.command);

  if (entry.remoteUrl) {
    const raycastAuth = entry.headers
      ? "Replace placeholder values in the HTTP headers, including any API key."
      : "Complete sign-in when prompted.";
    return `## Raycast\n\nRaycast connects directly to this server. ${raycastAuth} Node.js is not required in Raycast.\n\n## Other clients\n\nClaude, Cursor, and Windsurf use the local proxy command shown in the details.\n\n${localSetup}`;
  }

  if (entry.apiKeyUrl) {
    const keySetup = `[Get an API key](${entry.apiKeyUrl}) and replace the placeholder in the server's environment variables.`;
    return [localSetup, keySetup].filter(Boolean).join("\n\n");
  }
  return localSetup;
}

function getLocalSetupMarkdown(command: string): string {
  switch (command) {
    case "npx":
      return "Requires [Node.js with npm](https://nodejs.org/en/download), which provides `npx`. If installation fails with `spawn npx ENOENT`, check that `node --version` and `npx --version` work in Terminal, then restart the client application. If needed, set the server command to the full path returned by `command -v npx` and include the Node.js directory in the server's `PATH`.";
    case "kilobat":
      return "Requires macOS 14+ and the separately installed [Kilobat CLI](https://github.com/seifip/kilobat-cli). Homebrew builds require Xcode 16+. If the client cannot find `kilobat`, restart it or set the command to the full path from `command -v kilobat`. Some tools require macOS permissions or the separately distributed desktop app; some change settings and clients control tool approval.";
    case "fission_cli":
      return "Requires the separately installed [Fission CLI](https://github.com/fission-systems/Fission): `brew install fission-systems/tap/fission-cli`, or the archive for your platform from the [latest release](https://github.com/fission-systems/Fission/releases/latest). Check that `fission_cli --version` works in Terminal. If the client cannot find `fission_cli`, restart it or set the command to the full path from `command -v fission_cli`.";
    case "uvx":
      return "Requires [uv](https://docs.astral.sh/uv/getting-started/installation/), which provides `uvx`. Check that `uvx --version` works in Terminal, then restart the client application. If needed, set the server command to the full path returned by `command -v uvx`.";
    default:
      return "";
  }
}
