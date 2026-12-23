import CoreBluetooth
import Foundation
import IOBluetooth
import RaycastSwiftMacros

// Sony's control protocol, ported from https://github.com/aecca/sound-connect (MIT).
// Each call opens the headphones' control channel, does its work and closes it.

struct Headphones: Codable {
    var battery: Int
    var charging: Bool
    var codec: String
    /// "nc", "ambient" or "off"
    var mode: String
    var level: Int
    var voice: Bool
    var chat: Bool
    var dsee: Bool
    var preset: String
    /// Clear Bass, 400 Hz, 1 kHz, 2.5 kHz, 6.3 kHz, 16 kHz
    var eq: [Int]
}

struct Change: Codable {
    var mode: String?
    var level: Int?
    var voice: Bool?
    var chat: Bool?
    var dsee: Bool?
    var preset: String?
    var eq: [Int]?
}

struct Failure: LocalizedError, CustomStringConvertible {
    let description: String
    var errorDescription: String? { description }
    init(_ message: String) { description = message }
}

private let presets: [(String, UInt8)] = [
    ("off", 0x00), ("bright", 0x10), ("excited", 0x11), ("mellow", 0x12), ("relaxed", 0x13), ("vocal", 0x14),
    ("treble", 0x15), ("bass", 0x16), ("speech", 0x17), ("manual", 0xa0), ("custom1", 0xa1), ("custom2", 0xa2),
]

@raycast func readHeadphones() throws -> Headphones {
    let link = try connect()
    defer { link.close() }
    return try read(link)
}

@raycast func changeHeadphones(change: Change) throws -> Headphones {
    try check(change)
    let link = try connect()
    defer { link.close() }
    try apply(change, link)
    RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2))
    return try read(link)
}

/// Switches between Noise Cancelling and Ambient Sound over one connection.
@raycast func toggleNoiseCancelling() throws -> String {
    let link = try connect()
    defer { link.close() }
    let target = try currentMode(link) == "nc" ? "ambient" : "nc"
    try apply(Change(mode: target), link)
    RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2))
    // Report what the headphones say, not what was asked for.
    guard try currentMode(link) == target else { throw Failure("The headphones did not switch") }
    return target
}

private func currentMode(_ link: Link) throws -> String {
    guard let noise = link.get(0x66, 0x17, count: 7), noise.count == 7 else { throw Failure("Could not read noise control") }
    return modeName(noise)
}

private func modeName(_ noise: [UInt8]) -> String {
    noise[3] == 0 ? "off" : noise[4] == 1 ? "ambient" : "nc"
}

/// Everything is checked before anything is sent.
private func check(_ change: Change) throws {
    if let mode = change.mode, !["nc", "ambient", "off"].contains(mode) { throw Failure("Unknown mode \(mode)") }
    if let level = change.level, !(1...20).contains(level) { throw Failure("The ambient level goes from 1 to 20") }
    if let preset = change.preset, !presets.contains(where: { $0.0 == preset }) { throw Failure("Unknown preset \(preset)") }
    if let eq = change.eq, eq.count != 6 || !eq.allSatisfy({ (-10...10).contains($0) }) {
        throw Failure("Each equalizer band goes from -10 to 10")
    }
}

