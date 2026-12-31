import AppKit
import Foundation

/// Search publishes the current row through AppleScript. Its other rows are
/// saved per window and Space in Application Support/Search (Session.swift and Windows.swift).
enum SearchSpaces {
  static let firstSpace = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
  static let personal = UUID(uuidString: "00000000-0000-0000-0000-0000000000A1")!

  struct Page: Decodable {
    let title: String
    let url: String
    var name: String? = nil
    var lifted: UUID? = nil
    var pin: String? = nil
    var listed: Bool? = nil
    var groupID: UUID? = nil

    func displayTitle(aliases: [String: Page]) -> String {
      if let name { return name }
      guard let saved = aliases[publicURL], saved.title == title else { return title }
      return saved.name ?? title
    }

    // Search strips URL credentials in its scripting dictionary. Apply the same rule to saved rows.
    var publicURL: String {
      guard url.contains("@"), var parts = URLComponents(string: url), parts.user != nil || parts.password != nil
      else { return url }
      parts.user = nil
      parts.password = nil
      return parts.string ?? ""
    }
  }
  struct Row: Decodable {
    let tabs: [Page]
    struct Split: Decodable { let tabs: [Int] }
    var splits: [Split]? = nil
    struct Group: Decodable {
      let id: UUID
      let name: String
      let collapsed: Bool
    }
    var groups: [Group]? = nil
    // Search persists detached tabs alongside the owning window solely for restoration.
    var attachedTabs: [Page] { tabs.filter { $0.lifted == nil } }

    // A pinned split can occupy just one square for several public pages.
    var leadingPins: [Page] {
      let pins = tabs.prefix { $0.pin != nil && $0.lifted == nil }
      guard !pins.isEmpty, !tabs.dropFirst(pins.count).contains(where: { $0.pin != nil }),
            pins.drop(while: { $0.listed != true }).allSatisfy({ $0.listed == true }),
            splits?.contains(where: { $0.tabs.contains(where: pins.indices.contains) }) != true else { return [] }
      return Array(pins)
    }

    // AppleScript lists the pages, but only the saved row records the group
    // headings and collapsed sections that change the accessible strip.
    func groupMembership(matching pages: [Page]) -> [Int: Group] {
      guard let groups, !groups.isEmpty else { return [:] }
      let attached = attachedTabs
      guard attached.elementsEqual(pages, by: { $0.publicURL == $1.publicURL }) else { return [:] }
      let byID = Dictionary(grouping: groups, by: \.id)
      var result: [Int: Group] = [:]
      for (index, page) in attached.enumerated() {
        guard let id = page.groupID else { continue }
        guard page.pin == nil, let matches = byID[id], matches.count == 1 else { return [:] }
        result[index] = matches[0]
      }
      return result
    }
  }
  struct Space: Decodable {
    let id: UUID
    let name: String
    let profile: UUID?
  }
  struct Profile: Decodable { let id: UUID; let name: String }
  struct Record: Decodable {
    let id: UUID
    let space: UUID
    let rows: [String: Row]
    let tucked: Bool?
    let frame: String?
  }
  struct LiveWindow {
    let id: UInt32
    let title: String
    let workspace: String?
    let profile: String?
    let pages: [Page]
    let current: Page?
    var frame: CGRect? = nil
    var selectedIndex: Int? = nil
  }
  struct Tab: Encodable {
    let id: String
    let title: String
    let url: String
    let workspace: String?
    // Search's tab strip may show a user-assigned label in place of the page title.
    let pageTitle: String
    let ambiguous: Bool
    var workspaceId: String? = nil
    var savedPins: [Page] = []
    var savedAliases: [String: Page] = [:]
    var savedGroups: [Int: Row.Group] = [:]
    enum CodingKeys: CodingKey { case id, title, url, workspace, workspaceId }

    func index(in pages: [Page]) -> Int? {
      let matches = pages.indices.filter { pages[$0].url == url && pages[$0].title == pageTitle }
      return matches.count == 1 ? matches[0] : nil
    }

    func isStillListed(in window: LiveWindow, from previous: LiveWindow) -> Bool {
      guard let position = index(in: previous.pages) else { return false }
      return window.id == previous.id && window.workspace == previous.workspace && window.profile == previous.profile &&
        window.pages.elementsEqual(previous.pages, by: { $0.url == $1.url }) && index(in: window.pages) == position
    }

