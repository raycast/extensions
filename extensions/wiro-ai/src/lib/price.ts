import { allParameters, isFileParameter } from "./params";
import type { PriceEntry, WiroModel } from "./wiro";
import { formatUsd } from "./wiro";

// The price shown before a run, worked out the way Wiro bills it (adapted from
// the Wiro AI browser extension, Wiro-Extension-Core).
//
// - The row: Wiro bills with the first row whose values all match the run's
//   settings. When any row counts files (QUANTITY:n), it bills with the valid
//   row that has the highest total count at or below what the run sends.
// - The charge per method: per-run is the price, per-output-file the price per
//   output file a run makes (each input image adds the row's priceInput to it),
//   per-input-character per prompt character,
//   per-input-audio-second and per-input-video-second per second of input audio
//   or video (each input at most the row's maxSeconds), per-output-video-second
//   per second of output video, per-output-megapixel per 1024 x 1024 block,
//   per-run-second per second of run time, and a run that matches no row, or a
//   row whose method Wiro does not bill by, is billed for its run time.

export interface PriceQuote {
  /** The price for these settings after any discount, when it is known up front. */
  amount?: number;
  /** True when the amount is an estimate, a starting price or a rate. */
  approximate: boolean;
  /** "$0.20", "about $0.02", "from $0.10", "$0.0001 / character", "Free". */
  label: string;
  /** A longer sentence about how the run is billed. */
  note?: string;
  /** What the input images add to the price, on models where they do. */
  inputImages?: string;
  /** The caller's discount on this model, in percent. */
  discountPercent?: number;
}

export interface QuoteContext {
  /** Characters of the prompt, for per-character prices. */
  promptChars?: number;
  /** Seconds of the input audio or video, when known. */
  mediaSeconds?: number;
}

interface Row {
  price: number;
  priceMethod: string;
  inputs: Record<string, unknown>;
  note?: string;
  priceExtra?: number;
  /** On a price per output file: what each input image adds to every output file. */
  priceInput?: number;
  /** On a price per second of input audio or video: the most seconds each input counts. */
  maxSeconds?: number;
}

const RUN_TIME = "No fixed price for these settings. The charge follows the run time.";

function positive(value: unknown): number | undefined {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

/** A model's price list as rows; Tool/List sends it as a JSON string and Tool/Detail as an array. */
export function priceRows(model: Pick<WiroModel, "dynamicprice">): Row[] {
  let value: unknown = model.dynamicprice;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = [];
    }
  }
  if (!Array.isArray(value)) return [];
  return (value as PriceEntry[])
    .filter((row) => row && typeof row === "object" && typeof row.priceMethod === "string")
    .map((row) => {
      const extra = row as PriceEntry & { priceExtra?: unknown; priceInput?: unknown; maxSeconds?: unknown };
      return {
        price: Number(row.price) || 0,
        priceMethod: String(row.priceMethod),
        inputs: (row.inputs ?? {}) as Record<string, unknown>,
        note: typeof row.note === "string" && row.note.trim() ? row.note.replace(/\s+/g, " ").trim() : undefined,
        priceExtra: positive(extra.priceExtra),
        priceInput: positive(extra.priceInput),
        maxSeconds: positive(extra.maxSeconds),
      };
    });
}

function quantityOf(value: unknown): number | null {
  const match = /^QUANTITY:(\d+)$/.exec(String(value));
  return match ? Number(match[1]) : null;
}

function countOf(value: unknown): number {
  if (value === undefined || value === null || value === "") return 0;
  if (Array.isArray(value)) return value.filter((item) => item !== undefined && item !== null && item !== "").length;
  return 1;
}

// Wiro compares loosely: 5 matches "5".
function sameValue(expected: unknown, actual: unknown): boolean {
  if (actual === undefined || actual === null) return false;
  if (typeof expected === "number") return Number(actual) === expected;
  return String(actual).toLowerCase() === String(expected).toLowerCase();
}

const hasQuantity = (row: Row): boolean => Object.values(row.inputs).some((value) => quantityOf(value) !== null);

