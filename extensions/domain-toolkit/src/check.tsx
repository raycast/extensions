import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  LaunchProps,
  List,
  getPreferenceValues,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Mode, Row, checkDns, checkHosting, checkMail, checkWeb, checkWhois, parseHost } from "./lib";
import { PropagationList } from "./propagation-list";
import { useHostInput } from "./use-host-input";

const ICONS = {
  ok: { source: Icon.CheckCircle, tintColor: Color.Green },
  warn: { source: Icon.ExclamationMark, tintColor: Color.Yellow },
  error: { source: Icon.XMarkCircle, tintColor: Color.Red },
  info: { source: Icon.Circle, tintColor: Color.SecondaryText },
};

const asText = (title: string, rows: Row[] = []) =>
  [`## ${title}`, ...rows.map((r) => `${r.label}: ${r.value}${r.note ? ` (${r.note})` : ""}`)].join("\n");

export default function Command(props: LaunchProps<{ arguments: Arguments.Check }>) {
  const { text, setText, host, suggestion, confirm } = useHostInput(props.arguments.domain);
  const [mode, setMode] = useState<Mode>("public");
  const [showDetail, setShowDetail] = useState(false);
  const { selectors } = getPreferenceValues<Preferences>();
  const extra = (selectors ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => parseHost(`${s}.invalid`));
  const options = { execute: !!host };

  const hosting = usePromise(checkHosting, [host ?? "", mode], options);
  const dns = usePromise(checkDns, [host ?? "", mode], options);
  const mail = usePromise((h: string, m: Mode) => checkMail(h, m, extra), [host ?? "", mode], options);
  const web = usePromise(checkWeb, [host ?? ""], options);
  const whois = usePromise(checkWhois, [host ?? ""], options);

  // usePromise keeps the previous result while loading, which would show it under the new domain.
  const whoisData = whois.isLoading ? undefined : whois.data;
  const sections = [
    { title: "Hosting", check: hosting, rows: hosting.data },
    { title: "DNS", check: dns, rows: dns.data },
    { title: "Mail", check: mail, rows: mail.data },
    { title: "Web", check: web, rows: web.data },
    { title: "Whois", check: whois, rows: whois.data?.rows },
  ].map(({ title, check, rows }) => ({ title, loading: check.isLoading, rows: check.isLoading ? undefined : rows }));
  const report = [`# ${host}`, ...sections.map((s) => asText(s.title, s.rows))].join("\n\n");
  const reload = () => [hosting, dns, mail, web, whois].forEach((check) => check.revalidate());

  return (
    <List
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Domain, URL or email address"
      isLoading={!!host && sections.some((s) => s.loading)}
      isShowingDetail={showDetail && !!host}
      searchBarAccessory={
        <List.Dropdown tooltip="DNS source" value={mode} onChange={(value) => setMode(value as Mode)}>
          <List.Dropdown.Item title="Via 1.1.1.1" value="public" />
          <List.Dropdown.Item title="Authoritative" value="authoritative" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Globe}
        title={host ? "Checking…" : suggestion ? `Check ${suggestion}?` : "Enter a domain"}
        description={suggestion && "Found on your clipboard. Nothing is sent until you press Enter."}
        actions={
          suggestion && (
            <ActionPanel>
              <Action title="Check Domain" icon={Icon.MagnifyingGlass} onAction={confirm} />
            </ActionPanel>
          )
        }
      />
      {host &&
        sections.map((section) => (
          <List.Section key={section.title} title={section.title} subtitle={section.loading ? "checking…" : host}>
            {section.rows?.map((r, index) => (
              <List.Item
                key={`${section.title}-${index}`}
                icon={ICONS[r.level]}
                title={r.label}
                subtitle={showDetail ? undefined : r.value}
                accessories={!showDetail && r.note ? [{ text: r.note, tooltip: r.note }] : []}
                detail={<List.Item.Detail markdown={`\`\`\`\n${r.value}\n\`\`\`\n\n${r.note ?? ""}`} />}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard title="Copy Value" content={r.value} />
                    <Action
                      title={showDetail ? "Hide Full Value" : "Show Full Value"}
                      icon={Icon.Sidebar}
                      onAction={() => setShowDetail(!showDetail)}
                    />
                    <Action.CopyToClipboard title="Copy Report" content={report} />
                    <Action.Push
                      title="Check Propagation"
                      icon={Icon.Globe}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
                      target={<PropagationList initial={host} />}
                    />
                    {whoisData && (
                      <Action.Push
                        title="Show Full Whois"
                        icon={Icon.Document}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
                        target={
                          <Detail
                            navigationTitle={`Whois ${whoisData.domain}`}
                            markdown={`\`\`\`\n${whoisData.raw}\n\`\`\``}
                            actions={
                              <ActionPanel>
                                <Action.CopyToClipboard content={whoisData.raw} />
                              </ActionPanel>
                            }
                          />
                        }
                      />
                    )}
                    <Action.OpenInBrowser url={`https://${host}`} shortcut={Keyboard.Shortcut.Common.Open} />
                    <Action
                      title="Check Again"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={reload}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}
