import Foundation

// The calendar helper: a small program Raycast builds from this package (the `swift:` import in
// src/utils.ts is what makes it) and the extension runs directly, with a function's name as the
// first argument and any others JSON-encoded:
//
//   calendars <mayAsk>             all event calendars EventKit publishes
//   events <from> <to> <ids> <mayAsk>
//                                  events overlapping [from, to), epoch seconds; <ids> is an
//                                  allow-list of calendar identifiers, or null. Read-only.
//   renderMonth < spec.json        draws month-grid PNGs (one per selected day) into
//                                  spec.outDir. Needs no calendar access.
//   addEvent < event.json          creates ONE event (the only write): {calendarId, title,
//                                  start, end (epoch s), allDay, location?}. Returns {ok, id}.
//   refresh                        asks EventKit to pull remote calendars now
//   watch <mayAsk>                 prints "changed" on each calendar change, until stdin closes
//   requestAccess <wait>           asks for calendar access, and waits up to <wait> seconds
//
// All but renderMonth need calendar access, and ask for it if macOS hasn't yet. <mayAsk> false stops
// that: the function then exits with "notAsked". All arguments are required.
//
// Each (but `watch`) prints a JSON envelope on stdout and exits itself, so the outcome is in the
// exit code and Raycast's generated `main` never prints a result of its own:
//
//   0   ok       {"ok":true,"calendars":[...]}   or   {"ok":true,"events":[...]}
//   1   internal {"ok":false,"error":"internal","message":"..."} (save failed)
//   2   denied   {"ok":false,"error":"denied","message":"..."}
//   3   timeout  {"ok":false,"error":"timeout","message":"..."}
//   4   notAsked {"ok":false,"error":"notAsked","message":"..."} (told not to ask)
//   64  usage    {"ok":false,"error":"usage","message":"..."}
//
// The denied case matters because this program has no bundle identifier of its own:
// TCC attributes it to the responsible process (Raycast). If that attribution ever
// fails, EventKit returns an EMPTY calendar list rather than an error, which would
// look identical to "you have no calendars". Reporting denial explicitly keeps that
// failure visible instead of silently wiping the UI.

func emit(_ obj: [String: Any], exit code: Int32) -> Never {
    if let d = try? JSONSerialization.data(withJSONObject: obj),
       let s = String(data: d, encoding: .utf8) {
        print(s)
    } else {
        print("{\"ok\":false,\"error\":\"internal\",\"message\":\"could not encode result\"}")
    }
    exit(code)
}
