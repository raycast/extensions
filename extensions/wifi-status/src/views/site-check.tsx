import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { AskAi, canAskAi } from "../components/ask-ai";
import { FixAction } from "../components/fix-actions";
import { ICONS } from "../components/icons";
import { exec } from "../lib/exec";
import { checkSite, normalizeHost, siteReportMarkdown } from "../lib/site";
import { buildSiteModel } from "../lib/site-model";
import { writeChart } from "../lib/raycast/charts";
import { accent, rowAccessories, verdictTint } from "../lib/raycast/tone";
import type { Readings } from "../lib/types";

/** "Check a Website" without a search text: a one-field form, then the result. */
export function SiteForm() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ site: string }>({
    onSubmit: (values) => {
      const host = normalizeHost(values.site);
      if (host) push(<SiteResult host={host} />);
    },
    validation: {
      site: (value) => (normalizeHost(value ?? "") ? undefined : "Enter a website like example.com"),
    },
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check Website" icon={Icon.MagnifyingGlass} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.site}
        title="Website"
        placeholder="example.com"
        info="The site that won't load on this network while others do. Wi-Fi Status checks DNS, the HTTP answer, connections, the packet size and your public IP. Tip: type the address in Wi-Fi Status's search bar."
      />
      <Form.Description text="Sent only for the checks: DNS lookups of the site at your DNS, Google (8.8.8.8) and Cloudflare (1.1.1.1); one request to the address your DNS gave for the site (redirects are not followed) and one to apple.com; a ping to 8.8.8.8 for the packet size; your public IP from 1.1.1.1/cdn-cgi/trace and its provider via Team Cymru's DNS. Nothing else." />
    </Form>
  );
}

export function SiteResult({ host }: { host: string }) {
  const [step, setStep] = useState("Starting…");
  // A new host or Check Again aborts the run under way: its progress and result are dropped.
  const abortable = useRef<AbortController>(null);
  const {
    data: report,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    (h: string) => {
      // This run's own signal: a later run's progress never mixes with an aborted one's.
      const signal = abortable.current?.signal;
      return checkSite(exec, h, (s) => {
        if (!signal?.aborted) setStep(s);
      });
    },
    [host],
    { abortable, onError: () => undefined },
  );

  if (isLoading || (!report && !error)) {
    return (
      <List isLoading navigationTitle={`Check ${host}`} searchBarPlaceholder="Filter checks">
        <List.EmptyView icon={Icon.Globe} title={`Checking ${host}`} description={step} />
      </List>
    );
  }
  if (error || !report) {
    return (
      <List navigationTitle={`Check ${host}`} searchBarPlaceholder="Filter checks">
        <List.EmptyView
          icon={Icon.Warning}
          title={`Couldn't check ${host}`}
          description={error?.message ?? "No result"}
          actions={
            <ActionPanel>
              <Action title="Check Again" icon={Icon.Repeat} onAction={revalidate} />
            </ActionPanel>
          }
        />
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
    <List isShowingDetail navigationTitle={`Check ${host}`} searchBarPlaceholder="Filter checks">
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
                  <Action.OpenInBrowser key={l.url} title={l.title} icon={Icon.Link} url={l.url} />
                ))}
                <Action
                  title="Copy Check for AI"
                  icon={Icon.Stars}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                  onAction={async () => {
                    await Clipboard.copy(text);
                    await showToast({ style: Toast.Style.Success, title: "Copied check for AI" });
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
                  onAction={revalidate}
                />
                <Action.OpenInBrowser title={`Open ${host}`} icon={Icon.Globe} url={`https://${host}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
