import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  launchCommand,
  LaunchProps,
  LaunchType,
  List,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { describeDelta, Match, parseColor, rankByColor, RGB, toHex } from "./color";
import { isLaunchTimeout } from "./launch";
import { Pen, PENS } from "./pens";

type LaunchContext = { hex?: string; formattedColor?: string };

/** A filled dot of the exact color (contrast adjustment off so the swatch is not altered). */
function swatch(hex: string): Image.ImageLike {
  return { source: Icon.CircleFilled, tintColor: { light: hex, dark: hex, adjustContrast: false } };
}

function deltaColor(d: number): Color {
  if (d < 2.5) return Color.Green;
  if (d < 5) return Color.Yellow;
  if (d < 10) return Color.Orange;
  return Color.Red;
}

type Target = { rgb: RGB; label: string; fromPen?: Pen };

function resolveTarget(query: string): Target | undefined {
  const q = query.trim();
  // A bare 3-digit number is a pen number first (they are also valid short hex codes).
  const pen = /^\d{3}$/.test(q) ? PENS.find((p) => p.num === q) : undefined;
  if (pen) return { rgb: parseColor(pen.hex)!, label: `Pen ${pen.num} ${pen.name}`, fromPen: pen };
  const rgb = parseColor(q);
  if (rgb) return { rgb, label: toHex(rgb) };
  return undefined;
}

