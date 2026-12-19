import { openExtensionPreferences, Action, ActionPanel, Color, Icon, Keyboard, Widget } from "@raycast/api";
import { speed, stateLabel } from "../metrics";
import { launch, useConnection } from "../status";

export default function FreeboxOverview() {
  const { data, error, isLoading, revalidate } = useConnection(5000);
  const online = data?.state === "up";
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error && <Action title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          <Action title="Détails de la connexion" icon={Icon.Globe} onAction={() => launch("connection-details")} />
          <Action
            title="Actualiser"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action title="Associer la Freebox" icon={Icon.Key} onAction={() => launch("authorize-freebox")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Freebox indisponible" : "Aucune donnée de connexion"}
        subtitle={error?.message}
      />
      {data && !error && (
        <>
          <Widget.List.Item
            title="Internet"
            icon={{
              source: Icon.Globe,
              tintColor: online ? Color.Green : data.state === "down" ? Color.Red : Color.Orange,
            }}
            accessories={[{ text: stateLabel(data.state) }]}
          />
          <Widget.List.Item
            title="Réception"
            icon={Icon.ArrowDownCircle}
            accessories={[{ text: online ? speed(data.rate_down) : "—" }]}
          />
          <Widget.List.Item
            title="Envoi"
            icon={Icon.ArrowUpCircle}
            accessories={[{ text: online ? speed(data.rate_up) : "—" }]}
          />
        </>
      )}
    </Widget.List>
  );
}
