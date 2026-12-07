import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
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
  const [serverName, setServerName] = useState(name ?? "");
  const [values, setValues] = useState<McpFormValues>(() => mcpFormValues(value ?? { type: "local" }));
  const [errors, setErrors] = useState<Partial<Record<keyof McpFormValues | "name", string>>>({});

  function field<K extends keyof McpFormValues>(key: K) {
    return {
      id: key,
      value: values[key],
      error: errors[key],
      onChange: (next: McpFormValues[K]) => {
        setValues((v) => ({ ...v, [key]: next }));
        setErrors((e) => ({ ...e, [key]: undefined }));
      },
    };
  }

  async function submit() {
    const nameError = entryNameError(serverName, existing, name);
    const built = buildMcpServer(value, values);
    if (nameError || !built.value) {
      setErrors({ ...built.errors, name: nameError });
      return;
    }
    const changes =
      name && name !== serverName
        ? renameChanges(BASE, name, serverName, built.value)
        : name
          ? diffToChanges(value, built.value, [...BASE, serverName])
          : [{ path: [...BASE, serverName], value: built.value }];
    if (await commit(state.scope, changes, name ? `Saved ${serverName}` : `Added ${serverName}`)) {
      onSaved();
      pop();
    }
  }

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
          <Action.SubmitForm title={name ? "Save Server" : "Add Server"} icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="github"
        value={serverName}
        error={errors.name}
        info="Tools from this server are named <name>_<tool>, which is also how permissions refer to them."
        onChange={(v) => {
          setServerName(v);
          setErrors((e) => ({ ...e, name: undefined }));
        }}
      />
      <Form.Dropdown
        title="Type"
        {...field("type")}
        onChange={(v) => field("type").onChange(v as McpFormValues["type"])}
      >
        <Form.Dropdown.Item title="Local (runs a command)" value="local" icon={Icon.Terminal} />
        <Form.Dropdown.Item title="Remote (URL)" value="remote" icon={Icon.Globe} />
      </Form.Dropdown>
      <Form.Checkbox label="Enabled" {...field("enabled")} />
      <Form.Separator />
      {local ? (
        <>
          <Form.TextField
            title="Command"
            placeholder="npx -y @modelcontextprotocol/server-everything"
            info="The program and its arguments. Quote arguments that contain spaces."
            {...field("command")}
          />
          <Form.TextField title="Working Directory" placeholder="Optional" {...field("cwd")} />
          <Form.TextArea
            title="Environment"
            placeholder="GITHUB_TOKEN={env:GITHUB_TOKEN}"
            info="One NAME=value per line. Use {env:NAME} or {file:~/path} instead of pasting secrets."
            {...field("environment")}
          />
        </>
      ) : (
        <>
          <Form.TextField title="URL" placeholder="https://mcp.example.com/mcp" {...field("url")} />
          <Form.TextArea
            title="Headers"
            placeholder="Authorization: Bearer {env:EXAMPLE_TOKEN}"
            info="One Name: value per line. Use {env:NAME} or {file:~/path} for tokens."
            {...field("headers")}
          />
          <Form.Dropdown
            title="OAuth"
            {...field("oauth")}
            onChange={(v) => field("oauth").onChange(v as McpFormValues["oauth"])}
          >
            <Form.Dropdown.Item title="Automatic" value="default" />
            <Form.Dropdown.Item title="Off" value="off" />
            {values.oauth === "custom" && <Form.Dropdown.Item title="Custom (Keep Current Settings)" value="custom" />}
          </Form.Dropdown>
        </>
      )}
      <Form.Separator />
      <Form.Description text="Timeouts in milliseconds. Leave empty to use the MCP-wide or built-in defaults." />
      <Form.TextField title="Startup Timeout" placeholder="Default" {...field("startup")} />
      <Form.TextField title="Tool List Timeout" placeholder="Default" {...field("catalog")} />
      <Form.TextField title="Tool Call Timeout" placeholder="Default" {...field("execution")} />
      <Form.Dropdown title="Protocol" {...field("protocol")}>
        <Form.Dropdown.Item title="Default" value="" />
        {protocols.map((p) => (
          <Form.Dropdown.Item key={p} title={p.charAt(0).toUpperCase() + p.slice(1)} value={p} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
