/**
 * JXA bodies for PDFKit, Vision and CoreGraphics. Each defines `main(input)`; see native/jxa.ts.
 * Pages are 0-based here. Every script writes only to output paths FileKit gives it (fresh temp paths).
 */

const HELPERS = `ObjC.import("AppKit");
ObjC.import("Quartz");
function openPdf(path, password) {
  const doc = $.PDFDocument.alloc.initWithURL(fileURL(path));
  if (!doc || doc.isNil()) fail("not-supported", path.split("/").pop() + " isn't a readable PDF");
  if (doc.isLocked) {
    if (!password) fail("password-required", path.split("/").pop() + " is password protected");
    if (!doc.unlockWithPassword(password)) fail("wrong-password", "Wrong password for " + path.split("/").pop());
  }
  return doc;
}
function b64(bytes) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    s += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (i + 1 < bytes.length ? chars[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? chars[n & 63] : "=");
  }
  return s;
}
function boxDict(w, h) {
  const buf = new ArrayBuffer(32);
  const view = new DataView(buf);
  [0, 0, w, h].forEach((v, i) => view.setFloat64(i * 8, v, true));
  const data = $.NSData.alloc.initWithBase64EncodedStringOptions($(b64(new Uint8Array(buf))), 0);
  return $.NSDictionary.dictionaryWithObjectForKey(data, $("MediaBox"));
}
function pageSize(page) {
  const b = page.boundsForBox(0);
  const r = ((Number(page.rotation) % 360) + 360) % 360;
  return r === 90 || r === 270 ? { w: b.size.height, h: b.size.width } : { w: b.size.width, h: b.size.height };
}
function writeOptions(protect) {
  const opts = $.NSMutableDictionary.dictionary;
  if (protect) {
    opts.setObjectForKey($(protect.user), $.PDFDocumentUserPasswordOption);
    opts.setObjectForKey($(protect.owner || protect.user), $.PDFDocumentOwnerPasswordOption);
  }
  return opts;
}
function save(doc, path, protect) {
  if (!doc.writeToURLWithOptions(fileURL(path), writeOptions(protect))) fail("command-failed", "Couldn't write the PDF");
}
function setAttributes(doc, attrs) {
  if (!attrs) return;
  const all = $.NSMutableDictionary.dictionaryWithDictionary(doc.documentAttributes);
  const keys = { title: $.PDFDocumentTitleAttribute, author: $.PDFDocumentAuthorAttribute, subject: $.PDFDocumentSubjectAttribute, creator: $.PDFDocumentCreatorAttribute };
  for (const k of Object.keys(keys)) {
    if (attrs[k] === undefined) continue;
    if (attrs[k] === "") all.removeObjectForKey(keys[k]); else all.setObjectForKey($(attrs[k]), keys[k]);
  }
  if (attrs.keywords !== undefined) {
    if (attrs.keywords.length === 0) all.removeObjectForKey($.PDFDocumentKeywordsAttribute);
    else all.setObjectForKey($(attrs.keywords), $.PDFDocumentKeywordsAttribute);
  }
  doc.setDocumentAttributes(all);
}
function attributesOf(doc) {
  const a = doc.documentAttributes;
  const get = (k) => { const v = a.objectForKey(k); return v && !v.isNil() ? ObjC.deepUnwrap(v) : undefined; };
  const kw = get($.PDFDocumentKeywordsAttribute);
  return {
    title: get($.PDFDocumentTitleAttribute) || "",
    author: get($.PDFDocumentAuthorAttribute) || "",
    subject: get($.PDFDocumentSubjectAttribute) || "",
    creator: get($.PDFDocumentCreatorAttribute) || "",
    producer: get($.PDFDocumentProducerAttribute) || "",
    keywords: Array.isArray(kw) ? kw.map(String) : typeof kw === "string" ? kw.split(/[,;]\\s*/).filter(Boolean) : [],
  };
}
function renderPage(page, dpi) {
  const size = pageSize(page);
  const scale = dpi / 72;
  const image = page.thumbnailOfSizeForBox($.NSMakeSize(Math.round(size.w * scale), Math.round(size.h * scale)), 0);
  return $.NSBitmapImageRep.imageRepWithData(image.TIFFRepresentation);
}
function recognize(handler, languages, fast) {
  const req = $.VNRecognizeTextRequest.alloc.init;
  req.setRecognitionLevel(fast ? 1 : 0);
  req.setUsesLanguageCorrection(true);
  if (languages && languages.length) req.setRecognitionLanguages($(languages));
  else if (req.setAutomaticallyDetectsLanguage) req.setAutomaticallyDetectsLanguage(true);
  if (!handler.performRequestsError($([req]), null)) fail("command-failed", "Text recognition failed");
  const out = [];
  const results = req.results;
  for (let i = 0; i < Number(results.count); i++) {
    const o = results.objectAtIndex(i);
    const c = o.topCandidates(1).firstObject;
    if (!c || c.isNil()) continue;
    const b = o.boundingBox;
    out.push({ text: ObjC.unwrap(c.string), x: b.origin.x, y: b.origin.y, w: b.size.width, h: b.size.height });
  }
  // Top to bottom, then left to right (Vision's origin is bottom-left).
  out.sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) / 2 ? b.y - a.y : a.x - b.x));
  return out;
}
function linesToText(lines) {
  const rows = [];
  for (const l of lines) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - l.y) <= Math.min(last.h, l.h) / 2) last.parts.push(l.text);
    else rows.push({ y: l.y, h: l.h, parts: [l.text] });
  }
  return rows.map((r) => r.parts.join(" ")).join("\\n");
}
function drawText(ctx, text, attrs, x, y) {
  const g = $.NSGraphicsContext.graphicsContextWithCGContextFlipped(ctx, false);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext(g);
  $(text).drawAtPointWithAttributes($.NSMakePoint(x, y), attrs);
  $.NSGraphicsContext.restoreGraphicsState;
}
function textAttrs(size, bold, rgba) {
  const a = $.NSMutableDictionary.dictionary;
  a.setObjectForKey(bold ? $.NSFont.boldSystemFontOfSize(size) : $.NSFont.systemFontOfSize(size), $.NSFontAttributeName);
  if (rgba) a.setObjectForKey($.NSColor.colorWithSRGBRedGreenBlueAlpha(rgba[0], rgba[1], rgba[2], rgba[3]), $.NSForegroundColorAttributeName);
  return a;
}
function textWidth(text, attrs) { return $(text).sizeWithAttributes(attrs).width; }
`;

