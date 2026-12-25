import {
  Action,
  ActionPanel,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { runAppleScript, useForm, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef, useState } from "react";
import { z } from "zod";
import { saveTalk } from "./api";
import { access } from "./auth";
import { attempt, ErrorView } from "./shared";
import { deckUrl, Talk } from "./model";

const event = z.object({ title: z.string(), date: z.string(), location: z.string().nullish() });
type Event = z.infer<typeof event>;
async function calendar() {
  const json = await runAppleScript(
    `const start = new Date(), end = new Date(Date.now()+30*86400000);
JSON.stringify(Application('Calendar').calendars().flatMap(c=>c.events.whose({_and:[{startDate:{_greaterThan:start}},{startDate:{_lessThan:end}}]})().map(e=>({title:e.summary(),date:e.startDate().toISOString(),location:e.location()}))))`,
    { language: "JavaScript", timeout: 30000 },
  );
  return event
    .array()
    .parse(JSON.parse(json))
    .sort((a, b) => a.date.localeCompare(b.date));
}
function Calendar({ choose }: { choose: (item: Event) => void }) {
  const { data, error, isLoading, revalidate } = usePromise(calendar);
  const { pop } = useNavigation();
  if (error) return <ErrorView error={error} retry={revalidate} />;
  return (
    <List
      searchBarPlaceholder="Search upcoming calendar events"
      navigationTitle="Next 30 Days"
      isLoading={isLoading}
    >
      {data?.map((e, i) => (
        <List.Item
          key={i}
          title={e.title}
          subtitle={new Date(e.date).toLocaleString()}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Calendar}
                title="Use Event"
                onAction={() => {
                  choose(e);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
type TalkFields = {
  title: string;
  description: string;
  date: Date | null;
  event: string;
  location: string;
  deck: string;
};
export default function CreateTalk({ talk, refresh }: { talk?: Talk; refresh?: () => unknown }) {
  const { error, isLoading, revalidate } = usePromise(async () => {
    await access();
  });
  const label = talk ? "Save Talk" : "Create Talk";
  const [busy, setBusy] = useState(false);
  const { handleSubmit, itemProps, reset } = useForm<TalkFields>({
    initialValues: {
      title: talk?.title ?? "",
      description: talk?.description ?? "",
      date: talk ? new Date(talk.instant) : new Date(),
      event: talk?.event_name ?? "",
      location: talk?.event_location ?? "",
      deck: talk?.deck_url ?? "",
    },
    validation: {
      title: (value) =>
        !value?.trim() || value.trim().length > 100 ? "Enter a title of 1–100 characters." : undefined,
      description: (value) => {
        if (talk?.description && !value?.trim()) return "Enter a description.";
        if (value && value.trim().length > 255) return "Use at most 255 characters.";
      },
      event: (value) => (value && value.trim().length > 50 ? "Use at most 50 characters." : undefined),
      location: (value) => (value && value.trim().length > 50 ? "Use at most 50 characters." : undefined),
      deck: (value) =>
        value?.trim() && !deckUrl.safeParse(value.trim()).success
          ? "Enter an HTTP or HTTPS URL of at most 255 characters."
          : undefined,
      date: (value) => (value ? undefined : "Choose a date."),
    },
    onSubmit: async (values) => {
      await attempt(() => submit(values));
    },
  });
  const lastRequest = useRef<{ body: string; key: string } | undefined>(undefined);
  const { pop } = useNavigation();
  async function submit({ title, description, date, event, location, deck }: TalkFields) {
    if (!date) return;
    if (
      busy ||
      !(await confirmAlert({
        title: `${label}?`,
        message: `${title} · ${date.toLocaleString()} · ${location}`,
      }))
    )
      return;
    setBusy(true);
    try {
      const fields = {
        title: title.trim(),
        description: description.trim(),
        date,
        event_name: event.trim() || null,
        event_location: location.trim() || null,
        deck_url: deck.trim() || null,
      };
      const body = JSON.stringify(fields);
      if (lastRequest.current?.body !== body) lastRequest.current = { body, key: randomUUID() };
      const saved = await saveTalk(fields, lastRequest.current.key, talk);
      pop();
      refresh?.();
      await showToast(Toast.Style.Success, talk ? "Talk updated" : "Talk created", saved.title);
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorView error={error} retry={revalidate} />;
  if (isLoading) return <Form isLoading />;
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={label} icon={talk ? Icon.Pencil : Icon.Plus} onSubmit={handleSubmit} />
          {!talk && (
            <Action.Push
              title="Choose Calendar Event"
              icon={Icon.Calendar}
              target={
                <Calendar
                  choose={(e) => {
                    reset({
                      title: e.title,
                      date: new Date(e.date),
                      location: e.location ?? "",
                      description: "",
                      event: "",
                      deck: "",
                    });
                  }}
                />
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Talk Title" placeholder="Building Accessible Apps" />
      <Form.TextArea
        {...itemProps.description}
        title="Description"
        placeholder={talk ? "What is this talk about?" : "Defaults to the talk title"}
      />
      <Form.DatePicker {...itemProps.date} title="Local Time" type={Form.DatePicker.Type.DateTime} />
      <Form.TextField {...itemProps.event} title="Event" placeholder="Vue.js Amsterdam" />
      <Form.TextField {...itemProps.location} title="Location" placeholder="Room 204" />
      <Form.TextField {...itemProps.deck} title="Deck URL" placeholder="https://slides.example.com/my-talk" />
      {!talk && <Form.Description text="Use Actions → Choose Calendar Event to prefill from Calendar." />}
    </Form>
  );
}
