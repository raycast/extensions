import { useState } from "react";
import { Form, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { EMOJI, emojiSearchTerms, searchEmoji } from "../lib/emoji";
import { STATUS_DURATIONS, expiryOf, type StatusDuration } from "../lib/status-duration";
import { PAST_EXPIRY, statusTextProblem } from "../lib/status-text";

/** The entry for a chosen char, as a 0 or 1 element list, so it can be spread. */
function pinned(char: string) {
  return EMOJI.filter((entry) => entry.char === char);
}

function endOfDay(day: Date): Date {
  return new Date((expiryOf("today", day) as number) * 1000);
}

/** The choice that asks for a time of one's own. */
const CUSTOM = "custom";

type FormValues = { emoji: string; text: string; duration: string; until?: Date | null };

type Props = {
  submitTitle: string;
  initialEmoji?: string;
  initialText?: string;
} & (
  | {
      purpose: "status";
      /** A `Date` is the moment chosen by hand. */
      onSubmit: (values: { emoji: string; text: string; duration: StatusDuration | Date }) => Promise<void>;
    }
  | {
      purpose: "preset";
      initialDuration?: StatusDuration;
      onSubmit: (values: { emoji: string; text: string; duration: StatusDuration }) => Promise<void>;
    }
);

/**
 * The one form behind setting a custom status and creating or editing a
 * preset. It validates and hands the values back; it never publishes and never
 * writes to storage, so the caller decides what submitting means.
 *
 * A status ends today unless told otherwise, as in Buzz. A preset does not clear
 * unless told otherwise, and cannot be given a fixed time, which would be over
 * the second time the preset is used.
 */
export function StatusForm(props: Props) {
  const { submitTitle, initialEmoji, initialText } = props;
  const initialDuration = props.purpose === "status" ? "today" : (props.initialDuration ?? "never");
  const [custom, setCustom] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(initialEmoji ?? "");

  // Raycast's own dropdown filtering cannot find these entries (see
  // searchEmoji), so onSearchTextChange takes the query, which implicitly turns
  // the native filter off, and we render the matches ourselves.
  const matches = searchEmoji(query);
  // The chosen emoji stays rendered even when it does not match the query.
  // Without this, typing after picking one drops it from the children and the
  // dropdown loses its value, which would silently blank the emoji when editing
  // an existing preset. It is rendered first, ahead of the matches, so a
  // selection does not sink to the bottom of a filtered list.
  const visible = selected && !matches.some((e) => e.char === selected) ? [...pinned(selected), ...matches] : matches;

  // Custom goes where Buzz has it, just before "Don't clear".
  const choices: { value: string; title: string }[] = [...STATUS_DURATIONS];
  if (props.purpose === "status") choices.splice(-1, 0, { value: CUSTOM, title: "Custom" });

  async function handleSubmit(values: FormValues) {
    const emoji = values.emoji.trim();
    const text = values.text.trim();
    if (!emoji && !text) {
      await showToast({ style: Toast.Style.Failure, title: "Add an emoji or some text" });
      return;
    }
    const problem = statusTextProblem(text);
    if (problem) {
      await showToast({ style: Toast.Style.Failure, title: "Status is too long", message: problem });
      return;
    }
    if (props.purpose === "status" && values.duration === CUSTOM) {
      // Raycast lets people pick a day without a time, which it reports as the
      // start of that day. "Friday" has to mean through Friday, not until it.
      const until = Form.DatePicker.isFullDay(values.until) ? endOfDay(values.until as Date) : values.until;
      if (!until || until.getTime() <= Date.now()) {
        await showToast({ style: Toast.Style.Failure, title: PAST_EXPIRY });
        return;
      }
      await props.onSubmit({ emoji, text, duration: until });
      return;
    }
    await props.onSubmit({ emoji, text, duration: values.duration as StatusDuration });
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="emoji"
        title="Emoji"
        defaultValue={initialEmoji}
        placeholder="Search by name or keyword"
        onSearchTextChange={setQuery}
        onChange={setSelected}
      >
        <Form.Dropdown.Item value="" title="None" />
        {visible.map((entry) => (
          <Form.Dropdown.Item
            key={entry.shortcode}
            value={entry.char}
            title={`${entry.char}  ${entry.shortcode}`}
            keywords={emojiSearchTerms(entry)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField id="text" title="Status" placeholder="What's your status?" defaultValue={initialText ?? ""} />
      <Form.Dropdown
        id="duration"
        title="Clear After"
        defaultValue={initialDuration}
        onChange={(value) => setCustom(value === CUSTOM)}
      >
        {choices.map(({ value, title }) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
      {custom && <Form.DatePicker id="until" title="Clear At" defaultValue={endOfDay(new Date())} />}
    </Form>
  );
}
