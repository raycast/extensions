import { request } from "./request";

type SprintResult = {
  value: string;
  displayName: string;
};

export type DetailedSprint = {
  id: string;
  name: string;
  state: "active" | "future" | "closed";
  startDate?: string;
};

const MAX_CONCURRENT_SPRINT_REQUESTS = 4;

type GetSprintsParams = {
  fieldName: string;
  fieldValue: string;
};

export async function getSprints({ fieldName, fieldValue }: GetSprintsParams) {
  const response = await request<{ results: SprintResult[] }>("/jql/autocompletedata/suggestions", {
    params: { fieldName, fieldValue },
  });

  const sprints = response?.results || [];

  // Jira returns one suggestion per sprint and each needs its own request for details. Fetching them all
  // at once can trip Jira's rate limit, so load a few at a time and skip sprints that fail.
  const allSprints: (DetailedSprint | null)[] = [];
  for (let index = 0; index < sprints.length; index += MAX_CONCURRENT_SPRINT_REQUESTS) {
    const batch = sprints.slice(index, index + MAX_CONCURRENT_SPRINT_REQUESTS);
    allSprints.push(
      ...(await Promise.all(
        batch.map((sprint) =>
          request<DetailedSprint>(`/sprint/${sprint.value}`, { useAgileApi: true }).catch(() => null),
        ),
      )),
    );
  }

  const filteredSprints = allSprints.filter((sprint) => sprint !== null) as DetailedSprint[];

  // show active sprints first, then future sprints, then closed sprints
  filteredSprints.sort((sprintA, sprintB) => {
    const stateOrder = { active: 0, future: 1, closed: 2 };

    if (stateOrder[sprintA.state] !== stateOrder[sprintB.state]) {
      return stateOrder[sprintA.state] - stateOrder[sprintB.state];
    } else if (sprintA.startDate && sprintB.startDate) {
      return sprintA.startDate.localeCompare(sprintB.startDate);
    } else if (!sprintA.startDate) {
      return 1;
    } else if (!sprintB.startDate) {
      return -1;
    } else {
      return sprintA.name.localeCompare(sprintB.name);
    }
  });

  return filteredSprints;
}
