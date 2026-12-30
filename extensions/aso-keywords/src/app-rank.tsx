import { useState } from "react";
import { Action, ActionPanel, Color, Icon, Image, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { findApp, searchApps, type App } from "./api";
import { CountryDropdown, countryName } from "./countries";

const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

function AppItem({ app, rank, mine }: { app: App; rank: number; mine?: boolean }) {
  return (
    <List.Item
      icon={
        app.artworkUrl100
          ? { source: app.artworkUrl100, mask: Image.Mask.RoundedRectangle, fallback: Icon.AppWindow }
          : Icon.AppWindow
      }
      title={`${rank}. ${app.trackName}`}
      subtitle={app.artistName}
      accessories={[
        ...(mine ? [{ tag: { value: `#${rank}`, color: Color.Green } }] : []),
        ...(app.userRatingCount
          ? [
              {
                icon: Icon.Star,
                text: `${(app.averageUserRating ?? 0).toFixed(1)} (${compact.format(app.userRatingCount)})`,
              },
            ]
          : []),
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in App Store" url={app.trackViewUrl} />
          <Action.CopyToClipboard title="Copy App ID" content={String(app.trackId)} />
          <Action.CopyToClipboard title="Copy App Name" content={app.trackName} />
        </ActionPanel>
      }
    />
  );
}

type RankingProps = { term: string; app?: string; country?: string; navigationTitle?: string };

export function Ranking({ term, app, country: fixed, navigationTitle }: RankingProps) {
  const [picked, setPicked] = useState<string>();
  const country = fixed ?? picked;
  const { data, error, isLoading, revalidate } = usePromise(
    (q: string, code?: string) => searchApps(q, code ?? "us"),
    [term, country],
    { execute: Boolean(country) },
  );
  const place = data && app?.trim() ? findApp(data, app) : undefined;

  return (
    <List
      isLoading={isLoading || !country}
      navigationTitle={navigationTitle}
      searchBarPlaceholder="Filter apps"
      searchBarAccessory={fixed ? undefined : <CountryDropdown onChange={setPicked} />}
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.MagnifyingGlass}
        title={error ? "Search Is Not Available" : data ? "No Apps Found" : "Searching the App Store…"}
        description={error?.message}
        actions={
          error && (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          )
        }
      />
      {!error && country && data && data.length > 0 && (
        <>
          {place !== undefined && (
            <List.Section title="Your App">
              {place >= 0 ? (
                <AppItem app={data[place]} rank={place + 1} mine />
              ) : (
                <List.Item icon={Icon.MinusCircle} title={`“${app}” is not in the first ${data.length} results`} />
              )}
            </List.Section>
          )}
          <List.Section title={`“${term}” in ${countryName(country)}`} subtitle={`${data.length} apps`}>
            {data.map((a, i) => (
              <AppItem key={a.trackId} app={a} rank={i + 1} />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.AppRank }>) {
  return <Ranking term={props.arguments.term.trim()} app={props.arguments.app} />;
}
