import Foundation
import CoreGraphics

struct WindowObservation: Sendable {
    let visible: CGRect?
    var minimized = false
    var associationVerified = true
}

@MainActor protocol WindowTransferAccess: Sendable {
    func refreshObservations()
    func observe(_ id: UInt32, beforeFirstWrite: Bool) async -> WindowObservation?
    @discardableResult func position(_ id: UInt32, _ point: CGPoint) async -> Bool
    @discardableResult func resize(_ id: UInt32, _ size: CGSize) async -> Bool
    func configurationIsCurrent() -> Bool
}

struct WindowTransferRequest: Sendable {
    let id: UInt32
    let app: String
    var group: Int32 = 0
    let placement: WindowPlacement
    let targetBounds: CGRect
    let allDisplays: [CGRect]
}

enum WindowTransferOutcome: Sendable { case moved, constrained, failed, skipped }

struct WindowTransferResult: Sendable {
    let request: WindowTransferRequest
    let outcome: WindowTransferOutcome
    let reason: String
    let observation: WindowObservation?
    var rollbackVerified: Bool? = nil
}

// AX identifies the live reference before writing. After writing, the same
// operation-local WindowServer ID verifies actual geometry, independently of
// delayed or unavailable AXPosition responses. No title or reassociation is used.
@MainActor struct WindowTransferSession {
    private enum Stage: Sendable { case ready, shrinking, arriving, resizing, settling, restoringSize, restoringPosition }
    private struct State: Sendable {
        let request: WindowTransferRequest
        var stage = Stage.ready
        var deadline: TimeInterval = 0
        var lastWrite: TimeInterval = 0
        var stableSince: TimeInterval? = nil
        var previous: CGRect? = nil
        var samples = 0
        var positionRetried = false
        var failure = ""
        var failureObservation: WindowObservation? = nil
        var result: WindowTransferResult? = nil
    }
    private var states: [State]

    init(_ requests: [WindowTransferRequest]) { states = requests.map { State(request: $0) } }
    var isComplete: Bool { states.allSatisfy { $0.result != nil } }
    var results: [WindowTransferResult] { states.compactMap(\.result) }

    mutating func advance(using access: any WindowTransferAccess, now: @escaping @MainActor () -> TimeInterval) async {
        guard !isComplete else { return }
        guard access.configurationIsCurrent() else {
            for index in states.indices where states[index].result == nil {
                states[index].result = WindowTransferResult(request: states[index].request, outcome: .skipped,
                    reason: "displayConfigurationChanged", observation: nil)
            }
            return
        }
        access.refreshObservations()
        // Serialize each app's AX references while allowing four apps to answer
        // independently. Polling has one shared delay, not one delay per window.
        let pending = states.indices.filter { states[$0].result == nil }
        let groups = Dictionary(grouping: pending, by: { states[$0].request.group }).values.map { indices in
            indices.map { ($0, states[$0]) }
        }
        await withTaskGroup(of: [(Int, State)].self) { tasks in
            var next = 0
            while next < min(4, groups.count) {
                let batch = groups[next]
                tasks.addTask { await Self.advanceBatch(batch, access: access, now: now) }
                next += 1
            }
            while let updated = await tasks.next() {
                for (index, state) in updated { states[index] = state }
                if next < groups.count {
                    let batch = groups[next]
                    tasks.addTask { await Self.advanceBatch(batch, access: access, now: now) }
                    next += 1
                }
            }
        }
    }

    private static func advanceBatch(_ batch: [(Int, State)], access: any WindowTransferAccess,
                                     now: @MainActor () -> TimeInterval) async -> [(Int, State)] {
        var updated: [(Int, State)] = []
        for (index, original) in batch {
            var state = original
            await advance(&state, access: access, now: now)
            updated.append((index, state))
        }
        return updated
    }