/// The headphones refuse a second control connection while one is open, and
/// Raycast can run two calls at once, so calls take turns. The lock goes away
/// with the process.
private func waitForTurn() throws {
    let path = FileManager.default.temporaryDirectory.appendingPathComponent("xm5-control.lock").path
    let file = open(path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
    guard file >= 0 else { return }
    let limit = Date(timeIntervalSinceNow: 20)
    while flock(file, LOCK_EX | LOCK_NB) != 0 {
        if Date() >= limit { throw Failure("The headphones are busy. Try again in a moment.") }
        usleep(50_000)
    }
}

private func connect() throws -> Link {
    if CBManager.authorization == .notDetermined {
        // The first run makes macOS ask, so wait for the answer.
        let manager = CBCentralManager(delegate: nil, queue: nil)
        let limit = Date(timeIntervalSinceNow: 60)
        while CBManager.authorization == .notDetermined, Date() < limit {
            RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.1))
        }
        _ = manager
    }
    guard CBManager.authorization == .allowedAlways else {
        throw Failure("Allow Raycast in System Settings > Privacy & Security > Bluetooth")
    }
    try waitForTurn()
    let devices = (IOBluetoothDevice.pairedDevices() as? [IOBluetoothDevice]) ?? []
    guard let device = devices.first(where: { $0.isConnected() && ($0.name ?? "").contains("WH-1000XM5") }) else {
        throw Failure("WH-1000XM5 is not connected to this Mac")
    }
    var uuid = UUID(uuidString: "956C7B26-D49A-4BA8-B03F-B17D393CB6E2")!.uuid
    let service = withUnsafeBytes(of: &uuid) { IOBluetoothSDPUUID(bytes: $0.baseAddress, length: 16) }
    if device.getServiceRecord(for: service) == nil {
        device.performSDPQuery(nil)
        let limit = Date(timeIntervalSinceNow: 4)
        while device.getServiceRecord(for: service) == nil, Date() < limit {
            RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.05))
        }
    }
    var channelID: BluetoothRFCOMMChannelID = 0
    guard let record = device.getServiceRecord(for: service), record.getRFCOMMChannelID(&channelID) == kIOReturnSuccess
    else { throw Failure("The headphones' control service was not found") }

    // Another app may hold the channel for a moment, so try again before giving up.
    var opened: Link?
    for attempt in 0..<3 where opened == nil {
        if attempt > 0 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5)) }
        let link = Link()
        var channel: IOBluetoothRFCOMMChannel?
        let status = device.openRFCOMMChannelAsync(&channel, withChannelID: channelID, delegate: link)
        link.channel = channel
        if status == kIOReturnSuccess, link.wait(4, until: { link.opened != nil }), link.opened == kIOReturnSuccess {
            opened = link
        } else {
            link.close()
        }
    }
    guard let link = opened else { throw Failure("Could not open the headphones' control channel") }
    guard link.ask([0x00, 0x00], { !$0.isEmpty && $0[0] == 0x01 }) != nil else {
        link.close()
        throw Failure("The headphones did not answer")
    }
    return link
}

private func apply(_ change: Change, _ link: Link) throws {
    if change.mode != nil || change.level != nil || change.voice != nil {
        // Noise control goes out as a whole, so start from the current state.
        guard var n = link.get(0x66, 0x17, count: 7), n.count == 7 else { throw Failure("Could not read noise control") }
        n[0] = 0x68
        n[2] = 0x01
        if let mode = change.mode {
            n[3] = mode == "off" ? 0 : 1
            n[4] = mode == "ambient" ? 1 : 0
        }
        if let voice = change.voice { n[5] = voice ? 1 : 0 }
        if let level = change.level { n[6] = UInt8(level) }
        n[6] = min(max(n[6], 1), 20)
        try send(n, link)
    }
    if let chat = change.chat { try send([0xf8, 0x0c, chat ? 0 : 1, 0x01], link) }
    if let dsee = change.dsee { try send([0xe8, 0x01, dsee ? 1 : 0], link) }
    if let preset = change.preset { try send([0x58, 0x00, presets.first { $0.0 == preset }!.1, 0x00], link) }
    if let eq = change.eq { try send([0x58, 0x00, 0xa0, 0x06] + eq.map { UInt8($0 + 10) }, link) }
}

private func send(_ payload: [UInt8], _ link: Link) throws {
    if link.ask(payload) == nil { throw Failure("The headphones did not accept the change") }
}

