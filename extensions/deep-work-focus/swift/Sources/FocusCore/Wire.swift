import Foundation

public enum FocusWireError: Error, Equatable, Sendable {
    case unsupportedVersion(Int)
    case invalidField(String)
    case unknownOperation(String)
}

public enum FocusMode: String, Codable, Equatable, Sendable {
    case block
    case allow
}

public enum FocusPhase: String, Codable, Equatable, Sendable {
    case running
    case paused
    case completed
    case canceled

    public var isTerminal: Bool {
        self == .completed || self == .canceled
    }
}

public enum FocusEndReason: String, Codable, Equatable, Sendable {
    case expired
    case complete
    case cancel
    case terminated
}

public enum FocusFailure: String, Codable, Equatable, Sendable, Error {
    case invalid
    case busy
    case stale
    case idle
    case expired
    case permission
    case unavailable
}

public enum FocusEventName: String, Codable, Equatable, Sendable {
    case onStart
    case onPause
    case onResume
    case onComplete
    case onCancel
    case onBlock
}

public enum FocusEventResource: String, Codable, Equatable, Sendable {
    case app
    case site
}

public struct FocusRules: Codable, Equatable, Sendable {
    public var apps: [String]
    public var sites: [String]

    public init(apps: [String] = [], sites: [String] = []) {
        self.apps = apps
        self.sites = sites
    }

    public func validated() throws -> FocusRules {
        var normalizedApps: [String] = []
        var seenApps = Set<String>()
        for raw in apps {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty || trimmed.count > 255 {
                throw FocusWireError.invalidField("apps")
            }
            if seenApps.insert(trimmed).inserted {
                normalizedApps.append(trimmed)
            }
        }

        var normalizedSites: [String] = []
        var seenSites = Set<String>()
        for raw in sites {
            guard let normalized = FocusRulesEngine.normalizeSitePattern(raw) else {
                throw FocusWireError.invalidField("sites")
            }
            if seenSites.insert(normalized).inserted {
                normalizedSites.append(normalized)
            }
        }
        return FocusRules(apps: normalizedApps, sites: normalizedSites)
    }
}

public struct FocusConfig: Codable, Equatable, Sendable {
    public var goal: String
    public var durationMin: Int?
    public var mode: FocusMode
    public var apps: [String]
    public var sites: [String]
    public var exclusions: FocusRules?
    public var categoryIds: [String]
    public var curtain: Bool

    public init(
        goal: String,
        durationMin: Int?,
        mode: FocusMode,
        apps: [String] = [],
        sites: [String] = [],
        exclusions: FocusRules? = nil,
        categoryIds: [String] = [],
        curtain: Bool = false
    ) {
        self.goal = goal
        self.durationMin = durationMin
        self.mode = mode
        self.apps = apps
        self.sites = sites
        self.exclusions = exclusions
        self.categoryIds = categoryIds
        self.curtain = curtain
    }

    private enum CodingKeys: String, CodingKey {
        case goal, durationMin, mode, apps, sites, exclusions, categoryIds, curtain
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        // Only explicit null selects No Limit. A missing field is malformed.
        self.init(goal: try c.decode(String.self, forKey: .goal),
                  durationMin: try c.decode(Int?.self, forKey: .durationMin),
                  mode: try c.decode(FocusMode.self, forKey: .mode),
                  apps: try c.decode([String].self, forKey: .apps),
                  sites: try c.decode([String].self, forKey: .sites),
                  exclusions: c.contains(.exclusions) ? try c.decode(FocusRules.self, forKey: .exclusions) : nil,
                  categoryIds: try c.decode([String].self, forKey: .categoryIds),
                  curtain: try c.decode(Bool.self, forKey: .curtain))
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(goal, forKey: .goal)
        try container.encode(durationMin, forKey: .durationMin)
        try container.encode(mode, forKey: .mode)
        try container.encode(apps, forKey: .apps)
        try container.encode(sites, forKey: .sites)
        try container.encodeIfPresent(exclusions, forKey: .exclusions)
        try container.encode(categoryIds, forKey: .categoryIds)
        try container.encode(curtain, forKey: .curtain)
    }