/** {paths, passwords} → per-file info, or an error string for files that can't be read. */
export const INFO = `${HELPERS}
function main(input) {
  return input.paths.map((path) => {
    const doc = $.PDFDocument.alloc.initWithURL(fileURL(path));
    if (!doc || doc.isNil()) return { path, error: "Not a readable PDF" };
    const locked = doc.isLocked && !(input.passwords[path] && doc.unlockWithPassword(input.passwords[path]));
    const info = { path, encrypted: !!doc.isEncrypted, locked: !!locked, pages: Number(doc.pageCount) };
    if (locked) return info;
    let chars = 0;
    for (let i = 0; i < Math.min(Number(doc.pageCount), 3); i++) chars += str(doc.pageAtIndex(i).string).trim().length;
    const first = Number(doc.pageCount) > 0 ? pageSize(doc.pageAtIndex(0)) : { w: 0, h: 0 };
    return Object.assign(info, attributesOf(doc), { textChars: chars, width: first.w, height: first.h, allowsCopying: !!doc.allowsCopying });
  });
}`;

/**
 * {sources: [{path, password}], outputs: [{path, pages: [{s, p, rotate}], protect, attributes, keepSource}]}.
 * With keepSource the single source document is saved as a whole (keeps bookmarks and links);
 * otherwise pages are copied into a new document.
 */
export const ASSEMBLE = `${HELPERS}
function main(input) {
  const docs = input.sources.map((s) => openPdf(s.path, s.password));
  let done = 0;
  const total = input.outputs.length;
  return input.outputs.map((out) => {
    let doc;
    if (out.keepSource) {
      doc = docs[0];
      out.pages.forEach((pg) => { if (pg.rotate) { const page = doc.pageAtIndex(pg.p); page.setRotation((Number(page.rotation) + pg.rotate + 360) % 360); } });
    } else {
      doc = $.PDFDocument.alloc.init;
      out.pages.forEach((pg, i) => {
        const page = docs[pg.s].pageAtIndex(pg.p).copy;
        if (pg.rotate) page.setRotation((Number(page.rotation) + pg.rotate + 360) % 360);
        doc.insertPageAtIndex(page, i);
      });
      if (out.attributesFrom !== undefined) setAttributes(doc, attributesOf(docs[out.attributesFrom]));
    }
    setAttributes(doc, out.attributes);
    save(doc, out.path, out.protect);
    done += 1;
    progress(done / total);
    return Number(doc.pageCount);
  });
}`;

