import { describe, expect, it } from "vitest";
import { occasions, templatesFor } from "../src/data/templates.schema";
import {
  applyRewrite,
  canRestore,
  changeAnswer,
  changeName,
  changeNote,
  fieldId,
  isExample,
  noteText,
  notReady,
  phrasingHint,
  restorePrevious,
  startNote,
  withTemplate,
  writtenHint,
  type KindNoteDraft,
  type NoteState,
} from "../src/lib/note";
import type { OccasionId, Template } from "../src/types";

const start = (over: { name?: string; occasion?: OccasionId; draft?: KindNoteDraft } = {}) =>
  startNote({ ...over, pick: (templates: Template[]) => templates[0] });
const type = (state: NoteState, text: string) =>
  [...text].reduce((s, _, i) => changeName(s, text.slice(0, i + 1)), state);
/** To: Sam, Thanks For: the demo. */
const filled = changeAnswer(start({ name: "Sam" }), "thanks_did", "the demo");
/** What Raycast hands back when the form reopens: the fields on screen and the note. */
const reopen = (state: NoteState) =>
  start({ draft: { occasion: state.occasion, name: state.name, note: noteText(state), ...state.answers } });

describe("a note that follows the fields", () => {
  it("updates with every field", () => {
    expect(noteText(filled)).toBe("Sam, thanks for the demo.");
    expect(noteText(changeAnswer(filled, "thanks_result", "we shipped"))).toBe("Sam, thanks for the demo. We shipped.");
    expect(noteText(type(changeName(filled, ""), "Lee"))).toBe("Lee, thanks for the demo.");
  });

  it("keeps answers per occasion", () => {
    const apology = withTemplate(filled, templatesFor("repair")[0]);
    expect(notReady(apology)).toBe("Fill in “Sorry For” first.");
    expect(noteText(withTemplate(apology, templatesFor("thanks")[1]))).toBe("Sam, thank you for the demo.");
  });

  it("returns the same state for a change that changes nothing", () => {
    expect(changeName(filled, "Sam")).toBe(filled);
    expect(changeAnswer(filled, "thanks_did", "the demo")).toBe(filled);
    expect(changeAnswer(filled, "thanks_result", "")).toBe(filled);
    expect(changeNote(filled, noteText(filled))).toBe(filled);
  });
});

