import { LaunchProps, LocalStorage, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { ScoresLaunchContext } from "./lib/launch";
import sportInfo from "./utils/getSportInfo";
import getScoresAndSchedule from "./utils/getSchedule";
import DisplayScoresAndSchedule from "./templates/scores-and-schedule";

const displaySchedule = ({ launchContext }: LaunchProps<{ launchContext?: ScoresLaunchContext }>) => {
  const [currentLeague, displaySelectLeague] = useState(launchContext?.league ?? "nfl");

  useEffect(() => {
    // Opened from a widget for one league, so keep that league instead of the last one used.
    if (launchContext?.league) return;

    async function loadStoredDropdown() {
      const storedValue = await LocalStorage.getItem("footballScoresDropdown");

      if (typeof storedValue === "string") {
        displaySelectLeague(storedValue);
      } else {
        displaySelectLeague("nfl");
      }
    }

    loadStoredDropdown();
  }, []);

  const { scheduleLoading } = getScoresAndSchedule();
  sportInfo.setSportAndLeague("football", `${currentLeague}`);

  return (
    <List
      searchBarPlaceholder="Search for a game or team"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sort by"
          onChange={async (newValue) => {
            displaySelectLeague(newValue);
            await LocalStorage.setItem("footballScoresDropdown", newValue);
          }}
          value={currentLeague}
          defaultValue="nfl"
        >
          <List.Dropdown.Item title="NFL" value="nfl" />
          <List.Dropdown.Item title="NCAA" value="college-football" />
        </List.Dropdown>
      }
      isLoading={scheduleLoading}
    >
      <DisplayScoresAndSchedule />
    </List>
  );
};

export default displaySchedule;
