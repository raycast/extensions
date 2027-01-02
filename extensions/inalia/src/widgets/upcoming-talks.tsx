import { Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { talks } from "../api";
import { groups, schedule } from "../model";
import { fallback, talkActions } from "./shared";

async function upcoming() {
  const [, next] = groups(await talks());
  return next.items.slice(0, 12);
}

export default function UpcomingTalks() {
  const { data, error, isLoading, revalidate } = usePromise(upcoming, [], { onError: () => {} });
  const { title, subtitle, actions } = fallback(revalidate, error);
  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title={title} subtitle={subtitle} />
      {!error &&
        data?.map((t) => (
          <Widget.List.Item
            key={t.id}
            id={String(t.id)}
            title={t.title}
            subtitle={t.event_name ?? undefined}
            accessories={[{ text: schedule(t) }]}
            actions={talkActions(t)}
          />
        ))}
    </Widget.List>
  );
}
