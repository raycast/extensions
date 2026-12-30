import AppKit
import EventKit
import RaycastSwiftMacros

/// A store with calendar access. Exits with "denied" or "timeout" when it can't have it.
///
/// With `mayAsk` false it only reads the access Raycast already has, and exits with "notAsked" when
/// macOS hasn't asked yet, so its dialog can't appear. A widget has to say false: Raycast doesn't let
/// one ask for anything unless the user presses something.
func authorizedStore(mayAsk: Bool = true, wait: Double = 10) -> EKEventStore {
    guard mayAsk else {
        switch EKEventStore.authorizationStatus(for: .event) {
        case .fullAccess:
            return EKEventStore()
        case .notDetermined, .writeOnly: // macOS can still ask to raise write-only to full access
            emit([
                "ok": false,
                "error": "notAsked",
                "message": "Raycast hasn't asked for full calendar access yet.",
            ], exit: 4)
        default:
            emitDenied()
        }
    }

    let store = EKEventStore()
    let sem = DispatchSemaphore(value: 0)

    var granted = false
    var authError: String?

    store.requestFullAccessToEvents { ok, error in
        granted = ok
        authError = error?.localizedDescription
        sem.signal()
    }

    if sem.wait(timeout: .now() + wait) == .timedOut {
        emit([
            "ok": false,
            "error": "timeout",
            "message": "EventKit did not answer the authorization request within \(Int(wait))s.",
        ], exit: 3)
    }

    guard granted else { emitDenied(authError) }
    return store
}

func emitDenied(_ reason: String? = nil) -> Never {
    emit([
        "ok": false,
        "error": "denied",
        "message": reason ?? "Calendar access was not granted to Raycast.",
    ], exit: 2)
}

/// Asks for calendar access and waits up to `wait` seconds for the answer.
@raycast func requestAccess(wait: Double) {
    _ = authorizedStore(wait: wait)
    emit(["ok": true], exit: 0)
}

func hexColor(_ c: EKCalendar) -> String {
    guard let rgb = NSColor(cgColor: c.cgColor)?.usingColorSpace(.sRGB) else { return "" }
    return String(format: "#%02X%02X%02X",
                  Int((rgb.redComponent * 255).rounded()),
                  Int((rgb.greenComponent * 255).rounded()),
                  Int((rgb.blueComponent * 255).rounded()))
}

/// Undocumented: for a CalDAV calendar, EKCalendar's `externalID` is its collection path, which
/// for Google is /caldav/v2/<URL-encoded calendar ID>/events/. Checked with responds(to:) so a
/// macOS without it reports "" (read as "not a Google calendar") instead of raising.
func caldavPath(_ c: EKCalendar) -> String {
    guard c.responds(to: NSSelectorFromString("externalID")) else { return "" }
    return (c.value(forKey: "externalID") as? String) ?? ""
}

func describe(_ c: EKCalendar, defaultId: String) -> [String: Any] {
    [
        "id": c.calendarIdentifier,
        "title": c.title.trimmingCharacters(in: .whitespacesAndNewlines),
        "source": c.source.title,
        "sourceId": c.source.sourceIdentifier,
        "caldavPath": caldavPath(c),
        "color": hexColor(c),
        "writable": c.allowsContentModifications,
        "isDefault": c.calendarIdentifier == defaultId,
    ]
}

/// Every event calendar EventKit publishes.
@raycast func calendars(mayAsk: Bool) {
    let store = authorizedStore(mayAsk: mayAsk)
    let defaultId = store.defaultCalendarForNewEvents?.calendarIdentifier ?? ""
    emit(["ok": true, "calendars": store.calendars(for: .event).map { describe($0, defaultId: defaultId) }], exit: 0)
}

