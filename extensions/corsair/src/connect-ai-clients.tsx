import { Action, ActionPanel, Icon, Image, Keyboard, List } from "@raycast/api";
import { getFavicon } from "@raycast/utils";

import { CorsairSection } from "./components/actions";
import { MCP_URL } from "./lib/oauth";

type Client = {
  id: string;
  name: string;
  icon: Image.ImageLike;
  steps: string;
  /** A one-click install link, where the client has one. */
  install?: { title: string; url: string };
  /** A command or config to copy. */
  copy?: { title: string; content: string };
  /** The client's own settings page. */
  settings?: { title: string; url: string };
};

const json = (value: unknown) => JSON.stringify(value, null, 2);
const base64 = (s: string) => Buffer.from(s).toString("base64");

const CLIENTS: Client[] = [
  {
    id: "raycast",
    name: "Raycast AI",
    icon: "extension-icon.png",
    steps: [
      "Built into this extension, for Raycast Pro. In AI Chat or Quick AI, type **@corsair** and ask anything, like:",
      "- _@corsair what needs my reply today?_",
      "- _@corsair open a GitHub issue for the bug Sam reported in #support_",
      "",
      "The first time, Raycast opens Corsair to sign in and pick a link. Type **@corsair** and choose **Search Records** to attach an email, issue or doc to the chat.",
      "",
      "Without Raycast AI, **Search Corsair** still answers questions in plain words, and every other client below works with your own AI plan.",
    ].join("\n"),
  },
  {
    id: "claude",
    name: "Claude",
    icon: getFavicon("https://claude.ai"),
    steps: [
      "1. In Claude, open **Plugins**, select **Add**, then **Add custom connector**.",
      `2. Name it Corsair, paste \`${MCP_URL}\` and select **Continue**.`,
      "3. Keep the settings Claude detects and select **Add**, then sign in to Corsair.",
      "",
      "On a Team or Enterprise plan, an owner adds connectors under Organization settings.",
    ].join("\n"),
    copy: { title: "Copy MCP URL", content: MCP_URL },
    settings: { title: "Open Claude", url: "https://claude.ai" },
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    icon: getFavicon("https://chatgpt.com"),
    steps: [
      `1. In ChatGPT, add a custom MCP server and paste \`${MCP_URL}\`.`,
      "2. Choose OAuth, then sign in to Corsair.",
      "",
      "On personal plans ChatGPT uses only the read tools of a custom server. Write tools need a Business or Enterprise workspace.",
    ].join("\n"),
    copy: { title: "Copy MCP URL", content: MCP_URL },
    settings: { title: "Open ChatGPT", url: "https://chatgpt.com" },
  },
  {
    id: "cursor",
    name: "Cursor",
    icon: getFavicon("https://cursor.com"),
    steps: [
      "Select **Add to Cursor**, or add this to `~/.cursor/mcp.json`:",
      "",
      "```json",
      json({ mcpServers: { corsair: { url: MCP_URL } } }),
      "```",
      "",
      "Cursor opens Corsair to sign in the first time it connects.",
    ].join("\n"),
    install: {
      title: "Add to Cursor",
      url: `cursor://anysphere.cursor-deeplink/mcp/install?name=corsair&config=${base64(JSON.stringify({ url: MCP_URL }))}`,
    },
    copy: { title: "Copy Config", content: json({ mcpServers: { corsair: { url: MCP_URL } } }) },
  },
  {
    id: "vscode",
    name: "VS Code",
    icon: getFavicon("https://code.visualstudio.com"),
    steps: [
      "Select **Add to VS Code**, or add this to `.vscode/mcp.json`:",
      "",
      "```json",
      json({ servers: { corsair: { type: "http", url: MCP_URL } } }),
      "```",
      "",
      "VS Code signs you in when it first connects.",
    ].join("\n"),
    install: {
      title: "Add to VS Code",
      url: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "corsair", type: "http", url: MCP_URL }))}`,
    },
    copy: { title: "Copy Config", content: json({ servers: { corsair: { type: "http", url: MCP_URL } } }) },
  },
  {
    id: "claude-code",
    name: "Claude Code",
    icon: getFavicon("https://claude.ai"),
    steps: [
      "Run this in your terminal, then run `/mcp` in Claude Code to sign in:",
      "",
      "```sh",
      `claude mcp add --scope user --transport http corsair ${MCP_URL}`,
      "```",
      "",
      "`--scope user` makes Corsair available in every project.",
    ].join("\n"),
    copy: { title: "Copy Command", content: `claude mcp add --scope user --transport http corsair ${MCP_URL}` },
  },
  {
    id: "codex",
    name: "Codex",
    icon: getFavicon("https://openai.com"),
    steps: [
      "Run this in your terminal. Codex opens Corsair to sign in:",
      "",
      "```sh",
      `codex mcp add corsair --url ${MCP_URL}`,
      "```",
      "",
      "To sign in again later, run `codex mcp login corsair`.",
    ].join("\n"),
    copy: { title: "Copy Command", content: `codex mcp add corsair --url ${MCP_URL}` },
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    icon: getFavicon("https://gemini.google.com"),
    steps: [
      "Run this in your terminal, then run `/mcp auth corsair` to sign in:",
      "",
      "```sh",
      `gemini mcp add --transport http corsair ${MCP_URL}`,
      "```",
    ].join("\n"),
    copy: { title: "Copy Command", content: `gemini mcp add --transport http corsair ${MCP_URL}` },
  },
  {
    id: "zed",
    name: "Zed",
    icon: getFavicon("https://zed.dev"),
    steps: [
      "Add this to your Zed settings. Zed signs you in when it first connects.",
      "",
      "```json",
      json({ context_servers: { corsair: { url: MCP_URL } } }),
      "```",
    ].join("\n"),
    copy: { title: "Copy Config", content: json({ context_servers: { corsair: { url: MCP_URL } } }) },
  },
];

export default function ConnectAIClients() {
  return (
    <List isShowingDetail searchBarPlaceholder="Find your AI client">
      {CLIENTS.map((client) => (
        <List.Item
          key={client.id}
          icon={client.icon}
          title={client.name}
          detail={<List.Item.Detail markdown={`## ${client.name}\n\n${client.steps}`} />}
          actions={
            <ActionPanel>
              {client.install && (
                <Action.Open title={client.install.title} icon={Icon.Download} target={client.install.url} />
              )}
              {client.copy && (
                <Action.CopyToClipboard
                  title={client.copy.title}
                  content={client.copy.content}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              {client.settings && <Action.OpenInBrowser title={client.settings.title} url={client.settings.url} />}
              {client.copy?.content !== MCP_URL && (
                <Action.CopyToClipboard
                  title="Copy MCP URL"
                  content={MCP_URL}
                  shortcut={client.copy ? undefined : Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action.OpenInBrowser title="Read Setup Docs" url="https://docs.corsair.dev/cloud/mcp" icon={Icon.Book} />
              <CorsairSection />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
