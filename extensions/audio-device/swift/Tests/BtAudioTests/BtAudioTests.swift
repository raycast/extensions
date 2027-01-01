import XCTest
@testable import BtAudio

final class BtAudioTests: XCTestCase {
  func testHALMatchRequiresTheSameRadioAndDirection() {
    let address = normalizeAddress("AA-BB-CC-DD-EE-FF")
    let devices = [
      HalAudioDevice(id: 1, uid: "VirtualAudio", name: "Headphones", isInput: true, isOutput: true),
      HalAudioDevice(id: 2, uid: "11:22:33:44:55:66:output", name: "Headphones", isInput: false, isOutput: true),
      HalAudioDevice(id: 3, uid: "aa:bb:cc:dd:ee:ff:input", name: "Headphones", isInput: true, isOutput: false),
      HalAudioDevice(id: 4, uid: "aa-bb-cc-dd-ee-ff:output", name: "Renamed", isInput: false, isOutput: true),
    ]

    XCTAssertEqual(devices.filter { halMatch($0, btAddress: address, direction: "input") }.map(\.id), [3])
    XCTAssertEqual(devices.filter { halMatch($0, btAddress: address, direction: "output") }.map(\.id), [4])
  }

  func testNonFiniteVolumeIsNotAvailable() {
    XCTAssertNil(volumePercent(.infinity))
    XCTAssertNil(volumePercent(-.infinity))
    XCTAssertNil(volumePercent(.nan))
    XCTAssertEqual(volumePercent(0.33333334), 33)
    XCTAssertEqual(volumePercent(1), 100)
  }
}
