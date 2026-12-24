import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  List,
  confirmAlert,
  useNavigation,
} from "@raycast/api";
import {
  showFailureToast,
  useCachedPromise,
  useForm,
  usePromise,
} from "@raycast/utils";
import { LoadFailedEmptyView } from "./components/load-failed-view";
import { McpTool, callTool, isReadOnlyTool, listTools } from "./mcp/client";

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
    {
      // The default failure toast has a Retry action that would run the tool
      // again without the confirmation, so show a toast without one.
      onError: async (failure) => {
        await showFailureToast(failure, {
          title: `Could not call ${tool.name}`,
        });
      },
    },
  );
  const retryWarning = isReadOnlyTool(tool)
    ? ""
    : "\n\nThe change may still have been made. Check Wispr Flow before you call this tool again.";
  const body = error
    ? `**Error:** ${error.message}${retryWarning}`
    : (data ?? "");
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={tool.name}
      markdown={error ? body : "```json\n" + body + "\n```"}
      actions={
        <ActionPanel>
          {data && (
            <Action.CopyToClipboard
              title="Copy Result"
              icon={Icon.CopyClipboard}
              content={data}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

function CallToolForm({ tool }: { tool: McpTool }) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ args: string }>({
    initialValues: { args: skeletonArguments(tool) },
    async onSubmit(values) {
      if (!isReadOnlyTool(tool)) {
        const confirmed = await confirmAlert({
          title: `Call ${tool.name}?`,
          message: "It may add or change data in your Wispr Flow account.",
          primaryAction: {
            title: "Call Tool",
            style: Alert.ActionStyle.Destructive,
          },
        });
        if (!confirmed) return;
      }
      push(<ToolResult tool={tool} args={values.args} />);
    },
    validation: {
      args: (value) => {
        try {
          const parsed: unknown = JSON.parse(value || "{}");
          if (
            typeof parsed !== "object" ||
            parsed === null ||
            Array.isArray(parsed)
          ) {
            return "Arguments must be a JSON object.";
          }
        } catch {
          return "Arguments must be valid JSON.";
        }
      },
    },
  });
  return (
    <Form
      navigationTitle={`Call ${tool.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Call Tool"
            icon={Icon.Play}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Warning"
        text="This calls the tool on your Wispr Flow account. You are asked to confirm before any tool that may add or change data."
      />
      <Form.TextArea
        title="Arguments (JSON)"
        placeholder='{"meeting_id": "..."}'
        {...itemProps.args}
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
  const { data, isLoading, error, revalidate } = useCachedPromise(
    listTools,
    [],
  );
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Filter Wispr Flow tools by name"
    >
      {error && !data?.length ? (
        <LoadFailedEmptyView
          title="Could not load the tools"
          error={error}
          onRetry={revalidate}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Plug}
          title="No tools found"
          description="Connect your Wispr Flow account to see the tools it offers."
        />
      )}
      {(data ?? []).map((tool) => (
        <List.Item
          key={tool.name}
          title={tool.name}
          icon={isReadOnlyTool(tool) ? Icon.Eye : Icon.Pencil}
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
                icon={Icon.CopyClipboard}
                content={tool.name}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