    public func validated() throws -> FocusConfig {
        let trimmedGoal = goal.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedGoal.isEmpty, trimmedGoal.utf16.count <= 160 else {
            throw FocusWireError.invalidField("goal")
        }
        if let durationMin {
            guard (1...1440).contains(durationMin) else {
                throw FocusWireError.invalidField("durationMin")
            }
        }
        let validatedRules = try FocusRules(apps: apps, sites: sites).validated()
        var dedupCats: [String] = []
        var seenCats = Set<String>()
        for raw in categoryIds {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty, trimmed.count <= 128 else {
                throw FocusWireError.invalidField("categoryIds")
            }
            if seenCats.insert(trimmed).inserted {
                dedupCats.append(trimmed)
            }
        }
        return FocusConfig(
            goal: trimmedGoal,
            durationMin: durationMin,
            mode: mode,
            apps: validatedRules.apps,
            sites: validatedRules.sites,
            exclusions: try exclusions?.validated(),
            categoryIds: dedupCats,
            curtain: curtain
        )
    }
}

public struct FocusArtConfig: Codable, Equatable, Sendable {
    public var folder: String?
    public var museum: Bool
    public var intervalSec: Int
    /// Museum search theme / prompt (e.g. "Impressionism"). Empty means the default curated mix.
    public var theme: String

    public init(folder: String? = nil, museum: Bool = true, intervalSec: Int = 300, theme: String = "") {
        self.folder = folder
        self.museum = museum
        self.intervalSec = intervalSec
        self.theme = theme
    }

    private enum CodingKeys: String, CodingKey {
        case folder, museum, intervalSec, theme
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.folder = try c.decodeIfPresent(String.self, forKey: .folder)
        self.museum = try c.decode(Bool.self, forKey: .museum)
        self.intervalSec = try c.decode(Int.self, forKey: .intervalSec)
        self.theme = try c.decodeIfPresent(String.self, forKey: .theme) ?? ""
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(folder, forKey: .folder)
        try container.encode(museum, forKey: .museum)
        try container.encode(intervalSec, forKey: .intervalSec)
        try container.encode(theme, forKey: .theme)
    }

    public func validated() throws -> FocusArtConfig {
        guard intervalSec == 60 || intervalSec == 180 || intervalSec == 300 || intervalSec == 600 else {
            throw FocusWireError.invalidField("art.intervalSec")
        }
        let cleanFolder: String?
        if let folder {
            let trimmed = folder.trimmingCharacters(in: .whitespacesAndNewlines)
            cleanFolder = trimmed.isEmpty ? nil : trimmed
        } else {
            cleanFolder = nil
        }
        let cleanTheme = String(theme.trimmingCharacters(in: .whitespacesAndNewlines).prefix(120))
        return FocusArtConfig(folder: cleanFolder, museum: museum, intervalSec: intervalSec, theme: cleanTheme)
    }
}

public struct FocusPlan: Codable, Equatable, Sendable {
    public var config: FocusConfig
    public var effective: FocusRules
    public var art: FocusArtConfig

    public init(config: FocusConfig, effective: FocusRules, art: FocusArtConfig) {
        self.config = config
        self.effective = effective
        self.art = art
    }

    public func validated() throws -> FocusPlan {
        let validConfig = try config.validated()
        // The client expands categories from its catalog before sending the plan.
        var validEffective = try effective.validated()
        if let exclusions = validConfig.exclusions {
            let apps = Set(exclusions.apps)
            let sites = Set(exclusions.sites)
            validEffective.apps.removeAll { apps.contains($0) }
            validEffective.sites.removeAll { sites.contains($0) }
        }
        let validArt = try art.validated()
        return FocusPlan(config: validConfig, effective: validEffective, art: validArt)
    }
}

