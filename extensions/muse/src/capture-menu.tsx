import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  popToRoot,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ReactElement, useEffect, useMemo, useRef, useState } from "react";
import { ActionEditor } from "./action-editor";
import { assistant } from "./assistant";
import { DeliveryUnknown, MailError, sendMail, validateAddresses } from "./mail";
import {
  builtins,
  Capture,
  compose,
  deliveryFor,
  maskAddress,
  previewFor,
  QuickAction,
  SavedAction,
  loadActions,
  ActionLibrary,
} from "./request";
import { LibraryUpdate, ManageActions, useActionControls } from "./manage-actions";
import { discard } from "./screenshot";

export type CaptureSettings = { delivery: ReturnType<typeof deliveryFor>; reminderTime: string };
type Props = {
  settings: CaptureSettings;
  read: () => Promise<Capture>;
  screenshotId?: string;
  initialActions?: Promise<ActionLibrary | null>;
};

const preferences = <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;

async function suspendForMail(silent: boolean) {
  const options = { popToRootType: PopToRootType.Suspended };
  return silent ? closeMainWindow(options) : showHUD(`Sending to ${assistant.name}…`, options);
}

export function getCaptureSettings(): CaptureSettings | { errorView: ReactElement } {
  const settings = getPreferenceValues<Preferences>();
  const delivery = deliveryFor(settings);
  const error = validateAddresses(delivery.from, delivery.to);
  if (error)
    return {
      errorView: (
        <List
          searchBarPlaceholder="Check your email addresses in preferences…"
          actions={<ActionPanel>{preferences}</ActionPanel>}
        >
          <List.EmptyView icon={Icon.Envelope} title="Check your email settings." description={error} />
        </List>
      ),
    };
  return { delivery, reminderTime: settings.reminderTime };
}

