import AppKit
import EventKit
import Foundation
import RaycastSwiftMacros

struct CalendarDTO: Codable {
  let id: String
  let title: String
  let source: String
  let color: String
  let isDefault: Bool
}

struct CreateEventRequest: Codable {
  let calendarId: String?
  let calendarName: String?
  let title: String
  let startDate: String
  let endDate: String
  let isAllDay: Bool
  let location: String?
  let notes: String?
  let url: String?
  let alertMinutes: [Int]?
}

struct CreateEventResponse: Codable {
  let eventId: String
  let title: String
  let calendarId: String
  let calendarTitle: String
  let calendarSource: String
  let startDate: String
  let endDate: String
  let isAllDay: Bool
}

struct ListEventsRequest: Codable {
  let startDate: String
  let endDate: String
  let focusStartDate: String?
  let focusEndDate: String?
}

struct ExistingEventDTO: Codable {
  let id: String
  let title: String
  let startDate: String
  let endDate: String
  let isAllDay: Bool
  let calendarTitle: String
  let calendarColor: String
  let availability: String
}

struct ListEventsResponse: Codable {
  let events: [ExistingEventDTO]
  let windowStart: String
  let windowEnd: String
  let effectiveWindowEnd: String
  let truncated: Bool
  let windowClamped: Bool
  let focusCovered: Bool
  let totalMatched: Int
}

struct BridgeError: LocalizedError {
  let code: String
  let message: String

  var errorDescription: String? {
    "[\(code)] \(message)"
  }
}

private enum AccessOutcome {
  case granted
  case denied(String)
  case timedOut
}

private enum CalendarResolution {
  case found(EKCalendar)
  case notFound(String)
  case ambiguous(String)
  case noneAvailable
}

private func gregorianLocalCalendar() -> Calendar {
  var cal = Calendar(identifier: .gregorian)
  cal.timeZone = TimeZone.current
  return cal
}

private func requestCalendarAccess(store: EKEventStore) -> AccessOutcome {
  let status = EKEventStore.authorizationStatus(for: .event)
  if #available(macOS 14.0, *) {
    if status == .fullAccess {
      return .granted
    }
    if status == .denied || status == .restricted {
      return .denied("Calendar access was denied. Enable Calendar access for Raycast in System Settings → Privacy & Security → Calendars.")
    }
  } else {
    if status == .authorized {
      return .granted
    }
    if status == .denied || status == .restricted {
      return .denied("Calendar access was denied. Enable Calendar access for Raycast in System Settings → Privacy & Security → Calendars.")
    }
  }

  let semaphore = DispatchSemaphore(value: 0)
  var grantedResult = false
  var authErrorMessage: String?

  if #available(macOS 14.0, *) {
    store.requestFullAccessToEvents { granted, error in
      grantedResult = granted
      authErrorMessage = error?.localizedDescription
      semaphore.signal()
    }
  } else {
    store.requestAccess(to: .event) { granted, error in
      grantedResult = granted
      authErrorMessage = error?.localizedDescription
      semaphore.signal()
    }
  }

  let waitResult = semaphore.wait(timeout: .now() + 30)
  if waitResult == .timedOut {
    return .timedOut
  }

  if grantedResult {
    return .granted
  }

  if let detail = authErrorMessage, !detail.isEmpty {
    return .denied("Calendar access failed: \(detail)")
  }
  return .denied("Calendar access was denied. Enable Calendar access for Raycast in System Settings → Privacy & Security → Calendars.")
}

private func ensureAuthorizedStore() throws -> EKEventStore {
  let store = EKEventStore()
  switch requestCalendarAccess(store: store) {
  case .granted:
    return store
  case .timedOut:
    throw BridgeError(
      code: "PERMISSION_TIMEOUT",
      message: "Timed out waiting for macOS Calendar permission prompt. Approve the prompt or enable Calendar access for Raycast in System Settings → Privacy & Security → Calendars, then retry."
    )
  case .denied(let msg):
    throw BridgeError(code: "PERMISSION_DENIED", message: msg)
  }
}

