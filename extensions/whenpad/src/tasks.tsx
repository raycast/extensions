import {
  Action,
  ActionPanel,
  Color,
  confirmAlert,
  Icon,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import QuickCapture from "./quick-capture";
import { denied, failureMessage, horizons, request, Row, UnconfirmedWrite, usePad, verifiedApp } from "./whenpad";

async function openTask(row: Row) {
  try {
    await open("whenpad://item/" + encodeURIComponent(row.id), await verifiedApp());
  } catch {
    await showFailureToast("Check that a compatible WhenPad app is in Applications.", {
      title: "Couldn’t open WhenPad",
    });
  }
}

function accessories(row: Row, today: boolean): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  if (row.warning) {
    const probation = row.warning === "probation";
    items.push({
      icon: { source: Icon.Warning, tintColor: Color.Orange },
      text: probation ? "Probation" : "Punt limit",
      tooltip: probation
        ? "One missed deadline sends this task back to Purgatory."
        : "The next punt or missed deadline sends this task to Purgatory.",
    });
  }
  if (row.hasNote) items.push({ icon: Icon.Document, tooltip: "Has a note" });
  if (!today) items.push({ tag: row.section });
  return items;
}

const sections = [...horizons, ["purgatory", "Purgatory"]] as const;

export function taskList(mode: "browse" | "search") {
  return function Tasks() {
    const [query, setQuery] = useState("");
    const [revision, setRevision] = useState(0);
    const [working, setWorking] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const pending = useRef(false);
    const [scope, setScope] = useState("echoes");
    const browse = mode === "browse";
    const echoes = browse && scope === "echoes";
    const section = !browse || echoes ? "" : scope;
    const { result, loading, error, clear } = usePad(mode, query, section, revision);
    const rows = result?.rows ?? [];
    const refresh = () => setRevision((value) => value + 1);
    function resetBrowse() {
      setScope("echoes");
      setQuery("");
      setSelected(null);
    }
    const blank = !browse && !query.trim();
    const title = browse ? (sections.find(([id]) => id === scope)?.[1] ?? "Today") : "Open Tasks";

    async function change(row: Row, target?: string) {
      if (pending.current || loading || !row.canComplete) return;
      const source = row.bucket;
      const from = horizons.findIndex(([id]) => id === source);
      const to = horizons.findIndex(([id]) => id === target);
      if (target && (!source || from < 0 || to < 0 || from === to)) return;
      const punt = to > from;
      const confirm = punt && row.warning === "finalPunt";
      pending.current = true;
      let success: string;
      try {
        if (
          confirm &&
          !(await confirmAlert({
            title: "Send to Purgatory?",
            message: `“${row.title}” has already had three punts. Moving it later sends it to Purgatory instead of ${horizons[to][1]}.`,
            primaryAction: { title: "Send to Purgatory" },
          }))
        )
          return;
        setWorking(true);
        const { id, revision } = row;
        if (target && source) {
          const saved = await request({
            op: "move",
            id,
            revision,
            source,
            bucket: target,
            confirmedPunt: confirm,
          });
          success =
            saved.destination === "Purgatory"
              ? "Sent to Purgatory"
              : `${punt && row.warning !== "probation" ? "Punted" : "Moved"} to ${saved.destination}`;
        } else {
          await request({ op: "complete", id, revision });
          success = "Task completed";
        }
        const index = rows.indexOf(row);
        const neighbor = rows[index + 1] ?? rows[index - 1];
        setSelected((current) => (current === row.id ? (neighbor?.id ?? null) : current));
      } catch (error) {
        const message = failureMessage(error);
        if (message === denied) clear();
        await showFailureToast(message, {
          title:
            error instanceof UnconfirmedWrite
              ? target
                ? "Couldn’t confirm move"
                : "Couldn’t confirm completion"
              : target
                ? "Task not moved"
                : "Task not completed",
        });
        return;
      } finally {
        pending.current = false;
        setWorking(false);
        refresh();
      }
      await showToast({
        style: Toast.Style.Success,
        title: success,
        primaryAction: { title: "Open in WhenPad", onAction: () => openTask(row) },
      });
    }

    const actions = (row?: Row, echo = false) => {
      const from = horizons.findIndex(([id]) => id === row?.bucket);
      const canMove = row?.canComplete && from >= 0;
      const completeAction = row?.canComplete && (
        <Action title="Complete Task" icon={Icon.CheckCircle} onAction={() => change(row)} />
      );
      const openAction = row && (
        <Action
          title={row.section === "Purgatory" ? "Open Purgatory in WhenPad" : "Open in WhenPad"}
          icon={Icon.ArrowNe}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openTask(row)}
        />
      );
      return (
        <ActionPanel>
          {/* Raycast assigns Return and ⌘Return to the first two actions. */}
          {browse && !echo ? completeAction : openAction}
          {echo && canMove ? (
            <Action title="Move to Today" icon={Icon.ArrowLeft} onAction={() => change(row, "today")} />
          ) : browse && !echo ? (
            openAction
          ) : (
            completeAction
          )}
          {canMove && (
            <ActionPanel.Submenu
              title="Punt or Move"
              icon={Icon.Calendar}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            >
              {horizons.map(([id, name], index) => {
                if (index === from) return null;
                const later = index > from;
                const verb = later ? (row.warning === "probation" ? "Reschedule" : "Punt") : "Move";
                return (
                  <Action
                    key={id}
                    title={`${verb} to ${name}`}
                    icon={later ? Icon.ArrowRight : Icon.ArrowLeft}
                    onAction={() => change(row, id)}
                  />
                );
              })}
            </ActionPanel.Submenu>
          )}
          {echo && completeAction}
          {error === denied && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          <Action.Push
            title="Add Task"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<QuickCapture returnToToday={browse ? resetBrowse : undefined} />}
            onPop={refresh}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
        </ActionPanel>
      );
    };

    const groups = echoes
      ? horizons
          .map(([bucket, name]) => ({
            title: bucket === "today" ? name : `Echoes · ${name}`,
            echo: bucket !== "today",
            items: rows.filter((row) => row.bucket === bucket),
          }))
          .filter((group) => group.items.length)
      : [{ title, echo: false, items: rows }];

    return (
      <List
        isLoading={loading || working}
        filtering={false}
        selectedItemId={rows.find((row) => row.id === selected)?.id}
        onSelectionChange={setSelected}
        searchText={query}
        onSearchTextChange={setQuery}
        searchBarPlaceholder={
          browse ? "Filter tasks…  ⌘⇧P to punt or move" : "Search titles and notes across horizons…"
        }
        searchBarAccessory={
          browse ? (
            <List.Dropdown tooltip="Choose horizon" value={scope} storeValue={false} onChange={setScope}>
              <List.Dropdown.Item title="Today + Echoes" value="echoes" />
              {sections.map(([id, name]) => (
                <List.Dropdown.Item key={id} title={name} value={id} />
              ))}
            </List.Dropdown>
          ) : undefined
        }
      >
        {!loading && !rows.length && (
          <List.EmptyView
            icon={error ? Icon.ExclamationMark : blank ? Icon.MagnifyingGlass : Icon.CheckCircle}
            title={
              error
                ? "WhenPad unavailable"
                : blank
                  ? "Search open tasks"
                  : query
                    ? "No matching tasks"
                    : `${title} is clear`
            }
            description={
              error ??
              (blank ? "Type a word from a task or note, including those in Purgatory." : "Press ⌘N to add a task.")
            }
            actions={actions()}
          />
        )}
        {!!rows.length &&
          groups.map(({ title, echo, items }, index) => (
            <List.Section
              key={title}
              title={title}
              subtitle={
                result?.more && index === groups.length - 1 ? "First 100 · Refine your search" : String(items.length)
              }
            >
              {items.map((row) => (
                <List.Item
                  key={row.id}
                  id={row.id}
                  icon={echo ? Icon.ChevronRight : Icon.Circle}
                  title={row.title}
                  accessories={accessories(row, browse)}
                  actions={loading || working ? undefined : actions(row, echo)}
                />
              ))}
            </List.Section>
          ))}
      </List>
    );
  };
}
