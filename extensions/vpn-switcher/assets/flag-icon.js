ObjC.import("AppKit");
// osascript -l JavaScript flag-icon.js <glyph.png> <flag sprite, or a flag emoji> <out base path> <dim 0|1> <index in the sprite> <layout>
// The sprite holds 64 px square flags, 16 a row.
// <layout> is "glyph size,badge centre,badge radius,gap cleared around it", in the 64 px icon.
// Writes <base>-light.png and <base>-dark.png: the provider's glyph with the flag in a round badge.
function run(argv) {
  const [glyphPath, flag, base, dim, index, layout] = argv;
  const glyph = $.NSImage.alloc.initWithContentsOfFile(glyphPath);
  const S = 64, [G, cx, r, gap] = layout.split(",").map(Number), cy = cx;
  for (const [name, color] of [["light", $.NSColor.blackColor], ["dark", $.NSColor.whiteColor]]) {
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null, S, S, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
    const ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.setCurrentContext(ctx);
    glyph.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, G, G), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
    color.set;
    $.NSRectFillUsingOperation($.NSMakeRect(0, 0, S, S), $.NSCompositingOperationSourceAtop);
    // Clear the old badge and the gap around it, then draw the flag in a circle.
    ctx.setCompositingOperation($.NSCompositingOperationClear);
    $.NSBezierPath.bezierPathWithOvalInRect($.NSMakeRect(cx - gap, cy - gap, gap * 2, gap * 2)).fill;
    ctx.setCompositingOperation($.NSCompositingOperationSourceOver);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSBezierPath.bezierPathWithOvalInRect($.NSMakeRect(cx - r, cy - r, r * 2, r * 2)).addClip;
    const image = $.NSImage.alloc.initWithContentsOfFile(flag);
    if (!image.isNil()) {
      const from = $.NSMakeRect((index % 16) * 64, image.size.height - (Math.floor(index / 16) + 1) * 64, 64, 64);
      image.drawInRectFromRectOperationFraction($.NSMakeRect(cx - r, cy - r, r * 2, r * 2), from, $.NSCompositingOperationSourceOver, 1);
    } else {
    const font = $.NSFont.fontWithNameSize("Apple Color Emoji", r * 3.4);
    const text = $(flag);
    const attrs = $.NSDictionary.dictionaryWithObjectForKey(font, $.NSFontAttributeName);
    // Cover the circle with the flag's centre.
    const bounds = text.boundingRectWithSizeOptionsAttributes($.NSMakeSize(1000, 1000), $.NSStringDrawingUsesLineFragmentOrigin | 1 << 3, attrs);
    text.drawAtPointWithAttributes($.NSMakePoint(cx - bounds.origin.x - bounds.size.width / 2, cy - bounds.origin.y - bounds.size.height / 2 - r * 0.45), attrs);
    }
    $.NSGraphicsContext.restoreGraphicsState;
    if (dim === "1") {
      ctx.setCompositingOperation($.NSCompositingOperationDestinationIn);
      $.NSColor.colorWithWhiteAlpha(0, 0.4).set;
      $.NSBezierPath.bezierPathWithOvalInRect($.NSMakeRect(cx - r, cy - r, r * 2, r * 2)).fill;
    }
    ctx.flushGraphics;
    $.NSGraphicsContext.restoreGraphicsState;
    rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({})).writeToFileAtomically(`${base}-${name}.png`, true);
  }
}
