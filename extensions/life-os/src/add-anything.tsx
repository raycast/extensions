import { useState } from "react";
import { BigRockForm } from "./forms/big-rock";
import { CalendarEventForm } from "./forms/calendar-event";
import { EpiphanyForm } from "./forms/epiphany";
import { HabitForm } from "./forms/habit";
import { MorningPagesForm } from "./forms/morning-pages";
import { PersonForm } from "./forms/person";
import { SopForm } from "./forms/sop";
import type { What } from "./forms/what-field";

/** What Raycast hands back when a half-written form was closed: the kind of thing and its words. */
export type Draft = { what?: What; text?: string };

const FORMS = {
  big_rock: BigRockForm,
  sop: SopForm,
  habit: HabitForm,
  person: PersonForm,
  epiphany: EpiphanyForm,
  calendar_event: CalendarEventForm,
  morning_page: MorningPagesForm,
};

/** One form for everything Life OS takes. Each command opens it on its own kind of thing. */
export function AddAnything(props: { start: What; draft?: Draft }) {
  const [what, setWhat] = useState<What>(props.draft?.what || props.start);
  const [words, setWords] = useState(props.draft?.text ?? "");
  const [notes, setNotes] = useState("");
  const Chosen = FORMS[what];

  return (
    <Chosen
      words={words}
      notes={notes}
      onSwitch={(next, typed, noted) => {
        setWords(typed);
        setNotes(noted);
        setWhat(next);
      }}
    />
  );
}