    func isSelected(in window: LiveWindow, from previous: LiveWindow, afterActivation: Bool = false) -> Bool {
      guard window.id == previous.id,
            previous.workspace == nil || window.workspace == previous.workspace,
            previous.profile == nil || window.profile == previous.profile,
            let selected = window.selectedIndex, window.pages.indices.contains(selected),
            let current = window.current, current.url == url, window.pages[selected].url == url else { return false }
      if index(in: window.pages) == selected && current.title == pageTitle { return true }
      // Waking a suspended page can update its title. Its exact, unique URL must
      // still occupy the same public position that we selected.
      return afterActivation && !url.isEmpty && index(in: previous.pages) == selected &&
        previous.pages.filter { $0.url == url }.count == 1 && window.pages.filter { $0.url == url }.count == 1
    }
  }
  struct Window: Encodable {
    let id: String
    let title: String
    let tabs: [Tab]
    var space: Int? = nil
    var windowOnlyPID: Int32? = nil
    var noPublicTabs: Bool? = nil
    var currentTabCount: Int? = nil
  }

  struct Saved {
    var spaces: [Space] = []
    var profiles: [Profile] = []
    var windows: [Record] = []
    var sessions: [UUID: Row] = [:]

    init() {}
    init(directory: URL, includeBackground: Bool = true) {
      func read<T: Decodable>(_ name: String, as type: T.Type) -> T? {
        guard let data = try? Data(contentsOf: directory.appendingPathComponent(name)) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
      }
      spaces = read("spaces.json", as: [Space].self) ?? [Space(id: firstSpace, name: "Personal", profile: nil)]
      profiles = read("profiles.json", as: [Profile].self) ?? [Profile(id: personal, name: "Personal")]
      windows = read("windows.json", as: [Record].self) ?? []
      for space in spaces where includeBackground || windows.contains(where: { $0.space == space.id }) {
        let file = space.id == firstSpace ? "session.json" : "session-\(space.id.uuidString).json"
        sessions[space.id] = read(file, as: Row.self)
      }
    }

    func row(_ space: UUID, in record: Record) -> Row? {
      if let row = record.rows[space.uuidString] { return row }
      // The oldest window of each profile owns its per-Space session files.
      let profile = spaces.first { $0.id == record.space }?.profile ?? personal
      let primary = windows.first { candidate in
        spaces.contains { $0.id == candidate.space && ($0.profile ?? personal) == profile }
      }
      return primary?.id == record.id ? sessions[space] : nil
    }

    func currentSpace(of window: LiveWindow) -> Space? {
      let owners = profiles.filter { $0.name == window.profile }
      guard owners.count == 1 else { return nil }
      let matches = spaces.filter { ($0.profile ?? personal) == owners[0].id && $0.name == window.workspace }
      return matches.count == 1 ? matches[0] : nil
    }

    func candidates(for window: LiveWindow, active: Space?, multipleLiveWindows: Bool, knownOwner: UUID?) -> [Record] {
      guard let active else { return [] }
      // windows.json can retain the previous Space long after a switch. It establishes
      // the profile owning the saved rows; the live scripting response names the current Space.
      let siblings = Set(spaces.filter { ($0.profile ?? personal) == (active.profile ?? personal) }.map(\.id))
      let matches = windows.filter { $0.tucked != true && siblings.contains($0.space) }
      let unambiguous = matches.count == 1 && !multipleLiveWindows
      let frameMatches = matches.filter { record in
        guard let frame = window.frame else { return true }
        guard let raw = record.frame else { return unambiguous }
        let saved = NSRectFromString(raw)
        return abs(saved.minX - frame.minX) < 1 && abs(saved.minY - frame.minY) < 1 &&
          abs(saved.width - frame.width) < 1 && abs(saved.height - frame.height) < 1
      }
      if unambiguous { return frameMatches }
      // Even a unique frame can belong to a different window before Search
      // writes a move to disk. Corroborate new owners with their live tabs.
      // Search omits the committed URL of its internal and blank tabs. Compare the
      // whole ordered public address list, including repeated URLs and shared pins.
      func addresses(_ pages: [Page]) -> [String] {
        pages.map(\.publicURL).filter { !$0.isEmpty && !$0.lowercased().hasPrefix("search:") && $0 != "about:blank" }
      }
      let live = addresses(window.pages)
      if !live.isEmpty {
        let exact = matches.filter { record in
          guard let row = row(active.id, in: record) else { return false }
          return addresses(row.attachedTabs) == live
        }
        if !exact.isEmpty {
          let supported = Set(exact.map(\.id))
          return frameMatches.filter { supported.contains($0.id) && (exact.count == 1 || $0.id == knownOwner) }
        }
      }
      // An unreadable sibling has no claim on every maximized window. Keep a
      // known owner while its active row is loading or the saved row is stale.
      return frameMatches.filter { $0.id == knownOwner }
    }
  }