export function CaptureMenu({ read, screenshotId, settings, initialActions }: Props) {
  const { delivery } = settings;
  const { from, to, reply, silent } = delivery;
  const { push } = useNavigation();
  const [capture, setCapture] = useState<Capture>();
  const preview = useMemo(() => capture && previewFor(capture), [capture]);
  const [failed, setFailed] = useState(false);
  const [library, setLibrary] = useState<ActionLibrary | null>();
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "accepted">("idle");
  const [showAddresses, setShowAddresses] = useState(false);
  const busy = useRef(false);
  const uncertain = useRef(false);
  const mounted = useRef(false);
  const pending = useRef<Promise<Capture> | null>(null);
  const previewLogged = useRef(false);

  useEffect(() => {
    if (!environment.isDevelopment || capture?.kind !== "screenshot" || !library || previewLogged.current) return;
    previewLogged.current = true;
    const elapsed = Math.max(0, Date.now() - capture.captured.getTime());
    console.log(`The screenshot menu rendered ${elapsed} ms after the last file write.`);
  }, [capture, library]);

  useEffect(() => {
    if (!showAddresses) return;
    const timer = setTimeout(() => setShowAddresses(false), 15_000);
    return () => clearTimeout(timer);
  }, [showAddresses]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    // A development remount must reuse the original selection.
    pending.current ??= read();
    pending.current
      .then((item) => {
        if (active) setCapture(item);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      mounted.current = false;
      queueMicrotask(() => {
        if (screenshotId && !mounted.current && !busy.current) void discard(screenshotId);
      });
    };
  }, [read, screenshotId]);

  useEffect(() => {
    let active = true;
    const actions = attempt === 0 && initialActions ? initialActions : loadActions();
    actions
      .then((items) => {
        if (active) setLibrary(items);
      })
      .catch(() => {
        // Falling back to defaults could put a hidden action on Return.
        if (active) setLibrary(null);
      });
    return () => {
      active = false;
    };
  }, [attempt, initialActions]);

  function retry() {
    setLibrary(undefined);
    setAttempt((value) => value + 1);
  }

  async function send(action: QuickAction) {
    if (!capture || busy.current || !mounted.current) return false;
    busy.current = true;
    setStatus("sending");
    let suspended = false;
    try {
      if (uncertain.current) {
        const confirmed = await confirmAlert({
          title: "Send this capture again?",
          message: "Apple Mail may have sent the previous request. Check Outbox and Sent before sending another copy.",
          primaryAction: { title: "Send Again", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed || !mounted.current) {
          busy.current = false;
          if (mounted.current) setStatus("idle");
          else if (screenshotId) await discard(screenshotId);
          return false;
        }
      }
      const start = performance.now();
      const message = await compose(capture, action, delivery);
      const current = deliveryFor(getPreferenceValues<Preferences>());
      if (current.from !== from || current.to !== to || current.reply !== reply) {
        throw new MailError("Your delivery settings changed. Reopen the command and review the new settings.");
      }
      if (!mounted.current) {
        if (screenshotId) await discard(screenshotId);
        return false;
      }
      const ready = performance.now();
      // Fast sends and immediate errors need no window transition. Keep the preview alive during slower sends.
      const timer = setTimeout(() => {
        if (!mounted.current) return;
        suspended = true;
        // A slow progress HUD must not delay the result from Mail.
        void suspendForMail(silent).catch(() => {
          suspended = false;
        });
      }, 150);
      try {
        await sendMail(message, environment.isDevelopment);
      } finally {
        clearTimeout(timer);
        if (environment.isDevelopment) {
          console.log(
            `The ${capture.kind} took ${Math.round(ready - start)} ms to prepare. The Mail request took ${Math.round(performance.now() - ready)} ms.`,
          );
        }
      }
    } catch (reason) {
      if (reason instanceof DeliveryUnknown) uncertain.current = true;
      busy.current = false;
      if (mounted.current) setStatus("idle");
      else if (screenshotId) await discard(screenshotId);
      const message = reason instanceof MailError ? reason.message : "Check Apple Mail before retrying.";
      if (suspended) {
        // A hidden window can show only the title of a failure toast.
        await showToast({ style: Toast.Style.Failure, title: message });
      } else {
        await showFailureToast(message, {
          title: reason instanceof DeliveryUnknown ? "Mail did not confirm delivery." : "The request was not sent.",
        });
      }
      return false;
    }
    // Mail has accepted the request. A notification failure cannot change that outcome.
    if (mounted.current) setStatus("accepted");
    if (screenshotId) await discard(screenshotId);
    try {
      if (!suspended && mounted.current) {
        if (silent) await closeMainWindow({ popToRootType: PopToRootType.Immediate });
        else await showHUD("Apple Mail accepted the request.", { popToRootType: PopToRootType.Immediate });
        return true;
      }
      if (!silent) await showToast({ style: Toast.Style.Success, title: "Apple Mail accepted the request." });
    } catch {
      // The completed view remains available if navigation fails too.
    }
    if (mounted.current) await popToRoot().catch(() => {});
    return true;
  }

  function editRequest(initial?: QuickAction) {
    if (busy.current) return;
    const material = capture?.kind === "selection" ? "selected text" : "screenshot";
    const feedback = silent
      ? `Silent mode asks ${assistant.name} to skip replies except requested reminders and change alerts.`
      : `The request asks ${assistant.name} to reply via ${reply.label}.`;
    push(
      <ActionEditor
        initial={initial}
        delivery={`Mail will send the ${material} from ${maskAddress(from)} to ${maskAddress(to)}. ${feedback}`}
        submit={send}
        saveAs={save}
      />,
    );
  }

  function updateLibrary(update: LibraryUpdate, id?: string) {
    setLibrary((current) => current && update(current));
    setSearch("");
    setSelected(id);
  }

  const { edit, remove, save } = useActionControls(updateLibrary);

  function manage() {
    if (!library || busy.current) return;
    push(<ManageActions initial={library} reminderTime={settings.reminderTime} onChange={updateLibrary} />);
  }

  if (status === "accepted")
    return (
      <List searchText="" searchBarPlaceholder="Press Esc to go back">
        <List.EmptyView icon={Icon.CheckCircle} title="Apple Mail accepted the request." />
      </List>
    );
  if (failed)
    return (
      <List searchBarPlaceholder={screenshotId ? "Capture a new region…" : "Select text in the front app…"}>
        <List.EmptyView
          icon={screenshotId ? Icon.Camera : Icon.TextCursor}
          title={screenshotId ? "The screenshot is unavailable." : "No selected text was available."}
          description={
            screenshotId
              ? `Run Screenshot to ${assistant.name} again. Choose a smaller region if the image exceeds 10 MiB or 64 million pixels.`
              : `Select text in the front app and run Selection to ${assistant.name} again. Check Raycast’s Accessibility permission if needed.`
          }
        />
      </List>
    );
  if (library === null)
    return (
      <List
        searchBarPlaceholder="Press Return to reload quick actions…"
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retry} />
          </ActionPanel>
        }
      >
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load your quick actions."
          description="Press Return to try again with the same capture."
        />
      </List>
    );
  if (!capture || !preview || !library) return <List isLoading searchBarPlaceholder="Loading quick actions…" />;

  const quickLook = capture.kind === "screenshot" ? { path: capture.path } : undefined;
  const toggleQuickLook = quickLook && <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />;
  const defaults = builtins(settings.reminderTime, silent).filter((item) => !library.hidden.includes(item.id));
  const create = (
    <Action
      title="New Quick Action"
      icon={Icon.PlusCircle}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => {
        if (!busy.current) edit();
      }}
    />
  );
  const manageActions = <Action title="Manage Quick Actions" icon={Icon.Gear} onAction={manage} />;
  const toggleAddresses = (
    <Action
      title={showAddresses ? "Hide Email Addresses" : "Show Email Addresses"}
      icon={showAddresses ? Icon.EyeDisabled : Icon.Eye}
      onAction={() => setShowAddresses((visible) => !visible)}
    />
  );

  const metadata = (
    <List.Item.Detail.Metadata>
      <List.Item.Detail.Metadata.Label title="From" text={showAddresses ? from : maskAddress(from)} />
      <List.Item.Detail.Metadata.Label title="To" text={showAddresses ? to : maskAddress(to)} />
      <List.Item.Detail.Metadata.TagList title="Reply preference">
        <List.Item.Detail.Metadata.TagList.Item text={reply.label} icon={reply.icon} color={reply.color} />
      </List.Item.Detail.Metadata.TagList>
    </List.Item.Detail.Metadata>
  );

  const detail = (instruction: string, heading?: string) => (
    <List.Item.Detail markdown={preview(instruction, heading)} metadata={metadata} />
  );

  function row(item: SavedAction, icon: Icon, custom = false) {
    return (
      <List.Item
        key={item.id}
        id={item.id}
        icon={{ source: icon, tintColor: custom ? Color.Purple : Color.Blue }}
        title={item.title}
        quickLook={quickLook}
        detail={detail(item.instruction)}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action title={`Send to ${assistant.name}`} icon={Icon.Envelope} onAction={() => send(item)} />
              <Action
                title="Edit Request Before Sending"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={() => editRequest(item)}
              />
              {toggleQuickLook}
              {toggleAddresses}
            </ActionPanel.Section>
            <ActionPanel.Section>
              {create}
              {custom && (
                <Action
                  title="Edit Quick Action"
                  icon={Icon.PencilSquare}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  onAction={() => {
                    if (!busy.current) edit(item);
                  }}
                />
              )}
              {custom && (
                <Action
                  title="Delete Quick Action"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => {
                    if (!busy.current) return remove(item);
                  }}
                />
              )}
              {manageActions}
              {preferences}
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={status === "sending"}
      isShowingDetail
      searchBarPlaceholder="Find a quick action or press ⌘ N to create one…"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering
      selectedItemId={selected}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
      actions={
        <ActionPanel>
          {create}
          {manageActions}
        </ActionPanel>
      }
    >
      {defaults.length > 0 && (
        <List.Section title="Quick Actions">{defaults.map((item) => row(item, item.icon))}</List.Section>
      )}
      {library.saved.length > 0 && (
        <List.Section title="My Actions">{library.saved.map((item) => row(item, Icon.Bookmark, true))}</List.Section>
      )}
      <List.Section title="More">
        <List.Item
          id="new"
          title="New Quick Action…"
          icon={Icon.PlusCircle}
          quickLook={quickLook}
          keywords={["custom", "save", "create"]}
          detail={detail("Save a request for both commands. Saving it does not send this capture.", "New Quick Action")}
          actions={
            <ActionPanel>
              {create}
              {manageActions}
              {toggleQuickLook}
              {toggleAddresses}
            </ActionPanel>
          }
        />
        <List.Item
          id="once"
          title="One-Time Request…"
          icon={Icon.Pencil}
          quickLook={quickLook}
          keywords={["custom", "once"]}
          detail={detail("Type or dictate a request for this capture only.", "One-Time Request")}
          actions={
            <ActionPanel>
              <Action title="Write Request" icon={Icon.Pencil} onAction={() => editRequest()} />
              {create}
              {toggleQuickLook}
              {toggleAddresses}
            </ActionPanel>
          }
        />
        <List.Item
          id="manage"
          title="Manage Quick Actions…"
          icon={Icon.Gear}
          keywords={["edit", "delete", "hide", "restore"]}
          detail={
            <List.Item.Detail markdown="Edit or delete saved actions and hide or restore defaults. Changes apply to both commands. Press **Esc** to return to this capture." />
          }
          actions={
            <ActionPanel>
              {manageActions}
              {create}
              {preferences}
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
