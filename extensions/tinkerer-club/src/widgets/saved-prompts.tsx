import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  LaunchType,
  Toast,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { createHash } from "node:crypto";
import { TinkererApiClient, TinkererApiError } from "../api/client";
import { fetchPromptDetail } from "../api/prompt-detail";
import { parsePromptDisplay } from "../lib/prompt";
import { toDisplayItems } from "../lib/results";

async function savedTitles(baseUrl: string, apiKey: string) {
  const client = new TinkererApiClient({ baseUrl, apiKey });
  const result = await client.call(
    { path: "prompt.list", type: "query" },
    { view: "SAVED", sort: "NEWEST", page: 1, limit: 12 },
  );
  const found = new Set<string>();
  return toDisplayItems(result, baseUrl).flatMap((item, i) => {
    const { id, title, kind, url } = parsePromptDisplay(item.value, i, baseUrl);
    if (!id || found.has(id)) return [];
    found.add(id);
    return [{ id, title, kind, url }];
  });
}
async function browseSaved() {
  try {
    await launchCommand({ name: "browse-prompts", type: LaunchType.UserInitiated, context: { view: "SAVED" } });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Saved Prompts" });
  }
}
async function copyPrompt(baseUrl: string, apiKey: string, id: string) {
  try {
    const current = getPreferenceValues<Preferences>();
    if (current.demoMode || current.baseUrl !== baseUrl || current.authorizationValue?.trim() !== apiKey) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Club settings changed",
        message: "Refresh Saved Prompts before copying.",
      });
      return;
    }
    const prompt = await fetchPromptDetail(new TinkererApiClient({ baseUrl, apiKey }), id);
    if (!prompt.content?.trim()) throw new Error("The club did not return full prompt text.");
    await Clipboard.copy(prompt.content);
    await showToast({ style: Toast.Style.Success, title: "Prompt copied" });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not copy the full prompt",
      message: "Open Saved Prompts to check access and content.",
    });
  }
}
export default function SavedPrompts() {
  const { baseUrl, authorizationValue, demoMode, promptLayout } = getPreferenceValues<Preferences>();
  const apiKey = authorizationValue?.trim() ?? "";
  const scope = createHash("sha256")
    .update(JSON.stringify([baseUrl, apiKey, Boolean(demoMode)]))
    .digest("hex");
  return (
    <SavedCard key={scope} baseUrl={baseUrl} apiKey={apiKey} demo={Boolean(demoMode)} rows={promptLayout === "rows"} />
  );
}
function SavedCard({ baseUrl, apiKey, demo, rows }: { baseUrl: string; apiKey: string; demo: boolean; rows: boolean }) {
  const configured = Boolean(apiKey) && !demo;
  const { data, error, isLoading, revalidate } = usePromise(savedTitles, [baseUrl, apiKey], {
    execute: configured,
    onError: () => {},
  });
  const denied = error instanceof TinkererApiError && (error.status === 401 || error.status === 403);
  const setup = !configured || denied;
  return (
    <Widget.List
      layout={rows ? "rows" : "tiles"}
      isLoading={configured && isLoading}
      actions={
        <ActionPanel>
          {setup && <Action title="Configure Club Access" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          {!demo && <Action title="Open Saved Prompts" icon={Icon.Bookmark} onAction={browseSaved} />}
          {configured && <Action title="Refresh Prompts" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {!setup && <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          demo
            ? "Screenshot Demo Mode is on"
            : setup
              ? "Check your club API key"
              : error
                ? "Saved prompts unavailable"
                : "No saved prompts"
        }
        subtitle={setup ? "Open extension settings" : error ? "Refresh to try again" : "Save a prompt in Tinkerer Club"}
      />
      {configured &&
        !error &&
        data?.map((p) => (
          <Widget.List.Item
            key={p.id}
            id={p.id}
            title={p.title}
            accessories={p.kind ? [{ icon: Icon.Tag, tooltip: p.kind.replaceAll("_", " ") }] : []}
            actions={
              <ActionPanel>
                <Action title="Copy Prompt" icon={Icon.Clipboard} onAction={() => copyPrompt(baseUrl, apiKey, p.id)} />
                {p.url && <Action.OpenInBrowser title="Open Prompt" url={p.url} />}
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