/** The row Wiro bills these settings with, or undefined when none applies. */
export function matchingRow(rows: Row[], params: Record<string, unknown>): Row | undefined {
  if (!rows.some(hasQuantity)) {
    return rows.find((row) => Object.entries(row.inputs).every(([key, expected]) => sameValue(expected, params[key])));
  }
  let best: Row | undefined;
  let bestScore = -1;
  for (const row of rows) {
    let score = 0;
    let valid = true;
    for (const [key, expected] of Object.entries(row.inputs)) {
      const quantity = quantityOf(expected);
      if (quantity === null ? !sameValue(expected, params[key]) : quantity > countOf(params[key])) {
        valid = false;
        break;
      }
      score += quantity ?? 0;
    }
    if (valid && score > bestScore) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}

// The fields that hold a run's input images. A mask or a markup shows where to edit one, so it is not counted.
const IMAGE_FIELDS = ["inputImage", "inputImageUrl", "inputImageMultiple", "inputImageUrlMultiple"];

const isBlank = (value: unknown): boolean => value === undefined || value === null || String(value).trim() === "";

/** How many input files a field holds: each entry of a list, each http(s) address of a text with commas, else one. */
function filesIn(value: unknown): number {
  if (Array.isArray(value)) return value.filter((entry) => !isBlank(entry)).length;
  if (isBlank(value)) return 0;
  const parts = String(value)
    .split(",")
    .filter((part) => !isBlank(part));
  return parts.every((part) => /^\s*https?:\/\//i.test(part)) ? parts.length : 1;
}

// What two models leave out of a run. Kandinsky ImageSR 2.0 takes this many images at each maximum size, and Wan 2.7
// Image makes at most 4 images while enableSequential is off.
const IMAGES_TAKEN: Record<string, number> = { "2K": 100, "4K": 40, "8K": 8 };
const SEPARATE_IMAGES = 4;

/**
 * How many output files a run makes: the count setting, else one for each size in targetSizes, else one for each input
 * file on a model without a prompt, such as a converter, else one.
 */
function outputCount(model: Pick<WiroModel, "parameters">, params: Record<string, unknown>): number {
  for (const key of [
    "samples",
    "n",
    "maxImages",
    "max_images",
    "numberOfImages",
    "numImages",
    "numOutputs",
    "numberOfOutputs",
    "count",
    "batchSize",
    "numberOfVideos",
  ]) {
    const value = Number(params[key]);
    if (!Number.isFinite(value) || value <= 0) continue;
    const separate = !isBlank(params.enableSequential) && String(params.enableSequential) !== "true";
    return Math.max(1, Math.min(Math.floor(value), separate ? SEPARATE_IMAGES : value));
  }
  const sizes = Array.isArray(params.targetSizes) ? params.targetSizes : String(params.targetSizes ?? "").split(/[;,]/);
  const listed = sizes.filter((size) => !isBlank(size)).length;
  if (listed > 0) return listed;
  const items = allParameters(model);
  if (items.some((item) => item.id === "prompt")) return 1;
  const files = items.filter(isFileParameter).reduce((total, item) => total + filesIn(params[item.id]), 0);
  return Math.max(1, Math.min(files, IMAGES_TAKEN[String(params.maxSize)] ?? files));
}

function durationParam(params: Record<string, unknown>): number | undefined {
  for (const key of ["duration", "durationSeconds", "length", "seconds", "videoLength", "videoDuration"]) {
    const value = Number(params[key]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}

function runTimeQuote(model: Pick<WiroModel, "approximatelycost" | "cps">, scale: number): PriceQuote {
  const estimate = positive(model.approximatelycost);
  if (estimate !== undefined) {
    const amount = estimate * scale;
    return {
      amount,
      approximate: true,
      label: `about ${formatUsd(amount)}`,
      note: `${RUN_TIME} Past runs averaged ${formatUsd(amount)}.`,
    };
  }
  const perSecond = positive(model.cps);
  if (perSecond !== undefined) {
    return {
      approximate: true,
      label: `${formatUsd(perSecond * scale)} / second`,
      note: `${formatUsd(perSecond * scale)} per second of run time.`,
    };
  }
  return { approximate: true, label: "by run time", note: RUN_TIME };
}

function rowQuote(
  row: Row,
  model: Pick<WiroModel, "parameters">,
  params: Record<string, unknown>,
  context: QuoteContext,
): PriceQuote {
  const price = row.price;
  const say = (sentence: string): string => row.note ?? sentence;

  switch (row.priceMethod) {
    case "per-run":
      if (price === 0) return { amount: 0, approximate: false, label: "Free", note: say("Free to run right now.") };
      return { amount: price, approximate: false, label: formatUsd(price), note: say(`${formatUsd(price)} per run.`) };
    case "per-output-file": {
      const count = outputCount(model, params);
      const images = IMAGE_FIELDS.reduce((total, field) => total + filesIn(params[field]), 0);
      const each = price + images * (row.priceInput ?? 0);
      const inputImages = inputImageText(row.priceInput ?? 0, images, count);
      if (each === 0) {
        return { amount: 0, approximate: false, label: "Free", note: say("Free to run right now."), inputImages };
      }
      const amount = each * count;
      return {
        amount,
        approximate: false,
        label: count > 1 ? `${formatUsd(amount)} for ${count} output files` : formatUsd(amount),
        note: say(`${formatUsd(each)} per output file.`),
        inputImages,
      };
    }
    case "per-input-character": {
      const chars = context.promptChars ?? 0;
      if (chars === 0) {
        return {
          approximate: true,
          label: `${formatUsd(price)} / character`,
          note: say(`${formatUsd(price)} per prompt character.`),
        };
      }
      const amount = price * chars;
      return {
        amount,
        approximate: false,
        label: `${formatUsd(amount)} for ${chars.toLocaleString("en-US")} characters`,
        note: say(`${formatUsd(price)} per prompt character.`),
      };
    }
    case "per-input-audio-second":
    case "per-input-video-second":
      return inputLengthQuote(row, context);
    case "per-output-video-second": {
      const length = durationParam(params);
      if (length === undefined) {
        return {
          approximate: true,
          label: `${formatUsd(price)} / video second`,
          note: say(`${formatUsd(price)} per second of output video.`),
        };
      }
      const amount = price * length;
      return {
        amount,
        approximate: false,
        label: formatUsd(amount),
        note: say(`${formatUsd(price)} per second of output video.`),
      };
    }
    case "per-output-megapixel":
      return {
        amount: price,
        approximate: true,
        label: `from ${formatUsd(price)}`,
        note: say(`${formatUsd(price)} for an output image up to 1024 x 1024 pixels, more for larger images.`),
      };
    case "per-run-second":
      return {
        approximate: true,
        label: `${formatUsd(price)} / second`,
        note: say(`${formatUsd(price)} per second of run time.`),
      };
    case "per-total-token":
      return { approximate: true, label: "by tokens", note: say("Billed per input and output token.") };
    case "reported-price":
      return price > 0
        ? { amount: price, approximate: true, label: `about ${formatUsd(price)}`, note: say("Set when the run ends.") }
        : { approximate: true, label: "set when the run ends", note: say("Set when the run ends.") };
    case "per-realtime-turn":
      return { approximate: true, label: "per conversation turn", note: say("Billed turn by turn in a live session.") };
    default:
      return { approximate: true, label: "by run time", note: RUN_TIME };
  }
}

/** What a run's input images add to a price per output file; undefined when they add nothing. */
function inputImageText(priceInput: number, images: number, count: number): string | undefined {
  if (priceInput <= 0) return undefined;
  const adds = `${formatUsd(priceInput)} to every output file.`;
  if (images === 0) return `Each input image adds ${adds}`;
  const included = `This includes ${formatUsd(priceInput * images * count)} for`;
  return images === 1
    ? `${included} 1 input image, which adds ${adds}`
    : `${included} ${images} input images. Each adds ${adds}`;
}

// A price per second of input audio or video. A row's maxSeconds caps each
// input: its runner keeps only that much of a longer one, so Wiro bills only
// that much.
function inputLengthQuote(row: Row, context: QuoteContext): PriceQuote {
  const price = row.price;
  const media = row.priceMethod === "per-input-video-second" ? "video" : "audio";
  const cap = row.maxSeconds;
  const length = context.mediaSeconds;
  const rate = row.note ?? `${formatUsd(price)} per second of input ${media}.`;
  if (length === undefined) {
    return {
      approximate: true,
      label: `${formatUsd(price)} / ${media} second`,
      note: cap === undefined ? rate : `${rate} Each input counts at most ${cap} seconds.`,
    };
  }
  const counted = cap === undefined ? length : Math.min(length, cap);
  const amount = price * counted;
  return {
    amount,
    approximate: true,
    label: `about ${formatUsd(amount)} for ${Math.round(counted)} seconds of input ${media}`,
    note:
      cap !== undefined && length > cap
        ? `${rate} Only the first ${cap} seconds of each input are processed and billed.`
        : rate,
  };
}

function scaleRow(row: Row, scale: number): Row {
  if (scale === 1) return row;
  return {
    ...row,
    price: row.price * scale,
    priceExtra: row.priceExtra === undefined ? undefined : row.priceExtra * scale,
    priceInput: row.priceInput === undefined ? undefined : row.priceInput * scale,
  };
}

/** The model's discount in percent, or undefined when it has none. */
function discountOf(model: Pick<WiroModel, "discount">): number | undefined {
  const percent = positive(model.discount);
  return percent !== undefined && percent <= 100 ? percent : undefined;
}

const offText = (percent: number): string => `(${Math.round(percent)}% off)`;

/** The price of a run with these parameters, after the caller's discount when Tool/Detail sent one. */
export function quote(
  model: Pick<WiroModel, "dynamicprice" | "approximatelycost" | "cps" | "discount" | "parameters">,
  params: Record<string, unknown>,
  context: QuoteContext = {},
): PriceQuote {
  const percent = discountOf(model);
  // Nothing is charged after a 100% discount, however the model is priced.
  if (percent === 100) {
    return { amount: 0, approximate: false, label: "Free", note: "Free to run right now.", discountPercent: percent };
  }
  const scale = 1 - (percent ?? 0) / 100;
  const rows = priceRows(model);
  let result: PriceQuote;
  if (rows.length === 0) {
    result = runTimeQuote(model, scale);
  } else {
    const row = matchingRow(rows, params);
    result = row ? rowQuote(scaleRow(row, scale), model, params, context) : runTimeQuote(model, scale);
  }
  return percent === undefined ? result : { ...result, discountPercent: percent };
}

/** The price a form shows before a run, with what the input images add to it. */
export function priceLine(price: PriceQuote): string {
  const line = price.discountPercent ? `${price.label} ${offText(price.discountPercent)}` : price.label;
  return price.inputImages ? `${line}. ${price.inputImages}` : line;
}

/** The lowest fixed price in a model's price list after its discount, for the search list. */
export function startingPrice(
  model: Pick<WiroModel, "dynamicprice" | "discount">,
): { amount: number; method: string } | undefined {
  const scale = 1 - (discountOf(model) ?? 0) / 100;
  let lowest: { amount: number; method: string } | undefined;
  for (const row of priceRows(model)) {
    if ((row.priceMethod !== "per-run" && row.priceMethod !== "per-output-file") || row.price <= 0) continue;
    const amount = row.price * scale;
    if (!lowest || amount < lowest.amount) lowest = { amount, method: row.priceMethod };
  }
  return lowest;
}

/** The search list's price, after the model's discount: "from $0.035", "Free". */
export function shortStartingPrice(model: Pick<WiroModel, "dynamicprice" | "discount">): string | undefined {
  if (discountOf(model) === 100) return "Free";
  const lowest = startingPrice(model);
  return lowest && `from ${formatUsd(lowest.amount)}`;
}

/** "From $0.035 per output file", "From $0.06 per run (60% off)", for model details. */
export function startingPriceText(
  model: Pick<WiroModel, "dynamicprice" | "approximatelycost" | "discount">,
): string | undefined {
  const percent = discountOf(model);
  const off = percent === undefined ? "" : ` ${offText(percent)}`;
  if (percent === 100) return `Free${off}`;
  const lowest = startingPrice(model);
  if (lowest)
    return `From ${formatUsd(lowest.amount)} per ${lowest.method === "per-output-file" ? "output file" : "run"}${off}`;
  const estimate = positive(model.approximatelycost);
  return estimate === undefined ? undefined : `About ${formatUsd(estimate * (1 - (percent ?? 0) / 100))} per run${off}`;
}