export default function Command(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const prefs = getPreferenceValues<Preferences.FindPen>();
  const [query, setQuery] = useState(props.launchContext?.hex ?? "");
  const [showingDetail, setShowingDetail] = useState(true);

  const pens = useMemo(
    () => (prefs.includeMetallic ? PENS : PENS.filter((p) => p.series === "standard")),
    [prefs.includeMetallic],
  );
  const target = useMemo(() => resolveTarget(query), [query]);
  const count = Number(prefs.resultCount) || 15;

  const matches: Match<Pen>[] = useMemo(() => {
    if (!target) return [];
    // When looking up a pen number, show that pen plus its closest alternatives.
    const pool = target.fromPen ? pens.filter((p) => p.num !== target.fromPen!.num) : pens;
    return rankByColor(target.rgb, pool).slice(0, count);
  }, [target, pens, count]);

  // No color typed: filter the full catalog by number or name instead.
  const textResults = useMemo(() => {
    if (target) return [];
    const q = query.trim().toLowerCase();
    return pens.filter((p) => !q || p.num.includes(q) || p.name.toLowerCase().includes(q));
  }, [target, query, pens]);

  const pickAction = (
    <Action
      title="Pick Color on Screen"
      icon={Icon.EyeDropper}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "p" },
        Windows: { modifiers: ["ctrl", "shift"], key: "p" },
      }}
      onAction={async () => {
        try {
          await launchCommand({ name: "pick-pen-color", type: LaunchType.UserInitiated });
        } catch (error) {
          if (isLaunchTimeout(error)) return;
          await showFailureToast(error, { title: "Could not open the color picker" });
        }
      }}
    />
  );

  const toggleDetailAction = (
    <Action
      title={showingDetail ? "Hide Details" : "Show Details"}
      icon={Icon.Sidebar}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
      onAction={() => setShowingDetail((v) => !v)}
    />
  );

  const penActions = (pen: Pen) => (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Pen Number" content={pen.num} />
      <Action.CopyToClipboard title="Copy Pen Number and Name" content={`${pen.num} ${pen.name}`} />
      <Action.CopyToClipboard title="Copy Pen Hex" content={pen.hex} shortcut={Keyboard.Shortcut.Common.Copy} />
      <Action
        title="Find Pens Similar to This One"
        icon={Icon.MagnifyingGlass}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "f" },
          Windows: { modifiers: ["ctrl", "shift"], key: "f" },
        }}
        onAction={() => setQuery(pen.num)}
      />
      {pickAction}
      {toggleDetailAction}
    </ActionPanel>
  );

  const penDetail = (pen: Pen, deltaE?: number) => (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          {target && (
            <List.Item.Detail.Metadata.Label
              title={target.fromPen ? `Pen ${target.fromPen.num}` : "Your color"}
              text={toHex(target.rgb)}
              icon={swatch(toHex(target.rgb))}
            />
          )}
          <List.Item.Detail.Metadata.Label title="Pen color" text={pen.hex} icon={swatch(pen.hex)} />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Pen" text={`${pen.num} – ${pen.name}`} />
          <List.Item.Detail.Metadata.Label title="Set" text={pen.series === "metallic" ? "Metallic" : "Standard"} />
          {deltaE !== undefined && (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.TagList title="Match">
                <List.Item.Detail.Metadata.TagList.Item text={describeDelta(deltaE)} color={deltaColor(deltaE)} />
              </List.Item.Detail.Metadata.TagList>
              <List.Item.Detail.Metadata.Label title="Difference (ΔE 2000)" text={deltaE.toFixed(1)} />
            </>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );

  return (
    <List
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Hex (#C2413B), rgb(194 65 59), pen number or name…"
      isShowingDetail={showingDetail && (matches.length > 0 || textResults.length > 0)}
      filtering={false}
    >
      {target ? (
        <>
          <List.Section title="Color">
            <List.Item
              title={target.label}
              icon={swatch(toHex(target.rgb))}
              accessories={[{ text: toHex(target.rgb) }]}
              detail={
                target.fromPen ? (
                  penDetail(target.fromPen)
                ) : (
                  <List.Item.Detail
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title="Your color"
                          text={toHex(target.rgb)}
                          icon={swatch(toHex(target.rgb))}
                        />
                        <List.Item.Detail.Metadata.Label title="RGB" text={target.rgb.join(", ")} />
                        {matches[0] && (
                          <>
                            <List.Item.Detail.Metadata.Separator />
                            <List.Item.Detail.Metadata.Label
                              title="Best match"
                              text={`${matches[0].item.num} – ${matches[0].item.name}`}
                              icon={swatch(matches[0].item.hex)}
                            />
                            <List.Item.Detail.Metadata.TagList title="Match">
                              <List.Item.Detail.Metadata.TagList.Item
                                text={describeDelta(matches[0].deltaE)}
                                color={deltaColor(matches[0].deltaE)}
                              />
                            </List.Item.Detail.Metadata.TagList>
                            <List.Item.Detail.Metadata.Label
                              title="Difference (ΔE 2000)"
                              text={matches[0].deltaE.toFixed(1)}
                            />
                          </>
                        )}
                      </List.Item.Detail.Metadata>
                    }
                  />
                )
              }
              actions={
                target.fromPen ? (
                  penActions(target.fromPen)
                ) : (
                  <ActionPanel>
                    {pickAction}
                    <Action.CopyToClipboard title="Copy Hex" content={toHex(target.rgb)} />
                    {toggleDetailAction}
                  </ActionPanel>
                )
              }
            />
          </List.Section>
          <List.Section title={target.fromPen ? "Closest other pens" : "Closest pens"} subtitle={`${matches.length}`}>
            {matches.map(({ item: pen, deltaE }, i) => (
              <List.Item
                key={pen.num}
                icon={swatch(pen.hex)}
                title={`${pen.num}  ${pen.name}`}
                subtitle={pen.series === "metallic" ? "Metallic" : undefined}
                keywords={[pen.num]}
                accessories={
                  showingDetail
                    ? [{ tag: { value: `#${i + 1}`, color: deltaColor(deltaE) } }]
                    : [
                        { tag: { value: describeDelta(deltaE), color: deltaColor(deltaE) } },
                        { text: `ΔE ${deltaE.toFixed(1)}` },
                      ]
                }
                detail={penDetail(pen, deltaE)}
                actions={penActions(pen)}
              />
            ))}
          </List.Section>
        </>
      ) : textResults.length > 0 ? (
        <List.Section title="All pens" subtitle={`${textResults.length}`}>
          {textResults.map((pen) => (
            <List.Item
              key={pen.num}
              icon={swatch(pen.hex)}
              title={`${pen.num}  ${pen.name}`}
              subtitle={pen.series === "metallic" ? "Metallic" : undefined}
              detail={penDetail(pen)}
              actions={penActions(pen)}
            />
          ))}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={Icon.EyeDropper}
          title="No pen or color found"
          description="Type a hex code, an rgb() value, a pen number, or use “Pick Color on Screen” (⌘⇧P / Ctrl+Shift+P)."
          actions={<ActionPanel>{pickAction}</ActionPanel>}
        />
      )}
    </List>
  );
}
