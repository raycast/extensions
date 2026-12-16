import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import { McpTool, callTool, listTools } from "./mcp/client";

/** Builds a starting JSON object from the required fields of a tool's input schema. */
function skeletonArguments(tool: McpTool): string {
  const schema = tool.inputSchema as
    | {
        properties?: Record<string, { type?: string }>;
        required?: string[];
      }
    | undefined;
  const skeleton: Record<string, unknown> = {};
  for (const key of schema?.required ?? []) {
    const type = schema?.properties?.[key]?.type;
    skeleton[key] =
      type === "array"
        ? []
        : type === "object"
          ? {}
          : type === "integer" || type === "number"
            ? 0
            : type === "boolean"
              ? false
              : "";
  }
  return JSON.stringify(skeleton, null, 2);
}

function ToolResult({ tool, args }: { tool: McpTool; args: string }) {
  const { data, isLoading, error } = usePromise(
    async (name: string, json: string) => {
      const result = await callTool(name, JSON.parse(json || "{}"));
      return result.json !== undefined
        ? JSON.stringify(result.json, null, 2)
        : result.text;
    },
    [tool.name, args],
  );
  const body = error ? `**Error:** ${error.message}` : (data ?? "");
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={tool.name}
      markdown={error ? body : "```json\n" + body + "\n```"}
      actions={
        <ActionPanel>
          {data && (
            <Action.CopyToClipboard title="Copy Result" content={data} />
          )}
        </ActionPanel>
      }
    />
  );
}

function CallToolForm({ tool }: { tool: McpTool }) {
  const { push } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      navigationTitle={`Call ${tool.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Call Tool"
            icon={Icon.Play}
            onSubmit={(values: { args: string }) => {
              try {
                const parsed = JSON.parse(values.args || "{}");
                if (typeof parsed !== "object" || Array.isArray(parsed)) {
                  throw new Error("Arguments must be a JSON object.");
                }
                setError(undefined);
                push(<ToolResult tool={tool} args={values.args} />);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Warning"
        text="This calls the tool on your Wispr Flow account straight away. Tools that add or change data will do so."
      />
      <Form.TextArea
        id="args"
        title="Arguments (JSON)"
        defaultValue={skeletonArguments(tool)}
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

function toolMarkdown(tool: McpTool): string {
  return [
    `# ${tool.title ?? tool.name}`,
    `\`${tool.name}\``,
    tool.description ?? "_No description._",
    "## Input schema",
    "```json\n" + JSON.stringify(tool.inputSchema ?? {}, null, 2) + "\n```",
  ].join("\n\n");
}

export default function Command() {
  const { data, isLoading } = useCachedPromise(listTools, []);
  return (
    <List isLoading={isLoading} isShowingDetail>
      <List.EmptyView
        icon={Icon.Plug}
        title="No tools found"
        description="Connect your Wispr Flow account to see the tools it offers."
      />
      {(data ?? []).map((tool) => (
        <List.Item
          key={tool.name}
          title={tool.name}
          icon={
            tool.annotations?.readOnlyHint === false ||
            !/^(get|list|search|resolve)_/.test(tool.name)
              ? Icon.Pencil
              : Icon.Eye
          }
          detail={<List.Item.Detail markdown={toolMarkdown(tool)} />}
          actions={
            <ActionPanel>
              <Action.Push
                title="Call Tool"
                icon={Icon.Play}
                target={<CallToolForm tool={tool} />}
              />
              <Action.CopyToClipboard
                title="Copy Tool Name"
                content={tool.name}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
