// Temperature sensors for the System Monitor widget.
// HID sensors use the private IOHIDEventSystemClient API, SMC sensors the AppleSMC user client.
// Both are read-only and need no special privileges.
import Foundation
import IOKit
import RaycastSwiftMacros

struct HidReading: Encodable {
    let name: String
    let value: Double
}

struct SmcReading: Encodable {
    let key: String
    let value: Double
}

struct Readings: Encodable {
    let hid: [HidReading]
    let smc: [SmcReading]
}

@raycast func readTemperatures() -> Readings {
    Readings(hid: readHid(), smc: readSmc())
}

private func rounded(_ value: Double) -> Double { (value * 10).rounded() / 10 }

// MARK: - HID

@_silgen_name("IOHIDEventSystemClientCreate")
private func IOHIDEventSystemClientCreate(_ allocator: CFAllocator?) -> Unmanaged<CFTypeRef>?
@_silgen_name("IOHIDEventSystemClientSetMatching")
private func IOHIDEventSystemClientSetMatching(_ client: CFTypeRef, _ matching: CFDictionary) -> Int32
@_silgen_name("IOHIDEventSystemClientCopyServices")
private func IOHIDEventSystemClientCopyServices(_ client: CFTypeRef) -> Unmanaged<CFArray>?
@_silgen_name("IOHIDServiceClientCopyProperty")
private func IOHIDServiceClientCopyProperty(_ service: CFTypeRef, _ key: CFString) -> Unmanaged<CFTypeRef>?
@_silgen_name("IOHIDServiceClientCopyEvent")
private func IOHIDServiceClientCopyEvent(_ service: CFTypeRef, _ type: Int64, _ options: Int32, _ timestamp: Int64) -> Unmanaged<CFTypeRef>?
@_silgen_name("IOHIDEventGetFloatValue")
private func IOHIDEventGetFloatValue(_ event: CFTypeRef, _ field: Int32) -> Double

private func readHid() -> [HidReading] {
    let temperatureEventType: Int64 = 15
    let temperatureField = Int32(temperatureEventType << 16)

    guard let client = IOHIDEventSystemClientCreate(kCFAllocatorDefault)?.takeRetainedValue() else { return [] }
    let matching: [String: Any] = ["PrimaryUsagePage": 0xff00, "PrimaryUsage": 5]
    _ = IOHIDEventSystemClientSetMatching(client, matching as CFDictionary)
    guard let services = IOHIDEventSystemClientCopyServices(client)?.takeRetainedValue() else { return [] }

    var result: [HidReading] = []
    for i in 0..<CFArrayGetCount(services) {
        let service = unsafeBitCast(CFArrayGetValueAtIndex(services, i), to: CFTypeRef.self)
        guard
            let name = IOHIDServiceClientCopyProperty(service, "Product" as CFString)?.takeRetainedValue() as? String,
            let event = IOHIDServiceClientCopyEvent(service, temperatureEventType, 0, 0)?.takeRetainedValue()
        else { continue }
        let value = IOHIDEventGetFloatValue(event, temperatureField)
        // Disconnected sensors report absurd values.
        guard value.isFinite, value > -40, value < 150 else { continue }
        result.append(HidReading(name: name, value: rounded(value)))
    }
    return result
}

// MARK: - SMC

private struct SMCKeyData {
    typealias Bytes = (UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8,
                       UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8,
                       UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8, UInt8)
    struct Vers { var major: UInt8 = 0, minor: UInt8 = 0, build: UInt8 = 0, reserved: UInt8 = 0, release: UInt16 = 0 }
    struct PLimit { var version: UInt16 = 0, length: UInt16 = 0, cpu: UInt32 = 0, gpu: UInt32 = 0, mem: UInt32 = 0 }
    struct KeyInfo { var dataSize: UInt32 = 0, dataType: UInt32 = 0, dataAttributes: UInt8 = 0 }

    var key: UInt32 = 0
    var vers = Vers()
    var pLimitData = PLimit()
    var keyInfo = KeyInfo()
    var padding: UInt16 = 0
    var result: UInt8 = 0
    var status: UInt8 = 0
    var data8: UInt8 = 0
    var data32: UInt32 = 0
    var bytes: Bytes = (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
}

private func fourCC(_ s: String) -> UInt32 { s.utf8.reduce(0) { ($0 << 8) | UInt32($1) } }

private func string(_ v: UInt32) -> String {
    String(decoding: [UInt8(v >> 24), UInt8((v >> 16) & 0xff), UInt8((v >> 8) & 0xff), UInt8(v & 0xff)], as: UTF8.self)
}

private func smcCall(_ conn: io_connect_t, _ input: inout SMCKeyData, _ output: inout SMCKeyData) -> Bool {
    let size = MemoryLayout<SMCKeyData>.stride
    var outSize = size
    // Selector 2 is kSMCHandleYPCEvent.
    return IOConnectCallStructMethod(conn, 2, &input, size, &output, &outSize) == kIOReturnSuccess && output.result == 0
}

private func smcKeyInfo(_ conn: io_connect_t, _ key: UInt32) -> SMCKeyData.KeyInfo? {
    var input = SMCKeyData(), output = SMCKeyData()
    input.key = key
    input.data8 = 9 // read key info
    return smcCall(conn, &input, &output) ? output.keyInfo : nil
}

private func smcBytes(_ conn: io_connect_t, _ key: UInt32, _ info: SMCKeyData.KeyInfo) -> [UInt8]? {
    var input = SMCKeyData(), output = SMCKeyData()
    input.key = key
    input.keyInfo.dataSize = info.dataSize
    input.data8 = 5 // read bytes
    guard smcCall(conn, &input, &output) else { return nil }
    return withUnsafeBytes(of: output.bytes) { Array($0.prefix(Int(info.dataSize))) }
}

private func readSmc() -> [SmcReading] {
    let service = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching("AppleSMC"))
    var conn: io_connect_t = 0
    guard service != 0, IOServiceOpen(service, mach_task_self_, 0, &conn) == kIOReturnSuccess else { return [] }
    defer { IOServiceClose(conn) }

    let countKey = fourCC("#KEY")
    guard let countInfo = smcKeyInfo(conn, countKey), let b = smcBytes(conn, countKey, countInfo), b.count == 4 else { return [] }
    let count = Int(UInt32(b[0]) << 24 | UInt32(b[1]) << 16 | UInt32(b[2]) << 8 | UInt32(b[3]))

    var result: [SmcReading] = []
    for i in 0..<count {
        var input = SMCKeyData(), output = SMCKeyData()
        input.data8 = 8 // read key by index
        input.data32 = UInt32(i)
        guard smcCall(conn, &input, &output) else { continue }
        let name = string(output.key)
        guard name.hasPrefix("T"), let info = smcKeyInfo(conn, output.key), let b = smcBytes(conn, output.key, info) else { continue }
        var value: Double?
        switch string(info.dataType) {
        case "flt " where b.count == 4:
            value = Double(Float(bitPattern: UInt32(b[0]) | UInt32(b[1]) << 8 | UInt32(b[2]) << 16 | UInt32(b[3]) << 24))
        case "sp78" where b.count == 2:
            value = Double(Int16(bitPattern: UInt16(b[0]) << 8 | UInt16(b[1]))) / 256
        default: break
        }
        // 0 and out-of-range readings mean the sensor is absent or off.
        guard let v = value, v.isFinite, v > 1, v < 150 else { continue }
        result.append(SmcReading(key: name, value: rounded(v)))
    }
    return result
}
