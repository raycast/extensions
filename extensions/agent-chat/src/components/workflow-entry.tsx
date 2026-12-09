import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { type SettingsState, useSettings } from "../hooks/use-settings";
import type { SelectionSnapshot } from "../lib/selection";
import { raycastSelection } from "../lib/raycast-selection";
import {
  type PromptTemplate,
  resolveTemplates,
  templateInstructions,
} from "../lib/settings";
import { ChatView } from "./chat-view";
import { askSelectedStart, chatStart, templateStart } from "../lib/workflow";
import { SettingsStatus } from "./settings-status";

function useSelection(enabled: boolean) {
  const [selection, setSelection] = useState<SelectionSnapshot>();
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void raycastSelection.capture().then((value) => {
      if (alive) {
        setSelection(value);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return { selection, loading };
}

function TemplatePicker({
  store,
  selection,
  replace,
}: {
  store: SettingsState;
  selection?: SelectionSnapshot;
  replace: boolean;
}) {
  const { push } = useNavigation();
  async function choose(template: PromptTemplate) {
    if (replace) {
      if (!selection?.app) return;
      const profile =
        store.profiles.find((item) => item.id === template.profileId) ??
        store.profiles[0];
      if (
        !(await confirmAlert({
          title: `Replace Selected Text with ${template.name}?`,
          message: `The selected text will be sent to ${new URL(profile.endpoint).host}. If the request succeeds and the selection is unchanged, the result will replace it.`,
          primaryAction: {
            title: "Generate and Replace",
            style: Alert.ActionStyle.Destructive,
          },
        }))
      )
        return;
    }
    push(
      <ChatView
        profiles={store.profiles}
        start={{
          ...templateStart(template, store.language, selection),
          replaceTarget: replace ? selection : undefined,
        }}
      />,
    );
  }
  if (replace && !selection?.app)
    return (
      <Detail markdown="# No replaceable selection\n\nSelect text in an application, then launch **Replace Selected Text** again. No request has been sent." />
    );
  const templates = resolveTemplates(store.settings);
  return (
    <List
      navigationTitle={replace ? "Replace Selected Text" : "Custom Action"}
      searchBarPlaceholder="Search prompt templates…"
      isShowingDetail
    >
      {templates.map((template) => (
        <List.Item
          key={template.id}
          title={template.name}
          icon={Icon.Document}
          subtitle={
            store.profiles.find((profile) => profile.id === template.profileId)
              ?.name
          }
          detail={
            <List.Item.Detail
              markdown={`## ${template.name}\n\n${templateInstructions(template, store.language)}\n\n${selection ? "_Selected text will be sent when you run this template._" : "_No selected text found. You can enter text manually._"}`}
            />
          }
          actions={
            <ActionPanel>
              <Action
                title={replace ? "Generate and Replace" : "Run Template"}
                icon={Icon.ArrowRight}
                onAction={() => choose(template)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

type WorkflowMode =
  | "chat"
  | "ask-selected"
  | "custom-action"
  | "replace-selected"
  | "summarize"
  | "translate"
  | "rewrite"
  | "fix-writing";

export function WorkflowEntry({
  mode,
  query,
  language,
}: {
  mode: WorkflowMode;
  query?: string;
  language?: string;
}) {
  const store = useSettings();
  const { selection, loading } = useSelection(mode !== "chat");
  if (store.loading || store.error || store.credentialWarning)
    return <SettingsStatus store={store} />;
  if (loading) return <Detail isLoading markdown="Reading selected text…" />;
  if (mode === "chat")
    return <ChatView profiles={store.profiles} start={chatStart(query)} />;
  if (mode === "ask-selected")
    return (
      <ChatView
        profiles={store.profiles}
        start={askSelectedStart(query, selection)}
      />
    );
  if (mode === "custom-action" || mode === "replace-selected")
    return (
      <TemplatePicker
        store={store}
        selection={selection}
        replace={mode === "replace-selected"}
      />
    );
  const template = resolveTemplates(store.settings).find(
    (item) => item.id === mode,
  );
  if (!template)
    return <Detail markdown="Could not find the selected prompt template." />;
  return (
    <ChatView
      profiles={store.profiles}
      start={templateStart(template, language ?? store.language, selection)}
    />
  );
}
