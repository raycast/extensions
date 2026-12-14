import CoreAudio
import Foundation

/// Silences the Mac's own speakers while casting with sound, so the sound comes only from the cast device. It's a Core
/// Audio tap on every process with mute on: their audio stops reaching the Mac's output, while ScreenCaptureKit still
/// captures it. The tap only takes effect while something reads it, so a private aggregate device reads it and
/// discards the audio. Both are private to this process and go away with it, even if it's killed. Needs macOS 14.2;
/// before that the Mac keeps playing too.
final class SpeakerMute {
  private var tap = AudioObjectID(kAudioObjectUnknown)
  private var device = AudioObjectID(kAudioObjectUnknown)
  private var proc: AudioDeviceIOProcID?
  private let queue = DispatchQueue(label: "speakers")  // IO callback
  private let control = DispatchQueue(label: "speakers.control")
  private var firstSoundAt: Date?  // audio queue only
  /// Set by the IO callback the first time the tap delivers sound (it delivers silence without permission).
  private let heard = UnsafeMutablePointer<Bool>.allocate(capacity: 1)

  init() {
    heard.initialize(to: false)
  }

  func start() {
    control.sync { startTap() }
  }

  private func startTap() {
    guard #available(macOS 14.2, *), tap == kAudioObjectUnknown else { return }
    let description = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
    description.muteBehavior = .muted
    description.isPrivate = true
    description.name = "Screen Casting"
    var status = AudioHardwareCreateProcessTap(description, &tap)
    guard status == noErr else { return fail("tap", status) }

    var aggregate: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Screen Casting",
      kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceTapListKey: [
        [kAudioSubTapUIDKey: description.uuid.uuidString, kAudioSubTapDriftCompensationKey: true]
      ],
    ]
    if let output = Self.defaultOutputUID() {
      aggregate[kAudioAggregateDeviceMainSubDeviceKey] = output
      aggregate[kAudioAggregateDeviceSubDeviceListKey] = [[kAudioSubDeviceUIDKey: output]]
    }
    status = AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &device)
    guard status == noErr else { return fail("aggregate device", status) }

    let heard = heard
    status = AudioDeviceCreateIOProcIDWithBlock(&proc, device, queue) { _, input, _, _, _ in
      guard !heard.pointee else { return }
      for buffer in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)) {
        guard let data = buffer.mData?.assumingMemoryBound(to: Float32.self) else { continue }
        let count = Int(buffer.mDataByteSize) / MemoryLayout<Float32>.size
        if (0..<count).contains(where: { abs(data[$0]) > 0.0001 }) {
          heard.pointee = true
          logError("the speaker tap is receiving the Mac's sound")
          return
        }
      }
    }
    guard status == noErr else { return fail("IO callback", status) }
    status = AudioDeviceStart(device, proc)
    guard status == noErr else { return fail("start", status) }
    logError("the Mac's speakers are silenced while casting")
  }

  /// Gives the sound back to the Mac (e.g. the device stopped playing audio).
  func stop() {
    control.async { [self] in
      guard tap != kAudioObjectUnknown else { return }
      teardown()
      logError("the Mac's speakers play again")
    }
  }

  /// Screen capture got sound. If the tap still hears nothing a second later, this app isn't allowed to tap system
  /// audio (macOS gives it silence), so it can't silence the speakers either: give up and let the Mac play.
  func capturedSound() {
    guard firstSoundAt == nil else { return }
    firstSoundAt = Date()
    control.asyncAfter(deadline: .now() + 1) { [self] in
      guard tap != kAudioObjectUnknown, !heard.pointee else { return }
      teardown()
      logError("no permission to tap the Mac's sound, so its speakers keep playing")
    }
  }

  private func fail(_ step: String, _ status: OSStatus) {
    teardown()
    logError("could not silence the Mac's speakers (\(step): \(status)); they keep playing")
  }

  private func teardown() {
    guard #available(macOS 14.2, *) else { return }
    if let proc {
      AudioDeviceStop(device, proc)
      AudioDeviceDestroyIOProcID(device, proc)
      self.proc = nil
    }
    if device != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(device) }
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
    device = AudioObjectID(kAudioObjectUnknown)
    tap = AudioObjectID(kAudioObjectUnknown)
  }

  private static func defaultOutputUID() -> String? {
    var address = AudioObjectPropertyAddress(
      mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal,
      mElement: kAudioObjectPropertyElementMain)
    var id = AudioObjectID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &id) == noErr
    else { return nil }
    address.mSelector = kAudioDevicePropertyDeviceUID
    var uid: Unmanaged<CFString>?
    size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &uid) == noErr, let uid else { return nil }
    return uid.takeRetainedValue() as String
  }
}
