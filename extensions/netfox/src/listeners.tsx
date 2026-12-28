import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { OpenNetfoxAction, RefreshAction } from "./components/actions";
import { ValueRow, ValuesRow } from "./components/metadata";
import { FailureView, NotesSection } from "./components/states";
import { localPage } from "./lib/address";
import { Listener } from "./lib/documents";
import { askForView, LISTENERS } from "./lib/netfox";
import { matches } from "./lib/search";
import { useAnswer } from "./lib/use-answer";

const { Metadata } = List.Item.Detail;

const load = () => askForView(LISTENERS);

export default function Command() {
  const [search, setSearch] = useState("");
  const { answer, failure, isLoading, reload } = useAnswer(load);
  // the same bar before the answer and after: what is typed while Netfox answers filters what it says
  const bar = {
    isLoading,
    searchBarPlaceholder: "Search by port or process",
    filtering: false,
    onSearchTextChange: setSearch,
  };

  if (!answer) return <List {...bar}>{failure && <FailureView failure={failure} onRefresh={reload} />}</List>;

  const listeners = (answer.listeners ?? []).filter(({ port, process, aliases, container, listensOn }) =>
    matches([port, process, container, listensOn, ...aliases], search),
  );
  const section = (title: string, openToNetwork: boolean) => {
    const shown = listeners.filter((listener) => listener.openToNetwork === openToNetwork);
    return (
      <List.Section title={title} subtitle={String(shown.length)}>
        {shown.map((listener, index) => (
          <ListenerItem key={`${listener.port}-${listener.process}-${index}`} listener={listener} onRefresh={reload} />
        ))}
      </List.Section>
    );
  };

  return (
    <List {...bar} isShowingDetail={listeners.length > 0}>
      {listeners.length === 0 && (
        <NothingView isUnread={answer.listeners === null} search={search} onRefresh={reload} />
      )}
      {listeners.length > 0 && (
        <>
          {section("Reachable from the Network", true)}
          {section("Only on This Mac", false)}
          <NotesSection answer={answer} onRefresh={reload} />
        </>
      )}
    </List>
  );
}

function NothingView(props: { isUnread: boolean; search: string; onRefresh: () => void }) {
  const actions = (
    <ActionPanel>
      <RefreshAction onRefresh={props.onRefresh} />
      <OpenNetfoxAction />
    </ActionPanel>
  );
  if (props.isUnread) {
    return (
      <List.EmptyView
        icon={Icon.QuestionMarkCircle}
        title="macOS Did Not Give the List"
        description="Which ports this Mac listens on is not known now. Try again."
        actions={actions}
      />
    );
  }
  return (
    <List.EmptyView
      icon={Icon.Plug}
      title={props.search ? "No Port Matches" : "Nothing Is Listening"}
      description={
        props.search
          ? "A port of the system or of another user is not listed: macOS shows those only to an administrator."
          : "None of your programs listens on a TCP port. Those of the system and of other users are not listed."
      }
      actions={actions}
    />
  );
}

const LISTENS_ON: Record<string, string> = { loopback: "Loopback only", everyInterface: "Every interface" };

function ListenerItem({ listener, onRefresh }: { listener: Listener; onRefresh: () => void }) {
  const { port, process, listensOn, openToNetwork, aliases, container } = listener;
  const page = localPage(port, listensOn);
  return (
    <List.Item
      icon={
        openToNetwork ? { source: Icon.Globe, tintColor: Color.Orange } : { source: Icon.Lock, tintColor: Color.Green }
      }
      title={String(port)}
      subtitle={process}
      accessories={container ? [{ tag: container }] : []}
      detail={
        <List.Item.Detail
          markdown={
            openToNetwork
              ? "### The network can reach it\n\nAnother device can connect to this port, unless the macOS firewall stops it: Netfox does not check the firewall."
              : "### Only this Mac can reach it\n\nIt listens on loopback, so no other device can connect to it."
          }
          metadata={
            <Metadata>
              <ValueRow title="Port" value={port} />
              <ValueRow title="Process" value={process} />
              <ValueRow title="Listens On" value={LISTENS_ON[listensOn] ?? listensOn} />
              <ValueRow title="Container" value={container} />
              <ValuesRow title="Also Called" values={aliases} />
            </Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {page?.isUsual && <Action.OpenInBrowser title="Open in Browser" url={page.url} />}
          <Action.CopyToClipboard title="Copy Port" content={String(port)} shortcut={Keyboard.Shortcut.Common.Copy} />
          {page && <Action.CopyToClipboard title="Copy URL" content={page.url} />}
          {
            // a database listens too: on any other port a page is only a guess
            page && !page.isUsual && <Action.OpenInBrowser title="Try in Browser" url={page.url} />
          }
          <OpenNetfoxAction />
          <RefreshAction onRefresh={onRefresh} />
        </ActionPanel>
      }
    />
  );
}