    private static func onTarget(_ frame: CGRect, _ request: WindowTransferRequest) -> Bool {
        let area = overlapArea(frame, request.targetBounds)
        return area > 0 && request.allDisplays.allSatisfy {
            $0 == request.targetBounds || overlapArea(frame, $0) < area
        }
    }

    private static func sameSize(_ a: CGSize, _ b: CGSize) -> Bool {
        abs(a.width - b.width) <= 2 && abs(a.height - b.height) <= 2
    }

    private static func finish(_ state: inout State, _ outcome: WindowTransferOutcome, _ reason: String,
                               _ observation: WindowObservation?, restored: Bool? = nil) {
        state.result = WindowTransferResult(request: state.request, outcome: outcome, reason: reason,
                                           observation: observation, rollbackVerified: restored)
    }

    private static func begin(_ state: inout State, _ stage: Stage,
                              now: TimeInterval, timeout: TimeInterval) {
        state.stage = stage
        state.lastWrite = now
        state.deadline = now + timeout
        state.previous = nil
        state.stableSince = nil
        state.samples = 0
    }

    private static func settled(_ state: inout State, _ frame: CGRect, now: TimeInterval) -> Bool {
        if state.previous.map({ framesMatch($0, frame, tolerance: 0.5) }) != true { state.stableSince = now }
        state.previous = frame
        return now - (state.stableSince ?? now) >= 0.08 && now - state.lastWrite >= 0.1
    }

    private static func sizeSettled(_ state: inout State, _ frame: CGRect, desired: CGSize, now: TimeInterval) -> Bool {
        let stable = settled(&state, frame, now: now)
        // If a resize is refused, allow time for a delayed animation before
        // accepting the unchanged size. Never cancel it with an immediate move.
        return stable && (sameSize(frame.size, desired) || now - state.lastWrite >= 0.6)
    }

    private static func move(_ state: inout State, access: any WindowTransferAccess,
                             now: @MainActor () -> TimeInterval) async {
        await access.position(state.request.id, state.request.placement.requestedFrame.origin)
        begin(&state, .arriving, now: now(), timeout: 2.5)
    }

    private static func place(_ state: inout State, frame: CGRect, access: any WindowTransferAccess,
                              now: @MainActor () -> TimeInterval) async {
        let expected = state.request.placement.frame(forActualSize: frame.size)
        if abs(frame.minX - expected.minX) > 2 || abs(frame.minY - expected.minY) > 2 {
            await access.position(state.request.id, expected.origin)
        }
        begin(&state, .settling, now: now(), timeout: 1.5)
    }

    private static func restore(_ state: inout State, access: any WindowTransferAccess,
                                reason: String, observation: WindowObservation?, now: @MainActor () -> TimeInterval) async {
        guard let visible = observation?.visible else {
            finish(&state, .failed, "windowNoLongerVisible", observation, restored: false)
            return
        }
        state.failure = reason
        state.failureObservation = observation
        if !sameSize(visible.size, state.request.placement.sourceFrame.size) {
            await access.resize(state.request.id, state.request.placement.sourceFrame.size)
            begin(&state, .restoringSize, now: now(), timeout: 2)
        } else {
            await access.position(state.request.id, state.request.placement.sourceFrame.origin)
            begin(&state, .restoringPosition, now: now(), timeout: 1)
        }
    }

