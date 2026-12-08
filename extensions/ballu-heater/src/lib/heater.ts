import { logger } from "@chrismessina/raycast-logger";
import { DP, parseState } from "./dps";
import type { HeaterState, Level, Mode, RawDps, RoomSize, Timer, Unit } from "./dps";
import { HeaterError } from "./errors";
import { CAP, convert, formatTemp, isOverCap, nextTarget, planTarget, RANGE } from "./temperature";

const log = logger.child("[heater]");

/** How long setMode waits for a mode change's delayed side effects (e.g. the eco target rewrite) to arrive. */
export const MODE_SETTLE_MS = 1000;

/**
 * The end of the operation's budget that setMode keeps after a confirmed mode: the settle, a fresh query and a cap
 * write. An allowance, not a guarantee: the fresh query may first wait for an earlier unanswered query's reply, and
 * if the budget runs out the operation rejects (fail-closed) rather than report an unverified target.
 */
export const MODE_CLEANUP_RESERVE_MS = 2000;

export interface WriteOptions {
  /** Stop waiting for the echo this long before the operation's deadline. */
  reserveMs?: number;
}

export interface DeviceIO {
  /** Resolves once the state holds a complete snapshot, from a query reply or from pushes, whichever completes it. */
  get(): Promise<RawDps>;
  /**
   * A fresh read: sends a query and resolves only after that query's reply has been merged (under the query-mark
   * rule). Never answers from the cache. Rejects not-confirmed if the query fails, timeout at the deadline.
   */
  query(): Promise<RawDps>;
  /**
   * Sends the DPs and resolves with the newest state once every written DP's newest STATUS echo since the write began
   * equals the requested value. Query replies and cached values never confirm. Rejects not-confirmed at the deadline
   * (less `reserveMs`), and never repeats the write.
   */
  write(dps: RawDps, options?: WriteOptions): Promise<RawDps>;
  settle(ms: number): Promise<RawDps>;
  /** Makes any tuyapi retry still scheduled a dead end, so nothing more reaches the heater on this connection. */
  neuter(): void;
}

export interface HeaterSettings {
  displayUnit: "follow" | Unit;
  preventOverheating: boolean;
}

export interface OpResult {
  state: HeaterState;
  notes: string[];
}

const NUMBER_PATTERN = /^\s*-?\d+(\.\d+)?\s*$/;

const targetDp = (unit: Unit) => (unit === "f" ? DP.tempSetF : DP.tempSetC);

export class Heater {
  /** Whether this connection has read a full snapshot yet. One Heater lives for one connection. */
  private hasRead = false;

  constructor(
    private readonly io: DeviceIO,
    private readonly settings: HeaterSettings,
  ) {}

  displayUnit(state: HeaterState): Unit {
    return this.settings.displayUnit === "follow" ? state.unit : this.settings.displayUnit;
  }

  async getState(): Promise<HeaterState> {
    const state = parseState(await this.io.get());
    this.hasRead = true;
    return state;
  }

  private async write(dps: RawDps, options?: WriteOptions): Promise<HeaterState> {
    // An echo can carry only the written DPs, so the adapter needs a full snapshot to merge it into.
    if (!this.hasRead) await this.getState();
    return parseState(await this.io.write(dps, options));
  }

  private async writeOp(op: string, dps: RawDps, notes: string[] = []): Promise<OpResult> {
    log.debug("Operation started", { op, dps });
    const result = { state: await this.write(dps), notes };
    log.debug("Operation finished", { op, notes });
    return result;
  }

  /**
   * The only code that writes DP 1 = true. It first brings an over-cap target down to the cap, even when the heater is
   * already on, so turning on never leaves it heating above the cap. `state` must be the newest confirmed state.
   */
  private async powerOn(state: HeaterState, notes: string[]): Promise<HeaterState> {
    log.debug("Power-on gate: checking the cap first", {
      target: state.target,
      unit: state.unit,
      overCap: isOverCap(state),
      preventOverheating: this.settings.preventOverheating,
    });
    await this.ensureSafeTarget(state, notes);
    return this.write({ [DP.power]: true });
  }