private func read(_ link: Link) throws -> Headphones {
    guard let battery = link.get(0x22, 0x00, count: 4),
        let codec = link.get(0x12, 0x02, count: 3),
        let noise = link.get(0x66, 0x17, count: 7), noise.count == 7,
        let chat = link.get(0xf6, 0x0c, count: 3),
        let dsee = link.get(0xe6, 0x01, count: 3),
        let eq = link.get(0x56, 0x00, count: 10), eq[3] == 6
    else { throw Failure("Could not read the headphones' settings") }
    return Headphones(
        battery: Int(battery[2]), charging: battery[3] == 1,
        codec: [0x01: "SBC", 0x02: "AAC", 0x10: "LDAC"][codec[2]] ?? "Unknown codec",
        mode: modeName(noise), level: Int(noise[6]), voice: noise[5] == 1,
        chat: chat[2] == 0, dsee: dsee[2] == 1,
        preset: presets.first { $0.1 == eq[2] }?.0 ?? "unknown", eq: eq[4..<10].map { Int(min($0, 20)) - 10 })
}

private final class Link: NSObject, IOBluetoothRFCOMMChannelDelegate {
    var channel: IOBluetoothRFCOMMChannel?
    var opened: IOReturn?
    var closed = false
    private var buffer: [UInt8] = []
    private var seq: UInt8 = 0
    private var acked = false
    private var replies: [[UInt8]] = []

    func rfcommChannelOpenComplete(_ c: IOBluetoothRFCOMMChannel!, status error: IOReturn) { opened = error }
    func rfcommChannelClosed(_ c: IOBluetoothRFCOMMChannel!) { closed = true }
    func rfcommChannelData(_ c: IOBluetoothRFCOMMChannel!, data: UnsafeMutableRawPointer!, length: Int) {
        buffer += UnsafeRawBufferPointer(start: data, count: length)
        while let end = buffer.firstIndex(of: 0x3c) {
            let frame = Array(buffer[..<end])
            buffer.removeSubrange(...end)
            guard let start = frame.lastIndex(of: 0x3e) else { continue }
            receive(Array(frame[(start + 1)...]))
        }
    }

    private func receive(_ escaped: [UInt8]) {
        var b: [UInt8] = []
        var i = 0
        while i < escaped.count {
            if escaped[i] == 0x3d {
                i += 1
                guard i < escaped.count else { return }
                b.append(escaped[i] | 0x10)
            } else {
                b.append(escaped[i])
            }
            i += 1
        }
        guard b.count >= 7, let sum = b.popLast(), b.reduce(0, &+) == sum else { return }
        if b[0] == 0x01 {
            // An ACK carries the other sequence number. Anything else is a late one for an earlier request.
            guard b[1] == 1 &- seq else { return }
            seq = b[1]
            acked = true
        } else {
            write(kind: 0x01, seq: 1 &- b[1], [])
            if b[0] == 0x0c { replies.append(Array(b[6...])) }
        }
    }

    private func write(kind: UInt8, seq: UInt8, _ payload: [UInt8]) {
        var body = [kind, seq, 0, 0, 0, UInt8(payload.count)] + payload
        body.append(body.reduce(0, &+))
        var out: [UInt8] = [0x3e]
        for b in body { out += (0x3c...0x3e).contains(b) ? [0x3d, b & 0xef] : [b] }
        out.append(0x3c)
        _ = channel?.writeSync(&out, length: UInt16(out.count))
    }

    func wait(_ seconds: Double, until done: () -> Bool) -> Bool {
        let limit = Date(timeIntervalSinceNow: seconds)
        while !done() {
            if closed || Date() >= limit { return done() }
            RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.02))
        }
        return true
    }

    /// Sends a request and waits for its ACK, and for the reply `match` accepts.
    func ask(_ payload: [UInt8], _ match: (([UInt8]) -> Bool)? = nil) -> [UInt8]? {
        for _ in 0..<2 {
            acked = false
            replies = []
            write(kind: 0x0c, seq: seq, payload)
            guard wait(1, until: { acked }) else { continue }
            guard let match else { return [] }
            if wait(1, until: { replies.contains(where: match) }) { return replies.last(where: match) }
        }
        return nil
    }

    func get(_ opcode: UInt8, _ type: UInt8, count: Int) -> [UInt8]? {
        ask([opcode, type]) { $0.count >= count && $0[0] == opcode + 1 && $0[1] == type }
    }

    func close() {
        channel?.setDelegate(nil)
        channel?.close()
        // Let the close reach the headphones before the process ends.
        RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.15))
    }
}