  // Search exposes positional script references. Only reuse a handle while its content
  // is continuously observable in this helper process.
  struct TabHandles {
    private struct Handle { let id: String; let owner: UUID? }
    private var previous: [String: Handle] = [:]
    private var browserLaunch = ""
    private var savedOwners: [UInt32: UUID] = [:]

    mutating func snapshot(_ live: [LiveWindow], saved: Saved, launch: String, includeBackground: Bool = true) -> [Window] {
      var current: [String: Handle] = [:]
      let liveIDs = Set(live.map(\.id))
      if browserLaunch != launch {
        savedOwners.removeAll()
        browserLaunch = launch
      }
      savedOwners = savedOwners.filter { liveIDs.contains($0.key) }
      let claimedRecords = Dictionary(uniqueKeysWithValues: savedOwners.map { ($0.value, $0.key) })
      let activeSpaces = live.map(saved.currentSpace)
      let candidates = live.indices.map { index in
        let window = live[index]
        let otherPossibleOwners = live.indices.contains {
          $0 != index && (live[$0].profile == nil || live[$0].profile == window.profile)
        }
        return saved.candidates(for: window, active: activeSpaces[index], multipleLiveWindows: otherPossibleOwners,
                                knownOwner: savedOwners[window.id])
      }
      let owners = Dictionary(grouping: candidates.flatMap { $0 }, by: \.id)
      let windows = live.enumerated().map { index, window in
        let matches = candidates[index]
        // Search saves resized or moved windows asynchronously. A stale frame cannot
        // transfer a known record to another live window, even across repeated scans.
        let record = matches.first { candidate in
          matches.count == 1 && owners[candidate.id]?.count == 1 &&
            (savedOwners[window.id] == nil || savedOwners[window.id] == candidate.id) &&
            (claimedRecords[candidate.id] == nil || claimedRecords[candidate.id] == window.id)
        }
        if let record { savedOwners[window.id] = record.id }
        let active = activeSpaces[index]
        func tabs(_ pages: [Page], space: Space?, name: String?, savedRow: Row?) -> [Tab] {
          var seen = [String: Int]()
          let pagesByURL = Dictionary(grouping: pages, by: { $0.publicURL })
          let labelsByURL = Dictionary(grouping: savedRow?.attachedTabs ?? [], by: { $0.publicURL })
          // AppleScript omits aliases. Share only names with a unique owner in both rows.
          let aliases = labelsByURL.compactMapValues { rows -> Page? in
            guard rows.count == 1, let page = rows.first, page.name != nil,
                  pagesByURL[page.publicURL]?.count == 1 else { return nil }
            return page
          }
          let pins = savedRow?.leadingPins ?? []
          let groups = savedRow?.groupMembership(matching: pages) ?? [:]
          return pages.map { page in
            let url = page.publicURL
            let sameURL = pagesByURL[url] ?? []
            let identicalCount = sameURL.filter { $0.title == page.title }.count
            let fields = [launch, String(window.id), space?.id.uuidString ?? name ?? "",
                          page.title, url]
            let key = fields.map { "\($0.utf8.count):\($0)" }.joined()
            let occurrence = seen[key, default: 0]
            seen[key] = occurrence + 1
            let fingerprint = "\(key)#\(occurrence)/\(identicalCount)"
            let prior = previous[fingerprint]
            let owner = record?.id
            let ownerChanged = owner != nil && prior?.owner != nil && owner != prior?.owner
            let id = ownerChanged ? UUID().uuidString.lowercased() : prior?.id ?? UUID().uuidString.lowercased()
            current[fingerprint] = Handle(id: id, owner: owner ?? prior?.owner)
            return Tab(id: id, title: page.displayTitle(aliases: aliases), url: url, workspace: name,
                       pageTitle: page.title, ambiguous: identicalCount > 1, workspaceId: space?.id.uuidString,
                       savedPins: pins, savedAliases: aliases, savedGroups: groups)
          }
        }
        let activeRow = active.flatMap { space in record.flatMap { saved.row(space.id, in: $0) } }
        var all = tabs(window.pages, space: active, name: window.workspace, savedRow: activeRow)
        if includeBackground, let record, let active {
          let siblings = saved.spaces.filter { ($0.profile ?? personal) == (active.profile ?? personal) }
          for space in siblings where space.id != active.id {
            // The public scripting interface identifies a Space by its name.
            guard siblings.filter({ $0.name == space.name }).count == 1,
                  let row = saved.row(space.id, in: record) else { continue }
            all += tabs(row.attachedTabs, space: space, name: space.name, savedRow: row)
          }
        }
        return Window(id: String(window.id), title: window.title, tabs: all, currentTabCount: window.pages.count)
      }
      previous = current
      return windows
    }
  }
}
