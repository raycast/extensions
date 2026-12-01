import Foundation
import CoreGraphics

@MainActor private final class FakeDesktop: WindowTransferAccess {
    var time: TimeInterval = 0
    var frames: [UInt32: CGRect] = [:]
    var visible: [UInt32: CGRect] = [:]
    var minimized: Set<UInt32> = []
    var associationVerified = true
    var queryDelay = false
    var groups: [UInt32: Int32] = [:]
    var activeGroups: Set<Int32> = []
    var peakConcurrency = 0
    var observationCost: TimeInterval = 0
    var current = true
    var emulateAnimationCancellation = false
    var cancelledAnimations = 0
    var ignoredPositionsRemaining = 0
    var positionTransform: (CGPoint) -> CGPoint = { $0 }
    var refusePosition = false
    var freezeVisible = false
    var visualDelay: TimeInterval = 0
    var pending: [UInt32: (TimeInterval, CGRect)] = [:]
    var acceptedSize: (UInt32, CGSize, CGRect) -> CGSize = { _, size, _ in size }
    var writes: [(UInt32, String)] = []

    func configurationIsCurrent() -> Bool { current }
    private func waitForReply(_ id: UInt32) async {
        guard queryDelay else { return }
        let group = groups[id] ?? 0
        precondition(activeGroups.insert(group).inserted, "Concurrent access within one app")
        peakConcurrency = max(peakConcurrency, activeGroups.count)
        try? await Task.sleep(for: .milliseconds(2))
        activeGroups.remove(group)
    }
    func observe(_ id: UInt32) async -> WindowObservation? {
        time += observationCost
        if let (due, frame) = pending[id], time >= due {
            visible[id] = frame
            pending[id] = nil
        }
        guard frames[id] != nil else { return nil }
        return WindowObservation(visible: visible[id], minimized: minimized.contains(id), associationVerified: associationVerified)
    }
    func publish(_ id: UInt32) {
        guard !freezeVisible, let frame = frames[id] else { return }
        if visualDelay == 0 { visible[id] = frame }
        else { pending[id] = (time + visualDelay, frame) }
    }
    func position(_ id: UInt32, _ point: CGPoint) async -> Bool {
        await waitForReply(id)
        writes.append((id, "position"))
        if ignoredPositionsRemaining > 0 { ignoredPositionsRemaining -= 1; return true }
        guard !refusePosition, var frame = frames[id] else { return false }
        if emulateAnimationCancellation, pending[id] != nil, let presentation = visible[id] {
            frame = presentation
            cancelledAnimations += 1
        }
        frame.origin = positionTransform(point)
        frames[id] = frame
        publish(id)
        return true
    }
    func resize(_ id: UInt32, _ size: CGSize) async -> Bool {
        await waitForReply(id)
        writes.append((id, "size"))
        guard var frame = frames[id] else { return false }
        if emulateAnimationCancellation, pending[id] != nil, let presentation = visible[id] {
            frame = presentation
            cancelledAnimations += 1
        }
        frame.size = acceptedSize(id, size, frame)
        frames[id] = frame
        publish(id)
        return true
    }
}

