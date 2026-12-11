// Reads the words in a picture with Apple Vision, on this Mac (nothing is uploaded for this step), like the iPhone
// app's ChatText.swift. Run by src/chat-text.ts as `osascript -l JavaScript ocr.js <image>`: osascript is a signed
// system tool, so this needs no compiler and no first-launch approval.
// Fast recognition, as on the phone: the template search only needs the gist, and the accurate model makes the
// first read wait minutes while the Neural Engine compiles it.
// -> the recognized lines, top to bottom, one per line (low-confidence guesses left out)
ObjC.import("Vision");

function run(argv) {
  const handler = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(argv[0]), $({}));
  const req = $.VNRecognizeTextRequest.alloc.init;
  req.recognitionLevel = 1; // VNRequestTextRecognitionLevelFast
  req.usesLanguageCorrection = true;
  if (!handler.performRequestsError($([req]), Ref())) throw new Error("can't read image");
  const lines = [];
  const results = req.results;
  for (let i = 0; i < results.count; i++) {
    const top = results.objectAtIndex(i).topCandidates(1);
    if (top.count === 0) continue;
    const best = top.objectAtIndex(0);
    // Fast mode scores 0.5 for text it read and 0.3 for guesses, like outlined meme captions read as "Jmfftg Q@g".
    if (best.confidence >= 0.4) lines.push(best.string.js);
  }
  return lines.join("\n");
}
