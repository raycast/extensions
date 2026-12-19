import {
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  LocalStorage,
  MenuBarExtra,
  open,
  showHUD,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { talks, reactions, total } from "./api";
import { menuBarTalk } from "./model";

async function status() {
  const t = menuBarTalk(await talks(false));
  if (!t) return null;
  if (t.state !== "running") return { t };
  const [questions, messages, stats] = await Promise.all([
    total(t.id, "audience_questions"),
    total(t.id, "feedback_messages"),
    reactions(t.id, false),
  ]);
  const key = `last:${t.id}`;
  const previous = await LocalStorage.getItem<number>(key);
  await LocalStorage.setItem(key, questions);
  if (previous !== undefined && questions > previous && getPreferenceValues<Preferences>().notify)
    await showHUD(`Inalia: ${questions - previous} new audience question(s)`);
  return { t, questions, messages, reactions: stats.reduce((n, r) => n + r.count, 0) };
}
export default function Status() {
  const { data, error, isLoading, revalidate } = usePromise(status, [], { onError: () => {} });
  const t = data?.t;
  async function launch(name: string) {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context: { talkId: t?.id } });
    } catch (error) {
      await showFailureToast(error, {
        title: "Could not open Inalia command. Check that it’s enabled in Raycast.",
      });
    }
  }
  return (
    <MenuBarExtra
      icon={{ source: "inaliaTemplate.png", tintColor: Color.PrimaryText }}
      isLoading={isLoading}
      title={data?.questions?.toString()}
      tooltip={
        data?.questions !== undefined
          ? `${data.t.title} · Audience questions: ${data.questions}`
          : (t?.title ?? "Inalia")
      }
    >
      <MenuBarExtra.Item
        title={error ? "Reconnect or Check Inalia" : (t?.title ?? "Search Talks")}
        onAction={() => launch(t ? "current-talk" : "search-talks")}
      />
      {t && (
        <>
          <MenuBarExtra.Section title={`${t.state.toUpperCase()}${t.demo_mode ? " · DEMO" : ""}`}>
            <MenuBarExtra.Item
              title={`Audience Questions · ${data.questions ?? "–"}`}
              icon={Icon.SpeechBubble}
              onAction={() => launch("audience")}
            />
            <MenuBarExtra.Item
              title={`Feedback · ${data.messages ?? "–"} messages · ${data.reactions ?? "–"} reactions`}
              icon={Icon.Heart}
              onAction={() => launch("feedback")}
            />
            <MenuBarExtra.Item
              title="Copy Audience Link"
              onAction={() => Clipboard.copy(t.urls.tiny_overview)}
            />
            <MenuBarExtra.Item title="Show QR Code" onAction={() => launch("show-qr")} />
            <MenuBarExtra.Item title="Create Quick Poll" onAction={() => launch("quick-poll")} />
            <MenuBarExtra.Item title="Open Dashboard" onAction={() => open(`${t.urls.admin}/dashboard`)} />
          </MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={t.state === "running" ? "End Talk…" : "Start Talk…"}
            onAction={() => launch(t.state === "running" ? "end-talk" : "start-talk")}
          />
        </>
      )}
      <MenuBarExtra.Item
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={() => {
          revalidate();
        }}
      />
    </MenuBarExtra>
  );
}
