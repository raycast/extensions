import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import {
  getCdnUrl,
  getIconPageUrl,
  fetchFlagImages,
  getIconUrl,
  searchFlags,
  type IconEntry,
} from "./api";
import { IconCopyActions } from "./copy-actions";
import { IconDetailScreen, IconGallery } from "./icon-detail";
import { getPrimaryAction } from "./primary-action";

// Two-letter codes map to regional indicator symbols; regional flags (gb-eng) have no plain emoji.
function flagEmoji(slug: string): string | undefined {
  const match = /^flag-([a-z]{2})$/.exec(slug);
  if (!match) return undefined;
  return [...match[1].toUpperCase()]
    .map((c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65))
    .join("");
}

const VARIANTS = [
  { title: "Default (4:3)", value: "default" },
  { title: "Square", value: "square" },
  { title: "Circle", value: "circle" },
];

function FlagDetail({ flag, variant }: { flag: IconEntry; variant: string }) {
  const files = flag.variants.map((v) => ({
    name: v,
    url: getIconUrl(flag.slug, v),
  }));
  const code = flag.slug.replace("flag-", "").toUpperCase();
  const pageUrl = getIconPageUrl(flag.slug);
  return (
    <IconDetailScreen
      title={flag.title}
      slug={flag.slug}
      description={`Flag of ${flag.title}, in ${flag.variants.length} shapes.`}
      pageUrl={pageUrl}
      variants={files}
      initial={variant}
      facts={[{ label: "Code", value: code }]}
      tags={flag.aliases.slice(0, 8)}
      links={[
        { title: "Page", text: "Open on thesvg.org", url: pageUrl },
        {
          title: "npm",
          text: "@thesvg/flags",
          url: "https://www.npmjs.com/package/@thesvg/flags",
        },
      ]}
      extraActions={
        <ActionPanel.Section title="Explore">
          <Action.Push
            title="Compare All Shapes"
            icon={Icon.AppWindowGrid3x3}
            shortcut={Keyboard.Shortcut.Common.Copy}
            target={
              <IconGallery
                title={flag.title}
                slug={flag.slug}
                pageUrl={pageUrl}
                variants={files}
                columns={files.length}
                subtitle="Press Enter on a shape to copy it"
              />
            }
          />
        </ActionPanel.Section>
      }
    />
  );
}

export default function SearchFlags() {
  const [searchText, setSearchText] = useState("");
  const [variant, setVariant] = useCachedState("flag-variant", "default");

  const { data, isLoading, error, revalidate } = useCachedPromise(
    searchFlags,
    [searchText || undefined],
    { keepPreviousData: true },
  );
  // Only flags that ship the chosen shape are listed, so nothing silently copies a different one.
  const { data: allFlags } = useCachedPromise(searchFlags, [undefined]);
  const flagKey = (data ?? []).map((f) => f.slug).join(",");
  const { data: imageSet } = useCachedPromise(
    async (key: string, v: string) => ({
      variant: v,
      map: await fetchFlagImages(key ? key.split(",") : [], v),
    }),
    [flagKey, variant],
    { keepPreviousData: true },
  );
  // Never show another shape's image beside this shape's copy actions.
  const images = imageSet?.variant === variant ? imageSet.map : undefined;
  const primary = getPrimaryAction();
  const flags = (data ?? []).filter((f) => f.variants.includes(variant));

  return (
    <Grid
      // Eight compact tiles per row; the default shape is 4:3, the others square.
      columns={8}
      inset={Grid.Inset.Small}
      aspectRatio={variant === "default" ? "4/3" : "1"}
      fit={Grid.Fit.Contain}
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Search ${allFlags?.length ?? ""} flags by country, ISO code or emoji…`}
      filtering={false}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Flag variant"
          value={variant}
          onChange={setVariant}
        >
          {VARIANTS.map((v) => (
            <Grid.Dropdown.Item key={v.value} title={v.title} value={v.value} />
          ))}
        </Grid.Dropdown>
      }
    >
      {flags.map((flag) => {
        const svgUrl = getIconUrl(flag.slug, variant);
        const details = (
          <ActionPanel.Section>
            <Action.Push
              title="Show Details"
              icon={Icon.Sidebar}
              shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
              target={<FlagDetail flag={flag} variant={variant} />}
            />
          </ActionPanel.Section>
        );
        const emoji = flagEmoji(flag.slug);
        const code = flag.slug.replace("flag-", "").toUpperCase();
        const copy = (
          <>
            <IconCopyActions
              svgUrl={svgUrl}
              slug={flag.slug}
              title={flag.title}
              fileName={`${flag.slug}-${variant}`}
              cdnUrl={getCdnUrl(flag.slug, variant)}
            />
            <ActionPanel.Section title="Flag Text">
              {emoji && (
                <Action.CopyToClipboard
                  title={`Copy Flag Emoji ${emoji}`}
                  content={emoji}
                />
              )}
              <Action.CopyToClipboard
                title={`Copy Code ${code}`}
                content={code}
              />
              <Action.CopyToClipboard
                title="Copy Country Name"
                content={flag.title}
              />
            </ActionPanel.Section>
          </>
        );
        return (
          <Grid.Item
            key={flag.slug}
            id={flag.slug}
            title={flag.title}
            content={{
              source: images?.[flag.slug] ?? svgUrl,
              fallback: Icon.Flag,
            }}
            keywords={[flag.slug, ...flag.aliases]}
            actions={
              <ActionPanel>
                {primary === "showDetails" ? (
                  <>
                    {details}
                    {copy}
                  </>
                ) : (
                  <>
                    {copy}
                    {details}
                  </>
                )}
                <ActionPanel.Section>
                  <Action.OpenInBrowser
                    title="Open on TheSVG"
                    url={getIconPageUrl(flag.slug)}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
      {flags.length === 0 && !isLoading && (
        <Grid.EmptyView
          title={error ? "Could not load flags" : "No flags found"}
          description={error instanceof Error ? error.message : undefined}
          icon={Icon.MagnifyingGlass}
          actions={
            error ? (
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
    </Grid>
  );
}
