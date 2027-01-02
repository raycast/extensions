import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { OpenNetfoxAction, RefreshAction, SshActions } from "./components/actions";
import { DeviceDetails, findingMarkdown } from "./components/device-details";
import { levelOf, statusOf } from "./components/look";
import { ValueRow, ValuesRow } from "./components/metadata";
import { FailureView, NotesSection, RememberedSection } from "./components/states";
import { webPage } from "./lib/address";
import { Exposed, ExposedService, Risk } from "./lib/documents";
import { askForView, EXPOSED } from "./lib/netfox";
import { deviceTitles } from "./lib/rows";
import { matches } from "./lib/search";
import { ago, count, escapeMarkdown } from "./lib/text";
import { useAnswer } from "./lib/use-answer";

const { Metadata } = List.Item.Detail;

const load = () => askForView(EXPOSED);

export default function Command() {
  const [search, setSearch] = useState("");
  const { answer, failure, now, isLoading, reload } = useAnswer(load);
  const isOld = failure !== null;
  // the same bar before the answer and after: what is typed while Netfox answers filters what it says
  const bar = {
    isLoading,
    searchBarPlaceholder: "Search by device, address, port or service",
    filtering: false,
    onSearchTextChange: setSearch,
  };

  if (!answer) return <List {...bar}>{failure && <FailureView failure={failure} onRefresh={reload} />}</List>;

  const { scanned } = answer;
  const risks = answer.risks.filter(({ device, ipv4, findings }) =>
    matches([device, ipv4, ...findings.flatMap(({ title, port }) => [title, port])], search),
  );
  const services = answer.services.filter(({ port, name, service, devices }) =>
    matches([port, name, service, ...devices.flatMap(({ device, ipv4 }) => [device, ipv4])], search),
  );
  const notScanned = answer.notScanned.filter(({ device, ipv4 }) => matches([device, ipv4], search));
  const nothing = risks.length + services.length + notScanned.length === 0;

  return (
    <List {...bar} isShowingDetail={!nothing || !!failure}>
      {nothing && !failure && <NothingView scanned={scanned} isSearch={search.trim() !== ""} onRefresh={reload} />}
      {failure && <RememberedSection failure={failure} asOf={answer.asOf} onRefresh={reload} />}
      <List.Section title="Devices at Risk" subtitle={String(risks.length)}>
        {risks.map((risk, index) => (
          <RiskItem
            key={`${risk.ipv4 ?? risk.device}-${index}`}
            risk={risk}
            now={now}
            isOld={isOld}
            onRefresh={reload}
          />
        ))}
      </List.Section>
      <List.Section title="Open Ports" subtitle={String(services.length)}>
        {services.map((service) => (
          <ServiceItem key={service.port} service={service} now={now} onRefresh={reload} />
        ))}
      </List.Section>
      <NotScannedSection notScanned={notScanned} scanned={scanned} onRefresh={reload} />
      {!nothing && <NotesSection answer={answer} onRefresh={reload} />}
    </List>
  );
}