/**
 * {input, password, output, dpi, quality}. Pages that are only an image (scans, photos) are re-encoded as
 * JPEG at the given resolution; pages with real text are copied unchanged, so text stays sharp.
 * (PDFKit ignores Quartz filters and its own JPEG options when saving, so this is done by hand.)
 */
export const COMPRESS = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const out = $.PDFDocument.alloc.init;
  const props = $.NSMutableDictionary.dictionary;
  props.setObjectForKey($(input.quality), $.NSImageCompressionFactor);
  let reencoded = 0;
  const total = Number(doc.pageCount);
  for (let i = 0; i < total; i++) {
    const page = doc.pageAtIndex(i);
    if (str(page.string).trim()) {
      out.insertPageAtIndex(page.copy, i);
    } else {
      const size = pageSize(page);
      const jpeg = renderPage(page, input.dpi).representationUsingTypeProperties($.NSBitmapImageFileTypeJPEG, props);
      const image = $.NSImage.alloc.initWithData(jpeg);
      image.setSize($.NSMakeSize(size.w, size.h));
      out.insertPageAtIndex($.PDFPage.alloc.initWithImage(image), i);
      reencoded += 1;
    }
    progress((i + 1) / total);
  }
  setAttributes(out, attributesOf(doc));
  save(out, input.output);
  return reencoded;
}`;

/** {images, output, pageSize: "image"|"a4"|"letter", margin} → one page per image. */
export const IMAGES_TO_PDF = `${HELPERS}
function main(input) {
  const sizes = { a4: [595.28, 841.89], letter: [612, 792] };
  const ctx = $.CGPDFContextCreateWithURL(fileURL(input.output), null, $());
  if (!ctx) fail("command-failed", "Couldn't create the PDF");
  input.images.forEach((path, i) => {
    const image = $.NSImage.alloc.initWithContentsOfFile(path);
    if (!image || image.isNil() || image.size.width === 0) { $.CGPDFContextClose(ctx); fail("not-supported", path.split("/").pop() + " isn't a readable image"); }
    const iw = image.size.width, ih = image.size.height;
    let pw = iw, ph = ih, m = 0;
    if (sizes[input.pageSize]) {
      [pw, ph] = sizes[input.pageSize];
      if (iw > ih) [pw, ph] = [ph, pw];
      m = input.margin || 0;
    }
    const scale = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih);
    const w = iw * scale, h = ih * scale;
    $.CGPDFContextBeginPage(ctx, boxDict(pw, ph));
    const g = $.NSGraphicsContext.graphicsContextWithCGContextFlipped(ctx, false);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.setCurrentContext(g);
    image.drawInRectFromRectOperationFraction($.NSMakeRect((pw - w) / 2, (ph - h) / 2, w, h), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
    $.NSGraphicsContext.restoreGraphicsState;
    $.CGPDFContextEndPage(ctx);
    progress((i + 1) / input.images.length);
  });
  $.CGPDFContextClose(ctx);
  return input.images.length;
}`;

/** {input, password, pages, dpi, format: "png"|"jpeg", quality, outDir, baseName} → file names written. */
export const RENDER = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const type = input.format === "jpeg" ? $.NSBitmapImageFileTypeJPEG : $.NSBitmapImageFileTypePNG;
  const props = $.NSMutableDictionary.dictionary;
  if (input.format === "jpeg") props.setObjectForKey($(input.quality / 100), $.NSImageCompressionFactor);
  const digits = String(Number(doc.pageCount)).length;
  const names = [];
  input.pages.forEach((p, i) => {
    const rep = renderPage(doc.pageAtIndex(p), input.dpi);
    const name = input.baseName + " " + String(p + 1).padStart(digits, "0") + (input.format === "jpeg" ? ".jpg" : ".png");
    const data = rep.representationUsingTypeProperties(type, props);
    if (!data.writeToFileOptionsError(input.outDir + "/" + name, 0, null)) fail("command-failed", "Couldn't write " + name);
    names.push(name);
    progress((i + 1) / input.pages.length);
  });
  return names;
}`;

