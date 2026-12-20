import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildNoteResponsePatch,
  buildOneTapResponsePatch,
  formatAttendeeTooltipLine,
  formatAttendeesTooltip,
  formatNoteResponseToast,
  formatOneTapToast,
  formatStatusTooltip,
  hasResponseNote,
  isResponseStatus,
  noteActionTitle,
  normalizeResponseNote,
  resolveFormResponseStatus,
  RESPONSE_STATUSES,
  responseMessage,
  responseTitle,
  responseWord,
} from "./response";

describe("response status helpers", () => {
  it("lists Yes, Maybe, and No statuses", () => {
    assert.deepEqual(RESPONSE_STATUSES, ["accepted", "tentative", "declined"]);
    assert.equal(responseTitle("accepted"), "Yes");
    assert.equal(responseTitle("tentative"), "Maybe");
    assert.equal(responseTitle("declined"), "No");
    assert.equal(responseWord("declined"), "no");
    assert.equal(responseMessage("declined"), "not attending");
    assert.equal(isResponseStatus("declined"), true);
    assert.equal(isResponseStatus("needsAction"), false);
  });

  it("defaults the note form to Yes when there is no current response", () => {
    assert.equal(resolveFormResponseStatus("needsAction"), "accepted");
    assert.equal(resolveFormResponseStatus("tentative"), "tentative");
  });
});

describe("response notes", () => {
  it("trims notes and detects whether one exists", () => {
    assert.equal(normalizeResponseNote("  <conflict>  "), "<conflict>");
    assert.equal(normalizeResponseNote("   "), "");
    assert.equal(hasResponseNote({ comment: "  <conflict> " }), true);
    assert.equal(hasResponseNote({ comment: " " }), false);
    assert.equal(hasResponseNote(undefined), false);
  });

  it("names the submenu action Respond with a Note or Edit Response Note", () => {
    assert.equal(noteActionTitle(false), "Respond with a Note");
    assert.equal(noteActionTitle(true), "Edit Response Note");
  });
});

describe("response toasts", () => {
  it("keeps the one-tap toast wording", () => {
    assert.equal(formatOneTapToast("declined"), "Changed response status to not attending");
    assert.equal(formatOneTapToast("accepted"), "Changed response status to attending");
    assert.equal(formatOneTapToast("tentative"), "Changed response status to maybe");
  });

  it("formats the note toast as Responded no, with a note", () => {
    assert.equal(formatNoteResponseToast("declined", "<conflict>"), "Responded no, with a note");
    assert.equal(formatNoteResponseToast("accepted", "running late"), "Responded yes, with a note");
    assert.equal(formatNoteResponseToast("tentative", "  maybe traffic  "), "Responded maybe, with a note");
  });

  it("omits with a note when the note is cleared", () => {
    assert.equal(formatNoteResponseToast("declined", ""), "Responded no");
    assert.equal(formatNoteResponseToast("declined", "   "), "Responded no");
  });
});

describe("response tooltips", () => {
  it("adds the note to the status icon tooltip", () => {
    assert.equal(formatStatusTooltip("declined"), "Status: declined");
    assert.equal(formatStatusTooltip("declined", "<conflict>"), "Status: declined\nNote: <conflict>");
    assert.equal(formatStatusTooltip(undefined), "Status: -");
  });

  it("adds the note to guest tooltip lines", () => {
    assert.equal(
      formatAttendeeTooltipLine({ email: "me@example.com", responseStatus: "declined", comment: "<conflict>" }),
      "me@example.com (declined): <conflict>",
    );
    assert.equal(
      formatAttendeeTooltipLine({ email: "guest@example.com", responseStatus: "accepted" }),
      "guest@example.com (accepted)",
    );
    assert.equal(
      formatAttendeesTooltip([
        { email: "me@example.com", responseStatus: "declined", comment: "<conflict>" },
        { email: "guest@example.com", responseStatus: "accepted" },
      ]),
      "me@example.com (declined): <conflict>\nguest@example.com (accepted)",
    );
  });
});

describe("response patches", () => {
  it("builds a one-tap patch that does not clear a note or send invitations", () => {
    assert.deepEqual(buildOneTapResponsePatch("me@example.com", "accepted"), {
      sendUpdates: "none",
      requestBody: {
        attendeesOmitted: true,
        attendees: [{ email: "me@example.com", responseStatus: "accepted" }],
      },
    });
  });

  it("builds a note patch that follows Send Invitations and can clear the note", () => {
    assert.deepEqual(buildNoteResponsePatch("me@example.com", "declined", "  <conflict>  ", "externalOnly"), {
      sendUpdates: "externalOnly",
      requestBody: {
        attendeesOmitted: true,
        attendees: [{ email: "me@example.com", responseStatus: "declined", comment: "<conflict>" }],
      },
    });

    assert.deepEqual(buildNoteResponsePatch("me@example.com", "accepted", "   ", "all"), {
      sendUpdates: "all",
      requestBody: {
        attendeesOmitted: true,
        attendees: [{ email: "me@example.com", responseStatus: "accepted", comment: "" }],
      },
    });
  });
});
