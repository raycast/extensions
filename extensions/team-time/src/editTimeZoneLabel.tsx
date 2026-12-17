import {
  Form,
  ActionPanel,
  Action,
  LocalStorage,
  showToast,
  Toast,
  launchCommand,
  LaunchType,
  List,
} from "@raycast/api";
import { useEffect, useState, useCallback } from "react";
import { computeTimeGroups, formatLocation, loadSavedCities } from "./utils";
import { TimeEntry, TimeGroup } from "./types";

/**
 * This form lets the user override city nicknames and the default flags for each group of cities.
 */
export default function EditTeamTimeFlags() {
  const [groups, setGroups] = useState<TimeGroup[]>([]);
  const [cities, setCities] = useState<TimeEntry[]>([]);
  const [customMapping, setCustomMapping] = useState<Record<string, string>>({});
  const [nicknames, setNicknames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const initializeData = useCallback(async () => {
    try {
      const [timeGroups, savedCities, mappingRaw] = await Promise.all([
        computeTimeGroups(),
        loadSavedCities(),
        LocalStorage.getItem<string>("team_time_custom_mapping"),
      ]);
      let mapping = {};
      try {
        mapping = mappingRaw ? JSON.parse(mappingRaw) : {};
      } catch (parseError) {
        console.error("Failed to parse custom mapping:", parseError);
      }

      setGroups(timeGroups);
      setCities(savedCities);
      setCustomMapping(mapping);
      setNicknames(Object.fromEntries(savedCities.map((city) => [city.id, city.nickname ?? ""])));
    } catch (error) {
      console.error("Error initializing data:", error);
      await showToast(Toast.Style.Failure, "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initializeData();
  }, [initializeData]);

  const handleFlagChange = useCallback((signature: string, newValue: string) => {
    setCustomMapping((prev) => ({ ...prev, [signature]: newValue }));
  }, []);

  const handleNicknameChange = useCallback((cityId: string, newValue: string) => {
    setNicknames((prev) => ({ ...prev, [cityId]: newValue }));
  }, []);

  const refreshTeamTime = useCallback(async () => {
    try {
      await launchCommand({ name: "teamTimeOverview", type: LaunchType.Background });
    } catch (launchError) {
      console.error("Failed to launch command teamTimeOverview:", launchError);
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (loading) {
      return;
    }

    try {
      const updatedCities = cities.map((city) => {
        const nickname = nicknames[city.id]?.trim();
        if (!nickname) {
          const rest = { ...city };
          delete rest.nickname;
          return rest;
        }

        return { ...city, nickname };
      });

      await Promise.all([
        LocalStorage.setItem("team_time_custom_mapping", JSON.stringify(customMapping)),
        LocalStorage.setItem("team_time_cities", JSON.stringify(updatedCities)),
      ]);
      setCities(updatedCities);
      await showToast(Toast.Style.Success, "Labels saved");
      await refreshTeamTime();
    } catch (error) {
      console.error("Error saving data:", error);
      await showToast(Toast.Style.Failure, "Failed to save labels");
    }
  }, [cities, customMapping, loading, nicknames, refreshTeamTime]);

  const handleResetToDefault = useCallback(async () => {
    if (loading) {
      return;
    }

    try {
      const resetCities = cities.map((city) => {
        const rest = { ...city };
        delete rest.nickname;
        return rest;
      });

      await Promise.all([
        LocalStorage.removeItem("team_time_custom_mapping"),
        LocalStorage.setItem("team_time_cities", JSON.stringify(resetCities)),
      ]);
      setCustomMapping({});
      setCities(resetCities);
      setNicknames(Object.fromEntries(resetCities.map((city) => [city.id, ""])));
      await refreshTeamTime();
      await showToast(Toast.Style.Success, "Reset to default");
    } catch (error) {
      console.error("Error resetting data:", error);
      await showToast(Toast.Style.Failure, "Failed to reset labels");
    }
  }, [cities, loading, refreshTeamTime]);

  if (!loading && cities.length === 0) {
    return (
      <List>
        <List.EmptyView title="No Cities Found" description="Go to Manage Time Zones to add cities" />
      </List>
    );
  }

  return (
    <Form
      isLoading={loading}
      actions={
        loading ? undefined : (
          <ActionPanel>
            <Action.SubmitForm onSubmit={handleSubmit} title="Save Labels" />
            <Action title="Reset to Default" onAction={handleResetToDefault} />
          </ActionPanel>
        )
      }
    >
      <Form.Description title="City Nicknames" text="Short names appear in the widget, menu bar, and labels." />
      {cities.map((city) => (
        <Form.TextField
          key={city.id}
          id={`nickname-${city.id}`}
          title={formatLocation(city)}
          placeholder={city.city}
          value={nicknames[city.id] ?? ""}
          onChange={(newValue) => handleNicknameChange(city.id, newValue)}
        />
      ))}
      <Form.Separator />
      <Form.Description title="Group Flags" text="Override the default flags for each time group." />
      {groups.map((group, index) => {
        const timeLabel = `(${group.time}) ${group.cities.join(" / ")}`;
        const signature = group.signature;
        const currentValue = customMapping[signature] ?? group.combinedFlags;
        const fieldId = `time-group-${index}-${signature.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

        return (
          <Form.TextField
            key={signature}
            id={fieldId}
            title={timeLabel}
            placeholder="Enter custom flag"
            value={currentValue}
            onChange={(newValue) => handleFlagChange(signature, newValue)}
          />
        );
      })}
    </Form>
  );
}
