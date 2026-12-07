import AudioToolbox
import CoreAudio
import Foundation
import RaycastSwiftMacros

struct DeviceVolume: Encodable {
  let id: Int
  let name: String
  let volume: Int?
  let muted: Bool?
  let isDefault: Bool
}

enum VolumeError: LocalizedError {
  case cannotSetVolume(Int)
  case cannotSetMute(Int)

  var errorDescription: String? {
    switch self {
    case .cannotSetVolume(let id): "Failed to set the volume of device \(id)"
    case .cannotSetMute(let id): "Failed to change the mute state of device \(id)"
    }
  }
}

// Some USB devices (e.g. Insta360 Link 2C) report an infinite volume, and
// converting a non-finite value to Int traps. Treat it as "not available".
func volumePercent(_ scalar: Float32) -> Int? {
  scalar.isFinite ? Int((min(max(scalar, 0), 1) * 100).rounded()) : nil
}

func volumeAddress(_ selector: AudioObjectPropertySelector, _ direction: String) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(
    mSelector: selector,
    mScope: direction == "input" ? kAudioDevicePropertyScopeInput : kAudioDevicePropertyScopeOutput,
    mElement: kAudioObjectPropertyElementMain
  )
}

func readVolume(_ id: AudioObjectID, _ direction: String) -> Int? {
  var address = volumeAddress(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, direction)
  var volume: Float32 = 0
  var size = UInt32(MemoryLayout<Float32>.size)
  guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &volume) == noErr else { return nil }
  return volumePercent(volume)
}

func readMute(_ id: AudioObjectID, _ direction: String) -> Bool? {
  var address = volumeAddress(kAudioDevicePropertyMute, direction)
  var muted: UInt32 = 0
  var size = UInt32(MemoryLayout<UInt32>.size)
  guard AudioObjectGetPropertyData(id, &address, 0, nil, &size, &muted) == noErr else { return nil }
  return muted != 0
}

func defaultDeviceId(_ direction: String) -> Int? {
  var address = AudioObjectPropertyAddress(
    mSelector: direction == "input"
      ? kAudioHardwarePropertyDefaultInputDevice : kAudioHardwarePropertyDefaultOutputDevice,
    mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain
  )
  var id = AudioObjectID(0)
  var size = UInt32(MemoryLayout<AudioObjectID>.size)
  let status = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &id)
  return status == noErr ? Int(id) : nil
}

// MARK: - Raycast bridge

@raycast
func listDeviceVolumes(direction: String) -> [DeviceVolume] {
  let defaultId = defaultDeviceId(direction)
  return getHalDevices()
    .filter { direction == "input" ? $0.isInput : $0.isOutput }
    .map { device in
      DeviceVolume(
        id: device.id,
        name: device.name,
        volume: readVolume(AudioObjectID(device.id), direction),
        muted: readMute(AudioObjectID(device.id), direction),
        isDefault: device.id == defaultId
      )
    }
}

@raycast
func setDeviceVolume(deviceId: Int, direction: String, level: Int) throws {
  var address = volumeAddress(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, direction)
  var volume = Float32(min(max(level, 0), 100)) / 100
  let size = UInt32(MemoryLayout<Float32>.size)
  guard AudioObjectSetPropertyData(AudioObjectID(deviceId), &address, 0, nil, size, &volume) == noErr else {
    throw VolumeError.cannotSetVolume(deviceId)
  }
}

@raycast
func setDeviceMute(deviceId: Int, direction: String, muted: Bool) throws {
  var address = volumeAddress(kAudioDevicePropertyMute, direction)
  var value: UInt32 = muted ? 1 : 0
  let size = UInt32(MemoryLayout<UInt32>.size)
  guard AudioObjectSetPropertyData(AudioObjectID(deviceId), &address, 0, nil, size, &value) == noErr else {
    throw VolumeError.cannotSetMute(deviceId)
  }
}
