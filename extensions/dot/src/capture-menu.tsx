import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  PopToRootType,
  showHUD,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionEditor } from "./action-editor";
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
import { ManageActions, useActionControls } from "./manage-actions";
import { discard } from "./screenshot";

type Props = { read: () => Promise<Capture>; screenshotId?: string };

const preferences = <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;

export function SettingsError({ message }: { message: string }) {
  return (
    <List
      searchBarPlaceholder="Check your email addresses in preferences…"
      actions={<ActionPanel>{preferences}</ActionPanel>}
    >
      <List.EmptyView icon={Icon.Envelope} title="Check your email settings." description={message} />
    </List>
  );
}

export function CaptureMenu({ read, screenshotId }: Props) {
  const settings = getPreferenceValues<Preferences>();
  const delivery = deliveryFor(settings);
  const { from, to, reply, silent } = delivery;
  const error = validateAddresses(from, to);
  const { push } = useNavigation();
  const [capture, setCapture] = useState<Capture>();
  const preview = useMemo(() => capture && previewFor(capture), [capture]);
  const [failed, setFailed] = useState(false);
  const [library, setLibrary] = useState<ActionLibrary | null>();
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);
  const busy = useRef(false);
  const uncertain = useRef(false);
  const mounted = useRef(false);
  const pending = useRef<Promise<Capture> | null>(null);

  useEffect(() => {
    if (!showAddresses) return;
    const timer = setTimeout(() => setShowAddresses(false), 15_000);
    return () => clearTimeout(timer);
  }, [showAddresses]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    if (!error) {
      // A development remount must reuse the original selection.
      pending.current ??= read();
      pending.current
        .then((item) => {
          if (active) setCapture(item);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    }
    return () => {
      active = false;
      mounted.current = false;
      queueMicrotask(() => {
        if (screenshotId && !mounted.current && !busy.current) void discard(screenshotId);
      });
    };
  }, [read, screenshotId, error]);

  useEffect(() => {
    if (error) return;
    let active = true;
    loadActions()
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
  }, [error, attempt]);

  function retry() {
    setLibrary(undefined);
    setAttempt((value) => value + 1);
  }

  async function send(action: QuickAction) {
    if (!capture || busy.current) return false;
    busy.current = true;
    setSending(true);
    try {
      if (
        uncertain.current &&
        !(await confirmAlert({
          title: "Send this capture again?",
          message: "Apple Mail may have sent the previous request. Check Outbox and Sent before sending another copy.",
          primaryAction: { title: "Send Again", style: Alert.ActionStyle.Destructive },
        }))
      ) {
        busy.current = false;
        setSending(false);
        return false;
      }
      const message = await compose(capture, action, delivery);
      await sendMail(message);
    } catch (reason) {
      if (reason instanceof DeliveryUnknown) uncertain.current = true;
      busy.current = false;
      if (mounted.current) setSending(false);
      else if (screenshotId) await discard(screenshotId);
      const message = reason instanceof MailError ? reason.message : "Check Apple Mail before retrying.";
      await showFailureToast(message, {
        title: reason instanceof DeliveryUnknown ? "Mail did not confirm delivery." : "The request was not sent.",
      });
      return false;
    }
    // Keep the command locked even if closing Raycast fails after Mail accepts it.
    if (screenshotId) await discard(screenshotId);
    if (silent) await closeMainWindow({ popToRootType: PopToRootType.Immediate });
    else await showHUD("Apple Mail accepted the request.", { popToRootType: PopToRootType.Immediate });
    return true;
  }

  function editRequest(initial?: QuickAction) {
    if (busy.current) return;
    const material = capture?.kind === "selection" ? "selected text" : "screenshot";
    const feedback = silent
      ? "Silent mode asks Dot to work without replying."
      : `The request asks Dot to reply via ${reply.label}.`;
    push(
      <ActionEditor
        initial={initial}
        delivery={`Mail will send the ${material} from ${maskAddress(from)} to ${maskAddress(to)}. ${feedback}`}
        submit={send}
        saveAs={save}
      />,
    );
  }

  function updateLibrary(next: ActionLibrary, id?: string) {
    setLibrary(next);
    setSearch("");
    setSelected(id);
  }

  const { edit, remove, save } = useActionControls(library, updateLibrary);

  function manage() {
    if (!library || busy.current) return;
    push(<ManageActions initial={library} reminderTime={settings.reminderTime} onChange={updateLibrary} />);
  }

  if (error) return <SettingsError message={error} />;
  if (failed)
    return (
      <List searchBarPlaceholder={screenshotId ? "Capture a new region…" : "Select text in the front app…"}>
        <List.EmptyView
          icon={screenshotId ? Icon.Camera : Icon.TextCursor}
          title={screenshotId ? "The screenshot is unavailable." : "No selected text was available."}
          description={
            screenshotId
              ? "Run Screenshot to Dot again. Choose a smaller region if the image exceeds 10 MiB or 64 million pixels."
              : "Select text in the front app and run Selection to Dot again. Check Raycast’s Accessibility permission if needed."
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
              <Action title="Send to Dot" icon={Icon.Envelope} onAction={() => send(item)} />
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
      isLoading={sending}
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
