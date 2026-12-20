import { Action, ActionPanel, Icon } from "@raycast/api";
import { launch } from "../launch";
import { signIn } from "../login";
import { LoginRequired } from "../auth";
import { deckUrl, Talk } from "../model";

function command(name: string, title: string, icon: Icon, talk?: Talk) {
  return <Action title={title} icon={icon} onAction={() => launch(name, talk?.id)} />;
}

export function fallback(revalidate: () => Promise<unknown>, error?: Error, title = "No upcoming talks") {
  const signedOut = error instanceof LoginRequired;
  return {
    title: signedOut ? "Log in to Inalia" : error ? "Could not load talks" : title,
    subtitle: signedOut ? "Connect your presenter account" : "Open Search Talks",
    actions: (
      <ActionPanel>
        {signedOut ? (
          <Action
            title="Log in to Inalia"
            icon={Icon.Person}
            onAction={async () => {
              if (await signIn()) await revalidate();
            }}
          />
        ) : (
          command("search-talks", "Search Talks", Icon.MagnifyingGlass)
        )}
        {!error && command("create-talk", "Create Talk", Icon.Plus)}
      </ActionPanel>
    ),
  };
}

export function talkActions(t: Talk) {
  return (
    <ActionPanel>
      {t.state === "running"
        ? command("audience", "Audience Questions", Icon.SpeechBubble, t)
        : t.state === "finished"
          ? command("feedback", "Review Feedback", Icon.Heart, t)
          : command("current-talk", "Open Talk", Icon.Microphone, t)}
      {t.state === "disabled" && command("start-talk", "Start Talk…", Icon.Play, t)}
      {t.deck_url && deckUrl.safeParse(t.deck_url).success && (
        <Action.OpenInBrowser title="Open Slides" url={t.deck_url} />
      )}
      <Action.OpenInBrowser title="Open Dashboard" url={`${t.urls.admin}/dashboard`} />
      {t.state === "finished" ? (
        <Action.CopyToClipboard title="Copy Feedback Link" content={t.urls.tiny_feedback} />
      ) : (
        <>
          {command("show-qr", "Show QR Code", Icon.BarCode, t)}
          <Action.CopyToClipboard title="Copy Audience Link" content={t.urls.tiny_overview} />
        </>
      )}
      {t.state === "running" && (
        <>
          {command("quick-poll", "Create Quick Poll", Icon.Plus, t)}
          {command("feedback", "Feedback Inbox", Icon.Heart, t)}
          {command("end-talk", "End Talk…", Icon.Stop, t)}
        </>
      )}
      {command("search-talks", "Search Talks", Icon.MagnifyingGlass)}
    </ActionPanel>
  );
}
