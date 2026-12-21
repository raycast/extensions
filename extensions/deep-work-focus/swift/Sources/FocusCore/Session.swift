import Foundation

public struct SessionTransition: Equatable, Sendable {
    public let state: FocusState
    public let event: FocusEventV1?
    public let changed: Bool

    public init(state: FocusState, event: FocusEventV1? = nil, changed: Bool = true) {
        self.state = state
        self.event = event
        self.changed = changed
    }
}

public enum SessionOpOutcome: Equatable, Sendable {
    case applied(SessionTransition)
    case rejected(FocusFailure, expiredTransition: SessionTransition?)
}

public enum SessionReducer {
    public static let snoozeDurationMs: Int64 = 300_000

    public static func elapsedMs(for state: FocusState, at now: Int64) -> Int64 {
        guard let runningSince = state.runningSince else {
            return state.accumulatedMs
        }
        let delta = max(Int64(0), now - runningSince)
        return state.accumulatedMs + delta
    }

    public static func remainingMs(for state: FocusState, at now: Int64) -> Int64? {
        guard let durationMin = state.plan.config.durationMin else {
            return nil
        }
        let limitMs = Int64(durationMin) * 60_000
        return max(Int64(0), limitMs - elapsedMs(for: state, at: now))
    }

    public static func displayRemainingSec(for state: FocusState, at now: Int64) -> Int64? {
        guard let rem = remainingMs(for: state, at: now) else { return nil }
        return (rem + 999) / 1000
    }

    public static func isSnoozed(_ state: FocusState, at now: Int64) -> Bool {
        guard let until = state.snoozeUntil else { return false }
        return now < until
    }

    public static func isEnforcementActive(_ state: FocusState, at now: Int64) -> Bool {
        state.phase == .running && (state.endsAt.map { now < $0 } ?? true) && !isSnoozed(state, at: now)
    }

    public static func start(sessionId: String, plan: FocusPlan, now: Int64) throws -> SessionTransition {
        guard FocusWire.isValidUUID(sessionId) else {
            throw FocusWireError.invalidField("sessionId")
        }
        let validPlan = try plan.validated()
        let endsAt: Int64? = validPlan.config.durationMin.map { now + Int64($0) * 60_000 }
        let state = FocusState(
            v: 1,
            id: sessionId,
            rev: 1,
            phase: .running,
            plan: validPlan,
            startedAt: now,
            accumulatedMs: 0,
            runningSince: now,
            endsAt: endsAt,
            snoozeUntil: nil,
            blockedCount: 0,
            endedAt: nil,
            reason: nil,
            curtainVisible: validPlan.config.curtain,
            warnings: []
        )
        let event = makeEvent(state: state, at: now, event: .onStart, elapsedMs: 0)
        return SessionTransition(state: state, event: event, changed: true)
    }

    /// Reconciles natural expiry (and clears expired snooze if still running).
    /// Returns a transition if state changed (natural completion or snooze expiry).
    public static func reconcile(state: FocusState, now: Int64) -> SessionTransition? {
        if state.phase.isTerminal {
            return nil
        }

        // Natural expiry check
        if state.phase == .running, let endsAt = state.endsAt, now >= endsAt, let durationMin = state.plan.config.durationMin {
            let limitMs = Int64(durationMin) * 60_000
            var next = state
            next.rev += 1
            next.phase = .completed
            next.accumulatedMs = limitMs
            next.runningSince = nil
            next.endsAt = nil
            next.snoozeUntil = nil
            next.endedAt = endsAt
            next.reason = .expired
            next.curtainVisible = false
            let event = makeEvent(state: next, at: endsAt, event: .onComplete, elapsedMs: limitMs)
            return SessionTransition(state: next, event: event, changed: true)
        }

        // Snooze expiry check
        if let snoozeUntil = state.snoozeUntil, now >= snoozeUntil {
            var next = state
            next.rev += 1
            next.snoozeUntil = nil
            return SessionTransition(state: next, event: nil, changed: true)
        }

        return nil
    }

