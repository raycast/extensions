import { z } from "zod";

/**
 * Runtime schemas for BUSY Bar HTTP API responses.
 *
 * Objects are non-strict and enum-like strings stay plain strings, so a newer
 * firmware that adds fields or values does not break the extension.
 */

export const versionSchema = z.object({ api_semver: z.string().regex(/^\d+\.\d+\.\d+/) });

export const resultSchema = z.object({ result: z.string() });

export const storageListSchema = z.object({
  list: z.array(z.object({ type: z.string(), name: z.string() })),
});

export const apiErrorSchema = z.object({ error: z.string(), error_code: z.string().optional() });

export const statusSchema = z.object({
  device: z.object({
    serial_number: z.string(),
    otp_model: z.string().optional(),
  }),
  firmware: z.object({
    version: z.string(),
    build_date: z.string(),
  }),
  system: z.object({
    api_semver: z.string(),
    uptime: z.string(),
    auto_update_enabled: z.boolean(),
  }),
  power: z.object({
    state: z.string(),
    battery_charge: z.number(),
  }),
});
export type DeviceStatus = z.infer<typeof statusSchema>;

export const deviceNameSchema = z.object({ name: z.string() });

export const appSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  version: z.string(),
  api_version: z.string(),
  author: z.string(),
  description: z.string(),
  is_debug: z.boolean(),
});
export type BusyApp = z.infer<typeof appSchema>;

export const appListSchema = z.object({ apps: z.array(appSchema) });

export const runningAppSchema = z.object({ app_id: z.string() });

export const brightnessSchema = z.object({
  value: z.union([z.literal("auto"), z.string().regex(/^(100|\d{1,2})$/)]),
});

export const volumeSchema = z.object({ volume: z.number().min(0).max(100) });

const busyBarSettingsSchema = z.object({
  theme: z.string(),
  show_work_phase_only: z.boolean(),
  trigger_smart_home: z.boolean(),
});

const intervalSettingsSchema = z.object({
  type: z.literal("INTERVAL"),
  interval_work_ms: z.number(),
  interval_rest_ms: z.number(),
  interval_work_cycles_count: z.number(),
  is_autostart_enabled: z.boolean(),
});

const timerSettingsSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("INFINITE") }),
  z.object({ type: z.literal("SIMPLE"), total_time_ms: z.number() }),
  intervalSettingsSchema,
]);

export const profileSchema = z.object({
  id: z.string(),
  title: z.string(),
  timer_settings: timerSettingsSchema,
  busy_bar_settings: busyBarSettingsSchema,
});
export type BusyProfile = z.infer<typeof profileSchema>;
export type ProfileSlot = "busy" | "custom";

const activeTimer = { card_id: z.string(), is_paused: z.boolean(), busy_bar_settings: busyBarSettingsSchema };

export const snapshotSchema = z.object({
  snapshot: z.discriminatedUnion("type", [
    z.object({ type: z.literal("NOT_STARTED"), busy_bar_settings: busyBarSettingsSchema }),
    z.object({ type: z.literal("INFINITE"), ...activeTimer }),
    z.object({ type: z.literal("SIMPLE"), time_left_ms: z.number(), ...activeTimer }),
    z.object({
      type: z.literal("INTERVAL"),
      current_interval: z.number(),
      current_interval_time_total_ms: z.number(),
      current_interval_time_left_ms: z.number(),
      interval_settings: intervalSettingsSchema,
      ...activeTimer,
    }),
  ]),
  snapshot_timestamp_ms: z.number(),
});
export type TimerSnapshot = z.infer<typeof snapshotSchema>;
