import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionEditor } from "./action-editor";
import { DeliveryUnknown, sendMail, validateAddresses } from "./mail";
import {
  builtins,
  Capture,
  compose,
  deliveryFor,
  maskAddress,
  preview,
  previewSource,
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
    <List actions={<ActionPanel>{preferences}</ActionPanel>}>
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
  const source = useMemo(() => (capture ? previewSource(capture) : ""), [capture]);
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
      await showToast({
        style: Toast.Style.Failure,
        title: reason instanceof DeliveryUnknown ? "Mail did not confirm delivery." : "The request was not sent.",
        message: reason instanceof Error ? reason.message : "Check Apple Mail before retrying.",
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

  const { edit, remove, save } = useActionControls(updateLibrary);

  function manage() {
    if (!library || busy.current) return;
    push(<ManageActions initial={library} reminderTime={settings.reminderTime} onChange={updateLibrary} />);
  }

  if (error) return <SettingsError message={error} />;
  if (failed)
    return (
      <List>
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
  if (!capture || !library) return <List isLoading />;

  const file = capture.kind === "screenshot" ? capture.path : undefined;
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

  function detail(instruction: string) {
    return <List.Item.Detail markdown={preview(source, instruction, delivery, showAddresses)} />;
  }

  function row(item: SavedAction, icon: Icon, custom = false) {
    return (
      <List.Item
        key={item.id}
        id={item.id}
        icon={icon}
        title={item.title}
        quickLook={file ? { path: file } : undefined}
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
              {file && <Action.ToggleQuickLook />}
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
      <List.Section title="Quick Actions">
        {builtins(settings.reminderTime, silent)
          .filter((item) => !library.hidden.includes(item.id))
          .map((item) => row(item, item.icon))}
        {library.saved.map((item) => row(item, Icon.Bookmark, true))}
      </List.Section>
      <List.Section title="More">
        <List.Item
          id="new"
          title="New Quick Action…"
          icon={Icon.PlusCircle}
          keywords={["custom", "save", "create"]}
          detail={detail("Save a named request for both commands. You can send it after reviewing it here.")}
          actions={
            <ActionPanel>
              {create}
              {manageActions}
              {toggleAddresses}
            </ActionPanel>
          }
        />
        <List.Item
          id="once"
          title="One-Time Request…"
          icon={Icon.Pencil}
          keywords={["custom", "once"]}
          detail={detail("Type or dictate a request for this capture only.")}
          actions={
            <ActionPanel>
              <Action title="Write Request" icon={Icon.Pencil} onAction={() => editRequest()} />
              {create}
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
