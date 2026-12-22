import ApplicationServices
import Foundation

/// Listens to key presses. It can't change or block them.
final class Counter {
    private let marker: String
    private let raycast: pid_t
    private let store: Store
    private let rules: PressRules
    private let runLoop = CFRunLoopGetCurrent()
    private var tap: CFMachPort?
    private var seconds = 0
    private var lastEventAt = 0

    /// - Parameters:
    ///   - marker: A file that exists while counting is switched on.
    ///   - raycast: The Raycast app. The counter ends when Raycast does.
    init(database: String, marker: String, raycast: pid_t) throws {
        self.marker = marker
        self.raycast = raycast
        let store = try Store(path: database)
        self.store = store
        rules = PressRules { store.add($0) }
    }

    func run(whenListening: () -> Void) throws {
        try listen()
        let timer = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.everySecond() }
        RunLoop.current.add(timer, forMode: .common)
        let sources = stopSources()
        whenListening()

        CFRunLoopRun()

        timer.invalidate()
        sources.forEach { $0.cancel() }
        rules.tick(at: Self.now() + PressRules.gap + 1)
        store.save()
    }

    private func listen() throws {
        let types: [CGEventType] = [.keyDown, .keyUp, .flagsChanged]
        let callback: CGEventTapCallBack = { _, type, event, counter in
            if let counter {
                Unmanaged<Counter>.fromOpaque(counter).takeUnretainedValue().received(event, type)
            }
            return Unmanaged.passUnretained(event)
        }
        let newTap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .listenOnly,
            eventsOfInterest: types.reduce(CGEventMask(0)) { $0 | (CGEventMask(1) << $1.rawValue) },
            callback: callback,
            userInfo: Unmanaged.passUnretained(self).toOpaque()
        )
        guard let newTap, let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, newTap, 0) else {
            throw CounterError("macOS didn't let the counter listen for keys")
        }
        tap = newTap
        CFRunLoopAddSource(runLoop, source, .commonModes)
    }

    private func received(_ event: CGEvent, _ type: CGEventType) {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return
        }
        // Keys sent by apps, such as dictation pasting its text, aren't the person typing.
        guard event.getIntegerValueField(.eventSourceUnixProcessID) == 0 else { return }

        let time = Self.now()
        lastEventAt = time
        let keyCode = Int(event.getIntegerValueField(.keyboardEventKeycode))
        let flags = event.flags.rawValue
        switch type {
        case .keyDown:
            let isRepeat = event.getIntegerValueField(.keyboardEventAutorepeat) != 0
            rules.keyDown(at: time, keyCode: keyCode, flags: flags, isRepeat: isRepeat)
        case .keyUp:
            rules.keyUp(at: time, keyCode: keyCode)
        case .flagsChanged:
            rules.modifierChanged(at: time, keyCode: keyCode, flags: flags)
        default:
            break
        }
    }

    private func everySecond() {
        let time = Self.now()
        rules.tick(at: time)
        seconds += 1
        // Save as soon as the person pauses, so that the numbers in Raycast are up to date.
        if time - lastEventAt >= 1000 || seconds % 30 == 0 { store.save() }
        let isSwitchedOff = access(marker, F_OK) != 0
        let isUninstalled = access(CommandLine.arguments[0], F_OK) != 0
        let raycastHasQuit = kill(raycast, 0) != 0
        if isSwitchedOff || isUninstalled || raycastHasQuit { CFRunLoopStop(runLoop) }
    }

    /// Ends the run loop as soon as Raycast quits, or when asked to.
    private func stopSources() -> [DispatchSourceProtocol] {
        let queue = DispatchQueue.global()
        let loop = runLoop
        let quit = DispatchSource.makeProcessSource(identifier: raycast, eventMask: .exit, queue: queue)
        quit.setEventHandler { CFRunLoopStop(loop) }
        quit.resume()
        signal(SIGTERM, SIG_IGN) // handled below, so that the last presses are saved
        let terminate = DispatchSource.makeSignalSource(signal: SIGTERM, queue: queue)
        terminate.setEventHandler { CFRunLoopStop(loop) }
        terminate.resume()
        return [quit, terminate]
    }

    private static func now() -> Int {
        Int(DispatchTime.now().uptimeNanoseconds / 1_000_000)
    }
}

/// Asks macOS to deny this process all networking. That can't be undone while it runs.
func blockNetwork() throws {
    typealias SandboxInit = @convention(c) (
        UnsafePointer<CChar>, UInt64, UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?
    ) -> Int32
    // Not visible to Swift as a header, so look them up in the system library. The profile is declared
    // as `const char kSBXProfileNoNetwork[]`, an array, so its address is the name itself.
    guard
        let system = dlopen(nil, RTLD_NOW),
        let function = dlsym(system, "sandbox_init"),
        let profile = dlsym(system, "kSBXProfileNoNetwork")
    else {
        throw CounterError("Networking couldn't be blocked, so nothing is counted")
    }
    let sandboxInit = unsafeBitCast(function, to: SandboxInit.self)
    let namedProfile: UInt64 = 1 // SANDBOX_NAMED
    var reason: UnsafeMutablePointer<CChar>?
    guard sandboxInit(profile.assumingMemoryBound(to: CChar.self), namedProfile, &reason) == 0 else {
        throw CounterError("macOS wouldn't block networking, so nothing is counted")
    }
}
