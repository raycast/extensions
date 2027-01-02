/**
 * JXA bodies for AVFoundation, ImageIO and AppKit drawing. Each defines `main(input)`; see native/jxa.ts.
 * AVFoundation classes aren't bridged by name in JXA, so they're looked up with NSClassFromString, and
 * its string constants are written out (AVMediaTypeVideo is "vide", and so on).
 */

const AV = `ObjC.import("AVFoundation");
ObjC.import("CoreMedia");
ObjC.import("AppKit");
ObjC.import("ImageIO");
const C = (name) => $.NSClassFromString(name);
const FILE_TYPES = { mov: "com.apple.quicktime-movie", mp4: "public.mpeg-4", m4v: "com.apple.m4v", m4a: "com.apple.m4a-audio" };
function asset(path) {
  const a = C("AVURLAsset").URLAssetWithURLOptions(fileURL(path), $());
  if (!a || a.isNil() || Number(a.tracks.count) === 0) fail("not-supported", path.split("/").pop() + " isn't a readable audio or video file");
  return a;
}
function cm(seconds) { return $.CMTimeMakeWithSeconds(seconds, 600); }
function secs(t) { return Number($.CMTimeGetSeconds(t)); }
function range(start, end) { return $.CMTimeRangeMake(cm(start), cm(end - start)); }
function exportTo(source, preset, output, type, timeRange) {
  const s = C("AVAssetExportSession").alloc.initWithAssetPresetName(source, $(preset));
  if (!s || s.isNil()) fail("not-supported", "macOS can't export this file that way");
  s.outputURL = fileURL(output);
  s.outputFileType = $(type);
  if (timeRange) s.timeRange = timeRange;
  s.exportAsynchronouslyWithCompletionHandler(() => {});
  while ([0, 1, 2].includes(Number(s.status))) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
    progress(Number(s.progress));
  }
  if (Number(s.status) !== 3) fail("command-failed", s.error && !s.error.isNil() ? ObjC.unwrap(s.error.localizedDescription) : "Export failed");
}
function fourcc(n) {
  n = Number(n);
  if (!n) return "";
  const s = String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  return /^[\\x20-\\x7e]{4}$/.test(s) ? s.trim() : String(n);
}
function cgImageOf(path) {
  const src = $.CGImageSourceCreateWithURL(fileURL(path), $());
  if (!src) fail("not-supported", path.split("/").pop() + " isn't a readable image");
  const image = $.CGImageSourceCreateImageAtIndex(src, 0, $());
  if (!image) fail("not-supported", path.split("/").pop() + " isn't a readable image");
  return image;
}
function writeRep(rep, output, format, quality) {
  const types = { png: $.NSBitmapImageFileTypePNG, jpeg: $.NSBitmapImageFileTypeJPEG, tiff: $.NSBitmapImageFileTypeTIFF };
  const props = $.NSMutableDictionary.dictionary;
  if (format === "jpeg") props.setObjectForKey($(quality), $.NSImageCompressionFactor);
  const data = rep.representationUsingTypeProperties(types[format] || types.png, props);
  if (!data || !data.writeToFileOptionsError(output, 0, null)) fail("command-failed", "Couldn't write the image");
}
function canvas(w, h) {
  const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, w, h, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  const g = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext(g);
  return { rep, done: () => { g.flushGraphics; $.NSGraphicsContext.restoreGraphicsState; } };
}
function hexColor(hex, alpha) {
  const n = parseInt(hex.replace("#", ""), 16);
  return $.NSColor.colorWithSRGBRedGreenBlueAlpha(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha);
}
`;