public struct FocusState: Codable, Equatable, Sendable {
    public var v: Int
    public var id: String
    public var rev: Int
    public var phase: FocusPhase
    public var plan: FocusPlan
    public var startedAt: Int64
    public var accumulatedMs: Int64
    public var runningSince: Int64?
    public var endsAt: Int64?
    public var snoozeUntil: Int64?
    public var blockedCount: Int
    public var endedAt: Int64?
    public var reason: FocusEndReason?
    public var curtainVisible: Bool
    public var warnings: [String]

    public init(
        v: Int = 1,
        id: String,
        rev: Int,
        phase: FocusPhase,
        plan: FocusPlan,
        startedAt: Int64,
        accumulatedMs: Int64,
        runningSince: Int64?,
        endsAt: Int64?,
        snoozeUntil: Int64?,
        blockedCount: Int,
        endedAt: Int64?,
        reason: FocusEndReason?,
        curtainVisible: Bool,
        warnings: [String]
    ) {
        self.v = v
        self.id = id
        self.rev = rev
        self.phase = phase
        self.plan = plan
        self.startedAt = startedAt
        self.accumulatedMs = accumulatedMs
        self.runningSince = runningSince
        self.endsAt = endsAt
        self.snoozeUntil = snoozeUntil
        self.blockedCount = blockedCount
        self.endedAt = endedAt
        self.reason = reason
        self.curtainVisible = curtainVisible
        self.warnings = warnings
    }

    private enum CodingKeys: String, CodingKey {
        case v, id, rev, phase, plan, startedAt, accumulatedMs, runningSince, endsAt, snoozeUntil, blockedCount, endedAt, reason, curtainVisible, warnings
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(v, forKey: .v)
        try c.encode(id, forKey: .id)
        try c.encode(rev, forKey: .rev)
        try c.encode(phase, forKey: .phase)
        try c.encode(plan, forKey: .plan)
        try c.encode(startedAt, forKey: .startedAt)
        try c.encode(accumulatedMs, forKey: .accumulatedMs)
        try c.encode(runningSince, forKey: .runningSince)
        try c.encode(endsAt, forKey: .endsAt)
        try c.encode(snoozeUntil, forKey: .snoozeUntil)
        try c.encode(blockedCount, forKey: .blockedCount)
        try c.encode(endedAt, forKey: .endedAt)
        try c.encode(reason, forKey: .reason)
        try c.encode(curtainVisible, forKey: .curtainVisible)
        try c.encode(warnings, forKey: .warnings)
    }

    public func validated() throws -> FocusState {
        guard v == 1 else {
            throw FocusWireError.unsupportedVersion(v)
        }
        guard FocusWire.isValidUUID(id) else {
            throw FocusWireError.invalidField("id")
        }
        let safe = 0...Int64(9_007_199_254_740_991)
        guard rev >= 1, safe.contains(Int64(rev)), safe.contains(accumulatedMs), safe.contains(Int64(blockedCount)),
              [startedAt, runningSince, endsAt, snoozeUntil, endedAt].compactMap({ $0 }).allSatisfy(safe.contains),
              (runningSince != nil) == (phase == .running),
              (endsAt != nil) == (phase == .running && plan.config.durationMin != nil),
              (endedAt != nil) == phase.isTerminal, (reason != nil) == phase.isTerminal else {
            throw FocusWireError.invalidField("counters")
        }
        let validPlan = try plan.validated()
        var copy = self
        copy.plan = validPlan
        return copy
    }
}

public enum FocusOp: Equatable, Sendable {
    case start(plan: FocusPlan)
    case edit(plan: FocusPlan, expectedRev: Int)
    case pause
    case resume
    case complete
    case cancel
    case snooze
    case curtain(enabled: Bool)

    public var opName: String {
        switch self {
        case .start: return "start"
        case .edit: return "edit"
        case .pause: return "pause"
        case .resume: return "resume"
        case .complete: return "complete"
        case .cancel: return "cancel"
        case .snooze: return "snooze"
        case .curtain: return "curtain"
        }
    }
}

public struct FocusRequestV1: Codable, Equatable, Sendable {
    public var v: Int
    public var requestId: String
    public var sessionId: String
    public var expiresAt: Int64
    public var op: FocusOp

