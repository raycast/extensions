import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Detail,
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
import { useCachedPromise, useForm, usePromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";

import { CorsairSection } from "./components/actions";
import { createMemory, deleteMemory, memoryText, searchMemories, updateMemory, type Memory } from "./lib/corsair";
import { escapeMarkdown, fullDate, showError, toDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { ErrorEmptyView, errorMarkdown } from "./components/ErrorView";

function MemoryForm({ memory, text, onSaved }: { memory?: Memory; text?: string; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    initialValues: { text: text ?? "" },
    validation: { text: (v) => (v?.trim() ? undefined : "Write what Corsair should remember") },
    async onSubmit({ text }) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: memory ? "Saving changes" : "Saving memory",
      });
      try {
        if (memory) await updateMemory(memory.id, text.trim());
        else await createMemory(text.trim());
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
      <Form.TextArea
        title="Memory"
        placeholder="A fact, preference or correction, like 'I prefer meetings after 2pm.'"
        info="Every AI tool connected to Corsair can read it."
        {...itemProps.text}
      />
    </Form>
  );
}

/** Search shows the part of a memory that matched, so copying loads the whole text first. */
async function copyMemory(memory: Memory) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Copying memory" });
  try {
    await Clipboard.copy((await memoryText(memory.id)) || memory.text);
    toast.style = Toast.Style.Success;
    toast.title = "Copied memory";
  } catch (err) {
    toast.hide();
    await showError(err, "Couldn't copy the memory");
  }
}

/** Search shows the part of a memory that matched, so editing loads the whole text first. */
function EditMemory({ memory, onSaved }: { memory: Memory; onSaved: () => void }) {
  const { data, isLoading, error } = usePromise(memoryText, [memory.id]);
  if (error) return <Detail markdown={errorMarkdown(error)} />;
  if (isLoading || data === undefined) return <Form isLoading navigationTitle="Edit Memory" />;
  return <MemoryForm memory={memory} text={data || memory.text} onSaved={onSaved} />;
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
        return (
          <List.Item
            key={memory.id}
            icon={Icon.LightBulb}
            title={memory.name || memory.text.slice(0, 60)}
            accessories={[{ date: toDate(memory.updated_at), tooltip: fullDate(memory.updated_at) }]}
            detail={<List.Item.Detail markdown={`### ${escapeMarkdown(memory.name)}\n\n${memory.text}`} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Memory"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<EditMemory memory={memory} onSaved={revalidate} />}
                />
                <Action
                  title="Copy Memory"
                  icon={Icon.Clipboard}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={() => copyMemory(memory)}
                />
                {newMemory}
                <Action
                  title="Delete Memory"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(memory)}
                />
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
