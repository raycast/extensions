import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm, withAccessToken } from "@raycast/utils";
import { useState } from "react";

import { CorsairSection } from "./components/actions";
import { createMemory, deleteMemory, searchMemories, updateMemory, type Memory } from "./lib/corsair";
import { escapeMarkdown, fullDate, showError, toDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { ErrorEmptyView } from "./components/ErrorView";

const ME_MD = /(^|\/)me\.md$/i;

function MemoryForm({ memory, onSaved }: { memory?: Memory; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ text: string; name: string }>({
    initialValues: { text: memory?.text ?? "", name: memory?.name ?? "" },
    validation: { text: (v) => (v?.trim() ? undefined : "Write what Corsair should remember") },
    async onSubmit({ text, name }) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: memory ? "Saving changes" : "Saving memory",
      });
      try {
        if (memory) await updateMemory(memory.id, text.trim());
        else await createMemory(text.trim(), name.trim() || undefined);
        toast.style = Toast.Style.Success;
        toast.title = memory ? "Memory updated" : "Memory saved";
        onSaved();
        pop();
      } catch (err) {
        toast.hide();
        await showError(err, "Couldn't save the memory");
      }
    },
  });
  return (
    <Form
      navigationTitle={memory ? "Edit Memory" : "New Memory"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={memory ? "Save Changes" : "Save Memory"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      {!memory && <Form.TextField title="Title" placeholder="Optional, like 'Meeting times'" {...itemProps.name} />}
      <Form.TextArea
        title="Memory"
        placeholder="A fact, preference or correction, like 'I prefer meetings after 2pm.'"
        info="Every AI tool connected to Corsair can read it."
        {...itemProps.text}
      />
    </Form>
  );
}

function SearchMemories(props: LaunchProps) {
  const [query, setQuery] = useState(props.fallbackText ?? "");
  const { data, isLoading, error, mutate, revalidate } = useCachedPromise(searchMemories, [query], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't load your memories" },
  });

  async function remove(memory: Memory) {
    const ok = await confirmAlert({
      title: "Delete this memory?",
      message: memory.text.slice(0, 200),
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting memory" });
    try {
      await mutate(deleteMemory(memory.id), {
        optimisticUpdate: (list) => (list ?? []).filter((m) => m.id !== memory.id),
        shouldRevalidateAfter: true,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Memory deleted";
    } catch (err) {
      toast.hide();
      await showError(err, "Couldn't delete it");
    }
  }

  const memories = data ?? [];
  const newMemory = (
    <Action.Push
      title="New Memory"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<MemoryForm onSaved={revalidate} />}
    />
  );

  return (
    <List
      isLoading={isLoading}
      throttle
      filtering={false}
      isShowingDetail={memories.length > 0}
      searchBarPlaceholder="Search what Corsair remembers"
      searchText={query}
      onSearchTextChange={setQuery}
    >
      {error && !data ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.LightBulb}
          title={query ? "No memories match" : "No memories yet"}
          description="Save facts and preferences once, and every AI tool connected to Corsair can recall them."
          actions={
            <ActionPanel>
              {newMemory}
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {memories.map((memory) => {
        const isMe = ME_MD.test(memory.id) || ME_MD.test(memory.name);
        return (
          <List.Item
            key={memory.id}
            icon={isMe ? Icon.Person : Icon.LightBulb}
            title={memory.name || memory.text.slice(0, 60)}
            accessories={[{ date: toDate(memory.updated_at), tooltip: fullDate(memory.updated_at) }]}
            detail={<List.Item.Detail markdown={`### ${escapeMarkdown(memory.name)}\n\n${memory.text}`} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Memory"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<MemoryForm memory={memory} onSaved={revalidate} />}
                />
                <Action.CopyToClipboard
                  title="Copy Memory"
                  content={memory.text}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {newMemory}
                {!isMe && (
                  <Action
                    title="Delete Memory"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => remove(memory)}
                  />
                )}
                <CorsairSection onRefresh={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default withAccessToken(corsairAuth)(SearchMemories);