    private static func advance(_ state: inout State, access: any WindowTransferAccess, now: @MainActor () -> TimeInterval) async {
        let request = state.request
        let desired = request.placement.requestedFrame
        // Same-app requests and later app batches may wait behind slow setters.
        // Their first write must not trust the snapshot from the start of a pass.
        guard access.configurationIsCurrent() else {
            finish(&state, .skipped, "displayConfigurationChanged", nil)
            return
        }
        let observation = await access.observe(request.id, beforeFirstWrite: state.stage == .ready)
        // Observation may suspend or perform blocking AX hit validation. Recheck
        // topology after it returns, before issuing any queued write.
        guard access.configurationIsCurrent() else {
            finish(&state, .skipped, "displayConfigurationChanged", observation)
            return
        }
        if observation?.minimized == true {
            finish(&state, .skipped, "windowMinimized", observation)
            return
        }
        let visible = observation?.visible
        state.samples += 1
        switch state.stage {
        case .ready:
            guard observation?.associationVerified != false else {
                finish(&state, .skipped, "windowAssociationChanged", observation)
                return
            }
            // The adapter already established an unambiguous AX/CG association.
            // Revalidate the same live CG ID before writing, without another AX
            // geometry query that can stall a background app's event processing.
            guard let visible, framesMatch(visible, request.placement.sourceFrame) else {
                finish(&state, .skipped, "windowChanged", observation)
                return
            }
            // Every write has its own settling phase. AppKit can acknowledge a
            // resize before animating it; an immediate position write can cancel
            // that resize and restore the old dimensions, even with success codes.
            let tooLarge = visible.width > request.placement.targetArea.width || visible.height > request.placement.targetArea.height
            if tooLarge && !sameSize(visible.size, desired.size) {
                await access.resize(request.id, desired.size)
                begin(&state, .shrinking, now: now(), timeout: 2)
            } else {
                await move(&state, access: access, now: now)
            }
        case .shrinking, .resizing:
            if let visible, sizeSettled(&state, visible, desired: desired.size, now: now()) {
                if state.stage == .shrinking { await move(&state, access: access, now: now) }
                else { await place(&state, frame: visible, access: access, now: now) }
            } else if now() >= state.deadline && state.samples >= 12 {
                finish(&state, .failed, "resizeDidNotSettle", observation, restored: false)
            }
        case .arriving:
            if let visible, onTarget(visible, request) {
                if settled(&state, visible, now: now()) {
                    if !sameSize(visible.size, desired.size) {
                        await access.resize(request.id, desired.size)
                        begin(&state, .resizing, now: now(), timeout: 2)
                    } else { await place(&state, frame: visible, access: access, now: now) }
                } else if now() >= state.deadline && state.samples >= 12 {
                    finish(&state, .constrained, "geometryAdjustedDuringTransfer", observation)
                }
            } else if let visible, !state.positionRetried,
                      settled(&state, visible, now: now()), now() - state.lastWrite >= 0.6 {
                // A background app can acknowledge or time out without applying
                // the first position request. Retry once after visible motion
                // has stopped; no resize is in flight at this point.
                state.positionRetried = true
                await move(&state, access: access, now: now)
            } else if now() >= state.deadline {
                await restore(&state, access: access, reason: "destinationNotVerified", observation: observation, now: now)
            }
        case .settling:
            guard let visible, onTarget(visible, request) else {
                if now() >= state.deadline {
                    await restore(&state, access: access, reason: "destinationNotVerified", observation: observation, now: now)
                }
                return
            }
            let stable = settled(&state, visible, now: now())
            if stable || (now() >= state.deadline && state.samples >= 12) {
                let fits = !request.placement.keepInside || request.placement.fits(visible)
                let exact = framesMatch(visible, desired, tolerance: 2)
                finish(&state, exact ? .moved : .constrained,
                       !fits ? "cannotFitDestination" : (exact ? "verified" : "geometryConstrained"), observation)
            }
        case .restoringSize:
            if let visible, sizeSettled(&state, visible, desired: request.placement.sourceFrame.size, now: now()) {
                await access.position(request.id, request.placement.sourceFrame.origin)
                begin(&state, .restoringPosition, now: now(), timeout: 1)
            } else if now() >= state.deadline && state.samples >= 12 {
                finish(&state, .failed, state.failure, state.failureObservation, restored: false)
            }
        case .restoringPosition:
            if let visible, settled(&state, visible, now: now()), framesMatch(visible, request.placement.sourceFrame) {
                finish(&state, .failed, state.failure, state.failureObservation, restored: true)
            } else if now() >= state.deadline && state.samples >= 12 {
                finish(&state, .failed, state.failure, state.failureObservation, restored: false)
            }
        }
    }
}
