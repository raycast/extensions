import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { openAppTool } from "./lib/open-app";

interface ToolEntry {
  id: string;
  title: string;
  subtitle: string;
  icon: Icon;
  keywords: string[];
}

const TOOLS: ToolEntry[] = [
  {
    id: "connstr",
    title: "Connection String",
    subtitle: "Parse, fix special characters, and export DB URIs",
    icon: Icon.Link,
    keywords: [
      "postgres",
      "postgresql",
      "mysql",
      "mongodb",
      "redis",
      "mssql",
      "dsn",
      "uri",
    ],
  },
  {
    id: "env",
    title: ".env & Escaper",
    subtitle: "Escape multiline secrets and audit .env files",
    icon: Icon.Document,
    keywords: [
      "env",
      "dotenv",
      "escape",
      "pem",
      "multiline",
      "shell",
      "docker",
    ],
  },
  {
    id: "scrub",
    title: "Secret Scrubber",
    subtitle: "Redact tokens, keys, and passwords before sharing",
    icon: Icon.Shield,
    keywords: ["redact", "sanitize", "pii", "logs", "token", "api key"],
  },
  {
    id: "jwt",
    title: "JWT & Auth",
    subtitle: "Decode JWT claims and Authorization headers offline",
    icon: Icon.Key,
    keywords: ["jwt", "bearer", "basic", "auth", "token", "claims"],
  },
  {
    id: "k8s",
    title: "K8s Secret",
    subtitle: "Convert Kubernetes Secret YAML data <-> stringData",
    icon: Icon.Box,
    keywords: ["kubernetes", "k8s", "yaml", "base64", "secret", "stringData"],
  },
  {
    id: "json",
    title: "JSON Diff",
    subtitle: "Format and structurally diff JSON payloads",
    icon: Icon.Code,
    keywords: ["json", "format", "pretty", "minify", "diff", "compare"],
  },
  {
    id: "auto",
    title: "Auto Detect Clipboard",
    subtitle: "Classify clipboard text and jump to the best matching tool",
    icon: Icon.Wand,
    keywords: ["auto", "detect", "smart", "clipboard"],
  },
];

export default function OpenToolCommand() {
  const handleAutoDetect = async () => {
    try {
      const text = (await Clipboard.readText())?.trim() ?? "";
      if (!text) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Clipboard is empty",
        });
        return;
      }
      await openAppTool("auto", true);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Auto Detect failed",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return (
    <List searchBarPlaceholder="Jump to an Open Dev Tools utility...">
      {TOOLS.map((tool) => (
        <List.Item
          key={tool.id}
          icon={tool.icon}
          title={tool.title}
          subtitle={tool.subtitle}
          keywords={tool.keywords}
          actions={
            <ActionPanel>
              {tool.id === "auto" ? (
                <Action
                  title="Auto Detect from Clipboard"
                  icon={Icon.Wand}
                  onAction={() => void handleAutoDetect()}
                />
              ) : (
                <>
                  <Action
                    title={`Open ${tool.title}`}
                    icon={Icon.AppWindow}
                    onAction={() => openAppTool(tool.id, false)}
                  />
                  <Action
                    title={`Open ${tool.title} with Clipboard`}
                    icon={Icon.Clipboard}
                    shortcut={Keyboard.Shortcut.Common.Open}
                    onAction={() => openAppTool(tool.id, true)}
                  />
                </>
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