    /// Adjusts running deadline if the wall clock moved relative to monotonic elapsed delta.
    public static func adjustForClockShift(state: FocusState, now: Int64, monotonicDeltaMs: Int64) -> SessionTransition? {
        guard state.phase == .running, let runningSince = state.runningSince else {
            return nil
        }
        // Only adjust if wall clock jumped backward before runningSince or drifted significantly (> 5s) vs monotonic delta
        let expectedNow = runningSince + max(0, monotonicDeltaMs)
        let drift = now - expectedNow
        if abs(drift) < 5_000 && now >= runningSince {
            return nil
        }
        // Shift runningSince by drift so remaining time stays accurate to monotonic elapsed while updating wall-clock endsAt
        var next = state
        next.runningSince = now - max(0, monotonicDeltaMs)
        if let durationMin = next.plan.config.durationMin {
            let limitMs = Int64(durationMin) * 60_000
            next.endsAt = next.runningSince! + limitMs - next.accumulatedMs
        }
        next.rev += 1
        return SessionTransition(state: next, event: nil, changed: true)
    }

    public static func apply(op: FocusOp, to current: FocusState, now: Int64) -> SessionOpOutcome {
        // First check natural expiry before each operation
        var base = current
        var expiredTransition: SessionTransition? = nil
        if let reconciled = reconcile(state: current, now: now) {
            base = reconciled.state
            if reconciled.state.phase.isTerminal {
                expiredTransition = reconciled
            }
        }

        if base.phase.isTerminal {
            return .rejected(.idle, expiredTransition: expiredTransition)
        }

        switch op {
        case .start:
            return .rejected(.busy, expiredTransition: nil)

        case let .edit(rawPlan, expectedRev):
            // Compare against current.rev (or base.rev if snooze cleared at same instant; check current.rev first for exact optimistic concurrency)
            if current.rev != expectedRev {
                return .rejected(.stale, expiredTransition: nil)
            }
            guard let validPlan = try? rawPlan.validated() else {
                return .rejected(.invalid, expiredTransition: nil)
            }

            var next = base
            next.plan = validPlan
            next.curtainVisible = validPlan.config.curtain
            next.rev += 1

            let currentElapsed = elapsedMs(for: base, at: now)
            if let durationMin = validPlan.config.durationMin {
                let limitMs = Int64(durationMin) * 60_000
                if currentElapsed >= limitMs {
                    // Shortened limit already reached -> complete immediately
                    next.phase = .completed
                    next.accumulatedMs = currentElapsed
                    next.runningSince = nil
                    next.endsAt = nil
                    next.snoozeUntil = nil
                    next.endedAt = now
                    next.reason = .expired
                    next.curtainVisible = false
                    let event = makeEvent(state: next, at: now, event: .onComplete, elapsedMs: currentElapsed)
                    return .applied(SessionTransition(state: next, event: event, changed: true))
                }
                if next.phase == .running, let runningSince = next.runningSince {
                    next.endsAt = runningSince + limitMs - next.accumulatedMs
                } else {
                    next.endsAt = nil
                }
            } else {
                next.endsAt = nil
            }
            return .applied(SessionTransition(state: next, event: nil, changed: true))

        case .pause:
            if base.phase == .paused {
                return .applied(SessionTransition(state: base, event: nil, changed: base.rev != current.rev))
            }
            let folded = elapsedMs(for: base, at: now)
            var next = base
            next.rev += 1
            next.phase = .paused
            next.accumulatedMs = folded
            next.runningSince = nil
            next.endsAt = nil
            let event = makeEvent(state: next, at: now, event: .onPause, elapsedMs: folded)
            return .applied(SessionTransition(state: next, event: event, changed: true))

        case .resume:
            if base.phase == .running {
                return .applied(SessionTransition(state: base, event: nil, changed: base.rev != current.rev))
            }
            var next = base
            next.rev += 1
            next.phase = .running
            next.runningSince = now
            if let durationMin = next.plan.config.durationMin {
                let limitMs = Int64(durationMin) * 60_000
                next.endsAt = now + limitMs - next.accumulatedMs
            } else {
                next.endsAt = nil
            }
            let event = makeEvent(state: next, at: now, event: .onResume, elapsedMs: next.accumulatedMs)
            return .applied(SessionTransition(state: next, event: event, changed: true))

        case .complete:
            let folded = elapsedMs(for: base, at: now)
            var next = base
            next.rev += 1
            next.phase = .completed
            next.accumulatedMs = folded
            next.runningSince = nil
            next.endsAt = nil
            next.snoozeUntil = nil
            next.endedAt = now
            next.reason = .complete
            next.curtainVisible = false
            let event = makeEvent(state: next, at: now, event: .onComplete, elapsedMs: folded)
            return .applied(SessionTransition(state: next, event: event, changed: true))

        case .cancel:
            let folded = elapsedMs(for: base, at: now)
            var next = base
            next.rev += 1
            next.phase = .canceled
            next.accumulatedMs = folded
            next.runningSince = nil
            next.endsAt = nil
            next.snoozeUntil = nil
            next.endedAt = now
            next.reason = .cancel
            next.curtainVisible = false
            let event = makeEvent(state: next, at: now, event: .onCancel, elapsedMs: folded)
            return .applied(SessionTransition(state: next, event: event, changed: true))

        case .snooze:
            var next = base
            next.rev += 1
            next.snoozeUntil = now + snoozeDurationMs
            return .applied(SessionTransition(state: next, event: nil, changed: true))

        case let .curtain(enabled):
            if base.curtainVisible == enabled {
                return .applied(SessionTransition(state: base, event: nil, changed: base.rev != current.rev))
            }
            var next = base
            next.rev += 1
            next.curtainVisible = enabled
            next.plan.config.curtain = enabled
            return .applied(SessionTransition(state: next, event: nil, changed: true))
        }
    }

