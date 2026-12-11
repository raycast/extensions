import { z } from "zod";
import { classify, type PipelineRow } from "../pipeline-state.ts";
import { Azure, mapBounded, optionalRead } from "./http.ts";

const id = z.number().int().positive();
const environment = z.object({ id, name: z.string() });
const entry = z.object({ id, name: z.string().optional() });
const deployment = z.object({
  id,
  definition: entry.optional(),
  owner: entry.optional(),
  startTime: z.string().optional(),
  finishTime: z.string().optional(),
  result: z.string().nullable().optional(),
  stageName: z.string().optional(),
});
const paged = { project: true, paging: "token" } as const;

export async function deployments(api: Azure) {
  const listLegacy = () => api.list("environment", "distributedtask/environments", environment, paged);
  const environments =
    (api.config.platform === "services"
      ? await optionalRead(() =>
          api.list("environment", "pipelines/environments", environment, {
            ...paged,
            preview: 1,
            preferred: "7.2",
          }),
        )
      : undefined) ?? (await optionalRead(listLegacy));
  if (!environments) return undefined;
  return optionalRead(async () =>
    (
      await mapBounded(environments, async (env) =>
        (
          await api.list(
            "environment",
            `distributedtask/environments/${env.id}/environmentdeploymentrecords`,
            deployment,
            {
              ...paged,
              topKey: "top",
              pageSize: 25,
              recentPages: 1,
            },
          )
        ).map((record): PipelineRow => {
          const state = classify(record.finishTime ? undefined : "inProgress", record.result ?? undefined);
          return {
            key: `env:${env.id}:${record.id}`,
            runKey: record.owner && `build:${record.owner.id}`,
            pipelineId: record.definition && `build:${record.definition.id}`,
            pipeline: record.definition?.name ?? env.name,
            title: [env.name, record.stageName, record.owner?.name].filter(Boolean).join(" / "),
            kind: "Environment Deployment",
            state,
            result: record.result ?? undefined,
            date: record.startTime ?? record.finishTime,
            url: `${api.config.projectRoot}/_environments/${env.id}?view=deployments`,
          };
        }),
      )
    ).flat(),
  );
}
