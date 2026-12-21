import { openExtensionPreferences, Color, Icon, MenuBarExtra } from "@raycast/api";
import { speed, stateLabel } from "./metrics";
import { commands, launch, useConnection } from "./status";

export default function FreeboxStatus() {
  const { data, error, isLoading, revalidate } = useConnection();
  const status = error ? error.message : data ? stateLabel(data.state) : "Chargement…";
  const online = !error && data?.state === "up";
  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{
        source: Icon.Globe,
        tintColor: online ? Color.Green : error || data?.state === "down" ? Color.Red : Color.Orange,
      }}
      title={online ? `↓${speed(data.rate_down)} ↑${speed(data.rate_up)}` : error ? "Freebox" : status}
      tooltip={online ? "Freebox • Débits descendant et montant" : status}
    >
      <MenuBarExtra.Item title={status} />
      {online && <MenuBarExtra.Item title={`↓ ${speed(data.rate_down)}   ↑ ${speed(data.rate_up)}`} />}
      <MenuBarExtra.Item title="Actualiser" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
      {error && (
        <MenuBarExtra.Item title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Détails de la connexion"
          icon={Icon.Globe}
          onAction={() => launch("connection-details")}
        />
        {commands.map(({ title, name, icon }) => (
          <MenuBarExtra.Item key={name} title={title} icon={icon} onAction={() => launch(name)} />
        ))}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
