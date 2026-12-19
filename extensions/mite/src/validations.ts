import * as v from "valibot";

export const projects_schema = v.array(
  v.object({
    project: v.object({
      id: v.number(),
      name: v.string(),
    }),
  }),
);

export const services_schema = v.array(
  v.object({
    service: v.object({
      id: v.number(),
      name: v.string(),
    }),
  }),
);

const optionalId = v.pipe(
  v.string(),
  v.transform((value) => (value === "" ? undefined : value)),
);

export const time_entry_post_schema = v.object({
  time_entry: v.object({
    minutes: v.pipe(
      v.string(),
      v.transform((value) => parseInt(value)),
    ),
    project_id: optionalId,
    service_id: optionalId,
    subtitle: v.optional(v.string()),
    note: v.optional(v.string()),
  }),
});

export const time_entry_schema = v.object({
  time_entry: v.object({
    minutes: v.number(),
    project_id: v.nullable(v.string()),
    service_id: v.nullable(v.string()),
    subtitle: v.optional(v.string()),
    note: v.optional(v.string()),
  }),
});

export type TimeEntryPost = v.InferOutput<typeof time_entry_post_schema>;
