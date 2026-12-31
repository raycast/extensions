export type HeaterErrorCode =
  | "timeout"
  | "unreachable"
  | "not-found"
  | "not-confirmed"
  | "invalid-input"
  | "invalid-temperature"
  | "bad-response"
  | "auth";

export const HEATER_ERROR_MESSAGE: Record<HeaterErrorCode, string> = {
  timeout: "The heater didn't answer, so check the Local Key and IP Address in preferences.",
  unreachable: "Couldn't reach the heater at its IP address.",
  "not-found": "Couldn't find the heater on this network.",
  "not-confirmed": "Heater didn't confirm the change",
  "invalid-input": "That value isn't valid",
  "invalid-temperature": "Enter the temperature as a number",
  "bad-response": "Heater sent an unexpected response",
  auth: "The heater rejected the Device ID or Local Key.",
};

export class HeaterError extends Error {
  readonly code: HeaterErrorCode;
  /** "connect" when the connection never opened, so nothing was sent to the heater. */
  readonly stage?: "connect";

  constructor(code: HeaterErrorCode, options: { stage?: "connect" } = {}) {
    super(HEATER_ERROR_MESSAGE[code]);
    this.name = "HeaterError";
    this.code = code;
    if (options.stage) this.stage = options.stage;
  }
}
