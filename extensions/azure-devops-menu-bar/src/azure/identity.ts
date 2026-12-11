import { z } from "zod";
import { segment, UserError } from "../config.ts";
import { Azure, chunks, mapBounded, unavailable } from "./http.ts";

const legacy = z.object({ identityType: z.string(), identifier: z.string() });
const descriptor = z.union([z.string(), legacy]);
export const ref = z.object({
  id: z.string().optional(),
  descriptor: descriptor.optional(),
  subjectDescriptor: z.string().optional(),
  displayName: z.string().optional(),
  providerDisplayName: z.string().optional(),
});
const identity = ref.extend({
  id: z.string(),
  memberOf: z.array(descriptor).optional(),
  isContainer: z.boolean().optional(),
});
export type Identity = z.infer<typeof identity>;
export const normalizeId = (value: string) =>
  value
    .trim()
    .replace(/^\{(.*)\}$/u, "$1")
    .toLowerCase();

function wireDescriptor(value: z.infer<typeof descriptor>) {
  return typeof value === "string" ? value.trim() : `${value.identityType};${value.identifier}`;
}

export function identityKeys(subject: z.infer<typeof ref>) {
  const key = subject.descriptor ? wireDescriptor(subject.descriptor) : "";
  return [
    subject.id && `id:${normalizeId(subject.id)}`,
    subject.subjectDescriptor && `graph:${subject.subjectDescriptor.trim()}`,
    subject.descriptor && (key.includes(";") ? `legacy:${key.toLowerCase()}` : `graph:${key}`),
  ].filter((value): value is string => Boolean(value));
}

export async function currentUser(api: Azure) {
  const { data } = await api.get(
    "connection",
    "connectionData",
    z.object({ authenticatedUser: identity, authorizedUser: identity.optional() }),
    { preview: 1 },
  );
  const user = data.authenticatedUser;
  if (
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(normalizeId(user.id)) ||
    /^0{8}(?:-0{4}){3}-0{12}$/u.test(normalizeId(user.id))
  ) {
    throw new UserError("Azure DevOps did not identify an authenticated PAT user.");
  }
  return user;
}

export async function memberships(api: Azure, authenticated: Identity) {
  const resolve = (key: string, values: string[], direct = false) =>
    api.list("identity", "identities", identity, {
      route: "identity",
      query: { [key]: values.join(","), queryMembership: direct ? "Direct" : "None" },
    });
  const [resolved] = await resolve("identityIds", [authenticated.id], true);
  if (!resolved || normalizeId(resolved.id) !== normalizeId(authenticated.id)) {
    throw new UserError("The PAT identity could not be resolved. Check Identity (Read).");
  }
  const user = { ...authenticated, ...resolved };
  if (api.config.platform === "services" && !user.subjectDescriptor) {
    try {
      const { data } = await api.get(
        "graph",
        `graph/descriptors/${segment(user.id)}`,
        z.object({ value: z.string() }),
        {
          route: "identity",
          preview: 1,
        },
      );
      user.subjectDescriptor = data.value;
    } catch (error) {
      if (!unavailable(error)) throw error;
    }
  }
  if (api.config.platform === "services" && user.subjectDescriptor) {
    try {
      const graphParents = await walk(
        user.subjectDescriptor,
        (value) => value,
        async (batch) => {
          const edges = await mapBounded(batch, (child) =>
            api.list("graph", `graph/memberships/${segment(child)}`, z.object({ containerDescriptor: z.string() }), {
              route: "identity",
              preview: 1,
              query: { direction: "up", depth: 1 },
            }),
          );
          return edges.flat().map((edge) => edge.containerDescriptor);
        },
      );
      const groups = (
        await mapBounded(chunks(graphParents, 25), (batch) => resolve("subjectDescriptors", batch))
      ).flat();
      const keys = new Set(groups.flatMap(identityKeys));
      if (graphParents.every((value) => keys.has(`graph:${value}`))) return { user, groups };
      // Legacy identity traversal can resolve aliases not returned by Graph.
    } catch (error) {
      if (!unavailable(error)) throw error;
    }
  }
  if (!resolved.memberOf) {
    throw new UserError("Azure DevOps did not expose group memberships for the PAT identity.");
  }
  const groups = new Map<string, Identity>();
  await walk(
    "",
    (value) => value.toLowerCase(),
    async (batch) => {
      if (batch[0] === "") return resolved.memberOf!.map(wireDescriptor);
      const entries = await resolve("descriptors", batch, true);
      const returned = new Map(
        entries.flatMap((entry) =>
          entry.descriptor ? [[wireDescriptor(entry.descriptor).toLowerCase(), entry] as const] : [],
        ),
      );
      return batch.flatMap((key) => {
        const group = returned.get(key.toLowerCase());
        if (!group?.memberOf) throw new UserError("A nested reviewer group could not be resolved.");
        if (normalizeId(group.id) !== normalizeId(user.id)) groups.set(normalizeId(group.id), group);
        return group.memberOf.map(wireDescriptor);
      });
    },
  );
  return { user, groups: [...groups.values()] };
}

async function walk(seed: string, key: (value: string) => string, parents: (values: string[]) => Promise<string[]>) {
  const seen = new Set([key(seed)]);
  const queue = [seed];
  const found: string[] = [];
  for (let index = 0; index < queue.length;) {
    const batch = queue.slice(index, index + 20);
    index += batch.length;
    for (const parent of await parents(batch)) {
      if (seen.has(key(parent))) continue;
      if (found.length === 4_000) throw new UserError("The membership traversal exceeded its safety limit.");
      seen.add(key(parent));
      found.push(parent);
      queue.push(parent);
    }
  }
  return found;
}

export interface Memberships {
  user: Identity;
  groups: Identity[];
}

export const isIdentity = (identity: z.infer<typeof ref> | null | undefined, keys: Set<string>) =>
  !!identity && identityKeys(identity).some((key) => keys.has(key));

export function approvalViewer({ user, groups }: Memberships) {
  const identities = [user, ...groups];
  return {
    personal: new Set(identityKeys(user)),
    eligible: new Set(identities.flatMap(identityKeys)),
  };
}
