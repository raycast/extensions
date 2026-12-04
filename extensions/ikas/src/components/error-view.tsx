import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { IkasError } from "../lib/ikas";
import { ConnectForm, DisconnectAction } from "./connect";

export function ErrorView({ error, onReconnected }: { error: Error; onReconnected: () => void }) {
  const { push, pop } = useNavigation();
  const isAuth = error instanceof IkasError && (error.kind === "auth" || error.kind === "setup");

  return (
    <List.EmptyView
      icon={isAuth ? Icon.Key : Icon.Warning}
      title={isAuth ? "ikas özel uygulamanı kontrol et" : "Bir şeyler ters gitti"}
      description={error.message}
      actions={
        <ActionPanel>
          {isAuth ? (
            <Action
              title="Mağazayı Yeniden Bağla"
              icon={Icon.Plug}
              onAction={() =>
                push(
                  <ConnectForm
                    navigationTitle="ikas Mağazasını Yeniden Bağla"
                    onConnected={() => {
                      pop();
                      onReconnected();
                    }}
                  />,
                )
              }
            />
          ) : (
            <Action title="Tekrar Dene" icon={Icon.ArrowClockwise} onAction={onReconnected} />
          )}
          <DisconnectAction />
        </ActionPanel>
      }
    />
  );
}
