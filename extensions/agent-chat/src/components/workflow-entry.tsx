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
import { usePromise } from "@raycast/utils";
import { type SettingsState, useSettings } from "../hooks/use-settings";
import type { Profile } from "../lib/model";
import type { SelectionSnapshot } from "../lib/selection";
import { raycastSelection } from "../lib/raycast-selection";
import {
  type PromptTemplate,
  type WorkflowMode,
  commandProfileId,
  resolveTemplates,
  templateInstructions,
} from "../lib/settings";
import { ChatView } from "./chat-view";
import {
  type ChatStart,
  askSelectedStart,
  chatStart,
  templateStart,
} from "../lib/workflow";
import { PreferenceActions, SettingsStatus } from "./settings-status";

function useSelection(enabled: boolean) {
  const { data, isLoading } = usePromise(raycastSelection.capture, [], {
    execute: enabled,
  });
  return {
    selection: enabled ? data : undefined,
    loading: enabled && isLoading,
  };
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
  function profileFor(template: PromptTemplate) {
    const id = commandProfileId(
      store.settings,
      replace ? "replace-selected" : "custom-action",
      template,
    );
    return store.profiles.find((item) => item.id === id);
  }
  async function choose(template: PromptTemplate, profile: Profile) {
    if (replace) {
      if (!selection?.app) return;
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
        pushed
        profiles={store.profiles}
        start={{
          ...templateStart(template, store.language, selection),
          profileId: profile.id,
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
    <List searchBarPlaceholder="Search prompt templates…" isShowingDetail>
      {templates.map((template) => {
        const profile = profileFor(template);
        return (
          <List.Item
            key={template.id}
            title={template.name}
            icon={Icon.Document}
            subtitle={profile?.name ?? "Check Extension Preferences"}
            detail={
              <List.Item.Detail
                markdown={`## ${template.name}\n\n${templateInstructions(template, store.language)}\n\n${selection ? "_Selected text will be sent when you run this template._" : "_No selected text found. You can enter text manually._"}`}
              />
            }
            actions={
              profile ? (
                <ActionPanel>
                  <Action
                    title={replace ? "Generate and Replace" : "Run Template"}
                    icon={Icon.ArrowRight}
                    onAction={() => choose(template, profile)}
                  />
                </ActionPanel>
              ) : (
                <PreferenceActions store={store} />
              )
            }
          />
        );
      })}
    </List>
  );
}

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
  if (store.loading || store.error || !store.profiles.length)
    return <SettingsStatus store={store} />;
  if (loading) return <Detail isLoading markdown="Reading selected text…" />;
  if (mode === "custom-action" || mode === "replace-selected")
    return (
      <TemplatePicker
        store={store}
        selection={selection}
        replace={mode === "replace-selected"}
      />
    );
  let template: PromptTemplate | undefined;
  let start: ChatStart;
  if (mode === "chat") start = chatStart(query);
  else if (mode === "ask-selected") start = askSelectedStart(query, selection);
  else {
    template = resolveTemplates(store.settings).find(
      (item) => item.id === mode,
    );
    if (!template)
      return <Detail markdown="Could not find the selected prompt template." />;
    start = {
      ...templateStart(template, language ?? store.language, selection),
      previewTarget:
        mode === "rewrite" || mode === "fix-writing" ? selection : undefined,
    };
  }
  const profileId = commandProfileId(store.settings, mode, template);
  if (!store.profiles.some((profile) => profile.id === profileId))
    return <SettingsStatus store={store} />;
  return <ChatView profiles={store.profiles} start={{ ...start, profileId }} />;
}
