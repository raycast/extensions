import { describe, expect, it } from "vitest";
import { buildQiblaCompassSvgDataUri } from "../qibla";
import { joinDisplayParts, orderProgressGauges, PDI, RLI, rtlDisplay, stripBidiControls } from "../rtl";

describe("Arabic RTL display and layout helpers", () => {
  it("wraps Arabic display strings with RLI/PDI without double-wrapping and leaves English untouched", () => {
    expect(rtlDisplay("11:47 AM · Riyadh", "en")).toBe("11:47 AM · Riyadh");
    expect(rtlDisplay("", "ar")).toBe("");

    const wrapped = rtlDisplay("11:47 ص · الرياض", "ar");
    expect(wrapped).toBe(`${RLI}11:47 ص · الرياض${PDI}`);
    expect(rtlDisplay(wrapped, "ar")).toBe(wrapped);
    expect(stripBidiControls(wrapped)).toBe("11:47 ص · الرياض");
  });

  it("joins display parts cleanly and isolates Arabic joined subtitles", () => {
    expect(joinDisplayParts(["4 Rajab 1448", undefined, "Riyadh"], " · ", "en")).toBe("4 Rajab 1448 · Riyadh");
    expect(joinDisplayParts(["4 رجب 1448", undefined, "الرياض"], " · ", "ar")).toBe(`${RLI}4 رجب 1448 · الرياض${PDI}`);
  });

  it("orders Prayer Progress gauges Left->Right for English and Right->Left for Arabic", () => {
    expect(orderProgressGauges("since-fajr", "until-dhuhr", "en")).toEqual(["since-fajr", "until-dhuhr"]);
    expect(orderProgressGauges("since-fajr", "until-dhuhr", "ar")).toEqual(["until-dhuhr", "since-fajr"]);
    expect(orderProgressGauges(null, "until-dhuhr", "ar")).toEqual(["until-dhuhr"]);
  });

  it("localizes Qibla compass SVG cardinals and RTL direction for Arabic", () => {
    const arUri = buildQiblaCompassSvgDataUri(244.6, "244.6° غرب جنوب غرب", "ar");
    const decoded = Buffer.from(arUri.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    expect(decoded).toContain(">ش<");
    expect(decoded).toContain(">ج<");
    expect(decoded).toContain(">ق<");
    expect(decoded).toContain(">غ<");
    expect(decoded).toContain('direction="rtl"');
  });
});
