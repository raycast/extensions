import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { request } from "./client";
import { chart, Sample, speed, stateLabel, SystemInfo, temperatures, uptime } from "./metrics";
import { commands, launch, useConnection } from "./status";

async function getHistory() {
  const end = Math.floor(Date.now() / 1000);
  // Freebox OS allows GET without the settings permission required by POST.
  const query = new URLSearchParams({
    db: "net",
    date_start: String(end - 86400),
    date_end: String(end),
  });
  const result = await request<{ data: Sample[] }>(`/rrd/?${query}`);
  if (!Array.isArray(result?.data)) throw new Error("Le format de l’historique renvoyé par Freebox OS est inattendu.");
  const { data } = result;
  return [
    "## Débits des dernières 24 heures",
    "### Débit descendant",
    chart(data, end, "rate_down"),
    "### Débit montant",
    chart(data, end, "rate_up"),
    "Chaque barre indique le débit maximal d’une heure, de la plus ancienne à la plus récente. Les deux graphiques ont des échelles différentes. Un point indique une heure sans données.",
  ].join("\n\n");
}

export default function ConnectionDetails() {
  const { data, error, isLoading, revalidate } = useConnection();
  const system = usePromise(() => request<SystemInfo>("/system/"), [], { onError: () => undefined });
  const history = usePromise(getHistory, [], { onError: () => undefined });

  useEffect(() => {
    if (error || isLoading) return;
    const timer = setTimeout(() => void revalidate(), 5000);
    return () => clearTimeout(timer);
  }, [error, isLoading, revalidate]);

  function refresh() {
    void revalidate();
    void system.revalidate();
    void history.revalidate();
  }

  const info = system.error ? undefined : system.data;
  const sensors = info ? temperatures(info) : [];
  const traffic = history.error
    ? `## Historique des débits indisponible\n\n${history.error.message}\n\nAppuyez sur ⌘R pour réessayer.`
    : history.data;
  return (
    <Detail
      isLoading={(!data && isLoading) || system.isLoading || history.isLoading}
      markdown={error ? `## Connexion indisponible\n\n${error.message}\n\n${traffic ?? ""}` : traffic}
      metadata={
        <Detail.Metadata>
          {data && !error && (
            <>
              <Detail.Metadata.Label title="Internet" text={stateLabel(data.state)} icon={Icon.Globe} />
              {data.media && <Detail.Metadata.Label title="Type d’accès" text={data.media.toUpperCase()} />}
              <Detail.Metadata.Label
                title="Débit descendant"
                text={speed(data.rate_down)}
                icon={Icon.ArrowDownCircle}
              />
              <Detail.Metadata.Label title="Débit montant" text={speed(data.rate_up)} icon={Icon.ArrowUpCircle} />
              <Detail.Metadata.Separator />
            </>
          )}
          {info && (
            <>
              <Detail.Metadata.Label title="Version de Freebox OS" text={info.firmware_version ?? "Indisponible"} />
              <Detail.Metadata.Label title="Depuis le redémarrage" text={uptime(info)} />
              <Detail.Metadata.Separator />
              {sensors.map(({ name, value }, i) => (
                <Detail.Metadata.Label key={i} title={name} text={`${value?.toLocaleString("fr-FR")} °C`} />
              ))}
              {!sensors.length && <Detail.Metadata.Label title="Température" text="Indisponible" />}
            </>
          )}
          {system.error && <Detail.Metadata.Label title="Serveur" text={system.error.message} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Actualiser"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {commands.map(({ title, name, icon }) => (
            <Action key={name} title={title} icon={icon} onAction={() => launch(name)} />
          ))}
        </ActionPanel>
      }
    />
  );
}
