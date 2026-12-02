import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  Color,
  Icon,
  LaunchProps,
  List,
  open,
  openExtensionPreferences,
  getPreferenceValues,
  showHUD,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { runAppleScript, useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  assertPbVersion,
  copyKey,
  installCommand,
  listKeys,
  MIN_PB_VERSION,
  PbNotFoundError,
  PbTooOldError,
  RELEASES_URL,
  resolvePbPath,
} from "./pb";
import { duplicateEnvs, expiryState, filterAndRank, KeyMeta, subtitleFor } from "./search";

interface Preferences {
  pbPath?: string;
  clearAfter?: string;
}

function readPreferences(): { pbPathPref: string | undefined; clearAfter: number } {
  const prefs = getPreferenceValues<Preferences>();
  const n = Number(prefs.clearAfter ?? "45");
  return { pbPathPref: prefs.pbPath, clearAfter: Number.isFinite(n) && n >= 0 ? n : 45 };
}

const ACCESSIBILITY_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

async function loadKeys(pbPathPref: string | undefined): Promise<KeyMeta[]> {
  const pbPath = resolvePbPath(pbPathPref);
  await assertPbVersion(pbPath);
  return listKeys(pbPath);
}

function displayName(key: KeyMeta): string {
  return key.env ?? key.id;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : new Date(t).toLocaleString();
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function Command(props: LaunchProps<{ arguments: Arguments.SearchKeys }>) {
  const { pbPathPref, clearAfter } = readPreferences();
  const [searchText, setSearchText] = useState(props.arguments.query ?? "");
  const [isShowingDetail, setIsShowingDetail] = useState(false);

  const { data, isLoading, error, revalidate } = useCachedPromise(loadKeys, [pbPathPref], {
    keepPreviousData: true,
    onError: () => {
      // Shown in the empty view instead of a toast.
    },
  });

  const keys = useMemo(() => data ?? [], [data]);
  const dupes = useMemo(() => duplicateEnvs(keys), [keys]);
  const results = useMemo(() => filterAndRank(keys, searchText), [keys, searchText]);

  async function copyValue(key: KeyMeta, paste: boolean) {
    try {
      const pbPath = resolvePbPath(pbPathPref);
      await copyKey(pbPath, key.id, clearAfter);
      const suffix = clearAfter > 0 ? ` — clears in ${clearAfter}s` : "";
      const message = `${paste ? "Pasted" : "Copied"} ${displayName(key)} (…${key.last4})${suffix}`;
      if (paste && !(await pasteFrontmost())) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Copied, but could not paste",
          message: "Give Raycast Accessibility access, then try again. The value is on the clipboard.",
          primaryAction: { title: "Open Accessibility Settings", onAction: () => open(ACCESSIBILITY_SETTINGS) },
        });
        return;
      }
      await showHUD(message);
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: paste ? "Could not paste value" : "Could not copy value",
        message: errorText(e),
      });
    }
  }

  const showError = !!error && keys.length === 0;
  const isEmptyVault = !showError && !isLoading && keys.length === 0;

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search keys — env:NAME  p:provider  exp:30"
      isShowingDetail={isShowingDetail && !showError}
    >
      {showError ? (
        <ErrorState error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Key}
          title={isEmptyVault ? "No keys yet" : "No matching keys"}
          description={
            isEmptyVault
              ? "Add your first key in a terminal: pb key add <id> --env NAME, then paste the value when asked."
              : "Try env:NAME, p:provider or exp:30"
          }
          actions={
            isEmptyVault ? (
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Pb Key Add Command" content="pb key add my-key --env MY_API_KEY" />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {!showError &&
        results.map((key) => (
          <KeyItem
            key={key.id}
            keyMeta={key}
            subtitle={subtitleFor(key, dupes)}
            isShowingDetail={isShowingDetail}
            onCopy={() => copyValue(key, false)}
            onPaste={() => copyValue(key, true)}
            onToggleDetail={() => setIsShowingDetail((v) => !v)}
            onRefresh={revalidate}
          />
        ))}
    </List>
  );
}

/** Closes Raycast and sends cmd+V to the app underneath. False when macOS refused (no Accessibility access). */
async function pasteFrontmost(): Promise<boolean> {
  await closeMainWindow();
  await new Promise((resolve) => setTimeout(resolve, 100));
  try {
    await runAppleScript('tell application "System Events" to keystroke "v" using command down');
    return true;
  } catch {
    return false;
  }
}

