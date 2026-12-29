import { Action, ActionPanel, Color, Detail, Form, Icon, List, showInFinder, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { useState } from "react";
import { confirm, Empty, PreferencesAction, run } from "./components/common";
import { readApi } from "./connections";
import type { Method, RawResponse } from "./lib/http";
import { bodyTemplate, buildPath, listOperations, typeName, type OpenApi, type Operation } from "./lib/openapi";

const COLORS: Record<Method, Color> = {
  GET: Color.Green,
  POST: Color.Blue,
  PUT: Color.Orange,
  PATCH: Color.Orange,
  DELETE: Color.Red,
};

export default function ApiExplorer() {
  // The server describes the API of the version it runs, so the list is never out of date.
  const { data, isLoading, error } = usePromise(async () => {
    const api = await readApi().http.json<OpenApi>("/api/v1/openapi.json", { timeoutMs: 60_000 });
    return { api, operations: listOperations(api) };
  });
  const groups = [...new Set(data?.operations.map((operation) => operation.group))];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search operations by path, method, or summary">
      <Empty error={error} title="No Operations" />
      {data &&
        groups.map((group) => (
          <List.Section key={group} title={group}>
            {data.operations
              .filter((operation) => operation.group === group)
              .map((operation) => (
                <List.Item
                  key={operation.id}
                  title={operation.path.replace("/api/v1", "")}
                  subtitle={operation.summary}
                  keywords={[operation.method, ...operation.path.split(/[/{}]+/), ...operation.summary.split(/\W+/)]}
                  accessories={[
                    ...(operation.tokenAllowed
                      ? []
                      : [{ icon: Icon.Lock, tooltip: "Only in the web app: the server refuses API tokens here" }]),
                    { tag: { value: operation.method, color: COLORS[operation.method] } },
                  ]}
                  actions={
                    <ActionPanel>
                      {operation.tokenAllowed && (
                        <Action.Push
                          title="Prepare Request"
                          icon={Icon.Terminal}
                          target={<RequestForm api={data.api} operation={operation} />}
                        />
                      )}
                      <Action.CopyToClipboard title="Copy Path" content={operation.path} />
                      <PreferencesAction />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        ))}
    </List>
  );
}

function RequestForm({ api, operation }: { api: OpenApi; operation: Operation }) {
  const { push } = useNavigation();
  const { contentType, schema } = operation.body ?? {};
  const isJson = contentType === "application/json";
  const [body, setBody] = useState("{}");
  const [busy, setBusy] = useState(false);

  async function send(values: Record<string, string | string[]>) {
    if (busy) return;
    const http = readApi().http;
    let request: { path: string; body?: unknown };
    try {
      const text = (place: string) =>
        Object.fromEntries(
          operation.parameters
            .filter((p) => p.in === place)
            .map((p) => [p.name, String(values[`${place}:${p.name}`] ?? "")]),
        );
      request = { path: buildPath(operation, text("path")) };
      const query = text("query");
      if (isJson) request.body = JSON.parse(body);
      else if (contentType) {
        const file = values.file?.[0];
        if (!file) throw new Error("Choose a file to send");
        request.body = new Uint8Array(await readFile(file));
        // Read names an uploaded file by this parameter.
        if ("name" in query && !query.name) query.name = basename(file);
      }
      if (operation.method !== "GET") {
        const target = `${operation.method} ${request.path}\n${http.baseUrl}`;
        if (!(await confirm("Send this request?", `${target}\n\nIt can change data on your server.`, "Send"))) return;
      }
      setBusy(true);
      const outcome = await run(
        "Sending",
        () =>
          http.raw(request.path, {
            method: operation.method,
            query,
            body: request.body,
            contentType: isJson ? undefined : contentType,
            timeoutMs: 120_000,
          }),
        (response) => `HTTP ${response.status}`,
      );
      if (outcome.ok) push(<ResponseView response={outcome.result} name={`${operation.method} ${request.path}`} />);
    } catch (error) {
      await run("Checking", () => Promise.reject(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      navigationTitle={operation.id}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Request" icon={Icon.Upload} onSubmit={send} />
          {isJson && (
            <Action
              title="Insert All Body Fields"
              icon={Icon.Text}
              onAction={() => setBody(bodyTemplate(api, operation))}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description title={operation.method} text={operation.path} />
      <Form.Description title="About" text={[operation.summary, operation.description].filter(Boolean).join("\n\n")} />
      {operation.parameters.map((parameter) => (
        <Form.TextField
          key={`${parameter.in}:${parameter.name}`}
          id={`${parameter.in}:${parameter.name}`}
          title={parameter.required ? `${parameter.name} *` : parameter.name}
          placeholder={typeName(api, parameter.schema)}
          info={parameter.description}
        />
      ))}
      {isJson && (
        <>
          <Form.TextArea
            id="body"
            title="JSON Body"
            placeholder="{}"
            value={body}
            onChange={setBody}
            enableMarkdown={false}
          />
          <Form.Description
            title="Fields"
            text={
              Object.entries(schema?.properties ?? {})
                .map(([name, field]) => `${name}: ${typeName(api, field)}`)
                .join("\n") || "Not described"
            }
          />
        </>
      )}
      {contentType && !isJson && <Form.FilePicker id="file" title="File" allowMultipleSelection={false} />}
    </Form>
  );
}

const MAX_SHOWN = 50_000;

function ResponseView({ response, name }: { response: RawResponse; name: string }) {
  const type = response.contentType.split(";")[0];
  const isText = response.bytes.length === 0 || /json|text|xml/.test(type);
  let text = isText ? response.bytes.toString("utf8") : "";
  if (type.includes("json") && text) text = JSON.stringify(JSON.parse(text), null, 2);
  const shown = text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}\n… shortened: copy or save it to see all` : text;
  // A fence longer than any in the answer keeps its text from ending the block.
  const fence = "`".repeat(Math.max(3, ...[...shown.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  const body = !isText
    ? `${response.bytes.length} bytes of ${type}. Save the file to open it.`
    : shown
      ? `${fence}${type.includes("json") ? "json" : ""}\n${shown}\n${fence}`
      : "_The server sent no content._";

  async function save() {
    const extension = type.includes("json") ? "json" : (type.split(/[/+.-]/).pop() ?? "bin");
    const slug = name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
    const path = join(homedir(), "Downloads", `${slug}-${Date.now()}.${extension}`);
    const outcome = await run("Saving", () => writeFile(path, response.bytes, { flag: "wx" }), "Saved to Downloads");
    if (outcome.ok) await showInFinder(path);
  }

  return (
    <Detail
      navigationTitle={name}
      markdown={`## HTTP ${response.status}\n\n${body}`}
      actions={
        <ActionPanel>
          {text && <Action.CopyToClipboard title="Copy Response" content={text} />}
          {response.bytes.length > 0 && <Action title="Save to Downloads" icon={Icon.Download} onAction={save} />}
        </ActionPanel>
      }
    />
  );
}
