import { LocalStorage } from "@raycast/api";
import { ShipmailClient } from "shipmail";
import { z } from "zod";

import { getAccessToken, userIdOf } from "./auth";
import { clearCache } from "./cache";
import { API_RESOURCE, type CommandName } from "./config";
import { OrganizationRequiredError } from "./errors";

export type Organization = { readonly id: string; readonly name: string };

export type Session = {
  readonly client: ShipmailClient;
  readonly userId: string;
  readonly organization: Organization;
};

export type ViewSession = Session & { readonly reopen: () => void };

// shipmail 0.6.12 has no organization.list(), so the request goes through the client's transport.
const organizationListSchema = z.object({
  object: z.literal("list"),
  data: z.array(z.object({ id: z.string(), name: z.string() })),
});

const selectedKey = (userId: string) => `organization:${userId}`;

function createClient(command: CommandName, organizationId: string | undefined): ShipmailClient {
  const authorizedFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${await getAccessToken()}`);
    const response = await fetch(input, { ...init, headers });
    if (response.status === 401 || response.status === 403) clearCache();
    return response;
  };
  return new ShipmailClient({
    apiKey: "",
    baseUrl: API_RESOURCE,
    fetch: authorizedFetch,
    defaultHeaders: {
      "x-shipmail-client": `raycast.${command}`,
      ...(organizationId ? { "X-Shipmail-Organization": organizationId } : {}),
    },
  });
}

export async function listOrganizations(command: CommandName): Promise<readonly Organization[]> {
  const response = await createClient(command, undefined).request<unknown>({ method: "GET", path: "/organizations" });
  return organizationListSchema.parse(response).data;
}

export async function openSession(command: CommandName): Promise<Session> {
  const userId = userIdOf(await getAccessToken());
  const [selected, organizations] = await Promise.all([
    LocalStorage.getItem<string>(selectedKey(userId)),
    listOrganizations(command),
  ]);
  const organization =
    organizations.find((entry) => entry.id === selected) ?? (organizations.length === 1 ? organizations[0] : undefined);
  if (!organization) {
    if (organizations.length === 0) throw new Error("This connection covers no organization. Sign in again.");
    await LocalStorage.removeItem(selectedKey(userId));
    throw new OrganizationRequiredError(organizations);
  }
  return { client: createClient(command, organization.id), userId, organization };
}

export async function selectOrganization(organization: Organization): Promise<void> {
  const userId = userIdOf(await getAccessToken());
  await LocalStorage.setItem(selectedKey(userId), organization.id);
}