function ErrorState({ error, onRetry }: Readonly<{ error: unknown; onRetry: () => void }>) {
  if (error instanceof PbNotFoundError || error instanceof PbTooOldError) {
    const tooOld = error instanceof PbTooOldError;
    return (
      <List.EmptyView
        icon={Icon.Download}
        title={tooOld ? `Update pb to ${MIN_PB_VERSION} or later` : "Install the patchbay CLI"}
        description={
          tooOld
            ? `You have pb ${error.version}. Run the install command in a terminal to upgrade, then retry.`
            : "This extension reads your keys through the pb command-line tool. Run the install command in a terminal, add a key with pb key add, then retry. If pb lives somewhere else, set its path in the preferences."
        }
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Install Command" content={installCommand()} />
            <Action.OpenInBrowser title="Open Releases Page" url={RELEASES_URL} />
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title="Could not load keys from patchbay"
      description={errorText(error)}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

function expiryAccessory(key: KeyMeta): List.Item.Accessory | null {
  const state = expiryState(key);
  if (state.kind === "none") return null;
  const dateText = state.date.toLocaleDateString();
  if (state.kind === "expired") {
    return { tag: { value: "expired", color: Color.Red }, tooltip: `Expired ${dateText}` };
  }
  if (state.kind === "soon") {
    const days = Math.max(0, Math.ceil(state.days));
    return { tag: { value: `${days}d left`, color: Color.Red }, tooltip: `Expires ${dateText}` };
  }
  return { text: dateText, tooltip: `Expires ${dateText}` };
}

function KeyItem(
  props: Readonly<{
    keyMeta: KeyMeta;
    subtitle: string | undefined;
    isShowingDetail: boolean;
    onCopy: () => void;
    onPaste: () => void;
    onToggleDetail: () => void;
    onRefresh: () => void;
  }>,
) {
  const { keyMeta: key, subtitle, isShowingDetail } = props;

  const accessories: List.Item.Accessory[] = [];
  if (!isShowingDetail) {
    accessories.push({ tag: key.provider });
    if (key.last4) accessories.push({ text: `…${key.last4}` });
    const exp = expiryAccessory(key);
    if (exp) accessories.push(exp);
  }

  return (
    <List.Item
      title={displayName(key)}
      subtitle={isShowingDetail ? undefined : subtitle}
      icon={Icon.Key}
      accessories={accessories}
      detail={<KeyDetail keyMeta={key} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action title="Copy Value" icon={Icon.Clipboard} onAction={props.onCopy} />
            <Action
              title="Paste Value"
              icon={Icon.Document}
              shortcut={{ modifiers: ["cmd"], key: "return" }}
              onAction={props.onPaste}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {key.env && (
              <Action
                title="Copy Variable Name"
                icon={Icon.Text}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={async () => {
                  await Clipboard.copy(key.env ?? "");
                  await showHUD(`Copied ${key.env}`);
                }}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Pb Key Run Snippet"
              content={`pb key run ${key.id} -- `}
              shortcut={Keyboard.Shortcut.Common.Refresh}
            />
            <Action.CopyToClipboard title="Copy Key ID" content={key.id} shortcut={{ modifiers: ["cmd"], key: "i" }} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Toggle Details"
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={props.onToggleDetail}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={props.onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function KeyDetail({ keyMeta: key }: Readonly<{ keyMeta: KeyMeta }>) {
  const exp = expiryState(key);
  const L = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      metadata={
        <L>
          <L.Label title="ID" text={key.id} />
          <L.Label title="Env" text={key.env ?? "—"} />
          <L.Label title="Provider" text={key.provider} />
          <L.Label title="Label" text={key.label ?? "—"} />
          <L.Label title="Purpose" text={key.purpose ?? "—"} />
          {key.scopes.length > 0 ? (
            <L.TagList title="Scopes">
              {key.scopes.map((s) => (
                <L.TagList.Item key={s} text={s} />
              ))}
            </L.TagList>
          ) : (
            <L.Label title="Scopes" text="—" />
          )}
          <L.Separator />
          <L.Label title="Last 4" text={key.last4 ? `…${key.last4}` : "—"} />
          <L.Label title="Created" text={formatDate(key.created_at)} />
          <L.Label
            title="Expires"
            text={
              exp.kind === "none"
                ? "—"
                : {
                    value: formatDate(key.expires_at) + (exp.kind === "expired" ? " (expired)" : ""),
                    color: exp.kind === "ok" ? undefined : Color.Red,
                  }
            }
          />
          <L.Label title="Endpoint" text={key.endpoint ?? "—"} />
          <L.Label title="Source" text={key.source ?? "—"} />
        </L>
      }
    />
  );
}