private func hexColor(from cgColor: CGColor?) -> String {
  guard let cgColor = cgColor,
        let nsColor = NSColor(cgColor: cgColor)?.usingColorSpace(.sRGB) else {
    return "#3B82F6"
  }
  let r = Int(round(nsColor.redComponent * 255))
  let g = Int(round(nsColor.greenComponent * 255))
  let b = Int(round(nsColor.blueComponent * 255))
  return String(format: "#%02X%02X%02X", r, g, b)
}

private func parseStrictLocalDateOnly(_ string: String) -> Date? {
  let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
  guard trimmed.count == 10 else { return nil }
  let parts = trimmed.split(separator: "-")
  guard parts.count == 3,
        parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
        let year = Int(parts[0]),
        let month = Int(parts[1]),
        let day = Int(parts[2]),
        month >= 1, month <= 12, day >= 1, day <= 31 else {
    return nil
  }

  let cal = gregorianLocalCalendar()
  var comps = DateComponents()
  comps.calendar = cal
  comps.timeZone = cal.timeZone
  comps.year = year
  comps.month = month
  comps.day = day
  comps.hour = 0
  comps.minute = 0
  comps.second = 0

  guard let date = cal.date(from: comps) else { return nil }
  let check = cal.dateComponents([.year, .month, .day], from: date)
  guard check.year == year, check.month == month, check.day == day else {
    return nil
  }
  return date
}

private func parseDateTime(_ string: String) -> Date? {
  let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !trimmed.isEmpty else { return nil }

  if trimmed.count >= 10 {
    let prefix = String(trimmed.prefix(10))
    if prefix.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil {
      guard parseStrictLocalDateOnly(prefix) != nil else { return nil }
    }
  }

  let isoFractional = ISO8601DateFormatter()
  isoFractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  if let date = isoFractional.date(from: trimmed) {
    return date
  }

  let isoBasic = ISO8601DateFormatter()
  isoBasic.formatOptions = [.withInternetDateTime]
  if let date = isoBasic.date(from: trimmed) {
    return date
  }

  let localFormatter = DateFormatter()
  localFormatter.calendar = gregorianLocalCalendar()
  localFormatter.locale = Locale(identifier: "en_US_POSIX")
  localFormatter.timeZone = TimeZone.current
  localFormatter.isLenient = false
  for format in ["yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm"] {
    localFormatter.dateFormat = format
    if let date = localFormatter.date(from: trimmed) {
      return date
    }
  }

  return parseStrictLocalDateOnly(trimmed)
}

private func formatISO(_ date: Date) -> String {
  let formatter = ISO8601DateFormatter()
  formatter.timeZone = TimeZone.current
  formatter.formatOptions = [.withInternetDateTime]
  return formatter.string(from: date)
}

private func formatLocalDateOnly(_ date: Date) -> String {
  let cal = gregorianLocalCalendar()
  let comps = cal.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d-%02d-%02d", comps.year ?? 1970, comps.month ?? 1, comps.day ?? 1)
}

