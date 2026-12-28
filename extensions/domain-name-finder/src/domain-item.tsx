import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import type { ReactNode } from "react";
import type { Domain } from "./api";

const usd = (amount: number) => `$${amount.toFixed(2)}`;

/** What it costs, in a few words: "$6.68 first year, then $20.18" or "$79.98/yr". */
function priceOf(d: Domain): string | null {
  if (!d.available) return null;
  if (d.promotion) {
    const { first_year_usd: first, renews_usd: then } = d.promotion;
    return then ? `${usd(first)} first year, then ${usd(then)}` : `${usd(first)} first year`;
  }
  return d.price_per_year;
}

/** Our own pages count where a visit came from, so the site knows this extension is used. */
function fromRaycast(link: string): string {
  const url = new URL(link);
  url.searchParams.set("utm_source", "raycast");
  return url.toString();
}

const title = (word: string) => (word === "godaddy" ? "GoDaddy" : word.charAt(0).toUpperCase() + word.slice(1));

export function DomainItem({
  domain: d,
  all,
  children,
}: {
  domain: Domain;
  all: readonly Domain[];
  children?: ReactNode;
}) {
  const price = priceOf(d);
  const free = all.filter((x) => x.available).map((x) => x.domain);
  const registrars = Object.entries(d.register_options ?? {}).filter(([, link]) => link.includes("/register/"));
  const tag =
    d.available === null
      ? { value: "No answer", color: Color.SecondaryText }
      : d.available
        ? { value: "Free", color: Color.Green }
        : { value: "Taken", color: Color.SecondaryText };

  return (
    <List.Item
      title={d.domain}
      icon={
        d.available
          ? { source: Icon.CheckCircle, tintColor: Color.Green }
          : {
              source: d.available === null ? Icon.QuestionMarkCircle : Icon.XMarkCircle,
              tintColor: Color.SecondaryText,
            }
      }
      accessories={[
        ...(price ? [{ text: price, tooltip: d.price_note ?? undefined }] : []),
        ...(d.available && d.is_premium ? [{ tag: { value: "Premium", color: Color.Orange } }] : []),
        { tag },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {d.available && d.register_url && (
              <Action.OpenInBrowser title="Register" icon={Icon.Cart} url={fromRaycast(d.register_url)} />
            )}
            {!d.available && (
              <Action.OpenInBrowser title="Open Website" icon={Icon.Globe} url={`https://${d.domain}`} />
            )}
            {!d.available && d.live_check_url && (
              <Action.OpenInBrowser
                title="See Free Names Like It"
                icon={Icon.LightBulb}
                url={fromRaycast(d.live_check_url)}
              />
            )}
            <Action.CopyToClipboard title="Copy Domain" icon={Icon.Clipboard} content={d.domain} />
            {free.length > 1 && (
              <Action.CopyToClipboard
                title={`Copy All ${free.length} Free Domains`}
                icon={Icon.Clipboard}
                content={free.join("\n")}
                shortcut={Keyboard.Shortcut.Common.CopyPath}
              />
            )}
          </ActionPanel.Section>
          {d.available && registrars.length > 0 && (
            <ActionPanel.Section title="Register at">
              {registrars.map(([registrar, link]) => (
                <Action.OpenInBrowser
                  key={registrar}
                  title={title(registrar)}
                  icon={Icon.Cart}
                  url={fromRaycast(link)}
                />
              ))}
            </ActionPanel.Section>
          )}
          {children && <ActionPanel.Section>{children}</ActionPanel.Section>}
        </ActionPanel>
      }
    />
  );
}

/** Exact match first when typed, then free names, then taken ones, each under its own heading with their number. */
export function DomainSections({
  domains,
  exact,
  action,
}: {
  domains: readonly Domain[];
  exact?: string | null;
  action?: (d: Domain) => ReactNode;
}) {
  const exactKey = exact?.toLowerCase() ?? null;
  const exactMatch = exactKey ? domains.find((d) => d.domain.toLowerCase() === exactKey) : undefined;
  const rest = exactMatch ? domains.filter((d) => d !== exactMatch) : domains;

  const groups: [string, Domain[]][] = [
    ...(exactMatch ? ([["Exact Match", [exactMatch]]] as [string, Domain[]][]) : []),
    ["Free", rest.filter((d) => d.available)],
    ["Taken", rest.filter((d) => d.available === false)],
    ["No Answer From the Registry", rest.filter((d) => d.available === null)],
  ];
  return groups
    .filter(([, group]) => group.length > 0)
    .map(([heading, group]) => (
      <List.Section
        key={heading}
        title={heading}
        subtitle={heading === "Exact Match" ? undefined : String(group.length)}
      >
        {group.map((d) => (
          <DomainItem key={d.domain} domain={d} all={domains}>
            {action?.(d)}
          </DomainItem>
        ))}
      </List.Section>
    ));
}
