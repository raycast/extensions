import { Form } from "@raycast/api";

export type What = "big_rock" | "sop" | "habit" | "person" | "epiphany" | "calendar_event" | "morning_page";

export const WHATS: { value: What; icon: string; title: string }[] = [
  { value: "big_rock", icon: "🟩", title: "Big Rock" },
  { value: "sop", icon: "🔄", title: "SOP" },
  { value: "habit", icon: "💪", title: "Habit" },
  { value: "person", icon: "👤", title: "Person" },
  { value: "epiphany", icon: "⭐", title: "Epiphany" },
  { value: "calendar_event", icon: "🗓️", title: "Calendar Event" },
  { value: "morning_page", icon: "✍️", title: "Morning Pages" },
];

/** What every add form is given: the words and notes so far, and how to swap to another kind of thing. */
export type FormProps = { words: string; notes: string; onSwitch: (what: What, words: string, notes: string) => void };

/** Names are one line; an epiphany or a page may have been several. */
export const oneLine = (words: string) => words.replace(/\s*\n\s*/g, " ").trim();

/** The first field of every add form. Picking something else swaps the form and keeps the words. */
export function WhatField(props: FormProps & { value: What; busy: boolean }) {
  return (
    <Form.Dropdown
      id="what"
      title="Add"
      value={props.value}
      onChange={(next) => {
        if (next !== props.value && !props.busy) props.onSwitch(next as What, props.words, props.notes);
      }}
    >
      {WHATS.map((item) => (
        <Form.Dropdown.Item key={item.value} value={item.value} icon={item.icon} title={item.title} />
      ))}
    </Form.Dropdown>
  );
}

/** Anything worth keeping with it. Optional everywhere. */
export function NotesField(props: { value: string; onChange: (value: string) => void }) {
  return (
    <Form.TextArea id="notes" title="Notes" placeholder="Optional" value={props.value} onChange={props.onChange} />
  );
}