/// Read-only event listing for the month grid. `calendarIds` null = every calendar EventKit publishes.
@raycast func events(from: Double, to: Double, calendarIds: [String]?, mayAsk: Bool) {
    let store = authorizedStore(mayAsk: mayAsk)
    guard to > from else {
        emit(["ok": false, "error": "usage", "message": "events expects <to> after <from>"], exit: 64)
    }

    var calendars: [EKCalendar]? = nil
    if let calendarIds {
        let wanted = Set(calendarIds)
        let matched = store.calendars(for: .event).filter { wanted.contains($0.calendarIdentifier) }
        // An allow-list that resolves to nothing must yield nothing. Passing an empty array
        // to the predicate is not a documented "no calendars", so never hand it one.
        if matched.isEmpty { emit(["ok": true, "events": [] as [Any]], exit: 0) }
        calendars = matched
    }

    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime]
    iso.timeZone = .current

    func status(_ s: EKParticipantStatus) -> String {
        switch s {
        case .accepted: return "accepted"
        case .declined: return "declined"
        case .tentative: return "tentative"
        case .pending: return "pending"
        case .delegated: return "delegated"
        case .completed: return "completed"
        case .inProcess: return "inProcess"
        default: return "unknown"
        }
    }

    func eventStatus(_ s: EKEventStatus) -> String {
        switch s {
        case .confirmed: return "confirmed"
        case .tentative: return "tentative"
        case .canceled: return "canceled"
        default: return "none"
        }
    }

    func email(_ p: EKParticipant) -> String {
        let s = p.url.absoluteString
        return s.lowercased().hasPrefix("mailto:") ? String(s.dropFirst(7)) : ""
    }

    let predicate = store.predicateForEvents(
        withStart: Date(timeIntervalSince1970: from),
        end: Date(timeIntervalSince1970: to),
        calendars: calendars
    )
    let events = store.events(matching: predicate)
        .sorted { $0.compareStartDate(with: $1) == .orderedAscending }

    let rows: [[String: Any]] = events.map { e in
        let attendees = (e.attendees ?? []).prefix(50).map { p -> [String: Any] in
            ["name": p.name ?? "", "email": email(p), "status": status(p.participantStatus), "isMe": p.isCurrentUser]
        }
        let me = (e.attendees ?? []).first(where: { $0.isCurrentUser })
        return [
            "id": e.eventIdentifier ?? "",
            "title": (e.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
            "start": iso.string(from: e.startDate),
            "end": iso.string(from: e.endDate),
            "occurrence": e.occurrenceDate.map { iso.string(from: $0) } ?? "",
            "allDay": e.isAllDay,
            "recurring": e.hasRecurrenceRules,
            "location": e.location ?? "",
            "url": e.url?.absoluteString ?? "",
            "notes": String((e.notes ?? "").prefix(4000)),
            "status": eventStatus(e.status),
            "myStatus": me.map { status($0.participantStatus) } ?? "",
            "organizer": e.organizer?.name ?? "",
            "attendees": Array(attendees),
            "calendarId": e.calendar.calendarIdentifier,
            "calendarTitle": e.calendar.title.trimmingCharacters(in: .whitespacesAndNewlines),
            "calendarColor": hexColor(e.calendar),
        ]
    }
    emit(["ok": true, "events": rows], exit: 0)
}

/// Creates one event from a JSON spec on stdin (not an argument, which other programs could read).
@raycast func addEvent() {
    let store = authorizedStore()
    struct Spec: Decodable {
        let calendarId: String; let title: String; let start: Double; let end: Double
        let allDay: Bool; let location: String?
    }
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard let spec = try? JSONDecoder().decode(Spec.self, from: input), spec.end >= spec.start,
          !spec.title.trimmingCharacters(in: .whitespaces).isEmpty else {
        emit(["ok": false, "error": "usage", "message": "addEvent expects {calendarId,title,start,end,allDay}"], exit: 64)
    }
    guard let cal = store.calendar(withIdentifier: spec.calendarId) else {
        emit(["ok": false, "error": "internal", "message": "That calendar no longer exists."], exit: 1)
    }
    guard cal.allowsContentModifications else {
        emit(["ok": false, "error": "internal", "message": "\(cal.title) is read-only."], exit: 1)
    }
    let e = EKEvent(eventStore: store)
    e.calendar = cal
    e.title = spec.title
    e.isAllDay = spec.allDay
    e.startDate = Date(timeIntervalSince1970: spec.start)
    e.endDate = Date(timeIntervalSince1970: spec.end)
    if let loc = spec.location, !loc.isEmpty { e.location = loc }
    do {
        try store.save(e, span: .thisEvent, commit: true)
    } catch {
        emit(["ok": false, "error": "internal", "message": error.localizedDescription], exit: 1)
    }
    emit(["ok": true, "id": e.eventIdentifier ?? ""], exit: 0)
}

/// Asks EventKit to pull remote calendars now, so an event created through the Google API reaches
/// this Mac without waiting for Calendar's next scheduled sync. Best effort. The program stays up
/// for a second so the request reaches the calendar daemon before it exits.
@raycast func refresh() async {
    let store = authorizedStore()
    store.refreshSourcesIfNecessary()
    try? await Task.sleep(nanoseconds: 1_000_000_000)
    withExtendedLifetime(store) {}
    emit(["ok": true], exit: 0)
}

/// Prints "changed" whenever the calendar database changes (any app, any sync), debounced by half a
/// second, until stdin closes. The extension keeps stdin open while its window is open, so the
/// watcher exits on its own when the window closes, even if the extension is killed.
///
/// Async, so the main thread is free to deliver the notifications.
@raycast func watch(mayAsk: Bool) async {
    let store = authorizedStore(mayAsk: mayAsk)
    setvbuf(stdout, nil, _IOLBF, 0)
    var pending: DispatchWorkItem? // only touched on the main queue
    let observer = NotificationCenter.default.addObserver(
        forName: .EKEventStoreChanged, object: store, queue: .main
    ) { _ in
        pending?.cancel()
        let work = DispatchWorkItem { print("changed") }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: work)
    }
    Thread.detachNewThread {
        while FileHandle.standardInput.availableData.count > 0 {}
        exit(0)
    }
    print("watching")
    // Holds on to the store and its observer: a store that's released sends no notifications.
    while true {
        try? await Task.sleep(nanoseconds: 3_600_000_000_000)
        withExtendedLifetime((store, observer)) {}
    }
}
