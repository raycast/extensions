import CoreMedia
import Foundation
import VideoToolbox

/// Hardware H.264 encoder (VideoToolbox) tuned for screen mirroring: low-latency rate control, no frame reordering,
/// key frames only on request, and a bitrate that can change mid-stream.
final class VideoEncoder {
  private let session: VTCompressionSession
  private let onFrame: (Data, Bool, CMTime) -> Void
  private var forceKeyFrame = true

  init(width: Int, height: Int, fps: Int, bitrate: Int, onFrame: @escaping (Data, Bool, CMTime) -> Void) throws {
    self.onFrame = onFrame
    var created: VTCompressionSession?
    let create = { (specification: CFDictionary?) in
      VTCompressionSessionCreate(
        allocator: nil, width: Int32(width), height: Int32(height), codecType: kCMVideoCodecType_H264,
        encoderSpecification: specification, imageBufferAttributes: nil, compressedDataAllocator: nil,
        outputCallback: nil, refcon: nil, compressionSessionOut: &created)
    }
    // Low-latency rate control keeps every frame near the average size (no bursts after scene changes).
    var status = create([kVTVideoEncoderSpecification_EnableLowLatencyRateControl: true] as CFDictionary)
    if status != noErr {
      logError("low-latency encoder unavailable (\(status)), using the standard one")
      status = create(nil)
    }
    guard status == noErr, let created else { throw CaptureError.encoder(status) }
    session = created

    let properties: [(CFString, CFTypeRef)] = [
      (kVTCompressionPropertyKey_RealTime, kCFBooleanTrue),
      (kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_Main_AutoLevel),
      (kVTCompressionPropertyKey_AllowFrameReordering, kCFBooleanFalse),
      (kVTCompressionPropertyKey_ExpectedFrameRate, fps as CFNumber),
      // Key frames come on request (receiver asks, or frames were dropped); this is only a safety net.
      (kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration, 30 as CFNumber),
      (kVTCompressionPropertyKey_AverageBitRate, bitrate as CFNumber),
      (kVTCompressionPropertyKey_ColorPrimaries, kCVImageBufferColorPrimaries_ITU_R_709_2),
      (kVTCompressionPropertyKey_TransferFunction, kCVImageBufferTransferFunction_ITU_R_709_2),
      (kVTCompressionPropertyKey_YCbCrMatrix, kCVImageBufferYCbCrMatrix_ITU_R_709_2),
    ]
    for (key, value) in properties {
      let result = VTSessionSetProperty(session, key: key, value: value)
      if result != noErr { logError("encoder property \(key) not supported (\(result))") }
    }
    VTCompressionSessionPrepareToEncodeFrames(session)
  }

  deinit {
    VTCompressionSessionInvalidate(session)
  }

  func requestKeyFrame() {
    forceKeyFrame = true
  }

  func setBitrate(_ bitrate: Int) {
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AverageBitRate, value: bitrate as CFNumber)
  }

  func encode(_ image: CVImageBuffer, at time: CMTime) {
    let options = forceKeyFrame ? [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary : nil
    forceKeyFrame = false
    let status = VTCompressionSessionEncodeFrame(
      session, imageBuffer: image, presentationTimeStamp: time, duration: .invalid,
      frameProperties: options, infoFlagsOut: nil
    ) { [weak self] status, _, sample in
      guard status == noErr, let sample, let self else { return }
      self.emit(sample, captured: time)
    }
    if status != noErr { logError("encode failed (\(status))") }
  }

  /// Converts the encoder's length-prefixed NAL units to Annex B, with SPS/PPS in front of every key frame.
  private func emit(_ sample: CMSampleBuffer, captured: CMTime) {
    guard let block = CMSampleBufferGetDataBuffer(sample), let format = CMSampleBufferGetFormatDescription(sample)
    else { return }
    let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
    let isKey = !(attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool ?? false)
    let startCode: [UInt8] = [0, 0, 0, 1]
    var out = Data()
    out.reserveCapacity(CMBlockBufferGetDataLength(block) + 256) // the frame, plus SPS/PPS on key frames

    var setCount = 0
    var lengthSize: Int32 = 4
    CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
      format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
      parameterSetCountOut: &setCount, nalUnitHeaderLengthOut: &lengthSize)
    if isKey {
      for index in 0..<setCount {
        var pointer: UnsafePointer<UInt8>?
        var size = 0
        CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
          format, parameterSetIndex: index, parameterSetPointerOut: &pointer, parameterSetSizeOut: &size,
          parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil)
        if let pointer {
          out.append(contentsOf: startCode)
          out.append(pointer, count: size)
        }
      }
    }

    var avcc = Data(count: CMBlockBufferGetDataLength(block))
    let copied = avcc.withUnsafeMutableBytes {
      CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: $0.count, destination: $0.baseAddress!)
    }
    guard copied == noErr else { return }
    var offset = 0
    let headerSize = Int(lengthSize)
    while offset + headerSize <= avcc.count {
      var length = 0
      for byte in avcc[offset..<offset + headerSize] { length = length << 8 | Int(byte) }
      offset += headerSize
      guard offset + length <= avcc.count else { break }
      out.append(contentsOf: startCode)
      out.append(avcc[offset..<offset + length])
      offset += length
    }
    onFrame(out, isKey, captured)
  }
}
