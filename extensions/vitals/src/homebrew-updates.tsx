import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { Homebrew } from "./lib/types";
import { formatMemory, openVitals, vitals } from "./lib/vitals";

export default function HomebrewUpdatesCommand() {
  // brew is slow to answer the first time: Vitals asks it at most once a minute.
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Homebrew>(["homebrew", "--updates"], 60_000));
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const packages = data?.packages ?? [];
  const upgradeAll = `brew upgrade ${packages.map((p) => p.name).join(" ")}`;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter packages">
      <List.Section
        title={`${packages.length} update${packages.length === 1 ? "" : "s"}`}
        subtitle={[
          data?.cleanup_would_free_mb ? `brew cleanup would free ${formatMemory(data.cleanup_would_free_mb)}` : "",
          measuredText(data?.measured_seconds_ago),
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        {packages.map((pkg) => (
          <List.Item
            key={pkg.name}
            title={pkg.name}
            subtitle={pkg.summary}
            icon={{ source: pkg.kind === "cask" ? Icon.AppWindow : Icon.Terminal, tintColor: Color.Orange }}
            accessories={[
              { text: `${pkg.version ?? "?"} → ${pkg.new_version ?? "?"}` },
              ...(pkg.kind === "cask" ? [{ tag: { value: "app", color: Color.Blue }, tooltip: "A cask: an app" }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Upgrade Command" content={`brew upgrade ${pkg.name}`} />
                <Action.CopyToClipboard
                  title="Copy Command to Upgrade All"
                  content={upgradeAll}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action.OpenInBrowser
                  title="Open on Formulae.brew.sh"
                  url={`https://formulae.brew.sh/${pkg.kind === "cask" ? "cask" : "formula"}/${pkg.name}`}
                />
                <Action title="Open Homebrew in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("projects")} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {data && !packages.length && (
        <List.EmptyView icon={Icon.CheckCircle} title="Everything is up to date" description={data.note} />
      )}
    </List>
  );
}