/** {path} → duration, tracks (codec, size, frame rate, data rate) and common metadata. */
export const MEDIA_INFO = `${AV}
function main(input) {
  const a = asset(input.path);
  const tracks = [];
  for (let i = 0; i < Number(a.tracks.count); i++) {
    const t = a.tracks.objectAtIndex(i);
    const type = ObjC.unwrap(t.mediaType);
    const fd = t.formatDescriptions.firstObject;
    const size = t.naturalSize;
    tracks.push({
      type: type === "vide" ? "video" : type === "soun" ? "audio" : type,
      codec: fd && !fd.isNil() ? fourcc($.CMFormatDescriptionGetMediaSubType(fd)) : "",
      width: Math.round(Math.abs(size.width)),
      height: Math.round(Math.abs(size.height)),
      fps: Math.round(Number(t.nominalFrameRate) * 100) / 100,
      bitrate: Math.round(Number(t.estimatedDataRate)),
    });
  }
  const metadata = {};
  let artwork = "";
  const items = a.commonMetadata;
  for (let i = 0; i < Number(items.count); i++) {
    const item = items.objectAtIndex(i);
    const key = str(item.commonKey);
    if (key === "artwork") {
      const d = item.dataValue;
      if (d && !d.isNil() && Number(d.length) > 4) {
        const head = ObjC.unwrap(d.subdataWithRange($.NSMakeRange(0, 4)).base64EncodedStringWithOptions(0));
        artwork = head.startsWith("iVBO") ? "png" : "jpg";
      }
    } else if (key) {
      const v = str(item.stringValue);
      if (v) metadata[key] = v;
    }
  }
  return { duration: secs(a.duration), tracks, metadata, artwork };
}`;

/** {input, outputs: [{path, start, end}], audioOnly, fileType} → trims or splits without re-encoding video. */
export const TRIM = `${AV}
function main(input) {
  const a = asset(input.input);
  const duration = secs(a.duration);
  input.outputs.forEach((o) => {
    const end = Math.min(o.end, duration);
    if (!(end > o.start)) fail("not-supported", "The end must be after the start");
    const preset = input.audioOnly ? "AVAssetExportPresetAppleM4A" : "AVAssetExportPresetPassthrough";
    exportTo(a, preset, o.path, FILE_TYPES[input.fileType], range(o.start, end));
  });
  return input.outputs.length;
}`;

/** {input, output, preset, fileType} → re-encodes with an AVFoundation preset (compress, resize, HEVC). */
export const EXPORT_PRESET = `${AV}
function main(input) {
  exportTo(asset(input.input), input.preset, input.output, FILE_TYPES[input.fileType]);
  return true;
}`;

/** {input, output, fileType} → the same video without its audio tracks (no re-encoding). */
export const REMOVE_AUDIO = `${AV}
function main(input) {
  const a = asset(input.input);
  const videos = a.tracksWithMediaType($("vide"));
  if (Number(videos.count) === 0) fail("not-supported", "This file has no video track");
  const comp = C("AVMutableComposition").composition;
  for (let i = 0; i < Number(videos.count); i++) {
    const t = videos.objectAtIndex(i);
    const ct = comp.addMutableTrackWithMediaTypePreferredTrackID($("vide"), 0);
    if (!ct.insertTimeRangeOfTrackAtTimeError($.CMTimeRangeMake(cm(0), a.duration), t, cm(0), null)) fail("command-failed", "Couldn't copy the video track");
    ct.preferredTransform = t.preferredTransform;
  }
  exportTo(comp, "AVAssetExportPresetPassthrough", input.output, FILE_TYPES[input.fileType]);
  return true;
}`;

/** {input, times, outDir, baseName, format, quality, maxSize} → still frames at the given seconds. */
export const FRAMES = `${AV}
function main(input) {
  const a = asset(input.input);
  const gen = C("AVAssetImageGenerator").assetImageGeneratorWithAsset(a);
  gen.appliesPreferredTrackTransform = true;
  gen.requestedTimeToleranceBefore = cm(0);
  gen.requestedTimeToleranceAfter = cm(0);
  if (input.maxSize) gen.maximumSize = $.NSMakeSize(input.maxSize, input.maxSize);
  const names = [];
  const digits = String(input.times.length).length;
  input.times.forEach((t, i) => {
    const cg = gen.copyCGImageAtTimeActualTimeError(cm(t), null, null);
    if (!cg) fail("command-failed", "Couldn't read a frame at " + t + " s");
    const name = input.baseName + (input.times.length > 1 ? " " + String(i + 1).padStart(digits, "0") : "") + (input.format === "jpeg" ? ".jpg" : ".png");
    writeRep($.NSBitmapImageRep.alloc.initWithCGImage(cg), input.outDir + "/" + name, input.format, input.quality);
    names.push(name);
    progress((i + 1) / input.times.length);
  });
  return names;
}`;