/** {input, password} → the text of every page. */
export const TEXT = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const pages = [];
  for (let i = 0; i < Number(doc.pageCount); i++) pages.push(str(doc.pageAtIndex(i).string));
  return pages;
}`;

/** {paths, languages, fast} → recognized text per image. */
export const OCR_IMAGES = `${HELPERS}
ObjC.import("Vision");
function main(input) {
  return input.paths.map((path, i) => {
    const handler = $.VNImageRequestHandler.alloc.initWithURLOptions(fileURL(path), $());
    const lines = recognize(handler, input.languages, input.fast);
    progress((i + 1) / input.paths.length);
    return { path, text: linesToText(lines), lines: lines.length };
  });
}`;

/** {languages, fast} → text of the image on the clipboard (a screenshot), or null when there is none. */
export const OCR_CLIPBOARD = `${HELPERS}
ObjC.import("Vision");
function main(input) {
  const image = $.NSImage.alloc.initWithPasteboard($.NSPasteboard.generalPasteboard);
  if (!image || image.isNil()) return null;
  const cg = image.CGImageForProposedRectContextHints(null, null, null);
  if (!cg) return null;
  const handler = $.VNImageRequestHandler.alloc.initWithCGImageOptions(cg, $());
  return linesToText(recognize(handler, input.languages, input.fast));
}`;

/**
 * {input, password, languages, fast, dpi, output, skipTextPages} → text per page. With output, writes a
 * searchable copy: each original page redrawn with the recognized text as an invisible layer on top.
 */
export const OCR_PDF = `${HELPERS}
ObjC.import("Vision");
function main(input) {
  const doc = openPdf(input.input, input.password);
  const ctx = input.output ? $.CGPDFContextCreateWithURL(fileURL(input.output), null, $()) : null;
  if (input.output && !ctx) fail("command-failed", "Couldn't create the PDF");
  const texts = [];
  for (let i = 0; i < Number(doc.pageCount); i++) {
    const page = doc.pageAtIndex(i);
    const existing = str(page.string).trim();
    let lines = [];
    if (existing && input.skipTextPages) {
      texts.push(existing);
    } else {
      const rep = renderPage(page, input.dpi);
      const handler = $.VNImageRequestHandler.alloc.initWithCGImageOptions(rep.CGImage, $());
      lines = recognize(handler, input.languages, input.fast);
      texts.push(linesToText(lines));
    }
    if (ctx) {
      const size = pageSize(page);
      $.CGPDFContextBeginPage(ctx, boxDict(size.w, size.h));
      page.drawWithBoxToContext(0, ctx);
      $.CGContextSetTextDrawingMode(ctx, 3);
      for (const l of lines) {
        const h = l.h * size.h;
        const attrs = textAttrs(Math.max(1, h * 0.85), false, null);
        const natural = textWidth(l.text, attrs);
        const target = l.w * size.w;
        $.CGContextSaveGState(ctx);
        $.CGContextTranslateCTM(ctx, l.x * size.w, l.y * size.h + h * 0.15);
        if (natural > 0) $.CGContextScaleCTM(ctx, target / natural, 1);
        drawText(ctx, l.text, attrs, 0, 0);
        $.CGContextRestoreGState(ctx);
      }
      $.CGContextSetTextDrawingMode(ctx, 0);
      $.CGPDFContextEndPage(ctx);
    }
    progress((i + 1) / Number(doc.pageCount));
  }
  if (ctx) $.CGPDFContextClose(ctx);
  return texts;
}`;

/**
 * {input, password, output, watermark: {text, size, opacity, angle, rgb}, numbers: {format, position, start, size}}.
 * Redraws every page with the stamp on top. Links and form fields aren't carried over.
 */
export const STAMP = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const ctx = $.CGPDFContextCreateWithURL(fileURL(input.output), null, $());
  if (!ctx) fail("command-failed", "Couldn't create the PDF");
  const total = Number(doc.pageCount);
  for (let i = 0; i < total; i++) {
    const page = doc.pageAtIndex(i);
    const size = pageSize(page);
    $.CGPDFContextBeginPage(ctx, boxDict(size.w, size.h));
    page.drawWithBoxToContext(0, ctx);
    const wm = input.watermark;
    if (wm) {
      const rgb = wm.rgb || [0.5, 0.5, 0.5];
      const attrs = textAttrs(wm.size, true, [rgb[0], rgb[1], rgb[2], wm.opacity]);
      const w = textWidth(wm.text, attrs);
      $.CGContextSaveGState(ctx);
      $.CGContextTranslateCTM(ctx, size.w / 2, size.h / 2);
      $.CGContextRotateCTM(ctx, (wm.angle * Math.PI) / 180);
      drawText(ctx, wm.text, attrs, -w / 2, -wm.size / 2);
      $.CGContextRestoreGState(ctx);
    }
    const nb = input.numbers;
    if (nb) {
      const label = nb.format.split("{n}").join(String(nb.start + i)).split("{total}").join(String(nb.start + total - 1));
      const attrs = textAttrs(nb.size, false, [0.2, 0.2, 0.2, 1]);
      const w = textWidth(label, attrs);
      const margin = 28;
      const [v, hpos] = nb.position.split("-");
      const x = hpos === "left" ? margin : hpos === "right" ? size.w - margin - w : (size.w - w) / 2;
      const y = v === "top" ? size.h - margin - nb.size : margin;
      drawText(ctx, label, attrs, x, y);
    }
    $.CGPDFContextEndPage(ctx);
    progress((i + 1) / total);
  }
  $.CGPDFContextClose(ctx);
  return total;
}`;