private func resolveCalendar(store: EKEventStore, calendarId: String?, calendarName: String?) -> CalendarResolution {
  let writable = store.calendars(for: .event).filter { $0.allowsContentModifications }
  guard !writable.isEmpty else {
    return .noneAvailable
  }

  if let id = calendarId?.trimmingCharacters(in: .whitespacesAndNewlines), !id.isEmpty {
    if let match = writable.first(where: { $0.calendarIdentifier == id }) {
      return .found(match)
    }
    return .notFound("The selected calendar is no longer available or writable. Reload calendars and choose another calendar.")
  }

  if let name = calendarName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
    let needle = name.lowercased()
    let tiers: [[EKCalendar]] = [
      writable.filter { "\($0.title) (\($0.source.title))".lowercased() == needle },
      writable.filter { $0.title.lowercased() == needle },
      writable.filter { $0.source.title.lowercased() == needle },
      writable.filter {
        $0.title.lowercased().contains(needle) ||
          "\($0.title) (\($0.source.title))".lowercased().contains(needle) ||
          $0.source.title.lowercased().contains(needle)
      },
    ]

    for matches in tiers {
      if matches.count == 1 {
        return .found(matches[0])
      }
      if matches.count > 1 {
        let labels = matches.map { "\($0.title) (\($0.source.title))" }.joined(separator: ", ")
        return .ambiguous("Calendar name \"\(name)\" matches multiple calendars: \(labels). Specify \"Title (Source)\" in preferences or select it in the review form.")
      }
    }

    return .notFound("Calendar \"\(name)\" was not found among writable calendars.")
  }

  if let defaultCal = store.defaultCalendarForNewEvents, defaultCal.allowsContentModifications {
    return .found(defaultCal)
  }
  return .found(writable[0])
}

@raycast func listCalendars() throws -> [CalendarDTO] {
  let store = try ensureAuthorizedStore()
  let defaultId = store.defaultCalendarForNewEvents?.calendarIdentifier

  return store.calendars(for: .event)
    .filter { $0.allowsContentModifications }
    .map { cal in
      CalendarDTO(
        id: cal.calendarIdentifier,
        title: cal.title,
        source: cal.source.title,
        color: hexColor(from: cal.cgColor),
        isDefault: cal.calendarIdentifier == defaultId
      )
    }
    .sorted { a, b in
      if a.isDefault != b.isDefault { return a.isDefault }
      if a.source.lowercased() != b.source.lowercased() {
        return a.source.lowercased() < b.source.lowercased()
      }
      return a.title.lowercased() < b.title.lowercased()
    }
}

@raycast func createEvent(payload: CreateEventRequest) throws -> CreateEventResponse {
  let store = try ensureAuthorizedStore()

  let trimmedTitle = payload.title.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !trimmedTitle.isEmpty else {
    throw BridgeError(code: "INVALID_INPUT", message: "Event title cannot be empty.")
  }

  let calendar: EKCalendar
  switch resolveCalendar(store: store, calendarId: payload.calendarId, calendarName: payload.calendarName) {
  case .found(let resolved):
    calendar = resolved
  case .notFound(let msg):
    throw BridgeError(code: "CALENDAR_NOT_FOUND", message: msg)
  case .ambiguous(let msg):
    throw BridgeError(code: "AMBIGUOUS_CALENDAR", message: msg)
  case .noneAvailable:
    throw BridgeError(code: "NO_CALENDAR", message: "No writable macOS Calendar found. Check Calendar.app accounts.")
  }

  let startDate: Date
  let endDate: Date
  let gregorian = gregorianLocalCalendar()

  if payload.isAllDay {
    guard let parsedStart = parseStrictLocalDateOnly(payload.startDate) ?? parseDateTime(payload.startDate) else {
      throw BridgeError(code: "INVALID_DATE", message: "Could not parse startDate: \(payload.startDate)")
    }
    guard let parsedEnd = parseStrictLocalDateOnly(payload.endDate) ?? parseDateTime(payload.endDate) else {
      throw BridgeError(code: "INVALID_DATE", message: "Could not parse endDate: \(payload.endDate)")
    }
    let startDay = gregorian.startOfDay(for: parsedStart)
    let endDay = gregorian.startOfDay(for: parsedEnd)
    guard endDay >= startDay else {
      throw BridgeError(code: "INVALID_DATE", message: "End date cannot be before start date.")
    }
    guard let nextDayStart = gregorian.date(byAdding: .day, value: 1, to: endDay) else {
      throw BridgeError(code: "INVALID_DATE", message: "Failed to compute all-day end boundary.")
    }
    startDate = startDay
    endDate = nextDayStart.addingTimeInterval(-1)
  } else {
    guard let parsedStart = parseDateTime(payload.startDate) else {
      throw BridgeError(code: "INVALID_DATE", message: "Could not parse startDate: \(payload.startDate)")
    }
    guard let parsedEnd = parseDateTime(payload.endDate) else {
      throw BridgeError(code: "INVALID_DATE", message: "Could not parse endDate: \(payload.endDate)")
    }
    guard parsedEnd > parsedStart else {
      throw BridgeError(code: "INVALID_DATE", message: "End time must be after start time.")
    }
    startDate = parsedStart
    endDate = parsedEnd
  }

  let event = EKEvent(eventStore: store)
  event.calendar = calendar
  event.title = trimmedTitle
  event.startDate = startDate
  event.endDate = endDate
  event.isAllDay = payload.isAllDay

  if let location = payload.location?.trimmingCharacters(in: .whitespacesAndNewlines), !location.isEmpty {
    event.location = location
  }
  if let notes = payload.notes?.trimmingCharacters(in: .whitespacesAndNewlines), !notes.isEmpty {
    event.notes = notes
  }
  if let urlStr = payload.url?.trimmingCharacters(in: .whitespacesAndNewlines), !urlStr.isEmpty,
     let parsedURL = URL(string: urlStr) {
    event.url = parsedURL
  }

  if let alerts = payload.alertMinutes {
    for minutes in alerts where minutes >= 0 {
      event.addAlarm(EKAlarm(relativeOffset: -Double(minutes) * 60.0))
    }
  }

  do {
    try store.save(event, span: .thisEvent, commit: true)
  } catch {
    throw BridgeError(code: "SAVE_FAILED", message: "Failed to save event: \(error.localizedDescription)")
  }

  return CreateEventResponse(
    eventId: event.eventIdentifier ?? "",
    title: event.title ?? trimmedTitle,
    calendarId: calendar.calendarIdentifier,
    calendarTitle: calendar.title,
    calendarSource: calendar.source.title,
    startDate: event.isAllDay ? formatLocalDateOnly(startDate) : formatISO(startDate),
    endDate: event.isAllDay ? formatLocalDateOnly(endDate) : formatISO(endDate),
    isAllDay: event.isAllDay
  )
}

