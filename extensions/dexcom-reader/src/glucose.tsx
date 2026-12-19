// fetchGlucoseData.tsx
import {
  Color,
  Icon,
  List,
  LocalStorage,
  getPreferenceValues,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  usDexcomDataURL,
  dexcomDataURL,
  TREND_VALUE_MAPPING,
} from "./constants";
import { GlucoseData } from "./types";
import { forgetSession, sessionKey, signInToShare } from "./api/auth";
import { fetchGlucoseData } from "./api/fetchGlucoseData";
import { UpdateCredentialsAction } from "./actions";
import {
  MGDL,
  describeShareError,
  isSessionError,
  threshold,
  toUnit,
} from "./lib/readings";

export default function FetchGlucoseData() {
  const [glucoseData, setGlucoseData] = useState<GlucoseData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ReturnType<typeof describeShareError>>();
  const preferences = getPreferenceValues<Preferences>();
  const mmol = preferences.unit === "mmol/L";
  const lo = threshold(preferences.low, MGDL.defaultLow, mmol);
  const hi = threshold(preferences.high, MGDL.defaultHigh, mmol);

  // A colored tag for where a reading sits against the Low and High settings, like the chart widget's colors.
  function rangeTag(value: number): List.Item.Accessory {
    if (value < lo) return { tag: { value: "Low", color: Color.Red } };
    if (value > hi) return { tag: { value: "High", color: Color.Yellow } };
    return { tag: { value: "In range", color: Color.Green } };
  }

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async (retried = false) => {
    const { accountName, password, isNorthAmerica } = preferences;
    setIsLoading(true);
    try {
      const sessionId =
        (await LocalStorage.getItem<string>(
          sessionKey(accountName, isNorthAmerica),
        )) ?? (await signInToShare(accountName, password, isNorthAmerica));
      const response = await fetchGlucoseData(
        sessionId,
        isNorthAmerica ? usDexcomDataURL : dexcomDataURL,
      );
      setGlucoseData(response.data);
      setError(undefined);
    } catch (error) {
      // Sign in again once if the saved session expired. Not for any other error: signing in again with a
      // rejected password counts towards Dexcom's lockout, and when it's limiting requests it only adds more.
      if (!retried && isSessionError(error)) {
        await forgetSession(accountName, isNorthAmerica);
        return await fetchData(true);
      }
      setGlucoseData([]);
      setError(describeShareError(error));
    } finally {
      setIsLoading(false);
    }
  };

  const actions = <UpdateCredentialsAction fetchData={() => fetchData()} />;

  return (
    <List isLoading={isLoading}>
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={error.title}
          description={error.description}
          actions={actions}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Heartbeat}
          title="No readings"
          description="Dexcom has nothing from the last 24 hours."
          actions={actions}
        />
      )}
      {glucoseData.map((data) => (
        <List.Item
          key={data.DT}
          title={`${toUnit(data.Value, mmol)} ${TREND_VALUE_MAPPING[data.Trend as keyof typeof TREND_VALUE_MAPPING]}`}
          accessories={[rangeTag(toUnit(data.Value, mmol))]}
          subtitle={new Date(
            parseInt(data.DT.match(/\d+/)?.[0] ?? "0", 10),
          ).toLocaleString()}
          actions={actions}
        />
      ))}
    </List>
  );
}
