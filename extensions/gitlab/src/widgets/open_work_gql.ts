import { gql } from "@apollo/client";
import { getGitLabGQL } from "../common";

const OPEN_WORK_COUNTS = gql`
  query OpenWorkCounts {
    currentUser {
      username
      todos(state: [pending]) {
        count
      }
      authoredMergeRequests(state: opened) {
        count
      }
    }
  }
`;

const ASSIGNED_ISSUES_COUNT = gql`
  query OpenWorkAssignedIssuesCount($assigneeUsername: String!) {
    issues(assigneeUsernames: [$assigneeUsername], state: opened) {
      count
    }
  }
`;

export interface OpenWorkCounts {
  todos: number;
  issues: number;
  mergeRequests: number;
  fetchedAt: string;
}

export async function fetchOpenWorkCounts(): Promise<OpenWorkCounts> {
  const currentUserResponse = await getGitLabGQL().client.query({
    query: OPEN_WORK_COUNTS,
    fetchPolicy: "no-cache",
  });
  const currentUser = currentUserResponse.data.currentUser;

  if (!currentUser?.username) {
    throw new Error("Could not load the current GitLab user");
  }

  const assignedIssuesResponse = await getGitLabGQL().client.query({
    query: ASSIGNED_ISSUES_COUNT,
    variables: { assigneeUsername: currentUser.username },
    fetchPolicy: "no-cache",
  });

  return {
    todos: currentUser.todos.count,
    issues: assignedIssuesResponse.data.issues.count,
    mergeRequests: currentUser.authoredMergeRequests.count,
    fetchedAt: new Date().toISOString(),
  };
}
