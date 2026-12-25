import { Icon, MenuBarExtra, open } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API, WEBSITE, TempoResponse, colourName, colourTint, formatDate, isColour } from "./api";

export default function Command() {
  const { data, isLoading } = useFetch<TempoResponse>(`${API}/tempo.json`);
  const tomorrow = data?.demain;
  const announced = tomorrow ? isColour(tomorrow.code) : false;

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: Icon.CircleFilled, tintColor: colourTint(tomorrow?.code ?? "") }}
      title={announced && tomorrow ? colourName(tomorrow.code) : undefined}
      tooltip="Tomorrow's Tempo colour"
    >
      {data && (
        <>
          <MenuBarExtra.Item
            title={`Today: ${colourName(data.aujourdhui.code)}`}
            subtitle={formatDate(data.aujourdhui.date)}
          />
          <MenuBarExtra.Item
            title={`Tomorrow: ${colourName(data.demain.code)}`}
            subtitle={formatDate(data.demain.date)}
          />
          {data.saison?.compteurs && (
            <MenuBarExtra.Item title={`Red days left: ${data.saison.compteurs.rouge.restants}`} />
          )}
        </>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Jour Tempo" icon={Icon.Globe} onAction={() => open(WEBSITE)} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
