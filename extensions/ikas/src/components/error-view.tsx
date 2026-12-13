import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { IkasError } from "../lib/ikas";
import { ConnectForm, DisconnectAction } from "./connect";

export function ErrorView({ error, onReconnected }: { error: Error; onReconnected: () => void }) {
  const { push, pop } = useNavigation();
  const isAuth = error instanceof IkasError && (error.kind === "auth" || error.kind === "setup");

  return (
    <List.EmptyView
      icon={isAuth ? Icon.Key : Icon.Warning}
      title={isAuth ? "Check your ikas private app" : "Something went wrong"}
      description={error.message}
      actions={
        <ActionPanel>
          {isAuth ? (
            <Action
              title="Reconnect Store"
              icon={Icon.Plug}
              onAction={() =>
                push(
                  <ConnectForm
                    navigationTitle="Reconnect ikas Store"
                    onConnected={() => {
                      pop();
                      onReconnected();
                    }}
                  />,
                )
              }
            />
          ) : (
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onReconnected} />
          )}
          <DisconnectAction />
        </ActionPanel>
      }
    />
  );
}
