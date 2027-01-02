import { Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { engagement, talks } from "../api";
import { companionTalk, schedule, Talk } from "../model";
import { LoginRequired } from "../auth";
import { fallback, talkActions } from "./shared";

export default function TalkCompanion() {
  // While visible, refresh live counts more often than the paginated talk list.
  const liveTalk = useRef<{ talk: Talk; until: number } | undefined>(undefined);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const cached = liveTalk.current;
      const reuse = cached && cached.until > Date.now();
      const talk = reuse ? cached.talk : companionTalk(await talks());
      if (!talk || talk === "multiple") return talk;
      if (!reuse && talk.state === "running") liveTalk.current = { talk, until: Date.now() + 60000 };
      const stats =
        talk.state === "disabled"
          ? undefined
          : await engagement(talk.id).catch((error) => {
              liveTalk.current = undefined;
              if (error instanceof LoginRequired) throw error;
              return undefined;
            });
      return { talk, stats };
    },
    [],
    { onError: () => {} },
  );
  const live = data && data !== "multiple" && data.talk.state === "running";
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => void revalidate(), live ? 15000 : 60000);
    return () => clearTimeout(timer);
  }, [live, isLoading, revalidate]);

  if (error || !data || data === "multiple") {
    return (
      <Widget.Status
        isLoading={isLoading}
        {...fallback(revalidate, error, data === "multiple" ? "Choose a talk" : undefined)}
      />
    );
  }
  const { talk, stats } = data;
  const state = live ? "Live" : talk.state === "finished" ? "Finished" : "Up next";
  const subtitle =
    talk.state === "disabled"
      ? [schedule(talk), talk.event_name, talk.event_location].filter(Boolean).join(" · ")
      : stats
        ? `💬 ${stats.questions}   ✉️ ${stats.messages}   ❤️ ${stats.reactions}`
        : "Engagement unavailable";
  return (
    <Widget.Status
      isLoading={isLoading}
      title={`${state}${talk.demo_mode ? " · Demo" : ""} · ${talk.title}`}
      subtitle={subtitle}
      actions={talkActions(talk)}
    />
  );
}
