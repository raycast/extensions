import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { Fragment } from "react";
import { webPage } from "../lib/address";
import { Connection, DeviceDetail, Finding, HistoryEvent, OpenPort } from "../lib/documents";
import { askForDevice } from "../lib/netfox";
import { ago, dateTime, escapeMarkdown, wordsOf } from "../lib/text";
import { useAnswer } from "../lib/use-answer";
import { Who } from "../lib/who";
import { OpenNetfoxAction, RefreshAction, SshActions } from "./actions";
import { levelOf } from "./look";
import { ValueRow } from "./metadata";
import { FailureView, NotesSection } from "./states";

const { Metadata } = List.Item.Detail;

/** One device in full: what was found on it, and what happened to it. */
export function DeviceDetails({ who, onRefreshList }: { who: Who; onRefreshList: () => void }) {
  const { answer, failure, isLoading, reload } = useAnswer(() => askForDevice(who));
  const { pop } = useNavigation();
  // asking again from here would ask about the device as the old list has it
  const refreshList = () => {
    pop();
    onRefreshList();
  };
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!!answer}
      navigationTitle={who.name}
      searchBarPlaceholder="Filter findings, ports and history"
    >
      {answer ? (
        <>
          <Findings answer={answer} onRefresh={reload} />
          <Ports answer={answer} onRefresh={reload} />
          <Connections answer={answer} onRefresh={reload} />
          <History answer={answer} onRefresh={reload} />
          <NotesSection answer={answer} onRefresh={reload} />
        </>
      ) : (
        failure && <FailureView failure={failure} onRefresh={failure.kind === "staleList" ? refreshList : reload} />
      )}
    </List>
  );
}

type Section = { answer: DeviceDetail & { asOf: number }; onRefresh: () => void };

const PlainActions = (props: { onRefresh: () => void }) => (
  <ActionPanel>
    <OpenNetfoxAction />
    <RefreshAction onRefresh={props.onRefresh} />
  </ActionPanel>
);

/** A finding in Netfox's own words: what was seen, why it matters, what to do. */
export const findingMarkdown = (finding: Finding) =>
  `## ${escapeMarkdown(finding.title)}\n\n${escapeMarkdown(finding.why)}`;

function Findings({ answer, onRefresh }: Section) {
  const { device, findings, accepted } = answer;
  const risk = levelOf(device.risk);
  return (
    <List.Section title="Findings">
      {findings.map((finding, index) => (
        <List.Item
          key={`${finding.title}-${index}`}
          icon={levelOf(finding.severity).icon}
          title={finding.title}
          accessories={finding.port === null ? [] : [{ tag: String(finding.port) }]}
          detail={<List.Item.Detail markdown={findingMarkdown(finding)} />}
          actions={<PlainActions onRefresh={onRefresh} />}
        />
      ))}
      {findings.length === 0 && (
        <List.Item
          icon={risk.icon}
          title={device.risk === null ? "Ports Not Scanned" : "Nothing Found"}
          detail={
            <List.Item.Detail
              markdown={
                device.risk === null
                  ? "## Not scanned\n\nNothing is known of this device's open ports or of its risk. Press **Probe Ports** on it in Netfox to find out."
                  : "## Nothing found\n\nNone of Netfox's rules speaks of the ports it found open."
              }
            />
          }
          actions={<PlainActions onRefresh={onRefresh} />}
        />
      )}
      {accepted.map((finding, index) => (
        <List.Item
          key={`accepted-${finding.title}-${index}`}
          icon={{ source: Icon.CheckCircle, tintColor: Color.SecondaryText }}
          title={finding.title}
          accessories={[{ text: "Accepted" }]}
          detail={
            <List.Item.Detail
              markdown={`## ${escapeMarkdown(finding.title)}\n\nYou accepted this finding in Netfox: it does not count in the device's risk.`}
              metadata={
                <Metadata>
                  <ValueRow
                    title="Accepted"
                    value={finding.acceptedAt === null ? null : dateTime(finding.acceptedAt)}
                  />
                </Metadata>
              }
            />
          }
          actions={<PlainActions onRefresh={onRefresh} />}
        />
      ))}
    </List.Section>
  );
}

function Ports({ answer, onRefresh }: Section) {
  const { ports, device, asOf } = answer;
  if (!ports?.length) return null;
  return (
    <List.Section title="Open Ports" subtitle={String(ports.length)}>
      {ports.map((port) => (
        <PortItem key={port.port} port={port} address={device.ipv4} asOf={asOf} onRefresh={onRefresh} />
      ))}
    </List.Section>
  );
}

const factOf = (port: OpenPort, from: string, name: string) =>
  port.reads.find((read) => read.from === from)?.facts.find(([fact]) => fact === name)?.[1];

