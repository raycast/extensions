import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API, WEBSITE, EjpResponse, TempoResponse, colourName, colourTint, ejpLabel, formatDate } from "./api";

function Actions() {
  return (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Jour Tempo" url={WEBSITE} />
      <Action.OpenInBrowser title="Open API Documentation" url="https://jourtempo.fr/api/#english" />
    </ActionPanel>
  );
}

export default function Command() {
  const tempo = useFetch<TempoResponse>(`${API}/tempo.json`);
  const ejp = useFetch<EjpResponse>(`${API}/ejp.json`);
  const t = tempo.data;
  const e = ejp.data;
  const left = t?.saison?.compteurs;

  return (
    <List isLoading={tempo.isLoading || ejp.isLoading}>
      {t && (
        <List.Section title="Tempo colour">
          {[
            { title: "Today", day: t.aujourdhui },
            { title: "Tomorrow", day: t.demain },
          ].map(({ title, day }) => (
            <List.Item
              key={title}
              title={title}
              subtitle={formatDate(day.date)}
              icon={{ source: Icon.CircleFilled, tintColor: colourTint(day.code) }}
              accessories={[{ tag: { value: colourName(day.code), color: colourTint(day.code) } }]}
              actions={<Actions />}
            />
          ))}
        </List.Section>
      )}
      {left && (
        <List.Section title="Days left this season">
          {(["rouge", "blanc", "bleu"] as const).map((c) => (
            <List.Item
              key={c}
              title={`${colourName(c)} days`}
              icon={{ source: Icon.Calendar, tintColor: colourTint(c) }}
              accessories={[{ text: `${left[c].restants} left of ${left[c].quota}` }]}
              actions={<Actions />}
            />
          ))}
        </List.Section>
      )}
      {e && (
        <List.Section title="EJP">
          {[
            { title: "Today", day: e.aujourdhui },
            { title: "Tomorrow", day: e.demain },
          ].map(({ title, day }) => (
            <List.Item
              key={`ejp-${title}`}
              title={title}
              subtitle={formatDate(day.date)}
              icon={{ source: Icon.Bolt, tintColor: day.ejp ? Color.Red : Color.SecondaryText }}
              accessories={[{ text: ejpLabel(day, e.en_saison) }]}
              actions={<Actions />}
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Source">
        <List.Item
          title="RTE (Tempo) and EDF (EJP), via Jour Tempo"
          icon={Icon.Info}
          accessories={[{ text: "jourtempo.fr" }]}
          actions={<Actions />}
        />
      </List.Section>
    </List>
  );
}
