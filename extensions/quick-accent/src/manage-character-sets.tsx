import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedState, useLocalStorage } from "@raycast/utils";
import { CHARACTER_SETS, DISPLAY_ORDER, type CharacterSetId } from "./utils/character-mappings";

const DISABLED_SETS_KEY = "disabled-character-sets";
const SET_GROUP_KEY = "set-group";

const EMPTY_SETS: string[] = [];

type SetGroup = "Language" | "Special";

const orderedSets = [...CHARACTER_SETS].sort((a, b) => DISPLAY_ORDER.indexOf(a.id) - DISPLAY_ORDER.indexOf(b.id));
const languageSets = orderedSets.filter((set) => set.group === "Language");
const specialSets = orderedSets.filter((set) => set.group === "Special");

function ManageCharacterSetsCommand() {
  const [group, setGroup] = useCachedState<SetGroup>(SET_GROUP_KEY, "Language");
  const {
    value: disabledSets,
    isLoading,
    setValue: setDisabledSets,
  } = useLocalStorage<string[]>(DISABLED_SETS_KEY, EMPTY_SETS);

  const toggleSet = (id: CharacterSetId) => {
    const current = disabledSets ?? EMPTY_SETS;
    void setDisabledSets(current.includes(id) ? current.filter((disabled) => disabled !== id) : [...current, id]);
  };

  const disabled = disabledSets ?? EMPTY_SETS;
  const groupSets = group === "Special" ? specialSets : languageSets;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search character sets…"
      searchBarAccessory={
        <List.Dropdown tooltip="Character Set Group" value={group} onChange={(value) => setGroup(value as SetGroup)}>
          <List.Dropdown.Item icon={Icon.Globe} title="Language sets" value="Language" />
          <List.Dropdown.Item icon={Icon.Text} title="Special sets" value="Special" />
        </List.Dropdown>
      }
    >
      {(isLoading ? [] : groupSets).map((set) => {
        const isDisabled = disabled.includes(set.id);
        const enabledIcon = { source: Icon.CheckCircle, tintColor: Color.Green };

        return (
          <List.Item
            key={set.id}
            title={set.name}
            icon={isDisabled ? Icon.Circle : enabledIcon}
            actions={
              <ActionPanel>
                <Action
                  title={isDisabled ? "Enable" : "Disable"}
                  icon={isDisabled ? Icon.Circle : enabledIcon}
                  onAction={() => toggleSet(set.id)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default ManageCharacterSetsCommand;