/** {input, password} → form fields. */
export const FORM_FIELDS = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const fields = [];
  for (let i = 0; i < Number(doc.pageCount); i++) {
    const annots = doc.pageAtIndex(i).annotations;
    for (let j = 0; j < Number(annots.count); j++) {
      const a = annots.objectAtIndex(j);
      const type = str(a.widgetFieldType);
      if (!type) continue;
      fields.push({ page: i + 1, name: str(a.fieldName), type: type.replace(/^\\/?/, ""), value: str(a.widgetStringValue), readOnly: !!a.isReadOnly });
    }
  }
  return fields;
}`;

/** Test helper: a PDF whose pages say "Page N" plus optional extra text. {output, pages, text} */
export const MAKE_TEST_PDF = `${HELPERS}
function main(input) {
  const ctx = $.CGPDFContextCreateWithURL(fileURL(input.output), null, $());
  for (let i = 1; i <= input.pages; i++) {
    $.CGPDFContextBeginPage(ctx, boxDict(612, 792));
    drawText(ctx, "Page " + i + (input.text ? " " + input.text : ""), textAttrs(40, false, [0, 0, 0, 1]), 72, 600);
    $.CGPDFContextEndPage(ctx);
  }
  $.CGPDFContextClose(ctx);
  return input.pages;
}`;

/**
 * {input, password, output, terms, dpi} → a copy where every occurrence of the terms is covered by a
 * black box and each page is flattened to an image, so no text survives underneath.
 */
export const REDACT = `${HELPERS}
function main(input) {
  const doc = openPdf(input.input, input.password);
  const boxes = {};
  for (const term of input.terms) {
    const found = doc.findStringWithOptions($(term), 1);
    for (let i = 0; i < Number(found.count); i++) {
      const sel = found.objectAtIndex(i);
      const pages = sel.pages;
      for (let j = 0; j < Number(pages.count); j++) {
        const page = pages.objectAtIndex(j);
        const index = Number(doc.indexForPage(page));
        const b = sel.boundsForPage(page);
        (boxes[index] = boxes[index] || []).push([b.origin.x - 1, b.origin.y - 1, b.size.width + 2, b.size.height + 2]);
      }
    }
  }
  const out = $.PDFDocument.alloc.init;
  let covered = 0;
  const total = Number(doc.pageCount);
  for (let i = 0; i < total; i++) {
    const page = doc.pageAtIndex(i);
    const b = page.boundsForBox(0);
    const scale = input.dpi / 72;
    const W = Math.round(b.size.width * scale), H = Math.round(b.size.height * scale);
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, W, H, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
    const g = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.setCurrentContext(g);
    $.NSColor.whiteColor.setFill;
    $.NSRectFill($.NSMakeRect(0, 0, W, H));
    const ctx = g.CGContext;
    $.CGContextScaleCTM(ctx, scale, scale);
    $.CGContextTranslateCTM(ctx, -b.origin.x, -b.origin.y);
    page.drawWithBoxToContext(0, ctx);
    $.NSColor.blackColor.setFill;
    for (const r of boxes[i] || []) {
      $.NSRectFill($.NSMakeRect(r[0], r[1], r[2], r[3]));
      covered += 1;
    }
    g.flushGraphics;
    $.NSGraphicsContext.restoreGraphicsState;
    const image = $.NSImage.alloc.initWithSize($.NSMakeSize(b.size.width, b.size.height));
    image.addRepresentation(rep);
    const np = $.PDFPage.alloc.initWithImage(image);
    np.setRotation(Number(page.rotation));
    out.insertPageAtIndex(np, i);
    progress((i + 1) / total);
  }
  save(out, input.output);
  return covered;
}`;
