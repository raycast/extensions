import { describe, expect, it } from "vitest";
import { parseOffset, parseSettings, parseTodayWidgetOrder, resolveLocation } from "../preferences";
import { buildQiblaCompassSvgDataUri, calculateQiblaInfo, formatQiblaBearing } from "../qibla";

describe("qibla direction and distance", () => {
  it("calculates accurate bearings and Kaaba distances for major global cities", () => {
    const riyadh = calculateQiblaInfo(24.7136, 46.6753);
    expect(riyadh.bearingDegrees).toBeGreaterThan(240);
    expect(riyadh.bearingDegrees).toBeLessThan(248);
    expect(riyadh.cardinalEn).toBe("WSW");
    expect(riyadh.distanceKm).toBeGreaterThan(770);
    expect(riyadh.distanceKm).toBeLessThan(810);
    expect(riyadh.isAtKaaba).toBe(false);

    const london = calculateQiblaInfo(51.5072, -0.1276);
    expect(london.bearingDegrees).toBeGreaterThan(117);
    expect(london.bearingDegrees).toBeLessThan(121);
    expect(london.cardinalEn).toBe("ESE");

    const newYork = calculateQiblaInfo(40.7128, -74.006);
    expect(newYork.bearingDegrees).toBeGreaterThan(56);
    expect(newYork.bearingDegrees).toBeLessThan(61);
    expect(newYork.cardinalEn).toBe("ENE");

    const makkah = calculateQiblaInfo(21.4225, 39.8262);
    expect(makkah.isAtKaaba).toBe(true);
    expect(makkah.distanceKm).toBeLessThan(0.1);
  });

  it("formats Qibla bearing and generates a valid base64 SVG compass URI", () => {
    const info = calculateQiblaInfo(24.7136, 46.6753);
    expect(formatQiblaBearing(info, "en", "latn")).toContain("WSW");
    expect(formatQiblaBearing(info, "ar", "arab")).toContain("غرب جنوب غرب");

    const uri = buildQiblaCompassSvgDataUri(info.bearingDegrees, "244.6° WSW");
    expect(uri.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const decoded = Buffer.from(uri.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    expect(decoded).toContain("<svg");
    expect(decoded).toContain("244.6° WSW");
  });
});

describe("preferences and location resolution", () => {
  it("resolves preset cities, custom coordinates, missing location, and invalid coordinates", () => {
    expect(resolveLocation({ city: "none" })).toEqual({ status: "no-location" });
    expect(resolveLocation({ city: "custom" })).toEqual({ status: "no-location" });

    const riyadh = resolveLocation({ city: "riyadh" }, "en");
    expect(riyadh.status).toBe("ok");
    if (riyadh.status === "ok") {
      expect(riyadh.location.displayName).toBe("Riyadh");
      expect(riyadh.location.source).toBe("preset");
    }

    const riyadhAr = resolveLocation({ city: "riyadh" }, "ar");
    if (riyadhAr.status === "ok") {
      expect(riyadhAr.location.displayName).toBe("الرياض");
    }

    const overridden = resolveLocation({ city: "riyadh", locationName: "Home" }, "en");
    if (overridden.status === "ok") {
      expect(overridden.location.displayName).toBe("Home");
    }

    const customOk = resolveLocation({
      city: "custom",
      latitude: "24.7136",
      longitude: "46.6753",
      locationName: "Office",
    });
    expect(customOk.status).toBe("ok");
    if (customOk.status === "ok") {
      expect(customOk.location.latitude).toBeCloseTo(24.7136, 4);
      expect(customOk.location.displayName).toBe("Office");
    }

    expect(resolveLocation({ city: "custom", latitude: "95", longitude: "46.6" })).toEqual({
      status: "invalid-coordinates",
    });
    expect(resolveLocation({ city: "custom", latitude: "abc", longitude: "46.6" })).toEqual({
      status: "invalid-coordinates",
    });
    expect(resolveLocation({ city: "custom", latitude: "24.7" })).toEqual({
      status: "invalid-coordinates",
    });
  });

  it("clamps offsets to [-30, 30] and parses settings with safe defaults", () => {
    expect(parseOffset(undefined)).toBe(0);
    expect(parseOffset("abc")).toBe(0);
    expect(parseOffset("-50")).toBe(-30);
    expect(parseOffset("45")).toBe(30);
    expect(parseOffset("-7")).toBe(-7);

    const defaults = parseSettings({});
    expect(defaults.method).toBe("UmmAlQura");
    expect(defaults.asrSchool).toBe("standard");
    expect(defaults.timeFormat).toBe("12h");
    expect(defaults.language).toBe("en");
    expect(defaults.fridayJumah).toBe(true);
    expect(defaults.hijriDayStart).toBe("maghrib");

    expect(parseTodayWidgetOrder(undefined)).toBe("next-first");
    expect(parseTodayWidgetOrder("chronological")).toBe("chronological");
  });
});
