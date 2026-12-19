import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { ReactNode, useMemo, useState } from "react";
import { formatDate } from "../sofa/format";
import { CveFilter, searchCves, shortName } from "../sofa/normalize";
import { CveEntry } from "../sofa/types";
import { EXPLOITED_ICON } from "./shared";

/** More rows than this make the list slow; the section title tells how many matched. */
const MAX_ROWS = 100;
/** Tags shown under "Fixed In" before the rest is summed up. */
const MAX_FIX_TAGS = 14;

function cveMarkdown(cve: CveEntry): string {
  const parts = [`# ${cve.id}`];
  if (cve.impact) parts.push(`**Impact:** ${cve.impact}`);
  if (cve.description) parts.push(cve.description);
  if (cve.exploitedStatement) parts.push(`> ${cve.exploitedStatement}`);
  if (cve.availableFor) parts.push(`**Available for:** ${cve.availableFor}`);
  if (!cve.impact && !cve.description && !cve.exploitedStatement) {
    parts.push("_SOFA has no description for this CVE. Open it in the NVD for details._");
  }
  return parts.join("\n\n");
}

function CveDetail(props: { cve: CveEntry }) {
  const { cve } = props;
  const fixes = cve.fixedIn.slice(0, MAX_FIX_TAGS);
  const Metadata = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      markdown={cveMarkdown(cve)}
      metadata={
        <Metadata>
          <Metadata.TagList title="Status">
            {cve.exploited && <Metadata.TagList.Item text="Actively Exploited" color={Color.Red} />}
            {cve.inKev && <Metadata.TagList.Item text="CISA KEV" color={Color.Orange} />}
            {!cve.exploited && !cve.inKev && <Metadata.TagList.Item text="No Known Exploitation" />}
          </Metadata.TagList>
          {cve.component && <Metadata.Label title="Component" text={cve.component} />}
          {cve.kev && (
            <>
              <Metadata.Separator />
              {(cve.kev.vendor || cve.kev.product) && (
                <Metadata.Label
                  title="KEV Product"
                  text={[cve.kev.vendor, cve.kev.product].filter(Boolean).join(" – ")}
                />
              )}
              {cve.kev.dateAdded && <Metadata.Label title="Added to KEV" text={formatDate(cve.kev.dateAdded)} />}
              {cve.kev.dueDate && <Metadata.Label title="KEV Due Date" text={formatDate(cve.kev.dueDate)} />}
              {cve.kev.ransomware && <Metadata.Label title="Ransomware Use" text={cve.kev.ransomware} />}
            </>
          )}
          <Metadata.Separator />
          {cve.fixedIn.length > 0 ? (
            <Metadata.TagList title="Fixed In">
              {fixes.map((release) => (
                <Metadata.TagList.Item key={release.key} text={shortName(release)} />
              ))}
              {cve.fixedIn.length > fixes.length && (
                <Metadata.TagList.Item text={`+${cve.fixedIn.length - fixes.length} more`} />
              )}
            </Metadata.TagList>
          ) : (
            <Metadata.Label title="Fixed In" text="No release in the feeds" />
          )}
          {cve.lastFixDate && <Metadata.Label title="Latest Fix" text={formatDate(cve.lastFixDate)} />}
        </Metadata>
      }
    />
  );
}

function fixList(cve: CveEntry): string {
  return cve.fixedIn.map((release) => `${shortName(release)}${release.build ? ` (${release.build})` : ""}`).join("\n");
}

export interface CveListProps {
  cves: CveEntry[];
  navigationTitle?: string;
  isLoading?: boolean;
  /** Shows the dropdown that limits the list to exploited CVEs */
  showFilter?: boolean;
  /** Shown instead of "no match" while there is no data at all */
  emptyView?: ReactNode;
  /** Extra actions at the end of every panel, e.g. reloading the feeds */
  extraActions?: ReactNode;
}

/** Searchable list of CVEs with details; used for the search command and for the CVEs of one release. */
export function CveList(props: CveListProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CveFilter>("all");
  const { matches, total } = useMemo(
    () => searchCves(props.cves, query, filter, MAX_ROWS),
    [props.cves, query, filter],
  );

  const sectionTitle =
    total > matches.length ? `Showing ${matches.length} of ${total} – Type to Narrow Down` : `${total} CVEs`;

  return (
    <List
      isLoading={props.isLoading}
      navigationTitle={props.navigationTitle}
      isShowingDetail={matches.length > 0}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by CVE ID, component, impact or release"
      searchBarAccessory={
        props.showFilter ? (
          <List.Dropdown tooltip="Filter" storeValue onChange={(value) => setFilter(value as CveFilter)}>
            <List.Dropdown.Item title="All CVEs" value="all" icon={Icon.Shield} />
            <List.Dropdown.Item title="Actively Exploited" value="exploited" icon={EXPLOITED_ICON} />
            <List.Dropdown.Item title="In CISA KEV" value="kev" icon={Icon.Warning} />
          </List.Dropdown>
        ) : undefined
      }
    >
      {matches.length === 0 &&
        (props.cves.length === 0 && props.emptyView ? (
          props.emptyView
        ) : (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No CVE matches"
            actions={props.extraActions ? <ActionPanel>{props.extraActions}</ActionPanel> : undefined}
          />
        ))}
      <List.Section title={sectionTitle}>
        {matches.map((cve) => (
          <List.Item
            key={cve.id}
            title={cve.id}
            icon={cve.exploited ? EXPLOITED_ICON : Icon.Shield}
            accessories={cve.inKev && !cve.exploited ? [{ icon: Icon.Warning, tooltip: "In CISA KEV" }] : undefined}
            detail={<CveDetail cve={cve} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open in NVD" url={`https://nvd.nist.gov/vuln/detail/${cve.id}`} />
                  <Action.OpenInBrowser
                    title="Open on CVE.org"
                    icon={Icon.Globe}
                    url={`https://www.cve.org/CVERecord?id=${cve.id}`}
                  />
                  {cve.fixedIn[0]?.securityInfo && (
                    <Action.OpenInBrowser
                      title={`Open Security Notes of ${shortName(cve.fixedIn[0])}`}
                      icon={Icon.Document}
                      url={cve.fixedIn[0].securityInfo}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy CVE ID"
                    content={cve.id}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {cve.fixedIn.length > 0 && (
                    <Action.CopyToClipboard
                      title="Copy Fixing Releases"
                      content={fixList(cve)}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                    />
                  )}
                </ActionPanel.Section>
                {props.extraActions}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
