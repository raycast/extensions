import { gql } from "@apollo/client";
import { getExcludeTodoAuthorUsernamesPreference, getGitLabGQL } from "../common";

const EXCLUDED_TODO_AUTHORS = gql`
  query OpenWorkExcludedTodoAuthors($usernames: [String!]) {
    users(usernames: $usernames) {
      nodes {
        id
      }
    }
  }
`;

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

const OPEN_WORK_COUNTS_WITH_EXCLUDED_TODOS = gql`
  query OpenWorkCountsWithExcludedTodos($excludedTodoAuthorIds: [ID!]) {
    currentUser {
      username
      todos(state: [pending]) {
        count
      }
      excludedTodos: todos(state: [pending], authorId: $excludedTodoAuthorIds) {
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
  const excludedTodoAuthorUsernames = getExcludeTodoAuthorUsernamesPreference();
  const excludedTodoAuthorIds = excludedTodoAuthorUsernames.length
    ? (
        await getGitLabGQL().client.query({
          query: EXCLUDED_TODO_AUTHORS,
          variables: { usernames: excludedTodoAuthorUsernames },
          fetchPolicy: "no-cache",
        })
      ).data.users.nodes.map((user: { id: string }) => user.id)
    : [];
  const currentUserResponse = await getGitLabGQL().client.query({
    query: excludedTodoAuthorIds.length ? OPEN_WORK_COUNTS_WITH_EXCLUDED_TODOS : OPEN_WORK_COUNTS,
    variables: excludedTodoAuthorIds.length ? { excludedTodoAuthorIds } : undefined,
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
    todos: currentUser.todos.count - (currentUser.excludedTodos?.count ?? 0),
    issues: assignedIssuesResponse.data.issues.count,
    mergeRequests: currentUser.authoredMergeRequests.count,
    fetchedAt: new Date().toISOString(),
  };
}
