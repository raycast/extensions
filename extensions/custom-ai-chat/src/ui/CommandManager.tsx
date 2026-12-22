import { Action, ActionPanel, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { loadCommands, updateCommand } from "../storage/commands";
import type { ManagedCommand } from "../types";
import { CommandDetail } from "./CommandDetail";
import { EditCommandForm } from "./EditCommandForm";

export function CommandManager() {
  const { push } = useNavigation();
  const { data: store, isLoading, revalidate } = usePromise(loadCommands, []);
  const commands = store?.commands ?? [];

  const handleSave = async (updated: ManagedCommand) => {
    await updateCommand(updated);
    await revalidate();
  };

  const openEdit = (command: ManagedCommand) => {
    push(
      <EditCommandForm
        command={command}
        onSave={(updated) => {
          void handleSave(updated).catch((error) => {
            void showFailureToast(error, { title: "Failed to save command" });
          });
        }}
      />,
    );
  };

  const renderItem = (command: ManagedCommand) => (
    <List.Item
      key={command.id}
      id={command.id}
      title={command.title}
      detail={<CommandDetail command={command} />}
      actions={
        <ActionPanel>
          <Action
            title="Edit Command"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => openEdit(command)}
          />
        </ActionPanel>
      }
    />
  );

  const conversationCommands = commands.filter((c) => c.kind === "conversation");
  const panelCommands = commands.filter((c) => c.kind === "panel");
  const inPlaceCommands = commands.filter((c) => c.kind === "quick");

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Search commands…">
      {conversationCommands.length > 0 ? (
        <List.Section title="Conversation">{conversationCommands.map(renderItem)}</List.Section>
      ) : null}
      {panelCommands.length > 0 ? (
        <List.Section title="Panel Commands">{panelCommands.map(renderItem)}</List.Section>
      ) : null}
      {inPlaceCommands.length > 0 ? (
        <List.Section title="Quick Commands">{inPlaceCommands.map(renderItem)}</List.Section>
      ) : null}
    </List>
  );
}
