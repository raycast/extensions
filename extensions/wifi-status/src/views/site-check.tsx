import { Action, ActionPanel, Clipboard, Form, Icon, List, showHUD, useNavigation, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { AskAi, canAskAi } from "../components/ask-ai";
import { FixAction } from "../components/fix-actions";
import { ICONS } from "../components/icons";
import { exec } from "../lib/exec";
import { checkSite, normalizeHost, siteReportMarkdown, type SiteReport } from "../lib/site";
import { buildSiteModel } from "../lib/site-model";
import { writeChart } from "../lib/raycast/charts";
import { accent, rowAccessories, verdictTint } from "../lib/raycast/tone";
import type { Readings } from "../lib/types";

/** "Check a Website" without a search text: a one-field form, then the result. */
export function SiteForm() {
  const { push } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Check Website"
            icon={Icon.MagnifyingGlass}
            onSubmit={(values: { site: string }) => {
              const host = normalizeHost(values.site);
              if (!host) {
                setError("Enter a website like example.com");
                return;
              }
              push(<SiteResult host={host} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="site"
        title="Website"
        placeholder="example.com"
        error={error}
        onChange={() => setError(undefined)}
        info="The site that won't load on this network while others do. Wi-Fi Status checks DNS, the HTTP answer, connections, the packet size and your public IP. Tip: type the address in Wi-Fi Status's search bar."
      />
      <Form.Description text="Sent only for the checks: DNS lookups of the site at your DNS, Google (8.8.8.8) and Cloudflare (1.1.1.1); one request to the site and one to apple.com; a ping to 8.8.8.8 for the packet size; your public IP from 1.1.1.1/cdn-cgi/trace and its provider via Team Cymru's DNS. Nothing else." />
    </Form>
  );
}

export function SiteResult({ host }: { host: string }) {
  const [report, setReport] = useState<SiteReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState("Starting…");
  const [run, setRun] = useState(0);
  useEffect(() => {
    let alive = true;
    setReport(null);
    setError(null);
    checkSite(exec, host, (s) => alive && setStep(s))
      .then((r) => alive && setReport(r))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [host, run]);

  if (error) {
    return (
      <List navigationTitle={`Check ${host}`}>
        <List.EmptyView
          icon={Icon.Warning}
          title={`Couldn't check ${host}`}
          description={error}
          actions={
            <ActionPanel>
              <Action title="Check Again" icon={Icon.Repeat} onAction={() => setRun((n) => n + 1)} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  if (!report) {
    return (
      <List isLoading navigationTitle={`Check ${host}`}>
        <List.EmptyView icon={Icon.Globe} title={`Checking ${host}`} description={step} />
      </List>
    );
  }
  const model = buildSiteModel(report, writeChart);
  const text = siteReportMarkdown(report);
  const fake = {
    route: { gateway: report.gateway, interface: null },
    publicIp: report.publicIp,
    captive: report.captive ?? null,
  } as unknown as Readings;
  return (
    <List isShowingDetail navigationTitle={`Check ${host}`}>
      {[model.verdict, ...model.items].map((item) => {
        const color = accent(item.tone);
        const isVerdict = item.id === "site-verdict";
        return (
          <List.Item
            key={item.id}
            title={item.title}
            icon={{ source: ICONS[item.icon], tintColor: isVerdict ? verdictTint(item.tone) : color }}
            subtitle={item.subtitle}
            accessories={isVerdict ? [] : rowAccessories(item.tone, item.tag)}
            detail={
              // The facts are designed images in the markdown: no metadata table under the picture.
              <List.Item.Detail markdown={item.markdown} />
            }
            actions={
              <ActionPanel>
                {item.fixes.map((f) => (
                  <FixAction key={f} fix={f} readings={fake} />
                ))}
                {item.links.map((l) => (
                  <Action.OpenInBrowser key={l.url} title={l.title} url={l.url} />
                ))}
                <Action
                  title="Copy Check for AI"
                  icon={Icon.Stars}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                  onAction={async () => {
                    await Clipboard.copy(text);
                    await showHUD("Copied check for AI");
                  }}
                />
                {canAskAi() && (
                  <Action.Push
                    title="Ask Raycast AI About This"
                    icon={Icon.Stars}
                    shortcut={{ modifiers: ["cmd"], key: "j" }}
                    target={
                      <AskAi
                        question={`Why won't ${host} load on this network, and what should I do?`}
                        context={text}
                      />
                    }
                  />
                )}
                <Action
                  title="Check Again"
                  icon={Icon.Repeat}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => setRun((n) => n + 1)}
                />
                <Action.OpenInBrowser title={`Open ${host}`} url={`https://${host}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