@main struct TransferTests {
    @MainActor static func main() async {
        let source = CGRect(x: -1000, y: 25, width: 1000, height: 800)
        let target = CGRect(x: 0, y: 30, width: 500, height: 400)
        func placement(_ frame: CGRect, scale: Bool = false) -> WindowPlacement {
            WindowPlacement(sourceFrame: frame, sourceArea: source, targetArea: target,
                            scaleSize: scale, keepInside: true, relativePosition: true)
        }
        func request(_ id: UInt32, _ plan: WindowPlacement) -> WindowTransferRequest {
            WindowTransferRequest(id: id, app: "Test App", placement: plan, targetBounds: target,
                                  allDisplays: [source, target])
        }
        func run(_ requests: [WindowTransferRequest], desktop: FakeDesktop,
                 afterFirst: (() -> Void)? = nil) async -> [WindowTransferResult] {
            for item in requests {
                desktop.frames[item.id] = item.placement.sourceFrame
                desktop.visible[item.id] = item.placement.sourceFrame
            }
            var session = WindowTransferSession(requests)
            for step in 0..<200 {
                await session.advance(using: desktop, now: { desktop.time })
                if step == 0 { afterFirst?() }
                if session.isComplete { return session.results }
                desktop.time += 0.02
            }
            preconditionFailure("Transfer did not finish within bounded simulated time")
        }
        func pass(_ name: String) { print("PASS: \(name)") }

        let maximized = placement(source)
        precondition(maximized.requestedFrame == target)
        let maxDesktop = FakeDesktop()
        let maxResult = await run([request(1, maximized)], desktop: maxDesktop)[0]
        precondition(maxResult.outcome == .moved && maxDesktop.frames[1] == target)
        pass("maximized window fills destination work area without size scaling preference")

        let horizontal = placement(CGRect(x: -700, y: 125, width: 400, height: 200))
        precondition(horizontal.centeredX && !horizontal.centeredY)
        precondition(horizontal.requestedFrame == CGRect(x: 50, y: 80, width: 400, height: 200))
        let vertical = placement(CGRect(x: -900, y: 325, width: 400, height: 200))
        precondition(!vertical.centeredX && vertical.centeredY)
        precondition(vertical.requestedFrame == CGRect(x: 50, y: 130, width: 400, height: 200))
        pass("horizontal and vertical centering are preserved independently")

        let oversized = placement(CGRect(x: -950, y: 75, width: 900, height: 700))
        precondition(oversized.fits(oversized.requestedFrame) && oversized.requestedFrame.size == target.size)
        pass("ordinary oversized window shrinks to fit every destination edge")

        let bothCentered = placement(CGRect(x: -700, y: 275, width: 400, height: 300), scale: true)
        let minimumSize = FakeDesktop()
        minimumSize.acceptedSize = { _, size, _ in CGSize(width: max(320, size.width), height: max(200, size.height)) }
        let constrained = await run([request(1, bothCentered)], desktop: minimumSize)[0]
        precondition(constrained.outcome == .constrained)
        precondition(minimumSize.frames[1] == CGRect(x: 90, y: 130, width: 320, height: 200))
        pass("accepted minimum size is centered using actual dimensions")

        let hDesktop = FakeDesktop()
        hDesktop.acceptedSize = minimumSize.acceptedSize
        let hResult = await run([request(1, placement(horizontal.sourceFrame, scale: true))], desktop: hDesktop)[0]
        precondition(hResult.outcome == .constrained)
        precondition(hDesktop.frames[1] == CGRect(x: 90, y: 80, width: 320, height: 200))
        pass("constrained horizontal centering does not introduce vertical centering")

        let cannotFit = FakeDesktop()
        cannotFit.acceptedSize = { _, size, _ in CGSize(width: max(600, size.width), height: size.height) }
        let tooWideSource = placement(CGRect(x: -900, y: 125, width: 650, height: 300))
        let failed = await run([request(1, tooWideSource)], desktop: cannotFit)[0]
        precondition(failed.outcome == .constrained && failed.reason == "cannotFitDestination" && failed.rollbackVerified == nil)
        precondition(cannotFit.frames[1]!.minX >= target.minX)
        pass("unshrinkable app window reports containment refusal without bouncing back")

        let delayed = FakeDesktop()
        delayed.visualDelay = 0.12
        let delayedResult = await run([request(1, horizontal)], desktop: delayed)[0]
        precondition(delayedResult.outcome == .moved && delayed.time >= 0.12)
        pass("success waits for delayed WindowServer readback")

        let disagrees = FakeDesktop()
        disagrees.freezeVisible = true
        let disagreement = await run([request(1, horizontal)], desktop: disagrees)[0]
        precondition(disagreement.outcome == .failed && disagreement.rollbackVerified == true)
        pass("AX-only movement never counts as success")

        let ignoredFirst = FakeDesktop()
        ignoredFirst.ignoredPositionsRemaining = 1
        let retriedPosition = await run([request(1, horizontal)], desktop: ignoredFirst)[0]
        precondition(retriedPosition.outcome == .moved)
        precondition(ignoredFirst.writes.filter { $0.1 == "position" }.count == 2)
        pass("acknowledged but ineffective position request is retried once after settling")

        let spanningTie = FakeDesktop()
        spanningTie.positionTransform = { point in point.x >= 0 ? CGPoint(x: -200, y: point.y) : point }
        let tieResult = await run([request(1, horizontal)], desktop: spanningTie)[0]
        precondition(tieResult.outcome == .failed && tieResult.rollbackVerified == true)
        pass("an equal split between displays does not count as destination arrival")

        let refused = FakeDesktop()
        refused.refusePosition = true
        let refusedResult = await run([request(1, horizontal)], desktop: refused)[0]
        precondition(refusedResult.outcome == .failed && refusedResult.rollbackVerified == true)
        pass("rejected position request produces a verified failure")

        let changed = FakeDesktop()
        let changedResult = await run([request(1, horizontal)], desktop: changed) {
            changed.frames[1] = nil
            changed.visible[1] = nil
        }[0]
        precondition(changedResult.outcome == .failed && changedResult.rollbackVerified == false)
        precondition(changed.writes.filter { $0.1 == "position" }.count == 1)
        pass("unreadable window reports uncertainty without a corrective bounce")

        let associationChanged = FakeDesktop()
        associationChanged.associationVerified = false
        let identityResult = await run([request(1, horizontal)], desktop: associationChanged)[0]
        precondition(identityResult.outcome == .skipped && identityResult.reason == "windowAssociationChanged" && associationChanged.writes.isEmpty)
        pass("an invalidated exposed-window association receives no mutations")

        let minimized = FakeDesktop()
        minimized.minimized.insert(1)
        let minResult = await run([request(1, horizontal)], desktop: minimized)[0]
        precondition(minResult.outcome == .skipped && minimized.writes.isEmpty)
        pass("minimized window receives no mutations")

        let hotplug = FakeDesktop()
        var writesBeforeChange = 0
        let hotplugResult = await run([request(1, horizontal)], desktop: hotplug) {
            hotplug.current = false
            writesBeforeChange = hotplug.writes.count
        }[0]
        precondition(hotplugResult.reason == "displayConfigurationChanged" && hotplug.writes.count == writesBeforeChange)
        pass("display change stops further writes")

        let many = FakeDesktop()
        let manyResults = await run((1...35).map { request(UInt32($0), horizontal) }, desktop: many)
        precondition(manyResults.count == 35 && manyResults.allSatisfy { $0.outcome == .moved })
        precondition(many.time < 0.3)
        pass("35 transfers share polling and do not depend on AX reads after movement")

        let slowQueries = FakeDesktop()
        slowQueries.observationCost = 0.03
        let slowResults = await run((1...35).map { request(UInt32($0), horizontal) }, desktop: slowQueries)
        precondition(slowResults.allSatisfy { $0.outcome == .moved })
        pass("slow queries for other windows cannot turn verified transfers into failures")

        let concurrent = FakeDesktop()
        concurrent.queryDelay = true
        let groupedRequests = (1...12).map { id in
            var item = request(UInt32(id), horizontal)
            item.group = Int32((id - 1) / 2)
            concurrent.groups[item.id] = item.group
            return item
        }
        let concurrentResults = await run(groupedRequests, desktop: concurrent)
        precondition(concurrentResults.allSatisfy { $0.outcome == .moved })
        precondition(concurrent.peakConcurrency == 4)
        pass("four apps may answer concurrently while same-app requests stay serialized")

        let acknowledgementOnly = FakeDesktop()
        acknowledgementOnly.emulateAnimationCancellation = true
        acknowledgementOnly.visualDelay = 0.12
        acknowledgementOnly.frames[1] = source
        acknowledgementOnly.visible[1] = source
        _ = await acknowledgementOnly.resize(1, target.size)
        _ = await acknowledgementOnly.position(1, target.origin)
        precondition(acknowledgementOnly.cancelledAnimations == 1 && acknowledgementOnly.frames[1]!.size == source.size)
        pass("immediate position write can cancel an acknowledged resize")

        let animated = FakeDesktop()
        animated.emulateAnimationCancellation = true
        animated.visualDelay = 0.12
        let animatedResult = await run([request(1, maximized)], desktop: animated)[0]
        precondition(animatedResult.outcome == .moved && animated.frames[1] == target && animated.cancelledAnimations == 0)
        pass("transfer waits for visible move and resize completion before the next write")

        let destinationOnly = FakeDesktop()
        destinationOnly.acceptedSize = { _, size, frame in frame.minX < 0 ? frame.size : size }
        let retried = await run([request(1, bothCentered)], desktop: destinationOnly)[0]
        precondition(retried.outcome == .moved && destinationOnly.frames[1] == bothCentered.requestedFrame)
        pass("ineffective pre-transition resize is retried once on destination")
    }
}