function PortItem(props: { port: OpenPort; address: string | null; asOf: number; onRefresh: () => void }) {
  const { port, address, asOf, onRefresh } = props;
  const page = webPage(address, port.port, factOf(port, "web", "scheme"));
  return (
    <List.Item
      icon={page ? Icon.Globe : port.port === 22 ? Icon.Terminal : Icon.Plug}
      title={String(port.port)}
      subtitle={port.name ?? port.service ?? undefined}
      keywords={[port.name ?? "", port.service ?? ""]}
      detail={
        <List.Item.Detail
          metadata={
            <Metadata>
              <ValueRow title="Port" value={port.port} />
              <ValueRow title="Name" value={port.name} />
              <ValueRow title="Service" value={port.service} />
              <ValueRow title="Found Open" value={port.readAt === null ? null : ago(port.readAt, asOf)} />
              {port.reads.length === 0 && <ValueRow title="What It Says" value="Not read" />}
              {port.reads.map((read, index) => (
                <Fragment key={`${read.from}-${index}`}>
                  <Metadata.Separator />
                  <ValueRow title="It Said Over" value={read.from} />
                  {read.facts.map(([name, value]) => (
                    <ValueRow key={name} title={wordsOf(name)} value={value} />
                  ))}
                  <ValueRow title="Read" value={read.readAt === null ? null : ago(read.readAt, asOf)} />
                </Fragment>
              ))}
            </Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {page && <Action.OpenInBrowser title="Open Web Page" url={page} />}
          {port.port === 22 && <SshActions address={address} />}
          <Action.CopyToClipboard title="Copy Port" content={String(port.port)} />
          <OpenNetfoxAction />
          <RefreshAction onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}

const VIA: Record<string, string> = { ethernet: "Ethernet", wifi: "Wi-Fi" };

function Connections({ answer, onRefresh }: Section) {
  const { connections, hostname, roles, asOf } = answer;
  const how = (connection: Connection) => connection.via.map((via) => VIA[via] ?? via).join(", ");
  return (
    <List.Section title="On the Network">
      {connections.map((connection, index) => (
        <List.Item
          key={index}
          icon={{ source: Icon.Network, tintColor: connection.online ? Color.Green : Color.SecondaryText }}
          title={connection.ipv4 ?? connection.ipv6 ?? connection.mac ?? "Connection"}
          subtitle={how(connection)}
          detail={
            <List.Item.Detail
              metadata={
                <Metadata>
                  <ValueRow
                    title="Status"
                    value={connection.online ? "Online" : "Offline"}
                    color={connection.online ? Color.Green : Color.SecondaryText}
                  />
                  <ValueRow title="IP Address" value={connection.ipv4} />
                  <ValueRow title="IPv6 Address" value={connection.ipv6} />
                  <ValueRow title="MAC Address" value={connection.mac} />
                  <ValueRow title="Connected By" value={how(connection)} />
                  <ValueRow
                    title="Last Seen"
                    value={connection.lastSeen === null ? null : ago(connection.lastSeen, asOf)}
                  />
                  <Metadata.Separator />
                  <ValueRow title="Name on the Network" value={hostname} />
                  <ValueRow title="Works As" value={roles.map((role) => ROLE[role] ?? role).join(", ")} />
                </Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              {connection.ipv4 && <Action.CopyToClipboard title="Copy IP Address" content={connection.ipv4} />}
              <OpenNetfoxAction />
              <RefreshAction onRefresh={onRefresh} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

const ROLE: Record<string, string> = { router: "Router", dhcp: "DHCP server", dns: "DNS server" };

const change = ({ from, to }: HistoryEvent) => (from && to ? `${from} → ${to}` : (to ?? from ?? undefined));

function History({ answer, onRefresh }: Section) {
  const { history, asOf } = answer;
  if (history?.length === 0) return null;
  return (
    <List.Section title="History" subtitle="Latest first">
      {history === null && (
        <List.Item
          icon={{ source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText }}
          title="Not Read"
          detail={<List.Item.Detail markdown="Netfox could not read this device's history just now." />}
          actions={<PlainActions onRefresh={onRefresh} />}
        />
      )}
      {history?.map((event, index) => (
        <List.Item
          key={`${event.at}-${index}`}
          icon={Icon.Clock}
          title={wordsOf(event.event)}
          accessories={[{ text: ago(event.at, asOf) }]}
          detail={
            <List.Item.Detail
              metadata={
                <Metadata>
                  <ValueRow title="What" value={wordsOf(event.event)} />
                  <ValueRow title="When" value={dateTime(event.at)} />
                  <ValueRow title="Change" value={change(event)} />
                </Metadata>
              }
            />
          }
          actions={<PlainActions onRefresh={onRefresh} />}
        />
      ))}
    </List.Section>
  );
}