private func availabilityString(_ availability: EKEventAvailability) -> String {
  switch availability {
  case .busy:
    return "busy"
  case .free:
    return "free"
  case .tentative:
    return "tentative"
  case .unavailable:
    return "unavailable"
  case .notSupported:
    return "notSupported"
  @unknown default:
    return "notSupported"
  }
}

private func mapEventToDTO(_ event: EKEvent, gregorian: Calendar) -> ExistingEventDTO {
  let formattedStart: String
  let formattedEnd: String
  if event.isAllDay {
    let startDay = gregorian.startOfDay(for: event.startDate)
    var rawEnd = event.endDate ?? startDay
    if rawEnd > startDay {
      let endComps = gregorian.dateComponents([.hour, .minute, .second], from: rawEnd)
      if endComps.hour == 0 && endComps.minute == 0 && endComps.second == 0 {
        rawEnd = rawEnd.addingTimeInterval(-1)
      }
    }
    let endDay = max(startDay, gregorian.startOfDay(for: rawEnd))
    formattedStart = formatLocalDateOnly(startDay)
    formattedEnd = formatLocalDateOnly(endDay)
  } else {
    formattedStart = formatISO(event.startDate)
    formattedEnd = formatISO(event.endDate ?? event.startDate)
  }

  return ExistingEventDTO(
    id: event.eventIdentifier ?? UUID().uuidString,
    title: event.title ?? "Busy",
    startDate: formattedStart,
    endDate: formattedEnd,
    isAllDay: event.isAllDay,
    calendarTitle: event.calendar?.title ?? "Calendar",
    calendarColor: hexColor(from: event.calendar?.cgColor),
    availability: availabilityString(event.availability)
  )
}

