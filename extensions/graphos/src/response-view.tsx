import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard, open, showToast, Toast } from "@raycast/api";
import { codeBlock } from "./markdown";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { STATUS_CODES } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OperationResponse } from "./operation";

const PREVIEW_LIMIT = 5000;

function formatBody(body: string) {
  try {
    const json = JSON.parse(body);
    const errors: unknown[] = Array.isArray(json?.errors) ? json.errors : [];
    const hasData = json?.data != null && typeof json.data === "object" && !Array.isArray(json.data);
    return { text: JSON.stringify(json, null, 2), errors, hasData, extension: "json" };
  } catch {
    return { text: body, errors: [], hasData: false, extension: "txt" };
  }
}

function errorMessage(error: unknown): string {
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "No error message provided.";
}

function responsePreview({ status, elapsedMs, body }: OperationResponse) {
  const { text, errors, hasData, extension } = formatBody(body);
  const statusText = STATUS_CODES[status];
  const httpStatus = `HTTP ${status}${statusText ? ` ${statusText}` : ""}`;
  const heading =
    status >= 400 ? "HTTP Error" : errors.length ? (hasData ? "Partial Data" : "GraphQL Errors") : "Response";
  const sections = [`## ${heading}`, `**${httpStatus}** · ${elapsedMs} ms`];
  if (errors.length) {
    if (status >= 400 && hasData) sections.push("The response also contains partial data.");
    sections.push(`### ${errors.length} GraphQL ${errors.length === 1 ? "error" : "errors"}`);
    const messages = errors.slice(0, 3).map((error) => {
      const message = errorMessage(error);
      return message.length > 300 ? `${message.slice(0, 300)}…` : message;
    });
    if (errors.length > messages.length) {
      messages.push(`… and ${errors.length - messages.length} more`);
    }
    sections.push(codeBlock(messages.join("\n")));
  }
  if (text.length > PREVIEW_LIMIT) {
    sections.push("*Preview truncated. Copy the response or open it in your editor to see the full body.*");
  }
  sections.push(
    text ? codeBlock(text.slice(0, PREVIEW_LIMIT), extension === "json" ? "json" : "") : "*Empty response body.*",
  );
  return { markdown: sections.join("\n\n"), extension };
}

async function copyResponse(body: string) {
  try {
    await Clipboard.copy(body, { concealed: true });
    await showToast({ style: Toast.Style.Success, title: "Copied response" });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't copy response" });
  }
}

async function openResponse(body: string, extension: string) {
  const file = join(tmpdir(), `graphos-response-${randomUUID()}.${extension}`);
  try {
    await writeFile(file, body, { mode: 0o600, flag: "wx" });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't write response to a temporary file" });
    return;
  }
  try {
    await open(file);
  } catch (error) {
    await unlink(file).catch(() => {});
    await showFailureToast(error, { title: "Couldn't open response in editor" });
  }
}

export function ResponseView({ response }: { response: OperationResponse }) {
  const { markdown, extension } = responsePreview(response);
  return (
    <Detail
      navigationTitle="Response"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Copy Response"
            icon={Icon.Clipboard}
            shortcut={Keyboard.Shortcut.Common.Copy}
            onAction={() => copyResponse(response.body)}
          />
          <Action
            title="Open Response in Editor"
            icon={Icon.Code}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => openResponse(response.body, extension)}
          />
        </ActionPanel>
      }
    />
  );
}
