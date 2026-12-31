import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { entryNameError, renameChanges } from "../lib/entries";
import { buildMcpServer, describeMcpServer, McpFormValues, mcpFormValues } from "../lib/forms";
import { diffToChanges } from "../lib/migrations";
import { resolveRef, schemaAt } from "../lib/schema";
import type { Scope, ScopeState } from "../lib/scope";
import { commit } from "./commit";
import { EntryFormArgs, EntryList } from "./EntryList";
import { SectionHeader } from "./SectionHeader";

const BASE = ["mcp", "servers"];

export function McpServerList({
  scope,
  keys,
  onDidChange,
}: {
  scope: Scope;
  keys: string[];
  onDidChange?: () => void;
}) {
  return (
    <EntryList
      scope={scope}
      path={BASE}
      title="MCP Servers"
      noun="Server"
      icon={Icon.Plug}
      describe={describeMcpServer}
      renderForm={(args) => <McpServerForm {...args} />}
      header={(state: ScopeState, changed) => <SectionHeader state={state} title="MCP" keys={keys} changed={changed} />}
      onDidChange={onDidChange}
    />
  );
}

export function McpServerForm({ state, name, value, existing, onSaved }: EntryFormArgs) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<McpFormValues & { name: string }>({
    initialValues: { ...mcpFormValues(value ?? { type: "local" }), name: name ?? "" },
    validation: { name: (v) => entryNameError(v ?? "", existing, name) },
    async onSubmit() {
      // The hook's values, not the submitted ones: fields of the other server type aren't shown.
      const { name: serverName, ...fields } = values;
      const built = buildMcpServer(value, fields);
      if (!built.value) {
        for (const [key, error] of Object.entries(built.errors)) setValidationError(key as keyof McpFormValues, error);
        return false;
      }
      const changes =
        name && name !== serverName
          ? renameChanges(BASE, name, serverName, built.value)
          : name
            ? diffToChanges(value, built.value, [...BASE, serverName])
            : [{ path: [...BASE, serverName], value: built.value }];
      if (!(await commit(state.scope, changes, name ? `Saved ${serverName}` : `Added ${serverName}`))) return false;
      onSaved();
      pop();
    },
  });

  const local = values.type === "local";
  const sample = { mcp: { servers: { x: { type: values.type } } } };
  const protocolNode = resolveRef(
    state.schema.schema,
    schemaAt(state.schema.schema, [...BASE, "x", "protocol"], sample),
  );
  const protocols = (protocolNode?.enum ?? []).map(String);
  if (values.protocol && !protocols.includes(values.protocol)) protocols.push(values.protocol);
  return (
    <Form
      navigationTitle={name ? `Edit ${name}` : "Add MCP Server"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={name ? "Save Server" : "Add Server"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder="github"
        info="Tools from this server are named <name>_<tool>, which is also how permissions refer to them."
        {...itemProps.name}
      />
      <Form.Dropdown
        title="Type"
        id="type"
        value={values.type}
        onChange={(v) => setValue("type", v as McpFormValues["type"])}
      >
        <Form.Dropdown.Item title="Local (runs a command)" value="local" icon={Icon.Terminal} />
        <Form.Dropdown.Item title="Remote (URL)" value="remote" icon={Icon.Globe} />
      </Form.Dropdown>
      <Form.Checkbox label="Enabled" {...itemProps.enabled} />
      <Form.Separator />
      {local ? (
        <>
          <Form.TextField
            title="Command"
            placeholder="npx -y @modelcontextprotocol/server-everything"
            info="The program and its arguments. Quote arguments that contain spaces."
            {...itemProps.command}
          />
          <Form.TextField title="Working Directory" placeholder="Optional" {...itemProps.cwd} />
          <Form.TextArea
            title="Environment"
            placeholder="GITHUB_TOKEN={env:GITHUB_TOKEN}"
            info="One NAME=value per line. Use {env:NAME} or {file:~/path} instead of pasting secrets."
            {...itemProps.environment}
          />
        </>
      ) : (
        <>
          <Form.TextField title="URL" placeholder="https://mcp.example.com/mcp" {...itemProps.url} />
          <Form.TextArea
            title="Headers"
            placeholder="Authorization: Bearer {env:EXAMPLE_TOKEN}"
            info="One Name: value per line. Use {env:NAME} or {file:~/path} for tokens."
            {...itemProps.headers}
          />
          <Form.Dropdown
            title="OAuth"
            id="oauth"
            value={values.oauth}
            onChange={(v) => setValue("oauth", v as McpFormValues["oauth"])}
          >
            <Form.Dropdown.Item title="Automatic" value="default" />
            <Form.Dropdown.Item title="Off" value="off" />
            {values.oauth === "custom" && <Form.Dropdown.Item title="Custom (Keep Current Settings)" value="custom" />}
          </Form.Dropdown>
        </>
      )}
      <Form.Separator />
      <Form.Description text="Timeouts in milliseconds. Leave empty to use the MCP-wide or built-in defaults." />
      <Form.TextField title="Startup Timeout" placeholder="Default" {...itemProps.startup} />
      <Form.TextField title="Tool List Timeout" placeholder="Default" {...itemProps.catalog} />
      <Form.TextField title="Tool Call Timeout" placeholder="Default" {...itemProps.execution} />
      <Form.Dropdown title="Protocol" {...itemProps.protocol}>
        <Form.Dropdown.Item title="Default" value="" />
        {protocols.map((p) => (
          <Form.Dropdown.Item key={p} title={p.charAt(0).toUpperCase() + p.slice(1)} value={p} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