/** {input, output} → writes embedded artwork (cover art) to a file. */
export const EXTRACT_ARTWORK = `${AV}
function main(input) {
  const items = asset(input.input).commonMetadata;
  for (let i = 0; i < Number(items.count); i++) {
    const item = items.objectAtIndex(i);
    if (str(item.commonKey) === "artwork" && item.dataValue && !item.dataValue.isNil()) {
      if (!item.dataValue.writeToFileOptionsError(input.output, 0, null)) fail("command-failed", "Couldn't write the artwork");
      return true;
    }
  }
  fail("not-supported", "This file has no artwork");
}`;

/** {paths} → per image: size, camera, lens, dates, GPS and the metadata groups present. */
export const IMAGE_META = `${AV}
function main(input) {
  return input.paths.map((path) => {
    const src = $.CGImageSourceCreateWithURL(fileURL(path), $());
    if (!src) return { path, error: "Not a readable image" };
    const props = ObjC.castRefToObject($.CGImageSourceCopyPropertiesAtIndex(src, 0, $()));
    if (!props || props.isNil()) return { path, error: "Not a readable image" };
    const all = ObjC.deepUnwrap(props) || {};
    const exif = all["{Exif}"] || {};
    const tiff = all["{TIFF}"] || {};
    const gps = all["{GPS}"];
    const lat = gps && gps.Latitude !== undefined ? gps.Latitude * (gps.LatitudeRef === "S" ? -1 : 1) : undefined;
    const lon = gps && gps.Longitude !== undefined ? gps.Longitude * (gps.LongitudeRef === "W" ? -1 : 1) : undefined;
    return {
      path,
      width: all.PixelWidth,
      height: all.PixelHeight,
      dpi: all.DPIWidth,
      colorModel: all.ColorModel,
      profile: all.ProfileName,
      orientation: all.Orientation,
      make: tiff.Make,
      model: tiff.Model,
      software: tiff.Software,
      lens: exif.LensModel,
      taken: exif.DateTimeOriginal,
      exposure: exif.ExposureTime,
      fNumber: exif.FNumber,
      iso: Array.isArray(exif.ISOSpeedRatings) ? exif.ISOSpeedRatings[0] : undefined,
      focalLength: exif.FocalLength,
      latitude: lat,
      longitude: lon,
      altitude: gps ? gps.Altitude : undefined,
      groups: Object.keys(all).filter((k) => k.startsWith("{")).map((k) => k.slice(1, -1)),
    };
  });
}`;

/** {input, output} → a copy without location data, other metadata and pixels untouched (no re-encoding). */
export const REMOVE_GPS = `${AV}
function main(input) {
  const src = $.CGImageSourceCreateWithURL(fileURL(input.input), $());
  if (!src) fail("not-supported", "Not a readable image");
  const dest = $.CGImageDestinationCreateWithURL(fileURL(input.output), $.CGImageSourceGetType(src), $.CGImageSourceGetCount(src), $());
  if (!dest) fail("not-supported", "Can't write this image type");
  // Copy the image data untouched, merging the source's own metadata back in, minus GPS.
  // (ImageIO's CFString constants aren't usable as keys from JXA; these strings are their values.)
  const opts = $.NSMutableDictionary.dictionary;
  const metadata = $.CGImageSourceCopyMetadataAtIndex(src, 0, $());
  if (metadata) opts.setObjectForKey(ObjC.castRefToObject(metadata), $("kCGImageDestinationMetadata"));
  opts.setObjectForKey($.NSNumber.numberWithBool(true), $("kCGImageDestinationMergeMetadata"));
  opts.setObjectForKey($.NSNumber.numberWithBool(true), $("kCGImageMetadataShouldExcludeGPS"));
  const err = Ref();
  if (!$.CGImageDestinationCopyImageSource(dest, src, opts, err)) {
    // Formats that can't be copied losslessly: re-add each image without the GPS dictionary.
    const d2 = $.CGImageDestinationCreateWithURL(fileURL(input.output), $.CGImageSourceGetType(src), $.CGImageSourceGetCount(src), $());
    for (let i = 0; i < Number($.CGImageSourceGetCount(src)); i++) {
      const p = $.NSMutableDictionary.dictionary;
      p.setObjectForKey($.NSNull.null, $("{GPS}"));
      $.CGImageDestinationAddImageFromSource(d2, src, i, p);
    }
    if (!$.CGImageDestinationFinalize(d2)) fail("command-failed", "Couldn't write the image");
  }
  return true;
}`;

