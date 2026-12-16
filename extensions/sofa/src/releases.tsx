import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useMemo, useState } from "react";
import { CveList } from "./components/cves";
import { InstallerActions } from "./components/installers";
import { installableText, preferredDeferral } from "./components/planner";
import { UpdateActions } from "./components/product-keys";
import {
  capitalize,
  EXPLOITED_ICON,
  FeedActions,
  PlatformDropdown,
  PlatformFilter,
  priorityColor,
  SofaEmptyView,
} from "./components/shared";
import { useSofa } from "./hooks";
import { daysSince, formatDate, relativeDays } from "./sofa/format";
import { installersFor } from "./sofa/normalize";
import { deferralTimeline, DeferralStep } from "./sofa/planner";
import { CveEntry, Dataset, Release } from "./sofa/types";

/** Exploited CVEs listed by ID in the detail view before the rest is summed up. */
const MAX_EXPLOITED_TAGS = 8;

function releaseMarkdown(release: Release): string {
  const parts = [`# ${release.name}`];
  if (release.summary) parts.push(`**${release.summary}**`);
  if (release.recommendation) parts.push(release.recommendation);
  if (release.context) parts.push(release.context);
  return parts.join("\n\n");
}

/** A few lines to paste into a ticket or a chat. */
function releaseSummary(release: Release): string {
  const lines = [
    `${release.name}${release.build ? ` (${release.build})` : ""}`,
    release.releaseDate ? `Released: ${formatDate(release.releaseDate)}` : "",
    `CVEs fixed: ${release.cves.length}${release.exploitedCount ? `, ${release.exploitedCount} actively exploited` : ""}`,
    release.summary ?? "",
    release.securityInfo ?? "",
  ];
  return lines.filter(Boolean).join("\n");
}

function stepText(step: DeferralStep): string {
  if (step.inDays > 0) return `in ${step.inDays} ${step.inDays === 1 ? "day" : "days"}`;
  return step.inDays === 0 ? "today" : "already offered";
}

function ReleaseDetail(props: { release: Release; deferral?: number }) {
  const { release } = props;
  const days = daysSince(release.releaseDate);
  // When devices with a deferral are offered the release; past dates say nothing new.
  const timeline = deferralTimeline(release, props.deferral);
  const ownStep = timeline.find((step) => step.days === props.deferral);
  const upcoming = timeline.filter((step) => step.inDays > 0);
  const exploited = release.cves.filter((cve) => cve.exploited);
  const Metadata = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      markdown={releaseMarkdown(release)}
      metadata={
        <Metadata>
          <Metadata.Label title="Version" text={release.version} />
          {release.allBuilds.length > 0 && (
            <Metadata.Label
              title={release.allBuilds.length > 1 ? "Builds" : "Build"}
              text={release.allBuilds.join(", ")}
            />
          )}
          {release.releaseDate && (
            <Metadata.Label
              title="Released"
              text={`${formatDate(release.releaseDate)}${days !== undefined ? ` · ${relativeDays(days)}` : ""}`}
            />
          )}
          {release.daysSincePrevious !== undefined && (
            <Metadata.Label title="After Previous Release" text={`${release.daysSincePrevious} days`} />
          )}
          {release.expirationDate && <Metadata.Label title="Installable Until" text={installableText(release)} />}
          {ownStep && (
            <Metadata.Label
              title={`Offered With ${ownStep.days}-Day Deferral`}
              text={`${formatDate(ownStep.date)} · ${stepText(ownStep)}`}
            />
          )}
          {upcoming.length > 0 && (
            <Metadata.TagList title="Deferrals Ending">
              {upcoming.map((step) => (
                <Metadata.TagList.Item
                  key={step.days}
                  text={`${step.days}d: ${formatDate(step.date).replace(/ \d{4}$/, "")}`}
                  color={step.days === props.deferral ? Color.Blue : undefined}
                />
              ))}
            </Metadata.TagList>
          )}
          {release.deviceScope === "device-specific" && (
            <Metadata.Label title="Scope" text={`Only for ${release.supportedDevices.length || "some"} devices`} />
          )}
          <Metadata.Separator />
          {release.priority && (
            <Metadata.TagList title="Priority">
              <Metadata.TagList.Item text={capitalize(release.priority)} color={priorityColor(release.priority)} />
            </Metadata.TagList>
          )}
          <Metadata.Label title="CVEs Fixed" text={String(release.cves.length)} />
          {exploited.length > 0 && (
            <Metadata.TagList title="Actively Exploited">
              {exploited.slice(0, MAX_EXPLOITED_TAGS).map((cve) => (
                <Metadata.TagList.Item key={cve.id} text={cve.id} color={Color.Red} />
              ))}
              {exploited.length > MAX_EXPLOITED_TAGS && (
                <Metadata.TagList.Item text={`+${exploited.length - MAX_EXPLOITED_TAGS} more`} color={Color.Red} />
              )}
            </Metadata.TagList>
          )}
          {release.securityInfo && (
            <Metadata.Link title="Security Notes" text="support.apple.com" target={release.securityInfo} />
          )}
        </Metadata>
      }
    />
  );
}

