import {
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  LocalStorage,
  MenuBarExtra,
  open,
  showHUD,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { launch as launchCommand } from "./launch";
import login from "./login";
import { talks, engagement } from "./api";
import { current } from "./model";
import { LoginRequired } from "./auth";

async function status() {
  const t = current(await talks());
  if (!t) return null;
  if (t.state !== "running") return { t };
  const { questions, messages, reactions } = await engagement(t.id);
  const key = `last:${t.id}`;
  const previous = await LocalStorage.getItem<number>(key);
  await LocalStorage.setItem(key, questions);
  if (previous !== undefined && questions > previous && getPreferenceValues<Preferences>().notify)
    await showHUD(`Inalia: ${questions - previous} new audience question(s)`);
  return { t, questions, messages, reactions };
}
export default function Status() {
  const { data: snapshot, error, isLoading, revalidate } = usePromise(status, [], { onError: () => {} });
  const needsLogin = error instanceof LoginRequired;
  const data = needsLogin ? undefined : snapshot;
  const t = data?.t;
  const launch = (name: string) => launchCommand(name, t?.id);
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
        title={needsLogin ? "Log in to Inalia" : error ? "Check Inalia" : (t?.title ?? "Search Talks")}
        onAction={needsLogin ? login : () => launch(t ? "current-talk" : "search-talks")}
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
