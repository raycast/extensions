import CoreAudio
import Foundation

/// Name of the current default sound output, used to pick AirPods or Bose.
func defaultOutputName() -> String? {
    var address = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                                             mScope: kAudioObjectPropertyScopeGlobal,
                                             mElement: kAudioObjectPropertyElementMain)
    var device = AudioDeviceID(0)
    var size = UInt32(MemoryLayout<AudioDeviceID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &address, 0, nil, &size, &device) == noErr else { return nil }
    address.mSelector = kAudioObjectPropertyName
    var name: Unmanaged<CFString>?
    size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
    guard AudioObjectGetPropertyData(device, &address, 0, nil, &size, &name) == noErr, let name else { return nil }
    return name.takeRetainedValue() as String
}

func outputGuidance(_ name: String, language: String = Locale.preferredLanguages.first ?? "en") -> String {
    if language.hasPrefix("ko") {
        return "AirPods 또는 Bose 헤드폰을 사운드 출력으로 선택하세요. (현재: \(name))"
    }
    return "Select your AirPods or Bose headphones as the sound output. (Current: \(name))"
}
