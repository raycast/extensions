import { Action, ActionPanel, closeMainWindow, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { createSpace, fetchSpaces, renameSpace, switchSpace, YabSpace } from "./lib/browser";
import { bringYabForward, withToast } from "./lib/ui";
import { errorMessage } from "./lib/yab";

function validateSpaceName(value: string | undefined): string | undefined {
  if (!value?.trim()) return "Give the space a name";
  if (value.trim().length > 160) return "Use 160 characters or fewer";
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchSpaces, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Spaces" },
  });
  const spaces = data?.spaces ?? [];

  async function switchTo(space: YabSpace) {
    const switched = await withToast(
      { working: `Switching to ${space.name}…`, done: `Showing ${space.name}`, failed: "Couldn't Switch Space" },
      () => switchSpace(space.id),
    );
    if (!switched) return;
    await bringYabForward();
    await closeMainWindow({ clearRootSearch: true });
  }

  const createAction = (
    <Action.Push
      title="Create Space…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<CreateSpaceForm onCreated={revalidate} />}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search spaces">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.AppWindow}
        title={error ? "Couldn't Read Yab's Spaces" : "No Spaces Found"}
        description={error ? errorMessage(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            {createAction}
          </ActionPanel>
        }
      />
      {spaces.map((space) => {
        const accessories: List.Item.Accessory[] = [];
        if (space.separateSignIns) accessories.push({ icon: Icon.Person, tooltip: "Has its own sign-ins" });
        if (space.active) {
          const count = data?.visibleTabCount ?? 0;
          accessories.push({ text: `${count} ${count === 1 ? "tab" : "tabs"}` });
          accessories.push({ tag: { value: "Showing", color: Color.Green } });
        }
        return (
          <List.Item
            key={space.id}
            icon={{ source: Icon.CircleFilled, tintColor: space.color ? `#${space.color}` : Color.SecondaryText }}
            title={space.name}
            accessories={accessories}
            actions={
              <ActionPanel title={space.name}>
                <ActionPanel.Section>
                  <Action title="Switch to Space" icon={Icon.ArrowRight} onAction={() => switchTo(space)} />
                  <Action.Push
                    title="Rename Space…"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<RenameSpaceForm space={space} onRenamed={revalidate} />}
                  />
                  {createAction}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy Space Name" content={space.name} />
                  <Action.CopyToClipboard title="Copy Space ID" content={space.id} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function RenameSpaceForm({ space, onRenamed }: { space: YabSpace; onRenamed: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: space.name },
    async onSubmit(values) {
      const renamed = await withToast(
        { working: "Renaming Space…", done: "Space Renamed", failed: "Couldn't Rename the Space" },
        () => renameSpace(space.id, values.name.trim()),
      );
      if (!renamed) return;
      onRenamed();
      pop();
    },
    validation: { name: validateSpaceName },
  });

  return (
    <Form
      navigationTitle="Rename Space"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Space" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Work" {...itemProps.name} />
    </Form>
  );
}

interface CreateSpaceValues {
  name: string;
  separateSignIns: boolean;
}

function CreateSpaceForm({ onCreated }: { onCreated: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<CreateSpaceValues>({
    initialValues: { name: "", separateSignIns: false },
    async onSubmit(values) {
      const created = await withToast(
        { working: "Creating Space…", done: `Created ${values.name.trim()}`, failed: "Couldn't Create the Space" },
        () => createSpace(values.name.trim(), values.separateSignIns),
      );
      if (!created) return;
      onCreated();
      pop();
    },
    validation: { name: validateSpaceName },
  });

  return (
    <Form
      navigationTitle="Create Space"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Space" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Work" {...itemProps.name} />
      <Form.Checkbox
        label="Keep this space's sign-ins separate"
        info="A space with separate sign-ins has its own cookies and accounts, so you can be signed in to the same site as someone else."
        {...itemProps.separateSignIns}
      />
    </Form>
  );
}