function NothingView(props: { scanned: number; isSearch: boolean; onRefresh: () => void }) {
  const { scanned, isSearch, onRefresh } = props;
  const [title, description] = isSearch
    ? ["Nothing Matches", "Try a port, a service, or part of a device's name or address."]
    : scanned === 0
      ? ["No Device Scanned Yet", "Nothing is known of your devices' ports. Scan them from Netfox's Security tool."]
      : ["No Open Port Found", `Netfox found no open port on the ${count(scanned, "device")} it scanned.`];
  return (
    <List.EmptyView
      icon={isSearch ? Icon.MagnifyingGlass : Icon.Shield}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          <OpenNetfoxAction />
          <RefreshAction onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

function RiskItem(props: { risk: Risk; now: number; isOld: boolean; onRefresh: () => void }) {
  const { risk, now, isOld, onRefresh } = props;
  const level = levelOf(risk.risk);
  return (
    <List.Item
      icon={level.icon}
      title={risk.device}
      accessories={[{ text: count(risk.findings.length, "finding") }]}
      detail={
        <List.Item.Detail
          markdown={risk.findings.map(findingMarkdown).join("\n\n")}
          metadata={
            <Metadata>
              <ValueRow title="Risk" value={level.title} color={level.color} />
              <ValueRow title="IP Address" value={risk.ipv4} />
              <ValueRow title="Status" value={statusOf(risk.online, isOld).title} />
              <ValueRow title="Ports Read" value={risk.portsReadAt === null ? null : ago(risk.portsReadAt, now)} />
            </Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Show Device"
            icon={Icon.MagnifyingGlass}
            target={<DeviceDetails who={{ ...risk, name: risk.device }} onRefreshList={onRefresh} />}
          />
          {risk.ipv4 && (
            <Action.CopyToClipboard
              title="Copy IP Address"
              content={risk.ipv4}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          <OpenNetfoxAction />
          <RefreshAction onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

function ServiceItem(props: { service: ExposedService; now: number; onRefresh: () => void }) {
  const { service, now, onRefresh } = props;
  const { port, devices, severity } = service;
  const titles = deviceTitles(devices);
  const pages = devices.flatMap(({ ipv4 }, index) => {
    const page = webPage(ipv4, port);
    return page ? [{ title: titles[index], page }] : [];
  });
  const level = levelOf(severity);
  return (
    <List.Item
      icon={severity === null ? { source: Icon.Plug, tintColor: Color.SecondaryText } : level.icon}
      title={String(port)}
      subtitle={service.name ?? service.service ?? undefined}
      accessories={[{ text: count(devices.length, "device") }]}
      detail={
        <List.Item.Detail
          metadata={
            <Metadata>
              <ValueRow title="Port" value={port} />
              <ValueRow title="Name" value={service.name} />
              <ValueRow title="Service" value={service.service} />
              <ValueRow
                title="Worst Finding"
                // no rule speaks of the port: that is no verdict that it is safe
                value={severity === null ? "No rule for this port" : level.title}
                color={level.color}
              />
              <Metadata.Separator />
              {devices.map((holder, index) => (
                <ValuesRow
                  key={`${holder.ipv4 ?? holder.device}-${index}`}
                  title={holder.device}
                  values={[
                    ...(holder.ipv4 ? [holder.ipv4] : []),
                    ...(holder.online ? [] : ["Offline"]),
                    ...(holder.readAt === null ? [] : [ago(holder.readAt, now)]),
                  ]}
                />
              ))}
            </Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {devices.length > 0 && (
            <ActionPanel.Submenu title="Show Device…" icon={Icon.MagnifyingGlass}>
              {devices.map(({ device, ipv4, mac, readAt }, index) => (
                <Action.Push
                  key={`${ipv4 ?? device}-${index}`}
                  title={titles[index]}
                  target={<DeviceDetails who={{ name: device, ipv4, mac, port, readAt }} onRefreshList={onRefresh} />}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {pages.length === 1 && <Action.OpenInBrowser title="Open Web Page" url={pages[0].page} />}
          {pages.length > 1 && (
            <ActionPanel.Submenu title="Open Web Page…" icon={Icon.Globe}>
              {pages.map(({ title, page }, index) => (
                <Action.OpenInBrowser key={`${page}-${index}`} title={title} url={page} />
              ))}
            </ActionPanel.Submenu>
          )}
          {port === 22 && devices.length === 1 && <SshActions address={devices[0].ipv4} />}
          <Action.CopyToClipboard title="Copy Port" content={String(port)} shortcut={Keyboard.Shortcut.Common.Copy} />
          <OpenNetfoxAction />
          <RefreshAction onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

/** The devices this answer says nothing of: never scanned is not safe. */
function NotScannedSection(props: Pick<Exposed, "notScanned" | "scanned"> & { onRefresh: () => void }) {
  const { notScanned, scanned, onRefresh } = props;
  if (notScanned.length === 0) return null;
  const list = notScanned
    .map(({ device, ipv4 }) => `- ${escapeMarkdown(device)}${ipv4 ? ` (${escapeMarkdown(ipv4)})` : ""}`)
    .join("\n");
  return (
    <List.Section title="Not Scanned">
      <List.Item
        icon={{ source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText }}
        title={count(notScanned.length, "Device")}
        accessories={[{ text: "Risk not known" }]}
        detail={
          <List.Item.Detail
            markdown={`## Never scanned\n\nNetfox scanned ${count(scanned, "device")}. Of these it knows neither the open ports nor the risk, and nothing in this list speaks of them. Scan them from Netfox's Security tool.\n\n${list}`}
          />
        }
        actions={
          <ActionPanel>
            <OpenNetfoxAction />
            <RefreshAction onRefresh={onRefresh} />
          </ActionPanel>
        }
      />
    </List.Section>
  );
}