  /** Turns the heater on when it is off, so a requested change is not silently ignored. */
  private async powerOnIfOff(state: HeaterState, notes: string[]): Promise<HeaterState> {
    if (state.power) return state;
    log.debug("Heater is off, turning it on first");
    const after = await this.powerOn(state, notes);
    notes.push("Turned the heater on");
    return after;
  }

  /** Writes the cap when the target is over it. The heater accepts target writes while it is off. */
  private async ensureSafeTarget(state: HeaterState, notes: string[]): Promise<HeaterState> {
    if (!this.settings.preventOverheating || !isOverCap(state)) return state;
    log.debug("Target is over the cap, writing the cap", { cap: CAP[state.unit], unit: state.unit });
    const after = await this.write({ [targetDp(state.unit)]: CAP[state.unit] });
    notes.push(this.capNote(state.unit, this.displayUnit(state)));
    return after;
  }

  /** States the cap that was actually written, in the heater's unit, converted to the display unit. */
  private capNote(heaterUnit: Unit, displayUnit: Unit): string {
    const shown = formatTemp(convert(CAP[heaterUnit], heaterUnit, displayUnit), displayUnit);
    return `Capped at ${shown}, Prevent overheating is on`;
  }

  /**
   * Writes and confirms the planned target first, then turns the heater on from that confirmed state, so a requested
   * value is never replaced by the cap. If the target isn't confirmed, nothing powers on. If power-on fails after it,
   * the error surfaces and the (safe) target stays.
   */
  private async applyTemperature(state: HeaterState, value: number, inputUnit?: Unit): Promise<OpResult> {
    const notes: string[] = [];
    const displayUnit = this.displayUnit(state);
    const requestedUnit = inputUnit ?? displayUnit;
    const plan = planTarget(value, requestedUnit, state.unit, this.settings.preventOverheating);
    log.debug("Target planned", {
      requested: value,
      requestedUnit,
      planned: plan.value,
      heaterUnit: plan.heaterUnit,
      capped: plan.capped,
      clampedTo: plan.clampedTo,
    });
    // A capped value is also below the range maximum, so the cap note alone explains it.
    if (plan.clampedTo && !plan.capped) {
      const limit = RANGE[state.unit][plan.clampedTo];
      const shown = formatTemp(convert(limit, state.unit, displayUnit), displayUnit);
      notes.push(`The heater's ${plan.clampedTo === "min" ? "lowest" : "highest"} setting is ${shown}`);
    }
    if (plan.capped) notes.push(this.capNote(state.unit, displayUnit));
    const confirmed = await this.write({ [targetDp(state.unit)]: plan.value });
    const powerNotes: string[] = [];
    const after = await this.powerOnIfOff(confirmed, powerNotes);
    const result = { state: after, notes: [...powerNotes, ...notes] };
    log.debug("Operation finished", { op: "applyTemperature", notes: result.notes });
    return result;
  }

  async setTemperature(input: string | number): Promise<OpResult> {
    // Never log the raw input: it is untrusted text and could be a pasted IP address or key.
    let value: number;
    if (typeof input === "string") {
      if (!NUMBER_PATTERN.test(input)) return this.rejectTemperature();
      value = Number(input);
    } else {
      value = input;
    }
    if (!Number.isFinite(value)) return this.rejectTemperature();
    log.debug("Operation started", { op: "setTemperature", value });
    return this.applyTemperature(await this.getState(), value);
  }

  private rejectTemperature(): never {
    log.debug("Operation rejected", { op: "setTemperature", reason: "invalid-temperature" });
    throw new HeaterError("invalid-temperature");
  }

  /**
   * Moves the target one step in the display unit: to the nearest heater setting that shows a different value, so the
   * step never rounds back to the current setting. The value is planned in the heater's unit, with no round trip.
   */
  async adjustTemperature(direction: 1 | -1): Promise<OpResult> {
    log.debug("Operation started", { op: "adjustTemperature", direction });
    const state = await this.getState();
    const next = nextTarget(state.target, state.unit, this.displayUnit(state), direction);
    return this.applyTemperature(state, next, state.unit);
  }