    public init(v: Int = 1, requestId: String, sessionId: String, expiresAt: Int64, op: FocusOp) {
        self.v = v
        self.requestId = requestId
        self.sessionId = sessionId
        self.expiresAt = expiresAt
        self.op = op
    }

    private enum CodingKeys: String, CodingKey {
        case v, requestId, sessionId, expiresAt, op, plan, expectedRev, enabled
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let v = try c.decode(Int.self, forKey: .v)
        guard v == 1 else {
            throw FocusWireError.unsupportedVersion(v)
        }
        let requestId = try c.decode(String.self, forKey: .requestId)
        let sessionId = try c.decode(String.self, forKey: .sessionId)
        let expiresAt = try c.decode(Int64.self, forKey: .expiresAt)
        let opString = try c.decode(String.self, forKey: .op)

        let op: FocusOp
        switch opString {
        case "start":
            let plan = try c.decode(FocusPlan.self, forKey: .plan)
            op = .start(plan: plan)
        case "edit":
            let plan = try c.decode(FocusPlan.self, forKey: .plan)
            let expectedRev = try c.decode(Int.self, forKey: .expectedRev)
            op = .edit(plan: plan, expectedRev: expectedRev)
        case "pause":
            op = .pause
        case "resume":
            op = .resume
        case "complete":
            op = .complete
        case "cancel":
            op = .cancel
        case "snooze":
            op = .snooze
        case "curtain":
            let enabled = try c.decode(Bool.self, forKey: .enabled)
            op = .curtain(enabled: enabled)
        default:
            throw FocusWireError.unknownOperation(opString)
        }

        self.v = v
        self.requestId = requestId
        self.sessionId = sessionId
        self.expiresAt = expiresAt
        self.op = op
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(v, forKey: .v)
        try c.encode(requestId, forKey: .requestId)
        try c.encode(sessionId, forKey: .sessionId)
        try c.encode(expiresAt, forKey: .expiresAt)
        try c.encode(op.opName, forKey: .op)
        switch op {
        case let .start(plan):
            try c.encode(plan, forKey: .plan)
        case let .edit(plan, expectedRev):
            try c.encode(plan, forKey: .plan)
            try c.encode(expectedRev, forKey: .expectedRev)
        case let .curtain(enabled):
            try c.encode(enabled, forKey: .enabled)
        case .pause, .resume, .complete, .cancel, .snooze:
            break
        }
    }

    public func validated() throws -> FocusRequestV1 {
        guard v == 1 else {
            throw FocusWireError.unsupportedVersion(v)
        }
        guard FocusWire.isValidUUID(requestId) else {
            throw FocusWireError.invalidField("requestId")
        }
        guard FocusWire.isValidUUID(sessionId) else {
            throw FocusWireError.invalidField("sessionId")
        }
        guard expiresAt > 0 else {
            throw FocusWireError.invalidField("expiresAt")
        }
        switch op {
        case let .start(plan):
            return FocusRequestV1(v: v, requestId: requestId, sessionId: sessionId, expiresAt: expiresAt, op: .start(plan: try plan.validated()))
        case let .edit(plan, expectedRev):
            guard expectedRev >= 1 else {
                throw FocusWireError.invalidField("expectedRev")
            }
            return FocusRequestV1(v: v, requestId: requestId, sessionId: sessionId, expiresAt: expiresAt, op: .edit(plan: try plan.validated(), expectedRev: expectedRev))
        case .pause, .resume, .complete, .cancel, .snooze, .curtain:
            return self
        }
    }
}

public enum FocusAck: Equatable, Sendable {
    case ok(requestId: String, state: FocusState)
    case err(requestId: String, error: FocusFailure)

    public var requestId: String {
        switch self {
        case let .ok(requestId, _): return requestId
        case let .err(requestId, _): return requestId
        }
    }
}