/** {images, output, columns, cell, gap, labels, background} → one PNG grid of thumbnails with names. */
export const CONTACT_SHEET = `${AV}
function main(input) {
  const cols = Math.max(1, Math.min(input.columns, input.images.length));
  const rows = Math.ceil(input.images.length / cols);
  const label = input.labels ? 28 : 0;
  const W = cols * input.cell + (cols + 1) * input.gap;
  const H = rows * (input.cell + label) + (rows + 1) * input.gap;
  const c = canvas(W, H);
  hexColor(input.background, 1).setFill;
  $.NSRectFill($.NSMakeRect(0, 0, W, H));
  const attrs = $.NSMutableDictionary.dictionary;
  attrs.setObjectForKey($.NSFont.systemFontOfSize(14), $.NSFontAttributeName);
  attrs.setObjectForKey(input.background.toLowerCase() === "#ffffff" ? $.NSColor.darkGrayColor : $.NSColor.lightGrayColor, $.NSForegroundColorAttributeName);
  input.images.forEach((path, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = input.gap + col * (input.cell + input.gap);
    const yTop = H - (input.gap + row * (input.cell + label + input.gap));
    const image = $.NSImage.alloc.initWithContentsOfFile(path);
    if (image && !image.isNil() && image.size.width > 0) {
      const s = Math.min(input.cell / image.size.width, input.cell / image.size.height);
      const w = image.size.width * s, h = image.size.height * s;
      image.drawInRectFromRectOperationFraction($.NSMakeRect(x + (input.cell - w) / 2, yTop - input.cell + (input.cell - h) / 2, w, h), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
    }
    if (input.labels) {
      let name = path.split("/").pop();
      if (name.length > 28) name = name.slice(0, 26) + "…";
      $(name).drawAtPointWithAttributes($.NSMakePoint(x + 4, yTop - input.cell - label + 6), attrs);
    }
    progress((i + 1) / input.images.length);
  });
  c.done();
  writeRep(c.rep, input.output, "png", 1);
  return { width: W, height: H };
}`;

/** {input, output, format, quality, text, size, opacity, position, color} → text drawn over the image. */
export const WATERMARK_IMAGE = `${AV}
function main(input) {
  const image = $.NSImage.alloc.initWithContentsOfFile(input.input);
  const cg = cgImageOf(input.input);
  const W = Number($.CGImageGetWidth(cg)), H = Number($.CGImageGetHeight(cg));
  const c = canvas(W, H);
  image.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, W, H), $.NSZeroRect, $.NSCompositingOperationCopy, 1);
  const size = Math.max(10, Math.round(Math.min(W, H) * input.size));
  const attrs = $.NSMutableDictionary.dictionary;
  attrs.setObjectForKey($.NSFont.boldSystemFontOfSize(size), $.NSFontAttributeName);
  attrs.setObjectForKey(hexColor(input.color, input.opacity), $.NSForegroundColorAttributeName);
  const t = $(input.text);
  const tw = t.sizeWithAttributes(attrs).width, th = t.sizeWithAttributes(attrs).height;
  const m = Math.round(size * 0.8);
  const spots = {
    center: [(W - tw) / 2, (H - th) / 2],
    "bottom-right": [W - tw - m, m],
    "bottom-left": [m, m],
    "top-right": [W - tw - m, H - th - m],
    "top-left": [m, H - th - m],
  };
  const p = spots[input.position] || spots["bottom-right"];
  t.drawAtPointWithAttributes($.NSMakePoint(p[0], p[1]), attrs);
  c.done();
  writeRep(c.rep, input.output, input.format, input.quality);
  return true;
}`;