describe("a note the sender changed", () => {
  const edited = changeNote(filled, "Sam, thanks for the demo. Lunch?");

  it("stops following the fields and says so", () => {
    const later = changeAnswer(edited, "thanks_did", "the review");
    expect(noteText(later)).toBe("Sam, thanks for the demo. Lunch?");
    expect(writtenHint(later)).toBe("You've changed this note, so the fields above no longer update it.");
  });

  it("moves its greeting to a new name, typed over, cleared or retyped", () => {
    expect(noteText(type(edited, "Lee"))).toBe("Lee, thanks for the demo. Lunch?");
    const cleared = ["Sa", "S", ""].reduce(changeName, edited);
    expect(noteText(cleared)).toBe("Thanks for the demo. Lunch?");
    expect(noteText(type(cleared, "Lee"))).toBe("Lee, thanks for the demo. Lunch?");
  });

  it.each([
    ["Sam,\nthanks for the demo.", "Lee,\nthanks for the demo."],
    ["Hi Sam, thanks for the demo.", "Hi Lee, thanks for the demo."],
    ["\n Sam, Raycast works again.", "\n Lee, Raycast works again."],
    ["Hi Sam! Thanks for helping Lee.", "Hi Lee! Thanks for helping Lee."],
  ])("moves the greeting in %j", (text, moved) => {
    expect(noteText(changeName(changeNote(filled, text), "Lee"))).toBe(moved);
  });

  it("leaves any other opening alone and points out that the name is missing", () => {
    const own = changeName(changeNote(filled, "Sam's demo went well."), "Lee");
    expect(noteText(own)).toBe("Sam's demo went well.");
    expect(writtenHint(own)).toContain("It doesn't mention Lee.");
  });

  it("counts a name only when it stands on its own", () => {
    const note = changeNote(filled, "Always great to work with Dana.");
    expect(writtenHint(changeName(note, "Al"))).toContain("It doesn't mention Al.");
    expect(writtenHint(changeName(note, "Dan"))).toContain("It doesn't mention Dan.");
    expect(writtenHint(changeName(note, "Dana"))).not.toContain("mention");
  });

  it("ignores the case of a name and keeps the case of iOS", () => {
    const note = changeNote(start({ name: "sam" }), "Sam, iOS builds are fast.");
    expect(writtenHint(note)).not.toContain("mention");
    expect(noteText(changeName(note, "Lee"))).toBe("Lee, iOS builds are fast.");
    expect(noteText(changeName(note, ""))).toBe("iOS builds are fast.");
  });

  it("drops a whole Dear when there is no one to greet", () => {
    expect(noteText(changeName(changeNote(filled, "Dear Sam, thanks for the demo. Lunch?"), ""))).toBe(
      "Thanks for the demo. Lunch?",
    );
  });

  it("recognizes a greeting that was typed before To was filled in", () => {
    const greeted = type(changeNote(start(), "Sam, thanks for the demo."), "Sam");
    expect(noteText(greeted)).toBe("Sam, thanks for the demo.");
    expect(noteText(changeName(greeted, "Lee"))).toBe("Lee, thanks for the demo.");

    const corrected = type(changeNote(filled, "Hi Lee, thanks for the demo."), "Lee");
    expect(noteText(corrected)).toBe("Hi Lee, thanks for the demo.");
    expect(noteText(changeName(corrected, "Pat"))).toBe("Hi Pat, thanks for the demo.");
  });

  it("follows the fields again once it reads the same as the fields", () => {
    expect(changeNote(edited, "Sam, thanks for the demo.").written).toBeUndefined();
    const unnamed = changeNote(filled, "Thanks for the demo.");
    expect(changeName(unnamed, "").written).toBeUndefined();
  });

  it("can be emptied without the generated note coming back", () => {
    const empty = changeNote(filled, "");
    expect(noteText(empty)).toBe("");
    expect(notReady(empty)).toBe("Your note is empty.");
    expect(noteText(reopen(empty))).toBe("");
  });
});

describe("restoring the previous wording", () => {
  const mine = changeNote(filled, "Sam, thanks for the demo. Lunch?");
  const shuffled = withTemplate(mine, templatesFor("thanks")[1]);

  it("brings a changed note back after a shuffle, for whoever it's for now", () => {
    expect(noteText(shuffled)).toBe("Sam, thank you for the demo.");
    expect(noteText(restorePrevious(changeName(shuffled, "Lee")))).toBe("Lee, thanks for the demo. Lunch?");
  });

  it("swaps, so a second changed note isn't lost", () => {
    const second = changeNote(shuffled, "Sam, thank you for the demo. Coffee?");
    const back = restorePrevious(second);
    expect(noteText(back)).toBe("Sam, thanks for the demo. Lunch?");
    expect(noteText(restorePrevious(back))).toBe("Sam, thank you for the demo. Coffee?");
  });

  it("lets the greeting follow To again after a restore", () => {
    const note = changeNote(start(), "Hi Sam! Lunch?");
    const back = restorePrevious(changeName(withTemplate(note, templatesFor("repair")[0]), "Sam"));
    expect(noteText(changeName(back, "Lee"))).toBe("Hi Lee! Lunch?");
  });

  it("goes back to the occasion the note was written for", () => {
    const apology = changeAnswer(withTemplate(mine, templatesFor("repair")[0]), "repair_did", "being late");
    const back = restorePrevious(apology);
    expect(back.occasion).toBe("thanks");
    expect(noteText(back)).toBe("Sam, thanks for the demo. Lunch?");
    expect(noteText(restorePrevious(back))).toBe("Sam, I'm sorry for being late.");
  });

  it("isn't offered when it would change nothing", () => {
    expect(canRestore(filled)).toBe(false);
    expect(canRestore(shuffled)).toBe(true);
    expect(canRestore(changeNote(shuffled, "Sam, thanks for the demo. Lunch?"))).toBe(false);
  });
});

