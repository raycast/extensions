import Darwin
import DiskArbitration
import Foundation
import IOKit

func readVolumes() -> [Volume] {
  // MNT_NOWAIT returns what the system already knows, so a network share whose server is gone cannot hang us.
  var mounts: UnsafeMutablePointer<statfs>?
  let count = getmntinfo_r_np(&mounts, MNT_NOWAIT)
  guard count > 0, let mounts else { return [] }
  defer { free(mounts) }
  return (0..<Int(count)).compactMap { i in
    let fs = mounts[i]
    let mount = cString(fs.f_mntonname)
    guard mount == "/" || fs.f_flags & UInt32(MNT_DONTBROWSE) == 0, fs.f_blocks > 0 else { return nil }
    let block = Int64(fs.f_bsize)
    let total = Int64(fs.f_blocks) * block
    var available = Int64(fs.f_bavail) * block
    var name = mount == "/" ? "Macintosh HD" : (mount as NSString).lastPathComponent
    let isLocal = fs.f_flags & UInt32(MNT_LOCAL) != 0
    if isLocal {
      let url = URL(fileURLWithPath: mount)
      let v = try? url.resourceValues(forKeys: [.volumeNameKey, .volumeAvailableCapacityForImportantUsageKey])
      name = v?.volumeName ?? name
      // Counts space macOS can free on its own, as Finder does. Some formats report zero here, so keep the plain figure.
      if let important = v?.volumeAvailableCapacityForImportantUsage, important > 0 { available = important }
    }
    // A share's address can contain an account name, so it is left out.
    return Volume(
      mount: mount, name: name, format: cString(fs.f_fstypename), device: isLocal ? cString(fs.f_mntfromname) : nil,
      total: total, available: min(total, available), network: !isLocal,
      image: isLocal && isDiskImage(cString(fs.f_mntfromname)),
      readOnly: mount != "/" && fs.f_flags & UInt32(MNT_RDONLY) != 0)
  }
}

/// A mounted .dmg or similar. Those are often full by design.
private func isDiskImage(_ device: String) -> Bool {
  guard device.hasPrefix("/dev/"), let session = DASessionCreate(kCFAllocatorDefault),
    let disk = DADiskCreateFromBSDName(kCFAllocatorDefault, session, device),
    let info = DADiskCopyDescription(disk) as? [CFString: Any]
  else { return false }
  return info[kDADiskDescriptionDeviceProtocolKey] as? String == "Virtual Interface"
}

private func cString<T>(_ tuple: T) -> String {
  withUnsafeBytes(of: tuple) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
}

func readDisks() -> [Disk] {
  var out: [Disk] = []
  forEachService("IOBlockStorageDriver") { entry in
    guard let stats = property(entry, "Statistics") as? [String: Any],
      let read = number(stats["Bytes (Read)"])?.uint64Value, let write = number(stats["Bytes (Write)"])?.uint64Value,
      // No name means an empty card reader slot.
      let name = searchProperty(entry, "BSD Name") as? String
    else { return }
    let link = searchProperty(entry, "Protocol Characteristics", parents: true) as? [String: Any]
    out.append(
      Disk(device: name, read: read, write: write, virtual: link?["Physical Interconnect"] as? String == "Virtual Interface"))
  }
  return out
}

/// Wear and health of NVMe disks, through the interface `smartctl` uses. Port of Stats' Modules/Disk/readers.swift (MIT).
func readDiskHealth() -> [DiskHealth] {
  var out: [DiskHealth] = []
  forEachService("IOBlockStorageDevice") { entry in
    guard property(entry, "NVMe SMART Capable") as? Bool == true, let log = nvmeHealthLog(entry),
      let name = searchProperty(entry, "BSD Name") as? String
    else { return }
    func wide(_ offset: Int) -> Double {
      (0..<16).reversed().reduce(0) { $0 * 256 + Double(log[offset + $1]) }
    }
    func count(_ offset: Int) -> UInt64 { (0..<8).reversed().reduce(0) { $0 << 8 | UInt64(log[offset + $1]) } }
    let kelvin = Int(log[1]) | Int(log[2]) << 8
    let info = property(entry, "Device Characteristics") as? [String: Any]
    out.append(
      DiskHealth(
        device: name, model: (info?["Product Name"] as? String)?.trimmingCharacters(in: .whitespaces),
        celsius: kelvin > 273 ? kelvin - 273 : nil, lifePercent: max(0, 100 - Int(log[5])), sparePercent: Int(log[3]),
        // The log counts in units of 1000 blocks of 512 bytes.
        read: wide(32) * 512_000, written: wide(48) * 512_000, powerCycles: count(112), powerOnHours: count(128),
        unsafeShutdowns: count(144), mediaErrors: count(160), warning: Int(log[0])))
  }
  return out
}

/// The 512-byte NVMe SMART log. The plug-in interface has no Swift header, so its function table is read by position:
/// QueryInterface at 8, Release at 24, then version and revision, then SMARTReadData at 40.
private func nvmeHealthLog(_ device: io_registry_entry_t) -> [UInt8]? {
  typealias Query = @convention(c) (UnsafeMutableRawPointer, CFUUIDBytes, UnsafeMutablePointer<UnsafeMutableRawPointer?>) -> Int32
  typealias Release = @convention(c) (UnsafeMutableRawPointer) -> UInt32
  typealias ReadLog = @convention(c) (UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Int32

  let client = CFUUIDCreateFromString(nil, "00000000-0000-4000-8000-000000000003" as CFString)
  let interfaceID = CFUUIDCreateFromString(nil, "00000000-0000-4000-8000-000000000006" as CFString)
  let plugInID = CFUUIDCreateFromString(nil, "00000000-0000-4000-8000-000000000004" as CFString)
  var plugIn: UnsafeMutablePointer<UnsafeMutablePointer<IOCFPlugInInterface>?>?
  var score: Int32 = 0
  guard IOCreatePlugInInterfaceForService(device, client, plugInID, &plugIn, &score) == KERN_SUCCESS, let plugIn else {
    return nil
  }
  defer { IODestroyPlugInInterface(plugIn) }

  func function<T>(_ object: UnsafeMutableRawPointer, _ offset: Int, as: T.Type) -> T? {
    let table = object.load(as: UnsafeRawPointer.self)
    guard let address = table.load(fromByteOffset: offset, as: UnsafeRawPointer?.self) else { return nil }
    return unsafeBitCast(address, to: T.self)
  }
  var smart: UnsafeMutableRawPointer?
  let raw = UnsafeMutableRawPointer(plugIn)
  guard let query = function(raw, 8, as: Query.self), query(raw, CFUUIDGetUUIDBytes(interfaceID), &smart) == 0, let smart
  else { return nil }
  defer { _ = function(smart, 24, as: Release.self)?(smart) }
  var log = [UInt8](repeating: 0, count: 512)
  guard let read = function(smart, 40, as: ReadLog.self), read(smart, &log) == KERN_SUCCESS else { return nil }
  return log
}