function ReleaseItem(props: {
  release: Release;
  cveIndex: Map<string, CveEntry>;
  dataset: Dataset;
  deferral?: number;
  onReload: () => void;
}) {
  const { release } = props;
  const days = daysSince(release.releaseDate);
  const installers =
    release.platform === "macos" ? installersFor(props.dataset.installers, release.version, release.build) : [];
  return (
    <List.Item
      title={release.name}
      keywords={[release.version, ...release.allBuilds, release.family]}
      icon={{ source: Icon.CircleFilled, tintColor: priorityColor(release.priority) }}
      accessories={[
        ...(release.exploitedCount > 0
          ? [{ icon: EXPLOITED_ICON, tooltip: `${release.exploitedCount} actively exploited CVEs fixed` }]
          : []),
        ...(release.isLatest ? [{ icon: Icon.Star, tooltip: "Latest release of this version" }] : []),
        ...(days !== undefined ? [{ text: `${days}d`, tooltip: `Released ${formatDate(release.releaseDate)}` }] : []),
      ]}
      detail={<ReleaseDetail release={release} deferral={props.deferral} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {release.securityInfo && <Action.OpenInBrowser title="Open Security Notes" url={release.securityInfo} />}
            {release.cves.length > 0 && (
              <Action.Push
                title="Show Fixed CVEs"
                icon={Icon.Shield}
                target={
                  <CveList
                    navigationTitle={`CVEs Fixed in ${release.name}`}
                    cves={release.cves
                      .map((ref) => props.cveIndex.get(ref.id))
                      .filter((cve): cve is CveEntry => cve !== undefined)}
                  />
                }
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Version"
              content={release.version}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {release.build && (
              <Action.CopyToClipboard
                title="Copy Build"
                content={release.build}
                shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Summary"
              content={releaseSummary(release)}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            />
          </ActionPanel.Section>
          <UpdateActions release={release} dataset={props.dataset} />
          <InstallerActions installers={installers} />
          <FeedActions onReload={props.onReload} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const sofa = useSofa();
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const { dataset } = sofa;
  const deferral = useMemo(preferredDeferral, []);

  const families = useMemo(
    () => (dataset?.families ?? []).filter((family) => platform === "all" || family.platform === platform),
    [dataset, platform],
  );
  const cveIndex = useMemo(() => new Map((dataset?.cves ?? []).map((cve) => [cve.id, cve])), [dataset]);

  return (
    <List
      isLoading={sofa.isLoading}
      isShowingDetail={families.length > 0}
      searchBarPlaceholder="Filter by name, version or build"
      searchBarAccessory={<PlatformDropdown onChange={setPlatform} />}
    >
      <SofaEmptyView sofa={sofa} noMatchTitle="No release matches" />
      {families.map((family) => (
        <List.Section key={family.key} title={family.label} subtitle={`${family.releases.length} releases`}>
          {family.releases.map((release) => (
            <ReleaseItem
              key={release.key}
              release={release}
              cveIndex={cveIndex}
              dataset={dataset as Dataset}
              deferral={deferral}
              onReload={sofa.reload}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
