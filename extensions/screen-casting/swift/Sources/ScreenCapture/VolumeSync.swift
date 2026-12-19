import AudioToolbox
import CoreAudio
import Foundation

/// Lets the Mac's volume control the cast device: reports the default output's volume and mute state whenever they
/// change (and when the output itself changes, e.g. headphones plugged in), as `{"volume": 0...1 or null, "muted":
/// bool}` (null: the output has no volume control). assets/mirror.js sets the device's Cast volume to match.
final class VolumeSync {
  private let onEvent: ([String: Any]) -> Void
  private let queue = DispatchQueue(label: "volume")
  private var device = AudioObjectID(kAudioObjectUnknown)

  private static var defaultOutput = AudioObjectPropertyAddress(
    mSelector: kAudioHardwarePropertyDefaultOutputDevice, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  private static var volumeAddress = AudioObjectPropertyAddress(
    mSelector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume, mScope: kAudioDevicePropertyScopeOutput,
    mElement: kAudioObjectPropertyElementMain)
  private static var muteAddress = AudioObjectPropertyAddress(
    mSelector: kAudioDevicePropertyMute, mScope: kAudioDevicePropertyScopeOutput,
    mElement: kAudioObjectPropertyElementMain)

  init(onEvent: @escaping ([String: Any]) -> Void) {
    self.onEvent = onEvent
  }

  func start() {
    queue.async { [self] in
      AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &Self.defaultOutput, queue) {
        [weak self] _, _ in self?.attach()
      }
      attach()
    }
  }

  // MARK: - On queue

  private func attach() {
    var id = AudioObjectID(kAudioObjectUnknown)
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    guard
      AudioObjectGetPropertyData(
        AudioObjectID(kAudioObjectSystemObject), &Self.defaultOutput, 0, nil, &size, &id) == noErr,
      id != device
    else { return }
    device = id
    for address in [Self.volumeAddress, Self.muteAddress] {
      var address = address
      guard AudioObjectHasProperty(id, &address) else { continue }
      AudioObjectAddPropertyListenerBlock(id, &address, queue) { [weak self] _, _ in
        guard let self, self.device == id else { return } // an output we've since moved away from
        self.report()
      }
    }
    report()
  }

  private func report() {
    onEvent(["volume": Self.volume(device).map { $0 as Any } ?? NSNull(), "muted": Self.isMuted(device) ?? false])
  }

  private static func volume(_ device: AudioObjectID) -> Float32? {
    var address = volumeAddress
    var value: Float32 = 0
    var size = UInt32(MemoryLayout<Float32>.size)
    guard AudioObjectHasProperty(device, &address),
      AudioObjectGetPropertyData(device, &address, 0, nil, &size, &value) == noErr
    else { return nil }
    return value
  }

  private static func isMuted(_ device: AudioObjectID) -> Bool? {
    var address = muteAddress
    var value: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    guard AudioObjectHasProperty(device, &address),
      AudioObjectGetPropertyData(device, &address, 0, nil, &size, &value) == noErr
    else { return nil }
    return value != 0
  }
}
