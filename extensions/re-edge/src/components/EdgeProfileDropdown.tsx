import { List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { existsSync, promises } from "fs";
import { useEffect } from "react";
import { ALL_PROFILES_CACHE_KEY, DEFAULT_PROFILE_ID, DUMMY_PROFILE_NAME } from "../constants";
import { EdgeProfile } from "../types/interfaces";
import { getCurrentProfileCacheKey } from "../utils/appUtils";
import { getLocalStatePath } from "../utils/pathUtils";

interface Props {
  onProfileSelected?: (profile: string) => void;
}

const DEFAULT_PROFILE: EdgeProfile = { name: DUMMY_PROFILE_NAME, id: DEFAULT_PROFILE_ID };

async function loadEdgeProfiles(): Promise<EdgeProfile[]> {
  const localStatePath = getLocalStatePath();
  if (!existsSync(localStatePath)) {
    return [DEFAULT_PROFILE];
  }

  const edgeState = await promises.readFile(localStatePath, "utf-8");
  const profiles = JSON.parse(edgeState)?.profile?.info_cache;
  if (!profiles || typeof profiles !== "object") {
    return [DEFAULT_PROFILE];
  }

  const loaded = Object.entries<{ user_name?: string; name?: string }>(profiles)
    .map(([key, val]) => ({
      name: val?.user_name || val?.name || key,
      id: key,
    }))
    .filter((p) => !!p.name);

  return loaded.length > 0 ? loaded : [DEFAULT_PROFILE];
}

export default function EdgeProfileDropDown({ onProfileSelected }: Props) {
  const [selectedProfile, setSelectedProfile] = useCachedState<string>(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);
  const [profiles, setProfiles] = useCachedState<EdgeProfile[]>(ALL_PROFILES_CACHE_KEY, [DEFAULT_PROFILE]);
  const { data: loadedProfiles } = useCachedPromise(loadEdgeProfiles);

  useEffect(() => {
    if (loadedProfiles && loadedProfiles.length > 0) {
      setProfiles(loadedProfiles);
      if (!selectedProfile || !loadedProfiles.some((p) => p.id === selectedProfile)) {
        setSelectedProfile(loadedProfiles[0].id);
      }
    }
  }, [loadedProfiles]);

  useEffect(() => {
    if (selectedProfile) {
      onProfileSelected?.(selectedProfile);
    }
  }, [selectedProfile]);

  if (!profiles || profiles.length < 2) {
    return null;
  }

  return (
    <List.Dropdown tooltip="Select Edge Profile" value={selectedProfile} onChange={setSelectedProfile}>
      {profiles.map((profile) => (
        <List.Dropdown.Item key={profile.id} value={profile.id} title={profile.name} />
      ))}
    </List.Dropdown>
  );
}
