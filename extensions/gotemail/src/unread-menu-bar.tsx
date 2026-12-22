import {
  Color,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open as openURL,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { application, inbox, Message, notFound, open, sender } from "./gotemail";

/// The most unread mail asked for: a count that reaches it is shown as "200+".
const limit = 200;

/// How much unread mail waits, and the newest ten, in the menu bar.
export default function Command() {
  // The menu checks by itself every five minutes, where a toast has no place: a check that
  // failed is shown in the menu instead, with a way to try again.
  const { data, isLoading, error, revalidate } = usePromise(() => inbox(true, limit), [], {
    onError: () => undefined,
  });

  if (error) {
    return (
      <MenuBarExtra icon={Icon.Envelope} tooltip="GotEmail: unread mail couldn't be checked" isLoading={isLoading}>
        <MenuBarExtra.Section title="Couldn't Check Your Mail">
          <MenuBarExtra.Item title={error.message} />
        </MenuBarExtra.Section>
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
          {error.message === notFound ? (
            <MenuBarExtra.Item title="Get GotEmail" icon={Icon.Globe} onAction={getGotEmail} />
          ) : (
            <MenuBarExtra.Item title="Open GotEmail" icon={Icon.AppWindow} onAction={openGotEmail} />
          )}
          <MenuBarExtra.Item title="Open Extension Preferences" icon={Icon.Gear} onAction={showPreferences} />
        </MenuBarExtra.Section>
      </MenuBarExtra>
    );
  }

  const unread = data ?? [];
  const capped = unread.length >= limit;
  const count = capped ? `${limit}+` : String(unread.length);
  const heading = !data ? "Checking…" : unread.length === 0 ? "No Unread Mail" : "Unread";
  return (
    <MenuBarExtra
      icon={{ source: Icon.Envelope, tintColor: unread.length > 0 ? Color.Blue : undefined }}
      title={unread.length > 0 ? count : undefined}
      tooltip={!data ? "GotEmail" : unread.length === 1 ? "1 unread message" : `${count} unread messages`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={heading}>
        {rows(unread.slice(0, 10)).map(({ message, title, subtitle }) => (
          <MenuBarExtra.Item key={message.id} title={title} subtitle={subtitle} onAction={() => show(message)} />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {unread.length > 10 && (
          <MenuBarExtra.Item title={capped ? "All Unread Mail…" : `All ${count} Unread…`} onAction={showAll} />
        )}
        <MenuBarExtra.Item title="Open GotEmail" icon={Icon.AppWindow} onAction={openGotEmail} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

/// The menu's rows. Rows that read the same do not run their own actions, so each carries its
/// sender and time, and mail alike even in those (two notices in one minute) is numbered.
function rows(messages: Message[]) {
  const seen = new Map<string, number>();
  return messages.map((message) => {
    const title = message.subject || "(no subject)";
    const time = when(message.date);
    const from = time ? `${sender(message)} · ${time}` : sender(message);
    const times = (seen.get(`${title}\n${from}`) ?? 0) + 1;
    seen.set(`${title}\n${from}`, times);
    return { message, title, subtitle: times > 1 ? `${from} (${times})` : from };
  });
}

/// "14:05" today, "Dec 20, 14:05" before.
function when(date: string): string {
  const time = new Date(date);
  if (Number.isNaN(time.getTime())) return "";
  const today = time.toDateString() === new Date().toDateString();
  return today
    ? time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : time.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/// What went wrong, in a HUD: the menu's actions run with no window for a toast.
const said = (failed: string, error: unknown) =>
  showHUD(`${failed}: ${error instanceof Error ? error.message : String(error)}`);

async function show(message: Message) {
  try {
    await open(message.id);
  } catch (error) {
    await said("GotEmail didn't open the message", error);
  }
}

async function showAll() {
  try {
    await launchCommand({ name: "unread-mail", type: LaunchType.UserInitiated });
  } catch (error) {
    await said("Unread Mail didn't open", error);
  }
}

async function openGotEmail() {
  try {
    const app = await application();
    if (!app) throw new Error(notFound);
    await openURL(app);
  } catch (error) {
    await said("GotEmail didn't open", error);
  }
}

async function getGotEmail() {
  try {
    await openURL("https://gotemail.net");
  } catch (error) {
    await said("gotemail.net didn't open", error);
  }
}

async function showPreferences() {
  try {
    await openExtensionPreferences();
  } catch (error) {
    await said("The preferences didn't open", error);
  }
}