    public static func terminate(state: FocusState, now: Int64) -> SessionTransition? {
        if let expired = reconcile(state: state, now: now), expired.state.phase.isTerminal { return expired }
        if state.phase.isTerminal {
            return nil
        }
        let folded = elapsedMs(for: state, at: now)
        var next = state
        next.rev += 1
        next.phase = .canceled
        next.accumulatedMs = folded
        next.runningSince = nil
        next.endsAt = nil
        next.snoozeUntil = nil
        next.endedAt = now
        next.reason = .terminated
        next.curtainVisible = false
        let event = makeEvent(state: next, at: now, event: .onCancel, elapsedMs: folded)
        return SessionTransition(state: next, event: event, changed: true)
    }

    public static func recordBlock(state: FocusState, resource: FocusEventResource, now: Int64) -> SessionTransition? {
        guard isEnforcementActive(state, at: now) else {
            return nil
        }
        let folded = elapsedMs(for: state, at: now)
        var next = state
        next.rev += 1
        next.blockedCount += 1
        let event = makeEvent(state: next, at: now, event: .onBlock, elapsedMs: folded, resource: resource)
        return SessionTransition(state: next, event: event, changed: true)
    }

    public static func setWarnings(state: FocusState, warnings: [String]) -> SessionTransition? {
        let sortedUnique = Array(Set(warnings)).sorted()
        if state.warnings == sortedUnique {
            return nil
        }
        var next = state
        next.rev += 1
        next.warnings = sortedUnique
        return SessionTransition(state: next, event: nil, changed: true)
    }

    private static func makeEvent(
        state: FocusState,
        at: Int64,
        event: FocusEventName,
        elapsedMs: Int64,
        resource: FocusEventResource? = nil
    ) -> FocusEventV1 {
        FocusEventV1(
            v: 1,
            eventId: "\(state.id)-\(state.rev)",
            sessionId: state.id,
            rev: state.rev,
            at: at,
            event: event,
            goal: state.plan.config.goal,
            elapsedMs: elapsedMs,
            blockedCount: state.blockedCount,
            resource: resource
        )
    }
}

/// Measures one continuous Escape press using monotonic nanoseconds.
public struct EscapeHold: Sendable {
    private var startedAt: UInt64?
    public init() {}

    public mutating func begin(at now: UInt64) -> Bool {
        guard startedAt == nil else { return false }
        startedAt = now
        return true
    }

    public mutating func reset() { startedAt = nil }

    public mutating func progress(at now: UInt64, held: Bool) -> Double? {
        guard held, let start = startedAt, now >= start else {
            reset()
            return nil
        }
        return min(1, Double(now - start) / 3_000_000_000)
    }
}