/** {path, size} → the image scaled down to size×size, as a flat [r, g, b, …] array for palette extraction. */
export const PIXELS = `${AV}
function main(input) {
  const image = $.NSImage.alloc.initWithContentsOfFile(input.path);
  if (!image || image.isNil() || image.size.width === 0) fail("not-supported", "Not a readable image");
  const n = input.size;
  const c = canvas(n, n);
  image.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, n, n), $.NSZeroRect, $.NSCompositingOperationCopy, 1);
  c.done();
  const out = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const col = c.rep.colorAtXY(x, y).colorUsingColorSpace($.NSColorSpace.sRGBColorSpace);
    if (!col || col.isNil() || Number(col.alphaComponent) < 0.5) continue;
    out.push(Math.round(Number(col.redComponent) * 255), Math.round(Number(col.greenComponent) * 255), Math.round(Number(col.blueComponent) * 255));
  }
  return out;
}`;

/** Test helper: {output, seconds, fps, width, height} → a small H.264 movie with changing colors. */
export const MAKE_TEST_VIDEO = `${AV}
ObjC.import("CoreVideo");
function main(input) {
  const writer = C("AVAssetWriter").alloc.initWithURLFileTypeError(fileURL(input.output), $(FILE_TYPES[input.output.split(".").pop()] || FILE_TYPES.mov), null);
  const settings = $.NSMutableDictionary.dictionary;
  settings.setObjectForKey($("avc1"), $("AVVideoCodecKey"));
  settings.setObjectForKey($(input.width), $("AVVideoWidthKey"));
  settings.setObjectForKey($(input.height), $("AVVideoHeightKey"));
  const vin = C("AVAssetWriterInput").assetWriterInputWithMediaTypeOutputSettings($("vide"), settings);
  const attrs = $.NSMutableDictionary.dictionary;
  attrs.setObjectForKey($(1111970369), $.kCVPixelBufferPixelFormatTypeKey);
  attrs.setObjectForKey($(input.width), $.kCVPixelBufferWidthKey);
  attrs.setObjectForKey($(input.height), $.kCVPixelBufferHeightKey);
  const adaptor = C("AVAssetWriterInputPixelBufferAdaptor").assetWriterInputPixelBufferAdaptorWithAssetWriterInputSourcePixelBufferAttributes(vin, attrs);
  writer.addInput(vin);
  if (!writer.startWriting) fail("command-failed", "Couldn't start writing");
  writer.startSessionAtSourceTime($.CMTimeMake(0, input.fps));
  const frames = Math.round(input.seconds * input.fps);
  for (let i = 0; i < frames; i++) {
    while (!vin.readyForMoreMediaData) $.NSThread.sleepForTimeInterval(0.01);
    const ref = Ref();
    $.CVPixelBufferPoolCreatePixelBuffer(null, adaptor.pixelBufferPool, ref);
    adaptor.appendPixelBufferWithPresentationTime(ref[0], $.CMTimeMake(i, input.fps));
  }
  vin.markAsFinished;
  writer.finishWritingWithCompletionHandler(() => {});
  while (Number(writer.status) === 1) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.02));
  if (Number(writer.status) !== 2) fail("command-failed", "Couldn't write the test video");
  return true;
}`;

/** Test helper: {video, audio, output} → the video with the audio file as its sound track. */
export const MUX_TEST = `${AV}
function main(input) {
  const v = asset(input.video), a = asset(input.audio);
  const comp = C("AVMutableComposition").composition;
  const r = $.CMTimeRangeMake(cm(0), v.duration);
  comp.addMutableTrackWithMediaTypePreferredTrackID($("vide"), 0).insertTimeRangeOfTrackAtTimeError(r, v.tracksWithMediaType($("vide")).firstObject, cm(0), null);
  comp.addMutableTrackWithMediaTypePreferredTrackID($("soun"), 0).insertTimeRangeOfTrackAtTimeError(r, a.tracksWithMediaType($("soun")).firstObject, cm(0), null);
  exportTo(comp, "AVAssetExportPresetHighestQuality", input.output, FILE_TYPES.mov);
  return true;
}`;
