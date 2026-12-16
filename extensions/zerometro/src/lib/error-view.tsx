import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";

/**
 * O estado vazio de quando a lista não carregou: mostra o erro, com Try Again e o atalho para as
 * preferências (onde quase sempre está a causa: o endereço ou o token).
 */
export function ErrorEmptyView({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
