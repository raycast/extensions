import { Action, ActionPanel, Form, getPreferenceValues, Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";
import {
  ClaudeScope,
  claudeCommand,
  codexCommand,
  kiroLink,
  parseEnvLines,
  parseServer,
  vscodeInstallLink,
} from "./mcp";

type OutputId = "vscode" | "kiro" | "claude" | "codex" | "kiroBadge";

type Output = {
  id: OutputId;
  title: string;
  subtitle: string;
  content: string;
  icon: Icon;
  openUrl?: string;
};

type GeneratedOutputs = {
  claude: string;
  kiro: string;
  vscode: string;
  codex: string;
};

function createOutputs(ok: GeneratedOutputs): Output[] {
  return [
    {
      id: "vscode",
      title: "VS Code / GitHub Copilot install link",
      subtitle: "Install link",
      content: ok.vscode,
      icon: Icon.Link,
      openUrl: ok.vscode,
    },
    {
      id: "kiro",
      title: "Kiro install link",
      subtitle: "Install link",
      content: ok.kiro,
      icon: Icon.Link,
      openUrl: ok.kiro,
    },
    {
      id: "claude",
      title: "Claude Code setup command",
      subtitle: "Terminal command",
      content: ok.claude,
      icon: Icon.Terminal,
    },
    {
      id: "codex",
      title: "OpenAI Codex setup command",
      subtitle: "Terminal command",
      content: ok.codex,
      icon: Icon.Terminal,
    },
    {
      id: "kiroBadge",
      title: "Kiro Markdown badge",
      subtitle: "Markdown snippet",
      content: `[![Add to Kiro](https://kiro.dev/images/add-to-kiro.svg)](${ok.kiro})`,
      icon: Icon.Image,
    },
  ];
}

function OutputList({ outputs, defaultOutput }: { outputs: Output[]; defaultOutput: OutputId }) {
  return (
    <List
      navigationTitle="Generated MCP Outputs"
      searchBarPlaceholder="Filter generated outputs"
      selectedItemId={outputs.some((output) => output.id === defaultOutput) ? defaultOutput : outputs[0]?.id}
    >
      {outputs.map((output) => (
        <List.Item
          key={output.id}
          id={output.id}
          title={output.title}
          subtitle={output.subtitle}
          icon={output.icon}
          detail={<List.Item.Detail markdown={`## ${output.title}\n\n\`\`\`\n${output.content}\n\`\`\``} />}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title={`Copy ${output.title}`} content={output.content} />
              {output.openUrl && <Action.OpenInBrowser title="Open Install Link" url={output.openUrl} />}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function Command() {
  const [input, setInput] = useState("");
  const [name, setName] = useState("");
  const [envText, setEnvText] = useState("");
  const [scope, setScope] = useState<ClaudeScope>("user");

  const { ok, error } = useMemo(() => {
    if (!input.trim()) return {};
    const parsed = parseServer(input, name);
    if ("error" in parsed) return { error: parsed.error };
    const parsedEnv = parseEnvLines(envText);
    if ("error" in parsedEnv) return { error: parsedEnv.error };
    parsed.env = { ...parsed.env, ...parsedEnv.env };
    return {
      ok: {
        server: parsed,
        claude: claudeCommand(parsed, scope),
        kiro: kiroLink(parsed),
        vscode: vscodeInstallLink(parsed),
        codex: codexCommand(parsed),
      },
    };
  }, [input, name, scope, envText]);

  const defaultOutput = (getPreferenceValues<Preferences.Generate>().defaultOutput || "vscode") as OutputId;

  return (
    <Form
      actions={
        ok && (
          <ActionPanel>
            <Action.Push
              title="Review Generated Outputs"
              icon={Icon.List}
              target={<OutputList outputs={createOutputs(ok)} defaultOutput={defaultOutput} />}
            />
          </ActionPanel>
        )
      }
    >
      <Form.TextArea
        id="command"
        title="MCP Server"
        placeholder="npx -y @modelcontextprotocol/server-postgres   or   https://mcp.example.com/mcp"
        info="Enter a local (stdio) launch command or one HTTP/HTTPS URL. Generates install links where supported and setup commands otherwise: Claude Code, Kiro, VS Code/GitHub Copilot, and OpenAI Codex."
        value={input}
        onChange={setInput}
        autoFocus
      />
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Auto-detected"
        info="Optional server name. Leave empty to infer it from the command or URL."
        value={name}
        onChange={setName}
      />
      <Form.TextArea
        id="env"
        title="Environment"
        placeholder={"API_KEY=your-key\nLOG_LEVEL=info"}
        info="Optional. One KEY=value per line. Merged with any KEY=value prefix in the command. Only applies to local (stdio) servers."
        value={envText}
        onChange={setEnvText}
      />
      <Form.Dropdown
        id="scope"
        title="Claude Scope"
        info="Passed to `claude mcp add --scope`. User: all your projects. Project: shared via Claude’s `.mcp.json`. Local: this project only, private to you."
        value={scope}
        onChange={(v) => setScope(v as ClaudeScope)}
      >
        <Form.Dropdown.Item value="user" title="User" />
        <Form.Dropdown.Item value="project" title="Project" />
        <Form.Dropdown.Item value="local" title="Local" />
      </Form.Dropdown>
      <Form.Separator />
      {error && <Form.Description title="Error" text={error} />}
      {ok && (
        <>
          <Form.Description title="Type" text={ok.server.kind === "http" ? "HTTP (remote)" : "stdio (local)"} />
          {ok.server.kind === "http" && Object.keys(ok.server.env).length > 0 && (
            <Form.Description title="Note" text="Environment variables are ignored for HTTP servers." />
          )}
          <Form.Description title="Name" text={ok.server.name} />
          <Form.Description title="Next step" text="Press ⌘↵ to review generated outputs, then press Return to copy the selected output." />
        </>
      )}
    </Form>
  );
}
