import { queryPlatformApi } from "./platform-api";

const SCHEMA_CHECKS = /* GraphQL */ `
  query SchemaChecks($graphId: ID!, $filter: CheckFilterInput!, $limit: Int!) {
    me {
      __typename
    }
    graph(id: $graphId) {
      checkWorkflows(filter: $filter, limit: $limit, offset: 0) {
        id
        createdAt
        status
        implementingServiceName
        gitContext {
          commit
        }
        tasks {
          __typename
          id
          status
          targetURL
          ... on LintCheckTask {
            lint: result {
              stats {
                errorsCount
                warningsCount
              }
            }
          }
          ... on OperationsCheckTask {
            operations: result {
              numberOfCheckedOperations
              totalNumberOfAffectedOperations
            }
          }
        }
      }
    }
  }
`;

const CHECK_ERRORS = /* GraphQL */ `
  query SchemaCheckErrors($graphId: ID!, $checkId: ID!) {
    me {
      __typename
    }
    graph(id: $graphId) {
      checkWorkflow(id: $checkId) {
        tasks {
          id
          ... on CompositionCheckTask {
            composition: result {
              errors {
                code
                message
              }
            }
          }
          ... on LintCheckTask {
            lint: result {
              diagnostics {
                coordinate
                level
                message
              }
            }
          }
          ... on OperationsCheckTask {
            operations: result {
              changes {
                code
                severity
                description
              }
            }
          }
          ... on CustomCheckTask {
            custom: result {
              violations {
                rule
                level
                message
              }
            }
          }
        }
      }
    }
  }
`;

export const CHECK_LIMIT = 25;

export type Task = {
  __typename: string;
  id: string;
  status: "PASSED" | "FAILED" | "PENDING" | "BLOCKED";
  targetURL: string | null;
  lint?: { stats: { errorsCount: number; warningsCount: number } } | null;
  operations?: { numberOfCheckedOperations: number; totalNumberOfAffectedOperations: number } | null;
};

export type Check = {
  id: string;
  createdAt: string;
  status: Exclude<Task["status"], "BLOCKED">;
  implementingServiceName: string | null;
  gitContext: { commit: string | null } | null;
  tasks: Task[];
};

export async function fetchChecks(graphId: string, variantName: string, branch: string) {
  const { graph } = await queryPlatformApi<{ graph: { checkWorkflows: Check[] } | null }>(SCHEMA_CHECKS, {
    graphId,
    filter: { variants: [variantName], branches: branch ? [branch] : undefined },
    limit: CHECK_LIMIT,
  });
  if (!graph) throw new Error(`Can't find or access ${graphId}.`);
  return { branch, checks: graph.checkWorkflows };
}

export function taskName(task: Task) {
  return task.__typename.replace(/CheckTask$/, "");
}

type TaskErrors = {
  id: string;
  composition?: { errors: { code: string | null; message: string }[] } | null;
  lint?: { diagnostics: { coordinate: string; level: string; message: string }[] } | null;
  operations?: { changes: { code: string; severity: string; description: string }[] } | null;
  custom?: { violations: { rule: string; level: string; message: string }[] } | null;
};

export async function fetchCheckErrors(graphId: string, checkId: string) {
  const { graph } = await queryPlatformApi<{ graph: { checkWorkflow: { tasks: TaskErrors[] } | null } | null }>(
    CHECK_ERRORS,
    { graphId, checkId },
  );
  if (!graph?.checkWorkflow) throw new Error("This check is no longer available.");
  return graph.checkWorkflow.tasks;
}

export function errorMessages(result: TaskErrors) {
  return [
    ...(result.composition?.errors.map(({ code, message }) => (code ? `${code}: ${message}` : message)) ?? []),
    ...(result.lint?.diagnostics
      .filter(({ level }) => level === "ERROR")
      .map(({ coordinate, message }) => (coordinate ? `${coordinate}: ${message}` : message)) ?? []),
    ...(result.operations?.changes
      .filter(({ severity }) => severity === "FAILURE")
      .map(({ code, description }) => `${code}: ${description}`) ?? []),
    ...(result.custom?.violations
      .filter(({ level }) => level === "ERROR")
      .map(({ rule, message }) => `${rule}: ${message}`) ?? []),
  ].filter((message) => message.trim());
}
