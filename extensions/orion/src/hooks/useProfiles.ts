import { useEffect, useState } from "react";
import { parseFileSync } from "bplist-parser";
import { join } from "path";
import { ProfileList } from "../types";
import { getOrionAppIdentifier, getOrionBasePath, getProfilesPath } from "src/utils";
import { homedir } from "os";
import { useCachedState } from "@raycast/utils";

const useProfiles = () => {
  const [profiles, setProfiles] = useState<ProfileList>();
  const [profileError, setProfileError] = useState<string>();

  useEffect(() => {
    try {
      const [plist] = parseFileSync(getProfilesPath());
      setProfiles(parseProfiles(plist));
    } catch (error) {
      const browser = getOrionAppIdentifier();
      setProfileError(
        (error as NodeJS.ErrnoException)?.code === "ENOENT"
          ? `Open ${browser} once, check the Orion RC preference, then retry.`
          : `Check that ${browser} can open its profiles and Raycast has permission to read them.`,
      );
    }
  }, []);

  return { profiles, profileError };
};

export const useSelectedProfileId = (id: string) => {
  const [selectedProfileId, setSelectedProfileId] = useCachedState<string>("ORION_SELECTED_PROFILE_ID", id);
  return { selectedProfileId, setSelectedProfileId };
};

// eslint-disable-next-line  @typescript-eslint/no-explicit-any
function parseProfiles(items: any): ProfileList {
  if (typeof items?.defaults?.name !== "string" || !Array.isArray(items.profiles))
    throw new Error("Invalid profile list");
  return {
    default: {
      name: items.defaults.name,
      id: "Defaults",
      color: items.defaults.color,
      dataPath: join(getOrionBasePath(), "Defaults"),
      // TODO: dynamically find location
      appPath: `/Applications/${getOrionAppIdentifier()}.app`,
    },
    // eslint-disable-next-line  @typescript-eslint/no-explicit-any
    profiles: items.profiles.map((p: any) => {
      if (typeof p?.name !== "string" || typeof p.identifier !== "string" || !p.identifier)
        throw new Error("Invalid profile");
      return {
        name: p.name,
        id: p.identifier,
        color: p.color,
        dataPath: join(getOrionBasePath(), p.identifier),
        // TODO: dynamically find location
        // format: /Users/USER/Applications/Orion( RC)/Orion( RC) Profiles/Orion - PROFILE_NAME.app
        appPath: join(
          homedir(),
          "Applications",
          getOrionAppIdentifier(),
          `${getOrionAppIdentifier()} Profiles`,
          p.identifier,
          `${getOrionAppIdentifier()} - ${p.name}.app`,
        ),
      };
    }),
  };
}

export default useProfiles;