describe("a rewrite", () => {
  const rewritten = applyRewrite(filled, "Sam, thanks for giving the demo.");

  it("is undone to the exact wording and answers it replaced", () => {
    const back = restorePrevious(changeAnswer(rewritten, "thanks_did", "the review"));
    expect(noteText(back)).toBe("Sam, thanks for the demo.");
    expect(back.answers.thanks_did).toBe("the demo");
  });

  it("restores what the sender had after two rewrites in a row", () => {
    const mine = changeNote(filled, "Sam, thanks for the demo. Lunch?");
    const twice = applyRewrite(applyRewrite(mine, "Sam, one."), "Sam, two.");
    expect(noteText(restorePrevious(twice))).toBe("Sam, thanks for the demo. Lunch?");
  });

  it("doesn't push out a note the sender wrote before a shuffle", () => {
    const mine = changeNote(filled, "Sam, thanks for the demo. Lunch?");
    const after = applyRewrite(withTemplate(mine, templatesFor("thanks")[1]), "Sam, thank you.");
    expect(noteText(restorePrevious(after))).toBe("Sam, thanks for the demo. Lunch?");
  });

  it("still moves its greeting to a new name", () => {
    expect(noteText(changeName(rewritten, "Lee"))).toBe("Lee, thanks for giving the demo.");
  });
});

describe("before anything is filled in", () => {
  it("is an example, also with a name", () => {
    expect(isExample(start())).toBe(true);
    expect(isExample(start({ name: "Sam" }))).toBe(true);
    expect(isExample(filled)).toBe(false);
    expect(isExample(changeAnswer(start(), "thanks_did", "  "))).toBe(true);
  });

  it("leaves nothing behind when the form is opened and closed", () => {
    const untouched = start();
    expect(changeNote(untouched, "")).toBe(untouched);
    expect(isExample(start({ draft: { occasion: "thanks", name: "", note: "" } }))).toBe(true);
  });

  it("lets the sender write their own note from scratch", () => {
    const own = changeNote(start({ name: "Sam" }), "Sam, lunch?");
    expect(noteText(own)).toBe("Sam, lunch?");
    expect(notReady(own)).toBeUndefined();
    expect(noteText(changeAnswer(changeNote(own, ""), "thanks_did", "the demo"))).toBe("Sam, thanks for the demo.");
  });
});

describe("drafts", () => {
  it("reopens a generated note that still follows the fields, in the same wording", () => {
    const other = withTemplate(filled, templatesFor("thanks")[3]);
    const again = reopen(other);
    expect(again.template.id).toBe(other.template.id);
    expect(noteText(changeAnswer(again, "thanks_did", "the review"))).toBe("Sam, quick thank-you for the review.");
  });

  it("reopens a changed note as it was, and its greeting still moves", () => {
    const again = reopen(changeNote(filled, "Sam, thanks for the demo. Lunch?"));
    expect(noteText(again)).toBe("Sam, thanks for the demo. Lunch?");
    expect(noteText(changeName(again, "Lee"))).toBe("Lee, thanks for the demo. Lunch?");
  });

  it("ignores fields that belong to no occasion", () => {
    expect(start({ draft: { thanks_did: "a", bogus_did: "b" } }).answers).toEqual({ thanks_did: "a" });
  });
});