  async setMode(mode: Mode): Promise<OpResult> {
    log.debug("Operation started", { op: "setMode", mode });
    const state = await this.getState();
    const notes: string[] = [];
    await this.powerOnIfOff(state, notes);
    try {
      await this.write({ [DP.mode]: mode }, { reserveMs: MODE_CLEANUP_RESERVE_MS });
    } catch (e) {
      if (e instanceof HeaterError && e.code === "not-confirmed") {
        log.warn("Mode change not confirmed by the cutoff, neutering and skipping cleanup");
        // Not confirmed by the cutoff: put up the packet barrier at once and attempt no cleanup.
        // Accepted residual: a tuyapi _send retry of an already-confirmed mode packet can land during the cleanup
        // window and retrigger the mode cascade; reachable only under a network failure mid-write; on the tested
        // heater eco sets 77°F < cap. Accepted by the owner on 2026-12-07 (Codex gate r5).
        this.io.neuter();
      }
      throw e;
    }
    const result = await this.capAfterModeChange(notes);
    log.debug("Operation finished", { op: "setMode", notes: result.notes });
    return result;
  }

  /**
   * A mode change rewrites the target a moment later, so wait, then cap-check a fresh read: a query, never the cache,
   * since a mode that keeps the target sends no target push, and a lost connection must not pass off the pre-mode
   * target as current. The cap goes through the target write alone, which works whether the heater is on or off.
   */
  private async capAfterModeChange(notes: string[]): Promise<OpResult> {
    log.debug("Mode cleanup: settling", { settleMs: MODE_SETTLE_MS });
    await this.io.settle(MODE_SETTLE_MS);
    const after = parseState(await this.io.query());
    const overCap = this.settings.preventOverheating && isOverCap(after);
    log.debug("Mode cleanup: fresh read", { target: after.target, unit: after.unit, overCap, capWritten: overCap });
    if (overCap) {
      notes.push(this.capNote(after.unit, this.displayUnit(after)));
      return this.writeOp("setMode cap", { [targetDp(after.unit)]: CAP[after.unit] }, notes);
    }
    return { state: after, notes };
  }

  async setLevel(level: Level): Promise<OpResult> {
    log.debug("Operation started", { op: "setLevel", level });
    const state = await this.getState();
    const notes: string[] = [];
    await this.powerOnIfOff(state, notes);
    return this.writeOp("setLevel", { [DP.level]: level }, notes);
  }

  setTimer(timer: Timer): Promise<OpResult> {
    return this.writeOp("setTimer", { [DP.timer]: timer });
  }

  setLock(on: boolean): Promise<OpResult> {
    return this.writeOp("setLock", { [DP.lock]: on });
  }

  /** Turning on runs the cap check even when the heater is already on: this is a foreground user action. */
  async setPower(on: boolean): Promise<OpResult> {
    log.debug("Operation started", { op: "setPower", on });
    if (!on) return this.writeOp("setPower off", { [DP.power]: false });
    const notes: string[] = [];
    const result = { state: await this.powerOn(await this.getState(), notes), notes };
    log.debug("Operation finished", { op: "setPower", notes });
    return result;
  }

  setDisplayLight(on: boolean): Promise<OpResult> {
    return this.writeOp("setDisplayLight", { [DP.lightOff]: !on });
  }

  setMute(on: boolean): Promise<OpResult> {
    return this.writeOp("setMute", { [DP.mute]: on });
  }

  setRoomSize(size: RoomSize): Promise<OpResult> {
    return this.writeOp("setRoomSize", { [DP.roomSize]: size });
  }

  async lowerToCap(): Promise<OpResult> {
    const state = await this.getState();
    return this.writeOp("lowerToCap", { [targetDp(state.unit)]: CAP[state.unit] });
  }
}
