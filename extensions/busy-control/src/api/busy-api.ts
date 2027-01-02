import {
  appListSchema,
  brightnessSchema,
  deviceNameSchema,
  profileSchema,
  resultSchema,
  runningAppSchema,
  snapshotSchema,
  statusSchema,
  storageListSchema,
  versionSchema,
  volumeSchema,
  type ProfileSlot,
  type TimerSnapshot,
} from "../types/schemas";
import type { AssetSource, Brightness, DeviceMode, DrawRequest } from "../types/display";
import type { BusyClient } from "./client";

const UPLOAD_TIMEOUT_MS = 30_000;

/** One method per BUSY Bar endpoint. No behavior beyond the HTTP contract. */
export class BusyApi {
  constructor(private readonly client: BusyClient) {}

  version = () => this.client.request("version", { schema: versionSchema });
  status = () => this.client.request("status", { schema: statusSchema });
  name = () => this.client.request("name", { schema: deviceNameSchema });

  /** Base64 text with the raw pixels of the front display (72x16, 3 bytes for each pixel, BGR). */
  frontScreen = () => this.client.requestText("screen", { display: 0 });

  listApps = () => this.client.request("apps/list", { schema: appListSchema });
  runningApp = () => this.client.request("apps/running", { schema: runningAppSchema });
  launchApp = (appId: string) => this.post("apps/launch", { app_id: appId });
  quitApp = () => this.post("apps/quit");

  brightness = () => this.client.request("display/brightness", { schema: brightnessSchema });
  setBrightness = (value: Brightness) => this.post("display/brightness", { value });
  volume = () => this.client.request("audio/volume", { schema: volumeSchema });
  setVolume = (volume: number) => this.post("audio/volume", { volume });
  pressKey = (key: DeviceMode) => this.post("input", { key });

  snapshot = () => this.client.request("busy/snapshot", { schema: snapshotSchema });
  setSnapshot = (snapshot: TimerSnapshot) =>
    this.client.request("busy/snapshot", { method: "PUT", json: snapshot, schema: resultSchema });
  profile = (slot: ProfileSlot) => this.client.request(`busy/profiles/${slot}`, { schema: profileSchema });

  draw = (request: DrawRequest) =>
    this.client.request("display/draw", { method: "POST", json: request, schema: resultSchema });
  clearDrawing = (application: string) => this.remove("display/draw", { application_name: application });

  uploadAsset = (application: string, file: string, data: Buffer) =>
    this.client.request("assets/upload", {
      method: "POST",
      query: { application_name: application, file },
      binary: data,
      schema: resultSchema,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
  listStorage = (path: string) => this.client.request("storage/list", { query: { path }, schema: storageListSchema });
  removeStorageFile = (path: string) => this.remove("storage/remove", { path });

  playSound = (application: string, source: AssetSource) =>
    this.client.request("audio/play", {
      method: "POST",
      json: { application_name: application, ...source },
      schema: resultSchema,
    });
  stopSound = () => this.remove("audio/play");

  private post(path: string, query?: Record<string, string | number>) {
    return this.client.request(path, { method: "POST", query, schema: resultSchema });
  }

  private remove(path: string, query?: Record<string, string | number>) {
    return this.client.request(path, { method: "DELETE", query, schema: resultSchema });
  }
}