describe("answers people actually type", () => {
  /** Occasion, the required answer and the optional one, then what every wording has to contain. */
  const cases: [OccasionId, string, string, string, string][] = [
    ["thanks", "for the demo", "It changed my mind", " for the demo.", " It changed my mind."],
    ["recognition", "on-call support", "I noticed it first", " on-call support.", " I noticed it first."],
    ["thanks", "the code review", "We shipped on Friday", " for the code review.", " We shipped on Friday."],
    [
      "thanks",
      "thanks for covering my 6 a.m. shift",
      "iOS works again",
      " for covering my 6 a.m. shift.",
      " iOS works again.",
    ],
    [
      "recognition",
      "fixing the login bug",
      "I noticed the layout is cleaner",
      " fixing the login bug.",
      " I noticed the layout is cleaner.",
    ],
    [
      "recognition",
      "the redesign",
      "The clear error messages",
      " the redesign.",
      " I noticed the clear error messages.",
    ],
    ["encouragement", "your exams", "review the slides", " your exams.", " I can review the slides."],
    ["encouragement", "good luck with the demo", "I can help with slides", " the demo.", " I can help with slides."],
    ["welcome", "Acme", "show you around", " Acme.", " I can show you around."],
    ["farewell", "your patience", "good luck in the new role", " for your patience.", " Good luck in the new role."],
    ["repair", "my tone", "listen more", " my tone.", " Next time I'll listen more."],
    [
      "repair",
      "sorry for interrupting you",
      "I’ll wait my turn",
      " interrupting you.",
      " Next time I'll wait my turn.",
    ],
  ];

  it.each(cases)("%s: %s / %s", (occasion, required, optional, first, second) => {
    const [a, b] = occasions.find((o) => o.id === occasion)!.slots;
    const one = changeAnswer(start({ name: "Sam", occasion }), fieldId(occasion, a.key), required);
    const both = changeAnswer(one, fieldId(occasion, b.key), optional);
    for (const template of templatesFor(occasion)) {
      const note = noteText(withTemplate(both, template));
      expect(note).toContain(first);
      expect(note).toContain(second);
      expect(note).not.toMatch(/\b(thanks|sorry|luck|you) \w+ (thanks|sorry|good luck)\b/i);
      expect(noteText(withTemplate(one, template))).not.toContain(second);
    }
  });

  const sentence = (occasion: OccasionId, required: string, optional = "") => {
    const [a, b] = occasions.find((o) => o.id === occasion)!.slots;
    const one = changeAnswer(start({ occasion }), fieldId(occasion, a.key), required);
    return noteText(changeAnswer(one, fieldId(occasion, b.key), optional));
  };

  it.each<[OccasionId, string, string, string]>([
    ["thanks", "Covering my shift", "", "Thanks for covering my shift."],
    ["thanks", "Everything", "", "Thanks for everything."],
    ["thanks", "Raycast Pro", "", "Thanks for Raycast Pro."],
    ["thanks", "Thank you for the notes", "", "Thanks for the notes."],
    ["thanks", "the demo", "what it changed was my Friday", "Thanks for the demo. What it changed was my Friday."],
    [
      "recognition",
      "on-call support",
      "noticed you caught it",
      "Nice work on on-call support. I noticed you caught it.",
    ],
    [
      "encouragement",
      "Presenting to the board",
      "Help with slides",
      "Good luck with presenting to the board. I can help with slides.",
    ],
    ["encouragement", "your exams", "I'll cover Slack", "Good luck with your exams. I can cover Slack."],
    ["encouragement", "your exams", "happy to do a dry run", "Good luck with your exams. I can do a dry run."],
    ["repair", "Interrupting you", "Next time, I’ll listen", "I'm sorry for interrupting you. Next time I'll listen."],
    ["welcome", "Boeing", "", "Welcome to Boeing."],
    ["welcome", "Acme", "Walk you through it", "Welcome to Acme. I can walk you through it."],
    [
      "repair",
      "I’m sorry for cutting you off",
      "Next time I will Wait",
      "I'm sorry for cutting you off. Next time I'll wait.",
    ],
  ])("%s: %s / %s", (occasion, required, optional, note) => {
    expect(sentence(occasion, required, optional)).toBe(note);
  });

  it("points out a required answer that starts its own sentence", () => {
    const hint = (value: string) => phrasingHint(changeAnswer(start(), "thanks_did", value));
    expect(hint("you reviewed my PR")).toBe("“Thanks For” reads best worded like “covering my on-call shift”.");
    expect(hint("you’ve been answering my questions")).toBeDefined();
    expect(hint("I'm covering for you")).toBeDefined();
    expect(hint("your patience")).toBeUndefined();
    expect(hint("you staying late")).toBeUndefined();
    expect(hint("you and Alex pairing on the outage")).toBeUndefined();
    expect(phrasingHint(changeAnswer(filled, "thanks_result", "we shipped"))).toBeUndefined();
    expect(phrasingHint(changeNote(changeAnswer(start(), "thanks_did", "you reviewed it"), "Thanks!"))).toBeUndefined();
  });
});
