import { getAccessToken } from "@raycast/utils";

const ENDPOINT = "https://api.apollographql.com/api/graphql";

// The Platform API rejects requests without a client name and version.
const CLIENT_HEADERS = {
  "apollographql-client-name": "raycast-graphos",
  "apollographql-client-version": "1.0.0",
};

type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

export async function queryPlatformApi<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const { token, type } = getAccessToken();
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...CLIENT_HEADERS,
      ...(type === "personal" ? { "x-api-key": token } : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ query, variables }),
  });

  const body = (await response.json()) as GraphQLResponse<T>;
  if (body.errors?.length) {
    throw new Error(body.errors.map((error) => error.message).join("\n"));
  }
  if (!response.ok || !body.data) {
    throw new Error(`GraphOS returned ${response.status} ${response.statusText}`);
  }
  return body.data;
}