extension FocusAck: Codable {
    private enum CodingKeys: String, CodingKey {
        case v, requestId, ok, state, error
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let v = try c.decode(Int.self, forKey: .v)
        guard v == 1 else {
            throw FocusWireError.unsupportedVersion(v)
        }
        let requestId = try c.decode(String.self, forKey: .requestId)
        guard FocusWire.isValidUUID(requestId) else {
            throw FocusWireError.invalidField("requestId")
        }
        let ok = try c.decode(Bool.self, forKey: .ok)
        if ok {
            let state = try c.decode(FocusState.self, forKey: .state).validated()
            self = .ok(requestId: requestId, state: state)
        } else {
            let error = try c.decode(FocusFailure.self, forKey: .error)
            self = .err(requestId: requestId, error: error)
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(1, forKey: .v)
        switch self {
        case let .ok(requestId, state):
            try c.encode(requestId, forKey: .requestId)
            try c.encode(true, forKey: .ok)
            try c.encode(state, forKey: .state)
        case let .err(requestId, error):
            try c.encode(requestId, forKey: .requestId)
            try c.encode(false, forKey: .ok)
            try c.encode(error, forKey: .error)
        }
    }
}

public struct FocusHealth: Codable, Equatable, Sendable {
    public var id: String
    public var pid: Int32
    public var at: Int64

    public init(id: String, pid: Int32, at: Int64) {
        self.id = id
        self.pid = pid
        self.at = at
    }
}

public struct FocusEventV1: Codable, Equatable, Sendable {
    public var v: Int
    public var eventId: String
    public var sessionId: String
    public var rev: Int
    public var at: Int64
    public var event: FocusEventName
    public var goal: String
    public var elapsedMs: Int64
    public var blockedCount: Int
    public var resource: FocusEventResource?

    public init(
        v: Int = 1,
        eventId: String,
        sessionId: String,
        rev: Int,
        at: Int64,
        event: FocusEventName,
        goal: String,
        elapsedMs: Int64,
        blockedCount: Int,
        resource: FocusEventResource? = nil
    ) {
        self.v = v
        self.eventId = eventId
        self.sessionId = sessionId
        self.rev = rev
        self.at = at
        self.event = event
        self.goal = goal
        self.elapsedMs = elapsedMs
        self.blockedCount = blockedCount
        self.resource = resource
    }

    private enum CodingKeys: String, CodingKey {
        case v, eventId, sessionId, rev, at, event, goal, elapsedMs, blockedCount, resource
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(v, forKey: .v)
        try c.encode(eventId, forKey: .eventId)
        try c.encode(sessionId, forKey: .sessionId)
        try c.encode(rev, forKey: .rev)
        try c.encode(at, forKey: .at)
        try c.encode(event, forKey: .event)
        try c.encode(goal, forKey: .goal)
        try c.encode(elapsedMs, forKey: .elapsedMs)
        try c.encode(blockedCount, forKey: .blockedCount)
        try c.encodeIfPresent(resource, forKey: .resource)
    }

    public func validated() throws -> FocusEventV1 {
        guard v == 1 else {
            throw FocusWireError.unsupportedVersion(v)
        }
        guard FocusWire.isValidUUID(sessionId), rev >= 1, eventId == "\(sessionId)-\(rev)" else {
            throw FocusWireError.invalidField("eventId")
        }
        guard elapsedMs >= 0, blockedCount >= 0 else {
            throw FocusWireError.invalidField("counters")
        }
        return self
    }
}

public struct PendingPublication: Codable, Equatable, Sendable {
    public var v: Int
    public var state: FocusState
    public var event: FocusEventV1?

    public init(v: Int = 1, state: FocusState, event: FocusEventV1?) {
        self.v = v
        self.state = state
        self.event = event
    }
}

public enum FocusWire {
    private static let uuidRegex = try! NSRegularExpression(
        pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
    )

    public static func isValidUUID(_ value: String) -> Bool {
        let range = NSRange(location: 0, length: value.utf16.count)
        return uuidRegex.firstMatch(in: value, options: [], range: range) != nil
    }

    public static func makeEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return encoder
    }

    public static func makeDecoder() -> JSONDecoder {
        JSONDecoder()
    }

    public static func nowMs() -> Int64 {
        Int64((Date().timeIntervalSince1970 * 1000.0).rounded(.towardZero))
    }
}