private func eventDedupKey(_ event: EKEvent) -> String {
  let id = event.eventIdentifier ?? ""
  let startTs = Int64((event.startDate.timeIntervalSince1970 * 1000).rounded())
  let endTs = Int64(((event.endDate ?? event.startDate).timeIntervalSince1970 * 1000).rounded())
  return "\(id)|\(startTs)|\(endTs)|\(event.isAllDay ? 1 : 0)|\(event.title ?? "")"
}

@raycast func listEvents(payload: ListEventsRequest) throws -> ListEventsResponse {
  let store = try ensureAuthorizedStore()

  guard let startDate = parseDateTime(payload.startDate),
        let endDate = parseDateTime(payload.endDate),
        endDate >= startDate else {
    throw BridgeError(code: "INVALID_DATE", message: "Invalid startDate/endDate range for listEvents.")
  }

  let maxWindowSeconds: TimeInterval = 120 * 86_400
  let clampedEnd = min(endDate, startDate.addingTimeInterval(maxWindowSeconds))
  let windowClamped = endDate > clampedEnd

  let predicate = store.predicateForEvents(withStart: startDate, end: clampedEnd, calendars: nil)
  let gregorian = gregorianLocalCalendar()

  let matchedDisplay = store.events(matching: predicate)
    .filter { $0.status != .canceled }
    .sorted { a, b in
      if a.startDate != b.startDate {
        return a.startDate < b.startDate
      }
      return (a.title ?? "") < (b.title ?? "")
    }

  let displayCap = 200
  let totalMatched = matchedDisplay.count
  let truncated = totalMatched > displayCap
  var selectedEvents = Array(matchedDisplay.prefix(displayCap))

  var focusCovered = !truncated && !windowClamped

  if let focusStartStr = payload.focusStartDate,
     let focusEndStr = payload.focusEndDate,
     let focusStart = parseDateTime(focusStartStr),
     let focusEnd = parseDateTime(focusEndStr),
     focusEnd >= focusStart {
    let displayCoversFocus = !truncated && !windowClamped && focusStart >= startDate && focusEnd <= clampedEnd
    if displayCoversFocus {
      focusCovered = true
    } else {
      let maxChunks = 20
      let maxFocusEvents = 2000
      let chunkSpan: TimeInterval = 120 * 86_400
      var seenKeys = Set(selectedEvents.map { eventDedupKey($0) })
      var cursor = focusStart
      var chunksQueried = 0
      var focusEventsCount = 0
      var complete = true

      while cursor <= focusEnd && chunksQueried < maxChunks {
        let nextCursor = min(focusEnd, cursor.addingTimeInterval(chunkSpan))
        let queryEnd = nextCursor == cursor ? cursor.addingTimeInterval(1) : nextCursor
        let focusPredicate = store.predicateForEvents(withStart: cursor, end: queryEnd, calendars: nil)
        let chunkEvents = store.events(matching: focusPredicate).filter { $0.status != .canceled }
        for event in chunkEvents {
          let key = eventDedupKey(event)
          if !seenKeys.contains(key) {
            if focusEventsCount >= maxFocusEvents {
              complete = false
              break
            }
            seenKeys.insert(key)
            selectedEvents.append(event)
            focusEventsCount += 1
          }
        }
        if !complete {
          break
        }
        chunksQueried += 1
        if nextCursor >= focusEnd {
          break
        }
        cursor = nextCursor
      }
      if cursor < focusEnd && chunksQueried >= maxChunks {
        complete = false
      }
      selectedEvents.sort { a, b in
        if a.startDate != b.startDate {
          return a.startDate < b.startDate
        }
        return (a.title ?? "") < (b.title ?? "")
      }
      focusCovered = complete
    }
  }

  let dtos = selectedEvents.map { mapEventToDTO($0, gregorian: gregorian) }
  return ListEventsResponse(
    events: dtos,
    windowStart: formatISO(startDate),
    windowEnd: formatISO(endDate),
    effectiveWindowEnd: formatISO(clampedEnd),
    truncated: truncated,
    windowClamped: windowClamped,
    focusCovered: focusCovered,
    totalMatched: totalMatched
  )
}
