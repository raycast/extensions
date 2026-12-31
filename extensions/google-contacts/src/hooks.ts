import { useCachedPromise } from "@raycast/utils";
import { getAccessToken } from "@raycast/utils";
import { fetchAllContacts, fetchContactGroups } from "./api";

export function useContacts() {
  return useCachedPromise(
    async () => {
      const { token } = getAccessToken();
      return fetchAllContacts(token);
    },
    [],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Failed to load contacts" },
    },
  );
}

export function useContactGroups() {
  return useCachedPromise(
    async () => {
      const { token } = getAccessToken();
      const groups = await fetchContactGroups(token);
      return groups.filter((g) => g.groupType === "USER_CONTACT_GROUP");
    },
    [],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Failed to load contact groups" },
    },
  );
}
