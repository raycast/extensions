import { Action, ActionPanel, List, PopToRootType, showHUD } from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { LoadError } from "./load-error";
import { getMDMProfiles, setMDMProfile } from "./lib";

const ListItem = ({
  profile,
  activeProfile,
  onSwitchProfile,
}: {
  profile: string;
  activeProfile: string;
  onSwitchProfile: (profile: string) => void;
}) => {
  const accessories = [];
  if (profile === activeProfile) {
    accessories.push({ text: "Active" });
  }

  return (
    <List.Item
      key={profile}
      id={profile}
      title={profile}
      accessories={accessories}
      actions={
        <ActionPanel title="Actions">
          <Action onAction={() => onSwitchProfile(profile)} title="Switch" />
        </ActionPanel>
      }
    />
  );
};

const onSwitchProfile = async (profile: string) => {
  try {
    await setMDMProfile(profile);
    await showHUD("Switched MDM Profile", {
      clearRootSearch: true,
      popToRootType: PopToRootType.Immediate,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to switch MDM Profile" });
  }
};

export default () => {
  const title = "Unable to load MDM Profiles";
  const { data, error, isLoading, revalidate } = usePromise(getMDMProfiles, [], { failureToastOptions: { title } });
  if (error) return <LoadError title={title} error={error} retry={revalidate} />;
  const { available: availableProfiles = [], active: activeProfile = "" } = data ?? {};
  if (!isLoading && availableProfiles.length === 0) {
    return (
      <List searchBarPlaceholder="Search Profiles" isLoading={isLoading}>
        <List.EmptyView title="No MDM Profiles found" />
      </List>
    );
  }

  return (
    <List searchBarPlaceholder="Search Profiles" isLoading={isLoading}>
      {availableProfiles.map((profile) => (
        <ListItem key={profile} profile={profile} activeProfile={activeProfile} onSwitchProfile={onSwitchProfile} />
      ))}
    </List>
  );
};
